import { useEffect, useState } from 'react';
import { BookmarkPlus, X } from 'lucide-react';
import { extractPlainTextFromHtml } from '../utils/documentEngine';

interface SnippetSaveModalProps {
  open: boolean;
  previewHtml: string;
  onClose: () => void;
  onSave: (name: string, category: string) => void;
}

const SUGGESTED_CATEGORIES = ['Branding', 'Finance', 'Legal', 'Boilerplate', 'Signatures', 'General'];

export function SnippetSaveModal({
  open,
  previewHtml,
  onClose,
  onSave,
}: SnippetSaveModalProps) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Boilerplate');

  useEffect(() => {
    if (open) {
      setName('');
      setCategory('Boilerplate');
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const excerpt = extractPlainTextFromHtml(previewHtml).slice(0, 220);

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label="Close save snippet dialog"
        onClick={onClose}
        className="fixed inset-0 bg-black/45"
      />
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="snippet-save-title"
        data-testid="snippet-save-modal"
        onSubmit={(e) => {
          e.preventDefault();
          const trimmed = name.trim();
          if (!trimmed) return;
          onSave(trimmed, category.trim() || 'General');
        }}
        className="relative z-10 w-full max-w-md rounded-xl border border-[#E2E6EC] bg-white p-5 shadow-2xl dark:border-[#2A303C] dark:bg-[#1E222B]"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BookmarkPlus className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" />
            <h2
              id="snippet-save-title"
              className="text-sm font-semibold text-[#111827] dark:text-[#F1F5F9]"
            >
              Save as Reusable Snippet
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded p-1 text-[#64748B] hover:bg-[#F1F5F9] dark:text-[#94A3B8] dark:hover:bg-[#2A303C]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-1.5 text-xs text-[#64748B] dark:text-[#94A3B8]">
          Insert this block into any document in 1 second via <code className="font-mono">/snippet</code> or{' '}
          <code className="font-mono">Ctrl+K</code>.
        </p>

        <div className="mt-4 space-y-3">
          <div>
            <label
              htmlFor="snippet-name-input"
              className="block text-xs font-medium text-[#475569] dark:text-[#94A3B8]"
            >
              Snippet Name
            </label>
            <input
              id="snippet-name-input"
              type="text"
              autoFocus
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., GST Bank Details or NDA Clause"
              className="mt-1 w-full rounded-md border border-[#E2E6EC] bg-[#F8F9FB] px-3 py-2 text-xs text-[#111827] focus:border-[#2563EB] focus:bg-white focus:outline-none dark:border-[#2A303C] dark:bg-[#161920] dark:text-[#F1F5F9]"
            />
          </div>

          <div>
            <label
              htmlFor="snippet-category-select"
              className="block text-xs font-medium text-[#475569] dark:text-[#94A3B8]"
            >
              Category
            </label>
            <select
              id="snippet-category-select"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="mt-1 w-full rounded-md border border-[#E2E6EC] bg-[#F8F9FB] px-3 py-2 text-xs text-[#111827] focus:border-[#2563EB] focus:bg-white focus:outline-none dark:border-[#2A303C] dark:bg-[#161920] dark:text-[#F1F5F9]"
            >
              {SUGGESTED_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="rounded-md border border-[#E2E6EC] bg-[#F8F9FB] p-2.5 dark:border-[#2A303C] dark:bg-[#161920]">
            <div className="text-[10.5px] font-semibold text-[#64748B] dark:text-[#94A3B8]">
              Captured Content Preview
            </div>
            <p className="mt-1 line-clamp-3 text-xs text-[#334155] dark:text-[#CBD5E1]">
              {excerpt || 'Formatted rich block'}
            </p>
          </div>
        </div>

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-[#E2E6EC] px-3 py-1.5 text-xs font-medium text-[#475569] hover:bg-[#F8F9FB] dark:border-[#2A303C] dark:text-[#94A3B8] dark:hover:bg-[#2A303C]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!name.trim()}
            className="rounded-md bg-[#2563EB] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
          >
            Save Snippet
          </button>
        </div>
      </form>
    </div>
  );
}
