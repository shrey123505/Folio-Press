import { useEffect } from 'react';
import { Keyboard, X } from 'lucide-react';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUT_GROUPS: Array<{
  title: string;
  items: Array<{ keys: string[]; label: string }>;
}> = [
  {
    title: 'Writing & Formatting',
    items: [
      { keys: ['Ctrl', 'B'], label: 'Bold text' },
      { keys: ['Ctrl', 'I'], label: 'Italic text' },
      { keys: ['Ctrl', 'U'], label: 'Underline text' },
      { keys: ['Ctrl', 'K'], label: 'Add / edit link (when text selected)' },
      { keys: ['Ctrl', 'Z'], label: 'Undo' },
      { keys: ['Ctrl', 'Y'], label: 'Redo' },
      { keys: ['Ctrl', 'Enter'], label: 'Insert explicit Page Break' },
      { keys: ['Tab'], label: 'Indent list item or next table cell' },
    ],
  },
  {
    title: 'Navigation & Power Tools',
    items: [
      { keys: ['Ctrl', 'K'], label: 'Open Command Palette (no selection)' },
      { keys: ['Ctrl', 'F'], label: 'Find & Replace in document' },
      { keys: ['F11'], label: 'Toggle Zen Focus Mode' },
      { keys: ['Ctrl', '/'], label: 'Toggle Keyboard Shortcuts cheat-sheet' },
    ],
  },
  {
    title: 'Collaboration & Gemini AI',
    items: [
      { keys: ['Ctrl', 'Alt', 'M'], label: 'Add inline comment to selection' },
      { keys: ['Ctrl', 'J'], label: 'Ask AI on selected text or draft inline' },
      { keys: ['/ai'], label: 'Inline AI drafting prompt anywhere on paper' },
      { keys: ['/snippet'], label: 'Insert saved reusable snippet' },
    ],
  },
  {
    title: 'Markdown & Slash Shortcuts',
    items: [
      { keys: ['/'], label: 'Open Slash Command menu (blocks, tables, charts)' },
      { keys: ['#', 'Space'], label: 'Heading 1 (## for H2, ### for H3)' },
      { keys: ['-', 'Space'], label: 'Bullet list ([] for Checklist)' },
      { keys: ['>', 'Space'], label: 'Blockquote' },
      { keys: ['---'], label: 'Horizontal divider' },
    ],
  },
];

export function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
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

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label="Close keyboard shortcuts"
        onClick={onClose}
        className="fixed inset-0 bg-black/45 backdrop-blur-[1px]"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcuts-modal-title"
        data-testid="shortcuts-modal"
        className="relative z-10 w-full max-w-2xl overflow-hidden rounded-xl border border-[#E2E6EC] bg-white shadow-2xl dark:border-[#2A303C] dark:bg-[#161920]"
      >
        <div className="flex items-center justify-between border-b border-[#E2E6EC] px-5 py-3.5 dark:border-[#2A303C]">
          <div className="flex items-center gap-2">
            <Keyboard className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" />
            <h2
              id="shortcuts-modal-title"
              className="text-sm font-semibold text-[#111827] dark:text-[#F1F5F9]"
            >
              Keyboard Shortcuts
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shortcuts dialog"
            className="rounded-md p-1 text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#111827] dark:text-[#94A3B8] dark:hover:bg-[#2A303C] dark:hover:text-[#F1F5F9]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="studio-scroll grid max-h-[72vh] grid-cols-1 gap-5 overflow-y-auto p-5 sm:grid-cols-2">
          {SHORTCUT_GROUPS.map((group) => (
            <section key={group.title} className="space-y-2.5">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                {group.title}
              </h3>
              <ul className="space-y-1.5">
                {group.items.map((item) => (
                  <li
                    key={item.label}
                    className="flex items-center justify-between gap-3 rounded-md border border-[#E2E6EC]/70 bg-[#F8F9FB] px-2.5 py-1.5 text-xs dark:border-[#2A303C] dark:bg-[#1E222B]"
                  >
                    <span className="text-[#334155] dark:text-[#E2E8F0]">{item.label}</span>
                    <span className="flex shrink-0 items-center gap-1">
                      {item.keys.map((k, idx) => (
                        <kbd
                          key={`${item.label}-${idx}`}
                          className="rounded border border-[#CBD5E1] bg-white px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-[#111827] shadow-2xs dark:border-[#3B4454] dark:bg-[#0F1115] dark:text-[#F1F5F9]"
                        >
                          {k}
                        </kbd>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        <div className="flex items-center justify-between border-t border-[#E2E6EC] bg-[#F8F9FB] px-5 py-2.5 text-[11px] text-[#64748B] dark:border-[#2A303C] dark:bg-[#12151C] dark:text-[#94A3B8]">
          <span>On macOS, substitute ⌘ Cmd for Ctrl.</span>
          <span>Press Esc to close</span>
        </div>
      </div>
    </div>
  );
}
