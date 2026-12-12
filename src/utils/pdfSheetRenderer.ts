import type { jsPDF } from 'jspdf';
import type { PageSettings, StudioDocument } from '../types/document';
import { defaultChartSpec, renderChartSvg, type ChartSpec } from './chartSvg';
import {
  composeRunningFooterZones,
  extractOutlineFromHtml,
  getPaperDimensionsMm,
  paginateHtmlForPreview,
  resolveAccentHex,
  resolveHtmlTableFormulas,
  resolveMarginsMm,
  resolveSectionPageSettings,
  resolveWatermarkImage,
  resolveWatermarkText,
  sanitizeFilename,
  type PaginatedSheetMeta,
  type ResolvedImageWatermark,
} from './documentEngine';
import { blobToDataUrl, inlineMediaUrlsInHtml } from './mediaStore';
import {
  applyCssTextTransform,
  groupDomWordsIntoPdfRuns,
  type DomWordBox,
  type PdfBuiltInFont,
  type PdfFontStyle,
  type PdfTextAlign,
} from './pdfDomLayout';
import { buildDocVariableContext, resolveSmartVariables } from './smartVariables';

const PX_PER_MM = 3.78;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function parseCssRgba(raw: string | null | undefined): [number, number, number, number] | null {
  if (!raw) return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || trimmed === 'transparent' || trimmed === 'none') return null;

  const rgbaMatch = trimmed.match(
    /^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/
  );
  if (rgbaMatch) {
    const r = Math.max(0, Math.min(255, Math.round(Number(rgbaMatch[1]))));
    const g = Math.max(0, Math.min(255, Math.round(Number(rgbaMatch[2]))));
    const b = Math.max(0, Math.min(255, Math.round(Number(rgbaMatch[3]))));
    let a = 1;
    if (rgbaMatch[4] !== undefined) {
      a = rgbaMatch[4].endsWith('%')
        ? parseFloat(rgbaMatch[4]) / 100
        : parseFloat(rgbaMatch[4]);
    }
    if (!Number.isFinite(a) || a <= 0.005) return null;
    return [r, g, b, Math.min(1, a)];
  }

  const hex6 = trimmed.match(/^#([0-9a-f]{6})$/);
  if (hex6) {
    const n = parseInt(hex6[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
  }
  const hex3 = trimmed.match(/^#([0-9a-f]{3})$/);
  if (hex3) {
    const [r, g, b] = hex3[1];
    return [parseInt(r + r, 16), parseInt(g + g, 16), parseInt(b + b, 16), 1];
  }
  return null;
}

function blendRgbaOverWhite(rgba: [number, number, number, number]): [number, number, number] {
  const [r, g, b, a] = rgba;
  if (a >= 0.995) return [r, g, b];
  return [
    Math.round(255 * (1 - a) + r * a),
    Math.round(255 * (1 - a) + g * a),
    Math.round(255 * (1 - a) + b * a),
  ];
}

function hasDevanagariScript(text: string): boolean {
  return /[\u0900-\u097F]/.test(text);
}

function buildFontStacks(fontTheme: PageSettings['fontTheme']): {
  body: string;
  heading: string;
} {
  if (fontTheme === 'academic') {
    return {
      body: '"Times New Roman", Times, Georgia, serif',
      heading: '"Times New Roman", Times, Georgia, serif',
    };
  }
  if (fontTheme === 'editorial') {
    return {
      body: '"Source Serif 4", Georgia, "Times New Roman", serif',
      heading: '"Playfair Display", Georgia, "Times New Roman", serif',
    };
  }
  if (fontTheme === 'technical') {
    return {
      body: '"Plus Jakarta Sans", Inter, system-ui, -apple-system, sans-serif',
      heading: '"JetBrains Mono", "Fira Code", Consolas, monospace',
    };
  }
  return {
    body: '"Plus Jakarta Sans", Inter, system-ui, -apple-system, sans-serif',
    heading: '"Plus Jakarta Sans", Inter, system-ui, -apple-system, sans-serif',
  };
}

/**
 * Inlines every `data-media-id` and `blob:` image into `data:image/...` URLs
 * so both offscreen DOM layout measurement and jsPDF embedding are instantaneous and reliable.
 */
async function inlineAllImagesForPdf(html: string): Promise<string> {
  if (!html) return '<p></p>';
  const withMedia = await inlineMediaUrlsInHtml(html);
  const parser = new DOMParser();
  const parsed = parser.parseFromString(withMedia, 'text/html');
  const imgs = Array.from(parsed.querySelectorAll('img'));

  for (const img of imgs) {
    const src = (img.getAttribute('src') || '').trim();
    if (!src || src.startsWith('data:image/')) continue;
    if (src.startsWith('blob:')) {
      try {
        const resp = await fetch(src);
        const blob = await resp.blob();
        const dataUrl = await blobToDataUrl(blob);
        if (dataUrl.startsWith('data:image/')) {
          img.setAttribute('src', dataUrl);
        }
      } catch {
        // leave src as-is if unresolvable
      }
    }
  }

  return parsed.body.innerHTML;
}

/**
 * Renders a pre-blended **lossless PNG** image watermark onto pure `#FFFFFF` white
 * (zero JPEG compression artifacts / zero faint gray box around logo edges) for PDF embedding.
 */
export async function prepareWatermarkImageForPdfLossless(
  wm: ResolvedImageWatermark | null
): Promise<{ dataUrl: string; width: number; height: number } | null> {
  if (!wm || !wm.dataUrl || !wm.dataUrl.startsWith('data:image/')) return null;

  return await new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const MAX_EDGE = 1000;
        const srcW = img.naturalWidth || 600;
        const srcH = img.naturalHeight || 600;
        const scale = Math.min(1, MAX_EDGE / Math.max(srcW, srcH, 1));
        const targetW = Math.max(1, Math.round(srcW * scale));
        const targetH = Math.max(1, Math.round(srcH * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.save();
        ctx.globalAlpha = wm.opacity;
        if (wm.washout && 'filter' in ctx) {
          ctx.filter = 'brightness(1.22) contrast(0.75) saturate(0.35)';
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        ctx.restore();
        resolve({
          dataUrl: canvas.toDataURL('image/png'),
          width: targetW,
          height: targetH,
        });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = wm.dataUrl;
  });
}

/**
 * Renders an alpha-baked **transparent PNG** watermark (for either Image or Text mode)
 * suitable for Word OOXML `word/header*.xml` (`behindDoc="1"`).
 */
export async function prepareWatermarkPngForDocx(params: {
  settings: PageSettings;
  pageWidthPx: number;
  pageHeightPx: number;
}): Promise<{
  dataUrl: string;
  widthPx: number;
  heightPx: number;
  altLabel: string;
} | null> {
  const { settings, pageWidthPx, pageHeightPx } = params;
  const wmImg = resolveWatermarkImage(settings);
  const wmText = resolveWatermarkText(settings);

  if (wmImg && wmImg.dataUrl.startsWith('data:image/')) {
    return await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const srcW = img.naturalWidth || 600;
          const srcH = img.naturalHeight || 600;
          const maxW = pageWidthPx * (wmImg.scalePct / 100);
          const maxH = pageHeightPx * (wmImg.scalePct / 100);
          const aspect = srcW / Math.max(1, srcH);
          let drawW = maxW;
          let drawH = drawW / Math.max(0.1, aspect);
          if (drawH > maxH) {
            drawH = maxH;
            drawW = drawH * aspect;
          }

          const renderScale = 2;
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(2, Math.round(drawW * renderScale));
          canvas.height = Math.max(2, Math.round(drawH * renderScale));
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(null);
            return;
          }
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.save();
          ctx.globalAlpha = wmImg.opacity;
          if (wmImg.washout && 'filter' in ctx) {
            ctx.filter = 'brightness(1.22) contrast(0.75) saturate(0.35)';
          }
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          ctx.restore();

          resolve({
            dataUrl: canvas.toDataURL('image/png'),
            widthPx: Math.round(drawW),
            heightPx: Math.round(drawH),
            altLabel: 'Document Image Watermark',
          });
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = wmImg.dataUrl;
    });
  }

  if (wmText) {
    try {
      const boxW = Math.round(pageWidthPx * 0.82);
      const boxH = Math.round(pageHeightPx * 0.56);
      const scale = 2;
      const canvas = document.createElement('canvas');
      canvas.width = boxW * scale;
      canvas.height = boxH * scale;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.save();
      ctx.scale(scale, scale);
      ctx.translate(boxW / 2, boxH / 2);
      ctx.rotate((-35 * Math.PI) / 180);
      ctx.globalAlpha = Math.max(0.05, Math.min(0.5, settings.watermark?.opacity ?? 0.12));
      ctx.fillStyle = settings.watermark?.color || '#64748B';
      const upper = wmText.toUpperCase();
      const fontSize = upper.length > 16 ? 48 : 64;
      ctx.font = `800 ${fontSize}px "Plus Jakarta Sans", Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(upper, 0, 0);
      ctx.restore();

      return {
        dataUrl: canvas.toDataURL('image/png'),
        widthPx: boxW,
        heightPx: boxH,
        altLabel: upper,
      };
    } catch {
      return null;
    }
  }

  return null;
}

async function svgElementToPngDataUrl(
  svgEl: SVGSVGElement,
  targetWPx: number,
  targetHPx: number
): Promise<string | null> {
  try {
    const clone = svgEl.cloneNode(true) as SVGSVGElement;
    if (!clone.getAttribute('xmlns')) {
      clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    }
    const w = Math.max(40, Math.round(targetWPx));
    const h = Math.max(40, Math.round(targetHPx));
    clone.setAttribute('width', String(w));
    clone.setAttribute('height', String(h));

    const markup = new XMLSerializer().serializeToString(clone);
    const svgUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;
    const scale = 2;

    return await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = w * scale;
          canvas.height = h * scale;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(null);
            return;
          }
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/png'));
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = svgUrl;
    });
  } catch {
    return null;
  }
}

async function normalizeRasterImageForPdf(
  imgEl: HTMLImageElement
): Promise<{ dataUrl: string; format: 'PNG' | 'JPEG' } | null> {
  const src = (imgEl.getAttribute('src') || '').trim();
  if (!src || !src.startsWith('data:image/')) return null;

  const isPng = src.startsWith('data:image/png');
  const isJpeg = src.startsWith('data:image/jpeg') || src.startsWith('data:image/jpg');
  const natW = imgEl.naturalWidth || 600;
  const natH = imgEl.naturalHeight || 400;
  const MAX_EDGE = 1600;

  if ((isPng || isJpeg) && Math.max(natW, natH) <= MAX_EDGE && src.length <= 280_000) {
    return { dataUrl: src, format: isJpeg ? 'JPEG' : 'PNG' };
  }

  // Downsample oversized images or convert webp/svg data URLs to crisp PNG/JPEG for jsPDF
  return await new Promise((resolve) => {
    try {
      const scale = Math.min(1, MAX_EDGE / Math.max(natW, natH, 1));
      const targetW = Math.max(1, Math.round(natW * scale));
      const targetH = Math.max(1, Math.round(natH * scale));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(isJpeg || isPng ? { dataUrl: src, format: isJpeg ? 'JPEG' : 'PNG' } : null);
        return;
      }

      ctx.clearRect(0, 0, targetW, targetH);
      ctx.drawImage(imgEl, 0, 0, targetW, targetH);

      let hasAlpha = false;
      try {
        const sample = ctx.getImageData(0, 0, Math.min(targetW, 96), Math.min(targetH, 96)).data;
        for (let i = 3; i < sample.length; i += 16) {
          if (sample[i] < 250) {
            hasAlpha = true;
            break;
          }
        }
      } catch {
        hasAlpha = true;
      }

      if (hasAlpha) {
        resolve({ dataUrl: canvas.toDataURL('image/png'), format: 'PNG' });
      } else {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(imgEl, 0, 0, targetW, targetH);
        resolve({ dataUrl: canvas.toDataURL('image/jpeg', 0.88), format: 'JPEG' });
      }
    } catch {
      resolve(isJpeg || isPng ? { dataUrl: src, format: isJpeg ? 'JPEG' : 'PNG' } : null);
    }
  });
}

/**
 * Hydrates dynamic sheet body HTML identically to Preview & High-DPI PNG export,
 * adding `data-toc-target-pdf-page` onto TOC rows and preserving images inside tables & columns.
 */
function hydrateSheetHtmlForPdf(params: {
  rawSegmentHtml: string;
  doc: StudioDocument;
  ctxVars: ReturnType<typeof buildDocVariableContext>;
  headingPageLabels: string[];
  headingPageMap: number[];
  hasCover: boolean;
  accentHex: string;
}): string {
  const { rawSegmentHtml, doc, ctxVars, headingPageLabels, headingPageMap, hasCover, accentHex } =
    params;
  const resolved = resolveHtmlTableFormulas(resolveSmartVariables(rawSegmentHtml, ctxVars, true));
  const parser = new DOMParser();
  const parsed = parser.parseFromString(resolved || '<p></p>', 'text/html');

  parsed.body.querySelectorAll('.no-print').forEach((n) => n.remove());

  // Hydrate Chart SVGs
  parsed.body.querySelectorAll('div[data-type="chart-block"]').forEach((el) => {
    const specRaw = el.getAttribute('data-spec') || '';
    let spec: ChartSpec = defaultChartSpec('bar');
    try {
      spec = { ...spec, ...(JSON.parse(specRaw) as Partial<ChartSpec>) };
    } catch {
      // default spec
    }
    el.innerHTML = renderChartSvg(spec);
  });

  // Hydrate Mermaid Diagram SVGs
  parsed.body.querySelectorAll('div[data-type="mermaid-diagram"]').forEach((el) => {
    const svg = el.getAttribute('data-svg') || '';
    if (svg && svg.includes('<svg')) {
      el.innerHTML = svg;
    } else {
      const code = el.getAttribute('data-code') || el.textContent || '';
      el.innerHTML = `<pre style="background:#161B26;color:#E2E8F0;padding:10px;border-radius:6px;font-size:11px;white-space:pre-wrap;">${escapeHtml(
        code
      )}</pre>`;
    }
  });

  // Hydrate Auto TOC cleanly with dotted leaders, exact page labels, and PDF internal page link targets
  const outline = extractOutlineFromHtml(doc.contentHtml);
  parsed.body.querySelectorAll('div[data-type="toc-block"]').forEach((el) => {
    const rows = outline
      .map((h, idx) => {
        const indentPx = h.level === 1 ? 0 : h.level === 2 ? 14 : 28;
        const pageLabel = headingPageLabels[idx] ?? '1';
        const targetPdfPage = (headingPageMap[idx] ?? 1) + (hasCover ? 1 : 0);
        const weight = h.level === 1 ? 700 : h.level === 2 ? 500 : 400;
        const color = h.level === 1 ? '#111827' : h.level === 2 ? '#334155' : '#64748B';
        return `<div data-toc-row="true" data-toc-target-pdf-page="${targetPdfPage}" style="display:flex;align-items:baseline;gap:8px;padding:3px 0 3px ${indentPx}px;font-size:13px;line-height:1.45;color:${color};font-weight:${weight};"><span style="white-space:nowrap;">${escapeHtml(
          resolveSmartVariables(h.text, ctxVars)
        )}</span><span data-dotted-leader="true" style="flex:1;min-width:18px;border-bottom:1px dotted #94A3B8;position:relative;top:-3px;"></span><span style="font-family:monospace;font-size:12px;color:#475569;font-weight:600;white-space:nowrap;">${escapeHtml(
          pageLabel
        )}</span></div>`;
      })
      .join('');
    el.innerHTML = `<div style="margin:12px 0;"><div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.12em;color:#475569;border-bottom:1px solid #CBD5E1;padding-bottom:6px;margin-bottom:8px;">Table of Contents</div>${
      rows || '<div style="font-size:12px;color:#94A3B8;font-style:italic;">No headings</div>'
    }</div>`;
  });

  // Hydrate Dot-Leader Rows
  parsed.body.querySelectorAll('div[data-type="dot-leader"]').forEach((el) => {
    const title = (
      el.getAttribute('data-title') ??
      el.querySelector('.folio-dot-leader-title')?.textContent ??
      ''
    ).trim();
    const page = (
      el.getAttribute('data-page') ??
      el.querySelector('.folio-dot-leader-page')?.textContent ??
      ''
    ).trim();
    const indent = Math.max(0, Math.min(3, Number(el.getAttribute('data-indent')) || 0));
    el.setAttribute(
      'style',
      `display:flex;align-items:baseline;gap:8px;padding-left:${indent * 22}px;margin:4px 0;font-size:14px;line-height:1.5;`
    );
    el.innerHTML = `<span style="color:#18181B;white-space:nowrap;">${escapeHtml(
      title
    )}</span><span data-dotted-leader="true" style="flex:1;min-width:18px;border-bottom:1px dotted #94A3B8;position:relative;top:-3px;"></span><span style="font-variant-numeric:tabular-nums;color:#334155;font-weight:500;white-space:nowrap;">${escapeHtml(
      page
    )}</span>`;
  });

  // Hydrate Smart Images (top-level, inside .folio-columns, and inside table cells!)
  parsed.body.querySelectorAll('figure[data-type="smart-image"]').forEach((el) => {
    const fig = el as HTMLElement;
    const widthPct = Math.max(8, Math.min(100, Number(fig.getAttribute('data-width')) || 75));
    const parentCell = fig.closest('td, th') as HTMLElement | null;
    const cellAlign = parentCell
      ? (parentCell.getAttribute('data-align') || parentCell.style.textAlign || '').trim()
      : '';
    const align = (fig.getAttribute('data-align') || cellAlign || 'center').trim();
    const rounded = fig.getAttribute('data-rounded') !== 'false';
    const shadow = fig.getAttribute('data-shadow') === 'true';
    const img = fig.querySelector('img');
    const cap = fig.querySelector('figcaption');

    const vMargin = parentCell ? '4px' : '10px';
    if (align === 'float-left') {
      fig.setAttribute(
        'style',
        `float:left;width:${widthPct}%;margin:2px 14px 8px 0;display:block;box-sizing:border-box;`
      );
    } else if (align === 'float-right') {
      fig.setAttribute(
        'style',
        `float:right;width:${widthPct}%;margin:2px 0 8px 14px;display:block;box-sizing:border-box;`
      );
    } else if (align === 'left') {
      fig.setAttribute(
        'style',
        `width:${widthPct}%;margin:${vMargin} auto ${vMargin} 0;display:block;box-sizing:border-box;`
      );
    } else if (align === 'right') {
      fig.setAttribute(
        'style',
        `width:${widthPct}%;margin:${vMargin} 0 ${vMargin} auto;display:block;box-sizing:border-box;`
      );
    } else {
      fig.setAttribute(
        'style',
        `width:${widthPct}%;margin:${vMargin} auto;display:block;box-sizing:border-box;`
      );
    }

    if (img) {
      img.setAttribute(
        'style',
        `width:100%;height:auto;display:block;${rounded ? 'border-radius:8px;' : ''}${
          shadow ? 'box-shadow:0 8px 24px rgba(15,23,42,0.12);' : ''
        }`
      );
    }
    if (cap) {
      if (!cap.textContent?.trim()) {
        cap.remove();
      } else {
        cap.setAttribute(
          'style',
          'margin-top:5px;text-align:center;font-size:11.5px;color:#64748B;font-style:italic;'
        );
      }
    }
  });

  // Hydrate raw <img> elements inside tables or columns (not wrapped in figure[data-type="smart-image"])
  parsed.body.querySelectorAll('img').forEach((img) => {
    if (img.closest('figure[data-type="smart-image"]') || img.closest('div[data-type="signature-block"]')) {
      return;
    }
    const existing = img.getAttribute('style') || '';
    const dataW = img.getAttribute('data-width');
    const widthRule = dataW && !existing.includes('width') ? `width:${dataW}%;` : '';
    img.setAttribute(
      'style',
      `${existing};${widthRule}max-width:100%;height:auto;display:inline-block;`
    );
  });

  // Hydrate Signature blocks (respecting center/right alignment if placed inside centered/right column)
  parsed.body.querySelectorAll('div[data-type="signature-block"]').forEach((el) => {
    const sig = el.getAttribute('data-sig') || el.querySelector('img')?.getAttribute('src') || '';
    const signer = el.getAttribute('data-signer') || 'Authorized Signer';
    const role = el.getAttribute('data-role') || '';
    const date = el.getAttribute('data-date') || '';
    const meta = [role, date].filter(Boolean).join(' · ');
    const explicitAlign = (el.getAttribute('data-align') || (el as HTMLElement).style.textAlign || '').trim();
    const marginAuto =
      explicitAlign === 'center'
        ? '14px auto'
        : explicitAlign === 'right'
        ? '14px 0 14px auto'
        : '14px 0';
    el.setAttribute(
      'style',
      `margin:${marginAuto};max-width:300px;border:1px solid #CBD5E1;border-radius:8px;padding:12px 14px;background:#FFFFFF;`
    );
    el.innerHTML = `${
      sig.startsWith('data:image/')
        ? `<img src="${sig}" alt="Signature" style="max-height:56px;max-width:100%;display:block;margin-bottom:6px;" />`
        : '<div style="height:40px;"></div>'
    }<div style="border-top:1px solid #94A3B8;padding-top:6px;font-size:13px;font-weight:700;color:#111827;">${escapeHtml(
      signer
    )}</div>${
      meta
        ? `<div style="font-size:11px;color:#64748B;margin-top:2px;">${escapeHtml(meta)}</div>`
        : ''
    }`;
  });

  // Hydrate Math blocks cleanly
  parsed.body.querySelectorAll('[data-type="math-block"]').forEach((el) => {
    const latex = el.getAttribute('data-latex') || el.textContent || '';
    el.setAttribute(
      'style',
      'margin:12px 0;padding:10px 14px;background:#F8FAFC;border-radius:6px;text-align:center;font-family:"Times New Roman",Georgia,serif;font-style:italic;font-size:15px;color:#111827;'
    );
    el.textContent = latex;
  });

  // Hydrate Task List checkboxes as explicit vector markers
  parsed.body.querySelectorAll('ul[data-type="taskList"] > li').forEach((li) => {
    const checked = li.getAttribute('data-checked') === 'true';
    const checkbox = li.querySelector('input[type="checkbox"]');
    if (checkbox) {
      const box = parsed.createElement('span');
      box.setAttribute('data-task-checkbox', 'true');
      box.setAttribute('data-checked', checked ? 'true' : 'false');
      box.setAttribute(
        'style',
        `display:inline-block;width:13px;height:13px;border-radius:3px;margin-right:8px;margin-top:4px;flex-shrink:0;border:1.5px solid ${
          checked ? accentHex : '#94A3B8'
        };background:${checked ? accentHex : '#FFFFFF'};`
      );
      checkbox.replaceWith(box);
    }
  });

  // Hydrate cell background colors & alignments from data-bg / data-align
  parsed.body.querySelectorAll('th, td').forEach((cell) => {
    const bg = cell.getAttribute('data-bg');
    const align = cell.getAttribute('data-align');
    let style = cell.getAttribute('style') || '';
    if (bg) style += `;background-color:${bg};`;
    if (align) style += `;text-align:${align};`;
    if (style) cell.setAttribute('style', style);
  });

  return parsed.body.innerHTML;
}

