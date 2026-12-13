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
} from './documentEngine';
import { blobToDataUrl, inlineMediaUrlsInHtml } from './mediaStore';
import { buildDocVariableContext, resolveSmartVariables } from './smartVariables';

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Inlines every `data-media-id` and `blob:` image into base64 `data:image/...` URLs
 * so SVG <foreignObject> rasterization never hits external/blob URLs or canvas tainting.
 */
async function inlineAllImagesToDataUrls(html: string): Promise<string> {
  if (!html) return '<p></p>';
  const withMedia = await inlineMediaUrlsInHtml(html);
  const parser = new DOMParser();
  const parsed = parser.parseFromString(withMedia, 'text/html');
  const imgs = Array.from(parsed.querySelectorAll('img'));

  for (const img of imgs) {
    const src = (img.getAttribute('src') || '').trim();
    if (!src) continue;
    if (src.startsWith('data:image/')) continue;
    if (src.startsWith('blob:')) {
      try {
        const resp = await fetch(src);
        const blob = await resp.blob();
        const dataUrl = await blobToDataUrl(blob);
        if (dataUrl.startsWith('data:image/')) {
          img.setAttribute('src', dataUrl);
          continue;
        }
      } catch {
        // strip unresolvable blob src below
      }
    }
    // Never leave external http(s) or broken blob URLs inside SVG foreignObject (prevents canvas tainting)
    img.removeAttribute('src');
  }

  return parsed.body.innerHTML;
}

function escapeXmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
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
 * Hydrates dynamic blocks inside a sheet's HTML (Charts, Mermaid, Auto TOC, Dot-Leader rows,
 * Signature blocks, Smart Images, Math) so the exported PNG matches Preview 1:1.
 */
