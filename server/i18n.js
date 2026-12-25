import { AsyncLocalStorage } from 'node:async_hooks';

export const DEFAULT_LANGUAGE = 'fr';

const storage = new AsyncLocalStorage();

const messages = {
  fr: {
    'errors.notFoundDefault': 'Ressource introuvable.',
    'errors.validation': 'Données invalides.',
    'errors.internal': 'Erreur interne du serveur.',
    'errors.payloadTooLarge': 'Corps de requête trop volumineux.',
    'errors.invalidJson': 'JSON invalide.',
    'errors.unsupportedEncoding': 'Encodage non pris en charge.',
    'errors.constraint': 'Opération en conflit avec les données existantes.',
    'errors.routeApi': 'Route API inconnue.',
    'errors.routeUnknown': 'Route inconnue.',
    'errors.frontendNotBuilt': 'Frontend non compilé. Exécutez « npm run build » puis redémarrez.',

    'update.busy': 'Une mise à jour est déjà en cours.',
    'update.dirty': 'Modifications locales détectées : commitez-les ou annulez-les avant de mettre à jour.',
    'update.docker': 'Mise à jour intégrée indisponible dans Docker : utilisez « docker compose pull && docker compose up -d ».',
    'update.noGit': 'Mise à jour intégrée indisponible : ce dossier n’est pas un dépôt Git.',
    'update.disabled': 'Mise à jour intégrée désactivée (UPDATE_ENABLED=false).',
    'update.logStart': 'Démarrage de la mise à jour',
    'update.logFetch': 'Récupération du dépôt distant (git fetch)',
    'update.logUpToDate': 'Déjà à jour',
    'update.logPull': 'Application de {count} commit(s) (git merge --ff-only)',
    'update.logInstall': 'Installation des dépendances (npm ci)',
    'update.logBuild': 'Construction de l’interface (npm run build)',
    'update.logDone': 'Mise à jour terminée, redémarrage du serveur',
    'update.logFailed': 'Échec de la mise à jour',
    'update.logDockerCheck': 'Vérification de {repo} sur GitHub (image Docker)',
    'update.revisionUnknown': 'Révision Docker inconnue : reconstruisez l’image avec GIT_SHA.',
    'update.compareUnknown': 'Révision de l’image absente du dépôt : impossible de comparer.',
    'update.archiveRevisionUnknown': 'Révision locale inconnue : la mise à jour synchronisera les fichiers avec GitHub.',
    'update.logArchiveCheck': 'Vérification de {repo} sur GitHub (sans Git)',
    'update.logArchiveDownload': 'Téléchargement de {repo}#{branch} depuis GitHub',
    'update.logArchiveSkip': 'Fichier conservé : {name}',
    'update.archiveEmpty': 'Archive GitHub vide ou illisible.',

    'labels.resource': 'Ressource',
    'labels.project': 'Projet',
    'labels.share': 'Partage',
    'labels.task': 'Tâche',
    'labels.note': 'Note',
    'labels.action': 'Action',
    'labels.apiKey': 'Clé API',
    'labels.webhook': 'Webhook',
    'labels.design': 'Planche',

    'validation.invalidId': '{label} : identifiant invalide.',
    'validation.positiveInteger': 'Entier positif attendu.',
    'validation.slugMin': 'Le slug doit contenir au moins 2 caractères.',
    'validation.slugMax': 'Le slug ne peut pas dépasser 48 caractères.',
    'validation.slugInvalid': 'Slug invalide : lettres minuscules, chiffres et tirets, avec au moins une lettre.',
    'validation.urlTooLong': 'URL trop longue.',
    'validation.urlInvalid': 'URL http(s) invalide.',
    'validation.urlBlocked': 'URL refusée : adresses link-local et métadonnées cloud interdites.',
    'validation.stackMax': '12 technologies maximum.',
    'validation.dateFormat': 'Date attendue au format AAAA-MM-JJ.',
    'validation.dateInvalid': 'Date calendaire invalide.',
    'validation.nameRequired': 'Le nom est requis.',
    'validation.max80': '80 caractères maximum.',
    'validation.max1000': '1000 caractères maximum.',
    'validation.noFields': 'Aucun champ à mettre à jour.',
    'validation.titleRequired': 'Le titre est requis.',
    'validation.max160': '160 caractères maximum.',
    'validation.max3000': '3000 caractères maximum.',
    'validation.max4000': '4000 caractères maximum.',
    'validation.voiceMime': 'Format audio non pris en charge.',
    'validation.voiceDuration': 'Note vocale trop longue (10 minutes maximum).',
    'validation.voiceAudio': 'Audio manquant ou trop volumineux.',
    'validation.max120': '120 caractères maximum.',
    'validation.max20000': '20000 caractères maximum.',
    'validation.max60': '60 caractères maximum.',
    'validation.max200': '200 caractères maximum.',
    'validation.minOneScope': 'Sélectionnez au moins un scope.',
    'validation.minOneEvent': 'Sélectionnez au moins un événement.',
    'validation.codeRequired': 'Code de vérification invalide.',
    'validation.statsRange': 'Période statistique invalide (7, 30 ou 90 jours).',
    'validation.isoTimestamp': 'Horodatage ISO 8601 attendu.',
    'validation.importFormat': 'Format attendu : « noyau-export ».',
    'validation.importVersion': 'Version d’export non prise en charge (1 attendue).',
    'validation.max500Projects': '500 projets maximum.',
    'validation.max5000Tasks': '5000 tâches maximum.',
    'validation.max5000Notes': '5000 notes maximum.',
    'validation.positionOutOfRange': 'Position hors limites.',
    'validation.positionRange': 'La position doit être comprise entre 0 et {max}.',
    'validation.linkUrlRequired': 'Un lien requiert une URL.',
    'validation.linkUrlDetail': 'URL requise pour le type LINK.',
    'validation.contentRequired': 'Le contenu est requis.',
    'validation.contentDetail': 'Contenu requis pour ce type.',
    'validation.designColor': 'Couleur attendue au format #RRGGBB.',
    'validation.designElement': 'Élément de dessin incomplet ou invalide.',
    'validation.designElementsMax': '4000 éléments maximum par planche.',
    'validation.designThumbnail': 'Vignette invalide.',
    'validation.designImage': 'Image invalide : utilisez PNG, JPEG, WebP ou GIF.',

    'auth.sessionRequired': 'Session requise.',
    'auth.sessionInvalid': 'Session invalide ou expirée.',
    'auth.sessionExpired': 'Session expirée. Reconnectez-vous.',
    'auth.emailNotAllowed': 'Cette adresse n’est plus autorisée.',
    'auth.csrfFailed': 'Jeton CSRF absent ou invalide.',
    'auth.tooManyAttempts': 'Trop de tentatives. Réessayez dans quelques minutes.',
    'auth.devNotAllowed': 'Cette adresse n’est pas autorisée en mode local.',
    'auth.localDevName': 'Développeur local',
    'auth.twofaChallengeInvalid': 'Vérification en deux étapes expirée. Reconnectez-vous.',
    'auth.twofaInvalidCode': 'Code de vérification invalide ou déjà utilisé.',

    'security.alreadyEnabled': 'La vérification en deux étapes est déjà activée.',
    'security.setupMissing': 'Lancez d’abord la configuration de la vérification en deux étapes.',
    'security.notEnabled': 'La vérification en deux étapes n’est pas activée.',
    'security.invalidCode': 'Code de vérification invalide ou déjà utilisé.',
    'sessions.currentCannotRevoke': 'Impossible de révoquer la session courante depuis cette liste. Utilisez la déconnexion.',

    'api.missingKey': 'En-tête Authorization: Bearer <clé> requis.',
    'api.keyRevoked': 'Cette clé API a été révoquée.',
    'api.keyExpired': 'Cette clé API a expiré.',
    'api.keyInvalid': 'Clé API invalide.',
    'api.scopeRequired': 'Scope requis : {scope}.',
    'api.scopesRequired': 'Scopes requis : {scopes}.',
    'api.readScopeRequired': 'Cette opération requiert au moins un scope de lecture.',
    'api.snapshotReadScope': 'Le snapshot requiert au moins un scope de lecture.',
    'api.originRequired': 'Origine requise pour une requête préflight.',
    'api.originNotAllowed': 'Origine non autorisée par la politique CORS.',
    'api.jsonContentType': 'Content-Type: application/json requis.',
    'api.ipRateLimited': 'Trop de requêtes depuis cette adresse.',
    'api.keyRateLimited': 'Limite de requêtes atteinte pour cette clé.',

    'errors.projectNotFound': 'Projet introuvable.',
    'errors.slugUnique': 'Impossible de générer un slug unique.',
    'errors.slugTaken': 'Le slug « {slug} » est déjà utilisé.',
    'errors.taskNotFound': 'Tâche introuvable.',
    'errors.taskInProjectNotFound': 'Tâche introuvable dans ce projet.',
    'errors.noteNotFound': 'Note introuvable.',
    'errors.noteInProjectNotFound': 'Note introuvable dans ce projet.',
    'errors.apiKeyNotFound': 'Clé API introuvable.',
    'errors.sessionNotFound': 'Session introuvable.',
    'errors.webhookNotFound': 'Webhook introuvable.',
    'errors.deliveryNotFound': 'Envoi introuvable.',
    'errors.webhookReplayUnavailable': 'Cet envoi ne peut pas être rejoué : sa charge utile n’a pas été conservée.',
    'validation.demoRoute': 'Route de démonstration inconnue.',
    'errors.designNotFound': 'Planche de design introuvable.',

    'sync.projectNameRequired': 'Le nom est requis pour créer un projet.',
    'sync.projectNameDetail': 'Nom requis pour un nouveau projet.',
    'sync.taskNotInProject': 'La tâche n’appartient pas à ce projet.',
    'sync.taskProjectMismatch': 'Projet incompatible avec la tâche ciblée.',
    'sync.projectRequiredTask': 'Le projet est requis pour créer une tâche.',
    'sync.projectRequiredDetail': 'Projet requis.',
    'sync.titleRequiredTask': 'Le titre est requis pour créer une tâche.',
    'sync.titleRequiredDetail': 'Titre requis.',
    'sync.noteNotInProject': 'La note n’appartient pas à ce projet.',
    'sync.noteProjectMismatch': 'Projet incompatible avec la note ciblée.',
    'sync.projectRequiredNote': 'Le projet est requis pour créer une note.',
    'sync.titleRequiredNote': 'Le titre est requis pour créer une note.',

    'transfer.invalidImport': 'Import invalide.',
    'transfer.duplicateProjectId': 'Identifiant de projet dupliqué : {id}.',
    'transfer.duplicateSlug': 'Slug dupliqué : {slug}.',
    'transfer.duplicateTaskId': 'Identifiant de tâche dupliqué : {id}.',
    'transfer.unknownProjectTask': 'Projet inconnu pour la tâche {id}.',
    'transfer.duplicateNoteId': 'Identifiant de note dupliqué : {id}.',
    'transfer.unknownProjectNote': 'Projet inconnu pour la note {id}.',
    'transfer.linkUrlRequired': 'URL requise pour le lien « {title} ».',
    'transfer.noteContentRequired': 'Contenu requis pour l’info « {title} ».',

    'undo.actionNotFound': 'Action introuvable.',
    'undo.alreadyUndone': 'Cette action a déjà été annulée.',
    'undo.notUndoable': 'Cette action ne peut pas être annulée.',
    'undo.incompleteSnapshot': 'Instantané d’action incomplet.',
    'undo.projectGone': 'Ce projet n’existe plus.',
    'undo.projectChanged': 'Ce projet a été modifié depuis cette action ; annulation impossible.',
    'undo.projectNotEmpty': 'Ce projet contient des tâches ou des notes ; suppression impossible.',
    'undo.taskChanged': 'Cette tâche a été modifiée depuis cette action ; annulation impossible.',
    'undo.taskGone': 'La tâche n’existe plus.',
    'undo.projectOfTaskGone': 'Le projet de cette tâche a été supprimé.',
    'undo.taskIdTaken': 'Une tâche utilise déjà cet identifiant.',
    'undo.noteChanged': 'Cette info a été modifiée depuis cette action ; annulation impossible.',
    'undo.projectOfNoteGone': 'Le projet de cette info a été supprimé.',
    'undo.noteIdTaken': 'Une info utilise déjà cet identifiant.',
    'undo.unknownActionType': 'Type d’action inconnu.',

    'repos.notConfigured': 'Aucun dépôt n’est associé à ce projet.',
    'repos.unsupported': 'Dépôt non pris en charge : {url}. Utilisez une URL GitHub ou GitLab.',
    'repos.notFound': 'Élément #{number} introuvable sur {provider}.',
    'repos.repositoryNotFound': 'Dépôt introuvable ou inaccessible sur {provider}.',
    'repos.fetchFailed': 'Impossible de lire {provider} (HTTP {status}).',
    'repos.unreachable': 'Impossible de contacter {provider}.',
    'repos.invalidItem': 'Type d’élément incompatible avec {provider}.',
    'repos.providerGithub': 'GitHub',
    'repos.providerGitlab': 'GitLab',

    'webhooks.notConfigured': 'Webhook non configuré : renseignez le secret {provider}.',
    'webhooks.invalidSignature': 'Signature de webhook invalide.',
    'webhooks.invalidPayload': 'Charge utile de webhook invalide.',
    'webhooks.limitReached': 'Limite de {max} webhooks sortants atteinte.',

    'shares.notFound': 'Lien de partage introuvable.',
    'shares.expired': 'Ce lien de partage a expiré.',

    'reminders.notConfigured': 'Aucun canal de rappel n’est configuré. Renseignez au moins un canal (e-mail, ntfy, Discord ou webhook).',
    'reminders.recipients': '{count} destinataire(s)',
    'reminders.title': 'NOYAU — Échéances du jour',
    'reminders.intro': 'Résumé du {date} : {overdue} tâche(s) en retard, {today} pour aujourd’hui.',
    'reminders.overdueSection': 'En retard',
    'reminders.todaySection': 'Aujourd’hui',
    'reminders.taskLine': '- {title} (/{project}, {priority}, échéance {date}) — {url}',
    'reminders.priorityHigh': 'priorité haute',
    'reminders.priorityMedium': 'priorité moyenne',
    'reminders.priorityLow': 'priorité basse',

    'activity.system': 'Système',
    'activity.githubPrOpened': 'Pull request #{number} « {title} » ouverte sur GitHub',
    'activity.githubPrMerged': 'Pull request #{number} « {title} » fusionnée sur GitHub',
    'activity.gitlabMrOpened': 'Merge request !{number} « {title} » ouverte sur GitLab',
    'activity.gitlabMrMerged': 'Merge request !{number} « {title} » fusionnée sur GitLab',
    'activity.projectCreated': 'Projet « {name} » créé',
    'activity.projectArchived': 'Projet « {name} » archivé',
    'activity.projectRestored': 'Projet « {name} » restauré',
    'activity.projectUpdated': 'Projet « {name} » modifié ({fields})',
    'activity.taskCreated': 'Tâche « {title} » créée',
    'activity.taskUpdated': 'Tâche « {title} » modifiée ({fields})',
    'activity.taskMoved': 'Tâche « {title} » déplacée : {from} → {to}',
    'activity.taskRepositioned': 'Tâche « {title} » repositionnée dans « {to} »',
    'activity.taskDeleted': 'Tâche « {title} » supprimée',
    'activity.noteCreated': 'Info « {title} » ajoutée',
    'activity.noteUpdated': 'Info « {title} » modifiée ({fields})',
    'activity.noteDeleted': 'Info « {title} » supprimée',
    'activity.statusTodo': 'À faire',
    'activity.statusInProgress': 'En cours',
    'activity.statusDone': 'Fait',
  },
  en: {
    'errors.notFoundDefault': 'Resource not found.',
    'errors.validation': 'Invalid data.',
    'errors.internal': 'Internal server error.',
    'errors.payloadTooLarge': 'Request body too large.',
    'errors.invalidJson': 'Invalid JSON.',
    'errors.unsupportedEncoding': 'Unsupported encoding.',
    'errors.constraint': 'Operation conflicts with existing data.',
    'errors.routeApi': 'Unknown API route.',
    'errors.routeUnknown': 'Unknown route.',
    'errors.frontendNotBuilt': 'Frontend not built. Run “npm run build” then restart.',

    'update.busy': 'An update is already running.',
    'update.dirty': 'Local changes detected: commit or revert them before updating.',
    'update.docker': 'Built-in update is unavailable in Docker: use “docker compose pull && docker compose up -d”.',
    'update.noGit': 'Built-in update is unavailable: this folder is not a Git repository.',
    'update.disabled': 'Built-in update is disabled (UPDATE_ENABLED=false).',
    'update.logStart': 'Starting update',
    'update.logFetch': 'Fetching remote repository (git fetch)',
    'update.logUpToDate': 'Already up to date',
    'update.logPull': 'Applying {count} commit(s) (git merge --ff-only)',
    'update.logInstall': 'Installing dependencies (npm ci)',
    'update.logBuild': 'Building the interface (npm run build)',
    'update.logDone': 'Update complete, restarting the server',
    'update.logFailed': 'Update failed',
    'update.logDockerCheck': 'Checking {repo} on GitHub (Docker image)',
    'update.revisionUnknown': 'Unknown Docker revision: rebuild the image with GIT_SHA.',
    'update.compareUnknown': 'Image revision not found in the repository: cannot compare.',
    'update.archiveRevisionUnknown': 'Unknown local revision: the update will sync files with GitHub.',
    'update.logArchiveCheck': 'Checking {repo} on GitHub (without Git)',
    'update.logArchiveDownload': 'Downloading {repo}#{branch} from GitHub',
    'update.logArchiveSkip': 'Kept file: {name}',
    'update.archiveEmpty': 'GitHub archive is empty or unreadable.',

    'labels.resource': 'Resource',
    'labels.project': 'Project',
    'labels.share': 'Share',
    'labels.task': 'Task',
    'labels.note': 'Note',
    'labels.action': 'Action',
    'labels.apiKey': 'API key',
    'labels.webhook': 'Webhook',
    'labels.design': 'Board',

    'validation.invalidId': '{label}: invalid identifier.',
    'validation.positiveInteger': 'Positive integer expected.',
    'validation.slugMin': 'Slug must contain at least 2 characters.',
    'validation.slugMax': 'Slug cannot exceed 48 characters.',
    'validation.slugInvalid': 'Invalid slug: lowercase letters, digits and hyphens, with at least one letter.',
    'validation.urlTooLong': 'URL is too long.',
    'validation.urlInvalid': 'Invalid http(s) URL.',
    'validation.urlBlocked': 'URL refused: link-local addresses and cloud metadata are forbidden.',
    'validation.stackMax': 'Maximum 12 technologies.',
    'validation.dateFormat': 'Date expected in YYYY-MM-DD format.',
    'validation.dateInvalid': 'Invalid calendar date.',
    'validation.nameRequired': 'Name is required.',
    'validation.max80': 'Maximum 80 characters.',
    'validation.max1000': 'Maximum 1000 characters.',
    'validation.noFields': 'No fields to update.',
    'validation.titleRequired': 'Title is required.',
    'validation.max160': 'Maximum 160 characters.',
    'validation.max3000': 'Maximum 3000 characters.',
    'validation.max4000': 'Maximum 4000 characters.',
    'validation.voiceMime': 'Unsupported audio format.',
    'validation.voiceDuration': 'Voice note too long (10 minutes maximum).',
    'validation.voiceAudio': 'Audio missing or too large.',
    'validation.max120': 'Maximum 120 characters.',
    'validation.max20000': 'Maximum 20000 characters.',
    'validation.max60': 'Maximum 60 characters.',
    'validation.max200': 'Maximum 200 characters.',
    'validation.minOneScope': 'Select at least one scope.',
    'validation.minOneEvent': 'Select at least one event.',
    'validation.codeRequired': 'Invalid verification code.',
    'validation.statsRange': 'Invalid statistics range (7, 30 or 90 days).',
    'validation.isoTimestamp': 'ISO 8601 timestamp expected.',
    'validation.importFormat': 'Expected format: “noyau-export”.',
    'validation.importVersion': 'Unsupported export version (1 expected).',
    'validation.max500Projects': 'Maximum 500 projects.',
    'validation.max5000Tasks': 'Maximum 5000 tasks.',
    'validation.max5000Notes': 'Maximum 5000 notes.',
    'validation.positionOutOfRange': 'Position out of range.',
    'validation.positionRange': 'Position must be between 0 and {max}.',
    'validation.linkUrlRequired': 'A link requires a URL.',
    'validation.linkUrlDetail': 'URL required for the LINK type.',
    'validation.contentRequired': 'Content is required.',
    'validation.contentDetail': 'Content required for this type.',
    'validation.designColor': 'Color expected as #RRGGBB.',
    'validation.designElement': 'Design element is incomplete or invalid.',
    'validation.designElementsMax': 'Maximum 4000 elements per board.',
    'validation.designThumbnail': 'Invalid thumbnail.',
    'validation.designImage': 'Invalid image: use PNG, JPEG, WebP or GIF.',

    'auth.sessionRequired': 'Session required.',
    'auth.sessionInvalid': 'Invalid or expired session.',
    'auth.sessionExpired': 'Session expired. Sign in again.',
    'auth.emailNotAllowed': 'This address is no longer allowed.',
    'auth.csrfFailed': 'Missing or invalid CSRF token.',
    'auth.tooManyAttempts': 'Too many attempts. Try again in a few minutes.',
    'auth.devNotAllowed': 'This address is not allowed in local mode.',
    'auth.localDevName': 'Local developer',
    'auth.twofaChallengeInvalid': 'Two-step verification expired. Sign in again.',
    'auth.twofaInvalidCode': 'Invalid or already used verification code.',

    'security.alreadyEnabled': 'Two-step verification is already enabled.',
    'security.setupMissing': 'Start the two-step verification setup first.',
    'security.notEnabled': 'Two-step verification is not enabled.',
    'security.invalidCode': 'Invalid or already used verification code.',
    'sessions.currentCannotRevoke': 'Cannot revoke the current session from this list. Use sign out.',

    'api.missingKey': 'Authorization: Bearer <key> header required.',
    'api.keyRevoked': 'This API key has been revoked.',
    'api.keyExpired': 'This API key has expired.',
    'api.keyInvalid': 'Invalid API key.',
    'api.scopeRequired': 'Required scope: {scope}.',
    'api.scopesRequired': 'Required scopes: {scopes}.',
    'api.readScopeRequired': 'This operation requires at least one read scope.',
    'api.snapshotReadScope': 'The snapshot requires at least one read scope.',
    'api.originRequired': 'Origin required for a preflight request.',
    'api.originNotAllowed': 'Origin not allowed by the CORS policy.',
    'api.jsonContentType': 'Content-Type: application/json required.',
    'api.ipRateLimited': 'Too many requests from this address.',
    'api.keyRateLimited': 'Rate limit reached for this key.',

    'errors.projectNotFound': 'Project not found.',
    'errors.slugUnique': 'Unable to generate a unique slug.',
    'errors.slugTaken': 'Slug “{slug}” is already in use.',
    'errors.taskNotFound': 'Task not found.',
    'errors.taskInProjectNotFound': 'Task not found in this project.',
    'errors.noteNotFound': 'Note not found.',
    'errors.noteInProjectNotFound': 'Note not found in this project.',
    'errors.apiKeyNotFound': 'API key not found.',
    'errors.sessionNotFound': 'Session not found.',
    'errors.webhookNotFound': 'Webhook not found.',
    'errors.deliveryNotFound': 'Delivery not found.',
    'errors.webhookReplayUnavailable': 'This delivery cannot be replayed: its payload was not kept.',
    'validation.demoRoute': 'Unknown demo route.',
    'errors.designNotFound': 'Design board not found.',

    'sync.projectNameRequired': 'Name is required to create a project.',
    'sync.projectNameDetail': 'Name required for a new project.',
    'sync.taskNotInProject': 'Task does not belong to this project.',
    'sync.taskProjectMismatch': 'Project does not match the target task.',
    'sync.projectRequiredTask': 'Project is required to create a task.',
    'sync.projectRequiredDetail': 'Project required.',
    'sync.titleRequiredTask': 'Title is required to create a task.',
    'sync.titleRequiredDetail': 'Title required.',
    'sync.noteNotInProject': 'Note does not belong to this project.',
    'sync.noteProjectMismatch': 'Project does not match the target note.',
    'sync.projectRequiredNote': 'Project is required to create a note.',
    'sync.titleRequiredNote': 'Title is required to create a note.',

    'transfer.invalidImport': 'Invalid import.',
    'transfer.duplicateProjectId': 'Duplicate project identifier: {id}.',
    'transfer.duplicateSlug': 'Duplicate slug: {slug}.',
    'transfer.duplicateTaskId': 'Duplicate task identifier: {id}.',
    'transfer.unknownProjectTask': 'Unknown project for task {id}.',
    'transfer.duplicateNoteId': 'Duplicate note identifier: {id}.',
    'transfer.unknownProjectNote': 'Unknown project for note {id}.',
    'transfer.linkUrlRequired': 'URL required for link “{title}”.',
    'transfer.noteContentRequired': 'Content required for note “{title}”.',

    'undo.actionNotFound': 'Action not found.',
    'undo.alreadyUndone': 'This action was already undone.',
    'undo.notUndoable': 'This action cannot be undone.',
    'undo.incompleteSnapshot': 'Incomplete action snapshot.',
    'undo.projectGone': 'This project no longer exists.',
    'undo.projectChanged': 'This project was changed after this action; undo is not possible.',
    'undo.projectNotEmpty': 'This project contains tasks or notes; deletion is not possible.',
    'undo.taskChanged': 'This task was changed after this action; undo is not possible.',
    'undo.taskGone': 'The task no longer exists.',
    'undo.projectOfTaskGone': 'The project for this task was deleted.',
    'undo.taskIdTaken': 'A task already uses this identifier.',
    'undo.noteChanged': 'This note was changed after this action; undo is not possible.',
    'undo.projectOfNoteGone': 'The project for this note was deleted.',
    'undo.noteIdTaken': 'A note already uses this identifier.',
    'undo.unknownActionType': 'Unknown action type.',

    'repos.notConfigured': 'No repository is linked to this project.',
    'repos.unsupported': 'Unsupported repository: {url}. Use a GitHub or GitLab URL.',
    'repos.notFound': 'Item #{number} not found on {provider}.',
    'repos.repositoryNotFound': 'Repository not found or inaccessible on {provider}.',
    'repos.fetchFailed': 'Could not read {provider} (HTTP {status}).',
    'repos.unreachable': 'Could not reach {provider}.',
    'repos.invalidItem': 'Item type not supported by {provider}.',
    'repos.providerGithub': 'GitHub',
    'repos.providerGitlab': 'GitLab',

    'webhooks.notConfigured': 'Webhook not configured: set the {provider} secret.',
    'webhooks.invalidSignature': 'Invalid webhook signature.',
    'webhooks.invalidPayload': 'Invalid webhook payload.',
    'webhooks.limitReached': 'Limit of {max} outbound webhooks reached.',

    'shares.notFound': 'Share link not found.',
    'shares.expired': 'This share link has expired.',

    'reminders.notConfigured': 'No reminder channel is configured. Set at least one channel (email, ntfy, Discord or webhook).',
    'reminders.recipients': '{count} recipient(s)',
    'reminders.title': 'NOYAU — Tasks due today',
    'reminders.intro': 'Summary for {date}: {overdue} overdue task(s), {today} due today.',
    'reminders.overdueSection': 'Overdue',
    'reminders.todaySection': 'Today',
    'reminders.taskLine': '- {title} (/{project}, {priority}, due {date}) — {url}',
    'reminders.priorityHigh': 'high priority',
    'reminders.priorityMedium': 'medium priority',
    'reminders.priorityLow': 'low priority',

    'activity.system': 'System',
    'activity.githubPrOpened': 'Pull request #{number} “{title}” opened on GitHub',
    'activity.githubPrMerged': 'Pull request #{number} “{title}” merged on GitHub',
    'activity.gitlabMrOpened': 'Merge request !{number} “{title}” opened on GitLab',
    'activity.gitlabMrMerged': 'Merge request !{number} “{title}” merged on GitLab',
    'activity.projectCreated': 'Project “{name}” created',
    'activity.projectArchived': 'Project “{name}” archived',
    'activity.projectRestored': 'Project “{name}” restored',
    'activity.projectUpdated': 'Project “{name}” updated ({fields})',
    'activity.taskCreated': 'Task “{title}” created',
    'activity.taskUpdated': 'Task “{title}” updated ({fields})',
    'activity.taskMoved': 'Task “{title}” moved: {from} → {to}',
    'activity.taskRepositioned': 'Task “{title}” repositioned in “{to}”',
    'activity.taskDeleted': 'Task “{title}” deleted',
    'activity.noteCreated': 'Note “{title}” added',
    'activity.noteUpdated': 'Note “{title}” updated ({fields})',
    'activity.noteDeleted': 'Note “{title}” deleted',
    'activity.statusTodo': 'To do',
    'activity.statusInProgress': 'In progress',
    'activity.statusDone': 'Done',
  },
};

