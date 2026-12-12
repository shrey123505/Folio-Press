import { Extension, Mark, mergeAttributes, type Editor } from '@tiptap/core';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import type { DocumentMode, TrackedChangeItem } from '../../types/document';

export const trackChangesModeRef: { current: DocumentMode; author: string } = {
  current: 'editing',
  author: 'You',
};

function makeChangeId(prefix: 'ins' | 'del'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export const SuggestionInsertMark = Mark.create({
  name: 'suggestionInsert',
  inclusive: false,

  addAttributes() {
    return {
      changeId: {
        default: null,
        parseHTML: (el) => el.getAttribute('data-change-id'),
        renderHTML: (attrs) => (attrs.changeId ? { 'data-change-id': attrs.changeId } : {}),
      },
      author: {
        default: 'You',
        parseHTML: (el) => el.getAttribute('data-author') || 'You',
        renderHTML: (attrs) => ({ 'data-author': attrs.author || 'You' }),
      },
      createdAt: {
        default: null,
        parseHTML: (el) => el.getAttribute('data-created-at'),
        renderHTML: (attrs) => (attrs.createdAt ? { 'data-created-at': attrs.createdAt } : {}),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'ins[data-suggestion="insert"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'ins',
      mergeAttributes(HTMLAttributes, {
        'data-suggestion': 'insert',
        class: 'folio-suggest-insert',
      }),
      0,
    ];
  },
});

export const SuggestionDeleteMark = Mark.create({
  name: 'suggestionDelete',
  inclusive: false,

  addAttributes() {
    return {
      changeId: {
        default: null,
        parseHTML: (el) => el.getAttribute('data-change-id'),
        renderHTML: (attrs) => (attrs.changeId ? { 'data-change-id': attrs.changeId } : {}),
      },
      author: {
        default: 'You',
        parseHTML: (el) => el.getAttribute('data-author') || 'You',
        renderHTML: (attrs) => ({ 'data-author': attrs.author || 'You' }),
      },
      createdAt: {
        default: null,
        parseHTML: (el) => el.getAttribute('data-created-at'),
        renderHTML: (attrs) => (attrs.createdAt ? { 'data-created-at': attrs.createdAt } : {}),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'del[data-suggestion="delete"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'del',
      mergeAttributes(HTMLAttributes, {
        'data-suggestion': 'delete',
        class: 'folio-suggest-delete',
      }),
      0,
    ];
  },
});

const trackChangesKey = new PluginKey('folioTrackChanges');

export const TrackChangesExtension = Extension.create({
  name: 'trackChanges',

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: trackChangesKey,
        props: {
          handleTextInput(view, from, to, text) {
            if (trackChangesModeRef.current !== 'suggesting') return false;
            const { state } = view;
            const insertType = state.schema.marks.suggestionInsert;
            const deleteType = state.schema.marks.suggestionDelete;
            if (!insertType || !deleteType) return false;

            const now = new Date().toISOString();
            const tr = state.tr;

            // If user selected text and typed over it, mark replaced text as deletion first
            if (to > from) {
              tr.addMark(
                from,
                to,
                deleteType.create({
                  changeId: makeChangeId('del'),
                  author: trackChangesModeRef.author,
                  createdAt: now,
                })
              );
            }

            // Reuse adjacent insertion mark ID when typing continuously for cleaner grouping
            let reuseId: string | null = null;
            if (from === to && from > 1) {
              const $pos = state.doc.resolve(from);
              const nodeBefore = $pos.nodeBefore;
              if (nodeBefore && nodeBefore.isText) {
                const existing = nodeBefore.marks.find((m) => m.type === insertType);
                if (existing?.attrs.changeId) {
                  reuseId = String(existing.attrs.changeId);
                }
              }
            }

            const mark = insertType.create({
              changeId: reuseId || makeChangeId('ins'),
              author: trackChangesModeRef.author,
              createdAt: now,
            });
            const insertPos = to;
            tr.insertText(text, insertPos, insertPos);
            tr.addMark(insertPos, insertPos + text.length, mark);
            tr.setStoredMarks([]);
            view.dispatch(tr);
            return true;
          },

          handleKeyDown(view, event) {
            if (trackChangesModeRef.current !== 'suggesting') return false;
            if (event.key !== 'Backspace' && event.key !== 'Delete') return false;

            const { state } = view;
            const { from, to, empty } = state.selection;
            const deleteType = state.schema.marks.suggestionDelete;
            const insertType = state.schema.marks.suggestionInsert;
            if (!deleteType || !insertType) return false;

            let rangeFrom = from;
            let rangeTo = to;

            if (empty) {
              if (event.key === 'Backspace') {
                if (from <= 1) return false;
                rangeFrom = from - 1;
                rangeTo = from;
              } else {
                if (to >= state.doc.content.size) return false;
                rangeFrom = to;
                rangeTo = to + 1;
              }
            }

            // Verify there is actual text in the target range
            const targetText = state.doc.textBetween(rangeFrom, rangeTo, '');
            if (!targetText) return false;

            // If deleting our own unaccepted insertion, remove it directly
            let allInserted = true;
            state.doc.nodesBetween(rangeFrom, rangeTo, (node) => {
              if (node.isText && !node.marks.some((m) => m.type === insertType)) {
                allInserted = false;
              }
            });
            if (allInserted) {
              view.dispatch(state.tr.delete(rangeFrom, rangeTo));
              return true;
            }

            // Otherwise mark the text as struck-through suggestionDelete instead of deleting
            const now = new Date().toISOString();
            const tr = state.tr.addMark(
              rangeFrom,
              rangeTo,
              deleteType.create({
                changeId: makeChangeId('del'),
                author: trackChangesModeRef.author,
                createdAt: now,
              })
            );
            // Move cursor cleanly past/before struck text
            const nextPos = Math.max(1, Math.min(tr.doc.content.size, event.key === 'Backspace' ? rangeFrom : rangeTo));
            try {
              tr.setSelection(TextSelection.create(tr.doc, nextPos));
            } catch {
              // Keep safe selection
            }
            view.dispatch(tr);
            return true;
          },
        },
      }),
    ];
  },
});

