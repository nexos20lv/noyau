import { useMemo } from 'react';
import { Download } from 'lucide-react';
import { CopyButton, Modal } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { buildDevPrompt } from '../lib/designSpec.js';

export default function DesignDevPromptModal({ design, onClose }) {
  const { t, lang } = useI18n();
  const prompt = useMemo(() => buildDevPrompt(design, lang), [design, lang]);

  const handleDownload = () => {
    const base = (design.title || 'noyau-design')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'noyau-design';
    const blob = new Blob([prompt], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${base}-spec-dev.md`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <Modal
      kicker={t('design.devPrompt.kicker')}
      title={t('design.devPrompt.title')}
      onClose={onClose}
      size="lg"
      footer={(
        <div className="modal-foot-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t('common.close')}</button>
          <button type="button" className="btn btn-ghost" onClick={handleDownload}>
            <Download size={14} aria-hidden="true" />
            <span>{t('design.devPrompt.download')}</span>
          </button>
          <CopyButton
            text={prompt}
            label={t('design.devPrompt.copy')}
            toastMessage={t('design.devPrompt.copied')}
            primary
          />
        </div>
      )}
    >
      <p className="design-export-lead">{t('design.devPrompt.lead')}</p>
      <pre className="design-devprompt" aria-label={t('design.devPrompt.previewAria')}>{prompt}</pre>
    </Modal>
  );
}