const FIELD_LABELS = {
  fr: {
    project: { name: 'nom', slug: 'slug', description: 'description', stack: 'stack', repoUrl: 'dépôt', localUrl: 'URL locale', port: 'port', status: 'statut' },
    task: { title: 'titre', details: 'détails', priority: 'priorité', status: 'statut', dueDate: 'échéance' },
    note: { kind: 'type', title: 'titre', body: 'contenu', url: 'URL' },
  },
  en: {
    project: { name: 'name', slug: 'slug', description: 'description', stack: 'stack', repoUrl: 'repository', localUrl: 'local URL', port: 'port', status: 'status' },
    task: { title: 'title', details: 'details', priority: 'priority', status: 'status', dueDate: 'due date' },
    note: { kind: 'type', title: 'title', body: 'content', url: 'URL' },
  },
};

const SUMMARY_FIELDS = {
  project: ['name', 'slug', 'description', 'stack', 'repoUrl', 'localUrl', 'port', 'status'],
  task: ['title', 'details', 'priority', 'status', 'dueDate'],
  note: ['kind', 'title', 'body', 'url'],
};

export function normalizeLanguage(value) {
  if (typeof value !== 'string') return null;
  const lower = value.trim().toLowerCase().replace(/_/g, '-');
  if (lower === 'fr' || lower.startsWith('fr-')) return 'fr';
  if (lower === 'en' || lower.startsWith('en-')) return 'en';
  return null;
}