function hydrateSheetBodyHtml(
  rawSegmentHtml: string,
  doc: StudioDocument,
  ctxVars: ReturnType<typeof buildDocVariableContext>,
  headingPageLabels: string[],
  accentHex: string
): string {
  const resolved = resolveHtmlTableFormulas(resolveSmartVariables(rawSegmentHtml, ctxVars, true));
  const parser = new DOMParser();
  const parsed = parser.parseFromString(resolved || '<p></p>', 'text/html');

  // Strip any empty/unneeded edit handles or non-print UI chrome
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
      el.innerHTML = `<pre style="background:#161B26;color:#E2E8F0;padding:10px;border-radius:6px;font-size:11px;white-space:pre-wrap;">${escapeXmlText(
        code
      )}</pre>`;
    }
  });

  // Hydrate Auto TOC cleanly with dotted leaders and exact section page labels
  const outline = extractOutlineFromHtml(doc.contentHtml);
  parsed.body.querySelectorAll('div[data-type="toc-block"]').forEach((el) => {
    const rows = outline
      .map((h, idx) => {
        const indentPx = h.level === 1 ? 0 : h.level === 2 ? 14 : 28;
        const pageLabel = headingPageLabels[idx] ?? '1';
        const weight = h.level === 1 ? 700 : h.level === 2 ? 500 : 400;
        const color = h.level === 1 ? '#111827' : h.level === 2 ? '#334155' : '#64748B';
        return `<div style="display:flex;align-items:baseline;gap:8px;padding:3px 0 3px ${indentPx}px;font-size:13px;line-height:1.45;color:${color};font-weight:${weight};"><span>${escapeXmlText(
          resolveSmartVariables(h.text, ctxVars)
        )}</span><span style="flex:1;min-width:18px;border-bottom:1px dotted #94A3B8;position:relative;top:-3px;"></span><span style="font-family:monospace;font-size:12px;color:#475569;font-weight:600;">${escapeXmlText(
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
    el.innerHTML = `<span style="color:#18181B;white-space:nowrap;">${escapeXmlText(
      title
    )}</span><span style="flex:1;min-width:18px;border-bottom:1px dotted #94A3B8;position:relative;top:-3px;"></span><span style="font-variant-numeric:tabular-nums;color:#334155;font-weight:500;white-space:nowrap;">${escapeXmlText(
      page
    )}</span>`;
  });

  // Hydrate Smart Images (apply exact width, radius, shadow, alignment / float)
  parsed.body.querySelectorAll('figure[data-type="smart-image"]').forEach((el) => {
    const fig = el as HTMLElement;
    const widthPct = Math.max(8, Math.min(100, Number(fig.getAttribute('data-width')) || 75));
    const align = (fig.getAttribute('data-align') || 'center').trim();
    const rounded = fig.getAttribute('data-rounded') !== 'false';
    const shadow = fig.getAttribute('data-shadow') === 'true';
    const img = fig.querySelector('img');
    const cap = fig.querySelector('figcaption');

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
        `width:${widthPct}%;margin:10px auto 10px 0;display:block;box-sizing:border-box;`
      );
    } else if (align === 'right') {
      fig.setAttribute(
        'style',
        `width:${widthPct}%;margin:10px 0 10px auto;display:block;box-sizing:border-box;`
      );
    } else {
      fig.setAttribute(
        'style',
        `width:${widthPct}%;margin:10px auto;display:block;box-sizing:border-box;`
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

  // Hydrate Signature blocks
  parsed.body.querySelectorAll('div[data-type="signature-block"]').forEach((el) => {
    const sig = el.getAttribute('data-sig') || el.querySelector('img')?.getAttribute('src') || '';
    const signer = el.getAttribute('data-signer') || 'Authorized Signer';
    const role = el.getAttribute('data-role') || '';
    const date = el.getAttribute('data-date') || '';
    const meta = [role, date].filter(Boolean).join(' · ');
    el.setAttribute(
      'style',
      'margin:14px 0;max-width:300px;border:1px solid #CBD5E1;border-radius:8px;padding:12px 14px;background:#FFFFFF;'
    );
    el.innerHTML = `${
      sig.startsWith('data:image/')
        ? `<img src="${sig}" alt="Signature" style="max-height:56px;max-width:100%;display:block;margin-bottom:6px;" />`
        : '<div style="height:40px;"></div>'
    }<div style="border-top:1px solid #94A3B8;padding-top:6px;font-size:13px;font-weight:700;color:#111827;">${escapeXmlText(
      signer
    )}</div>${
      meta
        ? `<div style="font-size:11px;color:#64748B;margin-top:2px;">${escapeXmlText(meta)}</div>`
        : ''
    }`;
  });

  // Hydrate Math blocks cleanly
  parsed.body.querySelectorAll('[data-type="math-block"]').forEach((el) => {
    const latex = el.getAttribute('data-latex') || el.textContent || '';
    el.setAttribute(
      'style',
      'margin:12px 0;padding:10px 14px;background:#F8FAFC;border-radius:6px;text-align:center;font-family:"Cambria Math",Georgia,serif;font-style:italic;font-size:15px;color:#111827;'
    );
    el.textContent = latex;
  });

  // Hydrate Task List checkboxes visually so they look crisp in PNG
  parsed.body.querySelectorAll('ul[data-type="taskList"] > li').forEach((li) => {
    const checked = li.getAttribute('data-checked') === 'true';
    const checkbox = li.querySelector('input[type="checkbox"]');
    if (checkbox) {
      const box = parsed.createElement('span');
      box.setAttribute(
        'style',
        `display:inline-flex;align-items:center;justify-content:center;width:13px;height:13px;border-radius:3px;margin-right:8px;vertical-align:middle;font-size:10px;line-height:1;font-weight:700;border:1.5px solid ${
          checked ? accentHex : '#94A3B8'
        };background:${checked ? accentHex : '#FFFFFF'};color:#FFFFFF;`
      );
      box.textContent = checked ? '✓' : '';
      checkbox.replaceWith(box);
    }
  });

  // Hydrate inline cell background colors from data-bg
  parsed.body.querySelectorAll('th[data-bg], td[data-bg]').forEach((cell) => {
    const bg = cell.getAttribute('data-bg');
    if (bg) {
      const prevStyle = cell.getAttribute('style') || '';
      cell.setAttribute('style', `${prevStyle};background-color:${bg};`);
    }
  });

  return parsed.body.innerHTML;
}

