import { readFileSync } from 'node:fs';
import {
  CliError,
  NoyauApiError,
  NoyauClient,
  UsageError,
  formatError,
  requireApiKey,
  resolveConfig,
} from './client.js';
import { runMcpServer } from './mcp.js';

const VERSION = (() => {
  try {
    return JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version || '0.0.0';
  } catch {
    return '0.0.0';
  }
})();

const STATUS_LABELS = { TODO: 'À faire', IN_PROGRESS: 'En cours', DONE: 'Fait' };
const PRIORITY_SHORT = { HIGH: 'P1', MEDIUM: 'P2', LOW: 'P3' };

const STATUS_INPUT = {
  todo: 'TODO',
  'à faire': 'TODO',
  'a faire': 'TODO',
  'in_progress': 'IN_PROGRESS',
  'in-progress': 'IN_PROGRESS',
  inprogress: 'IN_PROGRESS',
  doing: 'IN_PROGRESS',
  'en cours': 'IN_PROGRESS',
  done: 'DONE',
  fait: 'DONE',
  termine: 'DONE',
  'terminé': 'DONE',
};

const PRIORITY_INPUT = {
  low: 'LOW',
  medium: 'MEDIUM',
  high: 'HIGH',
  p1: 'HIGH',
  p2: 'MEDIUM',
  p3: 'LOW',
  basse: 'LOW',
  moyenne: 'MEDIUM',
  haute: 'HIGH',
};

const KIND_INPUT = {
  note: 'NOTE',
  context: 'CONTEXT',
  contexte: 'CONTEXT',
  link: 'LINK',
  lien: 'LINK',
  command: 'COMMAND',
  commande: 'COMMAND',
  port: 'PORT',
  ports: 'PORT',
};

const HELP_TEXT = `NOYAU CLI — piloter NOYAU depuis le terminal

USAGE
  noyau <commande> [options]

VARIABLES D'ENVIRONNEMENT
  NOYAU_URL        URL de l'instance (défaut : http://127.0.0.1:3000)
  NOYAU_API_KEY    Clé API nyu_... (ou NOYAU_KEY)
  NOYAU_PROJECT    Projet par défaut (slug ou id) pour task add / note add
                   (si un seul projet actif existe, il est utilisé automatiquement)

COMMANDES
  status [--json]                                  Identité de la clé API
  projects [--all] [--json]                        Liste des projets (actifs par défaut)
  projects delete <projet> [--json]                Supprime un projet et tout son contenu
  tasks <projet> [--status <statut>] [--json]      Liste des tâches d'un projet
  task add [<projet>] <titre...> [options]         Ajoute une tâche
      --project <ref>  --details <texte>  --priority high|medium|low
      --status todo|in_progress|done  --due AAAA-MM-JJ  --json
  task move <projet> <id> <statut> [--json]        Déplace une tâche
  task done <projet> <id> [--json]                 Marque une tâche comme terminée
  notes <projet> [--kind <type>] [--json]          Liste des infos et notes
  note add [<projet>] <titre...> [options]         Ajoute une info ou une note
      --project <ref>  --kind note|context|link|command|port
      --body <texte|->  --url <url>  --json
  activity <projet> [--limit <n>] [--json]         Historique d'activité du projet
  today [--json]                                   Tâches en retard ou à échéance aujourd'hui
  mcp                                              Démarre le serveur MCP (JSON-RPC sur stdio) pour les IA
  help                                             Affiche cette aide
  --version                                        Affiche la version

EXEMPLES
  export NOYAU_URL="http://127.0.0.1:3000"
  export NOYAU_API_KEY="nyu_..."
  noyau task add orbite "Corriger le reconnect MQTT" --priority high --due 2026-12-31
  noyau task add "Titre seul si un seul projet actif" --due 2026-12-31
  noyau task done orbite 12
  noyau note add orbite "Lancer la stack" --kind command --body "npm run dev"
  noyau today

MCP
  Configurez votre client (Claude Desktop, Cursor…) avec la commande « noyau mcp »
  et les variables NOYAU_URL et NOYAU_API_KEY dans son environnement.
`;

