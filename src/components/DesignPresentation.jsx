import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { drawElement, hitTestElement } from '../lib/design.js';
import { findScreens } from '../lib/designSpec.js';
import { useI18n } from '../lib/i18n.jsx';

export default function DesignPresentation({ design, onClose }) {
  const { t } = useI18n();
  const elements = design.scene?.elements ?? [];
  const screens = useMemo(() => findScreens(elements), [elements]);
  const slides = useMemo(() => {
    if (screens.length) {
      return screens.map((screen, index) => ({
        id: screen.id,
        name: screen.name || (screen.stencilId
          ? t(`design.library.items.${screen.stencilId}`)
          : t('design.present.freeScreen', { number: index + 1 })),
        background: screen.frame?.fill || design.background,
        bounds: screen.bounds,
        elements: screen.elements,
      }));
    }
    return [{
      id: 'board',
      name: t('design.present.boardSlide'),
      background: design.background,
      bounds: { x: 0, y: 0, w: design.width, h: design.height },
      elements,
    }];
  }, [screens, design.width, design.height, elements, t]);

  const [index, setIndex] = useState(0);
  const canvasRef = useRef(null);
  const frameRef = useRef(null);
  const swipeRef = useRef(null);
  const layoutRef = useRef(null);
  const slide = slides[Math.min(index, slides.length - 1)];

  useEffect(() => {
    setIndex((value) => Math.min(value, slides.length - 1));
  }, [slides.length]);

  const go = useCallback((step) => {
    setIndex((value) => Math.min(slides.length - 1, Math.max(0, value + step)));
  }, [slides.length]);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const frame = frameRef.current;
    if (!canvas || !frame || !slide) return;
    const rect = frame.getBoundingClientRect();
    const cssW = Math.max(1, rect.width);
    const cssH = Math.max(1, rect.height);
    const dpr = window.devicePixelRatio || 1;
    const targetW = Math.round(cssW * dpr);
    const targetH = Math.round(cssH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0a0a0c';
    ctx.fillRect(0, 0, cssW, cssH);
    const { bounds } = slide;
    const padding = Math.min(56, Math.max(16, Math.min(cssW, cssH) * 0.05));
    const scale = Math.min((cssW - padding * 2) / bounds.w, (cssH - padding * 2) / bounds.h);
    const ox = (cssW - bounds.w * scale) / 2;
    const oy = (cssH - bounds.h * scale) / 2;
    ctx.save();
    ctx.beginPath();
    ctx.rect(ox, oy, bounds.w * scale, bounds.h * scale);
    ctx.clip();
    ctx.translate(ox - bounds.x * scale, oy - bounds.y * scale);
    ctx.scale(scale, scale);
    ctx.fillStyle = slide.background || design.background;
    ctx.fillRect(bounds.x, bounds.y, bounds.w, bounds.h);
    for (const el of slide.elements) drawElement(ctx, el);
    ctx.restore();
    layoutRef.current = { ox, oy, scale, bounds };
    // Thin accent frame around the slide.
    ctx.save();
    ctx.strokeStyle = '#3b3b44';
    ctx.lineWidth = 1;
    ctx.strokeRect(Math.round(ox) + 0.5, Math.round(oy) + 0.5, Math.round(bounds.w * scale), Math.round(bounds.h * scale));
    ctx.restore();
  }, [slide, design.background]);

  useEffect(() => {
    draw();
  }, [draw]);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return undefined;
    const observer = new ResizeObserver(() => draw());
    observer.observe(frame);
    return () => observer.disconnect();
  }, [draw]);

  useEffect(() => {
    const handleKey = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key === 'ArrowRight' || event.key === 'PageDown' || event.key === ' ') {
        event.preventDefault();
        go(event.shiftKey ? -1 : 1);
        return;
      }
      if (event.key === 'ArrowLeft' || event.key === 'PageUp') {
        event.preventDefault();
        go(-1);
        return;
      }
      if (event.key === 'Home') setIndex(0);
      if (event.key === 'End') setIndex(slides.length - 1);
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [go, onClose, slides.length]);

  useEffect(() => {
    let entered = false;
    try {
      if (document.fullscreenEnabled && !document.fullscreenElement && frameRef.current?.requestFullscreen) {
        frameRef.current.requestFullscreen().then(() => { entered = true; }).catch(() => {});
      }
    } catch {
      entered = false;
    }
    return () => {
      if (entered && document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
  }, []);

  const handlePointerDown = (event) => {
    swipeRef.current = { x: event.clientX, y: event.clientY };
  };
  const handlePointerUp = (event) => {
    const start = swipeRef.current;
    swipeRef.current = null;
    if (!start) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) >= 44 && Math.abs(dx) >= Math.abs(dy)) {
      go(dx < 0 ? 1 : -1);
      return;
    }
    // Tap on a hotspot: follow its screen flow.
    if (Math.hypot(dx, dy) > 10) return;
    const layout = layoutRef.current;
    const frame = frameRef.current;
    if (!layout || !frame || screens.length < 2 || !slide) return;
    const rect = frame.getBoundingClientRect();
    const wx = (event.clientX - rect.left - layout.ox) / layout.scale + layout.bounds.x;
    const wy = (event.clientY - rect.top - layout.oy) / layout.scale + layout.bounds.y;
    const hit = slide.elements.find((el) => el.flowTo && hitTestElement(el, [wx, wy], 0));
    if (!hit) return;
    const targetIndex = screens.findIndex((screen) => screen.id === hit.flowTo);
    if (targetIndex >= 0) setIndex(targetIndex);
  };

  return (
    <div
      className="design-present"
      ref={frameRef}
      role="dialog"
      aria-modal="true"
      aria-label={t('design.present.aria', { title: design.title })}
    >
      <div
        className="design-present-stage"
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => { swipeRef.current = null; }}
      >
        <canvas ref={canvasRef} className="design-present-canvas" aria-label={slide?.name ?? ''} />
      </div>

      <div className="design-present-top">
        <div className="design-present-title">
          <span className="eyebrow">{t('design.present.kicker')}</span>
          <strong>{design.title}</strong>
        </div>
        <button type="button" className="icon-btn design-present-close" onClick={onClose} aria-label={t('design.present.close')} title={t('design.present.close')}>
          <X size={20} aria-hidden="true" />
        </button>
      </div>

      <div className="design-present-bottom">
        <button
          type="button"
          className="icon-btn design-present-nav"
          onClick={() => go(-1)}
          disabled={index === 0}
          aria-label={t('design.present.prev')}
          title={t('design.present.prev')}
        >
          <ChevronLeft size={20} aria-hidden="true" />
        </button>
        <div className="design-present-info" aria-live="polite">
          <span className="mono design-present-count">{t('design.present.counter', { current: index + 1, total: slides.length })}</span>
          <span className="design-present-name">{slide?.name}</span>
        </div>
        <button
          type="button"
          className="icon-btn design-present-nav"
          onClick={() => go(1)}
          disabled={index >= slides.length - 1}
          aria-label={t('design.present.next')}
          title={t('design.present.next')}
        >
          <ChevronRight size={20} aria-hidden="true" />
        </button>
      </div>

      {slides.length > 1 && (
        <div className="design-present-dots" role="tablist" aria-label={t('design.present.slidesAria')}>
          {slides.map((item, i) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={i === index}
              aria-label={t('design.present.goTo', { number: i + 1, name: item.name })}
              className={`design-present-dot ${i === index ? 'is-active' : ''}`}
              onClick={() => setIndex(i)}
            />
          ))}
        </div>
      )}

      <p className="design-present-hint mono">{t('design.present.hint')}</p>
    </div>
  );
}
