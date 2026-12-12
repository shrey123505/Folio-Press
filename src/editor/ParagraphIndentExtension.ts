import { Extension } from '@tiptap/core';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    paragraphLayout: {
      increaseIndent: () => ReturnType;
      decreaseIndent: () => ReturnType;
      setBlockLineHeight: (lineHeight: string | null) => ReturnType;
    };
  }
}

const INDENT_STEP_MM = 10;
const MAX_INDENT_LEVEL = 6;

export const ParagraphIndentExtension = Extension.create({
  name: 'paragraphLayout',

  addGlobalAttributes() {
    return [
      {
        types: ['paragraph', 'heading'],
        attributes: {
          indent: {
            default: 0,
            parseHTML: (element: HTMLElement) => {
              const dataIndent = element.getAttribute('data-indent');
              if (dataIndent !== null) {
                const parsed = Number(dataIndent);
                if (Number.isFinite(parsed)) {
                  return Math.max(0, Math.min(MAX_INDENT_LEVEL, Math.round(parsed)));
                }
              }
              const pad = element.style.paddingLeft || element.style.marginLeft;
              if (pad) {
                const mmMatch = pad.match(/([\d.]+)\s*mm/i);
                if (mmMatch) {
                  return Math.max(
                    0,
                    Math.min(MAX_INDENT_LEVEL, Math.round(Number(mmMatch[1]) / INDENT_STEP_MM))
                  );
                }
                const pxMatch = pad.match(/([\d.]+)\s*px/i);
                if (pxMatch) {
                  return Math.max(
                    0,
                    Math.min(MAX_INDENT_LEVEL, Math.round(Number(pxMatch[1]) / 36))
                  );
                }
              }
              return 0;
            },
            renderHTML: (attributes: Record<string, unknown>) => {
              const level = Math.max(0, Math.min(MAX_INDENT_LEVEL, Number(attributes.indent) || 0));
              if (!level) return {};
              return {
                'data-indent': String(level),
                style: `padding-left: ${level * INDENT_STEP_MM}mm`,
              };
            },
          },
          blockLineHeight: {
            default: null,
            parseHTML: (element: HTMLElement) => {
              const dataLh = element.getAttribute('data-line-height');
              if (dataLh) return dataLh;
              const styleLh = element.style.lineHeight;
              return styleLh || null;
            },
            renderHTML: (attributes: Record<string, unknown>) => {
              const lh = attributes.blockLineHeight as string | null | undefined;
              if (!lh) return {};
              return {
                'data-line-height': String(lh),
                style: `line-height: ${lh}`,
              };
            },
          },
        },
      },
    ];
  },

  addCommands() {
    const updateIndent =
      (delta: 1 | -1) =>
      ({ tr, state, dispatch }: { tr: any; state: any; dispatch?: (tr: any) => void }) => {
        const { from, to } = state.selection;
        let changed = false;
        state.doc.nodesBetween(from, to, (node: any, pos: number) => {
          if (node.type.name === 'paragraph' || node.type.name === 'heading') {
            const current = Math.max(0, Math.min(MAX_INDENT_LEVEL, Number(node.attrs.indent) || 0));
            const next = Math.max(0, Math.min(MAX_INDENT_LEVEL, current + delta));
            if (next !== current) {
              tr.setNodeMarkup(pos, undefined, { ...node.attrs, indent: next });
              changed = true;
            }
            return false;
          }
          return true;
        });
        if (changed && dispatch) dispatch(tr);
        return changed;
      };

    return {
      increaseIndent: () => updateIndent(1),
      decreaseIndent: () => updateIndent(-1),
      setBlockLineHeight:
        (lineHeight: string | null) =>
        ({ tr, state, dispatch }: { tr: any; state: any; dispatch?: (tr: any) => void }) => {
          const { from, to } = state.selection;
          let changed = false;
          state.doc.nodesBetween(from, to, (node: any, pos: number) => {
            if (node.type.name === 'paragraph' || node.type.name === 'heading') {
              if (node.attrs.blockLineHeight !== lineHeight) {
                tr.setNodeMarkup(pos, undefined, {
                  ...node.attrs,
                  blockLineHeight: lineHeight,
                });
                changed = true;
              }
              return false;
            }
            return true;
          });
          if (changed && dispatch) dispatch(tr);
          return changed;
        },
    };
  },
});