function parseArgs(args, { booleans = [], values = [] } = {}) {
  const boolSet = new Set(booleans);
  const valueSet = new Set(values);
  const aliases = { '-j': '--json', '-p': '--project', '-a': '--all' };
  const flags = {};
  const positionals = [];

  for (let index = 0; index < args.length; index += 1) {
    let token = args[index];
    if (token === '--') {
      positionals.push(...args.slice(index + 1));
      break;
    }
    if (Object.prototype.hasOwnProperty.call(aliases, token)) token = aliases[token];
    if (token.startsWith('--')) {
      const eq = token.indexOf('=');
      const name = eq >= 0 ? token.slice(2, eq) : token.slice(2);
      const inline = eq >= 0 ? token.slice(eq + 1) : undefined;
      if (boolSet.has(name)) {
        if (inline !== undefined) throw new UsageError(`L'option --${name} n'accepte pas de valeur.`);
        flags[name] = true;
        continue;
      }
      if (valueSet.has(name)) {
        let value = inline;
        if (value === undefined) {
          index += 1;
          if (index >= args.length) throw new UsageError(`Valeur manquante pour --${name}.`);
          value = args[index];
        }
        flags[name] = value;
        continue;
      }
      throw new UsageError(`Option inconnue : --${name}.`);
    }
    if (token.startsWith('-') && token !== '-') throw new UsageError(`Option inconnue : ${token}.`);
    positionals.push(token);
  }
  return { flags, positionals };
}

function normalizeChoice(value, choices, label, allowedLabel) {
  const key = String(value ?? '').trim().toLowerCase();
  const normalized = choices[key];
  if (!normalized) {
    throw new UsageError(`${label} invalide : « ${value} ». Valeurs acceptées : ${allowedLabel}.`);
  }
  return normalized;
}

function parsePositiveInt(raw, label) {
  const text = String(raw ?? '').trim();
  if (!/^\d+$/.test(text) || Number(text) <= 0 || !Number.isSafeInteger(Number(text))) {
    throw new UsageError(`${label} invalide : entier positif attendu (reçu : « ${raw} »).`);
  }
  return Number(text);
}

function pad2(value) {
  return String(value).padStart(2, '0');
}

function padRight(value, width) {
  return String(value).padEnd(width);
}

function normalizeOptionalProject(flags, config, command) {
  if (Object.prototype.hasOwnProperty.call(flags, 'project')) {
    const project = String(flags.project ?? '').trim();
    if (!project) throw new UsageError(`${command} : --project ne peut pas être vide.`);
    return project;
  }
  return config.defaultProject || '';
}

async function resolveProjectAndTitle(positionals, flags, config, client, command) {
  const flagProject = normalizeOptionalProject(flags, config, command);
  if (flagProject) {
    const title = positionals.join(' ').trim();
    if (!title) throw new UsageError(`${command} : titre requis.`);
    return { project: flagProject, title };
  }
  if (positionals.length === 0) {
    throw new UsageError(`${command} : projet et titre requis.`);
  }
  if (positionals.length === 1) {
    const title = positionals[0].trim();
    if (!title) throw new UsageError(`${command} : titre requis.`);
    // Commande courte « noyau task add "…" » : projet déduit s'il n'y en a qu'un.
    let projects;
    try {
      projects = await client.get('/projects', { status: 'active' });
    } catch (error) {
      if (error instanceof NoyauApiError && error.status === 403) {
        throw new UsageError(`${command} : projet requis (définissez NOYAU_PROJECT ou utilisez --project <ref>, ou ajoutez le scope projects:read pour la détection automatique).`);
      }
      throw error;
    }
    const active = (Array.isArray(projects) ? projects : []).map((project) => project.slug || String(project.id));
    if (active.length === 1) return { project: active[0], title };
    if (active.length > 1) {
      throw new UsageError(`${command} : précisez le projet (<projet> avant le titre, --project <ref> ou NOYAU_PROJECT). Projets actifs : ${active.join(', ')}.`);
    }
    throw new UsageError(`${command} : aucun projet actif ; créez-en un ou définissez NOYAU_PROJECT.`);
  }
  const [project, ...rest] = positionals;
  const title = rest.join(' ').trim();
  if (!project.trim() || !title) throw new UsageError(`${command} : projet et titre requis.`);
  return { project: project.trim(), title };
}

function printJson(stdout, data) {
  stdout.write(`${JSON.stringify(data, null, 2)}\n`);
}

