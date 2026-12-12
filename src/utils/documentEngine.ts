import type {
  AccentTone,
  CoverPageSettings,
  CustomMarginsMm,
  DocumentComment,
  LegacyDocumentBlock,
  OutlineHeading,
  PageMarginPreset,
  PageNumberFormat,
  PageNumberPosition,
  PageSettings,
  PaperSize,
  RunningZones,
  SectionPageSettings,
  StudioDocument,
  WatermarkSettings,
} from '../types/document';
import {
  buildDocVariableContext,
  resolveSmartVariables,
  type SmartVariableContext,
} from './smartVariables';
import { evaluateTableMatrix } from './tableFormulas';

export interface InlineRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  code?: boolean;
}

export interface DocumentStats {
  words: number;
  characters: number;
  estimatedPages: number;
  readingMinutes: number;
}

export interface PaperDimensionsMm {
  width: number;
  height: number;
  label: string;
}

export const ACCENT_PRESETS: Record<
  AccentTone,
  { hex: string; label: string; softBg: string }
> = {
  charcoal: { hex: '#18181B', label: 'Charcoal', softBg: '#F4F4F5' },
  cobalt: { hex: '#1D4ED8', label: 'Cobalt', softBg: '#EFF6FF' },
  forest: { hex: '#15803D', label: 'Forest', softBg: '#F0FDF4' },
  burgundy: { hex: '#9F1239', label: 'Burgundy', softBg: '#FFF1F2' },
  indigo: { hex: '#4338CA', label: 'Indigo', softBg: '#EEF2FF' },
  teal: { hex: '#0F766E', label: 'Teal', softBg: '#F0FDFA' },
  amber: { hex: '#B45309', label: 'Amber', softBg: '#FFFBEB' },
  plum: { hex: '#7E22CE', label: 'Plum', softBg: '#FAF5FF' },
};

export const MARGIN_PRESETS_MM: Record<
  Exclude<PageMarginPreset, 'custom'>,
  { value: number; label: string }
> = {
  compact: { value: 14, label: 'Compact (14 mm)' },
  standard: { value: 22, label: 'Standard (22 mm)' },
  wide: { value: 30, label: 'Wide (30 mm)' },
};

export function resolveAccentHex(settings: PageSettings): string {
  if (settings.customAccentHex && /^#[0-9a-fA-F]{6}$/.test(settings.customAccentHex)) {
    return settings.customAccentHex;
  }
  return ACCENT_PRESETS[settings.accent]?.hex ?? '#1D4ED8';
}

function parseHexRgb(hex: string): [number, number, number] | null {
  const m = /^#([0-9a-fA-F]{6})$/.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function relativeLuminance(r: number, g: number, b: number): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/**
 * Resolves the effective CSS accent color for rendered paper surfaces.
 * In Night Paper dark mode (`#1B1E26`), automatically adapts low-luminance inks
 * (such as Charcoal `#18181B`) to crisp light-contrast tones so headings remain legible.
 */
export function resolvePaperAccentHex(settings: PageSettings, isNightPaper: boolean): string {
  const baseHex = resolveAccentHex(settings);
  if (!isNightPaper) return baseHex;

  const rgb = parseHexRgb(baseHex);
  if (!rgb) return '#93C5FD';
  const [r, g, b] = rgb;
  if (relativeLuminance(r, g, b) >= 0.35) {
    return baseHex;
  }

  // Near-achromatic dark inks (e.g. Charcoal #18181B) adapt to crisp slate-200
  const chroma = Math.max(r, g, b) - Math.min(r, g, b);
  if (chroma < 24) {
    return '#E2E8F0';
  }

  // Lift chromatic dark accents toward white while preserving their hue identity
  const lift = (channel: number) => Math.min(255, Math.round(channel + (255 - channel) * 0.54));
  const toHex = (n: number) => n.toString(16).padStart(2, '0');
  return `#${toHex(lift(r))}${toHex(lift(g))}${toHex(lift(b))}`.toUpperCase();
}

export function resolveMarginsMm(settings: PageSettings): CustomMarginsMm {
  if (settings.margins === 'custom') {
    const clamp = (n: number) => Math.max(8, Math.min(60, Number.isFinite(n) ? n : 22));
    return {
      top: clamp(settings.customMargins?.top ?? 22),
      right: clamp(settings.customMargins?.right ?? 22),
      bottom: clamp(settings.customMargins?.bottom ?? 22),
      left: clamp(settings.customMargins?.left ?? 22),
    };
  }
  const value = MARGIN_PRESETS_MM[settings.margins]?.value ?? 22;
  return { top: value, right: value, bottom: value, left: value };
}

export function getPaperDimensionsMm(
  size: PaperSize,
  orientation: 'portrait' | 'landscape'
): PaperDimensionsMm {
  const base: Record<PaperSize, { width: number; height: number; label: string }> = {
    a4: { width: 210, height: 297, label: 'A4' },
    letter: { width: 215.9, height: 279.4, label: 'US Letter' },
    legal: { width: 215.9, height: 355.6, label: 'US Legal' },
  };
  const dims = base[size] ?? base.a4;
  if (orientation === 'landscape') {
    return { width: dims.height, height: dims.width, label: dims.label };
  }
  return dims;
}

export function sanitizeFilename(rawTitle: string, extension: string): string {
  const cleaned = rawTitle
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s-_]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  const base = cleaned.length > 0 ? cleaned.slice(0, 64) : 'untitled-document';
  return `${base}.${extension.replace(/^\./, '')}`;
}

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

export function parseInlineMarkdown(text: string): InlineRun[] {
  if (!text) return [];
  const runs: InlineRun[] = [];
  const tokenRegex = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      runs.push({ text: text.slice(lastIndex, match.index) });
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      runs.push({ text: token.slice(2, -2), bold: true });
    } else if (token.startsWith('*') && token.endsWith('*')) {
      runs.push({ text: token.slice(1, -1), italic: true });
    } else if (token.startsWith('`') && token.endsWith('`')) {
      runs.push({ text: token.slice(1, -1), code: true });
    }
    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    runs.push({ text: text.slice(lastIndex) });
  }
  return runs;
}

export function renderInlineMarkdownToHtml(text: string): string {
  return parseInlineMarkdown(text)
    .map((run) => {
      const safe = escapeHtml(run.text).replace(/\n/g, '<br />');
      if (run.bold) return `<strong>${safe}</strong>`;
      if (run.italic) return `<em>${safe}</em>`;
      if (run.code) return `<code>${safe}</code>`;
      return safe;
    })
    .join('');
}

/**
 * Converts legacy v1 block arrays into canonical TipTap-compatible rich HTML.
 */
export function blocksToRichHtml(blocks: LegacyDocumentBlock[]): string {
  if (!blocks || blocks.length === 0) {
    return '<p></p>';
  }

  const parts: string[] = [];
  for (const block of blocks) {
    switch (block.type) {
      case 'h1':
        parts.push(`<h1>${renderInlineMarkdownToHtml(block.content)}</h1>`);
        break;
      case 'h2':
        parts.push(`<h2>${renderInlineMarkdownToHtml(block.content)}</h2>`);
        break;
      case 'h3':
        parts.push(`<h3>${renderInlineMarkdownToHtml(block.content)}</h3>`);
        break;
      case 'paragraph':
        parts.push(`<p>${renderInlineMarkdownToHtml(block.content)}</p>`);
        break;
      case 'quote':
        parts.push(`<blockquote><p>${renderInlineMarkdownToHtml(block.content)}</p></blockquote>`);
        break;
      case 'bulletList': {
        const items = (block.items ?? [])
          .map((item) => `<li><p>${renderInlineMarkdownToHtml(item)}</p></li>`)
          .join('');
        parts.push(`<ul>${items}</ul>`);
        break;
      }
      case 'numberedList': {
        const items = (block.items ?? [])
          .map((item) => `<li><p>${renderInlineMarkdownToHtml(item)}</p></li>`)
          .join('');
        parts.push(`<ol>${items}</ol>`);
        break;
      }
      case 'checklist': {
        const items = (block.checklist ?? [])
          .map(
            (item) =>
              `<li data-type="taskItem" data-checked="${item.checked ? 'true' : 'false'}"><label><input type="checkbox"${
                item.checked ? ' checked="checked"' : ''
              } /><span></span></label><div><p>${renderInlineMarkdownToHtml(item.text)}</p></div></li>`
          )
          .join('');
        parts.push(`<ul data-type="taskList">${items}</ul>`);
        break;
      }
      case 'table': {
        if (block.table && block.table.headers.length > 0) {
          const headCells = block.table.headers
            .map((h) => `<th><p>${renderInlineMarkdownToHtml(h)}</p></th>`)
            .join('');
          const bodyRows = block.table.rows
            .map(
              (row) =>
                `<tr>${block.table!.headers
                  .map((_, idx) => `<td><p>${renderInlineMarkdownToHtml(row[idx] ?? '')}</p></td>`)
                  .join('')}</tr>`
            )
            .join('');
          parts.push(`<table><tbody><tr>${headCells}</tr>${bodyRows}</tbody></table>`);
        }
        break;
      }
      case 'divider':
        parts.push('<hr />');
        break;
      case 'pageBreak':
        parts.push('<div data-type="page-break" class="folio-page-break"><span>Page Break</span></div>');
        break;
    }
  }

  return parts.join('') || '<p></p>';
}

/**
 * Safely migrates a legacy v1 StudioDocument (from localStorage) into the Phase 1 schema.
 */
