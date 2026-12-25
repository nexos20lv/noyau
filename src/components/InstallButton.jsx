import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { Modal } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';

function isStandalone() {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(display-mode: standalone)').matches
    || window.navigator.standalone === true;
}

function isIos() {
  if (typeof navigator === 'undefined') return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

/** Install the PWA: native prompt when offered by the browser, manual steps otherwise. */
export default function InstallButton() {
  const { t } = useI18n();
  const [deferred, setDeferred] = useState(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [installed, setInstalled] = useState(() => isStandalone());

  useEffect(() => {
    const onPrompt = (event) => {
      event.preventDefault();
      setDeferred(event);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferred(null);
      setHelpOpen(false);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (installed) return null;

  const handleClick = async () => {
    if (deferred) {
      deferred.prompt();
      try {
        await deferred.userChoice;
      } catch {
        // The prompt was dismissed.
      }
      setDeferred(null);
      return;
    }
    setHelpOpen(true);
  };

  return (
    <>
      <button
        type="button"
        className="icon-btn install-btn"
        onClick={handleClick}
        aria-label={t('pwa.install')}
        title={t('pwa.install')}
      >
        <Download size={16} aria-hidden="true" />
      </button>
      {helpOpen && (
        <Modal
          kicker={t('pwa.kicker')}
          title={t('pwa.title')}
          onClose={() => setHelpOpen(false)}
          footer={(
            <div className="modal-foot-actions">
              <button type="button" className="btn btn-primary" onClick={() => setHelpOpen(false)}>
                {t('common.close')}
              </button>
            </div>
          )}
        >
          <p className="pwa-help-lead">{t('pwa.lead')}</p>
          {isIos() ? (
            <ol className="pwa-help-list">
              <li>{t('pwa.iosStep1')}</li>
              <li>{t('pwa.iosStep2')}</li>
              <li>{t('pwa.iosStep3')}</li>
            </ol>
          ) : (
            <ol className="pwa-help-list">
              <li>{t('pwa.step1')}</li>
              <li>{t('pwa.step2')}</li>
              <li>{t('pwa.step3')}</li>
            </ol>
          )}
          <p className="pwa-help-note mono">{t('pwa.note')}</p>
        </Modal>
      )}
    </>
  );
}
