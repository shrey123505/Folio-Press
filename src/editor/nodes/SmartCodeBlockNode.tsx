import { useState } from 'react';
import { Node, mergeAttributes } from '@tiptap/core';
import {
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { Check, Copy, Trash2 } from 'lucide-react';
import {
  CODE_LANGUAGES,
  tokenizeCode,
  type SupportedCodeLanguage,
} from '../../utils/codeHighlight';
import { insertBlockAtTopLevel } from '../blockInsert';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    smartCodeBlock: {
      insertSmartCodeBlock: (language?: SupportedCodeLanguage) => ReturnType;
    };
  }
}

function SmartCodeBlockView({ node, updateAttributes, deleteNode }: NodeViewProps) {
  const language = ((node.attrs.language as SupportedCodeLanguage) || 'typescript');
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(node.textContent);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked in restricted contexts
    }
  };

  return (
    <NodeViewWrapper
      data-type="code-block"
      className="my-4 overflow-hidden rounded-lg border border-[#242B38] bg-[#0F172A] text-[#E2E8F0] shadow-xs"
    >
      <div
        contentEditable={false}
        className="flex items-center justify-between border-b border-white/10 bg-[#161E2E] px-3 py-1.5 text-[11px]"
      >
        <select
          aria-label="Code block language"
          value={language}
          onChange={(e) => updateAttributes({ language: e.target.value })}
          className="rounded border border-white/15 bg-[#0F172A] px-2 py-0.5 font-mono text-[11px] font-medium text-slate-200 focus:border-blue-500 focus:outline-none"
        >
          {CODE_LANGUAGES.map((lang) => (
            <option key={lang.id} value={lang.id}>
              {lang.label}
            </option>
          ))}
        </select>

        <div className="no-print flex items-center gap-1">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
          >
            {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
          <button
            type="button"
            onClick={() => deleteNode()}
            aria-label="Delete code block"
            className="inline-flex h-5 w-5 items-center justify-center rounded text-slate-400 hover:bg-red-500/20 hover:text-red-300"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      </div>

      <pre className="relative m-0 overflow-x-auto bg-transparent p-3.5 font-mono text-[12.5px] leading-relaxed">
        {node.textContent.length === 0 && (
          <span
            contentEditable={false}
            aria-hidden="true"
            className="pointer-events-none absolute left-3.5 top-3.5 select-none font-mono text-[12.5px] text-slate-500"
          >
            // Write code here…
          </span>
        )}
        <NodeViewContent className="block min-h-[1.5em] bg-transparent p-0 text-slate-100" />
      </pre>
    </NodeViewWrapper>
  );
}

const codeHighlightKey = new PluginKey('folioCodeHighlight');

export const SmartCodeBlockNode = Node.create({
  name: 'codeBlock',
  group: 'block',
  content: 'text*',
  marks: '',
  code: true,
  defining: true,

  addAttributes() {
    return {
      language: {
        default: 'typescript',
        parseHTML: (el) =>
          el.getAttribute('data-language') ||
          el.querySelector('code')?.className.replace(/^language-/, '') ||
          'typescript',
        renderHTML: (attrs) => ({
          'data-language': attrs.language || 'typescript',
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'pre', preserveWhitespace: 'full' }];
  },

  renderHTML({ HTMLAttributes }) {
    const lang = (HTMLAttributes['data-language'] as string) || 'typescript';
    return [
      'pre',
      mergeAttributes(HTMLAttributes, { class: 'folio-code-block' }),
      ['code', { class: `language-${lang}` }, 0],
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(SmartCodeBlockView);
  },

  addKeyboardShortcuts() {
    let lastEmptyBackspaceAt = 0;
    return {
      Backspace: () => {
        const { state } = this.editor;
        const { selection } = state;
        const { $from, empty } = selection;
        if (!empty || $from.parent.type.name !== this.name) return false;
        // Guard against accidentally destroying an empty code block on a single stray Backspace
        if ($from.parentOffset === 0 && $from.parent.textContent.length === 0) {
          const now = Date.now();
          if (now - lastEmptyBackspaceAt > 450) {
            lastEmptyBackspaceAt = now;
            return true; // swallow first Backspace to preserve the empty code block
          }
          lastEmptyBackspaceAt = 0;
          return false; // allow intentional double-Backspace to unwrap/delete
        }
        return false;
      },
    };
  },

  addCommands() {
    return {
      insertSmartCodeBlock:
        (language: SupportedCodeLanguage = 'typescript') =>
        (props) => {
          return insertBlockAtTopLevel(
            props,
            {
              type: this.name,
              attrs: { language },
            },
            { focusInnerNodeType: this.name, innerOffset: 1 }
          );
        },
    };
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: codeHighlightKey,
        props: {
          decorations(state) {
            const decorations: Decoration[] = [];
            state.doc.descendants((node, pos) => {
              if (node.type.name !== 'codeBlock') return true;
              const lang = (node.attrs.language as SupportedCodeLanguage) || 'typescript';
              const text = node.textContent;
              if (!text) return false;

              const tokens = tokenizeCode(text, lang);
              let offset = pos + 1;
              for (const tok of tokens) {
                const end = offset + tok.text.length;
                if (tok.type !== 'plain') {
                  decorations.push(
                    Decoration.inline(offset, end, {
                      class: `tok-${tok.type}`,
                    })
                  );
                }
                offset = end;
              }
              return false;
            });
            return DecorationSet.create(state.doc, decorations);
          },
        },
      }),
    ];
  },
});
