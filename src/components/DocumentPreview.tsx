import { useEffect, useMemo, useRef } from 'react';
import { Printer } from 'lucide-react';
import type { DarkPaperMode, StudioDocument, ThemeMode } from '../types/document';
import { defaultChartSpec, renderChartSvg, type ChartSpec } from '../utils/chartSvg';
import {
  composeRunningFooterZones,
  escapeHtml,
  extractOutlineFromHtml,
  formatTocPageNumber,
  getPaperDimensionsMm,
  paginateHtmlForPreview,
  resolveHtmlTableFormulas,
  resolveMarginsMm,
  resolvePaperAccentHex,
  resolveWatermarkImage,
  resolveWatermarkText,
  sanitizeHtmlFragment,
} from '../utils/documentEngine';
import { resolveMediaObjectUrl } from '../utils/mediaStore';
import { buildDocVariableContext, resolveSmartVariables } from '../utils/smartVariables';
import { CoverPageView } from './CoverPageView';

interface DocumentPreviewProps {
  doc: StudioDocument;
  theme: ThemeMode;
  darkPaperMode: DarkPaperMode;
  zoom: number;
  fitWidth: boolean;
  onPrintVectorPdf: () => void;
  compact?: boolean;
  isMobile?: boolean;
}

function hydratePreviewHtml(params: {
  rawHtml: string;
  doc: StudioDocument;
  displayPageNum: number;
  displayTotalPages: number;
  headingStartOffset: number;
  headingPageMap: number[];
  headingPageLabels: string[];
  coverPageOffset: number;
}): { html: string; headingsConsumed: number } {
  const {
    rawHtml,
    doc,
    displayPageNum,
    displayTotalPages,
    headingStartOffset,
    headingPageMap,
    headingPageLabels,
    coverPageOffset,
  } = params;
  const ctx = buildDocVariableContext(doc, displayPageNum, displayTotalPages);
  let html = resolveSmartVariables(rawHtml, ctx, true);
  html = resolveHtmlTableFormulas(html);
  html = sanitizeHtmlFragment(html);

  if (typeof DOMParser === 'undefined') {
    return { html, headingsConsumed: 0 };
  }
  const parser = new DOMParser();
  const parsed = parser.parseFromString(html, 'text/html');

  // Assign deterministic IDs onto h1/h2/h3 headings so clickable TOC entries jump smoothly
  let headingsConsumed = 0;
  parsed.body.querySelectorAll('h1, h2, h3').forEach((hEl) => {
    if (!(hEl.textContent || '').trim()) return;
    const globalIdx = headingStartOffset + headingsConsumed;
    hEl.setAttribute('id', `preview-h-${globalIdx}`);
    headingsConsumed += 1;
  });

  // Render embedded SVG Charts
  parsed.body.querySelectorAll('div[data-type="chart-block"]').forEach((el) => {
    const specRaw = el.getAttribute('data-spec') || '';
    let spec: ChartSpec = defaultChartSpec('bar');
    try {
      spec = { ...spec, ...(JSON.parse(specRaw) as Partial<ChartSpec>) };
    } catch {
      // fallback default spec
    }
    el.innerHTML = renderChartSvg(spec);
  });

  // Render cached Mermaid Diagram SVGs
  parsed.body.querySelectorAll('div[data-type="mermaid-diagram"]').forEach((el) => {
    const svg = el.getAttribute('data-svg') || '';
    if (svg && svg.includes('<svg')) {
      el.innerHTML = svg;
    }
  });

  // Render transparent publication-grade clickable Auto Table of Contents
  const outline = extractOutlineFromHtml(doc.contentHtml);
  parsed.body.querySelectorAll('div[data-type="toc-block"], div[data-type="toc"]').forEach((el) => {
    el.setAttribute('class', 'folio-toc-block');
    if (outline.length === 0) {
      el.innerHTML =
        '<div class="folio-toc-heading">Table of Contents</div><div style="font-size:12px;opacity:0.6;">Add headings to populate contents.</div>';
      return;
    }
    const rows = outline
      .map((h, i) => {
        const bodyPage = headingPageMap[i] ?? 1;
        const pageStr =
          headingPageLabels[i] ?? formatTocPageNumber(bodyPage + coverPageOffset, doc.settings);
        const indent = h.level === 1 ? 0 : h.level === 2 ? 14 : 28;
        const weight = h.level === 1 ? 700 : h.level === 2 ? 500 : 400;
        const opacity = h.level === 3 ? 0.78 : 1;
        const safeText = escapeHtml(resolveSmartVariables(h.text, ctx));
        return `<button type="button" data-toc-jump="${i}" class="folio-toc-row" style="padding-left:${indent}px;font-weight:${weight};opacity:${opacity};"><span>${safeText}</span><span class="folio-toc-leader" aria-hidden="true"></span><span class="folio-toc-page">${escapeHtml(
          pageStr
        )}</span></button>`;
      })
      .join('');
    el.innerHTML = `<div class="folio-toc-heading">Table of Contents</div>${rows}`;
  });

  return { html: parsed.body.innerHTML, headingsConsumed };
}