export function migrateLegacyDocument(raw: Record<string, unknown>): StudioDocument {
  const now = new Date().toISOString();
  const legacySettings = (raw.settings ?? {}) as Record<string, unknown>;
  const marginPreset = (legacySettings.margins as PageMarginPreset) ?? 'standard';
  const marginFallback =
    marginPreset === 'compact' ? 14 : marginPreset === 'wide' ? 30 : 22;

  const headerObj = legacySettings.header as { left?: string; center?: string; right?: string } | undefined;
  const footerObj = legacySettings.footer as { left?: string; center?: string; right?: string } | undefined;

  const rawCover = (legacySettings.coverPage ?? {}) as Partial<CoverPageSettings>;
  const rawWatermark = (legacySettings.watermark ?? {}) as Partial<WatermarkSettings>;

  const settings: PageSettings = {
    paperSize: (legacySettings.paperSize as PaperSize) || 'a4',
    orientation: (legacySettings.orientation as 'portrait' | 'landscape') || 'portrait',
    margins: marginPreset,
    customMargins: (legacySettings.customMargins as CustomMarginsMm) ?? {
      top: marginFallback,
      right: marginFallback,
      bottom: marginFallback,
      left: marginFallback,
    },
    firstLineIndentMm:
      typeof legacySettings.firstLineIndentMm === 'number'
        ? Math.max(0, Math.min(30, legacySettings.firstLineIndentMm))
        : 0,
    fontTheme: (legacySettings.fontTheme as PageSettings['fontTheme']) || 'modern',
    lineHeight: typeof legacySettings.lineHeight === 'number' ? legacySettings.lineHeight : 1.65,
    accent: (legacySettings.accent as AccentTone) || 'cobalt',
    customAccentHex:
      typeof legacySettings.customAccentHex === 'string'
        ? legacySettings.customAccentHex
        : undefined,
    stylePreset:
      typeof legacySettings.stylePreset === 'string'
        ? (legacySettings.stylePreset as PageSettings['stylePreset'])
        : undefined,
    showPageNumbers:
      typeof legacySettings.showPageNumbers === 'boolean'
        ? legacySettings.showPageNumbers
        : true,
    pageNumberPosition:
      legacySettings.pageNumberPosition === 'left' ||
      legacySettings.pageNumberPosition === 'center' ||
      legacySettings.pageNumberPosition === 'right'
        ? (legacySettings.pageNumberPosition as PageNumberPosition)
        : 'center',
    pageNumberFormat:
      legacySettings.pageNumberFormat === 'page_x_of_y' ||
      legacySettings.pageNumberFormat === 'x_slash_y' ||
      legacySettings.pageNumberFormat === 'number' ||
      legacySettings.pageNumberFormat === 'roman_lower' ||
      legacySettings.pageNumberFormat === 'roman_upper' ||
      legacySettings.pageNumberFormat === 'alpha_upper' ||
      legacySettings.pageNumberFormat === 'custom'
        ? (legacySettings.pageNumberFormat as PageNumberFormat)
        : 'page_x_of_y',
    pageNumberCustomPattern:
      typeof legacySettings.pageNumberCustomPattern === 'string'
        ? legacySettings.pageNumberCustomPattern
        : '— {{page}} —',
    excludeCoverFromPageNumbers:
      typeof legacySettings.excludeCoverFromPageNumbers === 'boolean'
        ? legacySettings.excludeCoverFromPageNumbers
        : true,
    breakBeforeH1:
      typeof legacySettings.breakBeforeH1 === 'boolean'
        ? legacySettings.breakBeforeH1
        : false,
    differentFirstPage:
      typeof legacySettings.differentFirstPage === 'boolean'
        ? legacySettings.differentFirstPage
        : false,
    differentFirstPageStartNumber:
      typeof legacySettings.differentFirstPageStartNumber === 'number' &&
      Number.isFinite(legacySettings.differentFirstPageStartNumber) &&
      legacySettings.differentFirstPageStartNumber >= 1
        ? Math.floor(legacySettings.differentFirstPageStartNumber)
        : null,
    sectionSettings:
      legacySettings.sectionSettings &&
      typeof legacySettings.sectionSettings === 'object' &&
      !Array.isArray(legacySettings.sectionSettings)
        ? (legacySettings.sectionSettings as Record<number, SectionPageSettings>)
        : undefined,
    header: headerObj
      ? {
          left: headerObj.left ?? '',
          center: headerObj.center ?? '',
          right: headerObj.right ?? '',
        }
      : {
          left: typeof legacySettings.headerText === 'string' ? legacySettings.headerText : '',
          center: '',
          right: '',
        },
    footer: footerObj
      ? {
          left: footerObj.left ?? '',
          center: footerObj.center ?? '',
          right: footerObj.right ?? '',
        }
      : {
          left: typeof legacySettings.footerText === 'string' ? legacySettings.footerText : '',
          center: '',
          right: '',
        },
    coverPage: {
      enabled: Boolean(rawCover.enabled),
      layout: rawCover.layout === 'split' || rawCover.layout === 'editorial' ? rawCover.layout : 'executive',
      eyebrow: typeof rawCover.eyebrow === 'string' ? rawCover.eyebrow : 'Executive Document',
      author: typeof rawCover.author === 'string' ? rawCover.author : 'Folio Press Studio',
      date: typeof rawCover.date === 'string' ? rawCover.date : '{{today}}',
      hideTitleBannerWithCover:
        typeof rawCover.hideTitleBannerWithCover === 'boolean'
          ? rawCover.hideTitleBannerWithCover
          : true,
    },
    watermark: {
      mode: rawWatermark.mode === 'image' ? 'image' : 'text',
      preset:
        rawWatermark.preset === 'CONFIDENTIAL' ||
        rawWatermark.preset === 'DRAFT' ||
        rawWatermark.preset === 'APPROVED' ||
        rawWatermark.preset === 'SAMPLE' ||
        rawWatermark.preset === 'custom'
          ? rawWatermark.preset
          : 'none',
      customText: typeof rawWatermark.customText === 'string' ? rawWatermark.customText : 'CONFIDENTIAL',
      opacity:
        typeof rawWatermark.opacity === 'number'
          ? Math.max(0.04, Math.min(0.5, rawWatermark.opacity))
          : 0.12,
      color: typeof rawWatermark.color === 'string' ? rawWatermark.color : '#64748B',
      imageDataUrl: typeof rawWatermark.imageDataUrl === 'string' ? rawWatermark.imageDataUrl : '',
      imageScalePct:
        typeof rawWatermark.imageScalePct === 'number'
          ? Math.max(25, Math.min(95, Math.round(rawWatermark.imageScalePct)))
          : 55,
      imageWashout:
        typeof rawWatermark.imageWashout === 'boolean' ? rawWatermark.imageWashout : true,
      hideOnFirstPage: Boolean(rawWatermark.hideOnFirstPage),
    },
  };

  const contentHtml =
    typeof raw.contentHtml === 'string'
      ? raw.contentHtml
      : Array.isArray(raw.blocks)
      ? blocksToRichHtml(raw.blocks as LegacyDocumentBlock[])
      : '<p></p>';

  const rawVars = raw.variables;
  const variables: Record<string, string> = {};
  if (rawVars && typeof rawVars === 'object' && !Array.isArray(rawVars)) {
    for (const [k, v] of Object.entries(rawVars as Record<string, unknown>)) {
      if (typeof v === 'string') variables[k] = v;
    }
  }

  const rawComments = Array.isArray(raw.comments) ? raw.comments : [];
  const comments: DocumentComment[] = rawComments
    .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
    .map((c) => ({
      id: typeof c.id === 'string' ? c.id : `cmt-${Math.random().toString(36).slice(2, 8)}`,
      anchorText: typeof c.anchorText === 'string' ? c.anchorText : '',
      author: typeof c.author === 'string' ? c.author : 'You',
      body: typeof c.body === 'string' ? c.body : '',
      createdAt: typeof c.createdAt === 'string' ? c.createdAt : now,
      resolved: Boolean(c.resolved),
      replies: Array.isArray(c.replies)
        ? c.replies
            .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
            .map((r) => ({
              id: typeof r.id === 'string' ? r.id : `rep-${Math.random().toString(36).slice(2, 8)}`,
              author: typeof r.author === 'string' ? r.author : 'You',
              body: typeof r.body === 'string' ? r.body : '',
              createdAt: typeof r.createdAt === 'string' ? r.createdAt : now,
            }))
        : [],
    }));

  return {
    id: typeof raw.id === 'string' ? raw.id : `doc-${Date.now().toString(36)}`,
    title: typeof raw.title === 'string' ? raw.title : 'Untitled Document',
    subtitle: typeof raw.subtitle === 'string' ? raw.subtitle : '',
    category: typeof raw.category === 'string' ? raw.category : 'General',
    folderId: typeof raw.folderId === 'string' ? raw.folderId : null,
    starred: Boolean(raw.starred),
    trashedAt: typeof raw.trashedAt === 'string' ? raw.trashedAt : null,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : (typeof raw.updatedAt === 'string' ? raw.updatedAt : now),
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : now,
    settings,
    variables,
    comments,
    contentHtml,
  };
}

export function resolveWatermarkText(settings: PageSettings): string {
  const wm = settings.watermark;
  if (!wm || wm.mode === 'image' || wm.preset === 'none') return '';
  if (wm.preset === 'custom') return wm.customText.trim();
  return wm.preset;
}

export interface ResolvedImageWatermark {
  dataUrl: string;
  scalePct: number;
  opacity: number;
  washout: boolean;
  hideOnFirstPage: boolean;
}

export function resolveWatermarkImage(settings: PageSettings): ResolvedImageWatermark | null {
  const wm = settings.watermark;
  if (!wm || wm.mode !== 'image' || !wm.imageDataUrl) return null;
  return {
    dataUrl: wm.imageDataUrl,
    scalePct: Math.max(25, Math.min(95, Number(wm.imageScalePct) || 55)),
    opacity: Math.max(0.05, Math.min(0.5, Number(wm.opacity) || 0.12)),
    washout: wm.imageWashout !== false,
    hideOnFirstPage: Boolean(wm.hideOnFirstPage),
  };
}

export function countSectionsInHtml(html: string): number {
  if (!html) return 1;
  const matches = html.match(/<div[^>]*data-type="section-break"[^>]*>/gi);
  return 1 + (matches ? matches.length : 0);
}

/**
 * Evaluates all `=...` formulas inside HTML `<table>` elements for preview & export.
 * Works identically in Node (unit tests) and browser environments.
 */
