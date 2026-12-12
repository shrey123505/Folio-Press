import { Node, mergeAttributes } from '@tiptap/core';
import { insertBlockAtTopLevel } from '../blockInsert';

export type ColumnLayoutVariant = '2-equal' | '2-sidebar' | '3-equal';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    columns: {
      insertColumns: (layout: ColumnLayoutVariant) => ReturnType;
      setColumnsLayout: (layout: ColumnLayoutVariant) => ReturnType;
    };
  }
}

export const ColumnItemNode = Node.create({
  name: 'columnItem',
  content: 'block+',
  isolating: true,

  parseHTML() {
    return [{ tag: 'div[data-type="column"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-type': 'column',
        class: 'folio-column-item',
      }),
      0,
    ];
  },
});

export const ColumnsNode = Node.create({
  name: 'columns',
  group: 'block',
  content: 'columnItem{2,3}',
  defining: true,

  addAttributes() {
    return {
      layout: {
        default: '2-equal',
        parseHTML: (el) => (el.getAttribute('data-layout') as ColumnLayoutVariant) || '2-equal',
        renderHTML: (attrs) => ({ 'data-layout': attrs.layout || '2-equal' }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="columns"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-type': 'columns',
        class: 'folio-columns',
      }),
      0,
    ];
  },

  addCommands() {
    return {
      insertColumns:
        (layout: ColumnLayoutVariant) =>
        (props) => {
          const colCount = layout === '3-equal' ? 3 : 2;
          const columns = Array.from({ length: colCount }, (_, idx) => ({
            type: 'columnItem',
            content: [
              {
                type: 'paragraph',
                content: [{ type: 'text', text: `Column ${idx + 1} content…` }],
              },
            ],
          }));
          return insertBlockAtTopLevel(
            props,
            {
              type: this.name,
              attrs: { layout },
              content: columns,
            },
            { focusInnerNodeType: 'columnItem', innerOffset: 2 }
          );
        },
      setColumnsLayout:
        (layout: ColumnLayoutVariant) =>
        ({ commands }) => {
          return commands.updateAttributes(this.name, { layout });
        },
    };
  },
});