function formatLocalDate(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return String(iso);
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function formatLocalDateTime(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return String(iso);
  return `${formatLocalDate(iso)} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

function localDateOnly(date = new Date()) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

async function readStream(stream) {
  let data = '';
  if (typeof stream.setEncoding === 'function') stream.setEncoding('utf8');
  for await (const chunk of stream) data += chunk;
  return data;
}

function formatTasks(stdout, tasks) {
  if (!tasks.length) {
    stdout.write('Aucune tâche.\n');
    return;
  }
  for (const task of tasks) {
    const due = task.dueDate ? `  (échéance ${task.dueDate})` : '';
    stdout.write(
      `T—${pad2(task.id)}  [${PRIORITY_SHORT[task.priority] ?? task.priority}]  [${STATUS_LABELS[task.status] ?? task.status}]  ${task.title}${due}\n`,
    );
  }
}

function formatNotes(stdout, notes) {
  if (!notes.length) {
    stdout.write('Aucune info pour ce projet.\n');
    return;
  }
  for (const note of notes) {
    const raw = note.kind === 'LINK' ? note.url || '' : note.body || '';
    const excerpt = String(raw).replace(/\s+/g, ' ').trim();
    const short = excerpt.length > 70 ? `${excerpt.slice(0, 69)}…` : excerpt;
    stdout.write(`N—${pad2(note.id)}  [${padRight(note.kind, 7)}]  ${note.title}${short ? ` — ${short}` : ''}\n`);
  }
}

function formatActivity(stdout, entries) {
  if (!entries.length) {
    stdout.write('Aucune activité pour ce projet.\n');
    return;
  }
  for (const entry of entries) {
    const actor = entry.actor?.type === 'user'
      ? `Vous${entry.actor.email ? ` (${entry.actor.email})` : ''}`
      : entry.actor?.type === 'agent'
        ? `Agent ${entry.actor.name}${entry.actor.keyPrefix ? ` [${entry.actor.keyPrefix}]` : ''}`
        : 'Système';
    const undone = entry.undoneAt ? ' (annulée)' : '';
    stdout.write(`${formatLocalDateTime(entry.createdAt)}  ${actor} — ${entry.summary}${undone}\n`);
  }
}

async function cmdStatus(args, ctx) {
  const { flags, positionals } = parseArgs(args, { booleans: ['json'] });
  if (positionals.length) throw new UsageError('status n’accepte aucun argument.');
  const data = await ctx.client.get('/me');
  if (flags.json) {
    printJson(ctx.stdout, data);
    return 0;
  }
  const key = data?.key ?? {};
  ctx.stdout.write(`Clé : ${key.name ?? '—'}\n`);
  ctx.stdout.write(`Préfixe : ${key.prefix ?? '—'}\n`);
  ctx.stdout.write(`Scopes : ${Array.isArray(key.scopes) && key.scopes.length ? key.scopes.join(', ') : '—'}\n`);
  ctx.stdout.write(`Expiration : ${key.expiresAt ? formatLocalDate(key.expiresAt) : 'jamais'}\n`);
  return 0;
}

async function cmdProjects(args, ctx) {
  const { flags, positionals } = parseArgs(args, { booleans: ['json', 'all'] });
  if (positionals[0] === 'delete') {
    if (positionals.length !== 2) throw new UsageError('Usage : noyau projects delete <projet> [--json].');
    const deleted = await ctx.client.delete(`/projects/${encodeURIComponent(positionals[1])}`);
    if (flags.json) {
      printJson(ctx.stdout, deleted);
      return 0;
    }
    const label = deleted?.slug ? `/${deleted.slug}` : positionals[1];
    ctx.stdout.write(`Projet supprimé : ${label}${deleted?.name ? ` (${deleted.name})` : ''}\n`);
    return 0;
  }
  if (positionals.length) throw new UsageError('projects n’accepte aucun argument positionnel (sauf « projects delete <projet> »).');
  const projects = await ctx.client.get('/projects', { status: flags.all ? 'all' : 'active' });
  if (flags.json) {
    printJson(ctx.stdout, projects);
    return 0;
  }
  if (!projects.length) {
    ctx.stdout.write(flags.all ? 'Aucun projet.\n' : 'Aucun projet actif.\n');
    return 0;
  }
  for (const project of projects) {
    const status = project.status === 'ARCHIVED' ? 'ARCHIVÉ' : 'ACTIF';
    const counts = project.counts
      ? `  (${project.counts.done}/${project.counts.total} faites, ${project.counts.notes} note${project.counts.notes > 1 ? 's' : ''})`
      : '';
    ctx.stdout.write(`P—${pad2(project.id)}  ${padRight(`/${project.slug}`, 22)}  ${padRight(status, 8)}  ${project.name}${counts}\n`);
  }
  return 0;
}

async function cmdTasks(args, ctx) {
  const { flags, positionals } = parseArgs(args, { booleans: ['json'], values: ['status'] });
  if (positionals.length !== 1) throw new UsageError('Usage : noyau tasks <projet> [--status todo|in_progress|done] [--json].');
  const [project] = positionals;
  const status = flags.status !== undefined
    ? normalizeChoice(flags.status, STATUS_INPUT, 'Statut', 'todo, in_progress, done')
    : undefined;
  const tasks = await ctx.client.get(`/projects/${encodeURIComponent(project)}/tasks`, status ? { status } : undefined);
  if (flags.json) {
    printJson(ctx.stdout, tasks);
    return 0;
  }
  formatTasks(ctx.stdout, tasks);
  return 0;
}

async function cmdTaskAdd(args, ctx) {
  const { flags, positionals } = parseArgs(args, {
    booleans: ['json'],
    values: ['project', 'details', 'priority', 'status', 'due'],
  });
  const { project, title } = await resolveProjectAndTitle(positionals, flags, ctx.config, ctx.client, 'noyau task add');
  const body = { title };
  if (flags.details !== undefined) body.details = flags.details;
  if (flags.priority !== undefined) {
    body.priority = normalizeChoice(flags.priority, PRIORITY_INPUT, 'Priorité', 'low, medium, high');
  }
  if (flags.status !== undefined) {
    body.status = normalizeChoice(flags.status, STATUS_INPUT, 'Statut', 'todo, in_progress, done');
  }
  if (flags.due !== undefined) body.dueDate = flags.due;
  const task = await ctx.client.post(`/projects/${encodeURIComponent(project)}/tasks`, body);
  if (flags.json) {
    printJson(ctx.stdout, task);
    return 0;
  }
  const due = task.dueDate ? ` (échéance ${task.dueDate})` : '';
  ctx.stdout.write(`Tâche T—${pad2(task.id)} ajoutée : ${task.title}${due}\n`);
  return 0;
}

async function cmdTaskMove(args, ctx, { done = false } = {}) {
  const { flags, positionals } = parseArgs(args, { booleans: ['json'] });
  if (done) {
    if (positionals.length !== 2) throw new UsageError('Usage : noyau task done <projet> <id> [--json].');
  } else if (positionals.length !== 3) {
    throw new UsageError('Usage : noyau task move <projet> <id> <statut> [--json].');
  }
  const [project, rawId, rawStatus] = positionals;
  const id = parsePositiveInt(rawId, 'Identifiant de tâche');
  const status = done
    ? 'DONE'
    : normalizeChoice(rawStatus, STATUS_INPUT, 'Statut', 'todo, in_progress, done');
  const task = await ctx.client.post(`/projects/${encodeURIComponent(project)}/tasks/${id}/move`, { status });
  if (flags.json) {
    printJson(ctx.stdout, task);
    return 0;
  }
  ctx.stdout.write(`Tâche T—${pad2(task.id)} déplacée : ${STATUS_LABELS[task.status] ?? task.status} — ${task.title}\n`);
  return 0;
}

async function cmdTask(args, ctx) {
  const [action, ...rest] = args;
  if (action === 'add') return cmdTaskAdd(rest, ctx);
  if (action === 'move') return cmdTaskMove(rest, ctx);
  if (action === 'done') return cmdTaskMove(rest, ctx, { done: true });
  if (!action) throw new UsageError('Action requise : noyau task add|move|done …');
  throw new UsageError(`Action inconnue pour task : « ${action} ». Utilisez add, move ou done.`);
}

async function cmdNotes(args, ctx) {
  const { flags, positionals } = parseArgs(args, { booleans: ['json'], values: ['kind'] });
  if (positionals.length !== 1) throw new UsageError('Usage : noyau notes <projet> [--kind note|context|link|command|port] [--json].');
  const [project] = positionals;
  const kind = flags.kind !== undefined
    ? normalizeChoice(flags.kind, KIND_INPUT, 'Type d’info', 'note, context, link, command, port')
    : undefined;
  const notes = await ctx.client.get(`/projects/${encodeURIComponent(project)}/notes`, kind ? { kind } : undefined);
  if (flags.json) {
    printJson(ctx.stdout, notes);
    return 0;
  }
  formatNotes(ctx.stdout, notes);
  return 0;
}

async function cmdNoteAdd(args, ctx) {
  const { flags, positionals } = parseArgs(args, {
    booleans: ['json'],
    values: ['project', 'kind', 'body', 'url'],
  });
  const { project, title } = await resolveProjectAndTitle(positionals, flags, ctx.config, ctx.client, 'noyau note add');
  const kind = flags.kind !== undefined
    ? normalizeChoice(flags.kind, KIND_INPUT, 'Type d’info', 'note, context, link, command, port')
    : 'NOTE';
  let body = '';
  if (flags.body === '-') {
    body = await readStream(ctx.stdin);
  } else if (flags.body !== undefined) {
    body = flags.body;
  }
  const url = flags.url !== undefined ? String(flags.url).trim() : '';
  if (kind === 'LINK') {
    if (!url) throw new UsageError('Type LINK : --url <url> est requis.');
  } else if (!body.trim()) {
    throw new UsageError('Contenu requis : --body "<texte>" (ou --body - pour lire sur l’entrée standard).');
  }
  const payload = { kind, title, body: body.trim() };
  if (url) payload.url = url;
  const note = await ctx.client.post(`/projects/${encodeURIComponent(project)}/notes`, payload);
  if (flags.json) {
    printJson(ctx.stdout, note);
    return 0;
  }
  ctx.stdout.write(`Info N—${pad2(note.id)} ajoutée : ${note.title}\n`);
  return 0;
}

async function cmdActivity(args, ctx) {
  const { flags, positionals } = parseArgs(args, { booleans: ['json'], values: ['limit'] });
  if (positionals.length !== 1) throw new UsageError('Usage : noyau activity <projet> [--limit <n>] [--json].');
  const [project] = positionals;
  let limit;
  if (flags.limit !== undefined) {
    if (!/^\d+$/.test(String(flags.limit)) || Number(flags.limit) < 1 || Number(flags.limit) > 200) {
      throw new UsageError('--limit doit être un entier entre 1 et 200.');
    }
    limit = Number(flags.limit);
  }
  const entries = await ctx.client.get(
    `/projects/${encodeURIComponent(project)}/activity`,
    limit ? { limit } : undefined,
  );
  if (flags.json) {
    printJson(ctx.stdout, entries);
    return 0;
  }
  formatActivity(ctx.stdout, entries);
  return 0;
}

async function cmdToday(args, ctx) {
  const { flags, positionals } = parseArgs(args, { booleans: ['json'] });
  if (positionals.length) throw new UsageError('today n’accepte aucun argument.');
  const snapshot = await ctx.client.get('/sync');
  if (!Array.isArray(snapshot?.tasks)) {
    throw new CliError('La clé API n’a pas le scope tasks:read (le snapshot ne contient pas les tâches).');
  }
  const today = localDateOnly();
  const projectNames = new Map((snapshot.projects ?? []).map((project) => [project.id, project.name]));
  // When projects:read is available, mirror the UI agenda and skip archived projects.
  const activeProjectIds = Array.isArray(snapshot.projects)
    ? new Set(snapshot.projects.filter((project) => project && project.status !== 'ARCHIVED').map((project) => project.id))
    : null;
  const priorityOrder = { HIGH: 0, MEDIUM: 1, LOW: 2 };
  const open = snapshot.tasks.filter((task) => task
    && task.status !== 'DONE'
    && task.dueDate
    && task.dueDate <= today
    && (!activeProjectIds || activeProjectIds.has(task.projectId)));
  const sortDue = (left, right) => {
    if (left.dueDate !== right.dueDate) return left.dueDate < right.dueDate ? -1 : 1;
    const pa = priorityOrder[left.priority] ?? 9;
    const pb = priorityOrder[right.priority] ?? 9;
    if (pa !== pb) return pa - pb;
    if ((left.position ?? 0) !== (right.position ?? 0)) return (left.position ?? 0) - (right.position ?? 0);
    return left.id - right.id;
  };
  const enrich = (task) => ({
    ...task,
    projectName: projectNames.get(task.projectId) ?? `Projet #${task.projectId}`,
  });
  const overdue = open.filter((task) => task.dueDate < today).sort(sortDue).map(enrich);
  const dueToday = open.filter((task) => task.dueDate === today).sort(sortDue).map(enrich);

  if (flags.json) {
    printJson(ctx.stdout, { today, overdue, dueToday });
    return 0;
  }
  ctx.stdout.write(`AUJOURD'HUI — ${today}\n`);
  if (!overdue.length && !dueToday.length) {
    ctx.stdout.write('Rien d’échu aujourd’hui.\n');
    return 0;
  }
  const printGroup = (title, items, withDue) => {
    ctx.stdout.write(`${title} (${items.length})\n`);
    for (const task of items) {
      const due = withDue ? `  (échéance ${task.dueDate})` : '';
      ctx.stdout.write(
        `  T—${pad2(task.id)}  [${PRIORITY_SHORT[task.priority] ?? task.priority}]  [${STATUS_LABELS[task.status] ?? task.status}]  ${task.projectName} — ${task.title}${due}\n`,
      );
    }
  };
  if (overdue.length) printGroup('En retard', overdue, true);
  if (dueToday.length) printGroup('Aujourd’hui', dueToday, false);
  return 0;
}