/** Parse an Accept-Language header; unknown languages fall back to French. */
export function parseAcceptLanguage(header) {
  if (!header || typeof header !== 'string') return DEFAULT_LANGUAGE;
  const entries = header
    .split(',')
    .map((part, index) => {
      const [rawTag, ...params] = part.trim().split(';');
      let q = 1;
      for (const param of params) {
        const match = /^\s*q=([0-9.]+)\s*$/i.exec(param);
        if (match) {
          const parsed = Number(match[1]);
          q = Number.isFinite(parsed) ? parsed : 0;
        }
      }
      return { tag: rawTag.trim().toLowerCase(), q, index };
    })
    .filter((entry) => entry.tag && entry.q > 0)
    .sort((a, b) => b.q - a.q || a.index - b.index);
  for (const entry of entries) {
    const normalized = normalizeLanguage(entry.tag);
    if (normalized) return normalized;
  }
  return DEFAULT_LANGUAGE;
}

export function getLanguage() {
  return storage.getStore()?.lang || DEFAULT_LANGUAGE;
}

export function translate(lang, key, vars = {}) {
  const dictionary = messages[lang] || messages[DEFAULT_LANGUAGE];
  const template = dictionary[key] ?? messages[DEFAULT_LANGUAGE][key] ?? key;
  if (!vars || typeof template !== 'string') return template;
  return template.replace(/\{(\w+)\}/g, (match, name) => (
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match
  ));
}

