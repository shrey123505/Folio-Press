import { useEffect, useState } from 'react';
import { InputRule, Node, mergeAttributes } from '@tiptap/core';
import {
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react';
import { Check, Pencil, Sigma, Trash2 } from 'lucide-react';
import { insertBlockAtTopLevel } from '../blockInsert';

let katexLoaderPromise: Promise<typeof import('katex')> | null = null;

async function loadKatex(): Promise<typeof import('katex')> {
  if (!katexLoaderPromise) {
    katexLoaderPromise = Promise.all([
      import('katex'),
      import('katex/dist/katex.min.css'),
    ]).then(([mod]) => mod);
  }
  return katexLoaderPromise;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    mathBlock: {
      insertMathBlock: (latex?: string) => ReturnType;
    };
    inlineMath: {
      insertInlineMath: (latex?: string) => ReturnType;
    };
  }
}

function useRenderedKatex(latex: string, displayMode: boolean): { html: string; error: string | null } {
  const [state, setState] = useState<{ html: string; error: string | null }>({ html: '', error: null });

  useEffect(() => {
    let active = true;
    loadKatex()
      .then((katexMod) => {
        if (!active) return;
        const katex = katexMod.default ?? katexMod;
        try {
          const rendered = katex.renderToString(latex || '\\text{ }', {
            displayMode,
            throwOnError: false,
            strict: false,
          });
          setState({ html: rendered, error: null });
        } catch (err) {
          setState({ html: '', error: err instanceof Error ? err.message : 'Invalid LaTeX' });
        }
      })
      .catch(() => {
        if (active) setState({ html: '', error: 'Math renderer unavailable' });
      });
    return () => {
      active = false;
    };
  }, [latex, displayMode]);

  return state;
}

function InlineMathView({ node, updateAttributes, selected }: NodeViewProps) {
  const latex = (node.attrs.latex as string) || 'E = mc^2';
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(latex);
  const { html } = useRenderedKatex(latex, false);

  useEffect(() => {
    setDraft(latex);
  }, [latex]);

  const commit = () => {
    const trimmed = draft.trim() || 'x';
    updateAttributes({ latex: trimmed });
    setEditing(false);
  };

  return (
    <NodeViewWrapper as="span" className="relative inline-block align-baseline">
      <button
        type="button"
        contentEditable={false}
        onClick={() => setEditing((v) => !v)}
        aria-label={`Edit inline math equation ${latex}`}
        className={`inline-flex items-center rounded px-1 py-0.5 transition-colors hover:bg-blue-500/10 ${
          selected || editing ? 'ring-1 ring-[#2563EB] bg-blue-500/10' : ''
        }`}
      >
        {html ? (
          <span dangerouslySetInnerHTML={{ __html: html }} />
        ) : (
          <code className="font-mono text-xs">${latex}$</code>
        )}
      </button>

      {editing && (
        <div
          contentEditable={false}
          className="no-print absolute left-0 top-full z-30 mt-1.5 flex w-72 items-center gap-1.5 rounded-lg border border-[#E2E6EC] bg-white p-1.5 shadow-xl dark:border-[#2A303C] dark:bg-[#1E222B]"
        >
          <input
            type="text"
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commit();
              } else if (e.key === 'Escape') {
                setEditing(false);
              }
            }}
            placeholder="LaTeX e.g. a^2 + b^2 = c^2"
            aria-label="Inline LaTeX expression"
            className="min-w-0 flex-1 rounded border border-[#E2E6EC] bg-[#F8F9FB] px-2 py-1 font-mono text-xs text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-[#2A303C] dark:bg-[#161920] dark:text-[#F1F5F9]"
          />
          <button
            type="button"
            onClick={commit}
            aria-label="Apply inline math"
            className="inline-flex h-6.5 w-6.5 items-center justify-center rounded bg-[#2563EB] text-white hover:bg-[#1D4ED8]"
          >
            <Check className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </NodeViewWrapper>
  );
}