export async function main(argv = [], io = {}) {
  const stdout = io.stdout ?? process.stdout;
  const stderr = io.stderr ?? process.stderr;
  const stdin = io.stdin ?? process.stdin;
  const env = io.env ?? process.env;
  const [first, ...rest] = argv;

  if (!first || first === 'help' || first === '--help' || first === '-h') {
    stdout.write(HELP_TEXT);
    return 0;
  }
  if (first === '--version' || first === '-V' || first === 'version') {
    stdout.write(`noyau ${VERSION}\n`);
    return 0;
  }
  if (argv.includes('--help') || argv.includes('-h')) {
    stdout.write(HELP_TEXT);
    return 0;
  }

  try {
    const config = resolveConfig(env);
    const client = new NoyauClient({ url: config.url, key: config.key });
    const ctx = { client, config, stdout, stderr, stdin, env };

    if (first === 'mcp') {
      if (rest.length) throw new UsageError('mcp n’accepte aucun argument.');
      requireApiKey(config.key);
      await runMcpServer({ client, version: VERSION, stdin, stdout, stderr });
      return 0;
    }

    let code;
    switch (first) {
      case 'status':
        code = await cmdStatus(rest, ctx);
        break;
      case 'projects':
        code = await cmdProjects(rest, ctx);
        break;
      case 'tasks':
        code = await cmdTasks(rest, ctx);
        break;
      case 'task':
        code = await cmdTask(rest, ctx);
        break;
      case 'notes':
        code = await cmdNotes(rest, ctx);
        break;
      case 'note': {
        const [action, ...noteArgs] = rest;
        if (action !== 'add') {
          throw new UsageError('Action requise pour note : noyau note add [<projet>] <titre...> [options].');
        }
        code = await cmdNoteAdd(noteArgs, ctx);
        break;
      }
      case 'activity':
        code = await cmdActivity(rest, ctx);
        break;
      case 'today':
        code = await cmdToday(rest, ctx);
        break;
      default:
        throw new UsageError(`Commande inconnue : « ${first} ».`);
    }
    return code ?? 0;
  } catch (error) {
    if (error instanceof UsageError) {
      stderr.write(`Erreur : ${error.message}\n`);
      stderr.write('Aide : noyau help\n');
      return error.exitCode ?? 2;
    }
    if (error instanceof CliError || error instanceof NoyauApiError) {
      stderr.write(`${formatError(error)}\n`);
      if (env.NOYAU_DEBUG === '1' && error.stack) stderr.write(`${error.stack}\n`);
      return error.exitCode ?? 1;
    }
    stderr.write(`Erreur inattendue : ${error?.message || error}\n`);
    if (env.NOYAU_DEBUG === '1' && error?.stack) stderr.write(`${error.stack}\n`);
    return 1;
  }
}
