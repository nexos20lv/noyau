import { config, configWarnings } from './config.js';
import { closeDatabase } from './db.js';
import { cleanupExpiredSessions } from './auth.js';
import { createApp } from './app.js';
import { closeEventStreams } from './services/events.js';
import { startReminderScheduler } from './services/reminders.js';
import { startAutoUpdater } from './services/updater.js';
import { flushOutboundWebhooks } from './services/outboundWebhooks.js';

const app = createApp();
const reminderScheduler = startReminderScheduler();
const autoUpdater = startAutoUpdater();
const server = app.listen(config.port, config.host, () => {
  console.log(`[noyau] écoute sur http://${config.host}:${config.port} (${config.nodeEnv})`);
  console.log(`[noyau] données : ${config.dataDir}`);
  for (const warning of configWarnings) console.warn(`[noyau] avertissement : ${warning}`);
});

let shuttingDown = false;

function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[noyau] ${signal} reçu — fermeture en cours…`);

  // Close SSE streams first so server.close() does not wait for open EventSource clients.
  closeEventStreams();
  reminderScheduler?.stop();
  autoUpdater?.stop();

  const forceTimer = setTimeout(() => {
    console.error('[noyau] fermeture forcée après 10 s.');
    server.closeAllConnections?.();
    try {
      if (server.listening) server.close();
    } catch {
      // ignore
    }
    try {
      closeDatabase();
    } catch (error) {
      console.error('[noyau] erreur lors de la fermeture de la base :', error.message);
    }
    process.exit(1);
  }, 10_000);
  forceTimer.unref();

  server.close(async (error) => {
    clearTimeout(forceTimer);
    try {
      await flushOutboundWebhooks();
    } catch {
      // Ignore queued delivery failures during shutdown.
    }
    try {
      closeDatabase();
      console.log('[noyau] base fermée proprement. À bientôt.');
    } catch (dbError) {
      console.error('[noyau] erreur lors de la fermeture de la base :', dbError.message);
      process.exitCode = 1;
    }
    if (error) {
      console.error('[noyau] erreur serveur :', error.message);
      process.exitCode = 1;
    }
    process.exit(process.exitCode ?? 0);
  });

  // Ask keep-alive clients to release idle sockets.
  server.closeIdleConnections?.();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('uncaughtException', (error) => {
  console.error('[noyau] exception non gérée :', error);
  shutdown('uncaughtException');
});
process.on('unhandledRejection', (reason) => {
  console.error('[noyau] promesse rejetée non gérée :', reason);
});

try {
  cleanupExpiredSessions();
} catch (error) {
  console.error('[noyau] nettoyage des sessions impossible :', error.message);
}
const cleanupTimer = setInterval(() => {
  try {
    cleanupExpiredSessions();
  } catch (error) {
    console.error('[noyau] nettoyage des sessions impossible :', error.message);
  }
}, 60 * 60 * 1000);
cleanupTimer.unref();
