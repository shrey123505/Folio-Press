import type { ExportFormat, PageNumberFormat, PageSettings, StudioDocument } from '../types/document';
import { defaultChartSpec, renderChartSvg, type ChartSpec } from './chartSvg';
import {
  extractOutlineFromHtml,
  formatTocPageNumber,
  getPaperDimensionsMm,
  paginateHtmlForPreview,
  resolveAccentHex,
  resolveHtmlTableFormulas,
  resolveMarginsMm,
  resolveSectionPageSettings,
  sanitizeFilename,
  serializeDocToMarkdown,
  serializeDocToPlainText,
  serializeDocToStandaloneHtml,
} from './documentEngine';
import { inlineMediaUrlsInHtml, resolveMediaDataUrl } from './mediaStore';
import { planDocxSections } from './pdfDomLayout';
import { exportWysiwygPdfFromPreview, prepareWatermarkPngForDocx } from './pdfSheetRenderer';
import type { PdfStyledSpan } from './pdfTextLayout';
import { buildDocVariableContext, resolveSmartVariables } from './smartVariables';

type StyledSpan = PdfStyledSpan;

type AlignValue = 'left' | 'center' | 'right' | 'justify';
type ImageAlignValue = 'left' | 'center' | 'right' | 'float-left' | 'float-right';
type TableBorderMode = 'all' | 'horizontal' | 'none';

interface ParsedTableCell {
  spans: StyledSpan[];
  blocks?: ParsedBlock[];
  bgColor?: string;
  align?: AlignValue;
  colspan: number;
}

interface ParsedBlock {
  kind:
    | 'h1'
    | 'h2'
    | 'h3'
    | 'paragraph'
    | 'quote'
    | 'callout'
    | 'codeBlock'
    | 'bulletItem'
    | 'numberedItem'
    | 'taskItem'
    | 'table'
    | 'columns'
    | 'image'
    | 'chart'
    | 'diagram'
    | 'math'
    | 'signature'
    | 'toc'
    | 'dotLeader'
    | 'divider'
    | 'pageBreak'
    | 'sectionBreak';
  spans?: StyledSpan[];
  align?: AlignValue;
  indentMm?: number;
  lineHeight?: number;
  index?: number;
  checked?: boolean;
  calloutVariant?: string;
  language?: string;
  codeText?: string;
  zebra?: boolean;
  borders?: TableBorderMode;
  rows?: Array<{ isHeader: boolean; cells: ParsedTableCell[] }>;
  columnLayout?: '2-equal' | '2-sidebar' | '3-equal';
  columns?: ParsedBlock[][];
  imageSrc?: string;
  mediaId?: string;
  caption?: string;
  widthPct?: number;
  imageAlign?: ImageAlignValue;
  svgMarkup?: string;
  latex?: string;
  signerName?: string;
  signerRole?: string;
  signedDate?: string;
  dotTitle?: string;
  dotPage?: string;
  dotIndent?: number;
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1200);
}

function cssColorToHex(color: string | null | undefined): string | undefined {
  if (!color) return undefined;
  const trimmed = color.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toUpperCase();
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const [, r, g, b] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  const rgbMatch = trimmed.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
  if (rgbMatch) {
    const toHex = (n: string) =>
      Math.max(0, Math.min(255, Number(n)))
        .toString(16)
        .padStart(2, '0');
    return `#${toHex(rgbMatch[1])}${toHex(rgbMatch[2])}${toHex(rgbMatch[3])}`.toUpperCase();
  }
  return undefined;
}

function collectSpans(
  node: Node,
  inherited: Omit<StyledSpan, 'text'> = {
    bold: false,
    italic: false,
    underline: false,
    strike: false,
    code: false,
  }
): StyledSpan[] {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent ?? '';
    return text ? [{ text, ...inherited }] : [];
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return [];

  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();
  if (tag === 'br') {
    return [{ text: '\n', ...inherited }];
  }
  if (el.getAttribute('data-type') === 'inline-math') {
    const latex = el.getAttribute('data-latex') || el.textContent || '';
    return [{ text: ` ${latex} `, ...inherited, italic: true, code: true }];
  }

  const next: Omit<StyledSpan, 'text'> = { ...inherited };
  if (tag === 'strong' || tag === 'b') next.bold = true;
  if (tag === 'em' || tag === 'i') next.italic = true;
  if (tag === 'u') next.underline = true;
  if (tag === 's' || tag === 'del' || tag === 'strike') next.strike = true;
  if (tag === 'code') next.code = true;
  if (tag === 'a') {
    const href = el.getAttribute('href');
    if (href) next.href = href;
    next.underline = true;
  }
  if (tag === 'mark') {
    next.highlight =
      cssColorToHex(el.getAttribute('data-color') || el.style.backgroundColor) ?? '#FEF08A';
  }
  if (el.style.color) {
    const c = cssColorToHex(el.style.color);
    if (c) next.color = c;
  }
  if (el.style.backgroundColor && tag !== 'mark') {
    const bg = cssColorToHex(el.style.backgroundColor);
    if (bg) next.highlight = bg;
  }
  if (el.style.fontSize) {
    const fs = el.style.fontSize.trim().toLowerCase();
    const ptMatch = fs.match(/^([\d.]+)pt$/);
    const pxMatch = fs.match(/^([\d.]+)px$/);
    if (ptMatch) {
      const pt = Number(ptMatch[1]);
      if (Number.isFinite(pt) && pt >= 6 && pt <= 72) next.fontSizePt = pt;
    } else if (pxMatch) {
      const pt = Number(pxMatch[1]) * 0.75;
      if (Number.isFinite(pt) && pt >= 6 && pt <= 72) next.fontSizePt = Math.round(pt * 10) / 10;
    }
  }
  if (el.style.fontFamily) {
    next.fontFamily = el.style.fontFamily;
  }

  const result: StyledSpan[] = [];
  el.childNodes.forEach((child) => {
    result.push(...collectSpans(child, next));
  });
  return result;
}

function extractAlign(el: HTMLElement): AlignValue {
  const align = el.getAttribute('data-align') || el.style.textAlign;
  if (align === 'center' || align === 'right' || align === 'justify') return align;
  return 'left';
}

function extractImageAlign(el: HTMLElement): ImageAlignValue {
  const align = (el.getAttribute('data-align') || el.style.textAlign || '').trim();
  if (
    align === 'left' ||
    align === 'center' ||
    align === 'right' ||
    align === 'float-left' ||
    align === 'float-right'
  ) {
    return align;
  }
  return 'center';
}

function extractIndentMm(el: HTMLElement): number {
  const dataIndent = Number(el.getAttribute('data-indent') || '0');
  if (Number.isFinite(dataIndent) && dataIndent > 0) {
    return Math.min(60, dataIndent * 10);
  }
  const raw = (el.style.paddingLeft || el.style.marginLeft || '').trim().toLowerCase();
  const mmMatch = raw.match(/^([\d.]+)mm$/);
  if (mmMatch) return Math.min(60, Number(mmMatch[1]) || 0);
  const pxMatch = raw.match(/^([\d.]+)px$/);
  if (pxMatch) return Math.min(60, (Number(pxMatch[1]) || 0) / 3.78);
  const remMatch = raw.match(/^([\d.]+)rem$/);
  if (remMatch) return Math.min(60, ((Number(remMatch[1]) || 0) * 16) / 3.78);
  return 0;
}

function extractBlockLineHeight(el: HTMLElement): number | undefined {
  const raw = el.getAttribute('data-line-height') || el.style.lineHeight || '';
  const n = Number(raw);
  if (Number.isFinite(n) && n >= 1.0 && n <= 3.0) return n;
  return undefined;
}

