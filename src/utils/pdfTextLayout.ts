/**
 * Pure, deterministic inline text measurement and line-wrapping layout engine
 * for jsPDF export.
 *
 * Solves two chronic jsPDF typography bugs:
 * 1. Standard PDF fonts (Times, Helvetica, Courier) under-measure or drop
 *    trailing/leading spaces at style transitions (e.g., regular -> bold),
 *    causing words to collide (`entitled"DATA`, `Pateland`).
 * 2. Wrapped lines lacked true justification, leading-space indentation
 *    preservation, and per-span inline font-size support.
 */

export interface PdfStyleSpec {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  code: boolean;
  color?: string;
  highlight?: string;
  href?: string;
  fontSizePt?: number;
  fontFamily?: string;
}

export interface PdfStyledSpan extends PdfStyleSpec {
  text: string;
}

export interface PdfMeasuredToken {
  text: string;
  span: PdfStyledSpan;
  isSpace: boolean;
  width: number;
  fontSizePt: number;
}

export interface PdfLayoutLine {
  tokens: PdfMeasuredToken[];
  /** Natural width of tokens on this line (excluding any justification expansion). */
  naturalWidth: number;
  /** Leading indent offset applied to this line in mm (firstLineIndentMm on line 0). */
  indentOffsetMm: number;
  /** True when line ended due to soft word-wrap (eligible for justify), false on explicit \n or last line. */
  isSoftWrapped: boolean;
  /** Maximum font size (pt) present on this line (used to scale line height cleanly). */
  maxFontSizePt: number;
}

export interface PdfPositionedDrawOp {
  x: number;
  width: number;
  text: string;
  span: PdfStyledSpan;
  fontSizePt: number;
  isSpace: boolean;
}

export type PdfAlign = 'left' | 'center' | 'right' | 'justify';

/**
 * Computes a safe, non-collapsing width for a single ASCII space character
 * using the active jsPDF font state. Guards against standard PDF fonts
 * reporting 0 or shrunken widths for standalone spaces.
 */
export function computeSafeSpaceWidth(
  measureRaw: (text: string) => number,
  fontSizePt: number
): number {
  const direct = measureRaw(' ');
  const pairDiff = measureRaw('a b') - measureRaw('ab');
  // 1 pt = 0.352778 mm; a typical word space is ~0.25–0.32 em => ~0.095–0.12 mm per pt
  const minFloor = Math.max(0.7, fontSizePt * 0.095);
  return Math.max(direct, pairDiff, minFloor);
}

/**
 * Measures any text string safely by splitting leading and trailing spaces
 * away from the core glyph run so jsPDF never drops whitespace at span edges.
 */
export function measureSafeTextWidth(
  text: string,
  measureRaw: (text: string) => number,
  fontSizePt: number
): number {
  if (!text) return 0;
  const normalized = text.replace(/\u00A0/g, ' ');
  const spaceW = computeSafeSpaceWidth(measureRaw, fontSizePt);

  if (/^\s+$/.test(normalized)) {
    return normalized.length * spaceW;
  }

  const leadingMatch = normalized.match(/^(\s+)/);
  const trailingMatch = normalized.match(/(\s+)$/);
  const leadingLen = leadingMatch ? leadingMatch[1].length : 0;
  const trailingLen = trailingMatch ? trailingMatch[1].length : 0;
  const core = normalized.slice(leadingLen, normalized.length - trailingLen);

  // Measure internal spaces safely too when multiple consecutive spaces appear inside core
  const coreW = core ? measureRaw(core) : 0;
  return leadingLen * spaceW + coreW + trailingLen * spaceW;
}

export function isSamePdfSpanStyle(a: PdfStyleSpec, b: PdfStyleSpec): boolean {
  return (
    a.bold === b.bold &&
    a.italic === b.italic &&
    a.underline === b.underline &&
    a.strike === b.strike &&
    a.code === b.code &&
    a.color === b.color &&
    a.highlight === b.highlight &&
    a.href === b.href &&
    a.fontSizePt === b.fontSizePt &&
    a.fontFamily === b.fontFamily
  );
}