export function resolveHtmlTableFormulas(html: string): string {
  if (!html || !html.includes('<table') || !html.includes('=')) return html;

  return html.replace(/<table[\s\S]*?<\/table>/gi, (tableHtml) => {
    const rowMatches = Array.from(tableHtml.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi));
    if (rowMatches.length === 0) return tableHtml;

    const matrix: string[][] = [];
    const cellRegex = /<(th|td)([^>]*)>([\s\S]*?)<\/\1>/gi;

    for (const rowMatch of rowMatches) {
      const cells = Array.from(rowMatch[1].matchAll(cellRegex));
      matrix.push(
        cells.map((c) => decodeHtmlEntities(c[3].replace(/<[^>]+>/g, '')).trim())
      );
    }

    const evaluated = evaluateTableMatrix(matrix);
    let rIdx = 0;

    return tableHtml.replace(/<tr([^>]*)>([\s\S]*?)<\/tr>/gi, (_trFull, trAttrs: string, trInner: string) => {
      const currentRow = rIdx++;
      let cIdx = 0;
      const updatedInner = trInner.replace(
        /<(th|td)([^>]*)>([\s\S]*?)<\/\1>/gi,
        (cellFull, tag: string, attrs: string, inner: string) => {
          const currentCol = cIdx++;
          const res = evaluated[currentRow]?.[currentCol];
          if (!res || !res.isFormula) return cellFull;
          return `<${tag}${attrs} data-formula="${escapeHtml(res.raw)}"><p>${escapeHtml(res.formatted)}</p></${tag}>`;
        }
      );
      return `<tr${trAttrs}>${updatedInner}</tr>`;
    });
  });
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

