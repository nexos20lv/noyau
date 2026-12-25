import { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, Square, Trash2, Upload } from 'lucide-react';
import { api, describeError, isAuthError } from '../lib/api.js';
import { formatDate, pad2 } from '../lib/format.js';
import { useI18n } from '../lib/i18n.jsx';
import { FormError } from './ui.jsx';
import { useToast } from './Toast.jsx';

const MAX_DURATION_MS = 120000;
const MIME_CANDIDATES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];

function formatDuration(ms) {
  const total = Math.max(0, Math.round(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

function pickMime() {
  if (typeof MediaRecorder === 'undefined') return '';
  return MIME_CANDIDATES.find((candidate) => MediaRecorder.isTypeSupported(candidate)) ?? '';
}

function blobToBase64(blob) {
  return blob.arrayBuffer().then((buffer) => {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    const step = 0x8000;
    for (let index = 0; index < bytes.length; index += step) {
      binary += String.fromCharCode(...bytes.subarray(index, index + step));
    }
    return window.btoa(binary);
  });
}

export default function VoiceNotesPanel({ project, onAuthLost }) {
  const { t, lang } = useI18n();
  const { push } = useToast();
  const [notes, setNotes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [recording, setRecording] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [draft, setDraft] = useState(null);
  const [title, setTitle] = useState('');
  const [transcript, setTranscript] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmId, setConfirmId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const startedAtRef = useRef(0);
  const timerRef = useRef(null);
  const draftUrlRef = useRef(null);
  const mountedRef = useRef(true);

  const stopStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    window.clearInterval(timerRef.current);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopStream();
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try { recorderRef.current.stop(); } catch { /* already stopped */ }
      }
      if (draftUrlRef.current) URL.revokeObjectURL(draftUrlRef.current);
    };
  }, [stopStream]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api(`/api/app/projects/${project.id}/voice-notes`)
      .then((data) => {
        if (!cancelled) setNotes(data);
      })
      .catch((loadError) => {
        if (cancelled) return;
        if (isAuthError(loadError)) {
          onAuthLost(loadError);
          return;
        }
        setError(describeError(loadError));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [project.id, onAuthLost]);

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  };

  const startRecording = async () => {
    setError('');
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError(t('notes.voiceUnsupported'));
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mountedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      const mimeType = pickMime();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];
      startedAtRef.current = Date.now();
      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        const durationMs = Math.min(MAX_DURATION_MS, Date.now() - startedAtRef.current);
        const type = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type });
        chunksRef.current = [];
        stopStream();
        if (!mountedRef.current) return;
        setRecording(false);
        if (!blob.size) {
          setError(t('notes.voiceError'));
          return;
        }
        if (draftUrlRef.current) URL.revokeObjectURL(draftUrlRef.current);
        const url = URL.createObjectURL(blob);
        draftUrlRef.current = url;
        setDraft({ blob, mime: type, durationMs, url });
        setTitle(t('notes.voiceTitleDefault', { n: pad2(notes.length + 1) }));
        setTranscript('');
      };
      recorder.start();
      setElapsedMs(0);
      setRecording(true);
      timerRef.current = window.setInterval(() => {
        const elapsed = Date.now() - startedAtRef.current;
        if (mountedRef.current) setElapsedMs(elapsed);
        if (elapsed >= MAX_DURATION_MS) {
          window.clearInterval(timerRef.current);
          stopRecording();
        }
      }, 200);
    } catch {
      stopStream();
      setRecording(false);
      setError(t('notes.voiceMicDenied'));
    }
  };

  const cancelDraft = () => {
    if (draftUrlRef.current) URL.revokeObjectURL(draftUrlRef.current);
    draftUrlRef.current = null;
    setDraft(null);
    setTitle('');
    setTranscript('');
    setError('');
  };

  const saveDraft = async (event) => {
    event.preventDefault();
    if (!draft || saving) return;
    setError('');
    const cleanTitle = title.trim() || t('notes.voiceTitleDefault', { n: pad2(notes.length + 1) });
    setSaving(true);
    try {
      const audio = await blobToBase64(draft.blob);
      const created = await api(`/api/app/projects/${project.id}/voice-notes`, {
        method: 'POST',
        body: {
          title: cleanTitle.slice(0, 120),
          transcript: transcript.trim(),
          mime: draft.mime,
          durationMs: Math.round(draft.durationMs),
          audio,
        },
      });
      setNotes((current) => [created, ...current]);
      push(t('notes.voiceSaved'));
      cancelDraft();
    } catch (saveError) {
      if (isAuthError(saveError)) {
        onAuthLost(saveError);
        return;
      }
      setError(describeError(saveError));
    } finally {
      if (mountedRef.current) setSaving(false);
    }
  };

  const removeNote = async (id) => {
    setError('');
    setDeletingId(id);
    try {
      await api(`/api/app/voice-notes/${id}`, { method: 'DELETE' });
      setNotes((current) => current.filter((item) => item.id !== id));
      setConfirmId(null);
      push(t('notes.voiceDeleted'));
    } catch (deleteError) {
      if (isAuthError(deleteError)) {
        onAuthLost(deleteError);
        return;
      }
      setError(describeError(deleteError));
    } finally {
      if (mountedRef.current) setDeletingId(null);
    }
  };

  return (
    <section className="voice-notes" aria-label={t('notes.voiceTitle')}>
      <div className="voice-head">
        <div>
          <span className="eyebrow">{t('notes.voiceTitle')}</span>
          <p className="voice-lead">{t('notes.voiceLead')}</p>
        </div>
        {!recording && !draft && (
          <button type="button" className="btn btn-primary" onClick={startRecording}>
            <Mic size={15} aria-hidden="true" />
            <span>{t('notes.voiceRecord')}</span>
          </button>
        )}
        {recording && (
          <button type="button" className="btn btn-danger voice-stop" onClick={stopRecording}>
            <Square size={13} aria-hidden="true" />
            <span>{t('notes.voiceStop')} · {formatDuration(elapsedMs)}</span>
          </button>
        )}
      </div>

      {recording && (
        <div className="voice-recorder" role="status">
          <span className="voice-recorder-dot" aria-hidden="true" />
          <span>{t('notes.voiceRecording')} {formatDuration(elapsedMs)}</span>
        </div>
      )}

      {error && <FormError message={error} />}

      {draft && (
        <form className="voice-review" onSubmit={saveDraft}>
          <span className="eyebrow">{t('notes.voiceReview')}</span>
          <audio controls src={draft.url} className="voice-audio" />
          <label className="field">
            <span className="field-label">{t('notes.voiceTitleLabel')} <em>*</em></span>
            <input
              type="text"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={120}
              placeholder={t('notes.voiceTitleDefault', { n: pad2(notes.length + 1) })}
              disabled={saving}
            />
          </label>
          <label className="field">
            <span className="field-label">{t('notes.voiceTranscriptLabel')} <small>{t('common.optional')}</small></span>
            <textarea
              value={transcript}
              onChange={(event) => setTranscript(event.target.value)}
              rows={3}
              maxLength={4000}
              placeholder={t('notes.voiceTranscriptPlaceholder')}
              disabled={saving}
            />
          </label>
          <div className="voice-review-actions">
            <button type="button" className="text-btn" onClick={cancelDraft} disabled={saving}>{t('notes.voiceCancel')}</button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
              <Upload size={14} aria-hidden="true" />
              <span>{saving ? t('common.saving') : t('notes.voiceSave')}</span>
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <p className="voice-lead" role="status">{t('notes.voiceLoading')}</p>
      ) : notes.length === 0 ? (
        <p className="voice-empty">{t('notes.voiceEmpty')}</p>
      ) : (
        <div className="voice-list">
          {notes.map((note) => (
            <article key={note.id} className="voice-item">
              <div className="voice-item-head">
                <div>
                  <strong>{note.title}</strong>
                  <span className="mono voice-item-meta">
                    {formatDuration(note.durationMs)} · {formatDate(note.createdAt, lang)}
                  </span>
                </div>
                {confirmId === note.id ? (
                  <span className="delete-confirm">
                    <span>{t('notes.voiceDeleteConfirm', { title: note.title })}</span>
                    <button type="button" className="btn btn-sm btn-danger" onClick={() => removeNote(note.id)} disabled={deletingId === note.id}>
                      {deletingId === note.id ? t('common.deleting') : t('common.confirm')}
                    </button>
                    <button type="button" className="text-btn" onClick={() => setConfirmId(null)}>{t('common.no')}</button>
                  </span>
                ) : (
                  <button
                    type="button"
                    className="icon-btn icon-btn-sm btn-danger-ghost"
                    onClick={() => setConfirmId(note.id)}
                    aria-label={`${t('notes.voiceDelete')} — ${note.title}`}
                    title={t('notes.voiceDelete')}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                )}
              </div>
              <audio controls preload="none" src={note.audioUrl} className="voice-audio" />
              {note.transcript && <p className="voice-transcript">{note.transcript}</p>}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