function buildEmbeddedSheetCss(params: {
  w: number;
  h: number;
  padT: number;
  padR: number;
  padB: number;
  padL: number;
  accentHex: string;
  settings: PageSettings;
}): string {
  const { w, h, padT, padR, padB, padL, accentHex, settings } = params;
  const fonts = buildFontStacks(settings.fontTheme);
  const lh = settings.lineHeight || 1.65;
  const firstIndent = settings.firstLineIndentMm || 0;

  return `
    * { box-sizing: border-box; }
    .sheet {
      position: relative;
      width: ${w}px;
      height: ${h}px;
      background: #FFFFFF;
      color: #18181B;
      font-family: ${fonts.body};
      overflow: hidden;
    }
    .sheet-inner {
      position: relative;
      z-index: 2;
      width: 100%;
      height: 100%;
      padding: ${padT}px ${padR}px ${padB}px ${padL}px;
    }
    .wm-layer {
      position: absolute;
      inset: 0;
      z-index: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      pointer-events: none;
      overflow: hidden;
    }
    .running-header {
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
    .running-footer {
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
    .title-banner {
      margin-bottom: 18px;
      padding-bottom: 12px;
      border-bottom: 1px solid #E2E8F0;
    }
    .title-banner h1 {
      margin: 0 0 6px 0;
      font-family: ${fonts.heading};
      font-size: 27px;
      line-height: 1.2;
      font-weight: 700;
      color: ${accentHex};
      letter-spacing: -0.02em;
    }
    .title-banner p {
      margin: 0;
      font-size: 13.5px;
      line-height: 1.45;
      color: #64748B;
    }
    .folio-prose {
      font-family: ${fonts.body};
      font-size: 14.5px;
      line-height: ${lh};
      color: #18181B;
      word-wrap: break-word;
    }
    .folio-prose::after {
      content: "";
      display: block;
      clear: both;
    }
    .folio-prose h1 {
      font-family: ${fonts.heading};
      font-size: 24px;
      font-weight: 700;
      line-height: 1.25;
      color: #111827;
      margin: 18px 0 8px 0;
    }
    .folio-prose h2 {
      font-family: ${fonts.heading};
      font-size: 18.5px;
      font-weight: 700;
      line-height: 1.3;
      color: ${accentHex};
      margin: 16px 0 7px 0;
    }
    .folio-prose h3 {
      font-family: ${fonts.heading};
      font-size: 15.5px;
      font-weight: 600;
      line-height: 1.35;
      color: #1F2937;
      margin: 13px 0 5px 0;
    }
    .folio-prose p {
      margin: 0 0 11px 0;
      ${firstIndent > 0 ? `text-indent: ${firstIndent}mm;` : ''}
    }
    .folio-prose p[style*="text-align: center"],
    .folio-prose p[style*="text-align: right"],
    .folio-prose p[data-indent] {
      text-indent: 0;
    }
    .folio-prose p:empty::before {
      content: "\\00a0";
      display: inline-block;
    }
    .folio-prose blockquote {
      margin: 12px 0;
      padding: 10px 14px;
      border-left: 3px solid ${accentHex};
      background: #F4F6F9;
      border-radius: 4px;
      font-style: italic;
      color: #3F3F46;
    }
    .folio-prose div[data-type="callout"] {
      margin: 12px 0;
      padding: 11px 14px;
      border-radius: 7px;
      border: 1px solid #BFDBFE;
      background: #EFF6FF;
      color: #1E3A8A;
    }
    .folio-prose div[data-type="callout"][data-variant="tip"] {
      border-color: #A7F3D0; background: #ECFDF5; color: #065F46;
    }
    .folio-prose div[data-type="callout"][data-variant="warning"] {
      border-color: #FDE68A; background: #FFFBEB; color: #92400E;
    }
    .folio-prose div[data-type="callout"][data-variant="danger"] {
      border-color: #FECDD3; background: #FFF1F2; color: #9F1239;
    }
    .folio-prose div[data-type="callout"][data-variant="note"] {
      border-color: #E2E8F0; background: #F8FAFC; color: #334155;
    }
    .folio-prose pre {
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
    .folio-prose code {
      font-family: "JetBrains Mono", Consolas, monospace;
      font-size: 0.88em;
      background: #F1F5F9;
      padding: 1px 4px;
      border-radius: 3px;
    }
    .folio-prose pre code {
      background: transparent;
      padding: 0;
    }
    .folio-prose ul, .folio-prose ol {
      margin: 0 0 11px 0;
      padding-left: 22px;
    }
    .folio-prose ul[data-type="taskList"] {
      list-style: none;
      padding-left: 4px;
    }
    .folio-prose ul[data-type="taskList"] li {
      display: flex;
      align-items: flex-start;
      margin-bottom: 5px;
    }
    .folio-prose ul[data-type="taskList"] li p {
      margin: 0;
      text-indent: 0;
    }
    .folio-prose hr {
      border: 0;
      border-top: 1px solid #CBD5E1;
      margin: 14px 0;
      clear: both;
    }
    .folio-prose a {
      color: ${accentHex};
      text-decoration: underline;
    }
    .folio-prose mark {
      background: #FEF08A;
      padding: 0 2px;
      border-radius: 2px;
    }
    .folio-prose table {
      width: 100%;
      border-collapse: collapse;
      margin: 12px 0;
      font-size: 13px;
      clear: both;
    }
    .folio-prose table th, .folio-prose table td {
      border: 1px solid #D4D4D8;
      padding: 6px 9px;
      text-align: left;
      vertical-align: top;
    }
    .folio-prose table th {
      background: #F4F6F9;
      font-weight: 600;
      color: #111827;
    }
    .folio-prose table p {
      margin: 0;
      text-indent: 0;
    }
    .folio-prose table[data-zebra="true"] tbody tr:nth-child(even) td {
      background: #F8FAFC;
    }
    .folio-prose table[data-borders="horizontal"] th,
    .folio-prose table[data-borders="horizontal"] td {
      border-left: none;
      border-right: none;
      border-top: none;
      border-bottom: 1px solid #D4D4D8;
    }
    .folio-prose table[data-borders="horizontal"] th {
      border-bottom: 1.5px solid #94A3B8;
    }
    .folio-prose table[data-borders="none"] th,
    .folio-prose table[data-borders="none"] td {
      border: none;
      background: transparent;
    }
    .folio-prose div[data-type="columns"] {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 18px;
      margin: 12px 0;
      clear: both;
    }
    .folio-prose div[data-type="columns"][data-layout="2-sidebar"] {
      grid-template-columns: minmax(0, 35%) minmax(0, 65%);
    }
    .folio-prose div[data-type="columns"][data-layout="3-equal"] {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
    .folio-prose div[data-type="column"] {
      min-width: 0;
    }
    .folio-prose div[data-type="column"] p {
      text-indent: 0;
    }
    .folio-prose div[data-type="page-break"],
    .folio-prose div[data-type="section-break"] {
      display: none;
    }
  `;
}

