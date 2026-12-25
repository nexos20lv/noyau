import { Modal } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';

function ShortcutRow({ keys, label }) {
  return (
    <div className="shortcut-row">
      <span className="shortcut-keys">
        {keys.map((key) => <kbd key={key}>{key}</kbd>)}
      </span>
      <span className="shortcut-label">{label}</span>
    </div>
  );
}

export default function ShortcutsModal({ onClose }) {
  const { t, lang } = useI18n();
  const isEn = lang === 'en';
  const tools = [
    [['V'], 'toolSelect'],
    [['F'], 'toolFrame'],
    [['I'], 'toolImage'],
    [['P'], 'toolPen'],
    [['H'], 'toolHighlighter'],
    [['E'], 'toolEraser'],
    [['R'], 'toolRect'],
    [['O'], 'toolEllipse'],
    [['L'], 'toolLine'],
    [['A'], 'toolArrow'],
    [['T'], 'toolText'],
    [['N'], 'toolNote'],
    [['Espace'], 'toolPan'],
  ];
  return (
    <Modal
      kicker={t('shortcuts.kicker')}
      title={t('shortcuts.title')}
      onClose={onClose}
      footer={<button type="button" className="btn btn-primary" onClick={onClose}>{t('shortcuts.close')}</button>}
    >
      <p className="shortcuts-lead">{t('shortcuts.lead')}</p>
      <section className="shortcut-group">
        <h3>{t('shortcuts.globalTitle')}</h3>
        <ShortcutRow keys={['/']} label={t('shortcuts.search')} />
        <ShortcutRow keys={['?']} label={t('shortcuts.thisPanel')} />
        <ShortcutRow keys={['Échap']} label={t('shortcuts.closeModal')} />
        <ShortcutRow keys={['Ctrl', 'D']} label={t('shortcuts.duplicate')} />
        <ShortcutRow keys={['Ctrl', 'C']} label={t('shortcuts.copy')} />
        <ShortcutRow keys={['Ctrl', 'V']} label={t('shortcuts.paste')} />
        <ShortcutRow keys={['Ctrl', 'A']} label={t('shortcuts.selectAll')} />
        <ShortcutRow keys={['Ctrl', 'G']} label={t('shortcuts.group')} />
        <ShortcutRow keys={['Ctrl', isEn ? 'Shift' : 'Maj', 'G']} label={t('shortcuts.ungroup')} />
        <ShortcutRow keys={[isEn ? 'Arrows' : 'Flèches']} label={t('shortcuts.nudge')} />
      </section>
      <section className="shortcut-group">
        <h3>{t('shortcuts.designTitle')}</h3>
        {tools.map(([keys, key]) => (
          <ShortcutRow key={key} keys={keys} label={t(`shortcuts.${key}`)} />
        ))}
      </section>
      <section className="shortcut-group">
        <h3>{t('shortcuts.designEditTitle')}</h3>
        <ShortcutRow keys={['Ctrl', 'Z']} label={t('shortcuts.undo')} />
        <ShortcutRow keys={['Ctrl', 'Maj', 'Z']} label={t('shortcuts.redo')} />
        <ShortcutRow keys={['Suppr']} label={t('shortcuts.delete')} />
        <ShortcutRow keys={['Échap']} label={t('shortcuts.deselect')} />
        <ShortcutRow keys={[isEn ? 'Double-click' : 'Double-clic']} label={t('shortcuts.editText')} />
        <ShortcutRow keys={['Ctrl', 'Clic']} label={t('common.selectPiece')} />
      </section>
      <section className="shortcut-group">
        <h3>{t('shortcuts.presentTitle')}</h3>
        <ShortcutRow keys={['→', 'Espace']} label={t('shortcuts.nextSlide')} />
        <ShortcutRow keys={['←']} label={t('shortcuts.prevSlide')} />
        <ShortcutRow keys={['Début', 'Fin']} label={t('shortcuts.firstLast')} />
        <ShortcutRow keys={['Échap']} label={t('shortcuts.exitPresent')} />
      </section>
    </Modal>
  );
}