export function listTrackedChanges(editor: Editor | null): TrackedChangeItem[] {
  if (!editor) return [];
  const grouped = new Map<string, TrackedChangeItem>();

  editor.state.doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return;
    for (const mark of node.marks) {
      if (mark.type.name !== 'suggestionInsert' && mark.type.name !== 'suggestionDelete') {
        continue;
      }
      const type: 'insert' | 'delete' =
        mark.type.name === 'suggestionInsert' ? 'insert' : 'delete';
      const id = String(mark.attrs.changeId || `${type}-${pos}`);
      const existing = grouped.get(id);
      if (existing) {
        existing.text += node.text;
        existing.to = pos + node.nodeSize;
      } else {
        grouped.set(id, {
          id,
          type,
          text: node.text,
          author: String(mark.attrs.author || 'You'),
          createdAt: String(mark.attrs.createdAt || new Date().toISOString()),
          from: pos,
          to: pos + node.nodeSize,
        });
      }
    }
  });

  return Array.from(grouped.values()).sort((a, b) => a.from - b.from);
}

export function acceptTrackedChange(editor: Editor | null, changeId: string): boolean {
  if (!editor) return false;
  const { state, view } = editor;
  const tr = state.tr;
  const deletions: Array<{ from: number; to: number }> = [];

  state.doc.descendants((node, pos) => {
    if (!node.isText) return;
    for (const mark of node.marks) {
      const id = String(mark.attrs.changeId || `${mark.type.name === 'suggestionInsert' ? 'insert' : 'delete'}-${pos}`);
      if (id !== changeId) continue;
      if (mark.type.name === 'suggestionInsert') {
        tr.removeMark(pos, pos + node.nodeSize, mark);
      } else if (mark.type.name === 'suggestionDelete') {
        deletions.push({ from: pos, to: pos + node.nodeSize });
      }
    }
  });

  // Delete from end to start so positions remain accurate
  deletions.sort((a, b) => b.from - a.from).forEach(({ from, to }) => {
    tr.delete(from, to);
  });

  view.dispatch(tr);
  return true;
}

export function rejectTrackedChange(editor: Editor | null, changeId: string): boolean {
  if (!editor) return false;
  const { state, view } = editor;
  const tr = state.tr;
  const deletions: Array<{ from: number; to: number }> = [];

  state.doc.descendants((node, pos) => {
    if (!node.isText) return;
    for (const mark of node.marks) {
      const id = String(mark.attrs.changeId || `${mark.type.name === 'suggestionInsert' ? 'insert' : 'delete'}-${pos}`);
      if (id !== changeId) continue;
      if (mark.type.name === 'suggestionDelete') {
        tr.removeMark(pos, pos + node.nodeSize, mark);
      } else if (mark.type.name === 'suggestionInsert') {
        deletions.push({ from: pos, to: pos + node.nodeSize });
      }
    }
  });

  deletions.sort((a, b) => b.from - a.from).forEach(({ from, to }) => {
    tr.delete(from, to);
  });

  view.dispatch(tr);
  return true;
}

export function acceptAllTrackedChanges(editor: Editor | null): void {
  if (!editor) return;
  const { state, view } = editor;
  const tr = state.tr;
  const deletions: Array<{ from: number; to: number }> = [];

  state.doc.descendants((node, pos) => {
    if (!node.isText) return;
    for (const mark of node.marks) {
      if (mark.type.name === 'suggestionInsert') {
        tr.removeMark(pos, pos + node.nodeSize, mark);
      } else if (mark.type.name === 'suggestionDelete') {
        deletions.push({ from: pos, to: pos + node.nodeSize });
      }
    }
  });

  deletions.sort((a, b) => b.from - a.from).forEach(({ from, to }) => {
    tr.delete(from, to);
  });
  view.dispatch(tr);
}

export function rejectAllTrackedChanges(editor: Editor | null): void {
  if (!editor) return;
  const { state, view } = editor;
  const tr = state.tr;
  const deletions: Array<{ from: number; to: number }> = [];

  state.doc.descendants((node, pos) => {
    if (!node.isText) return;
    for (const mark of node.marks) {
      if (mark.type.name === 'suggestionDelete') {
        tr.removeMark(pos, pos + node.nodeSize, mark);
      } else if (mark.type.name === 'suggestionInsert') {
        deletions.push({ from: pos, to: pos + node.nodeSize });
      }
    }
  });

  deletions.sort((a, b) => b.from - a.from).forEach(({ from, to }) => {
    tr.delete(from, to);
  });
  view.dispatch(tr);
}