function parseContainerToBlocks(container: HTMLElement): ParsedBlock[] {
  const blocks: ParsedBlock[] = [];

  Array.from(container.children).forEach((child) => {
    const el = child as HTMLElement;
    const tag = el.tagName.toLowerCase();
    const dataType = el.getAttribute('data-type');

    if (dataType === 'page-break') {
      blocks.push({ kind: 'pageBreak' });
      return;
    }
    if (dataType === 'section-break') {
      blocks.push({ kind: 'sectionBreak' });
      return;
    }
    if (dataType === 'dot-leader') {
      const titleEl = el.querySelector('.folio-dot-leader-title');
      const pageEl = el.querySelector('.folio-dot-leader-page');
      blocks.push({
        kind: 'dotLeader',
        dotTitle: (el.getAttribute('data-title') ?? titleEl?.textContent ?? '').trim(),
        dotPage: (el.getAttribute('data-page') ?? pageEl?.textContent ?? '').trim(),
        dotIndent: Math.max(0, Math.min(3, Number(el.getAttribute('data-indent')) || 0)),
      });
      return;
    }
    if (tag === 'hr') {
      blocks.push({ kind: 'divider' });
      return;
    }
    if (dataType === 'columns') {
      const layout =
        (el.getAttribute('data-layout') as '2-equal' | '2-sidebar' | '3-equal') || '2-equal';
      const colEls = Array.from(el.children).filter(
        (c) => (c as HTMLElement).getAttribute('data-type') === 'column'
      ) as HTMLElement[];
      const columns = colEls.map((colEl) => parseContainerToBlocks(colEl));
      blocks.push({ kind: 'columns', columnLayout: layout, columns });
      return;
    }
    if (dataType === 'callout') {
      blocks.push({
        kind: 'callout',
        calloutVariant: el.getAttribute('data-variant') || 'info',
        spans: collectSpans(el),
      });
      return;
    }
    if (dataType === 'smart-image' || tag === 'img') {
      const img = tag === 'img' ? el : el.querySelector('img');
      const cap = el.querySelector('figcaption');
      const imageAlign = extractImageAlign(el);
      const rawDataWidth = Number(el.getAttribute('data-width') || img?.getAttribute('data-width'));
      const styleWidthMatch = (img?.style.width || el.style.width || '').match(/^([\d.]+)%$/);
      const parsedWidthPct =
        Number.isFinite(rawDataWidth) && rawDataWidth > 0
          ? rawDataWidth
          : styleWidthMatch
          ? Number(styleWidthMatch[1])
          : 75;
      blocks.push({
        kind: 'image',
        mediaId: img?.getAttribute('data-media-id') || el.getAttribute('data-media-id') || '',
        imageSrc: img?.getAttribute('src') || '',
        caption: cap?.textContent?.trim() || el.getAttribute('data-caption') || '',
        widthPct: parsedWidthPct,
        align: imageAlign === 'float-left' ? 'left' : imageAlign === 'float-right' ? 'right' : imageAlign,
        imageAlign,
      });
      return;
    }
    if (dataType === 'chart-block') {
      const specRaw = el.getAttribute('data-spec') || '';
      let spec: ChartSpec = defaultChartSpec('bar');
      try {
        spec = { ...spec, ...(JSON.parse(specRaw) as Partial<ChartSpec>) };
      } catch {
        // default chart spec
      }
      blocks.push({
        kind: 'chart',
        caption: spec.title || 'Chart',
        svgMarkup: renderChartSvg(spec),
      });
      return;
    }
    if (dataType === 'mermaid-diagram') {
      blocks.push({
        kind: 'diagram',
        svgMarkup: el.getAttribute('data-svg') || '',
        codeText: el.getAttribute('data-code') || el.textContent || '',
      });
      return;
    }
    if (dataType === 'math-block') {
      blocks.push({
        kind: 'math',
        latex: el.getAttribute('data-latex') || el.textContent?.replace(/^\$\$|\$\$$/g, '') || '',
      });
      return;
    }
    if (dataType === 'signature-block') {
      blocks.push({
        kind: 'signature',
        imageSrc: el.getAttribute('data-sig') || el.querySelector('img')?.getAttribute('src') || '',
        signerName: el.getAttribute('data-signer') || 'Authorized Signer',
        signerRole: el.getAttribute('data-role') || '',
        signedDate: el.getAttribute('data-date') || '',
      });
      return;
    }
    if (dataType === 'toc-block') {
      blocks.push({ kind: 'toc' });
      return;
    }
    if (tag === 'h1' || tag === 'h2' || tag === 'h3') {
      blocks.push({
        kind: tag,
        spans: collectSpans(el),
        align: extractAlign(el),
        indentMm: extractIndentMm(el),
        lineHeight: extractBlockLineHeight(el),
      });
      return;
    }
    if (tag === 'p') {
      const pAlign = extractAlign(el);
      const inlineImgs = Array.from(el.querySelectorAll('img'));
      if (inlineImgs.length > 0) {
        inlineImgs.forEach((imgEl) => {
          const rawDataWidth = Number(imgEl.getAttribute('data-width'));
          const styleWidthMatch = (imgEl.style.width || '').match(/^([\d.]+)%$/);
          const parsedWidthPct =
            Number.isFinite(rawDataWidth) && rawDataWidth > 0
              ? rawDataWidth
              : styleWidthMatch
              ? Number(styleWidthMatch[1])
              : 75;
          const imgAlign = extractImageAlign(imgEl);
          const resolvedAlign: AlignValue =
            imgEl.getAttribute('data-align')
              ? imgAlign === 'float-left'
                ? 'left'
                : imgAlign === 'float-right'
                ? 'right'
                : imgAlign
              : pAlign ?? 'center';
          blocks.push({
            kind: 'image',
            mediaId: imgEl.getAttribute('data-media-id') || '',
            imageSrc: imgEl.getAttribute('src') || '',
            caption: imgEl.getAttribute('data-caption') || '',
            widthPct: parsedWidthPct,
            align: resolvedAlign,
            imageAlign: imgAlign,
          });
        });
        const spans = collectSpans(el);
        if (spans.some((s) => s.text.trim().length > 0)) {
          blocks.push({
            kind: 'paragraph',
            spans,
            align: pAlign,
            indentMm: extractIndentMm(el),
            lineHeight: extractBlockLineHeight(el),
          });
        }
        return;
      }
      blocks.push({
        kind: 'paragraph',
        spans: collectSpans(el),
        align: pAlign,
        indentMm: extractIndentMm(el),
        lineHeight: extractBlockLineHeight(el),
      });
      return;
    }
    if (tag === 'blockquote') {
      blocks.push({ kind: 'quote', spans: collectSpans(el), align: extractAlign(el) });
      return;
    }
    if (tag === 'ul' && dataType === 'taskList') {
      Array.from(el.children).forEach((li) => {
        const liEl = li as HTMLElement;
        const checked = liEl.getAttribute('data-checked') === 'true';
        const contentEl = liEl.querySelector('div') ?? liEl;
        blocks.push({
          kind: 'taskItem',
          checked,
          spans: collectSpans(contentEl),
        });
      });
      return;
    }
    if (tag === 'ul') {
      Array.from(el.children).forEach((li) => {
        blocks.push({ kind: 'bulletItem', spans: collectSpans(li) });
      });
      return;
    }
    if (tag === 'ol') {
      Array.from(el.children).forEach((li, idx) => {
        blocks.push({ kind: 'numberedItem', index: idx + 1, spans: collectSpans(li) });
      });
      return;
    }
    if (tag === 'table') {
      const zebra = el.getAttribute('data-zebra') === 'true';
      const rawBorders = el.getAttribute('data-borders');
      const borders: TableBorderMode =
        rawBorders === 'none' || rawBorders === 'horizontal' ? rawBorders : 'all';
      const rows: Array<{ isHeader: boolean; cells: ParsedTableCell[] }> = [];
      el.querySelectorAll('tr').forEach((tr) => {
        const cellEls = Array.from(tr.children).filter((c) => {
          const t = c.tagName.toLowerCase();
          return t === 'th' || t === 'td';
        }) as HTMLElement[];
        if (cellEls.length > 0) {
          const isHeader = cellEls.every((c) => c.tagName.toLowerCase() === 'th');
          rows.push({
            isHeader,
            cells: cellEls.map((cell) => {
              const cellAlign = extractAlign(cell);
              const hasRichChildren =
                Boolean(
                  cell.querySelector(
                    'img, figure[data-type="smart-image"], div[data-type="chart-block"], div[data-type="mermaid-diagram"], div[data-type="signature-block"], ul, ol'
                  )
                ) || cell.querySelectorAll('p, h1, h2, h3, blockquote').length > 1;
              const cellBlocks = hasRichChildren ? parseContainerToBlocks(cell) : undefined;
              if (cellBlocks && cellAlign) {
                cellBlocks.forEach((b) => {
                  if (!b.align) b.align = cellAlign;
                });
              }
              return {
                spans: collectSpans(cell),
                blocks: cellBlocks,
                bgColor: cssColorToHex(cell.getAttribute('data-bg') || cell.style.backgroundColor),
                align: cellAlign,
                colspan: Math.max(1, Number(cell.getAttribute('colspan')) || 1),
              };
            }),
          });
        }
      });
      if (rows.length > 0) {
        blocks.push({ kind: 'table', zebra, borders, rows });
      }
      return;
    }
    if (tag === 'pre') {
      blocks.push({
        kind: 'codeBlock',
        language: el.getAttribute('data-language') || 'text',
        codeText: el.textContent ?? '',
      });
      return;
    }

    if (el.children.length > 0) {
      blocks.push(...parseContainerToBlocks(el));
    } else if ((el.textContent ?? '').trim()) {
      blocks.push({ kind: 'paragraph', spans: collectSpans(el) });
    }
  });

  return blocks;
}