/** Translate a message key in the current request language. */
export function t(key, vars, lang = getLanguage()) {
  return translate(lang, key, vars);
}

/** Run the request inside its language context for the whole async chain. */
const LOCAL_DEV_NAMES = new Set(['Développeur local', 'Local developer']);

/** Localize the default local-development session name in reads. */
export function localizeUserDisplayName(name, actorType = 'user') {
  if (actorType === 'user' && LOCAL_DEV_NAMES.has(name)) return t('auth.localDevName');
  return name;
}

export function languageMiddleware(req, res, next) {
  const lang = parseAcceptLanguage(req.get('accept-language'));
  storage.run({ lang }, () => next());
}

function clipText(value, max = 80) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function changedFields(before, after, keys) {
  return keys.filter((key) => JSON.stringify(before?.[key]) !== JSON.stringify(after?.[key]));
}

/**
 * Recompute an activity summary from its structured snapshots in the current
 * language. Falls back to the stored summary for legacy or incomplete rows.
 */
export function localizeActivitySummary({ entityType, action, before, after, meta = null, fallback = '' }, lang = getLanguage()) {
  const labels = FIELD_LABELS[lang] || FIELD_LABELS[DEFAULT_LANGUAGE];
  const statusKey = { TODO: 'activity.statusTodo', IN_PROGRESS: 'activity.statusInProgress', DONE: 'activity.statusDone' };
  const statusLabel = (status) => (statusKey[status] ? translate(lang, statusKey[status]) : String(status ?? ''));

  if (meta?.repoEvent) {
    const repoEvent = meta.repoEvent;
    let key;
    if (repoEvent.provider === 'github') {
      key = repoEvent.event === 'merged' ? 'activity.githubPrMerged' : 'activity.githubPrOpened';
    } else {
      key = repoEvent.event === 'merged' ? 'activity.gitlabMrMerged' : 'activity.gitlabMrOpened';
    }
    return translate(lang, key, {
      number: repoEvent.number ?? '',
      title: clipText(repoEvent.title),
    });
  }

  if (entityType === 'project' && (before || after)) {
    const name = clipText(after?.name ?? before?.name);
    if (action === 'created' && after) return translate(lang, 'activity.projectCreated', { name });
    if (action === 'updated' && before && after) {
      if (before.status !== after.status) {
        return translate(lang, after.status === 'ARCHIVED' ? 'activity.projectArchived' : 'activity.projectRestored', { name });
      }
      const fields = changedFields(before, after, SUMMARY_FIELDS.project).map((key) => labels.project[key]);
      if (fields.length) return translate(lang, 'activity.projectUpdated', { name, fields: fields.join(', ') });
    }
  }

  if (entityType === 'task' && (before || after)) {
    const title = clipText(action === 'deleted' ? before?.title : after?.title ?? before?.title);
    if (action === 'created' && after) return translate(lang, 'activity.taskCreated', { title });
    if (action === 'updated' && before && after) {
      const fields = changedFields(before, after, SUMMARY_FIELDS.task).map((key) => labels.task[key]);
      if (fields.length) return translate(lang, 'activity.taskUpdated', { title, fields: fields.join(', ') });
    }
    if (action === 'moved' && before && after) {
      const from = statusLabel(before.status);
      const to = statusLabel(after.status);
      if (before.status !== after.status) return translate(lang, 'activity.taskMoved', { title, from, to });
      return translate(lang, 'activity.taskRepositioned', { title, to });
    }
    if (action === 'deleted' && before) return translate(lang, 'activity.taskDeleted', { title });
  }

  if (entityType === 'note' && (before || after)) {
    const title = clipText(action === 'deleted' ? before?.title : after?.title ?? before?.title);
    if (action === 'created' && after) return translate(lang, 'activity.noteCreated', { title });
    if (action === 'updated' && before && after) {
      const fields = changedFields(before, after, SUMMARY_FIELDS.note).map((key) => labels.note[key]);
      if (fields.length) return translate(lang, 'activity.noteUpdated', { title, fields: fields.join(', ') });
    }
    if (action === 'deleted' && before) return translate(lang, 'activity.noteDeleted', { title });
  }

  return fallback;
}
