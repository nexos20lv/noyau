import readline from 'node:readline';
import { CliError, formatError } from './client.js';

export const PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const DEFAULT_PROTOCOL_VERSION = PROTOCOL_VERSIONS[0];

const PRIORITY_ENUM = ['LOW', 'MEDIUM', 'HIGH'];
const STATUS_ENUM = ['TODO', 'IN_PROGRESS', 'DONE'];
const KIND_ENUM = ['NOTE', 'CONTEXT', 'LINK', 'COMMAND', 'PORT'];
const PROJECT_STATUS_ENUM = ['ACTIVE', 'ARCHIVED'];

const INSTRUCTIONS = `Serveur MCP de NOYAU (projets, tâches, notes).
Utilisez noyau_get_snapshot pour lire l'état complet, puis noyau_sync pour appliquer un lot atomique de modifications.
Les dates d'échéance (dueDate) utilisent le format AAAA-MM-JJ.
Une erreur d'autorisation, de validation ou de limite est renvoyée avec isError=true : lisez le message et n'essayez pas en boucle.`;

const projectProp = {
  type: 'string',
  minLength: 1,
  description: 'Projet ciblé : slug ou identifiant numérique.',
};
const taskIdProp = {
  type: 'integer',
  minimum: 1,
  description: 'Identifiant numérique de la tâche.',
};
const noteIdProp = {
  type: 'integer',
  minimum: 1,
  description: 'Identifiant numérique de l’info ou de la note.',
};
const priorityProp = { type: 'string', enum: PRIORITY_ENUM, description: 'Priorité : LOW, MEDIUM ou HIGH.' };
const statusProp = { type: 'string', enum: STATUS_ENUM, description: 'Statut : TODO, IN_PROGRESS ou DONE.' };
const kindProp = { type: 'string', enum: KIND_ENUM, description: 'Type : NOTE, CONTEXT, LINK, COMMAND ou PORT.' };
const dueDateProp = {
  type: ['string', 'null'],
  pattern: '^\\d{4}-\\d{2}-\\d{2}$',
  description: 'Date d’échéance AAAA-MM-JJ, ou null pour effacer.',
};

function objectSchema(properties, required = []) {
  const schema = { type: 'object', properties };
  if (required.length) schema.required = required;
  schema.additionalProperties = false;
  return schema;
}

function pickDefined(source, keys) {
  const output = {};
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(source, key) && source[key] !== undefined) output[key] = source[key];
  }
  return output;
}

function projectPath(args, suffix = '') {
  return `/projects/${encodeURIComponent(String(args.project))}${suffix}`;
}

function positiveId(value, name) {
  const id = typeof value === 'number' ? value : Number(String(value ?? '').trim());
  if (!Number.isInteger(id) || id <= 0) {
    throw new CliError(`${name} doit être un entier positif.`);
  }
  return id;
}