function parseRichHtmlToBlocks(html: string): ParsedBlock[] {
  const parser = new DOMParser();
  const parsed = parser.parseFromString(html || '<p></p>', 'text/html');
  return parseContainerToBlocks(parsed.body);
}

/**
 * Hydrates dynamic SVG charts, Mermaid diagrams, Auto TOC, IndexedDB media blobs,
 * Smart Variables, and Table Formulas into an HTML document ready for standalone HTML or Vector Print.
 */
async function buildHydratedStandaloneHtml(doc: StudioDocument): Promise<string> {
  const inlinedContent = await inlineMediaUrlsInHtml(doc.contentHtml);
  const parser = new DOMParser();
  const parsed = parser.parseFromString(inlinedContent || '<p></p>', 'text/html');
  const ctx = buildDocVariableContext(doc, 1, 1);

  // Hydrate Chart SVGs
  parsed.body.querySelectorAll('div[data-type="chart-block"]').forEach((el) => {
    const specRaw = el.getAttribute('data-spec') || '';
    let spec: ChartSpec = defaultChartSpec('bar');
    try {
      spec = { ...spec, ...(JSON.parse(specRaw) as Partial<ChartSpec>) };
    } catch {
      // default
    }
    el.innerHTML = renderChartSvg(spec);
  });

  // Hydrate Mermaid Diagram SVGs
  parsed.body.querySelectorAll('div[data-type="mermaid-diagram"]').forEach((el) => {
    const svg = el.getAttribute('data-svg') || '';
    if (svg && svg.includes('<svg')) {
      el.innerHTML = svg;
    }
  });

  // Hydrate Auto TOC
  const outline = extractOutlineFromHtml(doc.contentHtml);
  parsed.body.querySelectorAll('div[data-type="toc-block"]').forEach((el) => {
    const rows = outline
      .map((h) => {
        const indent = h.level === 1 ? 0 : h.level === 2 ? 14 : 28;
        return `<div style="padding:2px 0 2px ${indent}px;font-size:12.5px;font-weight:${
          h.level === 1 ? 600 : 400
        };">${resolveSmartVariables(h.text, ctx, true)}</div>`;
      })
      .join('');
    el.innerHTML = `<div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#64748b;margin-bottom:6px;">Table of Contents</div>${
      rows || '<div style="font-size:12px;color:#94a3b8;">No headings</div>'
    }`;
  });

  // Hydrate KaTeX equations if any math blocks exist
  const mathEls = Array.from(
    parsed.body.querySelectorAll('[data-type="math-block"], [data-type="inline-math"]')
  );
  if (mathEls.length > 0) {
    try {
      const katexMod = await import('katex');
      const katex = katexMod.default;
      mathEls.forEach((node) => {
        const latex = node.getAttribute('data-latex') || '';
        const displayMode = node.getAttribute('data-type') === 'math-block';
        if (latex) {
          node.innerHTML = katex.renderToString(latex, {
            displayMode,
            throwOnError: false,
            output: 'mathml',
          });
        }
      });
    } catch {
      // Keep clean text fallback
    }
  }

  return serializeDocToStandaloneHtml({
    ...doc,
    contentHtml: parsed.body.innerHTML,
  });
}

async function svgStringToPngDataUrl(
  svgMarkup: string,
  targetWidth = 760,
  targetHeight = 360
): Promise<{ dataUrl: string; width: number; height: number } | null> {
  if (!svgMarkup || !svgMarkup.includes('<svg')) return null;
  try {
    let cleanSvg = svgMarkup.trim();
    if (!cleanSvg.includes('xmlns=')) {
      cleanSvg = cleanSvg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
    }
    const vbMatch = cleanSvg.match(/viewBox=["'][\d.\-]+\s+[\d.\-]+\s+([\d.]+)\s+([\d.]+)["']/i);
    const w = vbMatch ? Math.max(200, Math.min(1600, Math.round(Number(vbMatch[1])))) : targetWidth;
    const h = vbMatch ? Math.max(120, Math.min(1200, Math.round(Number(vbMatch[2])))) : targetHeight;

    // Ensure explicit numeric width/height so Chromium always computes image dimensions cleanly
    cleanSvg = cleanSvg.replace(/<svg\b([^>]*)>/i, (_full, attrs: string) => {
      const cleaned = attrs
        .replace(/\swidth=["'][^"']*["']/i, '')
        .replace(/\sheight=["'][^"']*["']/i, '');
      return `<svg${cleaned} width="${w}" height="${h}">`;
    });

    const scale = 2;
    const blob = new Blob([cleanSvg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);

    return await new Promise((resolve) => {
      let settled = false;
      const finish = (val: { dataUrl: string; width: number; height: number } | null) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        URL.revokeObjectURL(url);
        resolve(val);
      };
      const timer = window.setTimeout(() => finish(null), 2000);

      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(w * scale);
          canvas.height = Math.round(h * scale);
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            finish(null);
            return;
          }
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL('image/png');
          finish({ dataUrl, width: w, height: h });
        } catch {
          finish(null);
        }
      };
      img.onerror = () => finish(null);
      img.src = url;
    });
  } catch {
    return null;
  }
}

async function resolveImageDataUrl(
  src?: string,
  mediaId?: string
): Promise<{ dataUrl: string; width: number; height: number; format: 'PNG' | 'JPEG' } | null> {
  let finalDataUrl = '';
  if (mediaId) {
    finalDataUrl = (await resolveMediaDataUrl(mediaId)) || '';
  }
  if (!finalDataUrl && src) {
    if (src.startsWith('data:image/')) {
      finalDataUrl = src;
    } else if (src.startsWith('blob:')) {
      try {
        const controller = new AbortController();
        const t = window.setTimeout(() => controller.abort(), 2500);
        const resp = await fetch(src, { signal: controller.signal });
        window.clearTimeout(t);
        const blob = await resp.blob();
        finalDataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(blob);
        });
      } catch {
        return null;
      }
    }
  }
  if (!finalDataUrl || !finalDataUrl.startsWith('data:image/')) return null;

  const format: 'PNG' | 'JPEG' = finalDataUrl.startsWith('data:image/jpeg') ? 'JPEG' : 'PNG';
  return await new Promise((resolve) => {
    let settled = false;
    const finish = (
      val: { dataUrl: string; width: number; height: number; format: 'PNG' | 'JPEG' } | null
    ) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(val);
    };
    const timer = window.setTimeout(
      () => finish({ dataUrl: finalDataUrl, width: 600, height: 360, format }),
      2500
    );

    const img = new Image();
    img.onload = () => {
      finish({
        dataUrl: finalDataUrl,
        width: img.naturalWidth || 600,
        height: img.naturalHeight || 360,
        format,
      });
    };
    img.onerror = () => finish(null);
    img.src = finalDataUrl;
  });
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] || '';
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