function buildPdfSheetCss(params: {
  scopeId: string;
  w: number;
  h: number;
  padT: number;
  padR: number;
  padB: number;
  padL: number;
  accentHex: string;
  settings: PageSettings;
}): string {
  const { scopeId, w, h, padT, padR, padB, padL, accentHex, settings } = params;
  const fonts = buildFontStacks(settings.fontTheme);
  const lh = settings.lineHeight || 1.65;
  const firstIndent = settings.firstLineIndentMm || 0;
  const s = `#${scopeId}`;

  return `
    ${s}, ${s} * { box-sizing: border-box; }
    ${s} .sheet {
      position: relative;
      width: ${w}px;
      height: ${h}px;
      background: #FFFFFF;
      color: #18181B;
      font-family: ${fonts.body};
      overflow: hidden;
    }
    ${s} .sheet-inner {
      position: relative;
      z-index: 2;
      width: 100%;
      height: 100%;
      padding: ${padT}px ${padR}px ${padB}px ${padL}px;
    }
    ${s} .wm-layer {
      position: absolute;
      inset: 0;
      z-index: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      pointer-events: none;
      overflow: hidden;
    }
    ${s} .running-header {
      position: absolute;
      top: ${Math.max(18, Math.round(padT * 0.42))}px;
      left: ${padL}px;
      right: ${padR}px;
      z-index: 3;
      display: grid;
      grid-template-columns: 1fr auto 1fr;
      align-items: center;
      gap: 8px;
      font-size: 10.5px;
      color: #64748B;
      font-family: ${fonts.body};
    }
    ${s} .running-footer {
      position: absolute;
      bottom: ${Math.max(16, Math.round(padB * 0.36))}px;
      left: ${padL}px;
      right: ${padR}px;
      z-index: 3;
      border-top: 1px solid #E2E8F0;
      padding-top: 6px;
      display: grid;
      grid-template-columns: 1fr auto 1fr;
      align-items: center;
      gap: 8px;
      font-size: 10.5px;
      color: #64748B;
      font-family: ${fonts.body};
    }
    ${s} .title-banner {
      margin-bottom: 18px;
      padding-bottom: 12px;
      border-bottom: 1px solid #E2E8F0;
    }
    ${s} .title-banner h1 {
      margin: 0 0 6px 0;
      font-family: ${fonts.heading};
      font-size: 27px;
      line-height: 1.2;
      font-weight: 700;
      color: ${accentHex};
      letter-spacing: -0.02em;
    }
    ${s} .title-banner p {
      margin: 0;
      font-size: 13.5px;
      line-height: 1.45;
      color: #64748B;
    }
    ${s} .folio-prose {
      font-family: ${fonts.body};
      font-size: 14.5px;
      line-height: ${lh};
      color: #18181B;
      word-wrap: break-word;
    }
    ${s} .folio-prose > *:first-child { margin-top: 0; }
    ${s} .folio-prose::after { content: ""; display: block; clear: both; }
    ${s} .folio-prose h1 {
      font-family: ${fonts.heading};
      font-size: 24px;
      font-weight: 700;
      line-height: 1.25;
      color: #111827;
      margin: 18px 0 8px 0;
    }
    ${s} .folio-prose h2 {
      font-family: ${fonts.heading};
      font-size: 18.5px;
      font-weight: 700;
      line-height: 1.3;
      color: ${accentHex};
      margin: 16px 0 7px 0;
    }
    ${s} .folio-prose h3 {
      font-family: ${fonts.heading};
      font-size: 15.5px;
      font-weight: 600;
      line-height: 1.35;
      color: #1F2937;
      margin: 13px 0 5px 0;
    }
    ${s} .folio-prose p {
      margin: 0 0 11px 0;
      min-height: 1em;
      ${firstIndent > 0 ? `text-indent: ${firstIndent}mm;` : ''}
    }
    ${s} .folio-prose p[style*="text-align: center"],
    ${s} .folio-prose p[style*="text-align: right"],
    ${s} .folio-prose p[data-indent] {
      text-indent: 0;
    }
    ${s} .folio-prose p:empty::before {
      content: "\\00a0";
      display: inline-block;
    }
    ${s} .folio-prose blockquote {
      margin: 12px 0;
      padding: 10px 14px;
      border-left: 3px solid ${accentHex};
      background: #F4F6F9;
      border-radius: 4px;
      font-style: italic;
      color: #3F3F46;
    }
    ${s} .folio-prose blockquote p:last-child { margin-bottom: 0; }
    ${s} .folio-prose div[data-type="callout"] {
      margin: 12px 0;
      padding: 11px 14px;
      border-radius: 7px;
      border: 1px solid #BFDBFE;
      background: #EFF6FF;
      color: #1E3A8A;
    }
    ${s} .folio-prose div[data-type="callout"][data-variant="tip"] {
      border-color: #A7F3D0; background: #ECFDF5; color: #065F46;
    }
    ${s} .folio-prose div[data-type="callout"][data-variant="warning"] {
      border-color: #FDE68A; background: #FFFBEB; color: #92400E;
    }
    ${s} .folio-prose div[data-type="callout"][data-variant="danger"] {
      border-color: #FECDD3; background: #FFF1F2; color: #9F1239;
    }
    ${s} .folio-prose div[data-type="callout"][data-variant="note"] {
      border-color: #E2E8F0; background: #F8FAFC; color: #334155;
    }
    ${s} .folio-prose pre {
      margin: 12px 0;
      padding: 12px 14px;
      border-radius: 7px;
      background: #161B26;
      color: #E2E8F0;
      font-family: "JetBrains Mono", Consolas, monospace;
      font-size: 12px;
      line-height: 1.5;
      white-space: pre-wrap;
    }
    ${s} .folio-prose code {
      font-family: "JetBrains Mono", Consolas, monospace;
      font-size: 0.88em;
      background: #F1F5F9;
      padding: 1px 4px;
      border-radius: 3px;
    }
    ${s} .folio-prose pre code { background: transparent; padding: 0; }
    ${s} .folio-prose ul, ${s} .folio-prose ol {
      margin: 0 0 11px 0;
      padding-left: 22px;
    }
    ${s} .folio-prose ul[data-type="taskList"] {
      list-style: none;
      padding-left: 4px;
    }
    ${s} .folio-prose ul[data-type="taskList"] li {
      display: flex;
      align-items: flex-start;
      margin-bottom: 5px;
    }
    ${s} .folio-prose ul[data-type="taskList"] li p { margin: 0; text-indent: 0; }
    ${s} .folio-prose hr {
      border: 0;
      border-top: 1px solid #CBD5E1;
      margin: 14px 0;
      clear: both;
    }
    ${s} .folio-prose a { color: ${accentHex}; text-decoration: underline; }
    ${s} .folio-prose mark { background: #FEF08A; padding: 0 2px; border-radius: 2px; }
    ${s} .folio-prose table {
      width: 100%;
      border-collapse: collapse;
      margin: 12px 0;
      font-size: 13px;
      clear: both;
      table-layout: fixed;
    }
    ${s} .folio-prose table th, ${s} .folio-prose table td {
      border: 1px solid #D4D4D8;
      padding: 6px 9px;
      text-align: left;
      vertical-align: top;
    }
    ${s} .folio-prose table th {
      background: #F4F6F9;
      font-weight: 600;
      color: #111827;
    }
    ${s} .folio-prose table p { margin: 0; text-indent: 0; }
    ${s} .folio-prose table[data-zebra="true"] tbody tr:nth-child(even) td {
      background: #F8FAFC;
    }
    ${s} .folio-prose table[data-borders="horizontal"] th,
    ${s} .folio-prose table[data-borders="horizontal"] td {
      border-left: none;
      border-right: none;
      border-top: none;
      border-bottom: 1px solid #D4D4D8;
    }
    ${s} .folio-prose table[data-borders="horizontal"] th {
      border-bottom: 1.5px solid #94A3B8;
    }
    ${s} .folio-prose table[data-borders="none"] th,
    ${s} .folio-prose table[data-borders="none"] td {
      border: none;
      background: transparent;
    }
    ${s} .folio-prose div[data-type="columns"] {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 18px;
      margin: 12px 0;
      clear: both;
    }
    ${s} .folio-prose div[data-type="columns"][data-layout="2-sidebar"] {
      grid-template-columns: minmax(0, 35%) minmax(0, 65%);
    }
    ${s} .folio-prose div[data-type="columns"][data-layout="3-equal"] {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
    ${s} .folio-prose div[data-type="column"] { min-width: 0; }
    ${s} .folio-prose div[data-type="column"] p { text-indent: 0; }
    ${s} .folio-prose div[data-type="page-break"],
    ${s} .folio-prose div[data-type="section-break"] { display: none; }
  `;
}