export interface LayoutStyledLinesOptions {
  maxWidthMm: number;
  baseFontSizePt: number;
  firstLineIndentMm?: number;
  preserveLeadingSpaces?: boolean;
  /**
   * Callback that measures a text chunk under a given span & font size.
   * Must return width in mm.
   */
  measureChunk: (text: string, span: PdfStyledSpan, fontSizePt: number) => number;
  /**
   * Callback returning a single space width in mm under a given span & font size.
   */
  measureSpace: (span: PdfStyledSpan, fontSizePt: number) => number;
}

/**
 * Wraps styled inline spans into visual lines with guaranteed non-collapsing
 * inter-span whitespace, preserved leading spaces, and soft-wrap tracking.
 */
export function layoutStyledLines(
  spans: PdfStyledSpan[],
  options: LayoutStyledLinesOptions
): PdfLayoutLine[] {
  const {
    maxWidthMm,
    baseFontSizePt,
    firstLineIndentMm = 0,
    preserveLeadingSpaces = true,
    measureChunk,
    measureSpace,
  } = options;

  const safeMaxW = Math.max(8, maxWidthMm);
  const lines: Array<{
    tokens: PdfMeasuredToken[];
    indentOffsetMm: number;
    isSoftWrapped: boolean;
    atLogicalLineStart: boolean;
    currentWidth: number;
  }> = [
    {
      tokens: [],
      indentOffsetMm: firstLineIndentMm,
      isSoftWrapped: false,
      atLogicalLineStart: true,
      currentWidth: firstLineIndentMm,
    },
  ];

  const activeLine = () => lines[lines.length - 1];

  const pushNewLine = (softWrapped: boolean) => {
    activeLine().isSoftWrapped = softWrapped;
    lines.push({
      tokens: [],
      indentOffsetMm: 0,
      isSoftWrapped: false,
      atLogicalLineStart: !softWrapped,
      currentWidth: 0,
    });
  };

  for (const span of spans) {
    const spanFontSize = span.fontSizePt && span.fontSizePt > 0 ? span.fontSizePt : baseFontSizePt;
    const parts = span.text.split(/(\n)/);

    for (const part of parts) {
      if (part === '\n') {
        pushNewLine(false);
        continue;
      }
      if (!part) continue;

      const normalized = part.replace(/\u00A0/g, ' ');
      const spaceW = measureSpace(span, spanFontSize);
      // Split into alternating runs of whitespace and non-whitespace tokens
      const rawPieces = normalized.split(/(\s+)/).filter((p) => p.length > 0);

      for (const piece of rawPieces) {
        const isSpace = /^\s+$/.test(piece);
        const line = activeLine();

        if (isSpace) {
          // Leading spaces at the start of a logical line (paragraph start or after <br>)
          // are preserved when preserveLeadingSpaces is enabled (e.g., manual indent / &nbsp;).
          if (line.tokens.length === 0) {
            if (preserveLeadingSpaces && line.atLogicalLineStart) {
              const count = Math.min(piece.length, 24);
              const w = count * spaceW;
              if (line.currentWidth + w < safeMaxW * 0.85) {
                line.tokens.push({
                  text: ' '.repeat(count),
                  span,
                  isSpace: true,
                  width: w,
                  fontSizePt: spanFontSize,
                });
                line.currentWidth += w;
              }
            }
            continue;
          }

          // Avoid duplicate consecutive space tokens at span boundaries
          const prev = line.tokens[line.tokens.length - 1];
          if (prev && prev.isSpace) {
            // Preserve intentional multi-space gaps (>1 spaces) if explicit
            if (piece.length > 1) {
              const extraSpaces = Math.min(piece.length - 1, 12);
              const extraW = extraSpaces * spaceW;
              if (line.currentWidth + extraW <= safeMaxW) {
                line.tokens.push({
                  text: ' '.repeat(extraSpaces),
                  span,
                  isSpace: true,
                  width: extraW,
                  fontSizePt: spanFontSize,
                });
                line.currentWidth += extraW;
              }
            }
            continue;
          }

          // Standard single space or explicit multi-space gap between words
          const count = piece.length === 1 ? 1 : Math.min(piece.length, 12);
          const w = count * spaceW;
          if (line.currentWidth + w > safeMaxW && line.tokens.some((t) => !t.isSpace)) {
            // Do not wrap a trailing space onto the next line; the next word will start the new line
            pushNewLine(true);
            continue;
          }
          line.tokens.push({
            text: ' '.repeat(count),
            span,
            isSpace: true,
            width: w,
            fontSizePt: spanFontSize,
          });
          line.currentWidth += w;
          continue;
        }

        // Non-whitespace word token
        const wordW = measureChunk(piece, span, spanFontSize);
        const hasVisibleTokens = line.tokens.some((t) => !t.isSpace);

        if (hasVisibleTokens && line.currentWidth + wordW > safeMaxW) {
          pushNewLine(true);
        }

        const targetLine = activeLine();
        targetLine.tokens.push({
          text: piece,
          span,
          isSpace: false,
          width: wordW,
          fontSizePt: spanFontSize,
        });
        targetLine.currentWidth += wordW;
        targetLine.atLogicalLineStart = false;
      }
    }
  }

  return lines.map((line) => {
    // Trim trailing whitespace tokens on every line
    const trimmed = line.tokens.slice();
    while (trimmed.length > 0 && trimmed[trimmed.length - 1].isSpace) {
      trimmed.pop();
    }
    const naturalWidth = trimmed.reduce((sum, t) => sum + t.width, 0);
    const maxFontSizePt = trimmed.reduce(
      (max, t) => Math.max(max, t.fontSizePt),
      baseFontSizePt
    );
    return {
      tokens: trimmed,
      naturalWidth,
      indentOffsetMm: line.indentOffsetMm,
      isSoftWrapped: line.isSoftWrapped,
      maxFontSizePt,
    };
  });
}

