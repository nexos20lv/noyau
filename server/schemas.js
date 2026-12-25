import { z } from 'zod';

export const SCOPES = [
  'projects:read',
  'projects:write',
  'tasks:read',
  'tasks:write',
  'notes:read',
  'notes:write',
];

export const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH'];
export const TASK_STATUSES = ['TODO', 'IN_PROGRESS', 'DONE'];
export const NOTE_KINDS = ['NOTE', 'CONTEXT', 'LINK', 'COMMAND', 'PORT'];

const SLUG_RE = /^(?=.*[a-z])[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2, 'validation.slugMin')
  .max(48, 'validation.slugMax')
  .regex(SLUG_RE, 'validation.slugInvalid');

const httpUrlSchema = z
  .string()
  .trim()
  .max(500, 'validation.urlTooLong')
  .refine((value) => {
    try {
      const url = new URL(value);
      return url.protocol === 'http:' || url.protocol === 'https:';
    } catch {
      return false;
    }
  }, 'validation.urlInvalid');

const optionalUrlSchema = z.preprocess(
  (value) => (value === '' ? null : value),
  httpUrlSchema.nullable().optional(),
);

const stackSchema = z
  .array(z.string().trim().min(1).max(24))
  .max(12, 'validation.stackMax')
  .transform((items) => [...new Set(items.map((item) => item.replace(/\s+/g, ' ')))]);

const portSchema = z.preprocess(
  (value) => (value === '' ? null : value),
  z.number().int().min(1).max(65535).nullable().optional(),
);

function isValidDateOnly(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1970 || year > 9999) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export const dateOnlySchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'validation.dateFormat')
  .refine(isValidDateOnly, 'validation.dateInvalid');

const optionalDateOnlySchema = z.preprocess(
  (value) => (value === '' ? null : value),
  dateOnlySchema.nullable().optional(),
);

const projectFields = {
  name: z.string().trim().min(1, 'validation.nameRequired').max(80, 'validation.max80'),
  slug: slugSchema.optional(),
  description: z.string().trim().max(1000, 'validation.max1000').optional(),
  stack: stackSchema.optional(),
  repoUrl: optionalUrlSchema,
  localUrl: optionalUrlSchema,
  port: portSchema,
  status: z.enum(['ACTIVE', 'ARCHIVED']).optional(),
  color: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, 'validation.colorHex').optional(),
};

export const projectCreateSchema = z
  .object({
    name: projectFields.name,
    slug: projectFields.slug,
    description: projectFields.description.default(''),
    stack: projectFields.stack.default([]),
    repoUrl: projectFields.repoUrl,
    localUrl: projectFields.localUrl,
    port: projectFields.port,
    status: projectFields.status.default('ACTIVE'),
    color: projectFields.color.default('#8957e5'),
  })
  .strict();

