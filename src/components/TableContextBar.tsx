import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Editor } from '@tiptap/react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDownAZ,
  ArrowUpZA,
  Calculator,
  ChevronDown,
  Columns,
  Grid2x2,
  Merge,
  Rows,
  Split,
  Table2,
  Trash2,
} from 'lucide-react';
import { sortActiveTableColumn, type TableBorderMode } from '../editor/nodes/SmartTableExtension';

interface TableContextBarProps {
  editor: Editor | null;
}

const CELL_SHADES = [
  { label: 'Clear', value: null, swatch: '#FFFFFF' },
  { label: 'Slate', value: '#F1F5F9', swatch: '#E2E8F0' },
  { label: 'Blue', value: '#EFF6FF', swatch: '#BFDBFE' },
  { label: 'Emerald', value: '#ECFDF5', swatch: '#A7F3D0' },
  { label: 'Amber', value: '#FFFBEB', swatch: '#FDE68A' },
  { label: 'Rose', value: '#FFF1F2', swatch: '#FECDD3' },
];

const BORDER_OPTIONS: Array<{ id: TableBorderMode; label: string; shortLabel: string }> = [
  { id: 'all', label: 'All Borders', shortLabel: 'Borders' },
  { id: 'horizontal', label: 'Horizontal Only', shortLabel: 'Horizontal' },
  { id: 'none', label: 'Borderless (None)', shortLabel: 'Borderless' },
];