/**
 * Clean vector print-to-PDF window helper (crisp for Unicode, Charts, Mermaid, KaTeX, Watermarks).
 */
export async function printVectorPdf(doc: StudioDocument): Promise<void> {
  const html = await buildHydratedStandaloneHtml(doc);
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!iframeDoc || !iframe.contentWindow) {
    iframe.remove();
    window.print();
    return;
  }

  iframeDoc.open();
  iframeDoc.write(html);
  iframeDoc.close();

  window.setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      window.setTimeout(() => iframe.remove(), 1500);
    }
  }, 300);
}

/**
 * WYSIWYG Vector PDF Export matching the paginated Preview view sheet-for-sheet
 * and coordinate-for-coordinate: selectable vector text, exact column & table cell
 * alignment, embedded table-cell images, lossless white-blended watermarks,
 * clickable TOC & external URL links, and zero pagination drift.
 */
export async function exportAsPdf(doc: StudioDocument): Promise<string> {
  return exportWysiwygPdfFromPreview(doc);
}

/**
 * Rich OOXML Word (.docx) Export via lazy-loaded `docx` supporting Phase 1 + Phase 2:
 * Cover Page, Smart Variables, Evaluated Table Formulas, Cell Shading/Alignment/Colspan,
 * Multi-Column borderless layout tables, Smart Images, Charts, Mermaid SVGs, Signatures, Callouts, Code, TOC.
 */
