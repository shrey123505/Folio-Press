import { Extension, Node, mergeAttributes } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import { TextStyle, FontFamily, FontSize, LineHeight } from '@tiptap/extension-text-style';
import Color from '@tiptap/extension-color';
import Highlight from '@tiptap/extension-highlight';
import TextAlign from '@tiptap/extension-text-align';
import Link from '@tiptap/extension-link';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import TableRow from '@tiptap/extension-table-row';
import Placeholder from '@tiptap/extension-placeholder';
import Typography from '@tiptap/extension-typography';

import { SmartImageNode } from './nodes/SmartImageNode';
import {
  SmartTable,
  SmartTableCell,
  SmartTableHeader,
  TableFormulaExtension,
} from './nodes/SmartTableExtension';
import { ColumnItemNode, ColumnsNode } from './nodes/ColumnsNode';
import { CalloutNode } from './nodes/CalloutNode';
import { SmartCodeBlockNode } from './nodes/SmartCodeBlockNode';
import { InlineMathNode, MathBlockNode } from './nodes/MathNodes';
import { MermaidDiagramNode } from './nodes/MermaidDiagramNode';
import { ChartBlockNode } from './nodes/ChartBlockNode';
import { SignatureBlockNode } from './nodes/SignatureBlockNode';
import { TocBlockNode } from './nodes/TocBlockNode';
import { SectionBreakNode } from './nodes/SectionBreakNode';
import { DotLeaderNode } from './nodes/DotLeaderNode';
import { ParagraphIndentExtension } from './ParagraphIndentExtension';
import { CommentMark } from './marks/CommentMark';
import {
  SuggestionDeleteMark,
  SuggestionInsertMark,
  TrackChangesExtension,
} from './marks/TrackChangesExtension';
import { insertBlockAtTopLevel } from './blockInsert';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    pageBreak: {
      insertPageBreak: () => ReturnType;
    };
  }
}

export const PageBreakNode = Node.create({
  name: 'pageBreak',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  parseHTML() {
    return [{ tag: 'div[data-type="page-break"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-type': 'page-break',
        class: 'folio-page-break',
        contenteditable: 'false',
      }),
      ['span', {}, 'Page Break'],
    ];
  },

  addCommands() {
    return {
      insertPageBreak:
        () =>
        (props) => {
          return insertBlockAtTopLevel(props, { type: this.name });
        },
    };
  },

  addKeyboardShortcuts() {
    return {
      'Mod-Enter': () => this.editor.commands.insertPageBreak(),
    };
  },
});

export const TabIndentExtension = Extension.create({
  name: 'tabIndent',

  addKeyboardShortcuts() {
    return {
      Tab: () => {
        if (this.editor.isActive('table')) {
          return this.editor.commands.goToNextCell();
        }
        if (this.editor.isActive('codeBlock')) {
          return this.editor.commands.insertContent('  ');
        }
        if (this.editor.can().sinkListItem('listItem')) {
          return this.editor.commands.sinkListItem('listItem');
        }
        if (this.editor.can().sinkListItem('taskItem')) {
          return this.editor.commands.sinkListItem('taskItem');
        }
        const { $from, empty } = this.editor.state.selection;
        if (!empty || $from.parentOffset === 0) {
          if (this.editor.commands.increaseIndent()) {
            return true;
          }
        }
        return this.editor.commands.insertContent('\u00A0\u00A0\u00A0\u00A0');
      },
      'Shift-Tab': () => {
        if (this.editor.isActive('table')) {
          return this.editor.commands.goToPreviousCell();
        }
        if (this.editor.can().liftListItem('listItem')) {
          return this.editor.commands.liftListItem('listItem');
        }
        if (this.editor.can().liftListItem('taskItem')) {
          return this.editor.commands.liftListItem('taskItem');
        }
        if (this.editor.commands.decreaseIndent()) {
          return true;
        }
        return false;
      },
    };
  },
});

export function createFolioExtensions() {
  return [
    StarterKit.configure({
      link: false,
      underline: false,
      codeBlock: false,
      heading: { levels: [1, 2, 3] },
    }),
    Underline,
    TextStyle,
    FontFamily,
    FontSize,
    LineHeight,
    ParagraphIndentExtension,
    Color,
    Highlight.configure({ multicolor: true }),
    TextAlign.configure({
      types: ['heading', 'paragraph'],
    }),
    Link.configure({
      openOnClick: false,
      autolink: true,
      HTMLAttributes: {
        rel: 'noopener noreferrer',
        target: '_blank',
      },
    }),
    TaskList,
    TaskItem.configure({
      nested: true,
    }),
    SmartTable.configure({
      resizable: true,
      allowTableNodeSelection: true,
    }),
    TableRow,
    SmartTableHeader,
    SmartTableCell,
    TableFormulaExtension,
    SmartImageNode,
    ColumnsNode,
    ColumnItemNode,
    CalloutNode,
    SmartCodeBlockNode,
    InlineMathNode,
    MathBlockNode,
    MermaidDiagramNode,
    ChartBlockNode,
    SignatureBlockNode,
    TocBlockNode,
    SectionBreakNode,
    DotLeaderNode,
    CommentMark,
    SuggestionInsertMark,
    SuggestionDeleteMark,
    TrackChangesExtension,
    Placeholder.configure({
      placeholder: 'Start writing, or type "/" for blocks, snippets, tables, charts, or /ai…',
    }),
    Typography,
    PageBreakNode,
    TabIndentExtension,
  ];
}