function resolvePdfFontFromComputed(
  computedFamily: string,
  hasDevanagari: boolean,
  defaultFont: PdfBuiltInFont
): PdfBuiltInFont {
  if (hasDevanagari) return 'NotoDevanagari';
  const ff = computedFamily.toLowerCase();
  if (ff.includes('mono') || ff.includes('courier') || ff.includes('consolas') || ff.includes('jetbrains')) {
    return 'courier';
  }
  if (ff.includes('times') || ff.includes('georgia') || ff.includes('garamond') || ff.includes('serif') || ff.includes('playfair')) {
    if (!ff.includes('sans-serif') || ff.indexOf('serif') < ff.indexOf('sans-serif')) {
      return 'times';
    }
  }
  if (ff.includes('jakarta') || ff.includes('inter') || ff.includes('arial') || ff.includes('helvetica') || ff.includes('sans')) {
    return 'helvetica';
  }
  return defaultFont;
}

function resolvePdfFontStyle(
  fontWeight: string,
  fontStyle: string,
  fontFamily: PdfBuiltInFont
): PdfFontStyle {
  const numWeight = parseInt(fontWeight, 10);
  const isBold = fontWeight === 'bold' || fontWeight === 'bolder' || (Number.isFinite(numWeight) && numWeight >= 600);
  const isItalic = fontStyle === 'italic' || fontStyle === 'oblique';
  if (fontFamily === 'NotoDevanagari') {
    return isBold ? 'bold' : 'normal';
  }
  if (isBold && isItalic) return 'bolditalic';
  if (isBold) return 'bold';
  if (isItalic) return 'italic';
  return 'normal';
}

