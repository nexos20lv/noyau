import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { db, transaction } from '../db.js';
import { AppError } from '../errors.js';
import { t } from '../i18n.js';
import { nowIso } from './projects.js';

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const BACKUP_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const TOTP_PERIOD_SEC = 30;
const TOTP_DIGITS = 6;
const BACKUP_CODE_COUNT = 8;

function base32Encode(buffer) {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32[(value << (5 - bits)) & 31];
  return output;
}

function base32Decode(input) {
  const clean = String(input ?? '').toUpperCase().replace(/=+$/g, '').replace(/\s+/g, '');
  if (!clean || /[^A-Z2-7]/.test(clean)) return null;
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (const char of clean) {
    const index = BASE32.indexOf(char);
    if (index === -1) return null;
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function hotp(secretBuffer, counter) {
  const message = Buffer.alloc(8);
  message.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  message.writeUInt32BE(counter >>> 0, 4);
  const digest = createHmac('sha1', secretBuffer).update(message).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary = ((digest[offset] & 0x7f) << 24)
    | ((digest[offset + 1] & 0xff) << 16)
    | ((digest[offset + 2] & 0xff) << 8)
    | (digest[offset + 3] & 0xff);
  return String(binary % 10 ** TOTP_DIGITS).padStart(TOTP_DIGITS, '0');
}

function currentStep(nowMs = Date.now()) {
  return Math.floor(nowMs / 1000 / TOTP_PERIOD_SEC);
}

/** Verify a 6-digit TOTP code with a ±1 step window; reject codes already used. */
export function verifyTotp(secret, rawCode, lastUsedStep = null, nowMs = Date.now()) {
  const code = String(rawCode ?? '').trim();
  if (!/^\d{6}$/.test(code)) return { valid: false, step: null };
  const secretBuffer = base32Decode(secret);
  if (!secretBuffer || secretBuffer.length < 10) return { valid: false, step: null };
  const step = currentStep(nowMs);
  const provided = Buffer.from(code, 'utf8');
  let matchedStep = null;
  for (const delta of [0, -1, 1]) {
    const candidateStep = step + delta;
    if (candidateStep < 0) continue;
    if (lastUsedStep !== null && lastUsedStep !== undefined && candidateStep <= lastUsedStep) continue;
    const expected = Buffer.from(hotp(secretBuffer, candidateStep), 'utf8');
    if (expected.length === provided.length && timingSafeEqual(expected, provided)) {
      matchedStep = candidateStep;
      break;
    }
  }
  return { valid: matchedStep !== null, step: matchedStep };
}

function buildOtpAuthUrl(email, secret) {
  const issuer = 'NOYAU';
  const label = encodeURIComponent(`${issuer}:${email}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${issuer}&algorithm=SHA1&digits=${TOTP_DIGITS}&period=${TOTP_PERIOD_SEC}`;
}

function normalizeCode(rawCode) {
  return String(rawCode ?? '').replace(/[\s-]/g, '').toUpperCase();
}

function hashBackupCode(normalized) {
  return createHash('sha256').update(normalized, 'utf8').digest('hex');
}

function generateBackupCodes(email, timestamp) {
  db.prepare('DELETE FROM two_factor_backup_codes WHERE email = ?').run(email);
  const insert = db.prepare(
    'INSERT INTO two_factor_backup_codes (email, code_hash, created_at, used_at) VALUES (?, ?, ?, NULL)',
  );
  const codes = [];
  for (let index = 0; index < BACKUP_CODE_COUNT; index += 1) {
    let raw = '';
    for (const byte of randomBytes(8)) raw += BACKUP_ALPHABET[byte & 31];
    const display = `${raw.slice(0, 4)}-${raw.slice(4)}`;
    insert.run(email, hashBackupCode(raw), timestamp);
    codes.push(display);
  }
  return codes;
}

function securityRow(email) {
  return db.prepare('SELECT * FROM user_security WHERE email = ?').get(email) ?? null;
}

function ensureSecurityRow(email) {
  db.prepare(
    `INSERT OR IGNORE INTO user_security
      (email, totp_secret, totp_pending_secret, totp_enabled, totp_enabled_at, last_totp_step, updated_at)
     VALUES (?, NULL, NULL, 0, NULL, NULL, ?)`,
  ).run(email, nowIso());
}

export function isTwoFactorEnabled(email) {
  return Boolean(securityRow(email)?.totp_enabled);
}

export function getTwoFactorStatus(email) {
  const row = securityRow(email);
  const remaining = db
    .prepare('SELECT COUNT(*) AS total FROM two_factor_backup_codes WHERE email = ? AND used_at IS NULL')
    .get(email);
  return {
    enabled: Boolean(row?.totp_enabled),
    enabledAt: row?.totp_enabled_at ?? null,
    setupPending: Boolean(row?.totp_pending_secret),
    backupCodesRemaining: Number(remaining?.total ?? 0),
  };
}

export const beginTwoFactorSetup = transaction((email) => {
  ensureSecurityRow(email);
  const row = securityRow(email);
  if (row.totp_enabled) {
    throw new AppError(409, 'twofa_already_enabled', t('security.alreadyEnabled'));
  }
  const secret = base32Encode(randomBytes(20));
  db.prepare(
    'UPDATE user_security SET totp_pending_secret = ?, updated_at = ? WHERE email = ?',
  ).run(secret, nowIso(), email);
  db.prepare('DELETE FROM two_factor_backup_codes WHERE email = ?').run(email);
  return {
    secret,
    otpauthUrl: buildOtpAuthUrl(email, secret),
    account: email,
    issuer: 'NOYAU',
  };
});

export const enableTwoFactor = transaction((email, rawCode) => {
  ensureSecurityRow(email);
  const row = securityRow(email);
  if (row.totp_enabled) {
    throw new AppError(409, 'twofa_already_enabled', t('security.alreadyEnabled'));
  }
  if (!row.totp_pending_secret) {
    throw new AppError(400, 'twofa_setup_missing', t('security.setupMissing'));
  }
  const result = verifyTotp(row.totp_pending_secret, rawCode, null);
  if (!result.valid) {
    throw new AppError(401, 'twofa_invalid_code', t('security.invalidCode'));
  }
  const timestamp = nowIso();
  db.prepare(
    `UPDATE user_security
     SET totp_secret = totp_pending_secret, totp_pending_secret = NULL, totp_enabled = 1,
         totp_enabled_at = ?, last_totp_step = ?, updated_at = ?
     WHERE email = ?`,
  ).run(timestamp, result.step, timestamp, email);
  const backupCodes = generateBackupCodes(email, timestamp);
  return { enabled: true, enabledAt: timestamp, backupCodes };
});

function verifyCodeForExisting(email, rawCode, { allowBackup = true } = {}) {
  const row = securityRow(email);
  if (!row?.totp_enabled || !row.totp_secret) return { valid: false, method: null };
  const normalized = normalizeCode(rawCode);
  if (!normalized) return { valid: false, method: null };
  if (/^\d{6}$/.test(normalized)) {
    const result = verifyTotp(row.totp_secret, normalized, row.last_totp_step ?? null);
    if (result.valid) {
      db.prepare('UPDATE user_security SET last_totp_step = ?, updated_at = ? WHERE email = ?').run(
        result.step,
        nowIso(),
        email,
      );
      return { valid: true, method: 'totp' };
    }
  }
  if (allowBackup && /^[A-HJ-NP-Z2-9]{8}$/.test(normalized)) {
    const codeRow = db
      .prepare('SELECT id FROM two_factor_backup_codes WHERE email = ? AND code_hash = ? AND used_at IS NULL')
      .get(email, hashBackupCode(normalized));
    if (codeRow) {
      db.prepare('UPDATE two_factor_backup_codes SET used_at = ? WHERE id = ?').run(nowIso(), codeRow.id);
      return { valid: true, method: 'backup' };
    }
  }
  return { valid: false, method: null };
}

/** Verify a TOTP or one-time backup code during sign-in. Never throws on bad code. */
export const verifyTwoFactorLogin = transaction((email, rawCode) => verifyCodeForExisting(email, rawCode).valid);

export const disableTwoFactor = transaction((email, rawCode) => {
  const row = securityRow(email);
  if (!row?.totp_enabled) {
    throw new AppError(409, 'twofa_not_enabled', t('security.notEnabled'));
  }
  if (!verifyCodeForExisting(email, rawCode).valid) {
    throw new AppError(401, 'twofa_invalid_code', t('security.invalidCode'));
  }
  db.prepare(
    `UPDATE user_security
     SET totp_secret = NULL, totp_pending_secret = NULL, totp_enabled = 0,
         totp_enabled_at = NULL, last_totp_step = NULL, updated_at = ?
     WHERE email = ?`,
  ).run(nowIso(), email);
  db.prepare('DELETE FROM two_factor_backup_codes WHERE email = ?').run(email);
  return { enabled: false };
});

export const regenerateBackupCodes = transaction((email, rawCode) => {
  const row = securityRow(email);
  if (!row?.totp_enabled) {
    throw new AppError(409, 'twofa_not_enabled', t('security.notEnabled'));
  }
  const check = verifyCodeForExisting(email, rawCode, { allowBackup: false });
  if (!check.valid) {
    throw new AppError(401, 'twofa_invalid_code', t('security.invalidCode'));
  }
  const timestamp = nowIso();
  const backupCodes = generateBackupCodes(email, timestamp);
  return { backupCodes, backupCodesRemaining: backupCodes.length };
});
