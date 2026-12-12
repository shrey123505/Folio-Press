/**
 * Pure, deterministic helpers for DOM-measured vector PDF text layout
 * and OOXML DOCX section/watermark planning.
 *
 * Kept strictly DOM-free so every rule is fast and unit-testable via `node:test`.
 */

import type { PageSettings } from '../types/document';
import { computeSafeSpaceWidth } from './pdfTextLayout';

export type PdfBuiltInFont = 'helvetica' | 'times' | 'courier' | 'NotoDevanagari';
export type PdfFontStyle = 'normal' | 'bold' | 'italic' | 'bolditalic';
export type PdfTextAlign = 'left' | 'center' | 'right' | 'justify';

export interface DomWordBox {
  text: string;
  /** Bounding box relative to the sheet top-left in CSS pixels. */
  leftPx: number;
  topPx: number;
  rightPx: number;
  bottomPx: number;
  /** Computed alphabetic baseline Y relative to sheet top in CSS pixels. */
  baselinePx: number;
  /** Unique integer ID of the enclosing block/cell/column container. */
  blockId: number;
  blockLeftPx: number;
  blockRightPx: number;
  blockAlign: PdfTextAlign;
  fontFamily: PdfBuiltInFont;
  fontStyle: PdfFontStyle;
  fontSizePt: number;
  colorRgb: [number, number, number];
  underline: boolean;
  strike: boolean;
  href?: string;
  tocTargetPdfPage?: number;
  /** True for preformatted code lines where whitespace is preserved literally. */
  isPreformatted?: boolean;
}

export interface PdfMergedRun {
  text: string;
  domLeftPx: number;
  domRightPx: number;
  domTopPx: number;
  domBottomPx: number;
  baselinePx: number;
  fontFamily: PdfBuiltInFont;
  fontStyle: PdfFontStyle;
  fontSizePt: number;
  colorRgb: [number, number, number];
  underline: boolean;
  strike: boolean;
  href?: string;
  tocTargetPdfPage?: number;
  /** True when the browser rendered a real visual gap before this run on the same line. */
  precededBySpace: boolean;
  /** Raw DOM gap (px) from previous run's right edge on the same line. */
  domGapBeforePx: number;
}

export interface PdfPositionedRunDrawOp {
  text: string;
  xMm: number;
  baselineYMm: number;
  widthMm: number;
  fontFamily: PdfBuiltInFont;
  fontStyle: PdfFontStyle;
  fontSizePt: number;
  colorRgb: [number, number, number];
  underline: boolean;
  strike: boolean;
  href?: string;
  tocTargetPdfPage?: number;
  topMm: number;
  heightMm: number;
}

/**
 * Applies CSS `text-transform` while preserving exact character length where possible
 * so `Range` start/end offsets on the underlying DOM text node stay aligned.
 */
export function applyCssTextTransform(text: string, transform: string | null | undefined): string {
  if (!text || !transform) return text;
  const mode = transform.trim().toLowerCase();
  if (mode === 'uppercase') return text.toUpperCase();
  if (mode === 'lowercase') return text.toLowerCase();
  if (mode === 'capitalize') {
    return text.replace(/(^|\s)(\S)/g, (_, lead: string, ch: string) => `${lead}${ch.toUpperCase()}`);
  }
  return text;
}

/**
 * Normalizes characters that jsPDF's built-in WinAnsi fonts (`helvetica`, `times`, `courier`)
 * cannot encode directly while preserving full Latin-1, punctuation, smart quotes, em-dashes,
 * bullets, and Devanagari (when `NotoDevanagari` is active).
 */
export function normalizePdfWinAnsiText(text: string, fontFamily: PdfBuiltInFont): string {
  if (!text) return '';
  if (fontFamily === 'NotoDevanagari') return text;

  return text
    .replace(/\u00A0/g, ' ')
    .replace(/\u200B|\u200C|\u200D|\uFEFF/g, '')
    .replace(/[\u2010\u2011\u2012]/g, '-')
    .replace(/\u2212/g, '-')
    .replace(/\u2022/g, '\u2022')
    .replace(/\u2192/g, '->')
    .replace(/\u2190/g, '<-')
    .replace(/\u21D2/g, '=>')
    .replace(/\u2264/g, '<=')
    .replace(/\u2265/g, '>=')
    .replace(/\u2260/g, '!=')
    .replace(/\u2248/g, '~=')
    .replace(/\u221E/g, 'inf')
    .replace(/\u2713|\u2714/g, 'v')
    .replace(/\u2611/g, '[x]')
    .replace(/\u2610/g, '[ ]');
}