/**
 * Converts a wrapped `PdfLayoutLine` into exact X-positioned draw operations,
 * handling `left`, `center`, `right`, and true `justify` alignment while
 * keeping spaces strictly separated from style boundaries so words NEVER collide.
 */
export function positionLineTokens(
  line: PdfLayoutLine,
  startX: number,
  maxWidthMm: number,
  align: PdfAlign
): PdfPositionedDrawOp[] {
  const { tokens, naturalWidth, indentOffsetMm, isSoftWrapped } = line;
  if (tokens.length === 0) return [];

  // Count leading space tokens (do not expand leading indent spaces when justifying)
  let firstWordIdx = 0;
  while (firstWordIdx < tokens.length && tokens[firstWordIdx].isSpace) {
    firstWordIdx += 1;
  }

  // Count inter-word space tokens eligible for justification expansion
  let justifySpaceCount = 0;
  for (let i = firstWordIdx; i < tokens.length; i += 1) {
    if (tokens[i].isSpace) justifySpaceCount += 1;
  }

  const availWidth = Math.max(8, maxWidthMm - indentOffsetMm);
  let extraPerSpace = 0;
  if (align === 'justify' && isSoftWrapped && justifySpaceCount > 0) {
    const slack = availWidth - naturalWidth;
    if (slack > 0 && slack < availWidth * 0.45) {
      extraPerSpace = Math.min(slack / justifySpaceCount, 4.5);
    }
  }

  let cursorX = startX + indentOffsetMm;
  if (align === 'center') {
    cursorX = startX + Math.max(0, (maxWidthMm - naturalWidth) / 2);
  } else if (align === 'right') {
    cursorX = startX + Math.max(0, maxWidthMm - naturalWidth);
  }

  const ops: PdfPositionedDrawOp[] = [];

  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    const isInterWordSpace = tok.isSpace && i >= firstWordIdx;
    const tokWidth = tok.width + (isInterWordSpace ? extraPerSpace : 0);

    // If non-justifying and both previous & current are non-space? No: keep space tokens
    // explicit so cursorX advances by exact measured space width, and only draw non-space
    // tokens (plus highlight/underline/strike spans across spaces if styled!).
    ops.push({
      x: cursorX,
      width: tokWidth,
      text: tok.text,
      span: tok.span,
      fontSizePt: tok.fontSizePt,
      isSpace: tok.isSpace,
    });
    cursorX += tokWidth;
  }

  return ops;
}
