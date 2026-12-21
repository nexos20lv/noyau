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
  .min(2, 'Le slug doit contenir au moins 2 caractères.')
  .max(48, 'Le slug ne peut pas dépasser 48 caractères.')
  .regex(SLUG_RE, 'Slug invalide : lettres minuscules, chiffres et tirets, avec au moins une lettre.');

const httpUrlSchema = z
  .string()
  .trim()
  .max(500, 'URL trop longue.')
  .refine((value) => {
    try {
      const url = new URL(value);
      return url.protocol === 'http:' || url.protocol === 'https:';
    } catch {
      return false;
    }
  }, 'URL http(s) invalide.');

const optionalUrlSchema = z.preprocess(
  (value) => (value === '' ? null : value),
  httpUrlSchema.nullable().optional(),
);

const stackSchema = z
  .array(z.string().trim().min(1).max(24))
  .max(12, '12 technologies maximum.')
  .transform((items) => [...new Set(items.map((item) => item.replace(/\s+/g, ' ')))]);

const portSchema = z.preprocess(
  (value) => (value === '' ? null : value),
  z.number().int().min(1).max(65535).nullable().optional(),
);

const projectFields = {
  name: z.string().trim().min(1, 'Le nom est requis.').max(80, '80 caractères maximum.'),
  slug: slugSchema.optional(),
  description: z.string().trim().max(1000, '1000 caractères maximum.').optional(),
  stack: stackSchema.optional(),
  repoUrl: optionalUrlSchema,
  localUrl: optionalUrlSchema,
  port: portSchema,
  status: z.enum(['ACTIVE', 'ARCHIVED']).optional(),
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
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'Aucun champ à mettre à jour.');

export const taskCreateSchema = z
  .object({
    title: z.string().trim().min(1, 'Le titre est requis.').max(160, '160 caractères maximum.'),
    details: z.string().trim().max(3000, '3000 caractères maximum.').default(''),
    priority: z.enum(PRIORITIES).default('MEDIUM'),
    status: z.enum(TASK_STATUSES).default('TODO'),
  })
  .strict();

export const taskUpdateSchema = z
  .object({
    title: z.string().trim().min(1, 'Le titre est requis.').max(160, '160 caractères maximum.').optional(),
    details: z.string().trim().max(3000, '3000 caractères maximum.').optional(),
    priority: z.enum(PRIORITIES).optional(),
    status: z.enum(TASK_STATUSES).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'Aucun champ à mettre à jour.');

export const taskMoveSchema = z
  .object({
    status: z.enum(TASK_STATUSES),
    position: z.number().int().min(0).max(10000).optional(),
  })
  .strict();

const noteCreateFields = {
  kind: z.enum(NOTE_KINDS).default('NOTE'),
  title: z.string().trim().min(1, 'Le titre est requis.').max(120, '120 caractères maximum.'),
  body: z.string().trim().max(20000, '20000 caractères maximum.').default(''),
  url: optionalUrlSchema,
};

export const noteCreateSchema = z.object(noteCreateFields).strict();

export const noteUpdateSchema = z
  .object({
    kind: z.enum(NOTE_KINDS).optional(),
    title: z.string().trim().min(1, 'Le titre est requis.').max(120, '120 caractères maximum.').optional(),
    body: z.string().trim().max(20000, '20000 caractères maximum.').optional(),
    url: optionalUrlSchema,
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'Aucun champ à mettre à jour.');

export const keyCreateSchema = z
  .object({
    name: z.string().trim().min(1, 'Le nom est requis.').max(60, '60 caractères maximum.'),
    scopes: z
      .array(z.enum(SCOPES))
      .min(1, 'Sélectionnez au moins un scope.')
      .max(SCOPES.length)
      .transform((items) => [...new Set(items)]),
    expiresInDays: z.number().int().min(1).max(365).nullable().default(90),
  })
  .strict();

export const idParamSchema = z.coerce.number().int().positive();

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