function isSameRunStyle(a: DomWordBox, b: DomWordBox): boolean {
  return (
    a.fontFamily === b.fontFamily &&
    a.fontStyle === b.fontStyle &&
    Math.abs(a.fontSizePt - b.fontSizePt) < 0.15 &&
    a.colorRgb[0] === b.colorRgb[0] &&
    a.colorRgb[1] === b.colorRgb[1] &&
    a.colorRgb[2] === b.colorRgb[2] &&
    a.underline === b.underline &&
    a.strike === b.strike &&
    a.href === b.href &&
    a.tocTargetPdfPage === b.tocTargetPdfPage
  );
}

/**
 * Merges words on the same visual line within a block into contiguous same-style runs
 * and positions them at exact mm coordinates matching the rendered Preview DOM.
 *
 * Key guarantees:
 * 1. Contiguous same-style words on a line (e.g. bold `"DATA"` + `"ANALYTICS"` or
 *    `"TABLE"` + `"OF"` + `"CONTENTS"`) are merged into ONE string (`"DATA ANALYTICS"`)
 *    so jsPDF emits real space characters in the PDF text stream — eliminating glued words.
 * 2. Style boundaries (`regular` -> `bold` -> `regular`) preserve exact inter-word spaces
 *    whenever the DOM gap >= 0.7px, and never inject spurious spaces before attached
 *    punctuation (`Patel,`).
 * 3. Block alignment (`left`, `center`, `right`, `justify`) anchors cleanly inside the
 *    exact DOM block/column/cell bounding box (including Column 2 right/center alignment).
 */
