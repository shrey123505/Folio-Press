import { useEffect, useId, useState } from 'react';
import { Node, mergeAttributes } from '@tiptap/core';
import {
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react';
import { Code2, Eye, GitBranch, Trash2 } from 'lucide-react';
import { insertBlockAtTopLevel } from '../blockInsert';

let mermaidPromise: Promise<typeof import('mermaid')> | null = null;
let mermaidInitialized = false;

async function getMermaid() {
  if (!mermaidPromise) {
    mermaidPromise = import('mermaid');
  }
  const mod = await mermaidPromise;
  const mermaid = mod.default ?? mod;
  if (!mermaidInitialized) {
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      theme: 'neutral',
      fontFamily: 'Plus Jakarta Sans, sans-serif',
      flowchart: { htmlLabels: false },
    });
    mermaidInitialized = true;
  }
  return mermaid;
}

const DEFAULT_DIAGRAM = `flowchart LR
  A[Draft Document] --> B{Review Ready?}
  B -->|Yes| C[Export PDF & DOCX]
  B -->|No| D[Refine Layout]
  D --> A`;

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    mermaidDiagram: {
      insertMermaidDiagram: (code?: string) => ReturnType;
    };
  }
}

function MermaidDiagramView({ node, updateAttributes, deleteNode, selected }: NodeViewProps) {
  const code = (node.attrs.code as string) || DEFAULT_DIAGRAM;
  const cachedSvg = (node.attrs.svg as string) || '';
  const [mode, setMode] = useState<'split' | 'preview'>('split');
  const [svgOutput, setSvgOutput] = useState<string>(cachedSvg);
  const [error, setError] = useState<string | null>(null);
  const reactId = useId().replace(/[^a-zA-Z0-9]/g, '');

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      getMermaid()
        .then(async (mermaid) => {
          if (!active) return;
          try {
            const renderId = `mmd_${reactId}_${Date.now().toString(36)}`;
            const { svg } = await mermaid.render(renderId, code.trim() || DEFAULT_DIAGRAM);
            if (!active) return;
            setSvgOutput(svg);
            setError(null);
            if (svg !== cachedSvg) {
              updateAttributes({ svg });
            }
          } catch (err) {
            if (!active) return;
            setError(err instanceof Error ? err.message : 'Invalid Mermaid syntax');
          }
        })
        .catch(() => {
          if (active) setError('Diagram renderer failed to load');
        });
    }, 240);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [code, reactId]);

  return (
    <NodeViewWrapper
      data-type="mermaid-diagram"
      className={`my-4 overflow-hidden rounded-lg border border-[#E2E6EC] bg-white shadow-2xs dark:border-[#2A303C] dark:bg-[#161920] ${
        selected ? 'ring-2 ring-[#2563EB]' : ''
      }`}
    >
      <div
        contentEditable={false}
        className="no-print flex items-center justify-between border-b border-[#E2E6EC] bg-[#F8F9FB] px-3 py-1.5 text-xs dark:border-[#2A303C] dark:bg-[#1E222B]"
      >
        <div className="flex items-center gap-1.5 font-semibold text-[#111827] dark:text-[#F1F5F9]">
          <GitBranch className="h-3.5 w-3.5 text-[#2563EB]" />
          <span>Mermaid Diagram</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setMode(mode === 'split' ? 'preview' : 'split')}
            className="inline-flex items-center gap-1 rounded border border-[#E2E6EC] bg-white px-2 py-0.5 text-[11px] font-medium text-[#111827] hover:bg-[#F8F9FB] dark:border-[#2A303C] dark:bg-[#161920] dark:text-[#F1F5F9]"
          >
            {mode === 'split' ? (
              <>
                <Eye className="h-3 w-3" />
                <span>Preview Only</span>
              </>
            ) : (
              <>
                <Code2 className="h-3 w-3" />
                <span>Edit Code</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => deleteNode()}
            aria-label="Delete diagram"
            className="inline-flex h-6 w-6 items-center justify-center rounded text-[#64748B] hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10 dark:hover:text-red-400"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div
        contentEditable={false}
        className={mode === 'split' ? 'grid grid-cols-1 divide-y sm:grid-cols-2 sm:divide-x sm:divide-y-0 divide-[#E2E6EC] dark:divide-[#2A303C]' : ''}
      >
        {mode === 'split' && (
          <div className="no-print bg-[#F8F9FB]/60 p-3 dark:bg-[#0F1115]/60">
            <textarea
              rows={6}
              value={code}
              onChange={(e) => updateAttributes({ code: e.target.value })}
              aria-label="Mermaid diagram definition"
              className="w-full resize-y rounded border border-[#E2E6EC] bg-white p-2 font-mono text-xs text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-[#2A303C] dark:bg-[#161920] dark:text-[#F1F5F9]"
            />
            {error && <p className="mt-1.5 text-[11px] text-red-600 dark:text-red-400">{error}</p>}
          </div>
        )}

        <div className="flex min-h-[150px] items-center justify-center overflow-x-auto bg-white p-4">
          {svgOutput ? (
            <div
              className="max-w-full [&>svg]:max-h-[320px] [&>svg]:max-w-full"
              dangerouslySetInnerHTML={{ __html: svgOutput }}
            />
          ) : (
            <span className="text-xs text-[#64748B]">Rendering diagram…</span>
          )}
        </div>
      </div>
    </NodeViewWrapper>
  );
}

export const MermaidDiagramNode = Node.create({
  name: 'mermaidDiagram',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      code: {
        default: DEFAULT_DIAGRAM,
        parseHTML: (el) => el.getAttribute('data-code') || DEFAULT_DIAGRAM,
        renderHTML: (attrs) => ({ 'data-code': attrs.code || DEFAULT_DIAGRAM }),
      },
      svg: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-svg') || '',
        renderHTML: (attrs) => ({ 'data-svg': attrs.svg || '' }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="mermaid-diagram"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-type': 'mermaid-diagram',
        class: 'folio-mermaid-block',
      }),
      ['pre', {}, (HTMLAttributes['data-code'] as string) || DEFAULT_DIAGRAM],
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(MermaidDiagramView);
  },

  addCommands() {
    return {
      insertMermaidDiagram:
        (code = DEFAULT_DIAGRAM) =>
        (props) => {
          return insertBlockAtTopLevel(props, {
            type: this.name,
            attrs: { code, svg: '' },
          });
        },
    };
  },
});
