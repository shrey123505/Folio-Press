import { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  BarChart3,
  Bookmark,
  BookOpen,
  Code2,
  Columns2,
  Columns3,
  Command,
  Download,
  FilePlus2,
  FileText,
  GitBranch,
  Hash,
  History,
  Image as ImageIcon,
  Info,
  Keyboard,
  ListTree,
  Maximize2,
  MessageSquare,
  Moon,
  PenTool,
  Ruler,
  Search,
  Sigma,
  Sparkles,
  Sun,
  Table2,
} from 'lucide-react';
import type {
  DocumentTemplate,
  OutlineHeading,
  ReusableSnippet,
  StudioDocument,
  ThemeMode,
} from '../types/document';
import { DOCUMENT_TEMPLATES } from '../data/templates';

export type PaletteAction =
  | 'exportPdf'
  | 'exportDocx'
  | 'exportPng'
  | 'exportFolioZip'
  | 'printPdf'
  | 'saveCheckpoint'
  | 'openHistory'
  | 'openComments'
  | 'openAiCopilot'
  | 'openShortcuts'
  | 'toggleTheme'
  | 'toggleZen'
  | 'toggleRuler'
  | 'toggleCoverPage'
  | 'findReplace'
  | 'insertTable'
  | 'insertPageBreak'
  | 'insertImage'
  | 'insertColumns2'
  | 'insertColumns3'
  | 'insertCallout'
  | 'insertCode'
  | 'insertMath'
  | 'insertDiagram'
  | 'insertChart'
  | 'insertSignature'
  | 'insertToc';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  documents: StudioDocument[];
  snippets: ReusableSnippet[];
  outline: OutlineHeading[];
  theme: ThemeMode;
  onSelectDocument: (id: string) => void;
  onSelectTemplate: (template: DocumentTemplate) => void;
  onInsertSnippet: (snippet: ReusableSnippet) => void;
  onJumpToHeading: (index: number) => void;
  onRunAction: (action: PaletteAction) => void;
}

interface PaletteItem {
  id: string;
  group: 'Actions' | 'Snippets' | 'Insert' | 'Documents' | 'Headings' | 'Templates';
  label: string;
  hint?: string;
  icon: typeof FileText;
  run: () => void;
}