function buildTools(client) {
  return [
    {
      name: 'noyau_whoami',
      description: 'Identité et scopes de la clé API utilisée (GET /me).',
      inputSchema: objectSchema({}),
      annotations: { title: 'Identité de la clé', readOnlyHint: true, openWorldHint: false },
      handler: () => client.get('/me'),
    },
    {
      name: 'noyau_get_snapshot',
      description: 'Lit l’état complet autorisé par la clé : projets, tâches et notes (GET /sync). À utiliser avant d’écrire.',
      inputSchema: objectSchema({}),
      annotations: { title: 'Snapshot complet', readOnlyHint: true, openWorldHint: false },
      handler: () => client.get('/sync'),
    },
    {
      name: 'noyau_list_projects',
      description: 'Liste les projets. Filtre status (active, archived, all) et recherche q.',
      inputSchema: objectSchema({
        status: { type: 'string', enum: ['active', 'archived', 'all'], description: 'Filtre : active (défaut), archived ou all.' },
        q: { type: 'string', maxLength: 80, description: 'Recherche dans le nom, le slug et la description.' },
      }),
      annotations: { title: 'Lister les projets', readOnlyHint: true, openWorldHint: false },
      handler: (args) => client.get('/projects', pickDefined(args, ['status', 'q'])),
    },
    {
      name: 'noyau_get_project',
      description: 'Lit un projet avec ses compteurs de tâches et de notes.',
      inputSchema: objectSchema({ project: projectProp }, ['project']),
      annotations: { title: 'Lire un projet', readOnlyHint: true, openWorldHint: false },
      handler: (args) => client.get(projectPath(args)),
    },
    {
      name: 'noyau_create_project',
      description: 'Crée un projet. Le slug est généré depuis le nom s’il est omis.',
      inputSchema: objectSchema(
        {
          name: { type: 'string', minLength: 1, maxLength: 80 },
          slug: { type: 'string', maxLength: 48, description: 'Lettres minuscules, chiffres et tirets.' },
          description: { type: 'string', maxLength: 1000 },
          stack: { type: 'array', items: { type: 'string', maxLength: 24 }, maxItems: 12 },
          repoUrl: { type: ['string', 'null'], maxLength: 500 },
          localUrl: { type: ['string', 'null'], maxLength: 500 },
          port: { type: ['integer', 'null'], minimum: 1, maximum: 65535 },
          status: { type: 'string', enum: PROJECT_STATUS_ENUM },
        },
        ['name'],
      ),
      annotations: { title: 'Créer un projet', readOnlyHint: false, destructiveHint: false, openWorldHint: false },
      handler: (args) => client.post('/projects', pickDefined(args, ['name', 'slug', 'description', 'stack', 'repoUrl', 'localUrl', 'port', 'status'])),
    },
    {
      name: 'noyau_update_project',
      description: 'Modifie un projet (champs fournis uniquement). status=ARCHIVED archive, status=ACTIVE restaure.',
      inputSchema: objectSchema(
        {
          project: projectProp,
          name: { type: 'string', minLength: 1, maxLength: 80 },
          slug: { type: 'string', maxLength: 48 },
          description: { type: 'string', maxLength: 1000 },
          stack: { type: 'array', items: { type: 'string', maxLength: 24 }, maxItems: 12 },
          repoUrl: { type: ['string', 'null'], maxLength: 500 },
          localUrl: { type: ['string', 'null'], maxLength: 500 },
          port: { type: ['integer', 'null'], minimum: 1, maximum: 65535 },
          status: { type: 'string', enum: PROJECT_STATUS_ENUM },
        },
        ['project'],
      ),
      annotations: { title: 'Modifier un projet', readOnlyHint: false, destructiveHint: false, openWorldHint: false },
      handler: (args) => client.patch(projectPath(args), pickDefined(args, ['name', 'slug', 'description', 'stack', 'repoUrl', 'localUrl', 'port', 'status'])),
    },
    {
      name: 'noyau_list_tasks',
      description: 'Liste les tâches d’un projet, avec filtre de statut optionnel.',
      inputSchema: objectSchema(
        {
          project: projectProp,
          status: { ...statusProp, description: 'Filtre de statut : TODO, IN_PROGRESS ou DONE.' },
        },
        ['project'],
      ),
      annotations: { title: 'Lister les tâches', readOnlyHint: true, openWorldHint: false },
      handler: (args) => client.get(projectPath(args, '/tasks'), pickDefined(args, ['status'])),
    },
    {
      name: 'noyau_create_task',
      description: 'Crée une tâche dans un projet (ajoutée en fin de colonne). dueDate au format AAAA-MM-JJ.',
      inputSchema: objectSchema(
        {
          project: projectProp,
          title: { type: 'string', minLength: 1, maxLength: 160 },
          details: { type: 'string', maxLength: 3000 },
          priority: priorityProp,
          status: statusProp,
          dueDate: dueDateProp,
        },
        ['project', 'title'],
      ),
      annotations: { title: 'Créer une tâche', readOnlyHint: false, destructiveHint: false, openWorldHint: false },
      handler: (args) => client.post(projectPath(args, '/tasks'), pickDefined(args, ['title', 'details', 'priority', 'status', 'dueDate'])),
    },
    {
      name: 'noyau_update_task',
      description: 'Modifie une tâche (champs fournis uniquement). dueDate=null efface l’échéance.',
      inputSchema: objectSchema(
        {
          project: projectProp,
          taskId: taskIdProp,
          title: { type: 'string', minLength: 1, maxLength: 160 },
          details: { type: 'string', maxLength: 3000 },
          priority: priorityProp,
          status: statusProp,
          dueDate: dueDateProp,
        },
        ['project', 'taskId'],
      ),
      annotations: { title: 'Modifier une tâche', readOnlyHint: false, destructiveHint: false, openWorldHint: false },
      handler: (args) => client.patch(projectPath(args, `/tasks/${positiveId(args.taskId, 'taskId')}`), pickDefined(args, ['title', 'details', 'priority', 'status', 'dueDate'])),
    },
    {
      name: 'noyau_move_task',
      description: 'Déplace une tâche vers un statut, éventuellement à une position précise (0 = début).',
      inputSchema: objectSchema(
        {
          project: projectProp,
          taskId: taskIdProp,
          status: statusProp,
          position: { type: 'integer', minimum: 0, maximum: 10000, description: 'Position dans la colonne cible (défaut : fin).' },
        },
        ['project', 'taskId', 'status'],
      ),
      annotations: { title: 'Déplacer une tâche', readOnlyHint: false, destructiveHint: false, openWorldHint: false },
      handler: (args) => client.post(projectPath(args, `/tasks/${positiveId(args.taskId, 'taskId')}/move`), pickDefined(args, ['status', 'position'])),
    },
    {
      name: 'noyau_delete_task',
      description: 'Supprime définitivement une tâche.',
      inputSchema: objectSchema({ project: projectProp, taskId: taskIdProp }, ['project', 'taskId']),
      annotations: { title: 'Supprimer une tâche', readOnlyHint: false, destructiveHint: true, openWorldHint: false },
      handler: (args) => client.delete(projectPath(args, `/tasks/${positiveId(args.taskId, 'taskId')}`)),
    },
    {
      name: 'noyau_list_notes',
      description: 'Liste les infos et notes d’un projet, avec filtre de type optionnel.',
      inputSchema: objectSchema(
        {
          project: projectProp,
          kind: { ...kindProp, description: 'Filtre de type : NOTE, CONTEXT, LINK, COMMAND ou PORT.' },
        },
        ['project'],
      ),
      annotations: { title: 'Lister les notes', readOnlyHint: true, openWorldHint: false },
      handler: (args) => client.get(projectPath(args, '/notes'), pickDefined(args, ['kind'])),
    },
    {
      name: 'noyau_create_note',
      description: 'Ajoute une info ou note. Pour kind=LINK, url est requise ; pour les autres types, body est requis.',
      inputSchema: objectSchema(
        {
          project: projectProp,
          kind: kindProp,
          title: { type: 'string', minLength: 1, maxLength: 120 },
          body: { type: 'string', maxLength: 20000 },
          url: { type: ['string', 'null'], maxLength: 500 },
        },
        ['project', 'title'],
      ),
      annotations: { title: 'Créer une note', readOnlyHint: false, destructiveHint: false, openWorldHint: false },
      handler: (args) => client.post(projectPath(args, '/notes'), pickDefined(args, ['kind', 'title', 'body', 'url'])),
    },
    {
      name: 'noyau_update_note',
      description: 'Modifie une info ou note (champs fournis uniquement).',
      inputSchema: objectSchema(
        {
          project: projectProp,
          noteId: noteIdProp,
          kind: kindProp,
          title: { type: 'string', minLength: 1, maxLength: 120 },
          body: { type: 'string', maxLength: 20000 },
          url: { type: ['string', 'null'], maxLength: 500 },
        },
        ['project', 'noteId'],
      ),
      annotations: { title: 'Modifier une note', readOnlyHint: false, destructiveHint: false, openWorldHint: false },
      handler: (args) => client.patch(projectPath(args, `/notes/${positiveId(args.noteId, 'noteId')}`), pickDefined(args, ['kind', 'title', 'body', 'url'])),
    },
    {
      name: 'noyau_delete_note',
      description: 'Supprime définitivement une info ou note.',
      inputSchema: objectSchema({ project: projectProp, noteId: noteIdProp }, ['project', 'noteId']),
      annotations: { title: 'Supprimer une note', readOnlyHint: false, destructiveHint: true, openWorldHint: false },
      handler: (args) => client.delete(projectPath(args, `/notes/${positiveId(args.noteId, 'noteId')}`)),
    },
    {
      name: 'noyau_sync',
      description: 'Lot atomique d’opérations (POST /sync). projects: [{op:"upsert", ref?, ...}|{op:"archive"|"restore", ref}], tasks: [{op:"upsert", id?, project?, title?, details?, priority?, status?, position?, dueDate?}|{op:"move", id, status, position?}|{op:"delete", id}], notes: [{op:"upsert", id?, project?, kind?, title?, body?, url?}|{op:"delete", id}]. includeSnapshot=true renvoie l’état complet final.',
      inputSchema: objectSchema({
        projects: { type: 'array', maxItems: 50, items: { type: 'object' }, description: 'Opérations sur les projets.' },
        tasks: { type: 'array', maxItems: 200, items: { type: 'object' }, description: 'Opérations sur les tâches.' },
        notes: { type: 'array', maxItems: 200, items: { type: 'object' }, description: 'Opérations sur les notes.' },
        includeSnapshot: { type: 'boolean', description: 'Renvoie le snapshot final des sections autorisées.' },
      }),
      annotations: { title: 'Synchronisation groupée', readOnlyHint: false, destructiveHint: true, openWorldHint: false },
      handler: (args) => client.post('/sync', pickDefined(args, ['projects', 'tasks', 'notes', 'includeSnapshot'])),
    },
    {
      name: 'noyau_list_activity',
      description: 'Historique d’activité d’un projet (qui a créé, modifié, déplacé ou supprimé des éléments).',
      inputSchema: objectSchema(
        {
          project: projectProp,
          limit: { type: 'integer', minimum: 1, maximum: 200, description: 'Nombre d’entrées à renvoyer (défaut 50).' },
        },
        ['project'],
      ),
      annotations: { title: 'Historique d’activité', readOnlyHint: true, openWorldHint: false },
      handler: (args) => client.get(projectPath(args, '/activity'), pickDefined(args, ['limit'])),
    },
  ];
}

