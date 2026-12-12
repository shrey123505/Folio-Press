import type { CommandProps, Editor, JSONContent } from '@tiptap/core';
import { TextSelection, type Selection } from '@tiptap/pm/state';

/**
 * Container blocks that block-level "+ Insert" elements should NOT nest inside.
 * When the cursor is inside any of these, inserting a new block-level widget
 * (code block, math block, chart, diagram, TOC, callout, table, columns, signature, page break)
 * places the new block cleanly at top-level immediately after the container.
 */
export const CONTAINER_BLOCK_NAMES = new Set([
  'table',
  'callout',
  'columns',
  'codeBlock',
  'blockquote',
]);

export interface ContainerAncestor {
  depth: number;
  name: string;
}

/**
 * Pure helper (unit-testable without a DOM): given the list of ancestor node names
 * from depth 1 down to the cursor's parent, find the shallowest enclosing container depth
 * that should be escaped.
 */
export function findEscapeContainerDepth(
  ancestors: ContainerAncestor[],
  containerNames: ReadonlySet<string> = CONTAINER_BLOCK_NAMES
): number | null {
  for (const anc of ancestors) {
    if (anc.depth >= 1 && containerNames.has(anc.name)) {
      return anc.depth;
    }
  }
  return null;
}

export interface TopLevelInsertTarget {
  pos: number;
  escapedContainer: boolean;
}

/**
 * Inspects a ProseMirror EditorState or Transaction selection and returns the insertion position:
 * - If inside a container block (`table`, `callout`, `columns`, `codeBlock`, `blockquote`),
 *   returns `{ pos: $from.after(containerDepth), escapedContainer: true }`.
 * - Otherwise returns `{ pos: selection.from, escapedContainer: false }`.
 */
export function findTopLevelInsertPos(
  stateOrTr: { selection: Selection },
  containerNames: ReadonlySet<string> = CONTAINER_BLOCK_NAMES
): TopLevelInsertTarget {
  const { $from } = stateOrTr.selection;
  const ancestors: ContainerAncestor[] = [];
  for (let d = 1; d <= $from.depth; d += 1) {
    ancestors.push({ depth: d, name: $from.node(d).type.name });
  }
  const escapeDepth = findEscapeContainerDepth(ancestors, containerNames);
  if (escapeDepth !== null) {
    return {
      pos: $from.after(escapeDepth),
      escapedContainer: true,
    };
  }
  return {
    pos: stateOrTr.selection.from,
    escapedContainer: false,
  };
}

export interface InsertBlockOptions {
  /** If provided, places cursor inside the newly inserted node with this name. */
  focusInnerNodeType?: string;
  /** Offset from the start of the matched node to place the text selection (default 1). */
  innerOffset?: number;
  /** Whether to append an exit paragraph after the inserted block (default true). */
  appendExitParagraph?: boolean;
}

/**
 * Inserts one or more block-level TipTap JSON nodes at top level (escaping any enclosing
 * table, callout, columns, code block, or blockquote) using the active TipTap CommandProps
 * transaction so chained commands (e.g. `editor.chain().focus().insertX().run()`) execute
 * in a single atomic ProseMirror transaction without mismatched-transaction errors.
 */
export function insertBlockAtTopLevel(
  props: Pick<CommandProps, 'commands' | 'tr' | 'dispatch'>,
  nodes: JSONContent | JSONContent[],
  options: InsertBlockOptions = {}
): boolean {
  const { commands, tr, dispatch } = props;
  const {
    focusInnerNodeType,
    innerOffset = 1,
    appendExitParagraph = true,
  } = options;

  const list = Array.isArray(nodes) ? [...nodes] : [nodes];
  const payload: JSONContent[] = appendExitParagraph
    ? [...list, { type: 'paragraph' }]
    : list;

  const { pos: targetInsertPos, escapedContainer } = findTopLevelInsertPos(tr);

  const ok = escapedContainer
    ? commands.insertContentAt(targetInsertPos, payload)
    : commands.insertContent(payload);

  if (!ok) return false;

  if (dispatch) {
    const searchStart = Math.max(0, targetInsertPos - 2);
    const searchEnd = Math.min(tr.doc.content.size, targetInsertPos + 40);

    if (focusInnerNodeType) {
      let matchedPos: number | null = null;
      tr.doc.nodesBetween(searchStart, searchEnd, (node, pos) => {
        if (node.type.name === focusInnerNodeType && matchedPos === null) {
          matchedPos = pos + innerOffset;
          return false;
        }
        return true;
      });
      if (matchedPos !== null) {
        const clamped = Math.min(Math.max(1, matchedPos), tr.doc.content.size);
        tr.setSelection(TextSelection.near(tr.doc.resolve(clamped)));
      }
    } else if (escapedContainer) {
      let exitPos: number | null = null;
      tr.doc.nodesBetween(targetInsertPos, tr.doc.content.size, (node, pos) => {
        if (pos > targetInsertPos && node.type.name === 'paragraph' && exitPos === null) {
          exitPos = pos + 1;
          return false;
        }
        return true;
      });
      if (exitPos !== null) {
        const clamped = Math.min(Math.max(1, exitPos), tr.doc.content.size);
        tr.setSelection(TextSelection.near(tr.doc.resolve(clamped)));
      }
    }
  }

  return true;
}

/**
 * Inserts a Smart Table at top level (never nested inside another table, callout, columns, or code block),
 * and ensures an exit paragraph exists immediately below the table.
 */
export function insertTableAtTopLevel(
  editor: Editor,
  opts: { rows?: number; cols?: number; withHeaderRow?: boolean } = {}
): boolean {
  const { rows = 3, cols = 3, withHeaderRow = true } = opts;
  const { pos, escapedContainer } = findTopLevelInsertPos(editor.state);

  if (escapedContainer) {
    editor
      .chain()
      .focus()
      .insertContentAt(pos, { type: 'paragraph' })
      .setTextSelection(Math.min(pos + 1, editor.state.doc.content.size + 1))
      .run();
  }

  const inserted = editor
    .chain()
    .focus()
    .insertTable({ rows, cols, withHeaderRow })
    .run();

  if (inserted) {
    const { state } = editor;
    const { $from } = state.selection;
    let tableDepth: number | null = null;
    for (let d = 1; d <= $from.depth; d += 1) {
      if ($from.node(d).type.name === 'table') {
        tableDepth = d;
        break;
      }
    }
    if (tableDepth !== null) {
      const afterTable = $from.after(tableDepth);
      const nextNode = state.doc.nodeAt(afterTable);
      if (!nextNode || nextNode.type.name !== 'paragraph') {
        const { tr } = editor.state;
        const paragraphNode = editor.state.schema.nodes.paragraph?.create();
        if (paragraphNode) {
          tr.insert(afterTable, paragraphNode);
          editor.view.dispatch(tr);
        }
      }
    }
  }

  return inserted;
}
