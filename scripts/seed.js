import { db, dbPath, closeDatabase } from '../server/db.js';
import { createProject, listProjects } from '../server/services/projects.js';
import { createTask } from '../server/services/tasks.js';
import { createNote } from '../server/services/notes.js';

const reset = process.argv.includes('--reset');

function seed() {
  if (reset) {
    db.exec('DELETE FROM audit_logs; DELETE FROM api_keys; DELETE FROM projects;');
    db.exec("DELETE FROM sqlite_sequence WHERE name IN ('projects', 'tasks', 'notes', 'audit_logs', 'api_keys', 'activity_log');");
  } else if (listProjects({ status: 'all' }).length > 0) {
    console.log('Données existantes détectées. Seed ignoré. Utilisez « npm run seed -- --reset » pour repartir de la démo.');
    return false;
  }

  const seedAll = db.transaction(() => {
    const orbite = createProject({
      name: 'Orbite',
      slug: 'orbite',
      description: 'Console de télémétrie temps réel pour une flotte de capteurs IoT. Ingestion MQTT, alertes à seuils et historisation.',
      stack: ['Node.js', 'MQTT', 'SQLite', 'React'],
      repoUrl: 'https://github.com/exemple/orbite',
      localUrl: 'http://localhost:5173',
      port: 5173,
    });
    createTask(orbite.id, {
      title: 'Brancher le reconnect exponentiel du client MQTT',
      details: 'Backoff 1s → 60s avec jitter. Couper la reconnexion si le broker répond 5 refusing connection.',
      priority: 'HIGH',
      status: 'TODO',
    });
    createTask(orbite.id, {
      title: 'Documenter le schéma des topics dans Infos',
      details: 'Ajouter une note CONTEXT avec la convention flotte/site/capteur et les unités.',
      priority: 'LOW',
      status: 'TODO',
    });
    createTask(orbite.id, {
      title: 'Ajouter le filtre plage horaire sur les courbes',
      details: 'Sélecteur 1 h / 24 h / 7 j + saisie manuelle. Garder le fuseau du navigateur.',
      priority: 'MEDIUM',
      status: 'IN_PROGRESS',
    });
    createTask(orbite.id, {
      title: 'Réduire la charge CPU du worker d’ingestion',
      details: 'Lot de 250 messages avant écriture SQLite. Profil CPU à 1 000 msg/s.',
      priority: 'HIGH',
      status: 'IN_PROGRESS',
    });
    createTask(orbite.id, {
      title: 'Extraire le parseur de trames dans un module dédié',
      details: 'Module pur, sans accès base ni réseau, couvert par des tests unitaires.',
      priority: 'MEDIUM',
      status: 'DONE',
    });
    createTask(orbite.id, {
      title: 'Poser la grille d’alertes',
      details: 'Seuils par capteur : avertissement et critique, hystérésis de 2 %.',
      priority: 'LOW',
      status: 'DONE',
    });
    createNote(orbite.id, {
      kind: 'CONTEXT',
      title: 'Périmètre V1',
      body: '- Ingestion MQTT et historisation locale\n- Alertes à seuils par capteur\n- **Hors scope** : multi-tenant, exports PDF, SMS\n- Contrainte : une instance = un site',
    });
    createNote(orbite.id, {
      kind: 'COMMAND',
      title: 'Lancer la stack locale',
      body: 'npm run dev:all\n# UI  → http://localhost:5173\n# API → http://localhost:3000',
    });
    createNote(orbite.id, {
      kind: 'LINK',
      title: 'Maquette des courbes',
      body: 'Écrans validés le 12/12 : vue flotte, détail capteur, seuils.',
      url: 'https://www.figma.com/file/exemple/orbite-courbes',
    });
    createNote(orbite.id, {
      kind: 'PORT',
      title: 'Broker MQTT local',
      body: '1883  ·  mqtt://localhost:1883\nWebSocket : 9001',
    });
    createNote(orbite.id, {
      kind: 'NOTE',
      title: 'Décision : SQLite avant Timescale',
      body: 'Volume estimé : 40 M points/mois. SQLite + agrégats horaires suffit pour la V1. Réévaluer au-delà de 3 sites.',
    });

    const chantier = createProject({
      name: 'Chantier',
      slug: 'chantier',
      description: 'Application terrain pour artisans : planning, photos de chantier et rapports de visite exportables hors-ligne.',
      stack: ['React Native', 'Expo', 'Supabase'],
      repoUrl: 'https://github.com/exemple/chantier',
      localUrl: 'http://localhost:8081',
      port: 8081,
    });
    createTask(chantier.id, {
      title: 'Synchroniser les photos hors-ligne au retour du réseau',
      details: 'File locale persistante, compression avant envoi, reprise sur erreur réseau.',
      priority: 'HIGH',
      status: 'TODO',
    });
    createTask(chantier.id, {
      title: 'Préparer la migration Expo SDK 53',
      details: 'Vérifier expo-camera et expo-file-system. Tester sur Android 10 minimum.',
      priority: 'LOW',
      status: 'TODO',
    });
    createTask(chantier.id, {
      title: 'Export PDF du rapport de visite',
      details: 'Modèle A4 : en-tête client, observations, photos légendées, signature.',
      priority: 'MEDIUM',
      status: 'IN_PROGRESS',
    });
    createTask(chantier.id, {
      title: 'Écran de connexion par magic link',
      details: 'Lien à usage unique, expiration 15 min, deep link chantier://auth.',
      priority: 'HIGH',
      status: 'DONE',
    });
    createTask(chantier.id, {
      title: 'Signature tactile du client',
      details: 'Canvas plein écran, export PNG transparent, confirmation avant validation.',
      priority: 'MEDIUM',
      status: 'DONE',
    });
    createNote(chantier.id, {
      kind: 'COMMAND',
      title: 'Démarrer l’app sur simulateur',
      body: 'npx expo start --clear\n# Puis « i » pour iOS ou « a » pour Android',
    });
    createNote(chantier.id, {
      kind: 'PORT',
      title: 'API Supabase locale',
      body: '54321  ·  http://127.0.0.1:54321\nStudio : http://127.0.0.1:54323',
    });
    createNote(chantier.id, {
      kind: 'LINK',
      title: 'Suivi des retours terrain',
      body: 'Tickets triés par fréquence d’usage sur les trois chantiers pilotes.',
      url: 'https://linear.app/exemple/team/chantier',
    });
    createNote(chantier.id, {
      kind: 'CONTEXT',
      title: 'Contraintes hors-ligne',
      body: 'Les chefs de chantier travaillent souvent sans réseau.\n\n1. Toute saisie doit survivre à un redémarrage.\n2. Les photos sont envoyées **après** le texte.\n3. Conflit : la version terrain la plus récente gagne.',
    });

    const depot = createProject({
      name: 'Dépôt',
      slug: 'depot',
      description: 'Registre interne de composants UI et de tokens de design. Documentation vivante, versions et exemples copiables.',
      stack: ['TypeScript', 'Vite', 'Storybook'],
      repoUrl: 'https://github.com/exemple/depot-ui',
      localUrl: 'http://localhost:6006',
      port: 6006,
    });
    createTask(depot.id, {
      title: 'Publier le paquet sur le registre privé',
      details: 'Version 0.4.0, export ESM uniquement, fichier types inclus.',
      priority: 'MEDIUM',
      status: 'TODO',
    });
    createTask(depot.id, {
      title: 'Ajouter les tests d’accessibilité aux primitives',
      details: 'Axe-core sur Button, Input, Select et Dialog. Corriger les contrastes signalés.',
      priority: 'LOW',
      status: 'TODO',
    });
    createTask(depot.id, {
      title: 'Tokens de contraste pour le thème sombre',
      details: 'Vérifier AA sur les couples texte/surface et focus/accent.',
      priority: 'HIGH',
      status: 'IN_PROGRESS',
    });
    createTask(depot.id, {
      title: 'Stabiliser l’API du composant Dialog',
      details: 'Props contrôlées, fermeture Échap, focus piégé et retour du focus à l’ouverture.',
      priority: 'MEDIUM',
      status: 'DONE',
    });
    createTask(depot.id, {
      title: 'Générer la doc depuis les types',
      details: 'Table de props extraite de TypeScript au moment du build.',
      priority: 'LOW',
      status: 'DONE',
    });
    createTask(depot.id, {
      title: 'Nettoyer les variantes inutilisées',
      details: 'Supprimer les anciennes tailles compactes et les tokens orphelins.',
      priority: 'LOW',
      status: 'DONE',
    });
    createNote(depot.id, {
      kind: 'COMMAND',
      title: 'Lancer Storybook',
      body: 'npm run storybook -w packages/ui\n# http://localhost:6006',
    });
    createNote(depot.id, {
      kind: 'NOTE',
      title: 'Convention de nommage',
      body: 'Les tokens suivent `catégorie.usage.état` :\n\n- `surface.canvas`\n- `text.muted`\n- `border.focus`\n\nAucune couleur en dur dans les composants.',
    });
    createNote(depot.id, {
      kind: 'LINK',
      title: 'Inventaire Figma',
      body: 'Source des tokens avant export vers `tokens.json`.',
      url: 'https://www.figma.com/file/exemple/depot-tokens',
    });

    const archive = createProject({
      name: 'Portfolio V1',
      slug: 'portfolio-v1',
      description: 'Portfolio statique V1 — remplacé par la V2 en janvier. Conservé pour les archives et les redirections.',
      stack: ['Astro', 'CSS'],
      repoUrl: 'https://github.com/exemple/portfolio-v1',
      status: 'ARCHIVED',
    });
    createTask(archive.id, {
      title: 'Conserver les redirections des anciennes URL',
      details: 'Table de correspondance dans le reverse proxy.',
      priority: 'LOW',
      status: 'DONE',
    });
    createTask(archive.id, {
      title: 'Archiver le dépôt et figer les dépendances',
      details: 'Geler le lockfile, ajouter une note dans le README.',
      priority: 'LOW',
      status: 'DONE',
    });
    createNote(archive.id, {
      kind: 'CONTEXT',
      title: 'Fin de vie',
      body: 'Remplacé par le portfolio V2. Ne plus ajouter de contenu ici.\n\nDernier déploiement : 08/01/2026.',
    });
  });

  seedAll();
  console.log('Seed terminé : 4 projets de démonstration (Orbite, Chantier, Dépôt, Portfolio V1 archivé).');
  console.log(`Base : ${dbPath}`);
  return true;
}

try {
  seed();
} finally {
  closeDatabase();
}
