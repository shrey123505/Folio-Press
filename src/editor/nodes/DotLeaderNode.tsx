import { Node, mergeAttributes } from '@tiptap/core';
import {
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react';
import { IndentDecrease, IndentIncrease, Trash2 } from 'lucide-react';
import { useRef } from 'react';
import { insertBlockAtTopLevel } from '../blockInsert';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    dotLeader: {
      insertDotLeaderRow: (attrs?: {
        title?: string;
        page?: string;
        indent?: number;
      }) => ReturnType;
    };
  }
}

function DotLeaderNodeView({ node, updateAttributes, deleteNode, selected, editor, getPos }: NodeViewProps) {
  const title = (node.attrs.title as string) ?? '';
  const page = (node.attrs.page as string) ?? '';
  const indent = Math.max(0, Math.min(3, Number(node.attrs.indent) || 0));
  const titleInputRef = useRef<HTMLInputElement>(null);
  const pageInputRef = useRef<HTMLInputElement>(null);

  const isReadOnly = !editor.isEditable;

  const insertRowBelowOrExit = (exitIfEmpty: boolean) => {
    if (isReadOnly) return;
    const pos = typeof getPos === 'function' ? getPos() : null;
    if (typeof pos !== 'number') return;
    const afterPos = pos + node.nodeSize;

    if (exitIfEmpty && !title.trim() && !page.trim()) {
      editor
        .chain()
        .focus()
        .deleteRange({ from: pos, to: afterPos })
        .insertContentAt(pos, { type: 'paragraph' })
        .setTextSelection(pos + 1)
        .run();
      return;
    }

    editor
      .chain()
      .focus()
      .insertContentAt(afterPos, {
        type: 'dotLeader',
        attrs: { title: '', page: '', indent },
      })
      .run();
  };

  return (
    <NodeViewWrapper
      as="div"
      data-type="dot-leader"
      data-testid="dot-leader-node"
      className={`group relative my-1 flex items-baseline gap-1.5 rounded px-1 py-0.5 transition-colors ${
        selected ? 'bg-[#EFF6FF]/70 ring-1 ring-[#2563EB]/40 dark:bg-blue-500/15' : 'hover:bg-neutral-500/5'
      }`}
      style={{ paddingLeft: `${indent * 18 + 4}px` }}
    >
      <span className="inline-grid max-w-[78%] shrink items-baseline">
        <span
          aria-hidden="true"
          className="invisible col-start-1 row-start-1 whitespace-pre pr-1 text-inherit"
        >
          {title || 'Entry title (e.g. Figure 1.1 Architecture Overview)'}
        </span>
        <input
          ref={titleInputRef}
          type="text"
          size={1}
          value={title}
          readOnly={isReadOnly}
          placeholder="Entry title (e.g. Figure 1.1 Architecture Overview)"
          aria-label="Dot leader entry title"
          onChange={(e) => updateAttributes({ title: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === 'Tab' && !e.shiftKey) {
              e.preventDefault();
              pageInputRef.current?.focus();
              pageInputRef.current?.select();
            } else if (e.key === 'Enter') {
              e.preventDefault();
              insertRowBelowOrExit(true);
            } else if (e.key === 'Backspace' && !title && !page && !isReadOnly) {
              e.preventDefault();
              deleteNode();
            }
          }}
          className="col-start-1 row-start-1 w-full min-w-0 bg-transparent text-inherit outline-none placeholder:text-neutral-400/75"
        />
      </span>

      <span
        aria-hidden="true"
        className="min-w-[20px] flex-1 border-b border-dotted border-current opacity-45"
        style={{ position: 'relative', top: '-3px' }}
      />

      <input
        ref={pageInputRef}
        type="text"
        value={page}
        readOnly={isReadOnly}
        placeholder="i"
        aria-label="Dot leader page number"
        onChange={(e) => updateAttributes({ page: e.target.value })}
        onKeyDown={(e) => {
          if (e.key === 'Tab' && e.shiftKey) {
            e.preventDefault();
            titleInputRef.current?.focus();
          } else if (e.key === 'Enter') {
            e.preventDefault();
            insertRowBelowOrExit(false);
          }
        }}
        className="w-12 shrink-0 bg-transparent text-right font-medium tabular-nums text-inherit outline-none placeholder:text-neutral-400/75"
      />

      {!isReadOnly && (
        <div
          contentEditable={false}
          className={`no-print absolute -top-6 right-0 z-20 flex items-center gap-0.5 rounded border border-[#E2E6EC] bg-white px-1 py-0.5 text-[10px] text-[#475569] shadow-sm transition-opacity dark:border-[#2A303C] dark:bg-[#1E222B] dark:text-[#94A3B8] ${
            selected ? 'opacity-100' : 'pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100'
          }`}
        >
          <button
            type="button"
            title="Decrease entry indent"
            onClick={() => updateAttributes({ indent: Math.max(0, indent - 1) })}
            disabled={indent === 0}
            className="rounded p-0.5 hover:bg-[#F1F5F9] disabled:opacity-30 dark:hover:bg-[#2A303C]"
          >
            <IndentDecrease className="h-3 w-3" />
          </button>
          <button
            type="button"
            title="Increase entry indent"
            onClick={() => updateAttributes({ indent: Math.min(3, indent + 1) })}
            disabled={indent >= 3}
            className="rounded p-0.5 hover:bg-[#F1F5F9] disabled:opacity-30 dark:hover:bg-[#2A303C]"
          >
            <IndentIncrease className="h-3 w-3" />
          </button>
          <button
            type="button"
            title="Remove dot-leader row"
            onClick={deleteNode}
            className="rounded p-0.5 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/15"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      )}
    </NodeViewWrapper>
  );
}

export const DotLeaderNode = Node.create({
  name: 'dotLeader',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      title: {
        default: 'Figure 1.1: System Architecture Overview',
        parseHTML: (el) =>
          el.getAttribute('data-title') ??
          el.querySelector('.folio-dot-leader-title')?.textContent ??
          '',
      },
      page: {
        default: '1',
        parseHTML: (el) =>
          el.getAttribute('data-page') ??
          el.querySelector('.folio-dot-leader-page')?.textContent ??
          '',
      },
      indent: {
        default: 0,
        parseHTML: (el) => Math.max(0, Math.min(3, Number(el.getAttribute('data-indent')) || 0)),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="dot-leader"]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    const title = String(node.attrs.title ?? '');
    const page = String(node.attrs.page ?? '');
    const indent = Math.max(0, Math.min(3, Number(node.attrs.indent) || 0));
    const padLeft = indent > 0 ? `padding-left: ${indent * 18}px;` : '';

    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-type': 'dot-leader',
        'data-title': title,
        'data-page': page,
        'data-indent': String(indent),
        class: 'folio-dot-leader',
        style: padLeft || undefined,
      }),
      ['span', { class: 'folio-dot-leader-title' }, title],
      ['span', { class: 'folio-dot-leader-dots', 'aria-hidden': 'true' }],
      ['span', { class: 'folio-dot-leader-page' }, page],
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(DotLeaderNodeView);
  },

  addCommands() {
    return {
      insertDotLeaderRow:
        (attrs = {}) =>
        (props) => {
          return insertBlockAtTopLevel(
            props,
            {
              type: this.name,
              attrs: {
                title: attrs.title ?? 'Figure 1.1: System Architecture Overview',
                page: attrs.page ?? '1',
                indent: attrs.indent ?? 0,
              },
            },
            { appendExitParagraph: true }
          );
        },
    };
  },
});
