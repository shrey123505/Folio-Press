import { Node, mergeAttributes } from '@tiptap/core';
import {
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react';
import {
  AlertTriangle,
  Bookmark,
  Info,
  Lightbulb,
  OctagonAlert,
  Trash2,
} from 'lucide-react';
import { insertBlockAtTopLevel } from '../blockInsert';

export type CalloutVariant = 'info' | 'tip' | 'warning' | 'danger' | 'note';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    callout: {
      insertCallout: (variant?: CalloutVariant) => ReturnType;
    };
  }
}

const CALLOUT_META: Record<
  CalloutVariant,
  {
    label: string;
    icon: typeof Info;
    surfaceClass: string;
    iconClass: string;
  }
> = {
  info: {
    label: 'Info',
    icon: Info,
    surfaceClass:
      'border-blue-200 bg-blue-50/75 text-[#1E3A8A] dark:border-blue-500/30 dark:bg-blue-950/35 dark:text-blue-100',
    iconClass: 'text-blue-600 dark:text-blue-400',
  },
  tip: {
    label: 'Tip',
    icon: Lightbulb,
    surfaceClass:
      'border-emerald-200 bg-emerald-50/75 text-emerald-950 dark:border-emerald-500/30 dark:bg-emerald-950/35 dark:text-emerald-100',
    iconClass: 'text-emerald-600 dark:text-emerald-400',
  },
  warning: {
    label: 'Warning',
    icon: AlertTriangle,
    surfaceClass:
      'border-amber-200 bg-amber-50/80 text-amber-950 dark:border-amber-500/30 dark:bg-amber-950/35 dark:text-amber-100',
    iconClass: 'text-amber-600 dark:text-amber-400',
  },
  danger: {
    label: 'Danger',
    icon: OctagonAlert,
    surfaceClass:
      'border-rose-200 bg-rose-50/80 text-rose-950 dark:border-rose-500/30 dark:bg-rose-950/35 dark:text-rose-100',
    iconClass: 'text-rose-600 dark:text-rose-400',
  },
  note: {
    label: 'Note',
    icon: Bookmark,
    surfaceClass:
      'border-[#D8DEE6] bg-[#F8FAFC] text-[#1E293B] dark:border-[#2E3645] dark:bg-[#1E222B] dark:text-[#E2E8F0]',
    iconClass: 'text-[#475569] dark:text-[#94A3B8]',
  },
};

function CalloutNodeView({ node, updateAttributes, deleteNode }: NodeViewProps) {
  const variant = ((node.attrs.variant as CalloutVariant) || 'info') in CALLOUT_META
    ? (node.attrs.variant as CalloutVariant)
    : 'info';
  const meta = CALLOUT_META[variant];
  const Icon = meta.icon;

  return (
    <NodeViewWrapper
      data-type="callout"
      data-variant={variant}
      className={`group relative my-4 rounded-lg border px-4 py-3 ${meta.surfaceClass}`}
    >
      {/* Subtle Hover Variant Switcher */}
      <div
        contentEditable={false}
        className="no-print absolute -top-3.5 right-2.5 flex items-center gap-0.5 rounded-md border border-[#E2E6EC] bg-white px-1 py-0.5 opacity-0 shadow-sm transition-opacity group-hover:opacity-100 focus-within:opacity-100 dark:border-[#2A303C] dark:bg-[#161920]"
      >
        {(Object.keys(CALLOUT_META) as CalloutVariant[]).map((v) => (
          <button
            key={v}
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => updateAttributes({ variant: v })}
            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
              variant === v
                ? 'bg-[#2563EB] text-white'
                : 'text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#111827] dark:text-[#94A3B8] dark:hover:bg-[#2A303C]'
            }`}
          >
            {CALLOUT_META[v].label}
          </button>
        ))}
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => deleteNode()}
          aria-label="Delete callout"
          className="ml-0.5 inline-flex h-5 w-5 items-center justify-center rounded text-[#64748B] hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10 dark:hover:text-red-400"
        >
          <Trash2 className="h-3 w-3" />
        </button>
      </div>

      <div className="flex items-start gap-3">
        <span contentEditable={false} className={`mt-0.5 shrink-0 ${meta.iconClass}`}>
          <Icon className="h-4 w-4" />
        </span>
        <div className="relative min-w-0 flex-1 text-[13.5px] leading-relaxed">
          {node.childCount === 1 &&
            node.firstChild?.type.name === 'paragraph' &&
            node.textContent.trim().length === 0 && (
            <span
              contentEditable={false}
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 select-none opacity-45"
            >
              Write your highlighted note or callout…
            </span>
          )}
          <NodeViewContent className="min-h-[1.5em]" />
        </div>
      </div>
    </NodeViewWrapper>
  );
}

export const CalloutNode = Node.create({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,

  addAttributes() {
    return {
      variant: {
        default: 'info',
        parseHTML: (el) => (el.getAttribute('data-variant') as CalloutVariant) || 'info',
        renderHTML: (attrs) => ({ 'data-variant': attrs.variant || 'info' }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="callout"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-type': 'callout',
        class: `folio-callout folio-callout-${HTMLAttributes['data-variant'] || 'info'}`,
      }),
      0,
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(CalloutNodeView);
  },

  addCommands() {
    return {
      insertCallout:
        (variant: CalloutVariant = 'info') =>
        (props) => {
          return insertBlockAtTopLevel(
            props,
            {
              type: this.name,
              attrs: { variant },
              content: [{ type: 'paragraph' }],
            },
            { focusInnerNodeType: this.name, innerOffset: 2 }
          );
        },
    };
  },
});