export function groupDomWordsIntoPdfRuns(
  words: DomWordBox[],
  options: {
    pxPerMm: number;
    measureTextMm: (
      text: string,
      fontFamily: PdfBuiltInFont,
      fontStyle: PdfFontStyle,
      fontSizePt: number
    ) => number;
  }
): PdfPositionedRunDrawOp[] {
  const { pxPerMm, measureTextMm } = options;
  if (words.length === 0) return [];

  // 1. Partition strictly by enclosing block/column/cell ID so adjacent columns or table cells never merge
  const byBlock = new Map<number, DomWordBox[]>();
  for (const w of words) {
    const arr = byBlock.get(w.blockId);
    if (arr) arr.push(w);
    else byBlock.set(w.blockId, [w]);
  }

  const allOps: PdfPositionedRunDrawOp[] = [];

  for (const blockWords of byBlock.values()) {
    // Sort vertically first, then left-to-right
    const sorted = blockWords.slice().sort((a, b) => {
      const dy = a.baselinePx - b.baselinePx;
      if (Math.abs(dy) > 3.5) return dy;
      return a.leftPx - b.leftPx;
    });

    // 2. Group words into visual lines within this block
    const lines: DomWordBox[][] = [];
    for (const word of sorted) {
      const lastLine = lines[lines.length - 1];
      if (!lastLine) {
        lines.push([word]);
        continue;
      }
      const ref = lastLine[0];
      const lineTolPx = Math.max(4.5, Math.max(ref.fontSizePt, word.fontSizePt) * 0.55);
      if (Math.abs(word.baselinePx - ref.baselinePx) <= lineTolPx) {
        lastLine.push(word);
      } else {
        lines.push([word]);
      }
    }

    // 3. Process each visual line
    for (const lineWords of lines) {
      lineWords.sort((a, b) => a.leftPx - b.leftPx);
      const first = lineWords[0];
      const blockAlign = first.blockAlign;
      const blockLeftMm = first.blockLeftPx / pxPerMm;
      const blockRightMm = Math.max(blockLeftMm + 4, first.blockRightPx / pxPerMm);
      const blockWidthMm = blockRightMm - blockLeftMm;

      // Determine whether this specific visual line is stretched full-width by CSS `text-align: justify`
      const lineDomLeftPx = lineWords[0].leftPx;
      const lineDomRightPx = lineWords[lineWords.length - 1].rightPx;
      const lineDomSpanPx = lineDomRightPx - lineDomLeftPx;
      const blockSpanPx = Math.max(1, first.blockRightPx - first.blockLeftPx);
      const isJustifiedFullLine =
        blockAlign === 'justify' &&
        lineWords.length >= 2 &&
        lineDomSpanPx >= blockSpanPx * 0.86;

      // Merge contiguous same-style words into runs (except on huge flex/grid gaps like dot-leader/TOC
      // or stretched justified lines where word positions should track DOM spacing cleanly).
      const runs: PdfMergedRun[] = [];
      for (const w of lineWords) {
        const cleanText = normalizePdfWinAnsiText(w.text, w.fontFamily);
        if (!cleanText) continue;

        const prev = runs[runs.length - 1];
        if (!prev) {
          runs.push({
            text: cleanText,
            domLeftPx: w.leftPx,
            domRightPx: w.rightPx,
            domTopPx: w.topPx,
            domBottomPx: w.bottomPx,
            baselinePx: w.baselinePx,
            fontFamily: w.fontFamily,
            fontStyle: w.fontStyle,
            fontSizePt: w.fontSizePt,
            colorRgb: w.colorRgb,
            underline: w.underline,
            strike: w.strike,
            href: w.href,
            tocTargetPdfPage: w.tocTargetPdfPage,
            precededBySpace: false,
            domGapBeforePx: 0,
          });
          continue;
        }

        const gapPx = w.leftPx - prev.domRightPx;
        const fontSizePx = w.fontSizePt / 0.75;
        // A real DOM space is >= 0.7px; a large structural gap (e.g. dot-leader / tab / flex split) is > 1.6em
        const hasRealSpace = gapPx >= 0.7;
        const isLargeStructuralGap = gapPx > Math.max(fontSizePx * 1.65, 18);

        // On non-justified lines (left / center / right / last line of justify), merge contiguous same-style
        // words separated by normal spaces into ONE string so jsPDF emits genuine spaces in the PDF text stream.
        const prevWordDummy: DomWordBox = {
          ...w,
          fontFamily: prev.fontFamily,
          fontStyle: prev.fontStyle,
          fontSizePt: prev.fontSizePt,
          colorRgb: prev.colorRgb,
          underline: prev.underline,
          strike: prev.strike,
          href: prev.href,
          tocTargetPdfPage: prev.tocTargetPdfPage,
        };

        if (
          !isJustifiedFullLine &&
          !w.isPreformatted &&
          !isLargeStructuralGap &&
          isSameRunStyle(prevWordDummy, w)
        ) {
          prev.text = hasRealSpace ? `${prev.text} ${cleanText}` : `${prev.text}${cleanText}`;
          prev.domRightPx = Math.max(prev.domRightPx, w.rightPx);
          prev.domTopPx = Math.min(prev.domTopPx, w.topPx);
          prev.domBottomPx = Math.max(prev.domBottomPx, w.bottomPx);
        } else {
          runs.push({
            text: cleanText,
            domLeftPx: w.leftPx,
            domRightPx: w.rightPx,
            domTopPx: w.topPx,
            domBottomPx: w.bottomPx,
            baselinePx: w.baselinePx,
            fontFamily: w.fontFamily,
            fontStyle: w.fontStyle,
            fontSizePt: w.fontSizePt,
            colorRgb: w.colorRgb,
            underline: w.underline,
            strike: w.strike,
            href: w.href,
            tocTargetPdfPage: w.tocTargetPdfPage,
            precededBySpace: hasRealSpace,
            domGapBeforePx: Math.max(0, gapPx),
          });
        }
      }

      if (runs.length === 0) continue;

      // Split into independent horizontal clusters whenever a large structural gap separates items
      // (e.g., Dot-Leader Title on the left and Page Number on the right, or 3-zone header spans).
      const clusters: PdfMergedRun[][] = [[]];
      for (const r of runs) {
        const currentCluster = clusters[clusters.length - 1];
        const fontSizePx = r.fontSizePt / 0.75;
        if (currentCluster.length > 0 && r.domGapBeforePx > Math.max(fontSizePx * 1.65, 18)) {
          clusters.push([r]);
        } else {
          currentCluster.push(r);
        }
      }

      for (const cluster of clusters) {
        const clusterDomLeftMm = cluster[0].domLeftPx / pxPerMm;
        const clusterDomRightMm = cluster[cluster.length - 1].domRightPx / pxPerMm;
        const clusterDomWidthMm = Math.max(0.5, clusterDomRightMm - clusterDomLeftMm);
        const isMultiClusterLine = clusters.length > 1;

        const measureClusterAtScale = (scale: number) => {
          const widths: number[] = [];
          const gaps: number[] = [];
          let totalW = 0;

          for (let i = 0; i < cluster.length; i += 1) {
            const run = cluster[i];
            const pt = run.fontSizePt * scale;
            const wMm = measureTextMm(run.text, run.fontFamily, run.fontStyle, pt);
            widths.push(wMm);

            let gapMm = 0;
            if (i > 0 && run.precededBySpace) {
              const safeSpace = computeSafeSpaceWidth(
                (t) => measureTextMm(t, run.fontFamily, run.fontStyle, pt),
                pt
              );
              const prevRun = cluster[i - 1];
              const exitingBold =
                prevRun.fontStyle.includes('bold') && !run.fontStyle.includes('bold');
              const styleBoundaryFloor = safeSpace * 1.18 + (exitingBold ? 0.22 : 0);
              const domGapMm = run.domGapBeforePx / pxPerMm;
              gapMm = isJustifiedFullLine
                ? Math.max(safeSpace, domGapMm)
                : Math.max(styleBoundaryFloor, Math.min(domGapMm, safeSpace * 1.55));
            }
            gaps.push(gapMm);
            totalW += gapMm + wMm;
          }
          return { widths, gaps, totalW };
        };

        // Measure at 1.0 scale; if built-in PDF font is wider than available block width, gently fit
        let fontScale = 1.0;
        let measured = measureClusterAtScale(1.0);
        const maxAllowedW = isMultiClusterLine
          ? Math.max(clusterDomWidthMm * 1.15, 6)
          : Math.max(blockWidthMm - (blockAlign === 'left' ? Math.max(0, clusterDomLeftMm - blockLeftMm) : 0), 8);

        if (measured.totalW > maxAllowedW * 1.01 && measured.totalW > 4) {
          fontScale = Math.max(0.86, maxAllowedW / measured.totalW);
          measured = measureClusterAtScale(fontScale);
        }

        // Compute exact starting X coordinate for this cluster
        let cursorX = clusterDomLeftMm;
        let extraJustifyPerSpace = 0;

        if (isMultiClusterLine) {
          // For split clusters (e.g., dot-leader page number on far right):
          // if cluster touches block right edge, right-align it cleanly to clusterDomRightMm!
          if (Math.abs(clusterDomRightMm - blockRightMm) < 3.0 && clusterDomLeftMm > blockLeftMm + blockWidthMm * 0.4) {
            cursorX = Math.max(blockLeftMm, clusterDomRightMm - measured.totalW);
          } else {
            cursorX = clusterDomLeftMm;
          }
        } else if (blockAlign === 'center') {
          const domCenterMm = (clusterDomLeftMm + clusterDomRightMm) / 2;
          cursorX = domCenterMm - measured.totalW / 2;
          // Keep cleanly inside block bounds
          if (cursorX < blockLeftMm) cursorX = blockLeftMm;
          if (cursorX + measured.totalW > blockRightMm) {
            cursorX = Math.max(blockLeftMm, blockRightMm - measured.totalW);
          }
        } else if (blockAlign === 'right') {
          cursorX = Math.max(blockLeftMm, clusterDomRightMm - measured.totalW);
        } else if (isJustifiedFullLine) {
          cursorX = clusterDomLeftMm;
          const spaceCount = cluster.filter((r, idx) => idx > 0 && r.precededBySpace).length;
          const slack = clusterDomWidthMm - measured.totalW;
          if (spaceCount > 0 && slack > 0 && slack < clusterDomWidthMm * 0.45) {
            extraJustifyPerSpace = slack / spaceCount;
          }
        } else {
          cursorX = clusterDomLeftMm;
        }

        for (let i = 0; i < cluster.length; i += 1) {
          const run = cluster[i];
          if (i > 0) {
            cursorX += measured.gaps[i] + (run.precededBySpace ? extraJustifyPerSpace : 0);
          }
          const pt = run.fontSizePt * fontScale;
          const drawW = measured.widths[i];
          const baselineYMm = run.baselinePx / pxPerMm;
          const topMm = run.domTopPx / pxPerMm;
          const heightMm = Math.max(pt * 0.352778, (run.domBottomPx - run.domTopPx) / pxPerMm);

          allOps.push({
            text: run.text,
            xMm: cursorX,
            baselineYMm,
            widthMm: drawW,
            fontFamily: run.fontFamily,
            fontStyle: run.fontStyle,
            fontSizePt: pt,
            colorRgb: run.colorRgb,
            underline: run.underline,
            strike: run.strike,
            href: run.href,
            tocTargetPdfPage: run.tocTargetPdfPage,
            topMm,
            heightMm,
          });

          cursorX += drawW;
        }
      }
    }
  }

  return allOps;
}

