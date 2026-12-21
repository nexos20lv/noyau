import readline from 'node:readline';
import { formatError } from './client.js';
import { createMcpHandler } from '../shared/mcp.js';

export { PROTOCOL_VERSIONS } from '../shared/mcp.js';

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
  const handler = createMcpHandler({ client, version, formatError });

  const write = (message) => {
    stdout.write(`${JSON.stringify(message)}\n`);
  };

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
      const response = await handler.handleMessage(message);
      if (response) write(response);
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