/**
 * Renders one sheet with 100% WYSIWYG parity via XML-serialized XHTML inside SVG <foreignObject>
 * drawn onto a crisp 2× high-DPI Canvas.
 */
async function renderSheetViaForeignObject(params: {
  doc: StudioDocument;
  sheetMeta?: PaginatedSheetMeta;
  isFirstBodyPage: boolean;
  isCoverPage: boolean;
  physicalPageIndex: number; // 0-based across all output sheets
  headingPageLabels: string[];
}): Promise<HTMLCanvasElement> {
  const { doc, sheetMeta, isFirstBodyPage, isCoverPage, physicalPageIndex, headingPageLabels } = params;
  const effSettings = sheetMeta?.effectiveSettings ?? resolveSectionPageSettings(doc.settings, 0);
  const dims = getPaperDimensionsMm(effSettings.paperSize, effSettings.orientation);
  const margins = resolveMarginsMm(effSettings);
  const accentHex = resolveAccentHex(effSettings);
  const watermarkText = resolveWatermarkText(doc.settings);
  const watermarkImg = resolveWatermarkImage(doc.settings);

  const displayPage = sheetMeta?.displayPageNum ?? 1;
  const displayTotal = sheetMeta?.displayTotalPages ?? 1;
  const ctxVars = buildDocVariableContext(doc, displayPage, displayTotal);

  const scale = 2;
  const pxPerMm = 3.78;
  const w = Math.round(dims.width * pxPerMm);
  const h = Math.round(dims.height * pxPerMm);
  const padL = Math.round(margins.left * pxPerMm);
  const padR = Math.round(margins.right * pxPerMm);
  const padT = Math.round(margins.top * pxPerMm);
  const padB = Math.round(margins.bottom * pxPerMm);

  const xhtmlNS = 'http://www.w3.org/1999/xhtml';
  const root = document.createElementNS(xhtmlNS, 'div');
  root.setAttribute('xmlns', xhtmlNS);
  root.setAttribute('class', 'sheet');

  const styleEl = document.createElementNS(xhtmlNS, 'style');
  styleEl.textContent = buildEmbeddedSheetCss({
    w,
    h,
    padT,
    padR,
    padB,
    padL,
    accentHex,
    settings: effSettings,
  });
  root.appendChild(styleEl);

  // Watermark layer (behind content, respecting hideOnFirstPage)
  const hideWm = Boolean(doc.settings.watermark?.hideOnFirstPage && physicalPageIndex === 0);
  if (!hideWm && (watermarkImg || watermarkText)) {
    const wmDiv = document.createElementNS(xhtmlNS, 'div');
    wmDiv.setAttribute('class', 'wm-layer');
    if (watermarkImg && watermarkImg.dataUrl.startsWith('data:image/')) {
      const wmImgEl = document.createElementNS(xhtmlNS, 'img');
      wmImgEl.setAttribute('src', watermarkImg.dataUrl);
      wmImgEl.setAttribute('alt', '');
      wmImgEl.setAttribute(
        'style',
        `max-width:${watermarkImg.scalePct}%;max-height:${watermarkImg.scalePct}%;object-fit:contain;opacity:${
          watermarkImg.opacity
        };${watermarkImg.washout ? 'filter:brightness(1.22) contrast(0.75) saturate(0.35);' : ''}`
      );
      wmDiv.appendChild(wmImgEl);
    } else if (watermarkText) {
      const wmSpan = document.createElementNS(xhtmlNS, 'span');
      wmSpan.setAttribute(
        'style',
        `transform:rotate(-35deg);font-size:66px;font-weight:800;letter-spacing:0.18em;text-transform:uppercase;color:${
          doc.settings.watermark?.color || '#64748B'
        };opacity:${doc.settings.watermark?.opacity ?? 0.12};white-space:nowrap;`
      );
      wmSpan.textContent = watermarkText;
      wmDiv.appendChild(wmSpan);
    }
    root.appendChild(wmDiv);
  }

  // IMPORTANT: Never force 'Untitled Document' when doc.title is empty!
  const resolvedTitle = resolveSmartVariables(doc.title || '', ctxVars);
  const resolvedSubtitle = resolveSmartVariables(doc.subtitle || '', ctxVars);
  const fonts = buildFontStacks(effSettings.fontTheme);

  const inner = document.createElementNS(xhtmlNS, 'div');
  inner.setAttribute('class', 'sheet-inner');

  if (isCoverPage) {
    const cp = doc.settings.coverPage;
    const isEditorial = cp.layout === 'editorial';
    const isSplit = cp.layout === 'split';
    const eyebrow = resolveSmartVariables(cp.eyebrow || '', ctxVars);
    const author = resolveSmartVariables(cp.author || '', ctxVars);
    const dateStr = resolveSmartVariables(cp.date || '{{today}}', ctxVars);

    const coverWrap = document.createElementNS(xhtmlNS, 'div');
    coverWrap.setAttribute(
      'style',
      'display:flex;flex-direction:column;justify-content:space-between;height:100%;'
    );

    const hero = document.createElementNS(xhtmlNS, 'div');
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
          };margin-bottom:14px;">${escapeXmlText(eyebrow)}</div>`
        : ''
    }${
      !isSplit
        ? `<div style="width:52px;height:4px;background:${accentHex};margin:${
            isEditorial ? '0 auto 20px auto' : '0 0 20px 0'
          };"></div>`
        : ''
    }${
      resolvedTitle.trim()
        ? `<h1 style="margin:0 0 12px 0;font-family:${escapeXmlText(fonts.heading)};font-size:38px;line-height:1.15;font-weight:700;color:${
            isSplit ? '#FFFFFF' : '#111827'
          };">${escapeXmlText(resolvedTitle.trim())}</h1>`
        : ''
    }${
      resolvedSubtitle.trim()
        ? `<p style="margin:0;font-size:16px;line-height:1.5;color:${
            isSplit ? '#E2E8F0' : '#475569'
          };">${escapeXmlText(resolvedSubtitle.trim())}</p>`
        : ''
    }`;

    const footerMeta = document.createElementNS(xhtmlNS, 'div');
    footerMeta.setAttribute(
      'style',
      'border-top:1px solid #E2E8F0;padding-top:14px;display:flex;justify-content:space-between;font-size:12px;color:#64748B;'
    );
    footerMeta.innerHTML = `<span>${escapeXmlText(author)}</span><span>${escapeXmlText(
      dateStr
    )}</span>`;

    coverWrap.appendChild(hero);
    coverWrap.appendChild(footerMeta);
    inner.appendChild(coverWrap);
    root.appendChild(inner);
  } else {
    // Running Header & Footer (section-aware, respects Different First Page)
    const showRunning = !(sheetMeta?.hideHeaderFooter ?? false);
    if (showRunning) {
      const hLeft = resolveSmartVariables(effSettings.header.left.trim(), ctxVars);
      const hCenter = resolveSmartVariables(effSettings.header.center.trim(), ctxVars);
      const hRight = resolveSmartVariables(effSettings.header.right.trim(), ctxVars);
      if (hLeft || hCenter || hRight) {
        const hdr = document.createElementNS(xhtmlNS, 'div');
        hdr.setAttribute('class', 'running-header');
        hdr.innerHTML = `<span style="text-align:left;">${escapeXmlText(
          hLeft
        )}</span><span style="text-align:center;">${escapeXmlText(
          hCenter
        )}</span><span style="text-align:right;">${escapeXmlText(hRight)}</span>`;
        root.appendChild(hdr);
      }

      const fZones = composeRunningFooterZones(effSettings, displayPage, displayTotal, ctxVars);
      if (fZones.left || fZones.center || fZones.right) {
        const ftr = document.createElementNS(xhtmlNS, 'div');
        ftr.setAttribute('class', 'running-footer');
        ftr.innerHTML = `<span style="text-align:left;">${escapeXmlText(
          fZones.left
        )}</span><span style="text-align:center;">${escapeXmlText(
          fZones.center
        )}</span><span style="text-align:right;">${escapeXmlText(fZones.right)}</span>`;
        root.appendChild(ftr);
      }
    }

    // Optional Title Banner ONLY when title or subtitle is actually non-empty
    const hideBanner = Boolean(
      doc.settings.coverPage?.enabled && doc.settings.coverPage.hideTitleBannerWithCover !== false
    );
    if (isFirstBodyPage && !hideBanner && (resolvedTitle.trim() || resolvedSubtitle.trim())) {
      const banner = document.createElementNS(xhtmlNS, 'div');
      banner.setAttribute('class', 'title-banner');
      banner.innerHTML = `${
        resolvedTitle.trim() ? `<h1>${escapeXmlText(resolvedTitle.trim())}</h1>` : ''
      }${resolvedSubtitle.trim() ? `<p>${escapeXmlText(resolvedSubtitle.trim())}</p>` : ''}`;
      inner.appendChild(banner);
    }

    const prose = document.createElementNS(xhtmlNS, 'div');
    prose.setAttribute('class', 'folio-prose');
    prose.innerHTML = hydrateSheetBodyHtml(
      sheetMeta?.html ?? '<p></p>',
      doc,
      ctxVars,
      headingPageLabels,
      accentHex
    );
    inner.appendChild(prose);
    root.appendChild(inner);
  }

  const serializedXhtml = new XMLSerializer().serializeToString(root);
  const svgMarkup = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><foreignObject x="0" y="0" width="100%" height="100%">${serializedXhtml}</foreignObject></svg>`;
  const svgDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`;

  const canvas = document.createElement('canvas');
  canvas.width = w * scale;
  canvas.height = h * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  await new Promise<void>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.save();
        ctx.scale(scale, scale);
        ctx.drawImage(img, 0, 0, w, h);
        ctx.restore();
        resolve();
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () => reject(new Error('Failed to rasterize sheet SVG'));
    img.src = svgDataUrl;
  });

  // Verify canvas isn't tainted before returning (toBlob will reject if tainted)
  return canvas;
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Failed to encode PNG image.'));
      },
      'image/png',
      1
    );
  });
}

/**
 * Exports single page or all document pages as high-DPI (2×) WYSIWYG PNG image(s).
 * Preserves uploaded images, multi-column layouts, floated side-by-side images,
 * bold/center/color formatting, borderless tables, dot-leader rows, text & image watermarks,
 * section headers/footers, and never injects "Untitled Document" when title is cleared.
 */
export async function exportDocumentAsPng(
  doc: StudioDocument,
  specificPageIndex?: number
): Promise<string> {
  const inlinedHtml = await inlineAllImagesToDataUrls(doc.contentHtml || '<p></p>');
  const docWithInlineMedia: StudioDocument = {
    ...doc,
    contentHtml: inlinedHtml,
  };

  const hasCover = Boolean(doc.settings.coverPage?.enabled);
  const hideBanner = Boolean(hasCover && doc.settings.coverPage.hideTitleBannerWithCover !== false);
  const hasBanner = !hideBanner && Boolean(doc.title.trim() || doc.subtitle.trim());
  const paginated = paginateHtmlForPreview(inlinedHtml, doc.settings, hasBanner);

  const pageSpecs: Array<{
    isCover: boolean;
    isFirstBody: boolean;
    sheetMeta?: PaginatedSheetMeta;
    filePageLabel: string;
  }> = [];

  if (hasCover) {
    pageSpecs.push({
      isCover: true,
      isFirstBody: false,
      filePageLabel: '00-cover',
    });
  }

  paginated.sheets.forEach((sheetMeta, idx) => {
    pageSpecs.push({
      isCover: false,
      isFirstBody: idx === 0,
      sheetMeta,
      filePageLabel: String(idx + 1).padStart(2, '0'),
    });
  });

  const resolvedTitle = resolveSmartVariables(
    doc.title || '',
    buildDocVariableContext(doc, 1, paginated.sheets.length)
  );
  const baseFileName = resolvedTitle.trim() || doc.title.trim() || 'document';

  if (typeof specificPageIndex === 'number' && pageSpecs[specificPageIndex]) {
    const spec = pageSpecs[specificPageIndex];
    const canvas = await renderSheetViaForeignObject({
      doc: docWithInlineMedia,
      sheetMeta: spec.sheetMeta,
      isFirstBodyPage: spec.isFirstBody,
      isCoverPage: spec.isCover,
      physicalPageIndex: specificPageIndex,
      headingPageLabels: paginated.headingPageLabels,
    });
    const blob = await canvasToBlob(canvas);
    const filename = sanitizeFilename(`${baseFileName}-page-${spec.filePageLabel}`, 'png');
    triggerDownload(blob, filename);
    return filename;
  }

  if (pageSpecs.length === 1) {
    const spec = pageSpecs[0];
    const canvas = await renderSheetViaForeignObject({
      doc: docWithInlineMedia,
      sheetMeta: spec.sheetMeta,
      isFirstBodyPage: spec.isFirstBody,
      isCoverPage: spec.isCover,
      physicalPageIndex: 0,
      headingPageLabels: paginated.headingPageLabels,
    });
    const blob = await canvasToBlob(canvas);
    const filename = sanitizeFilename(baseFileName, 'png');
    triggerDownload(blob, filename);
    return filename;
  }

  // Multi-page: bundle high-DPI PNG sheets into a clean ZIP archive
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  for (let i = 0; i < pageSpecs.length; i += 1) {
    const spec = pageSpecs[i];
    const canvas = await renderSheetViaForeignObject({
      doc: docWithInlineMedia,
      sheetMeta: spec.sheetMeta,
      isFirstBodyPage: spec.isFirstBody,
      isCoverPage: spec.isCover,
      physicalPageIndex: i,
      headingPageLabels: paginated.headingPageLabels,
    });
    const blob = await canvasToBlob(canvas);
    zip.file(`page-${spec.filePageLabel}.png`, blob);
  }
  const zipBlob = await zip.generateAsync({ type: 'blob' });
  const filename = sanitizeFilename(`${baseFileName}-pages-png`, 'zip');
  triggerDownload(zipBlob, filename);
  return filename;
}