export function CommandPalette({
  open,
  onClose,
  documents,
  snippets,
  outline,
  theme,
  onSelectDocument,
  onSelectTemplate,
  onInsertSnippet,
  onJumpToHeading,
  onRunAction,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);

  const items = useMemo<PaletteItem[]>(() => {
    const actions: PaletteItem[] = [
      {
        id: 'act-checkpoint',
        group: 'Actions',
        label: 'Save Version Checkpoint',
        hint: 'Time Machine',
        icon: History,
        run: () => onRunAction('saveCheckpoint'),
      },
      {
        id: 'act-history',
        group: 'Actions',
        label: 'Open Version History & Visual Diff',
        hint: 'Inspector',
        icon: History,
        run: () => onRunAction('openHistory'),
      },
      {
        id: 'act-comments',
        group: 'Actions',
        label: 'Open Comments & Tracked Changes',
        hint: 'Review',
        icon: MessageSquare,
        run: () => onRunAction('openComments'),
      },
      {
        id: 'act-ai',
        group: 'Actions',
        label: 'Open Gemini AI Copilot',
        hint: 'Ctrl+J',
        icon: Sparkles,
        run: () => onRunAction('openAiCopilot'),
      },
      {
        id: 'act-pdf',
        group: 'Actions',
        label: 'Export PDF (.pdf)',
        hint: 'Download rich PDF',
        icon: Download,
        run: () => onRunAction('exportPdf'),
      },
      {
        id: 'act-docx',
        group: 'Actions',
        label: 'Export Word Document (.docx)',
        hint: 'Download OOXML',
        icon: Download,
        run: () => onRunAction('exportDocx'),
      },
      {
        id: 'act-png',
        group: 'Actions',
        label: 'Export High-DPI Page Images (.png)',
        hint: '2× raster sheets',
        icon: ImageIcon,
        run: () => onRunAction('exportPng'),
      },
      {
        id: 'act-zip',
        group: 'Actions',
        label: 'Export Workspace Backup (.folio ZIP)',
        hint: 'Full portable archive',
        icon: Archive,
        run: () => onRunAction('exportFolioZip'),
      },
      {
        id: 'act-print',
        group: 'Actions',
        label: 'Print / Vector PDF (Unicode)',
        hint: 'Browser print dialog',
        icon: Command,
        run: () => onRunAction('printPdf'),
      },
      {
        id: 'act-find',
        group: 'Actions',
        label: 'Find & Replace in Document',
        hint: 'Ctrl+F',
        icon: Search,
        run: () => onRunAction('findReplace'),
      },
      {
        id: 'act-shortcuts',
        group: 'Actions',
        label: 'Keyboard Shortcuts Cheat-Sheet',
        hint: 'Ctrl+/',
        icon: Keyboard,
        run: () => onRunAction('openShortcuts'),
      },
      {
        id: 'act-ruler',
        group: 'Actions',
        label: 'Toggle Interactive Margin Ruler',
        hint: 'View',
        icon: Ruler,
        run: () => onRunAction('toggleRuler'),
      },
      {
        id: 'act-cover',
        group: 'Actions',
        label: 'Toggle Cover Page',
        hint: 'Pro Publishing',
        icon: BookOpen,
        run: () => onRunAction('toggleCoverPage'),
      },
      {
        id: 'act-theme',
        group: 'Actions',
        label: theme === 'dark' ? 'Switch to Daylight Studio (Light)' : 'Switch to Obsidian Studio (Dark)',
        hint: 'Theme',
        icon: theme === 'dark' ? Sun : Moon,
        run: () => onRunAction('toggleTheme'),
      },
      {
        id: 'act-zen',
        group: 'Actions',
        label: 'Toggle Zen Focus Mode',
        hint: 'F11',
        icon: Maximize2,
        run: () => onRunAction('toggleZen'),
      },
    ];

    const snippetItems: PaletteItem[] = snippets.map((snip) => ({
      id: `snip-${snip.id}`,
      group: 'Snippets',
      label: `Insert Snippet: ${snip.name}`,
      hint: snip.category,
      icon: Bookmark,
      run: () => onInsertSnippet(snip),
    }));

    const insertItems: PaletteItem[] = [
      {
        id: 'ins-table',
        group: 'Insert',
        label: 'Insert 3×3 Smart Table',
        hint: 'Formulas & Merge',
        icon: Table2,
        run: () => onRunAction('insertTable'),
      },
      {
        id: 'ins-image',
        group: 'Insert',
        label: 'Insert Smart Image',
        hint: 'Upload from PC',
        icon: ImageIcon,
        run: () => onRunAction('insertImage'),
      },
      {
        id: 'ins-col2',
        group: 'Insert',
        label: 'Insert 2-Column Layout (50/50)',
        hint: 'Multi-column',
        icon: Columns2,
        run: () => onRunAction('insertColumns2'),
      },
      {
        id: 'ins-col3',
        group: 'Insert',
        label: 'Insert 3-Column Grid',
        hint: 'Multi-column',
        icon: Columns3,
        run: () => onRunAction('insertColumns3'),
      },
      {
        id: 'ins-callout',
        group: 'Insert',
        label: 'Insert Callout Box',
        hint: 'Info / Tip / Warning',
        icon: Info,
        run: () => onRunAction('insertCallout'),
      },
      {
        id: 'ins-code',
        group: 'Insert',
        label: 'Insert Syntax Code Block',
        hint: '8 Languages',
        icon: Code2,
        run: () => onRunAction('insertCode'),
      },
      {
        id: 'ins-math',
        group: 'Insert',
        label: 'Insert Math Equation (LaTeX)',
        hint: 'KaTeX',
        icon: Sigma,
        run: () => onRunAction('insertMath'),
      },
      {
        id: 'ins-diagram',
        group: 'Insert',
        label: 'Insert Mermaid Diagram',
        hint: 'Flowchart / Sequence',
        icon: GitBranch,
        run: () => onRunAction('insertDiagram'),
      },
      {
        id: 'ins-chart',
        group: 'Insert',
        label: 'Insert Embedded SVG Chart',
        hint: 'Bar / Line / Pie',
        icon: BarChart3,
        run: () => onRunAction('insertChart'),
      },
      {
        id: 'ins-signature',
        group: 'Insert',
        label: 'Insert Digital Signature Block',
        hint: 'Draw or Upload',
        icon: PenTool,
        run: () => onRunAction('insertSignature'),
      },
      {
        id: 'ins-toc',
        group: 'Insert',
        label: 'Insert Auto Table of Contents',
        hint: 'Live Outline',
        icon: ListTree,
        run: () => onRunAction('insertToc'),
      },
      {
        id: 'ins-pagebreak',
        group: 'Insert',
        label: 'Insert Page Break',
        hint: 'Ctrl+Enter',
        icon: FilePlus2,
        run: () => onRunAction('insertPageBreak'),
      },
    ];

    const docItems: PaletteItem[] = documents
      .filter((d) => !d.trashedAt)
      .map((doc) => ({
        id: `doc-${doc.id}`,
        group: 'Documents',
        label: doc.title.trim() || 'Untitled Document',
        hint: doc.category,
        icon: FileText,
        run: () => onSelectDocument(doc.id),
      }));

    const headingItems: PaletteItem[] = outline.map((h) => ({
      id: `head-${h.id}`,
      group: 'Headings',
      label: h.text,
      hint: `H${h.level}`,
      icon: Hash,
      run: () => onJumpToHeading(h.index),
    }));

    const templateItems: PaletteItem[] = DOCUMENT_TEMPLATES.map((tpl) => ({
      id: `tpl-${tpl.id}`,
      group: 'Templates',
      label: `New ${tpl.name}`,
      hint: tpl.category,
      icon: FilePlus2,
      run: () => onSelectTemplate(tpl),
    }));

    return [
      ...actions,
      ...snippetItems,
      ...insertItems,
      ...docItems,
      ...headingItems,
      ...templateItems,
    ];
  }, [
    documents,
    snippets,
    outline,
    theme,
    onRunAction,
    onInsertSnippet,
    onSelectDocument,
    onJumpToHeading,
    onSelectTemplate,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 18);
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q) ||
        (item.hint ?? '').toLowerCase().includes(q)
    );
  }, [items, query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown' && filtered.length > 0) {
        e.preventDefault();
        setSelectedIndex((i) => (i + 1) % filtered.length);
      } else if (e.key === 'ArrowUp' && filtered.length > 0) {
        e.preventDefault();
        setSelectedIndex((i) => (i - 1 + filtered.length) % filtered.length);
      } else if (e.key === 'Enter' && filtered.length > 0) {
        e.preventDefault();
        const chosen = filtered[selectedIndex] ?? filtered[0];
        if (chosen) {
          chosen.run();
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, filtered, selectedIndex, onClose]);

  useEffect(()=>{
    if(open) document.querySelector('[role="option"][aria-selected="true"]')?.scrollIntoView({block:'nearest'});
  },[selectedIndex,open]);
  if (!open) return null;

  return (
    <div className="no-print fixed inset-0 z-50 flex items-start justify-center pt-[12vh] p-4">
      <button
        type="button"
        aria-label="Close command palette"
        onClick={onClose}
        className="fixed inset-0 bg-black/40 backdrop-blur-[1px]"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command Palette"
        className="relative z-10 w-full max-w-xl overflow-hidden rounded-xl border border-[#E2E6EC] bg-white shadow-2xl dark:border-[#2A303C] dark:bg-[#161920]"
      >
        <div className="flex items-center gap-2.5 border-b border-[#E2E6EC] px-4 py-3 dark:border-[#2A303C]">
          <Search className="h-4 w-4 text-[#64748B] dark:text-[#94A3B8]" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search documents, snippets, checkpoints, blocks, or commands…"
            aria-label="Command palette search"
            className="min-w-0 flex-1 bg-transparent text-sm text-[#111827] placeholder:text-[#94A3B8] focus:outline-none dark:text-[#F1F5F9]"
          />
          <kbd className="rounded border border-[#E2E6EC] px-1.5 py-0.5 font-mono text-[10px] text-[#64748B] dark:border-[#2A303C] dark:text-[#94A3B8]">
            ESC
          </kbd>
        </div>

        <div className="studio-scroll max-h-[380px] overflow-y-auto p-1.5">
          {filtered.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-[#64748B] dark:text-[#94A3B8]">
              No matching commands or documents for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            <ul role="listbox">
              {filtered.map((item, idx) => {
                const Icon = item.icon;
                const active = idx === selectedIndex;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={active}
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onClick={() => {
                        item.run();
                        onClose();
                      }}
                      className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-xs transition-colors ${
                        active
                          ? 'bg-[#EFF6FF] text-[#2563EB] dark:bg-blue-500/20 dark:text-[#60A5FA]'
                          : 'text-[#111827] hover:bg-[#F8F9FB] dark:text-[#F1F5F9] dark:hover:bg-[#1E222B]'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Icon className="h-3.5 w-3.5 shrink-0 opacity-75" />
                        <span className="truncate font-medium">{item.label}</span>
                      </span>
                      <span className="max-w-[38%] truncate text-[11px] opacity-75">
                        {item.group}
                        {item.hint ? ` · ${item.hint}` : ''}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
