import { useEffect, useRef, useState } from 'react';
import {
  Archive,
  ChevronDown,
  Columns2,
  Download,
  Eye,
  FileCode2,
  FileSpreadsheet,
  FileText,
  FileType,
  GitCompareArrows,
  Image as ImageIcon,
  Keyboard,
  Lock,
  Maximize2,
  Minimize2,
  Moon,
  PanelLeft,
  PanelRight,
  PenLine,
  Plus,
  Printer,
  Search,
  Sun,
  X,
} from 'lucide-react';
import type {
  DocumentMode,
  ExportFormat,
  StudioDocument,
  ThemeMode,
  ViewMode,
} from '../types/document';
import { buildDocVariableContext, resolveSmartVariables } from '../utils/smartVariables';

interface TopBarProps {
  openTabs: StudioDocument[];
  activeDocId: string;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  onOpenTemplates: () => void;
  onOpenCommandPalette: () => void;
  onOpenShortcuts: () => void;
  documentMode: DocumentMode;
  onDocumentModeChange: (mode: DocumentMode) => void;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  leftRailOpen: boolean;
  onToggleLeftRail: () => void;
  inspectorOpen: boolean;
  onToggleInspector: () => void;
  zenMode: boolean;
  onToggleZenMode: () => void;
  onExport: (format: ExportFormat) => void;
  onExportWorkspaceZip: () => void;
  onPrintVectorPdf: () => void;
  isExporting: boolean;
  pendingSuggestionsCount?: number;
}

