import { useEffect, useState } from 'react';
import { Node, mergeAttributes } from '@tiptap/core';
import {
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react';
import { ListTree, Trash2 } from 'lucide-react';
import { insertBlockAtTopLevel } from '../blockInsert';

interface TocEntry {
  level: 1 | 2 | 3;
  text: string;
  pos: number;
  page: number;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    tocBlock: {
      insertTocBlock: () => ReturnType;
    };
  }
}

function TocBlockView({ editor, deleteNode, selected }: NodeViewProps) {
  const [entries, setEntries] = useState<TocEntry[]>([]);

  useEffect(() => {
    if (!editor) return;

    const scanHeadings = () => {
      const next: TocEntry[] = [];
      let currentPage = 1;
      let charsOnPage = 0;

      editor.state.doc.descendants((node, pos) => {
        if (node.type.name === 'pageBreak' || node.type.name === 'sectionBreak') {
          currentPage += 1;
          charsOnPage = 0;
          return false;
        }
        if (node.type.name === 'heading') {
          const level = Math.min(3, Math.max(1, Number(node.attrs.level) || 1)) as 1 | 2 | 3;
          const text = node.textContent.trim();
          if (text) {
            next.push({ level, text, pos, page: currentPage });
          }
        }
        if (node.isTextblock) {
          charsOnPage += node.textContent.length + 60;
          if (charsOnPage > 2100) {
            currentPage += 1;
            charsOnPage = 0;
          }
        }
        return true;
      });
      setEntries(next);
    };

    scanHeadings();
    editor.on('update', scanHeadings);
    return () => {
      editor.off('update', scanHeadings);
    };
  }, [editor]);

  const jumpTo = (pos: number) => {
    editor.chain().focus().setTextSelection(pos + 1).run();
    try {
      const domInfo = editor.view.domAtPos(pos + 1);
      const nodeEl =
        domInfo.node instanceof HTMLElement
          ? domInfo.node
          : domInfo.node.parentElement;
      const headingEl = nodeEl?.closest('h1, h2, h3') ?? nodeEl;
      if (headingEl && typeof headingEl.scrollIntoView === 'function') {
        headingEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    } catch {
      editor.chain().focus().setTextSelection(pos + 1).scrollIntoView().run();
    }
  };

  return (
    <NodeViewWrapper
      data-type="toc-block"
      className={`group relative my-6 bg-transparent px-0 py-1.5 ${
        selected ? 'rounded ring-2 ring-[#2563EB]/60 ring-offset-4' : ''
      }`}
    >
      <div
        contentEditable={false}
        className="mb-3 flex items-center justify-between border-b border-current/15 pb-2"
      >
        <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] opacity-75">
          <ListTree className="h-3.5 w-3.5 opacity-80" />
          <span>Table of Contents</span>
        </div>
        <button
          type="button"
          onClick={() => deleteNode()}
          aria-label="Delete table of contents"
          className="no-print inline-flex h-5.5 w-5.5 items-center justify-center rounded text-[#64748B] opacity-0 transition-opacity hover:bg-red-50 hover:text-red-600 group-hover:opacity-100 dark:hover:bg-red-500/10"
        >
          <Trash2 className="h-3 w-3" />
        </button>
      </div>

      <div contentEditable={false}>
        {entries.length === 0 ? (
          <p className="text-xs opacity-60">
            Add Heading 1, 2, or 3 blocks to automatically populate this Table of Contents.
          </p>
        ) : (
          <ol className="m-0 list-none space-y-1 p-0">
            {entries.map((entry, idx) => (
              <li
                key={`${entry.pos}-${idx}`}
                className="m-0 list-none"
                style={{ paddingLeft: `${(entry.level - 1) * 14}px` }}
              >
                <button
                  type="button"
                  onClick={() => jumpTo(entry.pos)}
                  className="flex w-full items-baseline gap-2 rounded px-1 py-0.5 text-left text-[13px] leading-snug transition-colors hover:bg-blue-500/6 hover:text-[#2563EB] dark:hover:text-[#60A5FA]"
                >
                  <span
                    className={
                      entry.level === 1
                        ? 'font-bold'
                        : entry.level === 2
                        ? 'font-medium opacity-90'
                        : 'text-[12.5px] opacity-75'
                    }
                  >
                    {entry.text}
                  </span>
                  <span
                    aria-hidden="true"
                    className="relative -top-[3px] min-w-[18px] flex-1 border-b border-dotted border-current/30"
                  />
                  <span className="shrink-0 font-mono text-[11.5px] font-semibold opacity-70 tabular-nums">
                    {entry.page}
                  </span>
                </button>
              </li>
            ))}
          </ol>
        )}
      </div>
    </NodeViewWrapper>
  );
}

export const TocBlockNode = Node.create({
  name: 'tocBlock',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  parseHTML() {
    return [{ tag: 'div[data-type="toc-block"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-type': 'toc-block',
        class: 'folio-toc-block',
      }),
      'Table of Contents',
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(TocBlockView);
  },

  addCommands() {
    return {
      insertTocBlock:
        () =>
        (props) => {
          return insertBlockAtTopLevel(props, { type: this.name });
        },
    };
  },
});