export function extractPlainTextFromHtml(html: string): string {
  if (!html) return '';
  const withBreaks = html
    .replace(/<div[^>]*data-type="(?:page-break|section-break)"[^>]*>[\s\S]*?<\/div>/gi, '\n\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h1|h2|h3|h4|li|tr|blockquote)>/gi, '\n')
    .replace(/<\/(td|th)>/gi, ' | ');
  const stripped = withBreaks.replace(/<[^>]+>/g, '');
  return decodeHtmlEntities(stripped)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function splitHtmlByPageBreaks(html: string): string[] {
  if (!html || !html.trim()) return ['<p></p>'];
  const segments = html.split(
    /<div[^>]*data-type="(?:page-break|section-break)"[^>]*>[\s\S]*?<\/div>/gi
  );
  return segments.map((seg) => seg.trim() || '<p></p>');
}

/**
 * Converts a positive integer into Roman numerals (e.g., 4 -> "iv" or "IV").
 */
export function toRomanNumeral(num: number, uppercase = false): string {
  const safe = Math.max(1, Math.min(3999, Math.floor(num)));
  const table: Array<[number, string]> = [
    [1000, 'm'],
    [900, 'cm'],
    [500, 'd'],
    [400, 'cd'],
    [100, 'c'],
    [90, 'xc'],
    [50, 'l'],
    [40, 'xl'],
    [10, 'x'],
    [9, 'ix'],
    [5, 'v'],
    [4, 'iv'],
    [1, 'i'],
  ];
  let rem = safe;
  let out = '';
  for (const [val, sym] of table) {
    while (rem >= val) {
      out += sym;
      rem -= val;
    }
  }
  return uppercase ? out.toUpperCase() : out;
}

/**
 * Converts a positive integer into alphabetic labels (1 -> A, 26 -> Z, 27 -> AA).
 */
export function toAlphaLabel(num: number): string {
  let n = Math.max(1, Math.floor(num));
  let out = '';
  while (n > 0) {
    n -= 1;
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26);
  }
  return out;
}

/**
 * Formats a page number label according to PageSettings (`pageNumberFormat` & `pageNumberCustomPattern`).
 */
export function formatPageNumberLabel(
  pageNum: number,
  totalPages: number,
  settings: PageSettings
): string {
  const safePage = Math.max(1, Math.floor(pageNum));
  const safeTotal = Math.max(safePage, Math.floor(totalPages));
  const fmt = settings.pageNumberFormat ?? 'page_x_of_y';

  switch (fmt) {
    case 'x_slash_y':
      return `${safePage} / ${safeTotal}`;
    case 'number':
      return String(safePage);
    case 'roman_lower':
      return toRomanNumeral(safePage, false);
    case 'roman_upper':
      return toRomanNumeral(safePage, true);
    case 'alpha_upper':
      return toAlphaLabel(safePage);
    case 'custom': {
      const pattern = (settings.pageNumberCustomPattern || '— {{page}} —').trim();
      return pattern
        .replace(/\{\{\s*page\s*\}\}/gi, String(safePage))
        .replace(/\{\{\s*total_pages\s*\}\}/gi, String(safeTotal))
        .replace(/\{\{\s*roman\s*\}\}/gi, toRomanNumeral(safePage, false))
        .replace(/\{\{\s*ROMAN\s*\}\}/g, toRomanNumeral(safePage, true));
    }
    case 'page_x_of_y':
    default:
      return `Page ${safePage} of ${safeTotal}`;
  }
}

/**
 * Formats a single page reference for Table of Contents entries (matches Roman/Alpha or decimal).
 */
export function formatTocPageNumber(pageNum: number, settings: PageSettings): string {
  const safePage = Math.max(1, Math.floor(pageNum));
  const fmt = settings.pageNumberFormat ?? 'page_x_of_y';
  if (fmt === 'roman_lower') return toRomanNumeral(safePage, false);
  if (fmt === 'roman_upper') return toRomanNumeral(safePage, true);
  if (fmt === 'alpha_upper') return toAlphaLabel(safePage);
  return String(safePage);
}

/**
 * Resolves the 3 running footer zones with smart variables AND places the formatted
 * page number cleanly in the configured zone (`left` | `center` | `right`).
 */
export function composeRunningFooterZones(
  settings: PageSettings,
  displayPage: number,
  displayTotal: number,
  ctx: SmartVariableContext
): RunningZones {
  const pageCtx: SmartVariableContext = {
    ...ctx,
    page: displayPage,
    totalPages: displayTotal,
  };
  const zones: RunningZones = {
    left: resolveSmartVariables(settings.footer.left, pageCtx).trim(),
    center: resolveSmartVariables(settings.footer.center, pageCtx).trim(),
    right: resolveSmartVariables(settings.footer.right, pageCtx).trim(),
  };

  if (settings.showPageNumbers) {
    const pos: PageNumberPosition = settings.pageNumberPosition ?? 'center';
    const label = formatPageNumberLabel(displayPage, displayTotal, settings);
    const existing = zones[pos];
    zones[pos] = existing ? `${existing} · ${label}` : label;
  }

  return zones;
}

/**
 * Merges consecutive text tokens that share the exact same styling into contiguous strings.
 * Prevents PDF engines (jsPDF) from collapsing spaces when drawing word-by-word in bold/serif fonts.
 */
export function mergeStyledTextRuns<T extends { text: string }>(
  tokens: T[],
  isSameStyle: (a: T, b: T) => boolean
): T[] {
  if (tokens.length <= 1) return tokens.slice();
  const merged: T[] = [];
  for (const tok of tokens) {
    if (!tok.text) continue;
    const prev = merged[merged.length - 1];
    if (prev && isSameStyle(prev, tok)) {
      merged[merged.length - 1] = { ...prev, text: prev.text + tok.text };
    } else {
      merged.push({ ...tok });
    }
  }
  return merged;
}

/**
 * Normalizes HTML produced by Mammoth `.docx` import:
 * - Preserves soft line breaks (`<br>` -> `<br />`)
 * - Prevents adjacent inline/block text nodes from concatenating without whitespace
 * - Cleans redundant empty spans while retaining bold/italic/heading/table structure.
 */
export function normalizeImportedDocxHtml(html: string): string {
  if (!html) return '<p></p>';
  let out = html
    .replace(/\r\n/g, '\n')
    .replace(/<br\s*\/?>/gi, '<br />')
    // Ensure a space if an inline closing tag touches an alphanumeric word or opening tag without whitespace
    .replace(/(<\/(?:strong|em|b|i|u|code|a|span)>)([A-Za-z0-9])/g, '$1 $2')
    .replace(/([A-Za-z0-9])(<(?:strong|em|b|i|u|code|a)\b[^>]*>)/g, (m, ch: string, tag: string) => {
      // Do not break mid-word formatting like `un<strong>known</strong>` if preceded by hyphen/punctuation,
      // only guard when a sentence-ending punctuation or camel boundary is smashed.
      return /[.:;!?]/.test(ch) ? `${ch} ${tag}` : m;
    })
    // Guard against Mammoth emitting soft-break newlines inside <p> as raw `\n`
    .replace(/<(p|li|td|th)([^>]*)>([\s\S]*?)<\/\1>/gi, (_full, tag: string, attrs: string, inner: string) => {
      const normalizedInner = inner
        .replace(/\n{2,}/g, '<br /><br />')
        .replace(/\n/g, '<br />');
      return `<${tag}${attrs}>${normalizedInner}</${tag}>`;
    });

  // Remove empty wrapper paragraphs created solely around breaks when redundant
  out = out.trim();
  return out || '<p></p>';
}

/**
 * Extracts top-level HTML block elements cleanly in both Node.js and browser environments.
 */
function extractTopLevelHtmlBlocks(html: string): string[] {
  const trimmed = html.trim();
  if (!trimmed) return [];

  const blocks: string[] = [];
  const voidTags = new Set(['hr', 'br', 'img', 'input', 'meta', 'link']);
  let i = 0;
  const len = trimmed.length;

  while (i < len) {
    while (i < len && /\s/.test(trimmed[i])) i += 1;
    if (i >= len) break;

    if (trimmed[i] !== '<') {
      const nextTag = trimmed.indexOf('<', i);
      const text = (nextTag === -1 ? trimmed.slice(i) : trimmed.slice(i, nextTag)).trim();
      if (text) blocks.push(`<p>${text}</p>`);
      i = nextTag === -1 ? len : nextTag;
      continue;
    }

    // HTML comment
    if (trimmed.startsWith('<!--', i)) {
      const endComment = trimmed.indexOf('-->', i + 4);
      i = endComment === -1 ? len : endComment + 3;
      continue;
    }

    const openMatch = /^<([a-zA-Z0-9-]+)([^>]*?)(\/?)>/.exec(trimmed.slice(i));
    if (!openMatch) {
      i += 1;
      continue;
    }

    const tagName = openMatch[1].toLowerCase();
    const selfClosing = openMatch[3] === '/' || voidTags.has(tagName);
    const startIdx = i;
    i += openMatch[0].length;

    if (selfClosing) {
      blocks.push(trimmed.slice(startIdx, i));
      continue;
    }

    // Walk nested same-name tags until matching closing tag
    let depth = 1;
    const tagScan = new RegExp(`<(\\/?)(${tagName})(?=[\\s>/])[^>]*>`, 'gi');
    tagScan.lastIndex = i;
    let m: RegExpExecArray | null;
    while ((m = tagScan.exec(trimmed)) !== null) {
      const isClose = m[1] === '/';
      const isSelf = m[0].endsWith('/>');
      if (isClose) {
        depth -= 1;
      } else if (!isSelf) {
        depth += 1;
      }
      if (depth === 0) {
        i = tagScan.lastIndex;
        break;
      }
    }
    if (depth > 0) {
      i = len;
    }
    blocks.push(trimmed.slice(startIdx, i));
  }

  return blocks;
}

export function estimateHtmlBlockHeightMm(
  blockHtml: string,
  usableWidthMm: number,
  lineHeight: number
): {
  heightMm: number;
  isHeading: boolean;
  headingLevel: 1 | 2 | 3 | 0;
  isPageBreak: boolean;
  isSectionBreak: boolean;
  isFloatedImage: boolean;
} {
  const lower = blockHtml.trim().toLowerCase();
  if (/^<div[^>]*data-type="page-break"/i.test(lower)) {
    return {
      heightMm: 0,
      isHeading: false,
      headingLevel: 0,
      isPageBreak: true,
      isSectionBreak: false,
      isFloatedImage: false,
    };
  }
  if (/^<div[^>]*data-type="section-break"/i.test(lower)) {
    return {
      heightMm: 0,
      isHeading: false,
      headingLevel: 0,
      isPageBreak: false,
      isSectionBreak: true,
      isFloatedImage: false,
    };
  }

  // Respect per-block line-height attribute if set
  const blockLhMatch = /data-line-height="([\d.]+)"|line-height:\s*([\d.]+)/i.exec(blockHtml);
  const effectiveLh = blockLhMatch
    ? Math.max(1.0, Math.min(3.0, Number(blockLhMatch[1] || blockLhMatch[2]) || lineHeight))
    : lineHeight || 1.65;
  const lineMm = 3.85 * effectiveLh;
  const charsPerLine = Math.max(36, Math.floor(usableWidthMm * 0.56));
  const plainText = extractPlainTextFromHtml(blockHtml);
  const explicitBreaks = (blockHtml.match(/<br\s*\/?>/gi) ?? []).length;

  if (/^<div[^>]*data-type="dot-leader"/i.test(lower)) {
    return {
      heightMm: lineMm + 1.6,
      isHeading: false,
      headingLevel: 0,
      isPageBreak: false,
      isSectionBreak: false,
      isFloatedImage: false,
    };
  }

  const hMatch = /^<h([1-3])\b/i.exec(lower);
  if (hMatch) {
    const level = Number(hMatch[1]) as 1 | 2 | 3;
    const scale = level === 1 ? 0.65 : level === 2 ? 0.78 : 0.88;
    const lines = Math.max(1, Math.ceil(plainText.length / Math.max(20, charsPerLine * scale)));
    const perLine = level === 1 ? 8.2 : level === 2 ? 6.6 : 5.5;
    const spacing = level === 1 ? 9 : level === 2 ? 7 : 5.5;
    return {
      heightMm: lines * perLine + spacing,
      isHeading: true,
      headingLevel: level,
      isPageBreak: false,
      isSectionBreak: false,
      isFloatedImage: false,
    };
  }

  if (/^<table\b/i.test(lower)) {
    const rowCount = Math.max(1, (blockHtml.match(/<tr\b/gi) ?? []).length);
    const avgCharsPerRow = plainText.length / rowCount;
    const extraWrap = avgCharsPerRow > charsPerLine * 0.8 ? 1.45 : 1.05;
    return {
      heightMm: 8 + rowCount * (8.5 * extraWrap),
      isHeading: false,
      headingLevel: 0,
      isPageBreak: false,
      isSectionBreak: false,
      isFloatedImage: false,
    };
  }

  if (/^<(figure|img)\b/i.test(lower) || /<img\b/i.test(lower)) {
    const widthMatch = /data-width="(\d+)"/i.exec(blockHtml);
    const widthPct = widthMatch ? Math.max(8, Math.min(100, Number(widthMatch[1]))) : 75;
    const isFloated = /data-align="float-(?:left|right)"/i.test(blockHtml);
    const estImgHeight = Math.max(18, Math.min(130, usableWidthMm * (widthPct / 100) * 0.62));
    return {
      heightMm: isFloated ? 0 : estImgHeight + 10,
      isHeading: false,
      headingLevel: 0,
      isPageBreak: false,
      isSectionBreak: false,
      isFloatedImage: isFloated,
    };
  }

  if (/^<div[^>]*data-type="toc(?:-block)?"/i.test(lower)) {
    return {
      heightMm: 52,
      isHeading: false,
      headingLevel: 0,
      isPageBreak: false,
      isSectionBreak: false,
      isFloatedImage: false,
    };
  }

  if (/^<pre\b/i.test(lower)) {
    const codeLines = Math.max(2, plainText.split('\n').length);
    return {
      heightMm: 10 + codeLines * 4.8,
      isHeading: false,
      headingLevel: 0,
      isPageBreak: false,
      isSectionBreak: false,
      isFloatedImage: false,
    };
  }

  if (/^<hr\b/i.test(lower)) {
    return {
      heightMm: 9,
      isHeading: false,
      headingLevel: 0,
      isPageBreak: false,
      isSectionBreak: false,
      isFloatedImage: false,
    };
  }

  if (/^<(ul|ol)\b/i.test(lower)) {
    const items = Math.max(1, (blockHtml.match(/<li\b/gi) ?? []).length);
    const wrapped = plainText
      .split('\n')
      .reduce((sum, l) => sum + Math.max(1, Math.ceil(l.length / Math.max(28, charsPerLine - 6))), 0);
    return {
      heightMm: Math.max(items, wrapped) * lineMm + items * 1.6 + 4,
      isHeading: false,
      headingLevel: 0,
      isPageBreak: false,
      isSectionBreak: false,
      isFloatedImage: false,
    };
  }

  if (/^<div[^>]*data-type="callout"/i.test(lower) || /^<blockquote\b/i.test(lower)) {
    const lines =
      Math.max(1, Math.ceil(plainText.length / Math.max(30, charsPerLine - 8))) + explicitBreaks;
    return {
      heightMm: lines * lineMm + 12,
      isHeading: false,
      headingLevel: 0,
      isPageBreak: false,
      isSectionBreak: false,
      isFloatedImage: false,
    };
  }

  // Empty spacer paragraphs (<p></p>, <p><br></p>, <p>&nbsp;</p>):
  // Match exact visual single-line spacer height (1 line + paragraph bottom margin 0.85em ≈ 3.2mm)
  // without double-counting <br> inside an otherwise empty paragraph!
  if (/^<p\b/i.test(lower) && plainText.length === 0) {
    const extraEmptyBreaks = Math.max(0, explicitBreaks - 1);
    return {
      heightMm: (1 + extraEmptyBreaks) * lineMm + 3.2,
      isHeading: false,
      headingLevel: 0,
      isPageBreak: false,
      isSectionBreak: false,
      isFloatedImage: false,
    };
  }

  const lines =
    plainText
      .split('\n')
      .reduce((sum, l) => sum + Math.max(1, Math.ceil(l.length / charsPerLine)), 0) +
    explicitBreaks;
  return {
    heightMm: lines * lineMm + 3.2,
    isHeading: false,
    headingLevel: 0,
    isPageBreak: false,
    isSectionBreak: false,
    isFloatedImage: false,
  };
}

export interface PaginatedSheetMeta {
  /** 0-based index among body sheets */
  sheetIndex: number;
  /** 0-based section index (0 = Section 1, incremented on each Section Break) */
  sectionIndex: number;
  /** HTML content for this body sheet */
  html: string;
  /** Effective page number displayed on this sheet */
  displayPageNum: number;
  /** Total pages denominator displayed on this sheet */
  displayTotalPages: number;
  /** Effective PageSettings for this sheet (with section overrides merged) */
  effectiveSettings: PageSettings;
  /** Whether running header/footer should be hidden on this sheet (e.g. Different First Page) */
  hideHeaderFooter: boolean;
}

export interface PaginatedPreviewResult {
  pages: string[];
  /** Maps 0-based heading index (matching extractOutlineFromHtml) to 1-based body sheet number. */
  headingPageMap: number[];
  /** Maps 0-based heading index to its formatted display page label (e.g. "i", "ii", "1", "2"). */
  headingPageLabels: string[];
  /** Full per-sheet section & numbering metadata. */
  sheets: PaginatedSheetMeta[];
  /** Total number of sections detected in the document. */
  sectionCount: number;
}

/**
 * Resolves effective PageSettings for a given section index, merging section-specific
 * page number format, header, and footer over document defaults.
 */
export function resolveSectionPageSettings(
  settings: PageSettings,
  sectionIndex: number
): PageSettings {
  const sec = settings.sectionSettings?.[sectionIndex];
  if (!sec) return settings;
  return {
    ...settings,
    pageNumberFormat: sec.pageNumberFormat ?? settings.pageNumberFormat,
    header: sec.header
      ? {
          left: sec.header.left ?? settings.header.left,
          center: sec.header.center ?? settings.header.center,
          right: sec.header.right ?? settings.header.right,
        }
      : settings.header,
    footer: sec.footer
      ? {
          left: sec.footer.left ?? settings.footer.left,
          center: sec.footer.center ?? settings.footer.center,
          right: sec.footer.right ?? settings.footer.right,
        }
      : settings.footer,
  };
}

/**
 * Automatically paginates rich HTML into realistic A4 / Letter / Legal body sheets
 * respecting manual page breaks, section breaks, `breakBeforeH1`, margins, line height,
 * `differentFirstPageStartNumber`, per-section numbering, and orphan heading guards.
 * Works identically in Node.js (unit tests) and browser environments.
 */
export function paginateHtmlForPreview(
  contentHtml: string,
  settings: PageSettings,
  hasTitleBanner: boolean
): PaginatedPreviewResult {
  const blocks = extractTopLevelHtmlBlocks(contentHtml || '<p></p>');
  const hasCover = Boolean(settings.coverPage?.enabled);
  const excludeCover = Boolean(hasCover && settings.excludeCoverFromPageNumbers !== false);
  const coverOffset = hasCover && !excludeCover ? 1 : 0;

  if (blocks.length === 0) {
    const eff = resolveSectionPageSettings(settings, 0);
    return {
      pages: ['<p></p>'],
      headingPageMap: [],
      headingPageLabels: [],
      sectionCount: 1,
      sheets: [
        {
          sheetIndex: 0,
          sectionIndex: 0,
          html: '<p></p>',
          displayPageNum: 1 + coverOffset,
          displayTotalPages: 1 + coverOffset,
          effectiveSettings: eff,
          hideHeaderFooter: Boolean(settings.differentFirstPage && !hasCover),
        },
      ],
    };
  }

  const dims = getPaperDimensionsMm(settings.paperSize, settings.orientation);
  const margins = resolveMarginsMm(settings);
  const usableWidthMm = Math.max(85, dims.width - margins.left - margins.right);
  const pageBudgetMm = Math.max(110, dims.height - margins.top - margins.bottom - 16);
  const lineHeight = settings.lineHeight || 1.65;
  const outlineCount = extractOutlineFromHtml(contentHtml).length;

  const pages: Array<{ chunks: string[]; sectionIndex: number }> = [{ chunks: [], sectionIndex: 0 }];
  const headingPageMap: number[] = [];
  let usedMm = hasTitleBanner ? 34 : 0;
  let currentSection = 0;

  const pushNewPage = (secIdx = currentSection) => {
    pages.push({ chunks: [], sectionIndex: secIdx });
    usedMm = 0;
  };

  for (let i = 0; i < blocks.length; i += 1) {
    const block = blocks[i];
    const info = estimateHtmlBlockHeightMm(block, usableWidthMm, lineHeight);

    if (info.isPageBreak) {
      pushNewPage(currentSection);
      continue;
    }

    if (info.isSectionBreak) {
      currentSection += 1;
      pushNewPage(currentSection);
      continue;
    }

    const activePage = pages[pages.length - 1];
    const isCurrentPageEmpty =
      activePage.chunks.length === 0 && !(pages.length === 1 && hasTitleBanner);
    if (settings.breakBeforeH1 && info.headingLevel === 1 && !isCurrentPageEmpty) {
      pushNewPage(currentSection);
    }

    const blockHeight = /^<div[^>]*data-type="toc(?:-block)?"/i.test(block.trim())
      ? Math.max(24, 16 + outlineCount * 6.2)
      : info.heightMm;

    const neededMm = info.isHeading ? blockHeight + 22 : blockHeight;
    const hasContentOnCurrentPage =
      pages[pages.length - 1].chunks.length > 0 || (pages.length === 1 && hasTitleBanner);

    if (hasContentOnCurrentPage && !info.isFloatedImage && usedMm + neededMm > pageBudgetMm) {
      pushNewPage(currentSection);
    }

    const headingMatches = block.match(/<h([1-3])(?:\s[^>]*)?>[\s\S]*?<\/h\1>/gi);
    if (headingMatches) {
      for (const hm of headingMatches) {
        const txt = decodeHtmlEntities(hm.replace(/<[^>]+>/g, '')).trim();
        if (txt) {
          headingPageMap.push(pages.length);
        }
      }
    }

    pages[pages.length - 1].chunks.push(block);
    usedMm += blockHeight;
  }

  // Compute display page numbers & section totals accurately
  const totalBodySheets = pages.length;
  const page2StartNum =
    settings.differentFirstPage &&
    !hasCover &&
    typeof settings.differentFirstPageStartNumber === 'number' &&
    settings.differentFirstPageStartNumber >= 1
      ? Math.floor(settings.differentFirstPageStartNumber)
      : null;

  const totalSheetsCount = totalBodySheets + coverOffset;
  const sheets: PaginatedSheetMeta[] = [];

  let runningPageNum = coverOffset;
  let lastSection = -1;

  for (let idx = 0; idx < pages.length; idx += 1) {
    const p = pages[idx];
    const secCfg = settings.sectionSettings?.[p.sectionIndex];
    const isNewSection = p.sectionIndex !== lastSection;
    lastSection = p.sectionIndex;

    if (idx === 0) {
      if (secCfg?.restartNumbering && typeof secCfg.startAt === 'number' && secCfg.startAt >= 1) {
        runningPageNum = Math.floor(secCfg.startAt);
      } else {
        runningPageNum = 1 + coverOffset;
      }
    } else if (isNewSection && secCfg?.restartNumbering) {
      runningPageNum = Math.max(1, Math.floor(secCfg.startAt ?? 1));
    } else if (idx === 1 && page2StartNum !== null) {
      runningPageNum = page2StartNum;
    } else {
      runningPageNum += 1;
    }

    const hideHeaderFooter = Boolean(settings.differentFirstPage && idx === 0 && !hasCover);
    const effectiveSettings = resolveSectionPageSettings(settings, p.sectionIndex);

    sheets.push({
      sheetIndex: idx,
      sectionIndex: p.sectionIndex,
      html: p.chunks.length > 0 ? p.chunks.join('') : '<p></p>',
      displayPageNum: runningPageNum,
      displayTotalPages: Math.max(
        runningPageNum,
        page2StartNum !== null ? Math.max(1, totalBodySheets - 1 + (page2StartNum - 1)) : totalSheetsCount
      ),
      effectiveSettings,
      hideHeaderFooter,
    });
  }

  // Compute section-aware totals for restarted sections
  const sectionMaxPage = new Map<number, number>();
  for (const s of sheets) {
    const prev = sectionMaxPage.get(s.sectionIndex) ?? 0;
    if (s.displayPageNum > prev) sectionMaxPage.set(s.sectionIndex, s.displayPageNum);
  }
  const hasAnySectionRestart = Object.values(settings.sectionSettings ?? {}).some(
    (s) => Boolean(s?.restartNumbering)
  );
  if (hasAnySectionRestart) {
    for (const s of sheets) {
      s.displayTotalPages = sectionMaxPage.get(s.sectionIndex) ?? s.displayTotalPages;
    }
  }

  const headingPageLabels = headingPageMap.map((oneBasedSheet) => {
    const sheet = sheets[oneBasedSheet - 1];
    if (!sheet) return formatTocPageNumber(oneBasedSheet + coverOffset, settings);
    return formatTocPageNumber(sheet.displayPageNum, sheet.effectiveSettings);
  });

  return {
    pages: sheets.map((s) => s.html),
    headingPageMap,
    headingPageLabels,
    sheets,
    sectionCount: currentSection + 1,
  };
}

export function estimatePageCount(
  title: string,
  subtitle: string,
  contentHtml: string,
  settings: PageSettings
): number {
  const explicitSegments = splitHtmlByPageBreaks(contentHtml);
  const dims = getPaperDimensionsMm(settings.paperSize, settings.orientation);
  const margins = resolveMarginsMm(settings);
  const usableHeightMm = Math.max(110, dims.height - margins.top - margins.bottom - 20);
  const usableWidthMm = Math.max(90, dims.width - margins.left - margins.right);
  const lineHeightMm = 4.2 * (settings.lineHeight || 1.65);
  const linesPerPage = Math.max(16, Math.floor(usableHeightMm / lineHeightMm));
  const charsPerLine = Math.max(40, Math.floor(usableWidthMm * 0.52));

  let totalPages = 0;
  explicitSegments.forEach((seg, segIdx) => {
    const plain = extractPlainTextFromHtml(seg);
    const lines = plain
      .split('\n')
      .reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / charsPerLine)), 0);
    const titleExtra = segIdx === 0 && (title.trim() || subtitle.trim()) ? 5 : 0;
    const tableMatches = (seg.match(/<tr[\s>]/gi) ?? []).length;
    const effectiveLines = lines + titleExtra + Math.ceil(tableMatches * 0.6);
    totalPages += Math.max(1, Math.ceil(effectiveLines / linesPerPage));
  });

  return Math.max(1, totalPages);
}