function resolveBlockAlign(cs: CSSStyleDeclaration): PdfTextAlign {
  const raw = (cs.textAlign || '').toLowerCase();
  if (raw === 'center' || raw === '-webkit-center') return 'center';
  if (raw === 'right' || raw === 'end') return 'right';
  if (raw === 'justify') return 'justify';
  return 'left';
}

function findEnclosingBlockContainer(el: HTMLElement, sheetEl: HTMLElement): HTMLElement {
  const blockTags = new Set([
    'p',
    'h1',
    'h2',
    'h3',
    'h4',
    'li',
    'td',
    'th',
    'blockquote',
    'pre',
    'figcaption',
  ]);
  let cur: HTMLElement | null = el;
  while (cur && cur !== sheetEl) {
    const tag = cur.tagName.toLowerCase();
    if (
      blockTags.has(tag) ||
      cur.hasAttribute('data-toc-row') ||
      cur.getAttribute('data-type') === 'dot-leader' ||
      cur.getAttribute('data-type') === 'callout' ||
      cur.getAttribute('data-type') === 'math-block' ||
      cur.parentElement?.classList.contains('running-header') ||
      cur.parentElement?.classList.contains('running-footer') ||
      cur.parentElement?.getAttribute('data-type') === 'signature-block'
    ) {
      return cur;
    }
    const disp = window.getComputedStyle(cur).display;
    if (disp === 'block' || disp === 'flex' || disp === 'grid' || disp === 'table-cell' || disp === 'list-item') {
      return cur;
    }
    cur = cur.parentElement;
  }
  return sheetEl;
}

