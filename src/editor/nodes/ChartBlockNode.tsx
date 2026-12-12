import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Node, mergeAttributes } from '@tiptap/core';
import {
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react';
import { BarChart3, Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import {
  defaultChartSpec,
  renderChartSvg,
  type ChartDataPoint,
  type ChartSpec,
  type ChartType,
} from '../../utils/chartSvg';
import { insertBlockAtTopLevel } from '../blockInsert';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    chartBlock: {
      insertChartBlock: (type?: ChartType) => ReturnType;
    };
  }
}

function parseSpecAttr(raw: unknown): ChartSpec {
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw) as Partial<ChartSpec>;
      if (parsed && Array.isArray(parsed.data)) {
        return {
          type: parsed.type === 'line' || parsed.type === 'pie' ? parsed.type : 'bar',
          title: typeof parsed.title === 'string' ? parsed.title : 'Chart',
          accentColor: typeof parsed.accentColor === 'string' ? parsed.accentColor : '#2563EB',
          data: parsed.data.map((d) => ({
            label: String(d.label ?? ''),
            value: Number(d.value) || 0,
          })),
        };
      }
    } catch {
      // Fallback below
    }
  }
  return defaultChartSpec();
}

function ChartBlockView({ editor, node, updateAttributes, deleteNode, selected }: NodeViewProps) {
  const spec = useMemo(() => parseSpecAttr(node.attrs.specJson), [node.attrs.specJson]);
  const [modalOpen, setModalOpen] = useState(false);
  const [draft, setDraft] = useState<ChartSpec>(spec);

  const isEditable = editor?.isEditable ?? true;

  const svgMarkup = useMemo(() => renderChartSvg(spec, false), [spec]);
  const previewSvgMarkup = useMemo(() => renderChartSvg(draft, false), [draft]);

  useEffect(() => {
    if (!modalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [modalOpen]);

  const commitSpec = (next: ChartSpec) => {
    updateAttributes({ specJson: JSON.stringify(next) });
  };

  const openModal = () => {
    setDraft({
      ...spec,
      data: spec.data.map((pt) => ({ ...pt })),
    });
    setModalOpen(true);
  };

  const handleSave = () => {
    const cleanedData = draft.data
      .map((pt, idx) => ({
        label: pt.label.trim() || `Item ${idx + 1}`,
        value: Number.isFinite(pt.value) ? pt.value : 0,
      }))
      .filter((_, idx) => idx < 24);
    commitSpec({
      ...draft,
      title: draft.title.trim() || 'Chart',
      data: cleanedData.length > 0 ? cleanedData : [{ label: 'Item 1', value: 10 }],
    });
    setModalOpen(false);
  };

  const updateDraftPoint = (index: number, patch: Partial<ChartDataPoint>) => {
    setDraft((prev) => ({
      ...prev,
      data: prev.data.map((pt, i) => (i === index ? { ...pt, ...patch } : pt)),
    }));
  };

  const addDraftPoint = () => {
    setDraft((prev) => ({
      ...prev,
      data: [...prev.data, { label: `Item ${prev.data.length + 1}`, value: 50 }],
    }));
  };

  const removeDraftPoint = (index: number) => {
    setDraft((prev) => {
      if (prev.data.length <= 1) return prev;
      return {
        ...prev,
        data: prev.data.filter((_, i) => i !== index),
      };
    });
  };

  return (
    <NodeViewWrapper
      data-type="chart-block"
      className={`my-4 overflow-hidden rounded-lg border border-[#E2E6EC] bg-white shadow-2xs dark:border-[#2A303C] dark:bg-[#161920] ${
        selected ? 'ring-2 ring-[#2563EB]' : ''
      }`}
    >
      <div
        contentEditable={false}
        className="no-print flex flex-wrap items-center justify-between gap-1.5 border-b border-[#E2E6EC] bg-[#F8F9FB] px-3 py-1.5 text-xs dark:border-[#2A303C] dark:bg-[#1E222B]"
      >
        <div className="flex items-center gap-1.5 font-semibold text-[#111827] dark:text-[#F1F5F9]">
          <BarChart3 className="h-3.5 w-3.5 text-[#2563EB]" />
          <span>Embedded SVG Chart</span>
        </div>

        {isEditable && (
          <div className="flex items-center gap-1">
            {(['bar', 'line', 'pie'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  commitSpec({ ...spec, type: t });
                }}
                className={`rounded px-2 py-0.5 text-[11px] font-medium capitalize ${
                  spec.type === t
                    ? 'bg-[#2563EB] text-white'
                    : 'text-[#64748B] hover:bg-[#E2E6EC]/70 dark:text-[#94A3B8] dark:hover:bg-[#2A303C]'
                }`}
              >
                {t}
              </button>
            ))}
            <span className="mx-0.5 h-3.5 w-px bg-[#E2E6EC] dark:bg-[#2A303C]" />
            <button
              type="button"
              data-testid="chart-edit-data-btn"
              onMouseDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              onClick={(e) => {
                e.stopPropagation();
                openModal();
              }}
              className="inline-flex items-center gap-1 rounded border border-[#E2E6EC] bg-white px-2 py-0.5 text-[11px] font-medium text-[#111827] hover:bg-[#F8F9FB] dark:border-[#2A303C] dark:bg-[#161920] dark:text-[#F1F5F9]"
            >
              <Pencil className="h-3 w-3" />
              <span>Edit Data</span>
            </button>
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              onClick={(e) => {
                e.stopPropagation();
                deleteNode();
              }}
              aria-label="Delete chart"
              className="inline-flex h-6 w-6 items-center justify-center rounded text-[#64748B] hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10 dark:hover:text-red-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Crisp SVG Chart Render */}
      <div
        contentEditable={false}
        className="flex justify-center overflow-x-auto bg-white p-3"
        dangerouslySetInnerHTML={{ __html: svgMarkup }}
      />

      {/* Portal Modal Data Editor (isolated from ProseMirror selection/focus capture) */}
      {modalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Edit Chart Data"
            data-testid="chart-edit-modal"
            className="fixed inset-0 z-[90] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setModalOpen(false);
            }}
          >
            <div
              className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[#E2E6EC] bg-white shadow-2xl dark:border-[#2A303C] dark:bg-[#161920]"
              onMouseDown={(e) => e.stopPropagation()}
            >
              {/* Modal Header */}
              <div className="flex items-center justify-between border-b border-[#E2E6EC] px-4 py-3 dark:border-[#2A303C]">
                <div className="flex items-center gap-2">
                  <BarChart3 className="h-4 w-4 text-[#2563EB]" />
                  <h3 className="text-sm font-semibold text-[#111827] dark:text-[#F1F5F9]">
                    Edit Embedded SVG Chart
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  aria-label="Close chart editor"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#111827] dark:text-[#94A3B8] dark:hover:bg-[#2A303C]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Modal Body */}
              <div className="studio-scroll flex-1 space-y-4 overflow-y-auto p-4">
                {/* Live SVG Preview */}
                <div className="flex justify-center overflow-x-auto rounded-lg border border-[#E2E6EC] bg-white p-3 dark:border-[#2A303C]">
                  <div dangerouslySetInnerHTML={{ __html: previewSvgMarkup }} />
                </div>

                {/* Chart Title, Type & Color */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto_auto]">
                  <div>
                    <label
                      htmlFor="chart-modal-title"
                      className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]"
                    >
                      Chart Title
                    </label>
                    <input
                      id="chart-modal-title"
                      type="text"
                      value={draft.title}
                      onChange={(e) => setDraft((prev) => ({ ...prev, title: e.target.value }))}
                      placeholder="Chart title…"
                      aria-label="Chart title"
                      className="w-full rounded-md border border-[#E2E6EC] bg-white px-2.5 py-1.5 text-xs font-medium text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-[#2A303C] dark:bg-[#1E222B] dark:text-[#F1F5F9]"
                    />
                  </div>

                  <div>
                    <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                      Chart Type
                    </span>
                    <div className="flex items-center rounded-md border border-[#E2E6EC] bg-[#F8F9FB] p-0.5 dark:border-[#2A303C] dark:bg-[#1E222B]">
                      {(['bar', 'line', 'pie'] as const).map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setDraft((prev) => ({ ...prev, type: t }))}
                          className={`rounded px-2.5 py-1 text-xs font-medium capitalize ${
                            draft.type === t
                              ? 'bg-[#2563EB] text-white'
                              : 'text-[#64748B] hover:text-[#111827] dark:text-[#94A3B8] dark:hover:text-[#F1F5F9]'
                          }`}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="chart-modal-color"
                      className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]"
                    >
                      Accent
                    </label>
                    <input
                      id="chart-modal-color"
                      type="color"
                      value={draft.accentColor}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, accentColor: e.target.value }))
                      }
                      aria-label="Chart accent color"
                      className="h-8 w-11 cursor-pointer rounded-md border border-[#E2E6EC] bg-white p-0.5 dark:border-[#2A303C] dark:bg-[#1E222B]"
                    />
                  </div>
                </div>

                {/* Data Series Rows */}
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                      Data Points ({draft.data.length})
                    </span>
                    <button
                      type="button"
                      onClick={addDraftPoint}
                      className="inline-flex items-center gap-1 rounded-md border border-[#E2E6EC] bg-white px-2.5 py-1 text-xs font-medium text-[#111827] hover:bg-[#F8F9FB] dark:border-[#2A303C] dark:bg-[#1E222B] dark:text-[#F1F5F9]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add Row</span>
                    </button>
                  </div>

                  <div className="space-y-2">
                    {draft.data.map((pt, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <input
                          type="text"
                          value={pt.label}
                          onChange={(e) => updateDraftPoint(idx, { label: e.target.value })}
                          placeholder="Label"
                          aria-label={`Row ${idx + 1} label`}
                          className="min-w-0 flex-1 rounded-md border border-[#E2E6EC] bg-white px-2.5 py-1.5 text-xs text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-[#2A303C] dark:bg-[#1E222B] dark:text-[#F1F5F9]"
                        />
                        <input
                          type="number"
                          value={pt.value}
                          onChange={(e) =>
                            updateDraftPoint(idx, { value: Number(e.target.value) || 0 })
                          }
                          aria-label={`Row ${idx + 1} value`}
                          className="w-28 rounded-md border border-[#E2E6EC] bg-white px-2.5 py-1.5 text-xs tabular-nums text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-[#2A303C] dark:bg-[#1E222B] dark:text-[#F1F5F9]"
                        />
                        <button
                          type="button"
                          disabled={draft.data.length <= 1}
                          onClick={() => removeDraftPoint(idx)}
                          aria-label={`Remove row ${idx + 1}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#64748B] hover:bg-red-50 hover:text-red-600 disabled:opacity-30 dark:hover:bg-red-500/10"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Modal Footer */}
              <div className="flex items-center justify-end gap-2 border-t border-[#E2E6EC] bg-[#F8F9FB] px-4 py-3 dark:border-[#2A303C] dark:bg-[#1E222B]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-md border border-[#E2E6EC] bg-white px-3 py-1.5 text-xs font-medium text-[#111827] hover:bg-[#F1F5F9] dark:border-[#2A303C] dark:bg-[#161920] dark:text-[#F1F5F9]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  data-testid="chart-save-btn"
                  onClick={handleSave}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#2563EB] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>Save Changes</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </NodeViewWrapper>
  );
}

export const ChartBlockNode = Node.create({
  name: 'chartBlock',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      specJson: {
        default: JSON.stringify(defaultChartSpec()),
        parseHTML: (el) => el.getAttribute('data-spec') || JSON.stringify(defaultChartSpec()),
        renderHTML: (attrs) => ({ 'data-spec': attrs.specJson || JSON.stringify(defaultChartSpec()) }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="chart-block"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-type': 'chart-block',
        class: 'folio-chart-block',
      }),
      'Chart',
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(ChartBlockView);
  },

  addCommands() {
    return {
      insertChartBlock:
        (type: ChartType = 'bar') =>
        (props) => {
          const base = defaultChartSpec();
          base.type = type;
          return insertBlockAtTopLevel(props, {
            type: this.name,
            attrs: { specJson: JSON.stringify(base) },
          });
        },
    };
  },
});