export function TableContextBar({ editor }: TableContextBarProps) {
  const [borderMenuOpen, setBorderMenuOpen] = useState(false);
  const [borderMenuCoords, setBorderMenuCoords] = useState({ top: 120, left: 200 });
  const borderBtnRef = useRef<HTMLButtonElement>(null);
  const borderPortalRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!borderMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        !borderBtnRef.current?.contains(target) &&
        !borderPortalRef.current?.contains(target)
      ) {
        setBorderMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setBorderMenuOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [borderMenuOpen]);

  if (!editor || !editor.isActive('table')) return null;

  const isZebra = Boolean(editor.getAttributes('table')?.zebra);
  const currentBorders = (editor.getAttributes('table')?.borders as TableBorderMode) || 'all';
  const currentBorderOpt =
    BORDER_OPTIONS.find((opt) => opt.id === currentBorders) ?? BORDER_OPTIONS[0];

  const btnClass =
    'inline-flex h-6.5 items-center gap-1 rounded px-1.5 text-[11px] font-medium text-[#334155] transition-colors hover:bg-[#E2E6EC]/80 hover:text-[#111827] disabled:opacity-35 dark:text-[#CBD5E1] dark:hover:bg-[#2A303C] dark:hover:text-[#F1F5F9]';

  const openBorderMenu = () => {
    if (borderMenuOpen) {
      setBorderMenuOpen(false);
      return;
    }
    const rect = borderBtnRef.current?.getBoundingClientRect();
    if (rect) {
      setBorderMenuCoords({
        top: Math.min(window.innerHeight - 120, rect.bottom + 4),
        left: Math.max(8, Math.min(window.innerWidth - 176, rect.left)),
      });
    }
    setBorderMenuOpen(true);
  };

  return (
    <div
      role="toolbar"
      aria-label="Smart table controls"
      data-testid="table-context-bar"
      className="no-print studio-scroll flex h-9 shrink-0 items-center gap-1 overflow-x-auto border-b border-[#CBD5E1] bg-[#EFF6FF]/75 px-3 dark:border-[#2A303C] dark:bg-[#192030]"
    >
      <span className="mr-1 inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-[#1D4ED8] dark:text-[#60A5FA]">
        <Table2 className="h-3.5 w-3.5" />
        <span>Table</span>
      </span>

      <button
        type="button"
        onClick={() => editor.chain().focus().addRowAfter().run()}
        className={btnClass}
        title="Add row below"
      >
        <Rows className="h-3 w-3" />
        <span>+Row</span>
      </button>
      <button
        type="button"
        onClick={() => editor.chain().focus().deleteRow().run()}
        className={btnClass}
        title="Delete current row"
      >
        <span>-Row</span>
      </button>
      <button
        type="button"
        onClick={() => editor.chain().focus().addColumnAfter().run()}
        className={btnClass}
        title="Add column right"
      >
        <Columns className="h-3 w-3" />
        <span>+Col</span>
      </button>
      <button
        type="button"
        onClick={() => editor.chain().focus().deleteColumn().run()}
        className={btnClass}
        title="Delete current column"
      >
        <span>-Col</span>
      </button>

      <div className="mx-1 h-4 w-px shrink-0 bg-[#CBD5E1] dark:bg-[#2A303C]" />

      {/* Merge & Split */}
      <button
        type="button"
        onClick={() => editor.chain().focus().mergeCells().run()}
        disabled={!editor.can().mergeCells()}
        className={btnClass}
        title="Merge selected cells"
      >
        <Merge className="h-3 w-3" />
        <span>Merge</span>
      </button>
      <button
        type="button"
        onClick={() => editor.chain().focus().splitCell().run()}
        disabled={!editor.can().splitCell()}
        className={btnClass}
        title="Split merged cell"
      >
        <Split className="h-3 w-3" />
        <span>Split</span>
      </button>

      <div className="mx-1 h-4 w-px shrink-0 bg-[#CBD5E1] dark:bg-[#2A303C]" />

      {/* Cell Shading Presets */}
      <div className="flex shrink-0 items-center gap-1" role="group" aria-label="Cell background shading">
        <span className="text-[10.5px] text-[#64748B] dark:text-[#94A3B8]">Shade</span>
        {CELL_SHADES.map((shade) => (
          <button
            key={shade.label}
            type="button"
            onClick={() =>
              editor.chain().focus().setCellAttribute('backgroundColor', shade.value).run()
            }
            aria-label={`Shade cell ${shade.label}`}
            title={`Cell shading: ${shade.label}`}
            className="h-4 w-4 rounded-full border border-black/15 transition-transform hover:scale-110 dark:border-white/20"
            style={{ backgroundColor: shade.swatch }}
          />
        ))}
      </div>

      <div className="mx-1 h-4 w-px shrink-0 bg-[#CBD5E1] dark:bg-[#2A303C]" />

      {/* Cell Text Alignment */}
      <div className="flex shrink-0 items-center gap-0.5">
        <button
          type="button"
          onClick={() => editor.chain().focus().setCellAttribute('textAlign', 'left').run()}
          aria-label="Align cell left"
          className={btnClass}
        >
          <AlignLeft className="h-3 w-3" />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().setCellAttribute('textAlign', 'center').run()}
          aria-label="Align cell center"
          className={btnClass}
        >
          <AlignCenter className="h-3 w-3" />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().setCellAttribute('textAlign', 'right').run()}
          aria-label="Align cell right"
          className={btnClass}
        >
          <AlignRight className="h-3 w-3" />
        </button>
      </div>

      <div className="mx-1 h-4 w-px shrink-0 bg-[#CBD5E1] dark:bg-[#2A303C]" />

      {/* Header Row, Zebra Striping, Borders Mode, Column Sort */}
      <button
        type="button"
        onClick={() => editor.chain().focus().toggleHeaderRow().run()}
        className={btnClass}
        title="Toggle header row"
      >
        <span>Header</span>
      </button>
      <button
        type="button"
        onClick={() => editor.chain().focus().updateAttributes('table', { zebra: !isZebra }).run()}
        aria-pressed={isZebra}
        className={
          isZebra
            ? 'inline-flex h-6.5 items-center gap-1 rounded bg-[#2563EB] px-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#1D4ED8]'
            : btnClass
        }
        title="Toggle zebra row striping"
      >
        <span>Zebra</span>
      </button>
      <button
        ref={borderBtnRef}
        type="button"
        data-testid="table-borders-btn"
        aria-expanded={borderMenuOpen}
        onClick={openBorderMenu}
        className={
          currentBorders !== 'all'
            ? 'inline-flex h-6.5 shrink-0 items-center gap-1 rounded bg-[#2563EB] px-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#1D4ED8]'
            : `${btnClass} shrink-0`
        }
        title="Table border style: All Borders, Horizontal Only, or Borderless"
      >
        <Grid2x2 className="h-3 w-3" />
        <span>{currentBorderOpt.shortLabel}</span>
        <ChevronDown className="h-2.5 w-2.5 opacity-75" />
      </button>
      <button
        type="button"
        onClick={() => sortActiveTableColumn(editor, 'asc')}
        className={btnClass}
        title="Sort column ascending (A–Z / 0–9)"
      >
        <ArrowDownAZ className="h-3.5 w-3.5" />
        <span>Sort A–Z</span>
      </button>
      <button
        type="button"
        onClick={() => sortActiveTableColumn(editor, 'desc')}
        className={btnClass}
        title="Sort column descending (Z–A / 9–0)"
      >
        <ArrowUpZA className="h-3.5 w-3.5" />
      </button>

      <div className="mx-1 h-4 w-px shrink-0 bg-[#CBD5E1] dark:bg-[#2A303C]" />

      {/* Quick Formula Insert */}
      <button
        type="button"
        onClick={() => editor.chain().focus().insertContent('=SUM(ABOVE)').run()}
        className={btnClass}
        title="Insert =SUM(ABOVE) formula in current cell"
      >
        <Calculator className="h-3 w-3 text-[#2563EB]" />
        <span>=SUM</span>
      </button>
      <button
        type="button"
        onClick={() => editor.chain().focus().insertContent('=AVERAGE(ABOVE)').run()}
        className={btnClass}
        title="Insert =AVERAGE(ABOVE) formula in current cell"
      >
        <span>=AVG</span>
      </button>

      <button
        type="button"
        onClick={() => editor.chain().focus().deleteTable().run()}
        aria-label="Delete table"
        title="Delete table"
        className="ml-auto inline-flex h-6.5 items-center gap-1 rounded px-1.5 text-[11px] font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10"
      >
        <Trash2 className="h-3 w-3" />
        <span>Delete</span>
      </button>

      {borderMenuOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={borderPortalRef}
            role="menu"
            data-testid="table-borders-menu"
            style={{ top: `${borderMenuCoords.top}px`, left: `${borderMenuCoords.left}px` }}
            className="no-print fixed z-[90] w-44 rounded-lg border border-[#E2E6EC] bg-white py-1 text-xs text-[#111827] shadow-xl dark:border-[#2A303C] dark:bg-[#1E222B] dark:text-[#F1F5F9]"
          >
            {BORDER_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="menuitemradio"
                aria-checked={currentBorders === opt.id}
                data-testid={`table-border-opt-${opt.id}`}
                onClick={() => {
                  editor.chain().focus().updateAttributes('table', { borders: opt.id }).run();
                  setBorderMenuOpen(false);
                }}
                className={`flex w-full items-center justify-between px-3 py-1.5 text-left transition-colors hover:bg-[#F8F9FB] dark:hover:bg-[#2A303C] ${
                  currentBorders === opt.id
                    ? 'font-semibold text-[#2563EB] dark:text-[#60A5FA]'
                    : ''
                }`}
              >
                <span>{opt.label}</span>
                {currentBorders === opt.id && <span aria-hidden="true">✓</span>}
              </button>
            ))}
          </div>,
          document.body
        )}
    </div>
  );
}