export interface PlannedDocxSection {
  /** Logical document section index (0-based, increments on explicit Section Breaks). */
  logicalSectionIndex: number;
  /** True for the dedicated Page 1 section split off when `differentFirstPage` + custom Page 2 start is active. */
  isDifferentFirstPageLead: boolean;
  /** True when running header & footer text should be suppressed on this section. */
  suppressChrome: boolean;
  /** True when the section uses Word's `titlePage` flag (different first page within the same section). */
  titlePage: boolean;
  /** True when the default header of this section should include the active watermark. */
  includeWatermarkOnDefaultHeader: boolean;
  /** True when the first-page header (only when `titlePage` is true) should include the watermark. */
  includeWatermarkOnFirstHeader: boolean;
  /** Explicit positive `w:pgNumType w:start` value (>= 1), or undefined to continue from previous section. NEVER 0! */
  pageNumberStart?: number;
  pageNumberFormat: PageSettings['pageNumberFormat'];
}

/**
 * Pure OOXML section & watermark planner for Export DOCX.
 * Eliminates the invalid `w:start="0"` hack when `differentFirstPage` + `differentFirstPageStartNumber`
 * is active by cleanly splitting Page 1 into a dedicated lead section with no headers/footers,
 * followed by a Next Page section whose `pageNumberStart` is the exact positive start number
 * (e.g., `1` -> `i` in `lowerRoman`).
 */
