import net from 'node:net';
import tls from 'node:tls';
import { createHmac } from 'node:crypto';
import { db } from '../db.js';
import { config } from '../config.js';
import { AppError } from '../errors.js';
import { t } from '../i18n.js';
import { listOpenDueTasks } from './tasks.js';

const CHANNEL_NAMES = ['email', 'ntfy', 'discord', 'webhook'];

/* ---------- Time zone helpers ---------- */

function zonedParts(date, timeZone) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const parts = {};
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== 'literal') parts[part.type] = Number(part.value);
  }
  return parts;
}

export function localDateInTimeZone(date = new Date(), timeZone = config.reminders.timezone) {
  const parts = zonedParts(date, timeZone);
  return `${String(parts.year).padStart(4, '0')}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
}

function timeZoneOffsetMs(date, timeZone) {
  const p = zonedParts(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

function zonedDateTimeToUtc({ year, month, day, hour }, timeZone) {
  const guess = Date.UTC(year, month - 1, day, hour, 0, 0);
  let offset = timeZoneOffsetMs(new Date(guess), timeZone);
  let timestamp = guess - offset;
  offset = timeZoneOffsetMs(new Date(timestamp), timeZone);
  timestamp = guess - offset;
  return new Date(timestamp);
}

export function computeNextRunAt(now = new Date()) {
  const { hour, timezone } = config.reminders;
  const today = zonedParts(now, timezone);
  let candidate = zonedDateTimeToUtc({ year: today.year, month: today.month, day: today.day, hour }, timezone);
  if (candidate.getTime() <= now.getTime()) {
    const tomorrow = new Date(Date.UTC(today.year, today.month - 1, today.day + 1));
    candidate = zonedDateTimeToUtc(
      { year: tomorrow.getUTCFullYear(), month: tomorrow.getUTCMonth() + 1, day: tomorrow.getUTCDate(), hour },
      timezone,
    );
  }
  return candidate.toISOString();
}

/* ---------- Summary building ---------- */

function taskLink(task) {
  return `${config.appUrl}/projects/${task.projectId}?tab=tasks&focus=${task.id}`;
}

function priorityLabel(priority, lang) {
  const key = priority === 'HIGH'
    ? 'reminders.priorityHigh'
    : priority === 'LOW'
      ? 'reminders.priorityLow'
      : 'reminders.priorityMedium';
  return t(key, {}, lang);
}

function buildReminderMessage({ date, overdue, today, lang }) {
  const line = (task) =>
    t(
      'reminders.taskLine',
      {
        title: task.title,
        project: task.projectSlug || String(task.projectId),
        priority: priorityLabel(task.priority, lang),
        date: task.dueDate,
        url: taskLink(task),
      },
      lang,
    );
  const title = t('reminders.title', {}, lang);
  const lines = [
    t('reminders.intro', { date, overdue: overdue.length, today: today.length }, lang),
  ];
  if (overdue.length) {
    lines.push('', t('reminders.overdueSection', {}, lang), ...overdue.map(line));
  }
  if (today.length) {
    lines.push('', t('reminders.todaySection', {}, lang), ...today.map(line));
  }
  return { subject: `${title} — ${date}`, title, text: lines.join('\n') };
}

export function collectReminderTasks(now = new Date()) {
  const date = localDateInTimeZone(now, config.reminders.timezone);
  const all = listOpenDueTasks();
  const overdue = all.filter((task) => task.dueDate && task.dueDate < date);
  const today = all.filter((task) => task.dueDate === date);
  return { date, overdue, today };
}

/* ---------- Channels ---------- */

function activeChannels() {
  const r = config.reminders;
  const channels = [];
  if (r.smtp.host && r.emailTo.length) channels.push('email');
  if (r.ntfy.url && r.ntfy.topic) channels.push('ntfy');
  if (r.discordWebhookUrl) channels.push('discord');
  if (r.webhookUrl) channels.push('webhook');
  return channels;
}

function safeHost(rawUrl) {
  try {
    return new URL(rawUrl).host;
  } catch {
    return 'configuré';
  }
}

function channelTargets() {
  const r = config.reminders;
  return {
    email: r.smtp.host && r.emailTo.length ? r.emailTo : null,
    ntfy: r.ntfy.url && r.ntfy.topic ? `${r.ntfy.url}/${r.ntfy.topic}` : null,
    discord: r.discordWebhookUrl ? safeHost(r.discordWebhookUrl) : null,
    webhook: r.webhookUrl ? safeHost(r.webhookUrl) : null,
  };
}

async function postJson(url, body, headers = {}) {
  let response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': 'noyau', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    throw new Error(`requête impossible (${error?.cause?.code || error?.name || 'réseau'})`);
  }
  if (!response.ok) {
    let detail = '';
    try {
      detail = (await response.text()).slice(0, 160);
    } catch {
      detail = '';
    }
    throw new Error(`HTTP ${response.status}${detail ? ` : ${detail}` : ''}`);
  }
  return response;
}

async function sendWebhook(message, payloadTasks) {
  const body = {
    event: 'reminders.daily',
    date: payloadTasks.date,
    title: message.title,
    subject: message.subject,
    text: message.text,
    counts: {
      overdue: payloadTasks.overdue.length,
      today: payloadTasks.today.length,
      total: payloadTasks.overdue.length + payloadTasks.today.length,
    },
    tasks: [
      ...payloadTasks.overdue.map((task) => ({
        id: task.id,
        title: task.title,
        projectId: task.projectId,
        projectName: task.projectName,
        projectSlug: task.projectSlug,
        priority: task.priority,
        status: task.status,
        dueDate: task.dueDate,
        url: taskLink(task),
        overdue: true,
      })),
      ...payloadTasks.today.map((task) => ({
        id: task.id,
        title: task.title,
        projectId: task.projectId,
        projectName: task.projectName,
        projectSlug: task.projectSlug,
        priority: task.priority,
        status: task.status,
        dueDate: task.dueDate,
        url: taskLink(task),
        overdue: false,
      })),
    ],
  };
  const raw = JSON.stringify(body);
  const headers = { 'X-Noyau-Event': 'reminders.daily' };
  if (config.reminders.webhookSecret) {
    headers['X-Noyau-Signature'] = `sha256=${createHmac('sha256', config.reminders.webhookSecret).update(raw).digest('hex')}`;
  }
  const response = await fetch(config.reminders.webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': 'noyau', ...headers },
    body: raw,
    signal: AbortSignal.timeout(10_000),
  }).catch((error) => {
    throw new Error(`requête impossible (${error?.cause?.code || error?.name || 'réseau'})`);
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
}

async function sendNtfy(message) {
  const { url, topic, token } = config.reminders.ntfy;
  const headers = {
    'Content-Type': 'text/plain; charset=utf-8',
    Title: 'NOYAU',
    'User-Agent': 'noyau',
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  let response;
  try {
    response = await fetch(`${url}/${encodeURIComponent(topic)}`, {
      method: 'POST',
      headers,
      body: message.text,
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    throw new Error(`requête impossible (${error?.cause?.code || error?.name || 'réseau'})`);
  }
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
}

function splitDiscordContent(text, limit = 2000) {
  const chunks = [];
  let current = '';
  for (const line of text.split('\n')) {
    let remaining = line;
    while (remaining.length > limit) {
      if (current) {
        chunks.push(current);
        current = '';
      }
      chunks.push(remaining.slice(0, limit));
      remaining = remaining.slice(limit);
    }
    if (!remaining) continue;
    const candidate = current ? `${current}\n${remaining}` : remaining;
    if (candidate.length > limit) {
      chunks.push(current);
      current = remaining;
    } else {
      current = candidate;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

async function sendDiscord(message) {
  const full = `${message.title}\n\n${message.text}`;
  for (const content of splitDiscordContent(full)) {
    await postJson(config.reminders.discordWebhookUrl, {
      content,
      allowed_mentions: { parse: [] },
    });
  }
}

/* ---------- Minimal SMTP client (node:net / node:tls, no dependency) ---------- */

function encodeHeader(value) {
  const text = String(value ?? '');
  if (/^[\x20-\x7E]*$/.test(text)) return text;
  return `=?UTF-8?B?${Buffer.from(text, 'utf8').toString('base64')}?=`;
}

function envelopeAddress(value) {
  const match = /<([^<>\s]+@[^<>\s]+)>/.exec(String(value));
  if (match) return match[1];
  const plain = /([^\s<>]+@[^\s<>]+)/.exec(String(value));
  return plain ? plain[1] : String(value).trim();
}

class SmtpConnection {
  constructor(socket) {
    this.attach(socket);
  }

  attach(socket) {
    this.socket = socket;
    this.buffer = '';
    this.lines = [];
    this.waiters = [];
    this.error = null;
    this.onData = (chunk) => {
      this.buffer += chunk.toString('utf8');
      let index;
      while ((index = this.buffer.indexOf('\n')) >= 0) {
        const line = this.buffer.slice(0, index).replace(/\r$/, '');
        this.buffer = this.buffer.slice(index + 1);
        if (this.waiters.length) this.waiters.shift().resolve(line);
        else this.lines.push(line);
      }
    };
    this.onError = (error) => this.fail(error);
    this.onClose = () => this.fail(new Error('connexion SMTP fermée'));
    socket.on('data', this.onData);
    socket.on('error', this.onError);
    socket.on('close', this.onClose);
  }

  detach() {
    if (!this.socket) return;
    this.socket.off('data', this.onData);
    this.socket.off('error', this.onError);
    this.socket.off('close', this.onClose);
  }

  fail(error) {
    this.error = error;
    while (this.waiters.length) this.waiters.shift().reject(error);
  }

  readLine(timeoutMs = 15_000) {
    if (this.lines.length) return Promise.resolve(this.lines.shift());
    if (this.error) return Promise.reject(this.error);
    return new Promise((resolve, reject) => {
      const waiter = {
        resolve: (line) => {
          clearTimeout(timer);
          resolve(line);
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      };
      const timer = setTimeout(() => {
        const index = this.waiters.indexOf(waiter);
        if (index >= 0) this.waiters.splice(index, 1);
        reject(new Error('délai SMTP dépassé'));
      }, timeoutMs);
      this.waiters.push(waiter);
    });
  }

  async readReply() {
    const collected = [];
    for (let i = 0; i < 200; i += 1) {
      const line = await this.readLine();
      collected.push(line);
      if (/^\d{3}(?: |$)/.test(line)) {
        return { code: Number(line.slice(0, 3)), text: collected.join('\n') };
      }
    }
    throw new Error('réponse SMTP invalide');
  }

  async command(line, expected = null) {
    this.socket.write(`${line}\r\n`);
    const reply = await this.readReply();
    if (expected && !expected.includes(reply.code)) {
      throw new Error(`SMTP ${reply.code} : ${reply.text.split('\n').pop()}`);
    }
    return reply;
  }

  async upgrade(host) {
    this.detach();
    const plainSocket = this.socket;
    const secureSocket = await new Promise((resolve, reject) => {
      const socket = tls.connect({ socket: plainSocket, servername: host }, () => {
        socket.off('error', onError);
        resolve(socket);
      });
      const onError = (error) => reject(error);
      socket.once('error', onError);
    });
    this.attach(secureSocket);
  }

  close() {
    this.detach();
    try {
      this.socket?.on('error', () => {});
      this.socket?.end();
    } catch {
      // ignore
    }
  }
}

function connectSmtp({ host, port, secure }) {
  return new Promise((resolve, reject) => {
    const socket = secure
      ? tls.connect({ host, port, servername: host })
      : net.connect({ host, port });
    const readyEvent = secure ? 'secureConnect' : 'connect';
    const onError = (error) => {
      socket.off(readyEvent, onReady);
      reject(error);
    };
    const onReady = () => {
      socket.off('error', onError);
      resolve(socket);
    };
    socket.once('error', onError);
    socket.once(readyEvent, onReady);
  });
}

async function sendEmail(message) {
  const smtp = config.reminders.smtp;
  const socket = await connectSmtp({ host: smtp.host, port: smtp.port, secure: smtp.secure });
  const conn = new SmtpConnection(socket);
  try {
    const greeting = await conn.readReply();
    if (greeting.code !== 220) throw new Error(`SMTP ${greeting.code} : ${greeting.text}`);
    let ehlo = await conn.command('EHLO noyau.local', [250]);
    if (!smtp.secure && /STARTTLS/i.test(ehlo.text)) {
      await conn.command('STARTTLS', [220]);
      await conn.upgrade(smtp.host);
      ehlo = await conn.command('EHLO noyau.local', [250]);
    }
    if (smtp.user) {
      await conn.command('AUTH LOGIN', [334]);
      await conn.command(Buffer.from(smtp.user, 'utf8').toString('base64'), [334]);
      await conn.command(Buffer.from(smtp.pass, 'utf8').toString('base64'), [235]);
    }
    await conn.command(`MAIL FROM:<${envelopeAddress(smtp.from)}>`, [250]);
    for (const recipient of config.reminders.emailTo) {
      await conn.command(`RCPT TO:<${envelopeAddress(recipient)}>`, [250, 251]);
    }
    await conn.command('DATA', [354]);

    const bodyLines = message.text.replace(/\r?\n/g, '\r\n').split('\r\n');
    const stuffed = bodyLines.map((line) => (line.startsWith('.') ? `.${line}` : line)).join('\r\n');
    const data = [
      `From: ${smtp.from}`,
      `To: ${config.reminders.emailTo.join(', ')}`,
      `Subject: ${encodeHeader(message.subject)}`,
      `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`,
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset=utf-8',
      'Content-Transfer-Encoding: 8bit',
      '',
      stuffed,
    ].join('\r\n');
    await conn.command(`${data}\r\n.`, [250]);
    try {
      await conn.command('QUIT', [221]);
    } catch {
      // some servers close immediately after DATA
    }
  } finally {
    conn.close();
  }
}

async function sendChannel(channel, message, payload) {
  if (channel === 'email') return sendEmail(message);
  if (channel === 'ntfy') return sendNtfy(message);
  if (channel === 'discord') return sendDiscord(message);
  if (channel === 'webhook') return sendWebhook(message, payload);
  throw new Error(`canal inconnu : ${channel}`);
}

/* ---------- Runs & scheduler ---------- */

function mapRun(row) {
  const parseArray = (raw) => {
    try {
      const value = JSON.parse(raw);
      return Array.isArray(value) ? value : [];
    } catch {
      return [];
    }
  };
  return {
    id: row.id,
    date: row.run_date,
    sentAt: row.sent_at,
    trigger: row.trigger,
    status: row.status,
    channels: parseArray(row.channels),
    taskCount: row.task_count,
    results: parseArray(row.results),
  };
}

function listRuns(limit = 10, date = null) {
  const rows = date
    ? db.prepare('SELECT * FROM reminder_runs WHERE run_date = ? ORDER BY id DESC LIMIT ?').all(date, limit)
    : db.prepare('SELECT * FROM reminder_runs ORDER BY id DESC LIMIT ?').all(limit);
  return rows.map(mapRun);
}

function sentToday(date) {
  return Boolean(
    db
      .prepare("SELECT 1 FROM reminder_runs WHERE run_date = ? AND status IN ('sent', 'partial') LIMIT 1")
      .get(date),
  );
}

function recordRun({ date, trigger, status, channels, taskCount, results }) {
  db.prepare(
    `INSERT INTO reminder_runs (run_date, sent_at, trigger, status, channels, task_count, results)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    date,
    new Date().toISOString(),
    trigger,
    status,
    JSON.stringify(channels),
    taskCount,
    JSON.stringify(results),
  );
}

