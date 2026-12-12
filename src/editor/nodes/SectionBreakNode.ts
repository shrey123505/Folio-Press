import { Node, mergeAttributes } from '@tiptap/core';
import { insertBlockAtTopLevel } from '../blockInsert';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    sectionBreak: {
      insertSectionBreak: () => ReturnType;
    };
  }
}

export const SectionBreakNode = Node.create({
  name: 'sectionBreak',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  parseHTML() {
    return [{ tag: 'div[data-type="section-break"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-type': 'section-break',
        class: 'folio-section-break',
        contenteditable: 'false',
      }),
      ['span', {}, 'Section Break (Next Page)'],
    ];
  },

  addCommands() {
    return {
      insertSectionBreak:
        () =>
        (props) => {
          return insertBlockAtTopLevel(props, { type: this.name });
        },
    };
  },
});