export async function exportAsDocx(doc: StudioDocument): Promise<string> {
  const docxLib = await import('docx');
  const {
    AlignmentType,
    Bookmark,
    BorderStyle,
    Document,
    ExternalHyperlink,
    Footer,
    Header,
    HeadingLevel,
    HorizontalPositionAlign,
    HorizontalPositionRelativeFrom,
    ImageRun,
    InternalHyperlink,
    LeaderType,
    NumberFormat,
    Packer,
    PageNumber,
    PageOrientation,
    Paragraph,
    SectionType,
    ShadingType,
    Table,
    TableCell,
    TableRow,
    TabStopType,
    TextRun,
    TextWrappingType,
    UnderlineType,
    VerticalPositionAlign,
    VerticalPositionRelativeFrom,
    WidthType,
  } = docxLib;

  const { settings } = doc;
  const dims = getPaperDimensionsMm(settings.paperSize, settings.orientation);
  const margins = resolveMarginsMm(settings);
  const accentHex = resolveAccentHex(settings).replace('#', '');
  const mmToTwip = (mm: number) => Math.round(mm * 56.6929);
  const usableWidthPx = Math.max(260, Math.round((dims.width - margins.left - margins.right) * 3.78));

  const hideBanner = Boolean(
    settings.coverPage?.enabled && settings.coverPage.hideTitleBannerWithCover !== false
  );
  const hasBanner = !hideBanner && Boolean(doc.title.trim() || doc.subtitle.trim());
  const paginatedPreview = paginateHtmlForPreview(doc.contentHtml || '<p></p>', settings, hasBanner);
  const coverOffset =
    settings.coverPage?.enabled && settings.excludeCoverFromPageNumbers === false ? 1 : 0;

  const baseCtx = buildDocVariableContext(doc, 1, paginatedPreview.pages.length + coverOffset);
  const resolvedTitle = resolveSmartVariables(doc.title, baseCtx);
  const resolvedSubtitle = resolveSmartVariables(doc.subtitle, baseCtx);
  const resolvedBodyHtml = resolveHtmlTableFormulas(
    resolveSmartVariables(doc.contentHtml, baseCtx, true)
  );
  const outline = extractOutlineFromHtml(doc.contentHtml);

  const fontName =
    settings.fontTheme === 'academic'
      ? 'Times New Roman'
      : settings.fontTheme === 'editorial'
      ? 'Georgia'
      : settings.fontTheme === 'technical'
      ? 'Consolas'
      : 'Calibri';

  const noBorders = {
    top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  };

  const mapAlign = (align?: AlignValue) => {
    if (align === 'center') return AlignmentType.CENTER;
    if (align === 'right') return AlignmentType.RIGHT;
    if (align === 'justify') return AlignmentType.JUSTIFIED;
    return AlignmentType.LEFT;
  };

  const makeRuns = (
    spans: StyledSpan[],
    overrideColorHex?: string,
    forceBold = false,
    forceItalic = false
  ) =>
    spans.map((span) => {
      const run = new TextRun({
        text: span.text,
        bold: forceBold || span.bold,
        italics: forceItalic || span.italic,
        underline: span.underline ? { type: UnderlineType.SINGLE } : undefined,
        strike: span.strike,
        size: span.fontSizePt ? Math.round(span.fontSizePt * 2) : undefined,
        font: span.code ? 'Courier New' : fontName,
        color: span.color
          ? span.color.replace('#', '')
          : span.href
          ? accentHex
          : overrideColorHex,
        shading: span.highlight
          ? { type: ShadingType.CLEAR, fill: span.highlight.replace('#', '') }
          : span.code
          ? { type: ShadingType.CLEAR, fill: 'F1F5F9' }
          : undefined,
      });

      if (span.href) {
        return new ExternalHyperlink({
          link: span.href,
          children: [run],
        });
      }
      return run;
    });

  const lineSpacingTwip = Math.round((settings.lineHeight || 1.65) * 240);
  const firstLineTwip = settings.firstLineIndentMm ? mmToTwip(settings.firstLineIndentMm) : 0;

  type DocxChild = InstanceType<typeof Paragraph> | InstanceType<typeof Table>;

  let docxHeadingCounter = 0;
  let docxHasBodyContent = hasBanner;
  const contentWidthTwips = Math.max(4000, mmToTwip(dims.width - margins.left - margins.right));

  const buildDocxNodes = async (
    blocks: ParsedBlock[],
    insideColumn = false,
    colWidthFraction = 1
  ): Promise<DocxChild[]> => {
    const out: DocxChild[] = [];
    for (const block of blocks) {
      switch (block.kind) {
        case 'pageBreak':
          if (!insideColumn) out.push(new Paragraph({ pageBreakBefore: true, children: [] }));
          break;
        case 'sectionBreak':
          break;
        case 'dotLeader': {
          const leftTwip = (block.dotIndent || 0) * 340;
          out.push(
            new Paragraph({
              indent: leftTwip ? { left: leftTwip } : undefined,
              spacing: { after: 70 },
              tabStops: [
                {
                  type: TabStopType.RIGHT,
                  position: contentWidthTwips,
                  leader: LeaderType.DOT,
                },
              ],
              children: [
                new TextRun({
                  text: block.dotTitle || '',
                  color: '18181B',
                  font: fontName,
                }),
                new TextRun({
                  text: `\t${block.dotPage || ''}`,
                  color: '334155',
                  font: fontName,
                }),
              ],
            })
          );
          docxHasBodyContent = true;
          break;
        }
        case 'divider':
          out.push(
            new Paragraph({
              border: { bottom: { color: 'D4D4D8', size: 6, style: BorderStyle.SINGLE } },
              spacing: { before: 120, after: 180 },
              children: [],
            })
          );
          docxHasBodyContent = true;
          break;
        case 'h1': {
          const hText = (block.spans ?? []).map((s) => s.text).join('').trim();
          const bId = hText ? `folio_h_${docxHeadingCounter++}` : undefined;
          const breakBefore = Boolean(!insideColumn && settings.breakBeforeH1 && docxHasBodyContent);
          const runs = makeRuns(block.spans ?? [], '111827', true);
          out.push(
            new Paragraph({
              heading: HeadingLevel.HEADING_1,
              alignment: mapAlign(block.align),
              indent: block.indentMm ? { left: mmToTwip(block.indentMm) } : undefined,
              keepNext: true,
              pageBreakBefore: breakBefore,
              spacing: {
                before: 260,
                after: 120,
                line: block.lineHeight ? Math.round(block.lineHeight * 240) : undefined,
              },
              children: bId ? [new Bookmark({ id: bId, children: runs })] : runs,
            })
          );
          docxHasBodyContent = true;
          break;
        }
        case 'h2': {
          const hText = (block.spans ?? []).map((s) => s.text).join('').trim();
          const bId = hText ? `folio_h_${docxHeadingCounter++}` : undefined;
          const runs = makeRuns(block.spans ?? [], accentHex, true);
          out.push(
            new Paragraph({
              heading: HeadingLevel.HEADING_2,
              alignment: mapAlign(block.align),
              indent: block.indentMm ? { left: mmToTwip(block.indentMm) } : undefined,
              keepNext: true,
              spacing: {
                before: 240,
                after: 100,
                line: block.lineHeight ? Math.round(block.lineHeight * 240) : undefined,
              },
              children: bId ? [new Bookmark({ id: bId, children: runs })] : runs,
            })
          );
          docxHasBodyContent = true;
          break;
        }
        case 'h3': {
          const hText = (block.spans ?? []).map((s) => s.text).join('').trim();
          const bId = hText ? `folio_h_${docxHeadingCounter++}` : undefined;
          const runs = makeRuns(block.spans ?? [], '1F2937', true);
          out.push(
            new Paragraph({
              heading: HeadingLevel.HEADING_3,
              alignment: mapAlign(block.align),
              indent: block.indentMm ? { left: mmToTwip(block.indentMm) } : undefined,
              keepNext: true,
              spacing: {
                before: 180,
                after: 80,
                line: block.lineHeight ? Math.round(block.lineHeight * 240) : undefined,
              },
              children: bId ? [new Bookmark({ id: bId, children: runs })] : runs,
            })
          );
          docxHasBodyContent = true;
          break;
        }
        case 'paragraph': {
          const leftTwip = block.indentMm ? mmToTwip(block.indentMm) : 0;
          const applyFirstLine =
            !insideColumn &&
            !leftTwip &&
            firstLineTwip > 0 &&
            block.align !== 'center' &&
            block.align !== 'right';
          const blockLineTwip = block.lineHeight
            ? Math.round(block.lineHeight * 240)
            : lineSpacingTwip;
          out.push(
            new Paragraph({
              alignment: mapAlign(block.align),
              indent:
                leftTwip || applyFirstLine
                  ? {
                      left: leftTwip || undefined,
                      firstLine: applyFirstLine ? firstLineTwip : undefined,
                    }
                  : undefined,
              spacing: { after: insideColumn ? 105 : 135, line: blockLineTwip },
              children: makeRuns(block.spans ?? []),
            })
          );
          break;
        }
        case 'quote':
          out.push(
            new Paragraph({
              alignment: mapAlign(block.align),
              indent: { left: 420, right: 240 },
              spacing: { before: 120, after: 160, line: lineSpacingTwip },
              shading: { type: ShadingType.CLEAR, fill: 'F4F6F9' },
              children: makeRuns(block.spans ?? [], '3F3F46', false, true),
            })
          );
          break;
        case 'callout': {
          const fillMap: Record<string, string> = {
            info: 'EFF6FF',
            tip: 'ECFDF5',
            warning: 'FFFBEB',
            danger: 'FFF1F2',
            note: 'F8FAFC',
          };
          out.push(
            new Paragraph({
              indent: { left: 240, right: 240 },
              spacing: { before: 140, after: 160, line: lineSpacingTwip },
              shading: {
                type: ShadingType.CLEAR,
                fill: fillMap[block.calloutVariant || 'info'] ?? 'EFF6FF',
              },
              children: makeRuns(block.spans ?? [], '1E293B'),
            })
          );
          break;
        }
        case 'codeBlock': {
          const lines = (block.codeText || '').split('\n');
          out.push(
            new Paragraph({
              spacing: { before: 120, after: 160 },
              shading: { type: ShadingType.CLEAR, fill: '161B26' },
              children: lines.flatMap((line, idx) => [
                new TextRun({
                  text: line,
                  font: 'Courier New',
                  size: 18,
                  color: 'E2E8F0',
                  break: idx > 0 ? 1 : undefined,
                }),
              ]),
            })
          );
          break;
        }
        case 'math':
          out.push(
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { before: 140, after: 160 },
              shading: { type: ShadingType.CLEAR, fill: 'F8FAFC' },
              children: [
                new TextRun({
                  text: block.latex || '',
                  font: 'Cambria Math',
                  italics: true,
                  size: 22,
                }),
              ],
            })
          );
          break;
        case 'image': {
          const resolved = await resolveImageDataUrl(block.imageSrc, block.mediaId);
          if (!resolved) break;
          const containerPx = Math.max(80, Math.round(usableWidthPx * colWidthFraction));
          const pct = Math.max(8, Math.min(100, block.widthPct || 75)) / 100;
          const targetW = Math.max(24, Math.round(containerPx * pct));
          const targetH = Math.max(16, Math.round((targetW * resolved.height) / Math.max(1, resolved.width)));
          out.push(
            new Paragraph({
              alignment: mapAlign(
                block.align === 'left' || block.align === 'right' || block.align === 'center'
                  ? block.align
                  : 'center'
              ),
              spacing: { before: insideColumn ? 60 : 110, after: block.caption ? 50 : insideColumn ? 90 : 140 },
              children: [
                new ImageRun({
                  type: resolved.format === 'JPEG' ? 'jpg' : 'png',
                  data: dataUrlToUint8Array(resolved.dataUrl),
                  transformation: { width: targetW, height: targetH },
                }),
              ],
            })
          );
          if (block.caption) {
            out.push(
              new Paragraph({
                alignment: mapAlign(
                  block.align === 'left' || block.align === 'right' ? block.align : 'center'
                ),
                spacing: { after: 140 },
                children: [
                  new TextRun({ text: block.caption, italics: true, size: 18, color: '64748B', font: fontName }),
                ],
              })
            );
          }
          break;
        }
        case 'chart':
        case 'diagram': {
          const png = block.svgMarkup ? await svgStringToPngDataUrl(block.svgMarkup) : null;
          if (png) {
            const targetW = Math.max(120, Math.round(usableWidthPx * colWidthFraction * 0.94));
            const targetH = Math.round((targetW * png.height) / Math.max(1, png.width));
            out.push(
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 110, after: 140 },
                children: [
                  new ImageRun({
                    type: 'png',
                    data: dataUrlToUint8Array(png.dataUrl),
                    transformation: { width: targetW, height: targetH },
                  }),
                ],
              })
            );
          }
          break;
        }
        case 'signature': {
          const sigRuns: Array<InstanceType<typeof TextRun> | InstanceType<typeof ImageRun>> = [];
          if (block.imageSrc && block.imageSrc.startsWith('data:image/')) {
            sigRuns.push(
              new ImageRun({
                type: 'png',
                data: dataUrlToUint8Array(block.imageSrc),
                transformation: { width: 180, height: 60 },
              })
            );
          }
          if (sigRuns.length > 0) {
            out.push(new Paragraph({ spacing: { before: 140, after: 60 }, children: sigRuns }));
          }
          out.push(
            new Paragraph({
              border: { top: { color: '94A3B8', size: 4, style: BorderStyle.SINGLE } },
              spacing: { before: 60, after: 40 },
              children: [
                new TextRun({ text: block.signerName || 'Authorized Signer', bold: true, font: fontName }),
              ],
            })
          );
          if (block.signerRole || block.signedDate) {
            out.push(
              new Paragraph({
                spacing: { after: 160 },
                children: [
                  new TextRun({
                    text: [block.signerRole, block.signedDate].filter(Boolean).join(' · '),
                    color: '64748B',
                    size: 18,
                    font: fontName,
                  }),
                ],
              })
            );
          }
          break;
        }
        case 'toc': {
          out.push(
            new Paragraph({
              border: { bottom: { color: 'CBD5E1', size: 6, style: BorderStyle.SINGLE } },
              spacing: { before: 140, after: 120 },
              children: [
                new TextRun({
                  text: 'TABLE OF CONTENTS',
                  bold: true,
                  color: '475569',
                  size: 19,
                  font: fontName,
                }),
              ],
            })
          );
          outline.forEach((h, idx) => {
            const bodyPage = paginatedPreview.headingPageMap[idx] ?? 1;
            const pageStr =
              paginatedPreview.headingPageLabels[idx] ??
              formatTocPageNumber(bodyPage + coverOffset, settings);
            const anchorId = `folio_h_${idx}`;
            out.push(
              new Paragraph({
                indent: { left: h.level === 1 ? 0 : h.level === 2 ? 280 : 560 },
                spacing: { after: 65 },
                tabStops: [
                  {
                    type: TabStopType.RIGHT,
                    position: contentWidthTwips,
                    leader: LeaderType.DOT,
                  },
                ],
                children: [
                  new InternalHyperlink({
                    anchor: anchorId,
                    children: [
                      new TextRun({
                        text: resolveSmartVariables(h.text, baseCtx),
                        bold: h.level === 1,
                        color: h.level === 1 ? '111827' : h.level === 2 ? '334155' : '64748B',
                        font: fontName,
                      }),
                      new TextRun({
                        text: `\t${pageStr}`,
                        bold: h.level === 1,
                        color: '475569',
                        font: fontName,
                      }),
                    ],
                  }),
                ],
              })
            );
          });
          docxHasBodyContent = true;
          break;
        }
        case 'columns': {
          const cols = block.columns ?? [];
          if (cols.length === 0) break;
          const widthsPct =
            block.columnLayout === '2-sidebar' && cols.length === 2
              ? [35, 65]
              : cols.map(() => Math.round(100 / cols.length));
          const cells = [];
          for (let i = 0; i < cols.length; i += 1) {
            const inner = await buildDocxNodes(cols[i], true, colWidthFraction * (widthsPct[i] / 100));
            cells.push(
              new TableCell({
                width: { size: widthsPct[i], type: WidthType.PERCENTAGE },
                margins: { left: 100, right: 100 },
                children: inner.length > 0 ? inner : [new Paragraph({ children: [] })],
              })
            );
          }
          out.push(
            new Table({
              width: { size: 100, type: WidthType.PERCENTAGE },
              borders: noBorders,
              rows: [new TableRow({ children: cells })],
            })
          );
          out.push(new Paragraph({ spacing: { after: 110 }, children: [] }));
          break;
        }
        case 'bulletItem':
          out.push(
            new Paragraph({
              bullet: { level: 0 },
              spacing: { after: 80, line: lineSpacingTwip },
              children: makeRuns(block.spans ?? []),
            })
          );
          break;
        case 'numberedItem':
          out.push(
            new Paragraph({
              indent: { left: 360 },
              spacing: { after: 80, line: lineSpacingTwip },
              children: [
                new TextRun({ text: `${block.index ?? 1}. `, bold: true, font: fontName }),
                ...makeRuns(block.spans ?? []),
              ],
            })
          );
          break;
        case 'taskItem':
          out.push(
            new Paragraph({
              indent: { left: 240 },
              spacing: { after: 80, line: lineSpacingTwip },
              children: [
                new TextRun({ text: block.checked ? '☑ ' : '☐ ', color: accentHex, font: fontName }),
                ...makeRuns(block.spans ?? [], block.checked ? '71717A' : undefined),
              ],
            })
          );
          break;
        case 'table':
          if (block.rows && block.rows.length > 0) {
            const borderMode: TableBorderMode = block.borders ?? 'all';
            const tableBorders =
              borderMode === 'none'
                ? noBorders
                : borderMode === 'horizontal'
                ? {
                    top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
                    bottom: { style: BorderStyle.SINGLE, size: 1, color: 'D4D4D8' },
                    left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
                    right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
                    insideHorizontal: { style: BorderStyle.SINGLE, size: 1, color: 'E4E4E7' },
                    insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
                  }
                : {
                    top: { style: BorderStyle.SINGLE, size: 1, color: 'D4D4D8' },
                    bottom: { style: BorderStyle.SINGLE, size: 1, color: 'D4D4D8' },
                    left: { style: BorderStyle.SINGLE, size: 1, color: 'D4D4D8' },
                    right: { style: BorderStyle.SINGLE, size: 1, color: 'D4D4D8' },
                    insideHorizontal: { style: BorderStyle.SINGLE, size: 1, color: 'E4E4E7' },
                    insideVertical: { style: BorderStyle.SINGLE, size: 1, color: 'E4E4E7' },
                  };
            const maxCols = Math.max(
              1,
              ...block.rows.map((r) => r.cells.reduce((sum, c) => sum + c.colspan, 0))
            );
            const tableRows: Array<InstanceType<typeof TableRow>> = [];
            for (let rowIdx = 0; rowIdx < block.rows.length; rowIdx += 1) {
              const row = block.rows[rowIdx];
              const rowCells: Array<InstanceType<typeof TableCell>> = [];
              for (const cell of row.cells) {
                const fill = cell.bgColor
                  ? cell.bgColor.replace('#', '')
                  : borderMode !== 'none' && row.isHeader
                  ? 'F4F6F9'
                  : block.zebra && rowIdx % 2 === 0
                  ? 'F8FAFC'
                  : undefined;
                const cellFrac = colWidthFraction * (cell.colspan / maxCols);
                let cellChildren: DocxChild[];
                if (cell.blocks && cell.blocks.length > 0) {
                  cellChildren = await buildDocxNodes(cell.blocks, true, cellFrac);
                  if (cellChildren.length === 0) {
                    cellChildren = [new Paragraph({ alignment: mapAlign(cell.align), children: [] })];
                  }
                } else {
                  cellChildren = [
                    new Paragraph({
                      alignment: mapAlign(cell.align),
                      children: makeRuns(cell.spans, undefined, row.isHeader),
                    }),
                  ];
                }
                rowCells.push(
                  new TableCell({
                    columnSpan: cell.colspan > 1 ? cell.colspan : undefined,
                    shading: fill ? { type: ShadingType.CLEAR, fill } : undefined,
                    children: cellChildren,
                  })
                );
              }
              tableRows.push(
                new TableRow({
                  tableHeader: row.isHeader,
                  children: rowCells,
                })
              );
            }
            out.push(
              new Table({
                width: { size: 100, type: WidthType.PERCENTAGE },
                borders: tableBorders,
                rows: tableRows,
              })
            );
            out.push(new Paragraph({ spacing: { after: 140 }, children: [] }));
          }
          break;
      }
    }
    return out;
  };

  const coverChildren: DocxChild[] = [];
  const bodyChildren: DocxChild[] = [];

  // Cover Page (rendered in dedicated Section 1 when enabled so body Section 2 starts at Page 1 cleanly)
  if (settings.coverPage?.enabled) {
    const cp = settings.coverPage;
    const alignCenter = cp.layout === 'editorial' ? AlignmentType.CENTER : AlignmentType.LEFT;
    if (cp.eyebrow) {
      coverChildren.push(
        new Paragraph({
          alignment: alignCenter,
          spacing: { before: 1400, after: 200 },
          children: [
            new TextRun({
              text: resolveSmartVariables(cp.eyebrow, baseCtx).toUpperCase(),
              bold: true,
              size: 20,
              color: accentHex,
              font: fontName,
            }),
          ],
        })
      );
    }
    coverChildren.push(
      new Paragraph({
        alignment: alignCenter,
        spacing: { before: cp.eyebrow ? 120 : 1800, after: 240 },
        children: [
          new TextRun({
            text: resolvedTitle || 'Untitled Document',
            bold: true,
            size: 58,
            color: accentHex,
            font: fontName,
          }),
        ],
      })
    );
    if (resolvedSubtitle) {
      coverChildren.push(
        new Paragraph({
          alignment: alignCenter,
          spacing: { after: 1200 },
          children: [
            new TextRun({
              text: resolvedSubtitle,
              size: 24,
              color: '64748B',
              font: fontName,
            }),
          ],
        })
      );
    }
    const metaLine = [
      resolveSmartVariables(cp.author || '', baseCtx),
      resolveSmartVariables(cp.date || '{{today}}', baseCtx),
    ]
      .filter(Boolean)
      .join('  ·  ');
    if (metaLine) {
      coverChildren.push(
        new Paragraph({
          alignment: alignCenter,
          spacing: { before: 1600 },
          children: [
            new TextRun({ text: metaLine, size: 20, color: '64748B', font: fontName }),
          ],
        })
      );
    }
  }

  // Title banner on first body page (suppressed when Cover Page is enabled & hideTitleBannerWithCover !== false)
  if (!hideBanner) {
    if (resolvedTitle.trim()) {
      bodyChildren.push(
        new Paragraph({
          heading: HeadingLevel.TITLE,
          spacing: { after: 120 },
          children: [
            new TextRun({
              text: resolvedTitle.trim(),
              bold: true,
              size: 44,
              font: fontName,
              color: accentHex,
            }),
          ],
        })
      );
    }
    if (resolvedSubtitle.trim()) {
      bodyChildren.push(
        new Paragraph({
          spacing: { after: 280 },
          children: [
            new TextRun({
              text: resolvedSubtitle.trim(),
              color: '64748B',
              font: fontName,
              size: 22,
            }),
          ],
        })
      );
    }
  }

  const parsedBlocks = parseRichHtmlToBlocks(resolvedBodyHtml);

  // Split blocks across Section Breaks so Word emits true multi-section formatting
  const sectionBlockGroups: ParsedBlock[][] = [[]];
  for (const blk of parsedBlocks) {
    if (blk.kind === 'sectionBreak') {
      sectionBlockGroups.push([]);
    } else {
      sectionBlockGroups[sectionBlockGroups.length - 1].push(blk);
    }
  }

  // Prepare optional background Watermark PNG (Image or Text mode) for Word `word/header*.xml` (`behindDoc="1"`)
  const watermarkPng = await prepareWatermarkPngForDocx({
    settings,
    pageWidthPx: Math.round(dims.width * 3.78),
    pageHeightPx: Math.round(dims.height * 3.78),
  });
  const watermarkBytes = watermarkPng ? dataUrlToUint8Array(watermarkPng.dataUrl) : null;

  const makeWatermarkParagraph = () => {
    if (!watermarkPng || !watermarkBytes) return null;
    return new Paragraph({
      spacing: { before: 0, after: 0 },
      children: [
        new ImageRun({
          type: 'png',
          data: watermarkBytes,
          transformation: {
            width: watermarkPng.widthPx,
            height: watermarkPng.heightPx,
          },
          altText: {
            name: 'FolioWatermark',
            title: watermarkPng.altLabel,
            description: watermarkPng.altLabel,
          },
          floating: {
            behindDocument: true,
            allowOverlap: true,
            horizontalPosition: {
              relative: HorizontalPositionRelativeFrom.PAGE,
              align: HorizontalPositionAlign.CENTER,
            },
            verticalPosition: {
              relative: VerticalPositionRelativeFrom.PAGE,
              align: VerticalPositionAlign.CENTER,
            },
            wrap: {
              type: TextWrappingType.NONE,
            },
          },
        }),
      ],
    });
  };

  // Detect whether Section 0 needs a clean Lead Page 1 split (`differentFirstPage` + custom Page 2 start, no Cover Page)
  const hasCover = Boolean(settings.coverPage?.enabled);
  const customPage2Start =
    !hasCover &&
    settings.differentFirstPage &&
    typeof settings.differentFirstPageStartNumber === 'number' &&
    Number.isFinite(settings.differentFirstPageStartNumber) &&
    settings.differentFirstPageStartNumber >= 1
      ? Math.floor(settings.differentFirstPageStartNumber)
      : null;

  let leadPage1Blocks: ParsedBlock[] | null = null;
  let sec0RemainderBlocks: ParsedBlock[] | null = null;
  if (customPage2Start !== null) {
    const sec0Blocks = sectionBlockGroups[0] ?? [];
    const manualPbIdx = sec0Blocks.findIndex((b) => b.kind === 'pageBreak');
    if (manualPbIdx >= 0) {
      leadPage1Blocks = sec0Blocks.slice(0, manualPbIdx);
      sec0RemainderBlocks = sec0Blocks.slice(manualPbIdx + 1);
    } else {
      const sec0Sheets = paginatedPreview.sheets.filter((s) => s.sectionIndex === 0);
      if (sec0Sheets.length > 1) {
        const p1Html = resolveHtmlTableFormulas(
          resolveSmartVariables(sec0Sheets[0].html, baseCtx, true)
        );
        const restHtml = resolveHtmlTableFormulas(
          resolveSmartVariables(sec0Sheets.slice(1).map((s) => s.html).join('\n'), baseCtx, true)
        );
        leadPage1Blocks = parseRichHtmlToBlocks(p1Html);
        sec0RemainderBlocks = parseRichHtmlToBlocks(restHtml);
      } else {
        leadPage1Blocks = sec0Blocks;
        sec0RemainderBlocks = [];
      }
    }
  }

  const sectionPlans = planDocxSections({
    settings,
    logicalSectionCount: sectionBlockGroups.length,
    hasPage2InFirstSection: Boolean(sec0RemainderBlocks && sec0RemainderBlocks.length > 0),
    hasWatermark: Boolean(watermarkPng),
  });

  const plannedChildren: DocxChild[][] = [];
  for (const plan of sectionPlans) {
    if (plan.logicalSectionIndex === 0 && customPage2Start !== null) {
      if (plan.isDifferentFirstPageLead) {
        const builtLead = await buildDocxNodes(leadPage1Blocks ?? []);
        plannedChildren.push([...bodyChildren, ...builtLead]);
      } else {
        const builtRest = await buildDocxNodes(sec0RemainderBlocks ?? []);
        plannedChildren.push(builtRest);
      }
    } else {
      const built = await buildDocxNodes(sectionBlockGroups[plan.logicalSectionIndex] ?? []);
      if (plan.logicalSectionIndex === 0) {
        plannedChildren.push([...bodyChildren, ...built]);
      } else {
        plannedChildren.push(built);
      }
    }
  }

  const buildDynamicFieldRuns = (rawTemplate: string): Array<InstanceType<typeof TextRun>> => {
    const trimmed = rawTemplate.trim();
    if (!trimmed) return [];
    const parts = trimmed.split(/(\{\{\s*(?:page|total_pages|roman|ROMAN)\s*\}\})/gi);
    const runs: Array<InstanceType<typeof TextRun>> = [];
    for (const part of parts) {
      if (!part) continue;
      if (/^\{\{\s*(?:page|roman|ROMAN)\s*\}\}$/i.test(part)) {
        runs.push(
          new TextRun({ children: [PageNumber.CURRENT], size: 17, color: '64748B', font: fontName })
        );
      } else if (/^\{\{\s*total_pages\s*\}\}$/i.test(part)) {
        runs.push(
          new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 17, color: '64748B', font: fontName })
        );
      } else {
        const resolvedPart = resolveSmartVariables(part, baseCtx);
        if (resolvedPart) {
          runs.push(new TextRun({ text: resolvedPart, size: 17, color: '64748B', font: fontName }));
        }
      }
    }
    return runs;
  };

  const buildPageNumberFieldRuns = (
    fmt: PageNumberFormat,
    customPattern?: string
  ): Array<InstanceType<typeof TextRun>> => {
    const mk = (text: string) => new TextRun({ text, size: 17, color: '64748B', font: fontName });
    const cur = () => new TextRun({ children: [PageNumber.CURRENT], size: 17, color: '64748B', font: fontName });
    const tot = () => new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 17, color: '64748B', font: fontName });

    switch (fmt) {
      case 'x_slash_y':
        return [cur(), mk(' / '), tot()];
      case 'number':
      case 'roman_lower':
      case 'roman_upper':
      case 'alpha_upper':
        return [cur()];
      case 'custom':
        return buildDynamicFieldRuns(customPattern || '— {{page}} —');
      case 'page_x_of_y':
      default:
        return [mk('Page '), cur(), mk(' of '), tot()];
    }
  };

  const mapDocxPageNumberFormat = (fmt?: PageNumberFormat) => {
    if (fmt === 'roman_lower') return NumberFormat.LOWER_ROMAN;
    if (fmt === 'roman_upper') return NumberFormat.UPPER_ROMAN;
    if (fmt === 'alpha_upper') return NumberFormat.UPPER_LETTER;
    return NumberFormat.DECIMAL;
  };

  const makeThreeZoneTable = (
    leftRuns: Array<InstanceType<typeof TextRun>>,
    centerRuns: Array<InstanceType<typeof TextRun>>,
    rightRuns: Array<InstanceType<typeof TextRun>>
  ) => {
    const hasCenter = centerRuns.length > 0;
    const cells = hasCenter
      ? [
          new TableCell({
            width: { size: 34, type: WidthType.PERCENTAGE },
            children: [new Paragraph({ alignment: AlignmentType.LEFT, children: leftRuns })],
          }),
          new TableCell({
            width: { size: 32, type: WidthType.PERCENTAGE },
            children: [new Paragraph({ alignment: AlignmentType.CENTER, children: centerRuns })],
          }),
          new TableCell({
            width: { size: 34, type: WidthType.PERCENTAGE },
            children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: rightRuns })],
          }),
        ]
      : [
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            children: [new Paragraph({ alignment: AlignmentType.LEFT, children: leftRuns })],
          }),
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: rightRuns })],
          }),
        ];
    return new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: noBorders,
      rows: [new TableRow({ children: cells })],
    });
  };

  const makeEmptyHeader = () =>
    new Header({
      children: [new Paragraph({ children: [] })],
    });

  const makeEmptyFooter = () =>
    new Footer({
      children: [new Paragraph({ children: [] })],
    });

  const makeWatermarkOnlyHeader = () => {
    const wmPara = makeWatermarkParagraph();
    return new Header({
      children: wmPara ? [wmPara] : [new Paragraph({ children: [] })],
    });
  };

  const makeHeader = (secSettings: PageSettings, includeWatermark: boolean) => {
    const headerChildren: DocxChild[] = [];
    if (includeWatermark) {
      const wmPara = makeWatermarkParagraph();
      if (wmPara) headerChildren.push(wmPara);
    }
    headerChildren.push(
      makeThreeZoneTable(
        buildDynamicFieldRuns(secSettings.header.left),
        buildDynamicFieldRuns(secSettings.header.center),
        buildDynamicFieldRuns(secSettings.header.right)
      )
    );
    return new Header({ children: headerChildren });
  };

  const makeFooter = (secSettings: PageSettings) => {
    const leftRuns = buildDynamicFieldRuns(secSettings.footer.left);
    const centerRuns = buildDynamicFieldRuns(secSettings.footer.center);
    const rightRuns = buildDynamicFieldRuns(secSettings.footer.right);

    if (secSettings.showPageNumbers) {
      const pos = secSettings.pageNumberPosition ?? 'center';
      const numRuns = buildPageNumberFieldRuns(
        secSettings.pageNumberFormat ?? 'page_x_of_y',
        secSettings.pageNumberCustomPattern
      );
      const target = pos === 'left' ? leftRuns : pos === 'right' ? rightRuns : centerRuns;
      if (target.length > 0) {
        target.push(new TextRun({ text: ' · ', size: 17, color: '64748B', font: fontName }));
      }
      target.push(...numRuns);
    }

    return new Footer({
      children: [makeThreeZoneTable(leftRuns, centerRuns, rightRuns)],
    });
  };

  const basePageSizeAndMargins = {
    size: {
      width: mmToTwip(dims.width),
      height: mmToTwip(dims.height),
      orientation:
        settings.orientation === 'landscape'
          ? PageOrientation.LANDSCAPE
          : PageOrientation.PORTRAIT,
    },
    margin: {
      top: mmToTwip(margins.top),
      right: mmToTwip(margins.right),
      bottom: mmToTwip(margins.bottom),
      left: mmToTwip(margins.left),
    },
  };

  const hideWmOnP1 = Boolean(watermarkPng && settings.watermark?.hideOnFirstPage);
  const sections = [];

  if (hasCover) {
    sections.push({
      properties: {
        page: basePageSizeAndMargins,
      },
      headers: {
        default: watermarkPng && !hideWmOnP1 ? makeWatermarkOnlyHeader() : makeEmptyHeader(),
      },
      footers: {
        default: makeEmptyFooter(),
      },
      children: coverChildren.length > 0 ? coverChildren : [new Paragraph({ children: [] })],
    });
  }

  sectionPlans.forEach((plan, idx) => {
    const effSettings = resolveSectionPageSettings(settings, plan.logicalSectionIndex);
    const secChildren = plannedChildren[idx] ?? [];
    const isSubsequentSection = sections.length > 0;

    const sectionHeaders = plan.suppressChrome
      ? {
          default: plan.includeWatermarkOnDefaultHeader
            ? makeWatermarkOnlyHeader()
            : makeEmptyHeader(),
        }
      : plan.titlePage
      ? {
          default: makeHeader(effSettings, plan.includeWatermarkOnDefaultHeader),
          first: plan.includeWatermarkOnFirstHeader
            ? makeWatermarkOnlyHeader()
            : makeEmptyHeader(),
        }
      : {
          default: makeHeader(effSettings, plan.includeWatermarkOnDefaultHeader),
        };

    const sectionFooters = plan.suppressChrome
      ? { default: makeEmptyFooter() }
      : plan.titlePage
      ? { default: makeFooter(effSettings), first: makeEmptyFooter() }
      : { default: makeFooter(effSettings) };

    sections.push({
      properties: {
        ...(isSubsequentSection ? { type: SectionType.NEXT_PAGE } : {}),
        titlePage: plan.titlePage,
        page: {
          ...basePageSizeAndMargins,
          pageNumbers: {
            ...(typeof plan.pageNumberStart === 'number' && plan.pageNumberStart >= 1
              ? { start: plan.pageNumberStart }
              : {}),
            formatType: mapDocxPageNumberFormat(plan.pageNumberFormat),
          },
        },
      },
      headers: sectionHeaders,
      footers: sectionFooters,
      children: secChildren.length > 0 ? secChildren : [new Paragraph({ children: [] })],
    });
  });

  const wordDoc = new Document({ sections });

  const blob = await Packer.toBlob(wordDoc);
  const filename = sanitizeFilename(resolvedTitle || doc.title || 'document', 'docx');
  triggerDownload(blob, filename);
  return filename;
}