export async function runReminders({ trigger = 'manual' } = {}) {
  const now = new Date();
  const { date, overdue, today } = collectReminderTasks(now);
  const lang = config.reminders.language;
  const total = overdue.length + today.length;
  const message = buildReminderMessage({ date, overdue, today, lang });

  if (trigger === 'schedule') {
    if (sentToday(date)) {
      return {
        date,
        status: 'skipped',
        skipped: true,
        reason: 'already_sent',
        taskCount: 0,
        overdueCount: overdue.length,
        todayCount: today.length,
        channels: [],
        results: [],
      };
    }
    if (total === 0) {
      return {
        date,
        status: 'skipped',
        skipped: true,
        reason: 'no_tasks',
        taskCount: 0,
        overdueCount: 0,
        todayCount: 0,
        channels: [],
        results: [],
      };
    }
  }

  const configured = activeChannels();
  if (!configured.length) {
    throw new AppError(400, 'reminders_not_configured', t('reminders.notConfigured'));
  }

  if (total === 0) {
    recordRun({ date, trigger, status: 'skipped', channels: [], taskCount: 0, results: [] });
    return {
      date,
      status: 'skipped',
      skipped: true,
      reason: 'no_tasks',
      taskCount: 0,
      overdueCount: 0,
      todayCount: 0,
      channels: [],
      results: [],
    };
  }

  const payload = { date, overdue, today };
  const results = [];
  for (const channel of configured) {
    try {
      await sendChannel(channel, message, payload);
      results.push({ channel, ok: true });
    } catch (error) {
      results.push({ channel, ok: false, error: error?.message || String(error) });
    }
  }
  const succeeded = results.filter((entry) => entry.ok).length;
  const status = succeeded === results.length ? 'sent' : succeeded > 0 ? 'partial' : 'failed';
  recordRun({ date, trigger, status, channels: configured, taskCount: total, results });

  return {
    date,
    status,
    skipped: false,
    taskCount: total,
    overdueCount: overdue.length,
    todayCount: today.length,
    channels: configured,
    results,
    subject: message.subject,
    text: message.text,
  };
}