async function waitForSheetImages(sheetEl: HTMLElement): Promise<void> {
  const imgs = Array.from(sheetEl.querySelectorAll('img'));
  await Promise.all(
    imgs.map(
      (img) =>
        new Promise<void>((resolve) => {
          if (img.complete && img.naturalWidth > 0) {
            resolve();
            return;
          }
          const timer = window.setTimeout(resolve, 1800);
          const done = () => {
            window.clearTimeout(timer);
            resolve();
          };
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
        })
    )
  );
}

/**
 * Mounts one paginated sheet offscreen, measures its exact browser CSS layout,
 * and paints every layer onto the active jsPDF page at exact mm coordinates.
 */
async function renderSheetDomOntoPdfPage(params: {
  pdf: jsPDF;
  doc: StudioDocument;
  sheetMeta?: PaginatedSheetMeta;
  isFirstBodyPage: boolean;
  isCoverPage: boolean;
  physicalPageIndex: number;
  headingPageLabels: string[];
  headingPageMap: number[];
  hasCover: boolean;
  defaultFont: PdfBuiltInFont;
  hasDevanagariFont: boolean;
  preparedWmImg: { dataUrl: string; width: number; height: number } | null;
}): Promise<void> {
  const {
    pdf,
    doc,
    sheetMeta,
    isFirstBodyPage,
    isCoverPage,
    physicalPageIndex,
    headingPageLabels,
    headingPageMap,
    hasCover,
    defaultFont,
    hasDevanagariFont,
    preparedWmImg,
  } = params;

  const effSettings = sheetMeta?.effectiveSettings ?? resolveSectionPageSettings(doc.settings, 0);
  const dims = getPaperDimensionsMm(effSettings.paperSize, effSettings.orientation);
  const margins = resolveMarginsMm(effSettings);
  const accentHex = resolveAccentHex(effSettings);
  const watermarkText = resolveWatermarkText(doc.settings);
  const watermarkImg = resolveWatermarkImage(doc.settings);

  const displayPage = sheetMeta?.displayPageNum ?? 1;
  const displayTotal = sheetMeta?.displayTotalPages ?? 1;
  const ctxVars = buildDocVariableContext(doc, displayPage, displayTotal);

  const w = Math.round(dims.width * PX_PER_MM);
  const h = Math.round(dims.height * PX_PER_MM);
  const padL = Math.round(margins.left * PX_PER_MM);
  const padR = Math.round(margins.right * PX_PER_MM);
  const padT = Math.round(margins.top * PX_PER_MM);
  const padB = Math.round(margins.bottom * PX_PER_MM);

  const scopeId = `folio-pdf-stage-${physicalPageIndex}-${Date.now()}`;
  const host = document.createElement('div');
  host.id = scopeId;
  host.style.position = 'fixed';
  host.style.left = '-24000px';
  host.style.top = '0';
  host.style.width = `${w}px`;
  host.style.height = `${h}px`;
  host.style.pointerEvents = 'none';
  host.style.zIndex = '-1';

  const styleEl = document.createElement('style');
  styleEl.textContent = buildPdfSheetCss({
    scopeId,
    w,
    h,
    padT,
    padR,
    padB,
    padL,
    accentHex,
    settings: effSettings,
  });
  host.appendChild(styleEl);

  const sheetEl = document.createElement('div');
  sheetEl.className = 'sheet';

  // Watermark DOM layer (so we can measure its exact centered rect directly!)
  const hideWm = Boolean(doc.settings.watermark?.hideOnFirstPage && physicalPageIndex === 0);
  if (!hideWm && (watermarkImg || watermarkText)) {
    const wmDiv = document.createElement('div');
    wmDiv.className = 'wm-layer';
    if (watermarkImg && watermarkImg.dataUrl.startsWith('data:image/')) {
      const wmImgEl = document.createElement('img');
      wmImgEl.src = watermarkImg.dataUrl;
      wmImgEl.alt = '';
      wmImgEl.style.maxWidth = `${watermarkImg.scalePct}%`;
      wmImgEl.style.maxHeight = `${watermarkImg.scalePct}%`;
      wmImgEl.style.objectFit = 'contain';
      wmDiv.appendChild(wmImgEl);
    }
    sheetEl.appendChild(wmDiv);
  }

  const resolvedTitle = resolveSmartVariables(doc.title || '', ctxVars);
  const resolvedSubtitle = resolveSmartVariables(doc.subtitle || '', ctxVars);
  const fonts = buildFontStacks(effSettings.fontTheme);

  const inner = document.createElement('div');
  inner.className = 'sheet-inner';

  if (isCoverPage) {
    const cp = doc.settings.coverPage;
    const isEditorial = cp.layout === 'editorial';
    const isSplit = cp.layout === 'split';
    const eyebrow = resolveSmartVariables(cp.eyebrow || '', ctxVars);
    const author = resolveSmartVariables(cp.author || '', ctxVars);
    const dateStr = resolveSmartVariables(cp.date || '{{today}}', ctxVars);

    const coverWrap = document.createElement('div');
    coverWrap.setAttribute(
      'style',
      'display:flex;flex-direction:column;justify-content:space-between;height:100%;'
    );

    const hero = document.createElement('div');
    if (isSplit) {
      hero.setAttribute(
        'style',
        `margin-top:24px;background:${accentHex};color:#FFFFFF;border-radius:10px;padding:42px 36px;`
      );
    } else if (isEditorial) {
      hero.setAttribute('style', 'margin-top:28%;text-align:center;');
    } else {
      hero.setAttribute('style', 'margin-top:22%;');
    }

    hero.innerHTML = `${
      eyebrow
        ? `<div style="font-size:12px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:${
            isSplit ? '#F1F5F9' : accentHex
          };margin-bottom:14px;">${escapeHtml(eyebrow)}</div>`
        : ''
    }${
      !isSplit
        ? `<div data-accent-bar="true" style="width:52px;height:4px;background:${accentHex};margin:${
            isEditorial ? '0 auto 20px auto' : '0 0 20px 0'
          };"></div>`
        : ''
    }${
      resolvedTitle.trim()
        ? `<h1 style="margin:0 0 12px 0;font-family:${fonts.heading};font-size:38px;line-height:1.15;font-weight:700;color:${
            isSplit ? '#FFFFFF' : '#111827'
          };">${escapeHtml(resolvedTitle.trim())}</h1>`
        : ''
    }${
      resolvedSubtitle.trim()
        ? `<p style="margin:0;font-size:16px;line-height:1.5;color:${
            isSplit ? '#E2E8F0' : '#475569'
          };">${escapeHtml(resolvedSubtitle.trim())}</p>`
        : ''
    }`;

    const footerMeta = document.createElement('div');
    footerMeta.setAttribute(
      'style',
      'border-top:1px solid #E2E8F0;padding-top:14px;display:flex;justify-content:space-between;font-size:12px;color:#64748B;'
    );
    footerMeta.innerHTML = `<span>${escapeHtml(author)}</span><span style="text-align:right;">${escapeHtml(
      dateStr
    )}</span>`;

    coverWrap.appendChild(hero);
    coverWrap.appendChild(footerMeta);
    inner.appendChild(coverWrap);
    sheetEl.appendChild(inner);
  } else {
    // Running Header & Footer (section-aware, respects Different First Page)
    const showRunning = !(sheetMeta?.hideHeaderFooter ?? false);
    if (showRunning) {
      const hLeft = resolveSmartVariables(effSettings.header.left.trim(), ctxVars);
      const hCenter = resolveSmartVariables(effSettings.header.center.trim(), ctxVars);
      const hRight = resolveSmartVariables(effSettings.header.right.trim(), ctxVars);
      if (hLeft || hCenter || hRight) {
        const hdr = document.createElement('div');
        hdr.className = 'running-header';
        hdr.innerHTML = `<span style="text-align:left;">${escapeHtml(
          hLeft
        )}</span><span style="text-align:center;">${escapeHtml(
          hCenter
        )}</span><span style="text-align:right;">${escapeHtml(hRight)}</span>`;
        sheetEl.appendChild(hdr);
      }

      const fZones = composeRunningFooterZones(effSettings, displayPage, displayTotal, ctxVars);
      if (fZones.left || fZones.center || fZones.right) {
        const ftr = document.createElement('div');
        ftr.className = 'running-footer';
        ftr.innerHTML = `<span style="text-align:left;">${escapeHtml(
          fZones.left
        )}</span><span style="text-align:center;">${escapeHtml(
          fZones.center
        )}</span><span style="text-align:right;">${escapeHtml(fZones.right)}</span>`;
        sheetEl.appendChild(ftr);
      }
    }

    // Optional Title Banner ONLY when title or subtitle is non-empty
    const hideBanner = Boolean(
      doc.settings.coverPage?.enabled && doc.settings.coverPage.hideTitleBannerWithCover !== false
    );
    if (isFirstBodyPage && !hideBanner && (resolvedTitle.trim() || resolvedSubtitle.trim())) {
      const banner = document.createElement('div');
      banner.className = 'title-banner';
      banner.innerHTML = `${
        resolvedTitle.trim() ? `<h1>${escapeHtml(resolvedTitle.trim())}</h1>` : ''
      }${resolvedSubtitle.trim() ? `<p>${escapeHtml(resolvedSubtitle.trim())}</p>` : ''}`;
      inner.appendChild(banner);
    }

    const prose = document.createElement('div');
    prose.className = 'folio-prose';
    prose.innerHTML = hydrateSheetHtmlForPdf({
      rawSegmentHtml: sheetMeta?.html ?? '<p></p>',
      doc,
      ctxVars,
      headingPageLabels,
      headingPageMap,
      hasCover,
      accentHex,
    });
    inner.appendChild(prose);
    sheetEl.appendChild(inner);
  }

  host.appendChild(sheetEl);
  document.body.appendChild(host);

  try {
    await waitForSheetImages(sheetEl);
    if (document.fonts && document.fonts.ready) {
      await Promise.race([document.fonts.ready, new Promise((r) => window.setTimeout(r, 400))]);
    }

    const sheetRect = sheetEl.getBoundingClientRect();
    const toMmX = (px: number) => (px - sheetRect.left) / PX_PER_MM;
    const toMmY = (px: number) => (px - sheetRect.top) / PX_PER_MM;
    const toMm = (px: number) => px / PX_PER_MM;

    // ── LAYER 0: WATERMARK (drawn FIRST, behind every element) ──
    if (!hideWm) {
      if (watermarkImg && preparedWmImg) {
        const wmImgEl = sheetEl.querySelector('.wm-layer img') as HTMLImageElement | null;
        if (wmImgEl) {
          const r = wmImgEl.getBoundingClientRect();
          if (r.width > 2 && r.height > 2) {
            try {
              pdf.addImage(
                preparedWmImg.dataUrl,
                'PNG',
                toMmX(r.left),
                toMmY(r.top),
                toMm(r.width),
                toMm(r.height),
                undefined,
                'FAST'
              );
            } catch {
              // ignore invalid watermark image
            }
          }
        }
      } else if (watermarkText) {
        const wmRgba = parseCssRgba(doc.settings.watermark?.color || '#64748B') ?? [100, 116, 139, 1];
        const op = Math.max(0.05, Math.min(0.45, doc.settings.watermark?.opacity ?? 0.12));
        const blended = blendRgbaOverWhite([wmRgba[0], wmRgba[1], wmRgba[2], op]);
        pdf.setTextColor(blended[0], blended[1], blended[2]);
        pdf.setFont(defaultFont, 'bold');
        const upper = watermarkText.toUpperCase();
        pdf.setFontSize(upper.length > 16 ? 38 : 48);
        pdf.text(upper, dims.width / 2, dims.height / 2, {
          align: 'center',
          angle: 35,
        });
      }
    }

    // ── LAYER 1: BACKGROUNDS, BORDERS, HAIRLINES, DOTTED LEADERS & CHECKBOXES ──
    const allElements = Array.from(sheetEl.querySelectorAll<HTMLElement>('*'));
    for (const el of allElements) {
      if (el.closest('.wm-layer') || el.closest('svg') || el.tagName.toLowerCase() === 'style') {
        continue;
      }
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0.2 && rect.height <= 0.2) continue;
      if (rect.top >= sheetRect.bottom - 0.5 || rect.bottom <= sheetRect.top + 0.5) continue;

      const cs = window.getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) <= 0.01) {
        continue;
      }

      const xMm = toMmX(rect.left);
      const yMm = toMmY(rect.top);
      const wMm = toMm(rect.width);
      const hMm = toMm(rect.height);

      // 1a. Dotted leaders (TOC & Dot-Leader rows)
      if (el.hasAttribute('data-dotted-leader')) {
        const lineY = toMmY(rect.bottom) - 0.35;
        const startX = xMm + 0.4;
        const endX = xMm + wMm - 0.4;
        if (endX > startX + 1.5) {
          const borderColor = parseCssRgba(cs.borderBottomColor) ?? [148, 163, 184, 1];
          const rgb = blendRgbaOverWhite(borderColor);
          pdf.setFillColor(rgb[0], rgb[1], rgb[2]);
          const step = 1.65;
          for (let dx = startX; dx <= endX; dx += step) {
            pdf.circle(dx, lineY, 0.22, 'F');
          }
        }
        continue;
      }

      // 1b. Task list vector checkboxes
      if (el.hasAttribute('data-task-checkbox')) {
        const checked = el.getAttribute('data-checked') === 'true';
        const bgRgba = parseCssRgba(cs.backgroundColor);
        const borderRgba = parseCssRgba(cs.borderTopColor) ?? [148, 163, 184, 1];
        if (bgRgba) {
          const fillRgb = blendRgbaOverWhite(bgRgba);
          pdf.setFillColor(fillRgb[0], fillRgb[1], fillRgb[2]);
          pdf.roundedRect(xMm, yMm, wMm, hMm, 0.7, 0.7, 'F');
        }
        const strokeRgb = blendRgbaOverWhite(borderRgba);
        pdf.setDrawColor(strokeRgb[0], strokeRgb[1], strokeRgb[2]);
        pdf.setLineWidth(0.35);
        pdf.roundedRect(xMm, yMm, wMm, hMm, 0.7, 0.7, 'S');
        if (checked) {
          pdf.setDrawColor(255, 255, 255);
          pdf.setLineWidth(0.45);
          pdf.line(xMm + wMm * 0.22, yMm + hMm * 0.52, xMm + wMm * 0.43, yMm + hMm * 0.74);
          pdf.line(xMm + wMm * 0.43, yMm + hMm * 0.74, xMm + wMm * 0.78, yMm + hMm * 0.28);
        }
        continue;
      }

      // 1c. Background fill (skip pure white backgrounds on non-card containers so watermark stays visible!)
      const bgRgba = parseCssRgba(cs.backgroundColor);
      if (bgRgba) {
        const fillRgb = blendRgbaOverWhite(bgRgba);
        const isPureWhite = fillRgb[0] >= 253 && fillRgb[1] >= 253 && fillRgb[2] >= 253;
        if (!isPureWhite) {
          const radiusPx = parseFloat(cs.borderTopLeftRadius) || 0;
          const rMm = Math.min(toMm(radiusPx), wMm / 2, hMm / 2);
          pdf.setFillColor(fillRgb[0], fillRgb[1], fillRgb[2]);
          if (rMm > 0.2) {
            pdf.roundedRect(xMm, yMm, wMm, hMm, rMm, rMm, 'F');
          } else {
            pdf.rect(xMm, yMm, wMm, hMm, 'F');
          }
        }
      }

      // 1d. Borders (table cells, HR, blockquotes, callouts, signature cards, title-banner, footer rule)
      const bt = parseFloat(cs.borderTopWidth) || 0;
      const br = parseFloat(cs.borderRightWidth) || 0;
      const bb = parseFloat(cs.borderBottomWidth) || 0;
      const bl = parseFloat(cs.borderLeftWidth) || 0;

      if (bt > 0.1 || br > 0.1 || bb > 0.1 || bl > 0.1) {
        const sameAllFour =
          bt > 0.1 &&
          Math.abs(bt - br) < 0.2 &&
          Math.abs(bt - bb) < 0.2 &&
          Math.abs(bt - bl) < 0.2 &&
          cs.borderTopStyle === 'solid' &&
          cs.borderTopColor === cs.borderRightColor &&
          cs.borderTopColor === cs.borderBottomColor &&
          cs.borderTopColor === cs.borderLeftColor;

        if (sameAllFour) {
          const borderRgba = parseCssRgba(cs.borderTopColor);
          if (borderRgba) {
            const rgb = blendRgbaOverWhite(borderRgba);
            const radiusPx = parseFloat(cs.borderTopLeftRadius) || 0;
            const rMm = Math.min(toMm(radiusPx), wMm / 2, hMm / 2);
            pdf.setDrawColor(rgb[0], rgb[1], rgb[2]);
            pdf.setLineWidth(Math.max(0.2, toMm(bt)));
            if (rMm > 0.2) {
              pdf.roundedRect(xMm, yMm, wMm, hMm, rMm, rMm, 'S');
            } else {
              pdf.rect(xMm, yMm, wMm, hMm, 'S');
            }
          }
        } else {
          const drawEdge = (
            widthPx: number,
            style: string,
            colorStr: string,
            x1: number,
            y1: number,
            x2: number,
            y2: number
          ) => {
            if (widthPx <= 0.1 || style === 'none' || style === 'hidden') return;
            const rgba = parseCssRgba(colorStr);
            if (!rgba) return;
            const rgb = blendRgbaOverWhite(rgba);
            pdf.setDrawColor(rgb[0], rgb[1], rgb[2]);
            pdf.setLineWidth(Math.max(0.2, toMm(widthPx)));
            pdf.line(x1, y1, x2, y2);
          };

          drawEdge(bt, cs.borderTopStyle, cs.borderTopColor, xMm, yMm, xMm + wMm, yMm);
          drawEdge(bb, cs.borderBottomStyle, cs.borderBottomColor, xMm, yMm + hMm, xMm + wMm, yMm + hMm);
          drawEdge(bl, cs.borderLeftStyle, cs.borderLeftColor, xMm, yMm, xMm, yMm + hMm);
          drawEdge(br, cs.borderRightStyle, cs.borderRightColor, xMm + wMm, yMm, xMm + wMm, yMm + hMm);
        }
      }
    }

    // ── LAYER 2: RASTER IMAGES & SVG CHARTS/DIAGRAMS (including inside Tables & Columns!) ──
    const contentImgs = Array.from(sheetEl.querySelectorAll<HTMLImageElement>('img')).filter(
      (img) => !img.closest('.wm-layer')
    );
    for (const imgEl of contentImgs) {
      const r = imgEl.getBoundingClientRect();
      if (r.width <= 1 || r.height <= 1) continue;
      if (r.top >= sheetRect.bottom - 0.5 || r.bottom <= sheetRect.top + 0.5) continue;
      const normalized = await normalizeRasterImageForPdf(imgEl);
      if (!normalized) continue;
      try {
        pdf.addImage(
          normalized.dataUrl,
          normalized.format,
          toMmX(r.left),
          toMmY(r.top),
          toMm(r.width),
          toMm(r.height),
          undefined,
          'FAST'
        );
      } catch {
        // skip corrupted image
      }
    }

    const svgEls = Array.from(sheetEl.querySelectorAll<SVGSVGElement>('svg')).filter(
      (svg) => !svg.closest('.wm-layer')
    );
    for (const svgEl of svgEls) {
      const r = svgEl.getBoundingClientRect();
      if (r.width <= 4 || r.height <= 4) continue;
      if (r.top >= sheetRect.bottom - 0.5 || r.bottom <= sheetRect.top + 0.5) continue;
      const pngDataUrl = await svgElementToPngDataUrl(svgEl, r.width, r.height);
      if (!pngDataUrl) continue;
      try {
        pdf.addImage(
          pngDataUrl,
          'PNG',
          toMmX(r.left),
          toMmY(r.top),
          toMm(r.width),
          toMm(r.height),
          undefined,
          'FAST'
        );
      } catch {
        // skip failed SVG raster
      }
    }

    // ── LAYER 3: LIST MARKERS (bullets & ordered list numbers) ──
    const listItems = Array.from(
      sheetEl.querySelectorAll<HTMLLIElement>('ul:not([data-type="taskList"]) > li, ol > li')
    );
    for (const li of listItems) {
      const r = li.getBoundingClientRect();
      if (r.height <= 1 || r.top >= sheetRect.bottom - 0.5) continue;
      const parentList = li.parentElement;
      if (!parentList) continue;
      const cs = window.getComputedStyle(li);
      const fontSizePx = parseFloat(cs.fontSize) || 14.5;
      const fontSizePt = fontSizePx * 0.75;
      const colorRgba = parseCssRgba(cs.color) ?? [51, 65, 85, 1];
      const rgb = blendRgbaOverWhite(colorRgba);

      // Find first text baseline inside this li for exact vertical alignment
      const firstP = li.querySelector('p') || li;
      const fpRect = firstP.getBoundingClientRect();
      const markerBaselineMm = toMmY(fpRect.top + fontSizePx * 0.88);
      const markerXMm = toMmX(r.left) - 1.6;

      pdf.setFont(defaultFont, 'normal');
      pdf.setFontSize(fontSizePt);
      pdf.setTextColor(rgb[0], rgb[1], rgb[2]);

      if (parentList.tagName.toLowerCase() === 'ol') {
        const siblings = Array.from(parentList.children).filter(
          (c) => c.tagName.toLowerCase() === 'li'
        );
        const startAttr = parseInt(parentList.getAttribute('start') || '1', 10) || 1;
        const num = startAttr + siblings.indexOf(li);
        pdf.text(`${num}.`, markerXMm, markerBaselineMm, { align: 'right' });
      } else {
        // Crisp vector bullet dot
        pdf.setFillColor(rgb[0], rgb[1], rgb[2]);
        pdf.circle(markerXMm - 1.4, markerBaselineMm - fontSizePt * 0.11, 0.52, 'F');
      }
    }

    // ── LAYER 4: CRISP SELECTABLE VECTOR TEXT MEASURED FROM LIVE DOM RANGES ──
    const blockIdMap = new WeakMap<HTMLElement, number>();
    let nextBlockId = 1;
    const getBlockId = (blockEl: HTMLElement): number => {
      const existing = blockIdMap.get(blockEl);
      if (existing) return existing;
      const id = nextBlockId++;
      blockIdMap.set(blockEl, id);
      return id;
    };

    const words: DomWordBox[] = [];
    const range = document.createRange();
    const walker = document.createTreeWalker(sheetEl, NodeFilter.SHOW_TEXT);

    let node: Node | null = walker.nextNode();
    while (node) {
      const textNode = node as Text;
      const parentEl = textNode.parentElement;
      if (
        parentEl &&
        !parentEl.closest('.wm-layer') &&
        !parentEl.closest('svg') &&
        parentEl.tagName.toLowerCase() !== 'style' &&
        parentEl.tagName.toLowerCase() !== 'script'
      ) {
        const rawData = textNode.data;
        if (rawData && rawData.trim().length > 0) {
          const cs = window.getComputedStyle(parentEl);
          if (
            cs.display !== 'none' &&
            cs.visibility !== 'hidden' &&
            parseFloat(cs.opacity) > 0.01
          ) {
            const blockEl = findEnclosingBlockContainer(parentEl, sheetEl);
            const blockCs = window.getComputedStyle(blockEl);
            const blockRect = blockEl.getBoundingClientRect();
            const blockPadL = parseFloat(blockCs.paddingLeft) || 0;
            const blockPadR = parseFloat(blockCs.paddingRight) || 0;
            const blockLeftPx = blockRect.left - sheetRect.left + blockPadL;
            const blockRightPx = blockRect.right - sheetRect.left - blockPadR;
            const blockId = getBlockId(blockEl);
            const blockAlign = resolveBlockAlign(blockCs);

            const fontSizePx = parseFloat(cs.fontSize) || 14.5;
            const fontSizePt = Math.max(6, Math.min(72, fontSizePx * 0.75));
            const colorRgba = parseCssRgba(cs.color) ?? [24, 24, 27, 1];
            const colorRgb = blendRgbaOverWhite(colorRgba);
            const deco = (cs.textDecorationLine || cs.textDecoration || '').toLowerCase();
            const underline = deco.includes('underline');
            const strike = deco.includes('line-through');

            const linkEl = parentEl.closest('a[href]') as HTMLAnchorElement | null;
            const href = linkEl?.getAttribute('href') || undefined;
            const tocRowEl = parentEl.closest('[data-toc-target-pdf-page]') as HTMLElement | null;
            const tocTargetPdfPage = tocRowEl
              ? Number(tocRowEl.getAttribute('data-toc-target-pdf-page')) || undefined
              : undefined;

            const isPreformatted =
              cs.whiteSpace === 'pre' || cs.whiteSpace === 'pre-wrap' || Boolean(parentEl.closest('pre'));
            const transformed = applyCssTextTransform(rawData, cs.textTransform);
            const pattern = isPreformatted ? /[^\n]+/g : /\S+/g;

            for (const match of transformed.matchAll(pattern)) {
              const wordText = match[0];
              const startIdx = match.index ?? 0;
              const endIdx = startIdx + wordText.length;
              if (!wordText.trim()) continue;

              const useDev = hasDevanagariFont && hasDevanagariScript(wordText);
              const pdfFont = resolvePdfFontFromComputed(cs.fontFamily, useDev, defaultFont);
              const pdfStyle = resolvePdfFontStyle(cs.fontWeight, cs.fontStyle, pdfFont);

              range.setStart(textNode, startIdx);
              range.setEnd(textNode, endIdx);
              const rects = Array.from(range.getClientRects());
              if (rects.length === 0) continue;

              const r = rects[0];
              if (r.width <= 0.1 || r.height <= 0.1) continue;
              const topPx = r.top - sheetRect.top;
              const bottomPx = r.bottom - sheetRect.top;
              if (topPx >= h - 1 || bottomPx <= 0.5) continue;

              const baselinePx = topPx + (r.height - fontSizePx) / 2 + fontSizePx * 0.805;

              words.push({
                text: wordText,
                leftPx: r.left - sheetRect.left,
                topPx,
                rightPx: r.right - sheetRect.left,
                bottomPx,
                baselinePx,
                blockId,
                blockLeftPx,
                blockRightPx,
                blockAlign,
                fontFamily: pdfFont,
                fontStyle: pdfStyle,
                fontSizePt,
                colorRgb,
                underline,
                strike,
                href,
                tocTargetPdfPage,
                isPreformatted,
              });
            }
          }
        }
      }
      node = walker.nextNode();
    }

    const drawOps = groupDomWordsIntoPdfRuns(words, {
      pxPerMm: PX_PER_MM,
      measureTextMm: (text, fontFamily, fontStyle, fontSizePt) => {
        pdf.setFont(fontFamily, fontStyle);
        pdf.setFontSize(fontSizePt);
        return pdf.getTextWidth(text);
      },
    });

    for (const op of drawOps) {
      pdf.setFont(op.fontFamily, op.fontStyle);
      pdf.setFontSize(op.fontSizePt);
      pdf.setTextColor(op.colorRgb[0], op.colorRgb[1], op.colorRgb[2]);
      pdf.text(op.text, op.xMm, op.baselineYMm);

      if (op.underline) {
        pdf.setDrawColor(op.colorRgb[0], op.colorRgb[1], op.colorRgb[2]);
        pdf.setLineWidth(0.2);
        pdf.line(op.xMm, op.baselineYMm + 0.75, op.xMm + op.widthMm, op.baselineYMm + 0.75);
      }
      if (op.strike) {
        pdf.setDrawColor(op.colorRgb[0], op.colorRgb[1], op.colorRgb[2]);
        pdf.setLineWidth(0.2);
        const strikeY = op.baselineYMm - op.fontSizePt * 0.12;
        pdf.line(op.xMm, strikeY, op.xMm + op.widthMm, strikeY);
      }
      if (op.href) {
        try {
          pdf.link(op.xMm, op.topMm, op.widthMm, op.heightMm, { url: op.href });
        } catch {
          // ignore invalid URL
        }
      }
    }

    // ── LAYER 5: CLICKABLE FULL-ROW INTERNAL TOC LINKS ──
    const tocRows = Array.from(sheetEl.querySelectorAll<HTMLElement>('[data-toc-target-pdf-page]'));
    for (const rowEl of tocRows) {
      const targetPage = Number(rowEl.getAttribute('data-toc-target-pdf-page'));
      if (!targetPage || targetPage < 1) continue;
      const r = rowEl.getBoundingClientRect();
      if (r.width <= 2 || r.height <= 2) continue;
      try {
        pdf.link(toMmX(r.left), toMmY(r.top), toMm(r.width), toMm(r.height), {
          pageNumber: targetPage,
        });
      } catch {
        // ignore invalid link page
      }
    }
  } finally {
    host.remove();
  }
}

/**
 * 100% WYSIWYG Preview-Matched Vector PDF Exporter.
 *
 * Uses the exact same pagination engine (`paginateHtmlForPreview`) and rendered sheet layout
 * as Preview & High-DPI PNG export, then measures every computed bounding box, alignment,
 * table cell image, multi-column layout, dotted leader, watermark, and selectable text line
 * directly from the rendered sheet DOM onto each corresponding jsPDF page.
 */
export async function exportWysiwygPdfFromPreview(doc: StudioDocument): Promise<string> {
  const { jsPDF: JsPdfCtor } = await import('jspdf');
  const { settings } = doc;
  const dims = getPaperDimensionsMm(settings.paperSize, settings.orientation);

  const inlinedHtml = await inlineAllImagesForPdf(doc.contentHtml || '<p></p>');
  const docWithInlineMedia: StudioDocument = {
    ...doc,
    contentHtml: inlinedHtml,
  };

  const hasCover = Boolean(settings.coverPage?.enabled);
  const hideBanner = Boolean(hasCover && settings.coverPage.hideTitleBannerWithCover !== false);
  const hasBanner = !hideBanner && Boolean(doc.title.trim() || doc.subtitle.trim());
  const paginated = paginateHtmlForPreview(inlinedHtml, settings, hasBanner);

  const pageSpecs: Array<{
    isCover: boolean;
    isFirstBody: boolean;
    sheetMeta?: PaginatedSheetMeta;
  }> = [];

  if (hasCover) {
    pageSpecs.push({ isCover: true, isFirstBody: false });
  }
  paginated.sheets.forEach((sheetMeta, idx) => {
    pageSpecs.push({
      isCover: false,
      isFirstBody: idx === 0,
      sheetMeta,
    });
  });

  if (pageSpecs.length === 0) {
    pageSpecs.push({ isCover: false, isFirstBody: true });
  }

  const defaultFont: PdfBuiltInFont =
    settings.fontTheme === 'editorial' || settings.fontTheme === 'academic'
      ? 'times'
      : settings.fontTheme === 'technical'
      ? 'courier'
      : 'helvetica';

  const pdf = new JsPdfCtor({
    orientation: settings.orientation,
    unit: 'mm',
    format: [dims.width, dims.height],
  });

  // Load Devanagari TTF font when Devanagari characters are present
  const baseCtx = buildDocVariableContext(doc, 1, paginated.sheets.length);
  const resolvedTitle = resolveSmartVariables(doc.title || '', baseCtx);
  const fullText = `${resolvedTitle} ${doc.subtitle || ''} ${inlinedHtml}`;
  let hasDevanagariFont = false;
  if (hasDevanagariScript(fullText)) {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 2500);
    try {
      const resp = await fetch(
        'https://cdn.jsdelivr.net/gh/googlefonts/noto-fonts@main/hinted/ttf/NotoSansDevanagari/NotoSansDevanagari-Regular.ttf',
        { signal: controller.signal }
      );
      if (resp.ok) {
        const buffer = await resp.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        let binary = '';
        for (let i = 0; i < bytes.length; i += 1) {
          binary += String.fromCharCode(bytes[i]);
        }
        const b64 = btoa(binary);
        pdf.addFileToVFS('NotoSansDevanagari.ttf', b64);
        pdf.addFont('NotoSansDevanagari.ttf', 'NotoDevanagari', 'normal');
        pdf.addFont('NotoSansDevanagari.ttf', 'NotoDevanagari', 'bold');
        hasDevanagariFont = true;
      }
    } catch {
      // Offline fallback
    } finally {
      window.clearTimeout(timeoutId);
    }
  }

  // Pre-blend image watermark ONCE as lossless PNG (zero gray JPEG box!)
  const watermarkImage = resolveWatermarkImage(settings);
  const preparedWmImg = await prepareWatermarkImageForPdfLossless(watermarkImage);

  // Render every sheet 1:1 onto its corresponding PDF page
  for (let i = 0; i < pageSpecs.length; i += 1) {
    if (i > 0) {
      pdf.addPage([dims.width, dims.height], settings.orientation);
    }
    const spec = pageSpecs[i];
    await renderSheetDomOntoPdfPage({
      pdf,
      doc: docWithInlineMedia,
      sheetMeta: spec.sheetMeta,
      isFirstBodyPage: spec.isFirstBody,
      isCoverPage: spec.isCover,
      physicalPageIndex: i,
      headingPageLabels: paginated.headingPageLabels,
      headingPageMap: paginated.headingPageMap,
      hasCover,
      defaultFont,
      hasDevanagariFont,
      preparedWmImg,
    });
  }

  const baseFileName = resolvedTitle.trim() || doc.title.trim() || 'document';
  const filename = sanitizeFilename(baseFileName, 'pdf');
  pdf.save(filename);
  return filename;
}
