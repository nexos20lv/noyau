import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, Plus } from 'lucide-react';
import { describeError, isAuthError } from '../lib/api.js';
import {
  formatStamp,
  pad2,
  plural,
  progressPercent,
  truncate,
} from '../lib/format.js';
import ProjectFormModal from '../components/ProjectFormModal.jsx';
import { EmptyBlock, ProgressBar, StatusTag } from '../components/ui.jsx';
import { useToast } from '../components/Toast.jsx';

function AuditKey({ log, keysById }) {
  if (log.keyId && keysById.has(log.keyId)) {
    const key = keysById.get(log.keyId);
    return (
      <span className="audit-key">
        <strong>{key.name}</strong>
        <span className="mono">{key.prefix}…</span>
      </span>
    );
  }
  if (log.keyPrefix) return <span className="mono muted">{log.keyPrefix}…</span>;
  return <span className="muted">—</span>;
}

export default function Overview({ bootstrap, refreshBootstrap, onAuthLost }) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [createOpen, setCreateOpen] = useState(false);
  const { push } = useToast();

  const filter = searchParams.get('vue') === 'archives' ? 'archived' : 'active';
  const activeProjects = bootstrap.projects.filter((project) => project.status === 'ACTIVE');
  const archivedProjects = bootstrap.projects.filter((project) => project.status === 'ARCHIVED');
  const visibleProjects = filter === 'archived' ? archivedProjects : activeProjects;
  const { stats } = bootstrap;
  const keysById = new Map(bootstrap.keys.map((key) => [key.id, key]));
  const recentLogs = bootstrap.auditLogs.slice(0, 6);

  const setFilter = (next) => {
    setSearchParams(next === 'archived' ? { vue: 'archives' } : {}, { replace: true });
  };

  const handleCreated = async (project, message) => {
    try {
      await refreshBootstrap();
    } catch (error) {
      if (isAuthError(error)) {
        onAuthLost(error);
        return;
      }
      push(describeError(error), 'error');
    }
    push(message);
    navigate(`/projects/${project.id}`);
  };

  const statCells = [
    { label: 'À faire', value: stats.todo, hint: 'TÂCHES OUVERTES' },
    { label: 'En cours', value: stats.inProgress, hint: 'CHANTIERS ACTIFS' },
    { label: 'Terminées', value: stats.done, hint: 'LIVRÉES' },
    { label: 'Clés actives', value: stats.activeKeys, hint: 'ACCÈS AGENTS' },
  ];

  return (
    <div className="page overview">
      <div className="page-kicker">
        <span>01 / PROJETS</span>
        <span>VUE D’ENSEMBLE</span>
      </div>

      <section className="overview-hero">
        <div className="hero-title">
          <span className="eyebrow">RÉPERTOIRE PERSONNEL — {new Date().getFullYear()}</span>
          <h1>
            PROJETS<span className="hero-count">({pad2(stats.activeProjects)})</span>
          </h1>
          <p className="hero-lead">
            Construisez, suivez et documentez. Vos agents prennent le relais par l’API.
          </p>
        </div>
        <div className="hero-stats" aria-label="Compteurs">
          {statCells.map((cell) => (
            <div key={cell.label} className="hero-stat">
              <span className="hero-stat-label">{cell.label}</span>
              <strong>{pad2(cell.value)}</strong>
              <span className="hero-stat-hint">{cell.hint}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="repository">
        <div className="section-toolbar">
          <div className="section-toolbar-title">
            <span className="eyebrow">RÉPERTOIRE</span>
            <span className="toolbar-meta">{plural(visibleProjects.length, 'PROJET')}</span>
          </div>
          <div className="section-toolbar-actions">
            <div className="segmented" role="tablist" aria-label="Filtrer les projets">
              <button
                type="button"
                role="tab"
                aria-selected={filter === 'active'}
                className={filter === 'active' ? 'is-active' : ''}
                onClick={() => setFilter('active')}
              >
                ACTIFS <span>{pad2(activeProjects.length)}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={filter === 'archived'}
                className={filter === 'archived' ? 'is-active' : ''}
                onClick={() => setFilter('archived')}
              >
                ARCHIVÉS <span>{pad2(archivedProjects.length)}</span>
              </button>
            </div>
            <button type="button" className="btn btn-primary" onClick={() => setCreateOpen(true)}>
              <Plus size={16} aria-hidden="true" />
              <span>Nouveau projet</span>
            </button>
          </div>
        </div>

        {visibleProjects.length === 0 && filter === 'active' ? (
          <div className="empty-block empty-block-lg">
            <span className="empty-index" aria-hidden="true">00</span>
            <div>
              <strong>Aucun projet actif.</strong>
              <p>Ouvrez un espace pour votre prochain chantier : tâches, notes et accès agents suivront.</p>
              <button type="button" className="btn btn-primary" onClick={() => setCreateOpen(true)}>
                <Plus size={16} aria-hidden="true" />
                <span>Créer le premier projet</span>
              </button>
            </div>
          </div>
        ) : visibleProjects.length === 0 ? (
          <EmptyBlock index="—" title="Aucun projet archivé.">
            Les projets archivés restent consultables ici. Archivez un projet depuis sa fiche pour le retrouver dans cette vue.
          </EmptyBlock>
        ) : (
          <div className="project-grid">
            {visibleProjects.map((project) => {
              const globalIndex = bootstrap.projects.findIndex((item) => item.id === project.id) + 1;
              const percent = progressPercent(project.counts);
              const taskLine = project.counts.total === 0
                ? 'Aucune tâche'
                : `${project.counts.done}/${project.counts.total} faites`;
              return (
                <Link
                  key={project.id}
                  to={`/projects/${project.id}`}
                  className={`project-card ${project.status === 'ARCHIVED' ? 'is-archived' : ''}`}
                >
                  <div className="project-card-top">
                    <span className="project-card-index">P—{pad2(globalIndex)}</span>
                    <StatusTag status={project.status}>
                      {project.status === 'ACTIVE' ? 'ACTIF' : 'ARCHIVÉ'}
                    </StatusTag>
                  </div>

                  <div className="project-card-body">
                    <h2>{project.name}</h2>
                    <span className="project-card-slug mono">/{project.slug}</span>
                    <p>{project.description || 'Pas encore de description. Ouvrez la fiche pour poser le contexte.'}</p>
                  </div>

                  {project.stack.length > 0 && (
                    <div className="tech-list">
                      {project.stack.map((tech) => (
                        <span key={tech} className="tech-chip">{tech}</span>
                      ))}
                    </div>
                  )}

                  <div className="project-card-foot">
                    <div className="project-card-progress">
                      <ProgressBar value={percent} label={`Avancement de ${project.name}`} />
                      <span className="project-card-progress-label">
                        <strong>{taskLine}</strong>
                        <span>{plural(project.counts.notes, 'note')}</span>
                      </span>
                    </div>
                    <span className="project-card-open">
                      OUVRIR <ArrowRight size={17} aria-hidden="true" />
                    </span>
                  </div>
                </Link>
              );
            })}

            {filter === 'active' && (
              <button type="button" className="project-new-tile" onClick={() => setCreateOpen(true)}>
                <span className="project-new-plus" aria-hidden="true">+</span>
                <span className="project-new-text">
                  <strong>NOUVEAU PROJET</strong>
                  <span>Démarrer un espace vierge</span>
                </span>
                <ArrowUpRight size={20} aria-hidden="true" />
              </button>
            )}
          </div>
        )}
      </section>

      <section className="activity-section">
        <div className="section-toolbar">
          <div className="section-toolbar-title">
            <span className="eyebrow">ACTIVITÉ API RÉCENTE</span>
            <span className="toolbar-meta">
              {bootstrap.auditLogs.length === 0
                ? 'AUCUN APPEL RÉCENT'
                : `${pad2(bootstrap.auditLogs.length)} DERNIER${bootstrap.auditLogs.length > 1 ? 'S' : ''} APPEL${bootstrap.auditLogs.length > 1 ? 'S' : ''}`}
            </span>
          </div>
          <Link to="/api-access" className="text-link">
            Ouvrir le journal d’audit <ArrowUpRight size={14} aria-hidden="true" />
          </Link>
        </div>

        {recentLogs.length === 0 ? (
          <EmptyBlock index="API" title="Aucun appel API enregistré.">
            Générez une clé dans <Link to="/api-access" className="inline-link">API & agents</Link> pour connecter votre premier agent. Chaque appel apparaîtra ici.
          </EmptyBlock>
        ) : (
          <div className="table-scroll audit-table-wrap">
            <table className="data-table audit-table">
              <thead>
                <tr>
                  <th>Horodatage</th>
                  <th>Méthode</th>
                  <th>Route</th>
                  <th>Statut</th>
                  <th>Clé utilisée</th>
                  <th>Durée</th>
                </tr>
              </thead>
              <tbody>
                {recentLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="mono nowrap">{formatStamp(log.createdAt)}</td>
                    <td><span className={`method-badge method-${log.method.toLowerCase()}`}>{log.method}</span></td>
                    <td className="mono route-cell" title={log.path}>{truncate(log.path, 44)}</td>
                    <td><span className={`http-status ${log.statusCode >= 400 ? 'is-error' : 'is-ok'}`}>{log.statusCode}</span></td>
                    <td><AuditKey log={log} keysById={keysById} /></td>
                    <td className="mono muted nowrap">{log.durationMs} ms</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {createOpen && (
        <ProjectFormModal
          onClose={() => setCreateOpen(false)}
          onSaved={handleCreated}
          onAuthLost={onAuthLost}
        />
      )}
    </div>
  );
}