function MathBlockView({ node, updateAttributes, deleteNode, selected }: NodeViewProps) {
  const latex = (node.attrs.latex as string) || '\\sum_{i=1}^{n} x_i = \\frac{n(n+1)}{2}';
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(latex);
  const { html, error } = useRenderedKatex(editing ? draft : latex, true);

  useEffect(() => {
    setDraft(latex);
  }, [latex]);

  const commit = () => {
    updateAttributes({ latex: draft.trim() || 'x = 0' });
    setEditing(false);
  };

  return (
    <NodeViewWrapper
      data-type="math-block"
      className={`group relative my-4 rounded-lg border border-[#E2E6EC] bg-[#F8F9FB]/70 px-4 py-4 transition-colors dark:border-[#2A303C] dark:bg-[#161920]/70 ${
        selected ? 'ring-2 ring-[#2563EB]' : ''
      }`}
    >
      <div
        contentEditable={false}
        className="no-print absolute right-2 top-2 flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100"
      >
        <button
          type="button"
          onClick={() => setEditing((v) => !v)}
          className="inline-flex items-center gap-1 rounded border border-[#E2E6EC] bg-white px-2 py-0.5 text-[11px] font-medium text-[#111827] hover:bg-[#F8F9FB] dark:border-[#2A303C] dark:bg-[#1E222B] dark:text-[#F1F5F9]"
        >
          <Pencil className="h-3 w-3" />
          <span>{editing ? 'Preview' : 'Edit LaTeX'}</span>
        </button>
        <button
          type="button"
          onClick={() => deleteNode()}
          aria-label="Delete math block"
          className="inline-flex h-6 w-6 items-center justify-center rounded border border-[#E2E6EC] bg-white text-[#64748B] hover:text-red-600 dark:border-[#2A303C] dark:bg-[#1E222B] dark:hover:text-red-400"
        >
          <Trash2 className="h-3 w-3" />
        </button>
      </div>

      <div
        contentEditable={false}
        onClick={() => !editing && setEditing(true)}
        className="cursor-pointer overflow-x-auto py-1 text-center"
      >
        {html ? (
          <div dangerouslySetInnerHTML={{ __html: html }} />
        ) : (
          <div className="flex items-center justify-center gap-1.5 font-mono text-xs opacity-70">
            <Sigma className="h-3.5 w-3.5" />
            <span>{latex}</span>
          </div>
        )}
        {error && <p className="mt-1 text-[11px] text-red-500">{error}</p>}
      </div>

      {editing && (
        <div
          contentEditable={false}
          className="no-print mt-3 border-t border-[#E2E6EC] pt-3 dark:border-[#2A303C]"
        >
          <textarea
            rows={2}
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                commit();
              }
            }}
            aria-label="Block LaTeX equation editor"
            placeholder="Enter LaTeX equation…"
            className="w-full rounded-md border border-[#E2E6EC] bg-white px-2.5 py-1.5 font-mono text-xs text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-[#2A303C] dark:bg-[#1E222B] dark:text-[#F1F5F9]"
          />
          <div className="mt-2 flex items-center justify-between">
            <span className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
              KaTeX LaTeX · Press Ctrl+Enter to apply
            </span>
            <button
              type="button"
              onClick={commit}
              className="rounded bg-[#2563EB] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </NodeViewWrapper>
  );
}

export const InlineMathNode = Node.create({
  name: 'inlineMath',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      latex: {
        default: 'E = mc^2',
        parseHTML: (el) => el.getAttribute('data-latex') || el.textContent?.replace(/^\$|\$$/g, '') || '',
        renderHTML: (attrs) => ({ 'data-latex': attrs.latex || '' }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-type="inline-math"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'span',
      mergeAttributes(HTMLAttributes, {
        'data-type': 'inline-math',
        class: 'folio-inline-math',
      }),
      `$${HTMLAttributes['data-latex'] || ''}$`,
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(InlineMathView);
  },

  addInputRules() {
    return [
      new InputRule({
        find: /(?:^|\s)\$([^$\n]+)\$$/,
        handler: ({ state, range, match }) => {
          const latex = match[1]?.trim();
          if (!latex) return;
          const prefixSpace = match[0].startsWith(' ') ? 1 : 0;
          state.tr.replaceWith(
            range.from + prefixSpace,
            range.to,
            this.type.create({ latex })
          );
        },
      }),
    ];
  },

  addCommands() {
    return {
      insertInlineMath:
        (latex = 'E = mc^2') =>
        ({ commands }) => {
          return commands.insertContent({
            type: this.name,
            attrs: { latex },
          });
        },
    };
  },
});

export const MathBlockNode = Node.create({
  name: 'mathBlock',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      latex: {
        default: '\\sum_{i=1}^{n} x_i = \\frac{n(n+1)}{2}',
        parseHTML: (el) =>
          el.getAttribute('data-latex') || el.textContent?.replace(/^\$\$|\$\$$/g, '').trim() || '',
        renderHTML: (attrs) => ({ 'data-latex': attrs.latex || '' }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="math-block"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-type': 'math-block',
        class: 'folio-math-block',
      }),
      `$$${HTMLAttributes['data-latex'] || ''}$$`,
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(MathBlockView);
  },

  addInputRules() {
    return [
      new InputRule({
        find: /^\$\$([^$\n]+)\$\$$/,
        handler: ({ state, range, match }) => {
          const latex = match[1]?.trim();
          if (!latex) return;
          state.tr.replaceWith(range.from, range.to, this.type.create({ latex }));
        },
      }),
    ];
  },

  addCommands() {
    return {
      insertMathBlock:
        (latex = '\\int_{a}^{b} f(x)\\,dx = F(b) - F(a)') =>
        (props) => {
          return insertBlockAtTopLevel(props, {
            type: this.name,
            attrs: { latex },
          });
        },
    };
  },
});
