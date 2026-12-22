#!/usr/bin/env node
import { main } from '../cli/index.js';

// Sortie propre quand la sortie standard est fermée par un pipe (ex. « | head »).
process.stdout.on('error', (error) => {
  if (error.code === 'EPIPE') process.exit(0);
});

const exitCode = await main(process.argv.slice(2));
if (typeof exitCode === 'number') process.exitCode = exitCode;
