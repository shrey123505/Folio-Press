import { Extension } from '@tiptap/core';
import type { Editor } from '@tiptap/react';
import { Table } from '@tiptap/extension-table';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { evaluateTableMatrix } from '../../utils/tableFormulas';

export type TableBorderMode = 'all' | 'horizontal' | 'none';

export const SmartTable = Table.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      zebra: {
        default: false,
        parseHTML: (el) => el.getAttribute('data-zebra') === 'true',
        renderHTML: (attrs) => (attrs.zebra ? { 'data-zebra': 'true' } : {}),
      },
      borders: {
        default: 'all' as TableBorderMode,
        parseHTML: (el) => {
          const val = el.getAttribute('data-borders');
          if (val === 'none' || val === 'horizontal' || val === 'all') return val;
          return 'all';
        },
        renderHTML: (attrs) =>
          attrs.borders && attrs.borders !== 'all' ? { 'data-borders': attrs.borders } : {},
      },
    };
  },
});

const cellExtraAttributes = {
  backgroundColor: {
    default: null,
    parseHTML: (el: HTMLElement) => el.getAttribute('data-bg') || el.style.backgroundColor || null,
    renderHTML: (attrs: { backgroundColor?: string | null }) => {
      if (!attrs.backgroundColor) return {};
      return {
        'data-bg': attrs.backgroundColor,
        style: `background-color: ${attrs.backgroundColor}`,
      };
    },
  },
  textAlign: {
    default: null,
    parseHTML: (el: HTMLElement) => el.getAttribute('data-align') || el.style.textAlign || null,
    renderHTML: (attrs: { textAlign?: string | null }) => {
      if (!attrs.textAlign) return {};
      return {
        'data-align': attrs.textAlign,
        style: `text-align: ${attrs.textAlign}`,
      };
    },
  },
};

export const SmartTableCell = TableCell.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      ...cellExtraAttributes,
    };
  },
});

export const SmartTableHeader = TableHeader.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      ...cellExtraAttributes,
    };
  },
});

const formulaPluginKey = new PluginKey('folioTableFormulas');

/**
 * Live Table Formula Decoration Extension:
 * Evaluates any table cell whose text starts with `=` across the entire table.
 * When the cursor is NOT inside the formula cell, overlays the live computed numeric/currency result;
 * clicking into the cell reveals the editable `=...` formula with a subtle `fx` badge.
 */
export const TableFormulaExtension = Extension.create({
  name: 'tableFormulas',

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: formulaPluginKey,
        props: {
          decorations(state) {
            const decorations: Decoration[] = [];
            const selPos = state.selection.from;

            state.doc.descendants((node, pos) => {
              if (node.type.name !== 'table') return true;

              const matrix: string[][] = [];
              const cellPositions: Array<Array<{ from: number; to: number }>> = [];

              let rowOffset = pos + 1;
              node.forEach((rowNode) => {
                const rowValues: string[] = [];
                const rowPos: Array<{ from: number; to: number }> = [];
                let cellOffset = rowOffset + 1;
                rowNode.forEach((cellNode) => {
                  rowValues.push(cellNode.textContent.trim());
                  rowPos.push({ from: cellOffset, to: cellOffset + cellNode.nodeSize });
                  cellOffset += cellNode.nodeSize;
                });
                matrix.push(rowValues);
                cellPositions.push(rowPos);
                rowOffset += rowNode.nodeSize;
              });

              const evaluated = evaluateTableMatrix(matrix);
              for (let r = 0; r < evaluated.length; r += 1) {
                for (let c = 0; c < evaluated[r].length; c += 1) {
                  const res = evaluated[r][c];
                  if (!res.isFormula) continue;
                  const bounds = cellPositions[r]?.[c];
                  if (!bounds) continue;

                  const isEditingThisCell = selPos >= bounds.from && selPos <= bounds.to;
                  if (isEditingThisCell) {
                    decorations.push(
                      Decoration.node(bounds.from, bounds.to, {
                        class: 'folio-formula-editing',
                        'data-formula-preview': res.formatted,
                        'aria-label': `Editing formula ${res.raw}, evaluates to ${res.formatted}`,
                      })
                    );
                  } else {
                    decorations.push(
                      Decoration.node(bounds.from, bounds.to, {
                        class: res.error ? 'folio-formula-rendered folio-formula-error' : 'folio-formula-rendered',
                        'data-formula-result': res.formatted,
                        'aria-label': `Formula ${res.raw} equals ${res.formatted}`,
                        title: `Formula: ${res.raw} → ${res.formatted} (click to edit)`,
                      })
                    );
                  }
                }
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

/**
 * Sorts the active table's body rows (preserving header row and formula summary rows at bottom)
 * by the currently focused column in ascending or descending order (numeric-aware).
 */
export function sortActiveTableColumn(editor: Editor, direction: 'asc' | 'desc' = 'asc'): boolean {
  const { state, view } = editor;
  const { $from } = state.selection;

  let tableDepth = -1;
  let cellDepth = -1;
  for (let d = $from.depth; d > 0; d -= 1) {
    const name = $from.node(d).type.name;
    if (cellDepth === -1 && (name === 'tableCell' || name === 'tableHeader')) {
      cellDepth = d;
    }
    if (name === 'table') {
      tableDepth = d;
      break;
    }
  }
  if (tableDepth === -1 || cellDepth === -1) return false;

  const tablePos = $from.before(tableDepth);
  const tableNode = $from.node(tableDepth);
  const colIndex = $from.index(cellDepth - 1);

  const rows = [];
  for (let i = 0; i < tableNode.childCount; i += 1) {
    rows.push(tableNode.child(i));
  }
  if (rows.length <= 2) return false;

  const firstRowIsHeader = rows[0].firstChild?.type.name === 'tableHeader';
  const headRows = firstRowIsHeader ? [rows[0]] : [];
  const bodyRows = firstRowIsHeader ? rows.slice(1) : rows.slice();

  // Keep trailing summary rows (containing =SUM / Subtotal / Total) pinned at bottom
  const trailingSummary: typeof bodyRows = [];
  while (bodyRows.length > 1) {
    const lastText = bodyRows[bodyRows.length - 1].textContent.trim();
    if (/^(=|subtotal|total|tax)/i.test(lastText) || lastText.includes('=SUM') || lastText.includes('=D')) {
      trailingSummary.unshift(bodyRows.pop()!);
    } else {
      break;
    }
  }

  const getSortKey = (row: (typeof bodyRows)[number]): { num: number | null; str: string } => {
    const cell = colIndex < row.childCount ? row.child(colIndex) : null;
    const text = cell ? cell.textContent.trim() : '';
    const numMatch = text.match(/^(?:[$€£₹]\s*)?(-?[\d,]+(?:\.\d+)?)/);
    const num = numMatch ? Number(numMatch[1].replace(/,/g, '')) : null;
    return { num: num !== null && Number.isFinite(num) ? num : null, str: text.toLowerCase() };
  };

  bodyRows.sort((a, b) => {
    const ka = getSortKey(a);
    const kb = getSortKey(b);
    let cmp = 0;
    if (ka.num !== null && kb.num !== null) {
      cmp = ka.num - kb.num;
    } else {
      cmp = ka.str.localeCompare(kb.str, undefined, { numeric: true });
    }
    return direction === 'asc' ? cmp : -cmp;
  });

  const nextTable = tableNode.type.create(tableNode.attrs, [...headRows, ...bodyRows, ...trailingSummary]);
  const tr = state.tr.replaceWith(tablePos, tablePos + tableNode.nodeSize, nextTable);
  view.dispatch(tr);
  editor.commands.focus();
  return true;
}