export function TopBar({
  openTabs,
  activeDocId,
  onSelectTab,
  onCloseTab,
  onOpenTemplates,
  onOpenCommandPalette,
  onOpenShortcuts,
  documentMode,
  onDocumentModeChange,
  viewMode,
  onViewModeChange,
  theme,
  onToggleTheme,
  leftRailOpen,
  onToggleLeftRail,
  inspectorOpen,
  onToggleInspector,
  zenMode,
  onToggleZenMode,
  onExport,
  onExportWorkspaceZip,
  onPrintVectorPdf,
  isExporting,
  pendingSuggestionsCount = 0,
}: TopBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const modeMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen && !modeMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuOpen && menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
      if (modeMenuOpen && modeMenuRef.current && !modeMenuRef.current.contains(e.target as Node)) {
        setModeMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setModeMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [menuOpen, modeMenuOpen]);

  const handleSelectFormat = (format: ExportFormat) => {
    setMenuOpen(false);
    onExport(format);
  };

  const modeMeta: Record<
    DocumentMode,
    { label: string; description: string; icon: typeof PenLine }
  > = {
    editing: {
      label: 'Editing',
      description: 'Edit document directly',
      icon: PenLine,
    },
    suggesting: {
      label: 'Suggesting',
      description: 'Track insertions & deletions',
      icon: GitCompareArrows,
    },
    viewing: {
      label: 'Viewing',
      description: 'Read-only preview lock',
      icon: Lock,
    },
  };
  const ActiveModeIcon = modeMeta[documentMode].icon;

  return (
    <header className="no-print sticky top-0 z-40 flex h-11 shrink-0 items-center justify-between gap-1.5 border-b border-[#E2E6EC] bg-[#F8F9FB] px-2 sm:gap-2 sm:px-2.5 dark:border-[#2A303C] dark:bg-[#161920]">
      {/* Left: Sidebar Toggle + Brand + Horizontally Scrollable Tabs + Pinned New Tab Button */}
      <div className="flex min-w-0 flex-1 items-center gap-1 sm:gap-1.5">
        <button
          type="button"
          onClick={onToggleLeftRail}
          aria-label={leftRailOpen ? 'Hide left navigation rail' : 'Show left navigation rail'}
          aria-pressed={leftRailOpen}
          title="Toggle Left Rail"
          className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-blue-600 ${
            leftRailOpen
              ? 'bg-[#E2E6EC]/70 text-[#111827] dark:bg-[#2A303C] dark:text-[#F1F5F9]'
              : 'text-[#64748B] hover:bg-[#E2E6EC]/60 hover:text-[#111827] dark:text-[#94A3B8] dark:hover:bg-[#2A303C]/60 dark:hover:text-[#F1F5F9]'
          }`}
        >
          <PanelLeft className="h-4 w-4" />
        </button>

        <div className="flex shrink-0 items-center gap-1.5 px-0.5 sm:mr-1 sm:px-1">
          <span
            aria-hidden="true"
            className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded bg-[#2563EB] text-[11px] font-bold text-white"
          >
            F
          </span>
          <span className="hidden text-[13.5px] font-bold tracking-tight text-[#111827] whitespace-nowrap md:inline dark:text-[#F1F5F9]">
            Folio Press
          </span>
        </div>

        {/* Scrollable multi-document tabs + always-visible pinned + button */}
        <div className="flex min-w-0 flex-1 items-center gap-1">
          <div
            role="tablist"
            aria-label="Open documents"
            data-testid="document-tabs-strip"
            className="studio-scroll flex min-w-0 flex-1 items-center gap-1 overflow-x-auto py-1"
          >
            {openTabs.map((tab) => {
              const active = tab.id === activeDocId;
              const resolved = resolveSmartVariables(tab.title, buildDocVariableContext(tab)).trim();
              const title = resolved || 'Untitled Document';
              return (
                <div
                  key={tab.id}
                  className={`group flex h-7 min-w-[82px] max-w-[136px] shrink-0 items-center rounded-md border transition-colors sm:min-w-[116px] sm:max-w-[185px] ${
                    active
                      ? 'border-[#E2E6EC] bg-white text-[#111827] shadow-2xs dark:border-[#2A303C] dark:bg-[#1E222B] dark:text-[#F1F5F9]'
                      : 'border-transparent bg-transparent text-[#64748B] hover:bg-[#E2E6EC]/50 hover:text-[#111827] dark:text-[#94A3B8] dark:hover:bg-[#1E222B]/70 dark:hover:text-[#F1F5F9]'
                  }`}
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => onSelectTab(tab.id)}
                    className="flex h-full min-w-0 flex-1 items-center gap-1.5 px-2 text-left text-xs font-medium focus-visible:outline-2 focus-visible:outline-blue-600"
                  >
                    <FileText className="hidden h-3 w-3 shrink-0 opacity-60 sm:inline" />
                    <span className="truncate">{title}</span>
                  </button>
                  {openTabs.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onCloseTab(tab.id)}
                      aria-label={`Close tab '${title}'`}
                      className="mr-1 inline-flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded text-[#64748B] opacity-70 transition-opacity hover:bg-[#E2E6EC] hover:text-[#111827] hover:opacity-100 dark:text-[#94A3B8] dark:hover:bg-[#2A303C] dark:hover:text-[#F1F5F9]"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <button
            type="button"
            data-testid="new-tab-btn"
            onClick={onOpenTemplates}
            aria-label="New document from template"
            title="New document from template"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-transparent text-[#64748B] transition-colors hover:border-[#E2E6EC] hover:bg-white hover:text-[#111827] focus-visible:outline-2 focus-visible:outline-blue-600 dark:text-[#94A3B8] dark:hover:border-[#2A303C] dark:hover:bg-[#1E222B] dark:hover:text-[#F1F5F9]"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Right Controls: Compact Mode Dropdown, View Switcher, Utilities, Export */}
      <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
        {/* Compact Document Collaboration Mode Dropdown */}
        <div ref={modeMenuRef} className="relative">
          <button
            type="button"
            data-testid="doc-mode-toggle"
            aria-label="Document collaboration mode"
            aria-expanded={modeMenuOpen}
            aria-haspopup="menu"
            onClick={() => setModeMenuOpen((prev) => !prev)}
            className={`inline-flex h-7 items-center gap-1 rounded-md border px-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600 sm:gap-1.5 sm:px-2 ${
              documentMode === 'suggesting'
                ? 'border-[#2563EB] bg-[#2563EB] text-white dark:border-[#3B82F6] dark:bg-[#3B82F6]'
                : documentMode === 'viewing'
                ? 'border-[#CBD5E1] bg-[#ECEEF2] text-[#334155] dark:border-[#3B4454] dark:bg-[#1E222B] dark:text-[#CBD5E1]'
                : 'border-[#E2E6EC] bg-white text-[#111827] hover:border-[#CBD5E1] dark:border-[#2A303C] dark:bg-[#1E222B] dark:text-[#F1F5F9] dark:hover:border-[#3B4454]'
            }`}
          >
            <ActiveModeIcon className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden sm:inline">{modeMeta[documentMode].label}</span>
            {pendingSuggestionsCount > 0 && (
              <span
                className={`rounded px-1 text-[10px] tabular-nums ${
                  documentMode === 'suggesting'
                    ? 'bg-white/20 text-white'
                    : 'bg-[#2563EB]/12 text-[#2563EB] dark:text-[#60A5FA]'
                }`}
              >
                {pendingSuggestionsCount}
              </span>
            )}
            <ChevronDown className="h-3 w-3 opacity-65" />
          </button>

          {modeMenuOpen && (
            <div
              role="menu"
              aria-label="Select collaboration mode"
              className="absolute right-0 top-9 z-50 w-56 max-w-[calc(100vw-16px)] rounded-lg border border-[#E2E6EC] bg-white py-1 shadow-xl dark:border-[#2A303C] dark:bg-[#1E222B]"
            >
              {(['editing', 'suggesting', 'viewing'] as const).map((modeId) => {
                const item = modeMeta[modeId];
                const Icon = item.icon;
                const active = documentMode === modeId;
                return (
                  <button
                    key={modeId}
                    type="button"
                    role="menuitemradio"
                    aria-checked={active}
                    data-testid={`mode-${modeId}`}
                    onClick={() => {
                      onDocumentModeChange(modeId);
                      setModeMenuOpen(false);
                    }}
                    className={`flex w-full items-start gap-2.5 px-3 py-2 text-left text-xs transition-colors ${
                      active
                        ? 'bg-[#EFF6FF] text-[#1D4ED8] dark:bg-blue-500/15 dark:text-[#93C5FD]'
                        : 'text-[#111827] hover:bg-[#F8F9FB] dark:text-[#F1F5F9] dark:hover:bg-[#2A303C]/60'
                    }`}
                  >
                    <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between font-semibold">
                        <span>{item.label}</span>
                        {modeId === 'suggesting' && pendingSuggestionsCount > 0 && (
                          <span className="rounded bg-[#2563EB]/12 px-1 text-[10px] text-[#2563EB] tabular-nums dark:text-[#60A5FA]">
                            {pendingSuggestionsCount}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] opacity-70">{item.description}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* View Mode Switcher */}
        <nav
          aria-label="Document view mode"
          className="inline-flex items-center gap-0.5 rounded-md border border-[#E2E6EC] bg-[#ECEEF2]/80 p-0.5 dark:border-[#2A303C] dark:bg-[#0F1115]"
        >
          {(
            [
              { id: 'write', label: 'Write', icon: PenLine },
              { id: 'preview', label: 'Preview', icon: Eye },
              { id: 'compare', label: 'Compare', icon: Columns2 },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = viewMode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`view-${item.id}`}
                onClick={() => onViewModeChange(item.id)}
                aria-pressed={active}
                aria-label={`${item.label} view`}
                title={`${item.label} view`}
                className={`${
                  item.id === 'compare' ? 'hidden lg:inline-flex' : 'inline-flex'
                } h-6 items-center gap-1 rounded px-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600 sm:px-2 ${
                  active
                    ? 'bg-white text-[#111827] shadow-2xs dark:bg-[#1E222B] dark:text-[#F1F5F9]'
                    : 'text-[#64748B] hover:text-[#111827] dark:text-[#94A3B8] dark:hover:text-[#F1F5F9]'
                }`}
              >
                <Icon className="h-3 w-3" />
                <span className="hidden sm:inline">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={onOpenCommandPalette}
          aria-label="Open Command Palette (Ctrl+K)"
          title="Command Palette (Ctrl+K)"
          className="hidden h-7 items-center gap-1.5 rounded-md border border-[#E2E6EC] bg-white px-2 text-xs text-[#64748B] transition-colors hover:border-[#CBD5E1] hover:text-[#111827] whitespace-nowrap focus-visible:outline-2 focus-visible:outline-blue-600 md:inline-flex dark:border-[#2A303C] dark:bg-[#1E222B] dark:text-[#94A3B8] dark:hover:border-[#3B4454] dark:hover:text-[#F1F5F9]"
        >
          <Search className="h-3 w-3" />
          <kbd className="hidden font-mono text-[10px] text-[#94A3B8] xl:inline dark:text-[#64748B]">
            Ctrl+K
          </kbd>
        </button>

        <button
          type="button"
          onClick={onOpenShortcuts}
          aria-label="Keyboard Shortcuts (Ctrl+/)"
          title="Keyboard Shortcuts (Ctrl+/)"
          className="hidden h-7 w-7 items-center justify-center rounded-md text-[#64748B] transition-colors hover:bg-[#E2E6EC]/70 hover:text-[#111827] focus-visible:outline-2 focus-visible:outline-blue-600 lg:inline-flex dark:text-[#94A3B8] dark:hover:bg-[#2A303C] dark:hover:text-[#F1F5F9]"
        >
          <Keyboard className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={onToggleZenMode}
          aria-label={zenMode ? 'Exit Zen Focus Mode' : 'Enter Zen Focus Mode (F11)'}
          aria-pressed={zenMode}
          title="Zen Focus Mode (F11)"
          className={`hidden h-7 w-7 items-center justify-center rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-blue-600 lg:inline-flex ${
            zenMode
              ? 'bg-[#EFF6FF] text-[#2563EB] dark:bg-blue-500/20 dark:text-[#3B82F6]'
              : 'text-[#64748B] hover:bg-[#E2E6EC]/70 hover:text-[#111827] dark:text-[#94A3B8] dark:hover:bg-[#2A303C] dark:hover:text-[#F1F5F9]'
          }`}
        >
          {zenMode ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={
            theme === 'dark'
              ? 'Switch to Daylight Studio (Light Mode)'
              : 'Switch to Obsidian Studio (Dark Mode)'
          }
          title={theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
          className="hidden h-7 w-7 items-center justify-center rounded-md text-[#64748B] transition-colors hover:bg-[#E2E6EC]/70 hover:text-[#111827] focus-visible:outline-2 focus-visible:outline-blue-600 sm:inline-flex dark:text-[#94A3B8] dark:hover:bg-[#2A303C] dark:hover:text-[#F1F5F9]"
        >
          {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
        </button>

        <button
          type="button"
          onClick={onToggleInspector}
          aria-label={inspectorOpen ? 'Hide right inspector' : 'Show right inspector'}
          aria-pressed={inspectorOpen}
          title="Toggle Right Inspector"
          className={`inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-blue-600 ${
            inspectorOpen
              ? 'bg-[#E2E6EC]/70 text-[#111827] dark:bg-[#2A303C] dark:text-[#F1F5F9]'
              : 'text-[#64748B] hover:bg-[#E2E6EC]/70 hover:text-[#111827] dark:text-[#94A3B8] dark:hover:bg-[#2A303C] dark:hover:text-[#F1F5F9]'
          }`}
        >
          <PanelRight className="h-4 w-4" />
        </button>

        {/* Export PDF Primary Split CTA */}
        <div ref={menuRef} className="relative ml-0.5 flex items-center">
          <div className="inline-flex rounded-md shadow-2xs">
            <button
              type="button"
              disabled={isExporting}
              onClick={() => onExport('pdf')}
              className="inline-flex h-7 items-center gap-1 rounded-l-md bg-[#2563EB] px-2 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-60 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-600 sm:gap-1.5 sm:px-2.5 dark:bg-[#3B82F6] dark:hover:bg-[#2563EB]"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{isExporting ? 'Exporting…' : 'Export PDF'}</span>
              <span className="sm:hidden">{isExporting ? '…' : 'PDF'}</span>
            </button>
            <button
              type="button"
              disabled={isExporting}
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-label="More export formats"
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              className="inline-flex h-7 items-center justify-center rounded-r-md border-l border-blue-400/40 bg-[#2563EB] px-1.5 text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-600 dark:bg-[#3B82F6] dark:hover:bg-[#2563EB]"
            >
              <ChevronDown className="h-3.5 w-3.5" />
            </button>
          </div>

          {menuOpen && (
            <div
              role="menu"
              aria-label="Export document formats"
              className="absolute right-0 top-9 z-50 w-68 max-w-[calc(100vw-16px)] rounded-lg border border-[#E2E6EC] bg-white py-1.5 shadow-xl dark:border-[#2A303C] dark:bg-[#1E222B]"
            >
              <div className="px-3 py-1 text-[11px] font-semibold text-[#64748B] dark:text-[#94A3B8]">
                Export &amp; Print
              </div>
              <button
                type="button"
                role="menuitem"
                onClick={() => handleSelectFormat('pdf')}
                className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs transition-colors hover:bg-[#F8F9FB] dark:hover:bg-[#2A303C]/60"
              >
                <FileText className="h-4 w-4 text-[#2563EB] dark:text-[#3B82F6]" />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-[#111827] dark:text-[#F1F5F9]">
                    PDF Document (.pdf)
                  </div>
                  <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                    Rich inline styling, tables &amp; headers
                  </div>
                </div>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onPrintVectorPdf();
                }}
                className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs transition-colors hover:bg-[#F8F9FB] dark:hover:bg-[#2A303C]/60"
              >
                <Printer className="h-4 w-4 text-[#2563EB] dark:text-[#3B82F6]" />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-[#111827] dark:text-[#F1F5F9]">
                    Print / Vector PDF (Unicode)
                  </div>
                  <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                    Native @page vector PDF &amp; Devanagari
                  </div>
                </div>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => handleSelectFormat('docx')}
                className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs transition-colors hover:bg-[#F8F9FB] dark:hover:bg-[#2A303C]/60"
              >
                <FileSpreadsheet className="h-4 w-4 text-[#2563EB] dark:text-[#3B82F6]" />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-[#111827] dark:text-[#F1F5F9]">
                    Word Document (.docx)
                  </div>
                  <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                    Margins, styles, tables &amp; headers
                  </div>
                </div>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => handleSelectFormat('png')}
                className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs transition-colors hover:bg-[#F8F9FB] dark:hover:bg-[#2A303C]/60"
              >
                <ImageIcon className="h-4 w-4 text-[#2563EB] dark:text-[#3B82F6]" />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-[#111827] dark:text-[#F1F5F9]">
                    High-DPI Page Images (.png)
                  </div>
                  <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                    2× crisp sheet image(s) for quick sharing
                  </div>
                </div>
              </button>
              <div className="my-1 border-t border-[#E2E6EC] dark:border-[#2A303C]" />
              <button
                type="button"
                role="menuitem"
                onClick={() => handleSelectFormat('html')}
                className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-xs transition-colors hover:bg-[#F8F9FB] dark:hover:bg-[#2A303C]/60"
              >
                <FileCode2 className="h-4 w-4 text-[#64748B] dark:text-[#94A3B8]" />
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-[#111827] dark:text-[#F1F5F9]">Web Page (.html)</div>
                </div>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => handleSelectFormat('markdown')}
                className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-xs transition-colors hover:bg-[#F8F9FB] dark:hover:bg-[#2A303C]/60"
              >
                <FileType className="h-4 w-4 text-[#64748B] dark:text-[#94A3B8]" />
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-[#111827] dark:text-[#F1F5F9]">Markdown (.md)</div>
                </div>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => handleSelectFormat('txt')}
                className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-xs transition-colors hover:bg-[#F8F9FB] dark:hover:bg-[#2A303C]/60"
              >
                <FileText className="h-4 w-4 text-[#64748B] dark:text-[#94A3B8]" />
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-[#111827] dark:text-[#F1F5F9]">Plain Text (.txt)</div>
                </div>
              </button>
              <div className="my-1 border-t border-[#E2E6EC] dark:border-[#2A303C]" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onExportWorkspaceZip();
                }}
                className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs transition-colors hover:bg-[#F8F9FB] dark:hover:bg-[#2A303C]/60"
              >
                <Archive className="h-4 w-4 text-[#64748B] dark:text-[#94A3B8]" />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-[#111827] dark:text-[#F1F5F9]">
                    Workspace Backup (.folio ZIP)
                  </div>
                  <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                    All docs, snippets, history &amp; images
                  </div>
                </div>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