export function DocumentPreview({
  doc,
  theme,
  darkPaperMode,
  zoom,
  fitWidth,
  onPrintVectorPdf,
  compact = false,
  isMobile = false,
}: DocumentPreviewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const { settings } = doc;
  const dims = getPaperDimensionsMm(settings.paperSize, settings.orientation);
  const margins = resolveMarginsMm(settings);
  const isNightPaper = theme === 'dark' && darkPaperMode === 'night';
  const accentHex = resolvePaperAccentHex(settings, isNightPaper);
  const watermarkText = resolveWatermarkText(settings);
  const watermarkImage = resolveWatermarkImage(settings);

  const hasCover = Boolean(settings.coverPage?.enabled);
  const hideBanner = Boolean(hasCover && settings.coverPage.hideTitleBannerWithCover !== false);
  const hasBanner = !hideBanner && Boolean(doc.title.trim() || doc.subtitle.trim());
  const excludeCoverFromNum = Boolean(hasCover && settings.excludeCoverFromPageNumbers !== false);
  const coverPageOffset = hasCover && !excludeCoverFromNum ? 1 : 0;

  const paginated = useMemo(
    () => paginateHtmlForPreview(doc.contentHtml, settings, hasBanner),
    [doc.contentHtml, settings, hasBanner]
  );
  const totalPhysicalSheets = paginated.sheets.length + (hasCover ? 1 : 0);
  const coverTotalPages = Math.max(1, paginated.sheets.length + coverPageOffset);

  const pxPerMm = compact ? 3.1 : 3.65;
  const pageWidthPx = Math.round(dims.width * pxPerMm);
  const pageMinHeightPx = Math.round(dims.height * pxPerMm);
  const effectiveScale = compact ? 1 : fitWidth ? 1 : zoom;

  const fontClass =
    settings.fontTheme === 'academic'
      ? 'doc-font-academic'
      : settings.fontTheme === 'editorial'
      ? 'doc-font-editorial'
      : settings.fontTheme === 'technical'
      ? 'doc-font-technical'
      : 'doc-font-modern';

  const paperSurfaceClass = isNightPaper ? 'folio-paper-night' : 'folio-paper-white';

  // Pre-compute hydrated HTML for each sheet with cumulative heading IDs & section-aware metadata
  const hydratedSheets = useMemo(() => {
    let runningHeadingIdx = 0;
    return paginated.sheets.map((sheet) => {
      const result = hydratePreviewHtml({
        rawHtml: sheet.html,
        doc,
        displayPageNum: sheet.displayPageNum,
        displayTotalPages: sheet.displayTotalPages,
        headingStartOffset: runningHeadingIdx,
        headingPageMap: paginated.headingPageMap,
        headingPageLabels: paginated.headingPageLabels,
        coverPageOffset,
      });
      runningHeadingIdx += result.headingsConsumed;
      return {
        sheet,
        hydratedHtml: result.html,
      };
    });
  }, [paginated, doc, coverPageOffset]);

  // Post-render hydrate IndexedDB smart images + KaTeX equations lazily inside Preview DOM
  useEffect(() => {
    const root = containerRef.current;
    if (!root) return;
    let active = true;

    const mediaImgs = Array.from(root.querySelectorAll<HTMLImageElement>('img[data-media-id]'));
    mediaImgs.forEach((img) => {
      const mediaId = img.getAttribute('data-media-id');
      if (!mediaId) return;
      resolveMediaObjectUrl(mediaId).then((url) => {
        if (active && url) img.src = url;
      });
    });

    const mathNodes = Array.from(
      root.querySelectorAll<HTMLElement>('[data-type="math-block"], [data-type="inline-math"]')
    );
    if (mathNodes.length > 0) {
      Promise.all([import('katex'), import('katex/dist/katex.min.css')])
        .then(([katexMod]) => {
          if (!active) return;
          const katex = katexMod.default;
          mathNodes.forEach((node) => {
            const latex = node.getAttribute('data-latex') || '';
            const displayMode = node.getAttribute('data-type') === 'math-block';
            if (!latex) return;
            try {
              node.innerHTML = katex.renderToString(latex, {
                displayMode,
                throwOnError: false,
              });
            } catch {
              // keep text fallback
            }
          });
        })
        .catch(() => {
          // ignore
        });
    }

    return () => {
      active = false;
    };
  }, [doc.contentHtml, doc.variables, settings.coverPage?.enabled, hydratedSheets.length]);

  const handlePreviewClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement | null;
    const tocBtn = target?.closest?.<HTMLElement>('[data-toc-jump]');
    if (!tocBtn) return;
    const idx = tocBtn.getAttribute('data-toc-jump');
    if (idx == null) return;
    const root = containerRef.current;
    const headingEl = root?.querySelector<HTMLElement>(`#preview-h-${idx}`);
    if (headingEl) {
      headingEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const marginScale = compact ? 0.65 : 1;
  const padTopPx = isMobile ? 24 : Math.round(margins.top * pxPerMm * marginScale);
  const padRightPx = isMobile ? 18 : Math.round(margins.right * pxPerMm * marginScale);
  const padBottomPx = isMobile ? 26 : Math.round(margins.bottom * pxPerMm * marginScale);
  const padLeftPx = isMobile ? 18 : Math.round(margins.left * pxPerMm * marginScale);

  const renderWatermarkOverlay = (isFirstPhysicalPage: boolean) => {
    const suppress = Boolean(settings.watermark?.hideOnFirstPage && isFirstPhysicalPage);
    if (suppress) return null;
    if (watermarkImage) {
      return (
        <div
          aria-hidden="true"
          data-testid="preview-image-watermark"
          className="pointer-events-none absolute inset-0 z-0 flex items-center justify-center overflow-hidden select-none"
        >
          <img
            src={watermarkImage.dataUrl}
            alt=""
            style={{
              width: `${watermarkImage.scalePct}%`,
              maxWidth: `${watermarkImage.scalePct}%`,
              maxHeight: `${watermarkImage.scalePct}%`,
              opacity: watermarkImage.opacity,
              filter: watermarkImage.washout
                ? 'grayscale(35%) contrast(75%) brightness(120%)'
                : undefined,
            }}
            className="object-contain"
          />
        </div>
      );
    }
    if (watermarkText) {
      return (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 flex items-center justify-center overflow-hidden select-none"
        >
          <span
            className="-rotate-35 text-center font-extrabold uppercase tracking-[0.22em]"
            style={{
              fontSize: compact ? '42px' : '64px',
              color: settings.watermark?.color || '#64748B',
              opacity: settings.watermark?.opacity ?? 0.12,
            }}
          >
            {watermarkText}
          </span>
        </div>
      );
    }
    return null;
  };

  return (
    <div
      style={!compact && !fitWidth && !isMobile ? {minWidth: Math.ceil(pageWidthPx * effectiveScale) + 40} : undefined}
      className={`flex w-full flex-col items-center ${
        isMobile ? 'px-2.5 py-3' : compact ? 'px-4 py-4' : 'px-5 py-6'
      }`}
    >
      <div className="no-print mb-3 flex w-full max-w-[780px] flex-wrap items-center justify-between gap-2 sm:mb-4 sm:gap-3">
        <div className="text-xs text-[#64748B] tabular-nums dark:text-[#94A3B8]">
          <span>
            {dims.label} · {settings.orientation === 'portrait' ? 'Portrait' : 'Landscape'}
          </span>
          <span aria-hidden="true" className="mx-1.5">
            ·
          </span>
          <span data-testid="preview-sheet-count">
            {totalPhysicalSheets} {totalPhysicalSheets === 1 ? 'sheet' : 'sheets'}
          </span>
        </div>

        <button
          type="button"
          onClick={onPrintVectorPdf}
          className="inline-flex h-7 items-center gap-1.5 rounded-md border border-[#E2E6EC] bg-white px-2.5 text-xs font-medium text-[#111827] transition-colors hover:bg-[#F8F9FB] dark:border-[#2A303C] dark:bg-[#1E222B] dark:text-[#F1F5F9] dark:hover:bg-[#2A303C]"
        >
          <Printer className="h-3.5 w-3.5" />
          <span>Print / Vector PDF</span>
        </button>
      </div>

      <div
        ref={containerRef}
        data-testid="preview-pages"
        onClick={handlePreviewClick}
        className="flex w-full flex-col items-center gap-5 sm:gap-6"
        style={{
          transform:
            !compact && !fitWidth && !isMobile && effectiveScale !== 1
              ? `scale(${effectiveScale})`
              : undefined,
          transformOrigin: 'top center',
        }}
      >
        {/* Optional Cover Page Sheet (Page 1, suppresses headers/footers) */}
        {hasCover && (
          <article
            id="preview-page-cover"
            aria-label={`Cover Page (Sheet 1 of ${totalPhysicalSheets})`}
            className={`print-only-surface print-page-break relative flex flex-col justify-between overflow-hidden rounded-[4px] border ${paperSurfaceClass} ${fontClass}`}
            style={{
              width: compact || fitWidth || isMobile ? '100%' : `${pageWidthPx}px`,
              maxWidth: `${pageWidthPx}px`,
              minHeight: isMobile
                ? '520px'
                : `${Math.round(pageMinHeightPx * (compact ? 0.78 : 1))}px`,
              paddingTop: `${padTopPx}px`,
              paddingRight: `${padRightPx}px`,
              paddingBottom: `${padBottomPx}px`,
              paddingLeft: `${padLeftPx}px`,
              ['--doc-accent' as string]: accentHex,
            }}
          >
            {renderWatermarkOverlay(true)}
            <div className="relative z-10 flex flex-1 flex-col">
              <CoverPageView
                doc={doc}
                isNightPaper={isNightPaper}
                totalPages={coverTotalPages}
                compact={compact}
              />
            </div>
          </article>
        )}

        {/* Auto-Paginated Body Sheets */}
        {hydratedSheets.map(({ sheet, hydratedHtml }, pageIndex) => {
          const isFirstPhysicalPage = !hasCover && pageIndex === 0;
          const hideChrome = sheet.hideHeaderFooter;
          const effSettings = sheet.effectiveSettings;
          const ctx = buildDocVariableContext(doc, sheet.displayPageNum, sheet.displayTotalPages);
          const resolvedTitle = resolveSmartVariables(doc.title, ctx);
          const resolvedSubtitle = resolveSmartVariables(doc.subtitle, ctx);

          const headerZones = {
            left: resolveSmartVariables(effSettings.header.left, ctx).trim(),
            center: resolveSmartVariables(effSettings.header.center, ctx).trim(),
            right: resolveSmartVariables(effSettings.header.right, ctx).trim(),
          };
          const footerZones = composeRunningFooterZones(
            effSettings,
            sheet.displayPageNum,
            sheet.displayTotalPages,
            ctx
          );

          const showHeader =
            !hideChrome && Boolean(headerZones.left || headerZones.center || headerZones.right);
          const showFooter =
            !hideChrome && Boolean(footerZones.left || footerZones.center || footerZones.right);

          return (
            <article
              key={pageIndex}
              id={`preview-page-${pageIndex}`}
              data-section-index={sheet.sectionIndex}
              aria-label={`Page ${sheet.displayPageNum} of ${sheet.displayTotalPages}`}
              className={`print-only-surface relative flex flex-col justify-between overflow-hidden rounded-[4px] border ${paperSurfaceClass} ${fontClass} ${
                pageIndex < hydratedSheets.length - 1 ? 'print-page-break' : ''
              }`}
              style={{
                width: compact || fitWidth || isMobile ? '100%' : `${pageWidthPx}px`,
                maxWidth: `${pageWidthPx}px`,
                minHeight: isMobile
                  ? '520px'
                  : `${Math.round(pageMinHeightPx * (compact ? 0.78 : 1))}px`,
                paddingTop: `${padTopPx}px`,
                paddingRight: `${padRightPx}px`,
                paddingBottom: `${padBottomPx}px`,
                paddingLeft: `${padLeftPx}px`,
                ['--doc-accent' as string]: accentHex,
                ['--doc-line-height' as string]: String(settings.lineHeight || 1.65),
                ['--doc-first-line-indent' as string]: `${settings.firstLineIndentMm || 0}mm`,
              }}
            >
              {renderWatermarkOverlay(isFirstPhysicalPage)}

              <div className="relative z-10">
                {showHeader && (
                  <div
                    data-testid="preview-running-header"
                    className={`mb-4 text-[11px] opacity-55 ${
                      headerZones.center
                        ? 'grid grid-cols-3 gap-2'
                        : 'flex items-center justify-between gap-4'
                    }`}
                  >
                    <span className="text-left leading-tight">{headerZones.left}</span>
                    {headerZones.center && (
                      <span className="text-center leading-tight">{headerZones.center}</span>
                    )}
                    <span className="text-right leading-tight">{headerZones.right}</span>
                  </div>
                )}

                {pageIndex === 0 && !hideBanner && (resolvedTitle.trim() || resolvedSubtitle.trim()) && (
                  <header
                    data-testid="preview-title-banner"
                    className="mb-5 border-b border-current/12 pb-3.5"
                  >
                    {resolvedTitle.trim() && (
                      <h1
                        className="doc-heading-display text-[25px] font-bold leading-tight tracking-tight"
                        style={{ color: accentHex }}
                      >
                        {resolvedTitle}
                      </h1>
                    )}
                    {resolvedSubtitle.trim() && (
                      <p className="mt-1 text-xs opacity-65">{resolvedSubtitle}</p>
                    )}
                  </header>
                )}

                <div
                  className="folio-prose"
                  dangerouslySetInnerHTML={{ __html: hydratedHtml }}
                />
              </div>

              {showFooter && (
                <footer
                  data-testid="preview-running-footer"
                  className={`relative z-10 mt-8 border-t border-current/10 pt-2.5 text-[11px] opacity-55 tabular-nums ${
                    footerZones.center
                      ? 'grid grid-cols-3 gap-2'
                      : 'flex items-center justify-between gap-4'
                  }`}
                >
                  <span className="text-left leading-tight">{footerZones.left}</span>
                  {footerZones.center && (
                    <span className="text-center leading-tight">{footerZones.center}</span>
                  )}
                  <span className="text-right leading-tight">{footerZones.right}</span>
                </footer>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}
