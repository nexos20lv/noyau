/* Export PDF multi-pages sans dépendance : une page par écran, image JPEG + titre. */
import { drawElement } from './design.js';
import { findScreens, screenDisplayName } from './designSpec.js';
import fr from './translations/fr.js';
import en from './translations/en.js';

const encoder = new TextEncoder();

const PDF_CHAR_MAP = {
  '\u2014': '-', '\u2013': '-', '\u2212': '-', '\u2019': "'", '\u2018': "'",
  '\u201c': '"', '\u201d': '"', '\u2026': '...', '\u00a0': ' ', '\u20ac': '\\200',
};

function pdfString(value) {
  let out = '';
  for (const ch of String(value ?? '')) {
    if (Object.prototype.hasOwnProperty.call(PDF_CHAR_MAP, ch)) {
      out += PDF_CHAR_MAP[ch];
      continue;
    }
    const code = ch.codePointAt(0);
    if (ch === '(' || ch === ')' || ch === '\\') out += `\\${ch}`;
    else if (code >= 32 && code <= 126) out += ch;
    else if (code >= 160 && code <= 255) out += `\\${code.toString(8).padStart(3, '0')}`;
    else if (ch === '\n') out += ' ';
    else if (code > 255) out += '?';
  }
  return out;
}

function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(hex ?? '').trim());
  if (!m) return [0.055, 0.055, 0.063];
  return [parseInt(m[1], 16) / 255, parseInt(m[2], 16) / 255, parseInt(m[3], 16) / 255]
    .map((value) => value.toFixed(3));
}

/** Page layout for an A4 sheet matching the image orientation. */
function layoutPage(imgW, imgH) {
  const landscape = imgW >= imgH;
  const pageW = landscape ? 842 : 595;
  const pageH = landscape ? 595 : 842;
  const margin = 28;
  const titleSpace = 18;
  const availW = pageW - margin * 2;
  const availH = pageH - margin * 2 - titleSpace;
  const scale = Math.min(availW / imgW, availH / imgH);
  const drawW = imgW * scale;
  const drawH = imgH * scale;
  return {
    pageW,
    pageH,
    titleX: margin,
    titleY: pageH - margin - 2,
    imgX: margin + (availW - drawW) / 2,
    imgY: margin + (availH - drawH) / 2,
    imgW: drawW,
    imgH: drawH,
  };
}

/**
 * Build PDF bytes from pages: [{ title, jpeg: Uint8Array, imgW, imgH }].
 * Pure function so it can be tested in Node without a canvas.
 */
export function buildPdfBytes(pages, { background = '#0e0e10' } = {}) {
  if (!pages.length) throw new Error('pdf_empty');
  const parts = [];
  let length = 0;
  const push = (chunk) => {
    const bytes = typeof chunk === 'string' ? encoder.encode(chunk) : chunk;
    parts.push(bytes);
    length += bytes.length;
    return bytes.length;
  };
  const offsets = [];
  const startObject = (id) => {
    offsets[id] = length;
    push(`${id} 0 obj\n`);
  };

  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');

  const [bgR, bgG, bgB] = hexToRgb(background);
  const pageObjectIds = pages.map((_, index) => 5 + index * 3);
  const fontId = 3;

  startObject(1);
  push('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  startObject(2);
  push(`<< /Type /Pages /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>\nendobj\n`);
  startObject(fontId);
  push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n');

  pages.forEach((page, index) => {
    const pageId = pageObjectIds[index];
    const contentId = pageId + 1;
    const imageId = pageId + 2;
    const box = layoutPage(page.imgW, page.imgH);
    const content = [
      `q ${bgR} ${bgG} ${bgB} rg 0 0 ${box.pageW} ${box.pageH} re f Q`,
      `q ${box.imgW.toFixed(2)} 0 0 ${box.imgH.toFixed(2)} ${box.imgX.toFixed(2)} ${box.imgY.toFixed(2)} cm /Im0 Do Q`,
      `BT /F1 11 Tf 0.961 0.961 0.961 rg ${box.titleX} ${box.titleY.toFixed(2)} Td (${pdfString(page.title)}) Tj ET`,
    ].join('\n');

    startObject(pageId);
    push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${box.pageW} ${box.pageH}] /Resources << /XObject << /Im0 ${imageId} 0 R >> /Font << /F1 ${fontId} 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`);

    startObject(contentId);
    push(`<< /Length ${encoder.encode(content).length} >>\nstream\n${content}\nendstream\nendobj\n`);

    startObject(imageId);
    push(`<< /Type /XObject /Subtype /Image /Width ${page.imgW} /Height ${page.imgH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpeg.length} >>\nstream\n`);
    push(page.jpeg);
    push('\nendstream\nendobj\n');
  });

  const xrefOffset = length;
  const totalObjects = 4 + pages.length * 3;
  let xref = `xref\n0 ${totalObjects}\n0000000000 65535 f \n`;
  for (let id = 1; id < totalObjects; id += 1) {
    xref += `${String(offsets[id] ?? 0).padStart(10, '0')} 00000 n \n`;
  }
  push(xref);
  push(`trailer\n<< /Size ${totalObjects} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let cursor = 0;
  for (const part of parts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  return out;
}

function dataUrlToBytes(dataUrl) {
  const base64 = String(dataUrl).split(',')[1] ?? '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Render one screen (or the whole board) to a JPEG image. */
function renderSliceToJpeg(design, slice) {
  const b = slice.bounds;
  const scale = Math.min(2, 2400 / Math.max(1, b.w, b.h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(b.w * scale));
  canvas.height = Math.max(1, Math.round(b.h * scale));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = slice.background || design.background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(scale, scale);
  ctx.translate(-b.x, -b.y);
  for (const el of slice.elements) drawElement(ctx, el);
  const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
  return { jpeg: dataUrlToBytes(dataUrl), imgW: canvas.width, imgH: canvas.height };
}

/** Build the multi-page PDF of a board: one page per screen, with the screen name. */
export function buildBoardPdf(design, lang = 'fr') {
  const dict = lang === 'en' ? en : fr;
  const elements = design.scene?.elements ?? [];
  const screens = findScreens(elements);
  const slices = screens.length
    ? screens.map((screen, index) => ({
      title: `${design.title} — ${screenDisplayName(screen, index, lang)}`,
      bounds: screen.bounds,
      background: screen.frame?.fill || design.background,
      elements: screen.elements,
    }))
    : [{
      title: design.title,
      bounds: { x: 0, y: 0, w: design.width, h: design.height },
      elements,
    }];
  const pages = slices.map((slice) => ({ title: slice.title, ...renderSliceToJpeg(design, slice) }));
  void dict;
  const bytes = buildPdfBytes(pages, { background: design.background });
  return new Blob([bytes], { type: 'application/pdf' });
}
