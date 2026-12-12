import { Maximize2, Minimize2 } from 'lucide-react';
import type { PageSettings } from '../types/document';
import { getPaperDimensionsMm } from '../utils/documentEngine';

interface StatusBarProps {
  words: number;
  characters: number;
  selectionWords: number;
  readingMinutes: number;
  currentPage: number;
  totalPages: number;
  settings: PageSettings;
  saveState: 'saved' | 'saving' | 'memory';
  notice: string | null;
  zoom: number;
  fitWidth: boolean;
  onZoomChange: (zoom: number) => void;
  onToggleFitWidth: () => void;
  zenMode: boolean;
  onToggleZenMode: () => void;
}

export function StatusBar({
  words,
  characters,
  selectionWords,
  readingMinutes,
  currentPage,
  totalPages,
  settings,
  saveState,
  notice,
  zoom,
  fitWidth,
  onZoomChange,
  onToggleFitWidth,
  zenMode,
  onToggleZenMode,
}: StatusBarProps) {
  const dims = getPaperDimensionsMm(settings.paperSize, settings.orientation);

  return (
    <footer className="no-print flex h-[30px] shrink-0 items-center justify-between gap-2 border-t border-[#E2E6EC] bg-[#F8F9FB] px-2.5 text-[11px] text-[#64748B] sm:gap-4 sm:px-3 sm:text-[11.5px] dark:border-[#2A303C] dark:bg-[#161920] dark:text-[#94A3B8]">
      {/* Left: Live Metrics */}
      <div className="flex min-w-0 items-center gap-1.5 truncate tabular-nums sm:gap-2">
        <span data-testid="word-count" className="font-medium text-[#111827] dark:text-[#F1F5F9]">
          {words} words
        </span>
        <span aria-hidden="true" className="hidden sm:inline">
          ·
        </span>
        <span className="hidden sm:inline">{characters} chars</span>
        {selectionWords > 0 && (
          <>
            <span aria-hidden="true">·</span>
            <span data-testid="selection-words" className="font-medium text-[#2563EB] dark:text-[#60A5FA]">
              {selectionWords} sel
            </span>
          </>
        )}
        <span aria-hidden="true" className="hidden md:inline">
          ·
        </span>
        <span className="hidden md:inline">{readingMinutes} min read</span>
        <span aria-hidden="true">·</span>
        <span>
          Page {currentPage}/{totalPages}
        </span>
        <span aria-hidden="true" className="hidden lg:inline">
          ·
        </span>
        <span className="hidden lg:inline">
          {dims.label} {settings.orientation === 'portrait' ? 'Portrait' : 'Landscape'}
        </span>
      </div>

      {/* Right: Save Status, Focus Mode & Zoom Slider */}
      <div className="flex shrink-0 items-center gap-2 sm:gap-3">
        {notice ? (
          <span role="status" className="max-w-[140px] truncate font-medium text-[#2563EB] sm:max-w-none dark:text-[#60A5FA]">
            {notice}
          </span>
        ) : (
          <span className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
            {saveState === 'saving' ? (
              'Saving…'
            ) : saveState === 'saved' ? (
              <>
                <span className="hidden sm:inline">Saved to IndexedDB ✓</span>
                <span className="sm:hidden">Saved ✓</span>
              </>
            ) : (
              'Session'
            )}
          </span>
        )}

        <div className="h-3.5 w-px bg-[#E2E6EC] dark:bg-[#2A303C]" />

        <button
          type="button"
          onClick={onToggleZenMode}
          aria-label={zenMode ? 'Exit focus mode' : 'Enter focus mode'}
          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#475569] transition-colors hover:text-[#111827] dark:text-[#94A3B8] dark:hover:text-[#F1F5F9]"
        >
          {zenMode ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
          <span>{zenMode ? 'Exit Focus' : 'Focus'}</span>
        </button>

        <div className="hidden items-center gap-2 md:flex">
          <input
            type="range"
            min={50}
            max={200}
            step={5}
            value={Math.round(zoom * 100)}
            onChange={(e) => onZoomChange(Number(e.target.value) / 100)}
            aria-label="Canvas zoom percentage"
            className="h-1 w-20 cursor-pointer accent-[#2563EB]"
          />
          <span className="w-9 text-right font-mono text-[11px] tabular-nums text-[#111827] dark:text-[#F1F5F9]">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={onToggleFitWidth}
            aria-pressed={fitWidth}
            className={`rounded px-1.5 py-0.5 text-[11px] font-medium transition-colors ${
              fitWidth
                ? 'bg-[#EFF6FF] text-[#2563EB] dark:bg-blue-500/20 dark:text-[#60A5FA]'
                : 'text-[#64748B] hover:text-[#111827] dark:text-[#94A3B8] dark:hover:text-[#F1F5F9]'
            }`}
          >
            Fit Width
          </button>
        </div>
      </div>
    </footer>
  );
}