export function getReminderStatus() {
  const today = localDateInTimeZone();
  const channels = activeChannels();
  const targets = channelTargets();
  return {
    enabled: config.reminders.enabled,
    hour: config.reminders.hour,
    timezone: config.reminders.timezone,
    language: config.reminders.language,
    channels: CHANNEL_NAMES.map((name) => ({
      name,
      configured: channels.includes(name),
      target: name === 'email'
        ? (targets.email ? t('reminders.recipients', { count: targets.email.length }) : null)
        : (name === 'ntfy' ? (targets.ntfy ? safeHost(targets.ntfy) : null) : targets[name]),
    })),
    nextRunAt: computeNextRunAt(),
    today,
    sentToday: sentToday(today),
    recentRuns: listRuns(10),
  };
}

let schedulerTimer = null;
let schedulerKickoff = null;
let ticking = false;

async function scheduledTick() {
  if (ticking) return;
  ticking = true;
  try {
    const parts = zonedParts(new Date(), config.reminders.timezone);
    if (parts.hour < config.reminders.hour) return;
    if (!activeChannels().length) return;
    const result = await runReminders({ trigger: 'schedule' });
    if (result && !result.skipped) {
      console.log(
        `[noyau] rappels ${result.date} : ${result.status} (${result.taskCount} tâche(s), ${result.channels.join(', ') || 'aucun canal'})`,
      );
    }
  } catch (error) {
    console.error('[noyau] rappels impossibles :', error?.message || error);
  } finally {
    ticking = false;
  }
}

export function startReminderScheduler() {
  if (!config.reminders.enabled || schedulerTimer) return null;
  schedulerKickoff = setTimeout(scheduledTick, 800);
  schedulerKickoff.unref?.();
  schedulerTimer = setInterval(scheduledTick, 60_000);
  schedulerTimer.unref?.();
  return {
    stop() {
      clearTimeout(schedulerKickoff);
      clearInterval(schedulerTimer);
      schedulerTimer = null;
      schedulerKickoff = null;
    },
  };
}
