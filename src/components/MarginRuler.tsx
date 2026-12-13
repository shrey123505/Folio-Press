import { useRef } from 'react';
import type { PageSettings, RulerUnit } from '../types/document';
import { getPaperDimensionsMm, resolveMarginsMm } from '../utils/documentEngine';

interface MarginRulerProps {
  settings: PageSettings;
  zoom: number;
  fitWidth: boolean;
  unit: RulerUnit;
  onToggleUnit: () => void;
  onUpdateSettings: (patch: Partial<PageSettings>) => void;
}

export function MarginRuler({
  settings,
  zoom,
  fitWidth,
  unit,
  onToggleUnit,
  onUpdateSettings,
}: MarginRulerProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const dims = getPaperDimensionsMm(settings.paperSize, settings.orientation);
  const margins = resolveMarginsMm(settings);
  const indentMm = settings.firstLineIndentMm || 0;

  const pxPerMm = 3.85;
  const paperWidthPx = Math.round(dims.width * pxPerMm);
  const effectiveScale = fitWidth ? 1 : zoom;
  const trackWidthPx = Math.round(paperWidthPx * effectiveScale);

  const leftPct = (margins.left / dims.width) * 100;
  const rightPct = (margins.right / dims.width) * 100;
  const indentPct = ((margins.left + indentMm) / dims.width) * 100;

  const startDrag = (
    event: React.PointerEvent,
    kind: 'left' | 'right' | 'indent'
  ) => {
    event.preventDefault();
    const track = trackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();

    const onMove = (moveEvent: PointerEvent) => {
      const ratio = Math.max(0, Math.min(1, (moveEvent.clientX - rect.left) / rect.width));
      const posMm = ratio * dims.width;

      if (kind === 'left') {
        const nextLeft = Math.round(Math.max(8, Math.min(60, posMm)));
        onUpdateSettings({
          margins: 'custom',
          customMargins: { ...margins, left: nextLeft },
        });
      } else if (kind === 'right') {
        const nextRight = Math.round(Math.max(8, Math.min(60, dims.width - posMm)));
        onUpdateSettings({
          margins: 'custom',
          customMargins: { ...margins, right: nextRight },
        });
      } else {
        const nextIndent = Math.round(Math.max(0, Math.min(30, posMm - margins.left)));
        onUpdateSettings({ firstLineIndentMm: nextIndent });
      }
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Suppress tick labels that sit too close to the blue/teal margin & indent triangles
  const rightMarkerMm = dims.width - margins.right;
  const indentMarkerMm = margins.left + indentMm;
  const isNearMarker = (mm: number) =>
    Math.abs(mm - margins.left) < 5.5 ||
    Math.abs(mm - rightMarkerMm) < 5.5 ||
    Math.abs(mm - indentMarkerMm) < 5.5;

  // Generate tick marks (every 10mm or every 0.5in)
  const ticks: Array<{ posPct: number; label?: string; major: boolean }> = [];
  if (unit === 'mm') {
    for (let mm = 0; mm <= dims.width; mm += 5) {
      const major = mm % 10 === 0;
      const showLabel = major && mm > 0 && mm < dims.width - 6 && !isNearMarker(mm);
      ticks.push({
        posPct: (mm / dims.width) * 100,
        major,
        label: showLabel ? String(mm) : undefined,
      });
    }
  } else {
    const totalInches = dims.width / 25.4;
    for (let quarter = 0; quarter <= Math.floor(totalInches * 4); quarter += 1) {
      const inchVal = quarter / 4;
      const mmPos = inchVal * 25.4;
      const major = quarter % 4 === 0;
      const showLabel =
        major && inchVal > 0 && inchVal < totalInches - 0.2 && !isNearMarker(mmPos);
      ticks.push({
        posPct: (mmPos / dims.width) * 100,
        major,
        label: showLabel ? `${inchVal}"` : undefined,
      });
    }
  }

  return (
    <div
      data-testid="margin-ruler"
      className="no-print sticky top-0 z-20 flex h-8 min-w-full shrink-0 items-center justify-center border-b border-[#E2E6EC] bg-[#F8F9FB]/95 px-12 backdrop-blur-xs md:flex dark:border-[#2A303C] dark:bg-[#161920]/95"
    >
      <div
        className="relative flex shrink-0 items-center"
        style={{
          width: fitWidth ? '100%' : `${trackWidthPx}px`,
          minWidth: fitWidth ? undefined : `${trackWidthPx}px`,
          maxWidth: fitWidth ? `${paperWidthPx}px` : undefined,
        }}
      >
        {/* Unit toggle pill in guaranteed 48px left gutter */}
        <button
          type="button"
          onClick={onToggleUnit}
          data-testid="ruler-unit-toggle"
          aria-label={`Switch ruler units (currently ${unit})`}
          title="Toggle ruler units (mm / in)"
          className="absolute -left-9 rounded border border-[#E2E6EC] bg-white px-1 py-0.5 font-mono text-[9.5px] font-semibold uppercase text-[#64748B] hover:border-[#2563EB] hover:text-[#2563EB] dark:border-[#2A303C] dark:bg-[#1E222B] dark:text-[#CBD5E1]"
        >
          {unit}
        </button>

        {/* Ruler Track (24px tall with dedicated top/middle/bottom bands) */}
        <div
          ref={trackRef}
          data-testid="margin-ruler-track"
          className="relative h-6 w-full select-none overflow-visible rounded-[3px] border border-[#E2E6EC] bg-white dark:border-[#2A303C] dark:bg-[#1E222B]"
        >
          {/* Shaded Left & Right Margin Zones */}
          <div
            className="pointer-events-none absolute inset-y-0 left-0 bg-[#ECEEF2] dark:bg-[#0F1115]"
            style={{ width: `${leftPct}%` }}
          />
          <div
            className="pointer-events-none absolute inset-y-0 right-0 bg-[#ECEEF2] dark:bg-[#0F1115]"
            style={{ width: `${rightPct}%` }}
          />

          {/* Tick Marks & Middle-Band Numbers */}
          {ticks.map((t, idx) => (
            <div
              key={idx}
              style={{ left: `${t.posPct}%` }}
              className="pointer-events-none absolute inset-y-0"
            >
              {t.label && (
                <span
                  data-testid="ruler-tick-label"
                  className="absolute top-[5px] -translate-x-1/2 font-mono text-[8.5px] leading-none text-[#64748B] tabular-nums dark:text-[#CBD5E1]"
                >
                  {t.label}
                </span>
              )}
              <span
                className={`absolute bottom-0 w-px bg-[#CBD5E1] dark:bg-[#475569] ${
                  t.major ? 'h-1.5' : 'h-1'
                }`}
              />
            </div>
          ))}

          {/* Draggable First-Line Indent Marker (Top Downward Triangle) */}
          <button
            type="button"
            data-testid="ruler-indent-marker"
            onPointerDown={(e) => startDrag(e, 'indent')}
            style={{ left: `${indentPct}%` }}
            aria-label={`First-line indent ${indentMm} mm`}
            title={`Drag paragraph first-line indent (${indentMm} mm)`}
            className="absolute -top-[1px] -ml-[5px] h-2 w-2.5 touch-none cursor-ew-resize focus:outline-none"
          >
            <svg viewBox="0 0 10 8" className="h-full w-full fill-[#0F766E]">
              <polygon points="0,0 10,0 5,8" />
            </svg>
          </button>

          {/* Draggable Left Margin Marker (Bottom Upward Triangle) */}
          <button
            type="button"
            data-testid="ruler-left-marker"
            onPointerDown={(e) => startDrag(e, 'left')}
            style={{ left: `${leftPct}%` }}
            aria-label={`Left margin ${margins.left} mm`}
            title={`Drag left margin (${margins.left} mm)`}
            className="absolute -bottom-[1px] -ml-[5px] h-2 w-2.5 touch-none cursor-ew-resize focus:outline-none"
          >
            <svg viewBox="0 0 10 8" className="h-full w-full fill-[#2563EB]">
              <polygon points="5,0 10,8 0,8" />
            </svg>
          </button>

          {/* Draggable Right Margin Marker (Bottom Upward Triangle) */}
          <button
            type="button"
            data-testid="ruler-right-marker"
            onPointerDown={(e) => startDrag(e, 'right')}
            style={{ right: `${rightPct}%` }}
            aria-label={`Right margin ${margins.right} mm`}
            title={`Drag right margin (${margins.right} mm)`}
            className="absolute -bottom-[1px] -mr-[5px] h-2 w-2.5 touch-none cursor-ew-resize focus:outline-none"
          >
            <svg viewBox="0 0 10 8" className="h-full w-full fill-[#2563EB]">
              <polygon points="5,0 10,8 0,8" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}