export function computeStatsFromHtml(
  title: string,
  subtitle: string,
  contentHtml: string,
  settings: PageSettings
): DocumentStats {
  const bodyPlain = extractPlainTextFromHtml(contentHtml);
  const combined = [title.trim(), subtitle.trim(), bodyPlain].filter(Boolean).join('\n');
  const words = countWords(combined);
  const characters = combined.replace(/\n/g, '').length;
  const estimatedPages = estimatePageCount(title, subtitle, contentHtml, settings);
  const readingMinutes = Math.max(1, Math.ceil(words / 220));

  return {
    words,
    characters,
    estimatedPages,
    readingMinutes,
  };
}

export function extractOutlineFromHtml(html: string): OutlineHeading[] {
  const headings: OutlineHeading[] = [];
  const regex = /<h([1-3])(?:\s[^>]*)?>([\s\S]*?)<\/h\1>/gi;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = regex.exec(html)) !== null) {
    const level = Number(match[1]) as 1 | 2 | 3;
    const text = decodeHtmlEntities(match[2].replace(/<[^>]+>/g, '')).trim();
    if (text) {
      headings.push({
        id: `outline-h-${idx}`,
        level,
        text,
        index: idx,
      });
      idx += 1;
    }
  }
  return headings;
}

/**
 * Converts imported Markdown or plain text directly into TipTap-compatible HTML.
 */