function validateArguments(tool, args) {
  const properties = tool.inputSchema.properties ?? {};
  const unknown = Object.keys(args).filter((key) => !Object.prototype.hasOwnProperty.call(properties, key));
  if (unknown.length) {
    const accepted = Object.keys(properties);
    const hint = accepted.length ? ` Arguments acceptés : ${accepted.join(', ')}.` : ' Cet outil n’accepte aucun argument.';
    throw new CliError(`Argument(s) inconnu(s) : ${unknown.join(', ')}.${hint}`);
  }
  for (const name of tool.inputSchema.required ?? []) {
    const value = args[name];
    if (value === undefined || value === null || value === '') {
      throw new CliError(`Argument requis manquant : ${name}.`);
    }
  }
}

function rpcError(id, code, message) {
  return { jsonrpc: '2.0', id: id ?? null, error: { code, message } };
}

export async function runMcpServer({
  client,
  version = '0.0.0',
  stdin = process.stdin,
  stdout = process.stdout,
  stderr = process.stderr,
} = {}) {
  const tools = buildTools(client);
  const toolsByName = new Map(tools.map((tool) => [tool.name, tool]));
  const toolDefinitions = tools.map(({ name, description, inputSchema, annotations }) => ({
    name,
    description,
    inputSchema,
    ...(annotations ? { annotations } : {}),
  }));

  const write = (message) => {
    stdout.write(`${JSON.stringify(message)}\n`);
  };

  async function handleMessage(message) {
    if (!message || typeof message !== 'object' || Array.isArray(message)) {
      write(rpcError(null, -32600, 'Requête JSON-RPC invalide.'));
      return;
    }
    const { id, method, params } = message;
    const isNotification = id === undefined;
    if (typeof method !== 'string' || !method) {
      if (!isNotification) write(rpcError(id, -32600, 'Méthode JSON-RPC manquante.'));
      return;
    }
    // Notifications (notifications/initialized, notifications/cancelled, …): no response.
    if (isNotification) return;

    if (method === 'initialize') {
      const requested = typeof params?.protocolVersion === 'string' ? params.protocolVersion : '';
      const protocolVersion = PROTOCOL_VERSIONS.includes(requested) ? requested : DEFAULT_PROTOCOL_VERSION;
      write({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion,
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'noyau', version },
          instructions: INSTRUCTIONS,
        },
      });
      return;
    }

    if (method === 'ping') {
      write({ jsonrpc: '2.0', id, result: {} });
      return;
    }

    if (method === 'tools/list') {
      write({ jsonrpc: '2.0', id, result: { tools: toolDefinitions } });
      return;
    }

    if (method === 'tools/call') {
      if (!params || typeof params !== 'object' || typeof params.name !== 'string' || !params.name) {
        write(rpcError(id, -32602, 'Paramètres invalides : name requis.'));
        return;
      }
      const tool = toolsByName.get(params.name);
      if (!tool) {
        write({
          jsonrpc: '2.0',
          id,
          result: { content: [{ type: 'text', text: `Outil inconnu : ${params.name}.` }], isError: true },
        });
        return;
      }
      const args = params.arguments ?? {};
      if (args === null || typeof args !== 'object' || Array.isArray(args)) {
        write(rpcError(id, -32602, 'Paramètres invalides : arguments doit être un objet.'));
        return;
      }
      let result;
      try {
        validateArguments(tool, args);
        const data = await tool.handler(args);
        result = { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
      } catch (error) {
        result = { content: [{ type: 'text', text: formatError(error) }], isError: true };
      }
      write({ jsonrpc: '2.0', id, result });
      return;
    }

    write(rpcError(id, -32601, `Méthode inconnue : ${method}.`));
  }

  async function handleLine(line) {
    const trimmed = line.replace(/^\uFEFF/, '').trim();
    if (!trimmed) return;
    let message;
    try {
      message = JSON.parse(trimmed);
    } catch {
      write(rpcError(null, -32700, 'JSON invalide.'));
      return;
    }
    try {
      await handleMessage(message);
    } catch (error) {
      const id = message && typeof message === 'object' && !Array.isArray(message) ? message.id : null;
      if (id !== undefined) {
        write(rpcError(id, -32603, 'Erreur interne du serveur MCP.'));
      }
      stderr.write(`[noyau mcp] ${error?.stack || error}\n`);
    }
  }

  const rl = readline.createInterface({ input: stdin, crlfDelay: Infinity, terminal: false });
  let chain = Promise.resolve();
  rl.on('line', (line) => {
    chain = chain.then(() => handleLine(line));
  });
  await new Promise((resolve) => rl.once('close', resolve));
  await chain;
  // Flush stdout before returning so the process can exit without truncating a response.
  if (typeof stdout.write === 'function') {
    await new Promise((resolve) => stdout.write('', () => resolve()));
  }
}