export const projectUpdateSchema = z
  .object({
    name: projectFields.name.optional(),
    slug: projectFields.slug,
    description: projectFields.description,
    stack: projectFields.stack,
    repoUrl: projectFields.repoUrl,
    localUrl: projectFields.localUrl,
    port: projectFields.port,
    status: projectFields.status,
    color: projectFields.color,
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'validation.noFields');

export const taskCreateSchema = z
  .object({
    title: z.string().trim().min(1, 'validation.titleRequired').max(160, 'validation.max160'),
    details: z.string().trim().max(3000, 'validation.max3000').default(''),
    priority: z.enum(PRIORITIES).default('MEDIUM'),
    status: z.enum(TASK_STATUSES).default('TODO'),
    dueDate: optionalDateOnlySchema,
    agentContext: z.string().trim().max(4000, 'validation.max4000').default(''),
  })
  .strict();

export const taskUpdateSchema = z
  .object({
    title: z.string().trim().min(1, 'validation.titleRequired').max(160, 'validation.max160').optional(),
    details: z.string().trim().max(3000, 'validation.max3000').optional(),
    priority: z.enum(PRIORITIES).optional(),
    status: z.enum(TASK_STATUSES).optional(),
    dueDate: optionalDateOnlySchema,
    agentContext: z.string().trim().max(4000, 'validation.max4000').optional(),
    agentReport: z.string().trim().max(4000, 'validation.max4000').optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'validation.noFields');

export const taskMoveSchema = z
  .object({
    status: z.enum(TASK_STATUSES),
    position: z.number().int().min(0).max(10000).optional(),
  })
  .strict();

const noteCreateFields = {
  kind: z.enum(NOTE_KINDS).default('NOTE'),
  title: z.string().trim().min(1, 'validation.titleRequired').max(120, 'validation.max120'),
  body: z.string().trim().max(20000, 'validation.max20000').default(''),
  url: optionalUrlSchema,
};

export const noteCreateSchema = z.object(noteCreateFields).strict();

export const noteUpdateSchema = z
  .object({
    kind: z.enum(NOTE_KINDS).optional(),
    title: z.string().trim().min(1, 'validation.titleRequired').max(120, 'validation.max120').optional(),
    body: z.string().trim().max(20000, 'validation.max20000').optional(),
    url: optionalUrlSchema,
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'validation.noFields');

export const keyCreateSchema = z
  .object({
    name: z.string().trim().min(1, 'validation.nameRequired').max(60, 'validation.max60'),
    scopes: z
      .array(z.enum(SCOPES))
      .min(1, 'validation.minOneScope')
      .max(SCOPES.length)
      .transform((items) => [...new Set(items)]),
    expiresInDays: z.number().int().min(1).max(365).nullable().default(90),
  })
  .strict();

export const idParamSchema = z.coerce.number().int().positive();

export const demoApiRequestSchema = z
  .object({
    method: z.enum(['GET', 'POST', 'PATCH', 'DELETE']),
    route: z.string().trim().min(1).max(100),
  })
  .strict();

export const shareCreateSchema = z
  .object({
    kind: z.enum(['project', 'note']),
    targetId: z.number().int().positive(),
    expiresInDays: z.number().int().min(1).max(90).default(7),
    label: z.string().trim().max(60, 'validation.max60').optional(),
  })
  .strict();

export const repoTaskSchema = z
  .object({
    kind: z.enum(['issue', 'pr', 'mr']),
    number: z.number().int().positive().max(99999999),
  })
  .strict();

export const OUTBOUND_WEBHOOK_EVENTS = ['task.status_changed', 'task.created', 'task.deleted'];

const BLOCKED_WEBHOOK_HOSTS = new Set([
  'metadata.google.internal',
  'metadata.goog',
  'metadata.azure.com',
  'instance-data',
  'metadata',
]);

/** True for link-local addresses and cloud metadata hostnames (SSRF guard). */
export function isLinkLocalHost(hostname) {
  const host = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!host) return false;
  if (BLOCKED_WEBHOOK_HOSTS.has(host) || host.endsWith('.metadata.google.internal')) return true;
  if (/^169\.254\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
  if (/^::ffff:(?:169\.254\.|a9fe:)/.test(host)) return true;
  const v6 = host.split('%')[0];
  if (/^fe[89ab][0-9a-f]?:/.test(v6)) return true;
  return false;
}

const outboundWebhookUrlSchema = httpUrlSchema.refine((value) => {
  try {
    const url = new URL(value);
    return !url.username && !url.password && !isLinkLocalHost(url.hostname);
  } catch {
    return false;
  }
}, 'validation.urlBlocked');

const outboundWebhookFields = {
  name: z.string().trim().min(1, 'validation.nameRequired').max(60, 'validation.max60'),
  url: outboundWebhookUrlSchema,
  secret: z.string().max(200, 'validation.max200'),
  events: z
    .array(z.enum(OUTBOUND_WEBHOOK_EVENTS))
    .min(1, 'validation.minOneEvent')
    .max(OUTBOUND_WEBHOOK_EVENTS.length)
    .transform((items) => [...new Set(items)]),
  format: z.enum(['json', 'discord']),
  active: z.boolean(),
};

export const outboundWebhookCreateSchema = z
  .object({
    name: outboundWebhookFields.name,
    url: outboundWebhookFields.url,
    secret: outboundWebhookFields.secret.default(''),
    events: outboundWebhookFields.events.default(['task.status_changed']),
    format: outboundWebhookFields.format.default('json'),
    active: outboundWebhookFields.active.default(true),
  })
  .strict();

export const outboundWebhookUpdateSchema = z
  .object({
    name: outboundWebhookFields.name.optional(),
    url: outboundWebhookFields.url.optional(),
    secret: outboundWebhookFields.secret.optional(),
    events: outboundWebhookFields.events.optional(),
    format: outboundWebhookFields.format.optional(),
    active: outboundWebhookFields.active.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'validation.noFields');

export const twoFactorCodeSchema = z
  .object({
    code: z.string().trim().min(4, 'validation.codeRequired').max(32, 'validation.codeRequired'),
  })
  .strict();

export const searchQuerySchema = z
  .string()
  .trim()
  .min(1)
  .max(80);

export const projectRefSchema = z.union([z.number().int().positive(), slugSchema]);

/* ---------- Bulk sync ---------- */

const projectUpsert = z
  .object({
    op: z.literal('upsert'),
    ref: projectRefSchema.optional(),
    name: projectFields.name.optional(),
    slug: projectFields.slug,
    description: projectFields.description,
    stack: projectFields.stack,
    repoUrl: projectFields.repoUrl,
    localUrl: projectFields.localUrl,
    port: projectFields.port,
    status: projectFields.status,
  })
  .strict();

const projectStatusOp = z
  .object({
    op: z.enum(['archive', 'restore']),
    ref: projectRefSchema,
  })
  .strict();

const taskUpsert = z
  .object({
    op: z.literal('upsert'),
    id: z.number().int().positive().optional(),
    project: projectRefSchema.optional(),
    title: z.string().trim().min(1).max(160).optional(),
    details: z.string().trim().max(3000).optional(),
    priority: z.enum(PRIORITIES).optional(),
    status: z.enum(TASK_STATUSES).optional(),
    position: z.number().int().min(0).max(10000).optional(),
    dueDate: optionalDateOnlySchema,
  })
  .strict();

const taskMove = z
  .object({
    op: z.literal('move'),
    id: z.number().int().positive(),
    status: z.enum(TASK_STATUSES),
    position: z.number().int().min(0).max(10000).optional(),
  })
  .strict();

const taskDelete = z
  .object({
    op: z.literal('delete'),
    id: z.number().int().positive(),
  })
  .strict();

const noteUpsert = z
  .object({
    op: z.literal('upsert'),
    id: z.number().int().positive().optional(),
    project: projectRefSchema.optional(),
    kind: z.enum(NOTE_KINDS).optional(),
    title: z.string().trim().min(1).max(120).optional(),
    body: z.string().trim().max(20000).optional(),
    url: optionalUrlSchema,
  })
  .strict();

const noteDelete = z
  .object({
    op: z.literal('delete'),
    id: z.number().int().positive(),
  })
  .strict();

export const syncSchema = z
  .object({
    projects: z.array(z.union([projectUpsert, projectStatusOp])).max(50).optional(),
    tasks: z.array(z.union([taskUpsert, taskMove, taskDelete])).max(200).optional(),
    notes: z.array(z.union([noteUpsert, noteDelete])).max(200).optional(),
    includeSnapshot: z.boolean().optional(),
  })
  .strict();

/* ---------- Export / import JSON ---------- */

const isoTimestampSchema = z
  .string()
  .trim()
  .max(40)
  .refine((value) => !Number.isNaN(Date.parse(value)), 'validation.isoTimestamp');

const exportProjectSchema = z
  .object({
    id: z.number().int().positive(),
    name: projectFields.name,
    slug: slugSchema,
    description: z.string().trim().max(1000).default(''),
    stack: stackSchema.default([]),
    repoUrl: optionalUrlSchema,
    localUrl: optionalUrlSchema,
    port: portSchema,
    status: z.enum(['ACTIVE', 'ARCHIVED']).default('ACTIVE'),
    color: projectFields.color.default('#8957e5'),
    createdAt: isoTimestampSchema.optional(),
    updatedAt: isoTimestampSchema.optional(),
    archivedAt: isoTimestampSchema.nullable().optional(),
  })
  .strict();

const exportTaskSchema = z
  .object({
    id: z.number().int().positive(),
    projectId: z.number().int().positive(),
    title: z.string().trim().min(1, 'validation.titleRequired').max(160, 'validation.max160'),
    details: z.string().trim().max(3000, 'validation.max3000').default(''),
    priority: z.enum(PRIORITIES).default('MEDIUM'),
    status: z.enum(TASK_STATUSES).default('TODO'),
    position: z.number().int().min(0).max(100000).default(0),
    dueDate: dateOnlySchema.nullable().optional(),
    agentContext: z.string().trim().max(4000, 'validation.max4000').default(''),
    agentReport: z.string().trim().max(4000, 'validation.max4000').default(''),
    agentReportAt: isoTimestampSchema.nullable().optional(),
    createdAt: isoTimestampSchema.optional(),
    updatedAt: isoTimestampSchema.optional(),
    completedAt: isoTimestampSchema.nullable().optional(),
  })
  .strict();

const VOICE_MIME_PATTERN = /^audio\/(webm|ogg|mp4|mpeg|wav|x-m4a|aac)(; ?codecs=[A-Za-z0-9.,_-]+)?$/;

export const voiceNoteCreateSchema = z
  .object({
    title: z.string().trim().min(1, 'validation.titleRequired').max(120, 'validation.max120'),
    transcript: z.string().trim().max(4000, 'validation.max4000').default(''),
    mime: z.string().max(100).regex(VOICE_MIME_PATTERN, 'validation.voiceMime'),
    durationMs: z.number().int().min(0).max(600000, 'validation.voiceDuration').default(0),
    audio: z.string().min(8, 'validation.voiceAudio').max(4000000, 'validation.voiceAudio').regex(/^[A-Za-z0-9+/]+={0,2}$/, 'validation.voiceAudio'),
  })
  .strict();

const exportNoteSchema = z
  .object({
    id: z.number().int().positive(),
    projectId: z.number().int().positive(),
    kind: z.enum(NOTE_KINDS).default('NOTE'),
    title: z.string().trim().min(1, 'validation.titleRequired').max(120, 'validation.max120'),
    body: z.string().trim().max(20000, 'validation.max20000').default(''),
    url: optionalUrlSchema,
    createdAt: isoTimestampSchema.optional(),
    updatedAt: isoTimestampSchema.optional(),
  })
  .strict();

/* ---------- Espace design ---------- */

export const DESIGN_ELEMENT_TYPES = ['stroke', 'highlighter', 'rect', 'ellipse', 'line', 'arrow', 'text', 'note', 'frame', 'image'];

const colorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, 'validation.designColor');

const designPointSchema = z
  .array(z.number().finite().min(-100000).max(100000))
  .min(2, 'validation.designElement')
  .max(3, 'validation.designElement');

const designElementBase = {
  id: z.string().trim().min(1).max(64),
  type: z.enum(DESIGN_ELEMENT_TYPES),
  color: colorSchema,
  strokeWidth: z.number().finite().min(0.5).max(120),
  opacity: z.number().finite().min(0.05).max(1).default(1),
};

export const designElementSchema = z
  .object({
    ...designElementBase,
    points: z.array(designPointSchema).max(20000).optional(),
    x: z.number().finite().min(-100000).max(100000).optional(),
    y: z.number().finite().min(-100000).max(100000).optional(),
    w: z.number().finite().min(-100000).max(100000).optional(),
    h: z.number().finite().min(-100000).max(100000).optional(),
    text: z.string().max(4000).optional(),
    fontSize: z.number().finite().min(6).max(400).optional(),
    fill: colorSchema.nullable().optional(),
    pressure: z.number().finite().min(0).max(1).optional(),
    groupId: z.string().trim().min(1).max(64).optional(),
    componentId: z.string().trim().min(1).max(64).optional(),
    flowTo: z.string().trim().min(1).max(64).optional(),
    frameId: z.string().trim().min(1).max(64).optional(),
    hidden: z.boolean().optional(),
    locked: z.boolean().optional(),
    name: z.string().trim().min(1).max(80).optional(),
    radius: z.number().finite().min(0).max(400).optional(),
    textAlign: z.enum(['left', 'center', 'right']).optional(),
    fontWeight: z.number().int().min(100).max(900).optional(),
    lineHeight: z.number().finite().min(0.8).max(3).optional(),
    clip: z.boolean().optional(),
    src: z
      .string()
      .max(1500000, 'validation.designImage')
      .regex(/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/, 'validation.designImage')
      .optional(),
  })
  .strict()
  .refine((element) => {
    if (element.type === 'stroke' || element.type === 'highlighter') {
      return Array.isArray(element.points) && element.points.length >= 2;
    }
    if (element.type === 'text') return typeof element.text === 'string' && element.text.trim().length > 0;
    if (element.type === 'note') return typeof element.text === 'string';
    if (element.type === 'frame') {
      return ['x', 'y', 'w', 'h'].every((key) => typeof element[key] === 'number') && !element.frameId;
    }
    if (element.type === 'image') {
      return ['x', 'y', 'w', 'h'].every((key) => typeof element[key] === 'number') && typeof element.src === 'string';
    }
    return ['x', 'y', 'w', 'h'].every((key) => typeof element[key] === 'number');
  }, 'validation.designElement');

export const designSceneSchema = z
  .object({
    elements: z.array(designElementSchema).max(4000, 'validation.designElementsMax'),
  })
  .strict();

export const designCreateSchema = z
  .object({
    title: z.string().trim().min(1, 'validation.titleRequired').max(80, 'validation.max80'),
    width: z.number().int().min(320).max(4096).default(1600),
    height: z.number().int().min(320).max(4096).default(1000),
    background: colorSchema.default('#0e0e10'),
    scene: designSceneSchema.default({ elements: [] }),
    projectId: z.number().int().positive().nullable().optional(),
  })
  .strict();

export const designUpdateSchema = z
  .object({
    title: z.string().trim().min(1, 'validation.titleRequired').max(80, 'validation.max80').optional(),
    width: z.number().int().min(320).max(4096).optional(),
    height: z.number().int().min(320).max(4096).optional(),
    background: colorSchema.optional(),
    projectId: z.number().int().positive().nullable().optional(),
    scene: designSceneSchema.optional(),
    thumbnail: z
      .string()
      .max(400000, 'validation.designThumbnail')
      .refine((value) => value === '' || /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value), 'validation.designThumbnail')
      .nullable()
      .optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'validation.noFields');

export const importSchema = z
  .object({
    format: z.literal('noyau-export', { message: 'validation.importFormat' }),
    version: z.literal(1, { message: 'validation.importVersion' }),
    exportedAt: isoTimestampSchema.optional(),
    data: z
      .object({
        projects: z.array(exportProjectSchema).max(500, 'validation.max500Projects'),
        tasks: z.array(exportTaskSchema).max(5000, 'validation.max5000Tasks'),
        notes: z.array(exportNoteSchema).max(5000, 'validation.max5000Notes'),
      })
      .strict(),
  })
  .strict();
