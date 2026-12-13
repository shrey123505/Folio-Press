import { useCallback, useEffect, useState } from 'react';
import type { Editor } from '@tiptap/react';
import { ChevronDown, ChevronUp, X } from 'lucide-react';
import { findMatchesInText } from '../utils/documentEngine';

interface FindReplaceBarProps {
  open: boolean;
  editor: Editor | null;
  onClose: () => void;
}

interface DocMatch {
  from: number;
  to: number;
}

export function FindReplaceBar({ open, editor, onClose }: FindReplaceBarProps) {
  const [query, setQuery] = useState('');
  const [replacement, setReplacement] = useState('');
  const [matchCase, setMatchCase] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [matches, setMatches] = useState<DocMatch[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);

  const collectEditorMatches = useCallback((): DocMatch[] => {
    if (!editor || !query) return [];
    const results: DocMatch[] = [];
    editor.state.doc.descendants((node, pos) => {
      if (node.isText && node.text) {
        const local = findMatchesInText(node.text, query, { matchCase, wholeWord });
        for (const r of local) {
          results.push({ from: pos + r.start, to: pos + r.end });
        }
      }
    });
    return results;
  }, [editor, query, matchCase, wholeWord]);

  const selectMatch = useCallback(
    (list: DocMatch[], index: number) => {
      if (!editor || list.length === 0) return;
      const safeIdx = ((index % list.length) + list.length) % list.length;
      const target = list[safeIdx];
      setActiveIndex(safeIdx);
      editor.chain().setTextSelection({ from: target.from, to: target.to }).scrollIntoView().run();
    },
    [editor]
  );

  useEffect(() => {
    if (!open) return;
    const found = collectEditorMatches();
    setMatches(found);
    setActiveIndex(0);
    if (found.length > 0 && editor) {
      editor.chain().setTextSelection({ from: found[0].from, to: found[0].to }).scrollIntoView().run();
    }
  }, [open, query, matchCase, wholeWord, collectEditorMatches, editor]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleReplaceOne = () => {
    if (!editor || matches.length === 0) return;
    const target = matches[activeIndex] ?? matches[0];
    editor
      .chain()
      .focus()
      .insertContentAt({ from: target.from, to: target.to }, replacement)
      .run();
    const updated = collectEditorMatches();
    setMatches(updated);
    if (updated.length > 0) {
      selectMatch(updated, activeIndex);
    }
  };

  const handleReplaceAll = () => {
    if (!editor || matches.length === 0) return;
    const tr = editor.state.tr;
    // Apply from end to start so earlier positions remain valid
    for (let i = matches.length - 1; i >= 0; i -= 1) {
      const m = matches[i];
      tr.insertText(replacement, m.from, m.to);
    }
    editor.view.dispatch(tr);
    const updated = collectEditorMatches();
    setMatches(updated);
    setActiveIndex(0);
  };

  return (
    <div
      role="region"
      aria-label="Find and Replace"
      data-testid="find-replace-bar"
      className="no-print absolute right-5 top-3 z-30 w-80 rounded-lg border border-[#E2E6EC] bg-white p-2.5 shadow-xl dark:border-[#2A303C] dark:bg-[#1E222B]"
    >
      <div className="flex items-center gap-1.5">
        <input
          type="text"
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              selectMatch(matches, e.shiftKey ? activeIndex - 1 : activeIndex + 1);
            }
          }}
          placeholder="Find in document..."
          aria-label="Find text"
          className="min-w-0 flex-1 rounded border border-[#E2E6EC] bg-[#F8F9FB] px-2 py-1 text-xs text-[#111827] focus:border-[#2563EB] focus:bg-white focus:outline-none dark:border-[#2A303C] dark:bg-[#161920] dark:text-[#F1F5F9]"
        />

        <button
          type="button"
          onClick={() => setMatchCase((v) => !v)}
          aria-label="Match case"
          aria-pressed={matchCase}
          title="Match Case"
          className={`h-6.5 rounded px-1.5 font-mono text-[11px] font-semibold ${
            matchCase
              ? 'bg-[#EFF6FF] text-[#2563EB] dark:bg-blue-500/20 dark:text-[#60A5FA]'
              : 'text-[#64748B] hover:bg-[#F1F5F9] dark:text-[#94A3B8] dark:hover:bg-[#2A303C]'
          }`}
        >
          Aa
        </button>

        <button
          type="button"
          onClick={() => setWholeWord((v) => !v)}
          aria-label="Match whole word"
          aria-pressed={wholeWord}
          title="Whole Word"
          className={`h-6.5 rounded px-1.5 font-mono text-[11px] font-semibold ${
            wholeWord
              ? 'bg-[#EFF6FF] text-[#2563EB] dark:bg-blue-500/20 dark:text-[#60A5FA]'
              : 'text-[#64748B] hover:bg-[#F1F5F9] dark:text-[#94A3B8] dark:hover:bg-[#2A303C]'
          }`}
        >
          W
        </button>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close find and replace"
          className="inline-flex h-6.5 w-6.5 items-center justify-center rounded text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#111827] dark:text-[#94A3B8] dark:hover:bg-[#2A303C] dark:hover:text-[#F1F5F9]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="mt-2 flex items-center justify-between text-[11px] text-[#64748B] tabular-nums dark:text-[#94A3B8]">
        <span aria-live="polite" data-testid="find-match-count">
          {query
            ? matches.length > 0
              ? `${activeIndex + 1} of ${matches.length}`
              : '0 matches'
            : 'Type to search'}
        </span>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            disabled={matches.length === 0}
            onClick={() => selectMatch(matches, activeIndex - 1)}
            aria-label="Previous match"
            className="inline-flex h-6 w-6 items-center justify-center rounded hover:bg-[#F1F5F9] disabled:opacity-35 dark:hover:bg-[#2A303C]"
          >
            <ChevronUp className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={matches.length === 0}
            onClick={() => selectMatch(matches, activeIndex + 1)}
            aria-label="Next match"
            className="inline-flex h-6 w-6 items-center justify-center rounded hover:bg-[#F1F5F9] disabled:opacity-35 dark:hover:bg-[#2A303C]"
          >
            <ChevronDown className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="mt-2 flex items-center gap-1.5 border-t border-[#E2E6EC] pt-2 dark:border-[#2A303C]">
        <input
          type="text"
          value={replacement}
          onChange={(e) => setReplacement(e.target.value)}
          placeholder="Replace with..."
          aria-label="Replacement text"
          className="min-w-0 flex-1 rounded border border-[#E2E6EC] bg-[#F8F9FB] px-2 py-1 text-xs text-[#111827] focus:border-[#2563EB] focus:bg-white focus:outline-none dark:border-[#2A303C] dark:bg-[#161920] dark:text-[#F1F5F9]"
        />
        <button
          type="button"
          disabled={!editor?.isEditable || matches.length === 0}
          onClick={handleReplaceOne}
          className="rounded border border-[#E2E6EC] bg-white px-2 py-1 text-[11px] font-medium text-[#111827] hover:bg-[#F8F9FB] disabled:opacity-35 dark:border-[#2A303C] dark:bg-[#161920] dark:text-[#F1F5F9] dark:hover:bg-[#2A303C]"
        >
          Replace
        </button>
        <button
          type="button"
          disabled={!editor?.isEditable || matches.length === 0}
          onClick={handleReplaceAll}
          className="rounded bg-[#2563EB] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-35"
        >
          All
        </button>
      </div>
    </div>
  );
}