export function parseMarkdownToHtml(raw: string): {
  title: string;
  subtitle: string;
  contentHtml: string;
} {
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  let title = '';
  let subtitle = '';
  const blocks: LegacyDocumentBlock[] = [];
  let i = 0;

  while (i < lines.length && lines[i].trim() === '') i += 1;
  if (i < lines.length && lines[i].startsWith('# ')) {
    title = lines[i].slice(2).trim();
    i += 1;
    if (i < lines.length && /^\*[^*]+\*$/.test(lines[i].trim())) {
      subtitle = lines[i].trim().slice(1, -1).trim();
      i += 1;
    }
  }

  let counter = 0;
  const nextId = () => `imp-${++counter}`;

  while (i < lines.length) {
    const line = lines[i].trim();
    if (!line) {
      i += 1;
      continue;
    }
    if (line === '<!-- pagebreak -->') {
      blocks.push({ id: nextId(), type: 'pageBreak', content: '' });
      i += 1;
      continue;
    }
    if (/^---+$/.test(line) || /^\*\*\*+$/.test(line)) {
      blocks.push({ id: nextId(), type: 'divider', content: '' });
      i += 1;
      continue;
    }
    if (line.startsWith('### ')) {
      blocks.push({ id: nextId(), type: 'h3', content: line.slice(4).trim() });
      i += 1;
      continue;
    }
    if (line.startsWith('## ')) {
      blocks.push({ id: nextId(), type: 'h2', content: line.slice(3).trim() });
      i += 1;
      continue;
    }
    if (line.startsWith('# ')) {
      blocks.push({ id: nextId(), type: 'h1', content: line.slice(2).trim() });
      i += 1;
      continue;
    }
    if (line.startsWith('> ')) {
      const q: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('> ')) {
        q.push(lines[i].trim().slice(2));
        i += 1;
      }
      blocks.push({ id: nextId(), type: 'quote', content: q.join('\n') });
      continue;
    }
    if (/^[-*]\s+\[[ xX]\]\s+/.test(line)) {
      const checklist = [];
      while (i < lines.length && /^[-*]\s+\[[ xX]\]\s+/.test(lines[i].trim())) {
        const m = lines[i].trim().match(/^[-*]\s+\[([ xX])\]\s+(.*)$/);
        if (m) {
          checklist.push({
            id: nextId(),
            checked: m[1].toLowerCase() === 'x',
            text: m[2].trim(),
          });
        }
        i += 1;
      }
      blocks.push({ id: nextId(), type: 'checklist', content: '', checklist });
      continue;
    }
    if (/^[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (
        i < lines.length &&
        /^[-*]\s+/.test(lines[i].trim()) &&
        !/^[-*]\s+\[[ xX]\]/.test(lines[i].trim())
      ) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ''));
        i += 1;
      }
      blocks.push({ id: nextId(), type: 'bulletList', content: '', items });
      continue;
    }
    if (/^\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i += 1;
      }
      blocks.push({ id: nextId(), type: 'numberedList', content: '', items });
      continue;
    }
    if (
      line.startsWith('|') &&
      line.endsWith('|') &&
      i + 1 < lines.length &&
      lines[i + 1].trim().includes('---')
    ) {
      const splitCells = (rowLine: string) =>
        rowLine
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());
      const headers = splitCells(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(splitCells(lines[i]));
        i += 1;
      }
      blocks.push({
        id: nextId(),
        type: 'table',
        content: '',
        table: { headers, rows: rows.length ? rows : [headers.map(() => '')] },
      });
      continue;
    }

    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^(#{1,3}\s|> |[-*]\s|\d+\.\s|---+$|\|)/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i += 1;
    }
    blocks.push({ id: nextId(), type: 'paragraph', content: paraLines.join(' ') });
  }

  return {
    title: title || 'Imported Document',
    subtitle,
    contentHtml: blocksToRichHtml(blocks),
  };
}

/**
 * Pure regex-based HTML -> Markdown serializer usable in both browser and Node tests.
 */
export function serializeDocToMarkdown(doc: StudioDocument): string {
  const lines: string[] = [];
  if (doc.title.trim()) lines.push(`# ${doc.title.trim()}`);
  if (doc.subtitle.trim()) lines.push(`*${doc.subtitle.trim()}*`);
  lines.push('');

  const convertInline = (fragment: string): string =>
    decodeHtmlEntities(
      fragment
        .replace(
          /<span[^>]*data-type="inline-math"[^>]*data-latex="([^"]*)"[^>]*>[\s\S]*?<\/span>/gi,
          (_, latex) => `$${decodeHtmlEntities(latex)}$`
        )
        .replace(/<strong[^>]*>([\s\S]*?)<\/strong>/gi, '**$1**')
        .replace(/<b[^>]*>([\s\S]*?)<\/b>/gi, '**$1**')
        .replace(/<em[^>]*>([\s\S]*?)<\/em>/gi, '*$1*')
        .replace(/<i[^>]*>([\s\S]*?)<\/i>/gi, '*$1*')
        .replace(/<s[^>]*>([\s\S]*?)<\/s>/gi, '~~$1~~')
        .replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, '`$1`')
        .replace(/<a[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, '[$2]($1)')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<[^>]+>/g, '')
    ).trim();

  // Extract fenced/special blocks into protected placeholders FIRST so inner tags & newlines
  // are never stripped or concatenated with adjacent LaTeX blocks or headings.
  const preservedBlocks: string[] = [];
  const stashBlock = (mdBlock: string): string => {
    const idx = preservedBlocks.length;
    preservedBlocks.push(mdBlock);
    return `\n\n__FOLIO_BLOCK_${idx}__\n\n`;
  };

  let html = doc.contentHtml || '';

  // 1. Mermaid diagrams (must run before generic <pre> because renderHTML embeds a <pre>)
  html = html.replace(
    /<div[^>]*data-type="mermaid-diagram"([^>]*)>([\s\S]*?)<\/div>/gi,
    (_, attrs: string, inner: string) => {
      const codeAttr = attrs.match(/data-code="([^"]*)"/i)?.[1];
      const raw = codeAttr
        ? decodeHtmlEntities(codeAttr)
        : decodeHtmlEntities(inner.replace(/<[^>]+>/g, ''));
      const trimmed = raw.replace(/\r\n/g, '\n').trim();
      return stashBlock(`\`\`\`mermaid\n${trimmed}\n\`\`\``);
    }
  );

  // 2. Block LaTeX Math equations
  html = html.replace(
    /<div[^>]*data-type="math-block"([^>]*)>([\s\S]*?)<\/div>/gi,
    (_, attrs: string, inner: string) => {
      const latexAttr = attrs.match(/data-latex="([^"]*)"/i)?.[1];
      const raw = latexAttr
        ? decodeHtmlEntities(latexAttr)
        : decodeHtmlEntities(inner.replace(/<[^>]+>/g, '').replace(/^\$\$|\$\$$/g, ''));
      const trimmed = raw.trim();
      return stashBlock(`$$\n${trimmed}\n$$`);
    }
  );

  // 3. Fenced Code Blocks (both filled and empty — always newline-fenced)
  html = html.replace(
    /<pre([^>]*)>([\s\S]*?)<\/pre>/gi,
    (_, preAttrs: string, inner: string) => {
      const langFromPre = preAttrs.match(/data-language="([^"]*)"/i)?.[1];
      const langFromCode = inner.match(/<code[^>]*class="[^"]*language-([a-zA-Z0-9_+-]+)/i)?.[1];
      const lang = (langFromPre || langFromCode || '').trim();
      const rawCode = decodeHtmlEntities(
        inner
          .replace(/^<code[^>]*>/i, '')
          .replace(/<\/code>$/i, '')
          .replace(/<br\s*\/?>/gi, '\n')
          .replace(/<[^>]+>/g, '')
      ).replace(/\r\n/g, '\n');
      const cleaned = rawCode.replace(/^\n+|\n+$/g, '');
      const fence = cleaned ? `\`\`\`${lang}\n${cleaned}\n\`\`\`` : `\`\`\`${lang}\n\n\`\`\``;
      return stashBlock(fence);
    }
  );

  // 4. Callout boxes -> clean Markdown blockquotes
  html = html.replace(
    /<div[^>]*data-type="callout"([^>]*)>([\s\S]*?)<\/div>/gi,
    (_, attrs: string, inner: string) => {
      const variant = (attrs.match(/data-variant="([^"]*)"/i)?.[1] || 'note').toUpperCase();
      const bodyText = convertInline(
        inner.replace(/<\/p>\s*<p[^>]*>/gi, '\n')
      );
      const quoteLines = bodyText
        ? bodyText.split('\n').map((l, i) => (i === 0 ? `> **${variant}:** ${l}` : `> ${l}`))
        : [`> **${variant}**`];
      return stashBlock(quoteLines.join('\n'));
    }
  );

  // 5. Auto Table of Contents
  html = html.replace(
    /<div[^>]*data-type="toc-block"[^>]*>[\s\S]*?<\/div>/gi,
    () => stashBlock('<!-- table-of-contents -->')
  );

  html = html.replace(
    /<div[^>]*data-type="dot-leader"([^>]*)>[\s\S]*?<\/div>/gi,
    (_, attrs: string) => {
      const title = decodeHtmlEntities(attrs.match(/data-title="([^"]*)"/i)?.[1] || '');
      const page = decodeHtmlEntities(attrs.match(/data-page="([^"]*)"/i)?.[1] || '');
      const indent = Number(attrs.match(/data-indent="(\d+)"/i)?.[1] || 0);
      return stashBlock(`${'  '.repeat(indent)}${title} .......... ${page}`);
    }
  );
  html = html.replace(
    /<div[^>]*data-type="section-break"[^>]*>[\s\S]*?<\/div>/gi,
    () => stashBlock('<!-- sectionbreak -->')
  );
  html = html.replace(
    /<div[^>]*data-type="page-break"[^>]*>[\s\S]*?<\/div>/gi,
    () => stashBlock('<!-- pagebreak -->')
  );
  html = html.replace(/<hr\s*\/?>/gi, '\n\n---\n\n');
  html = html.replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, (_, inner) => `\n\n# ${convertInline(inner)}\n\n`);
  html = html.replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, (_, inner) => `\n\n## ${convertInline(inner)}\n\n`);
  html = html.replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, (_, inner) => `\n\n### ${convertInline(inner)}\n\n`);
  html = html.replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (_, inner) => {
    const text = convertInline(inner);
    return (
      '\n\n' +
      text
        .split('\n')
        .map((l) => `> ${l}`)
        .join('\n') +
      '\n\n'
    );
  });
  html = html.replace(/<ul[^>]*data-type="taskList"[^>]*>([\s\S]*?)<\/ul>/gi, (_, inner) => {
    const items: string[] = [];
    const liRegex = /<li[^>]*data-checked="(true|false)"[^>]*>([\s\S]*?)<\/li>/gi;
    let m: RegExpExecArray | null;
    while ((m = liRegex.exec(inner)) !== null) {
      items.push(`- [${m[1] === 'true' ? 'x' : ' '}] ${convertInline(m[2])}`);
    }
    return '\n\n' + items.join('\n') + '\n\n';
  });
  html = html.replace(/<ul[^>]*>([\s\S]*?)<\/ul>/gi, (_, inner) => {
    const items: string[] = [];
    const liRegex = /<li[^>]*>([\s\S]*?)<\/li>/gi;
    let m: RegExpExecArray | null;
    while ((m = liRegex.exec(inner)) !== null) {
      items.push(`- ${convertInline(m[1])}`);
    }
    return '\n\n' + items.join('\n') + '\n\n';
  });
  html = html.replace(/<ol[^>]*>([\s\S]*?)<\/ol>/gi, (_, inner) => {
    const items: string[] = [];
    const liRegex = /<li[^>]*>([\s\S]*?)<\/li>/gi;
    let m: RegExpExecArray | null;
    let n = 1;
    while ((m = liRegex.exec(inner)) !== null) {
      items.push(`${n++}. ${convertInline(m[1])}`);
    }
    return '\n\n' + items.join('\n') + '\n\n';
  });
  html = html.replace(/<table[^>]*>([\s\S]*?)<\/table>/gi, (_, inner) => {
    const rows: string[][] = [];
    const trRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
    let trMatch: RegExpExecArray | null;
    while ((trMatch = trRegex.exec(inner)) !== null) {
      const cells: string[] = [];
      const cellRegex = /<(?:th|td)[^>]*>([\s\S]*?)<\/(?:th|td)>/gi;
      let cellMatch: RegExpExecArray | null;
      while ((cellMatch = cellRegex.exec(trMatch[1])) !== null) {
        cells.push(convertInline(cellMatch[1]));
      }
      if (cells.length > 0) rows.push(cells);
    }
    if (rows.length === 0) return '';
    const [head, ...body] = rows;
    const mdRows = [
      `| ${head.join(' | ')} |`,
      `| ${head.map(() => '---').join(' | ')} |`,
      ...body.map((r) => `| ${head.map((_, idx) => r[idx] ?? '').join(' | ')} |`),
    ];
    return '\n\n' + mdRows.join('\n') + '\n\n';
  });
  html = html.replace(/<p[^>]*>([\s\S]*?)<\/p>/gi, (_, inner) => {
    const text = convertInline(inner);
    return text ? `\n\n${text}\n\n` : '';
  });

  let remainder = decodeHtmlEntities(html.replace(/<[^>]+>/g, ''));
  for (let i = 0; i < preservedBlocks.length; i += 1) {
    const block = preservedBlocks[i];
    remainder = remainder.replace(`__FOLIO_BLOCK_${i}__`, () => `\n\n${block}\n\n`);
  }
  remainder = remainder.replace(/\n{3,}/g, '\n\n').trim();

  lines.push(remainder);
  return lines.join('\n').trimEnd() + '\n';
}