export function planDocxSections(params: {
  settings: PageSettings;
  logicalSectionCount: number;
  hasPage2InFirstSection: boolean;
  hasWatermark: boolean;
}): PlannedDocxSection[] {
  const { settings, logicalSectionCount, hasPage2InFirstSection, hasWatermark } = params;
  const hasCover = Boolean(settings.coverPage?.enabled);
  const excludeCover = Boolean(hasCover && settings.excludeCoverFromPageNumbers !== false);
  const hideWmOnP1 = Boolean(hasWatermark && settings.watermark?.hideOnFirstPage);

  const customPage2Start =
    !hasCover &&
    settings.differentFirstPage &&
    typeof settings.differentFirstPageStartNumber === 'number' &&
    Number.isFinite(settings.differentFirstPageStartNumber) &&
    settings.differentFirstPageStartNumber >= 1
      ? Math.floor(settings.differentFirstPageStartNumber)
      : null;

  const plans: PlannedDocxSection[] = [];
  const count = Math.max(1, logicalSectionCount);

  for (let secIdx = 0; secIdx < count; secIdx += 1) {
    const secOverride = settings.sectionSettings?.[secIdx];
    const fmt = secOverride?.pageNumberFormat ?? settings.pageNumberFormat ?? 'page_x_of_y';

    if (secIdx === 0 && !hasCover && settings.differentFirstPage && customPage2Start !== null) {
      // Dedicated Lead Section for Page 1 (no running header/footer, no invalid start=0)
      plans.push({
        logicalSectionIndex: 0,
        isDifferentFirstPageLead: true,
        suppressChrome: true,
        titlePage: false,
        includeWatermarkOnDefaultHeader: hasWatermark && !hideWmOnP1,
        includeWatermarkOnFirstHeader: false,
        pageNumberStart: undefined,
        pageNumberFormat: fmt,
      });

      // Body continuation section (Page 2+) starting cleanly at customPage2Start (e.g. 1 -> 'i')
      if (hasPage2InFirstSection) {
        plans.push({
          logicalSectionIndex: 0,
          isDifferentFirstPageLead: false,
          suppressChrome: false,
          titlePage: false,
          includeWatermarkOnDefaultHeader: hasWatermark,
          includeWatermarkOnFirstHeader: false,
          pageNumberStart: customPage2Start,
          pageNumberFormat: fmt,
        });
      }
      continue;
    }

    const isFirstPhysicalSection = !hasCover && secIdx === 0;
    const useTitlePage = Boolean(
      isFirstPhysicalSection && (settings.differentFirstPage || hideWmOnP1)
    );

    const startNum =
      secIdx === 0
        ? hasCover
          ? excludeCover
            ? 1
            : 2
          : 1
        : secOverride?.restartNumbering
        ? Math.max(1, Math.floor(secOverride.startAt ?? 1))
        : undefined;

    plans.push({
      logicalSectionIndex: secIdx,
      isDifferentFirstPageLead: false,
      suppressChrome: false,
      titlePage: useTitlePage,
      includeWatermarkOnDefaultHeader: hasWatermark,
      includeWatermarkOnFirstHeader: hasWatermark && !hideWmOnP1,
      pageNumberStart: startNum,
      pageNumberFormat: fmt,
    });
  }

  return plans;
}