export async function exportDocument(
  doc: StudioDocument,
  format: ExportFormat
): Promise<string> {
  const resolvedTitle = resolveSmartVariables(doc.title, buildDocVariableContext(doc, 1, 1));
  switch (format) {
    case 'pdf':
      return exportAsPdf(doc);
    case 'docx':
      return exportAsDocx(doc);
    case 'markdown': {
      const md = serializeDocToMarkdown(doc);
      const filename = sanitizeFilename(resolvedTitle || doc.title, 'md');
      triggerDownload(new Blob([md], { type: 'text/markdown;charset=utf-8' }), filename);
      return filename;
    }
    case 'html': {
      const html = await buildHydratedStandaloneHtml(doc);
      const filename = sanitizeFilename(resolvedTitle || doc.title, 'html');
      triggerDownload(new Blob([html], { type: 'text/html;charset=utf-8' }), filename);
      return filename;
    }
    case 'txt': {
      const txt = serializeDocToPlainText(doc);
      const filename = sanitizeFilename(resolvedTitle || doc.title, 'txt');
      triggerDownload(new Blob([txt], { type: 'text/plain;charset=utf-8' }), filename);
      return filename;
    }
    case 'png': {
      const { exportDocumentAsPng } = await import('./pngExporter');
      return exportDocumentAsPng(doc);
    }
  }
}