export function serializeDocToPlainText(doc: StudioDocument): string {
  const lines: string[] = [];
  if (doc.title.trim()) {
    lines.push(doc.title.trim().toUpperCase());
    lines.push('='.repeat(Math.min(60, doc.title.trim().length)));
  }
  if (doc.subtitle.trim()) {
    lines.push(doc.subtitle.trim());
  }
  lines.push('');
  lines.push(extractPlainTextFromHtml(doc.contentHtml));
  return lines.join('\n').trimEnd() + '\n';
}

export function sanitizeHtmlFragment(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/<iframe[^>]*\/?>/gi, '')
    .replace(/<object[\s\S]*?<\/object>/gi, '')
    .replace(/<embed[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '')
    .replace(/data\s*:\s*text\/html/gi, 'data:text/plain');
}

export function serializeDocToStandaloneHtml(
  doc: StudioDocument,
  overrideHtml?: string
): string {
  const accent = resolveAccentHex(doc.settings);
  const margins = resolveMarginsMm(doc.settings);
  const dims = getPaperDimensionsMm(doc.settings.paperSize, doc.settings.orientation);
  const cover = doc.settings.coverPage;
  const hideBanner = Boolean(cover?.enabled && cover.hideTitleBannerWithCover !== false);
  const hasBanner = !hideBanner && Boolean(doc.title.trim() || doc.subtitle.trim());
  const paginated = paginateHtmlForPreview(doc.contentHtml || '<p></p>', doc.settings, hasBanner);
  const coverOffset = cover?.enabled && doc.settings.excludeCoverFromPageNumbers === false ? 1 : 0;
  const totalPages = paginated.pages.length + coverOffset;
  const varCtx = buildDocVariableContext(doc, 1 + coverOffset, totalPages);

  const resolvedTitle = resolveSmartVariables(doc.title || '', varCtx);
  const resolvedSubtitle = resolveSmartVariables(doc.subtitle || '', varCtx);
  const fontBody =
    doc.settings.fontTheme === 'academic'
      ? "'Times New Roman', Times, Georgia, 'Noto Sans Devanagari', serif"
      : doc.settings.fontTheme === 'editorial'
      ? "'Source Serif 4', 'Noto Sans Devanagari', Georgia, serif"
      : "'Plus Jakarta Sans', 'Noto Sans Devanagari', -apple-system, BlinkMacSystemFont, sans-serif";
  const fontHeading =
    doc.settings.fontTheme === 'academic'
      ? "'Times New Roman', Times, Georgia, 'Noto Sans Devanagari', serif"
      : doc.settings.fontTheme === 'editorial'
      ? "'Playfair Display', 'Noto Sans Devanagari', Georgia, serif"
      : doc.settings.fontTheme === 'technical'
      ? "'JetBrains Mono', 'Noto Sans Devanagari', ui-monospace, monospace"
      : "'Plus Jakarta Sans', 'Noto Sans Devanagari', -apple-system, BlinkMacSystemFont, sans-serif";

  const rawBody = resolveSmartVariables(overrideHtml ?? (doc.contentHtml || '<p></p>'), varCtx, true);
  let safeBody = sanitizeHtmlFragment(resolveHtmlTableFormulas(rawBody));

  // Inject matching anchor IDs onto h1-h3 headings so TOC entries jump smoothly in exported HTML
  const outline = extractOutlineFromHtml(safeBody);
  let headingCounter = 0;
  safeBody = safeBody.replace(
    /<h([1-3])([^>]*)>([\s\S]*?)<\/h\1>/gi,
    (full, level: string, attrs: string, inner: string) => {
      const plain = decodeHtmlEntities(inner.replace(/<[^>]+>/g, '')).trim();
      if (!plain) return full;
      const id = `folio-h-${headingCounter}`;
      const isBreakH1 = Boolean(doc.settings.breakBeforeH1 && level === '1' && headingCounter > 0);
      headingCounter += 1;
      const cleanedAttrs = attrs.replace(/\sid="[^"]*"/gi, '');
      const breakClass = isBreakH1 ? ' data-break-before="true"' : '';
      return `<h${level}${cleanedAttrs} id="${id}"${breakClass}>${inner}</h${level}>`;
    }
  );

  // Hydrate TOC blocks into clean, transparent editorial clickable tables of contents with dotted leaders & exact page numbers
  safeBody = safeBody.replace(
    /<div[^>]*data-type="toc(?:-block)?"[^>]*>[\s\S]*?<\/div>/gi,
    () => {
      const rows = outline
        .map((item, idx) => {
          const displayPage =
            paginated.headingPageLabels[idx] ??
            formatTocPageNumber((paginated.headingPageMap[idx] ?? 1) + coverOffset, doc.settings);
          const indentPx = item.level === 1 ? 0 : item.level === 2 ? 14 : 28;
          const weightClass = item.level === 1 ? 'toc-row-h1' : item.level === 2 ? 'toc-row-h2' : 'toc-row-h3';
          return `<a class="toc-row ${weightClass}" href="#folio-h-${idx}" style="padding-left:${indentPx}px"><span class="toc-label">${escapeHtml(
            item.text
          )}</span><span class="toc-leader" aria-hidden="true"></span><span class="toc-page">${escapeHtml(
            displayPage
          )}</span></a>`;
        })
        .join('');
      return `<nav class="folio-toc-block" aria-label="Table of Contents"><div class="toc-heading">Table of Contents</div>${
        rows || '<p class="toc-empty">No headings in document yet.</p>'
      }</nav>`;
    }
  );

  const headerZones = {
    left: resolveSmartVariables(doc.settings.header.left, varCtx),
    center: resolveSmartVariables(doc.settings.header.center, varCtx),
    right: resolveSmartVariables(doc.settings.header.right, varCtx),
  };
  const footerZones = composeRunningFooterZones(doc.settings, 1 + coverOffset, totalPages, varCtx);
  const hasHeader = Boolean(headerZones.left || headerZones.center || headerZones.right);
  const hasFooter = Boolean(footerZones.left || footerZones.center || footerZones.right);
  const wmText = resolveWatermarkText(doc.settings);
  const wmImage = resolveWatermarkImage(doc.settings);
  const wmOpacity = doc.settings.watermark?.opacity ?? 0.12;
  const wmColor = doc.settings.watermark?.color || '#64748B';
  const indentMm = doc.settings.firstLineIndentMm || 0;

  const renderRunningBar = (zones: RunningZones, extraClass: string) => {
    if (!zones.center) {
      return `<div class="running running-flex ${extraClass}"><span>${escapeHtml(
        zones.left
      )}</span><span class="r">${escapeHtml(zones.right)}</span></div>`;
    }
    return `<div class="running ${extraClass}"><span>${escapeHtml(
      zones.left
    )}</span><span class="c">${escapeHtml(zones.center)}</span><span class="r">${escapeHtml(
      zones.right
    )}</span></div>`;
  };

  const coverHtml = cover?.enabled
    ? `<section class="folio-cover folio-cover-${cover.layout}">
        <div class="cover-eyebrow">${escapeHtml(resolveSmartVariables(cover.eyebrow || '', varCtx))}</div>
        <h1 class="cover-title">${escapeHtml(resolvedTitle || 'Untitled Document')}</h1>
        ${resolvedSubtitle ? `<p class="cover-sub">${escapeHtml(resolvedSubtitle)}</p>` : ''}
        <div class="cover-meta">
          <span>${escapeHtml(resolveSmartVariables(cover.author || '', varCtx))}</span>
          <span>${escapeHtml(resolveSmartVariables(cover.date || '{{today}}', varCtx))}</span>
        </div>
      </section><div class="folio-page-break"></div>`
    : '';

  const watermarkHtml = wmImage
    ? `<div class="watermark"><img src="${escapeHtml(wmImage.dataUrl)}" alt="" style="width:${wmImage.scalePct}%;max-width:${wmImage.scalePct}%;max-height:${wmImage.scalePct}%;object-fit:contain;opacity:${wmImage.opacity};${
        wmImage.washout ? 'filter:grayscale(35%) contrast(75%) brightness(120%);' : ''
      }" /></div>`
    : wmText
    ? `<div class="watermark"><span>${escapeHtml(wmText)}</span></div>`
    : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(resolvedTitle || 'Document')}</title>
  <style>
    @page { size: ${dims.width}mm ${dims.height}mm; margin: ${margins.top}mm ${margins.right}mm ${margins.bottom}mm ${margins.left}mm; }
    html { scroll-behavior: smooth; }
    body { font-family: ${fontBody}; color: #18181b; line-height: ${doc.settings.lineHeight || 1.65}; margin: 0; padding: 36px 20px; background: #eceef2; }
    main { position: relative; max-width: ${dims.width}mm; margin: 0 auto; background: #ffffff; padding: ${margins.top}mm ${margins.right}mm ${margins.bottom}mm ${margins.left}mm; box-sizing: border-box; border: 1px solid #e2e6ec; overflow: hidden; }
    .watermark { position: fixed; inset: 0; pointer-events: none; display: flex; align-items: center; justify-content: center; z-index: 0; }
    .watermark span { font-size: 72px; font-weight: 800; letter-spacing: 0.14em; text-transform: uppercase; color: ${wmColor}; opacity: ${wmOpacity}; transform: rotate(-34deg); white-space: nowrap; }
    .content-layer { position: relative; z-index: 1; }
    .folio-cover { min-height: 220mm; display: flex; flex-direction: column; justify-content: center; padding: 24px 0; }
    .folio-cover-split { border-top: 8px solid ${accent}; padding-top: 40px; }
    .folio-cover-editorial { text-align: center; align-items: center; }
    .cover-eyebrow { font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.14em; color: ${accent}; margin-bottom: 18px; }
    .cover-title { font-family: ${fontHeading}; font-size: 40px; line-height: 1.15; margin: 0 0 14px; color: #111827; }
    .cover-sub { font-size: 17px; color: #475569; margin: 0 0 42px; max-width: 520px; }
    .cover-meta { margin-top: auto; display: flex; justify-content: space-between; width: 100%; border-top: 1px solid #e2e6ec; padding-top: 16px; font-size: 13px; color: #64748b; }
    .running { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 12px; font-size: 11px; color: #64748b; }
    .running.running-flex { display: flex; justify-content: space-between; align-items: center; gap: 16px; }
    .running .c { text-align: center; } .running .r { text-align: right; }
    .running-top { margin-bottom: 18px; }
    .running-bottom { margin-top: 28px; padding-top: 10px; border-top: 1px solid #e2e6ec; }
    .doc-header { margin-bottom: 24px; padding-bottom: 16px; border-bottom: 1px solid #e2e6ec; }
    .doc-header h1 { margin: 0 0 6px; font-family: ${fontHeading}; font-size: 28px; color: ${accent}; }
    .subtitle { margin: 0; color: #64748b; font-size: 14px; }
    h1, h2, h3 { font-family: ${fontHeading}; color: #111827; line-height: 1.28; page-break-after: avoid; break-after: avoid; }
    h1[data-break-before="true"] { page-break-before: always; break-before: page; }
    h2 { color: ${accent}; margin-top: 24px; }
    article > p { text-indent: ${indentMm}mm; min-height: 1em; }
    .folio-toc-block { margin: 18px 0 26px; padding: 6px 0 12px; background: transparent; border: none; }
    .folio-toc-block .toc-heading { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.14em; color: #475569; padding-bottom: 8px; margin-bottom: 10px; border-bottom: 1px solid #cbd5e1; }
    .folio-toc-block .toc-row { display: flex; align-items: baseline; gap: 8px; padding: 3.5px 0; color: inherit; text-decoration: none; font-size: 13.5px; line-height: 1.45; }
    .folio-toc-block .toc-row:hover { color: ${accent}; }
    .folio-toc-block .toc-row-h1 { font-weight: 700; color: #111827; margin-top: 4px; }
    .folio-toc-block .toc-row-h2 { font-weight: 500; color: #334155; }
    .folio-toc-block .toc-row-h3 { font-weight: 400; color: #64748b; font-size: 12.5px; }
    .folio-toc-block .toc-leader { flex: 1; border-bottom: 1px dotted #94a3b8; margin: 0 4px; position: relative; top: -3px; min-width: 16px; }
    .folio-toc-block .toc-page { font-variant-numeric: tabular-nums; font-weight: 600; color: #475569; flex-shrink: 0; }
    .folio-dot-leader { display: flex; align-items: baseline; gap: 8px; margin: 4px 0; line-height: 1.45; }
    .folio-dot-leader-dots { flex: 1; border-bottom: 1px dotted #94a3b8; position: relative; top: -3px; min-width: 16px; }
    .folio-dot-leader-page { font-variant-numeric: tabular-nums; font-weight: 600; flex-shrink: 0; }
    blockquote { margin: 16px 0; padding: 12px 16px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; font-style: italic; }
    table { width: 100%; border-collapse: collapse; margin: 18px 0; font-size: 13.5px; }
    th, td { border: 1px solid #d4d4d8; padding: 8px 10px; text-align: left; }
    th { background: #f4f4f5; font-weight: 600; }
    table[data-zebra="true"] tbody tr:nth-child(even) td { background: #f8fafc; }
    table[data-borders="none"] th, table[data-borders="none"] td { border: none !important; background: transparent; }
    table[data-borders="horizontal"] th, table[data-borders="horizontal"] td { border-left: none; border-right: none; border-top: none; border-bottom: 1px solid #d4d4d8; }
    div[data-type="columns"] { display: grid; gap: 20px; margin: 16px 0; }
    div[data-type="columns"][data-layout="2-equal"] { grid-template-columns: 1fr 1fr; }
    div[data-type="columns"][data-layout="2-sidebar"] { grid-template-columns: 35fr 65fr; }
    div[data-type="columns"][data-layout="3-equal"] { grid-template-columns: 1fr 1fr 1fr; }
    div[data-type="callout"] { margin: 16px 0; padding: 12px 14px; border-radius: 8px; border: 1px solid #cbd5e1; background: #f8fafc; }
    figure[data-type="smart-image"] { margin: 16px 0; }
    figure[data-type="smart-image"] img { max-width: 100%; height: auto; display: block; }
    figure[data-type="smart-image"] figcaption { font-size: 12px; color: #64748b; margin-top: 6px; text-align: center; }
    pre { background: #0f172a; color: #f8fafc; padding: 14px 16px; border-radius: 8px; overflow-x: auto; font-family: 'JetBrains Mono', monospace; font-size: 12.5px; }
    code { font-family: 'JetBrains Mono', monospace; background: #f4f4f5; padding: 2px 5px; border-radius: 4px; font-size: 0.9em; }
    pre code { background: transparent; padding: 0; }
    hr { border: none; border-top: 1px solid #e4e4e7; margin: 20px 0; }
    ul[data-type="taskList"] { list-style: none; padding-left: 0; }
    ul[data-type="taskList"] li { display: flex; gap: 8px; align-items: flex-start; }
    .folio-page-break, .folio-section-break { page-break-after: always; break-after: page; height: 0; overflow: hidden; }
    @media print { body { background: #fff; padding: 0; } main { border: none; padding: 0; max-width: none; } }
  </style>
</head>
<body>
  ${watermarkHtml}
  <main>
    <div class="content-layer">
      ${coverHtml}
      ${hasHeader && !cover?.enabled && !doc.settings.differentFirstPage ? renderRunningBar(headerZones, 'running-top') : ''}
      ${
        !hideBanner && (resolvedTitle.trim() || resolvedSubtitle.trim())
          ? `<header class="doc-header">${resolvedTitle.trim() ? `<h1>${escapeHtml(resolvedTitle)}</h1>` : ''}${
              resolvedSubtitle.trim() ? `<p class="subtitle">${escapeHtml(resolvedSubtitle)}</p>` : ''
            }</header>`
          : ''
      }
      <article>${safeBody}</article>
      ${hasFooter && !cover?.enabled && !doc.settings.differentFirstPage ? renderRunningBar(footerZones, 'running-bottom') : ''}
    </div>
  </main>
</body>
</html>`;
}

export interface TextMatchRange {
  start: number;
  end: number;
}

export function findMatchesInText(
  text: string,
  query: string,
  options: { matchCase?: boolean; wholeWord?: boolean } = {}
): TextMatchRange[] {
  if (!query) return [];
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = options.wholeWord ? `\\b${escaped}\\b` : escaped;
  const flags = options.matchCase ? 'g' : 'gi';
  const regex = new RegExp(pattern, flags);
  const ranges: TextMatchRange[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    if (match[0].length === 0) break;
    ranges.push({ start: match.index, end: match.index + match[0].length });
  }
  return ranges;
}
