import { useEffect, useRef, useState } from 'react';
import {
  GitCompareArrows,
  Archive,
  ChevronDown,
  Columns2,
  Download,
  Eye,
  FileCode2,
  Check,
  Sparkles,
  MoreHorizontal,
  Loader2,
  FileText,
  FileType,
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
import type { DocumentMode, ExportFormat, StudioDocument, ThemeMode, ViewMode } from '../types/document';
import { buildDocVariableContext, resolveSmartVariables } from '../utils/smartVariables';

import { StudioDialog, StudioMenu } from './StudioControls';

const formats = [
  ['pdf', FileText, 'PDF', 'Paginated document with selectable text'],
  ['print', Printer, 'Vector PDF', 'Use your browser’s print or Save as PDF dialog'],
  ['docx', FileType, 'Word document', 'Editable .docx for Microsoft Word'],
  ['png', ImageIcon, 'PNG images', 'High-resolution pages, zipped for multiple sheets'],
  ['html', FileCode2, 'HTML', 'Standalone web page with embedded styles'],
  ['markdown', FileText, 'Markdown', 'Structured text for publishing and notes'],
  ['txt', FileText, 'Plain text', 'A simple .txt file without formatting'],
  ['backup', Archive, 'Workspace backup', 'All documents, folders, history and media in a .folio file'],
] as const;

interface TopBarProps {
  onCopilot: () => void;
  saveState: 'saved' | 'saving' | 'memory';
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
  onCopilot,
  saveState,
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
  const [exportOpen, setExportOpen] = useState(false);
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    strip.current
      ?.querySelector('[aria-selected=true]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [activeDocId, openTabs.length]);
  const modeMeta: Record<DocumentMode, { label: string; description: string; icon: typeof PenLine }> = {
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

  const utilityActions = (
    <>
      <button onClick={onOpenCommandPalette}>
        <Search /> Command palette <kbd>Ctrl K</kbd>
      </button>
      <button onClick={onOpenShortcuts}>
        <Keyboard /> Keyboard shortcuts <kbd>Ctrl /</kbd>
      </button>
      <button onClick={onToggleTheme}>
        {theme === 'dark' ? <Sun /> : <Moon />} {theme === 'dark' ? 'Light' : 'Dark'} mode
      </button>
      <button onClick={onToggleZenMode}>
        {zenMode ? <Minimize2 /> : <Maximize2 />} Focus mode <kbd>F11</kbd>
      </button>
    </>
  );
  const modeOptions = (Object.keys(modeMeta) as DocumentMode[]).map((mode) => {
    const { icon: Icon, label, description } = modeMeta[mode];
    return (
      <button
        key={mode}
        data-testid={'mode-' + mode}
        aria-pressed={documentMode === mode}
        onClick={() => onDocumentModeChange(mode)}
      >
        <Icon />
        <span>
          {label}
          <small>{description}</small>
        </span>
        {documentMode === mode && <Check className="ml-auto" />}
      </button>
    );
  });
  const views = (
    [
      ['write', PenLine, 'Write'],
      ['preview', Eye, 'Preview'],
      ['compare', Columns2, 'Compare'],
    ] as const
  ).map(([mode, Icon, label]) => (
    <button
      key={mode}
      className="studio-tool"
      title={label + ' view'}
      aria-label={label + ' view'}
      data-testid={'view-' + mode}
      aria-pressed={mode === viewMode}
      onClick={() => onViewModeChange(mode)}
    >
      <Icon />
      <span>{label}</span>
    </button>
  ));
  return (
    <header className="mast no-print">
      <button
        className="studio-tool"
        title="Workspace"
        aria-label={(leftRailOpen ? 'Hide' : 'Show') + ' left navigation rail'}
        aria-pressed={leftRailOpen}
        onClick={onToggleLeftRail}
      >
        <PanelLeft />
      </button>
      <div className="wordmark" title="Folio Press 2.0 — Premium Editorial Studio">
        <svg width="25" height="28" viewBox="0 0 25 28" aria-hidden="true">
          <path fill="#91a6ff" d="M1 5 19 1v5L1 10zM1 13l15-3v5L1 18zM1 21l6-1v6l-6 1z" />
          <path fill="#fff" d="M5 4h19l-2 5H11v3h8l-2 5h-6v7l-6 2z" />
        </svg>
        Folio Press
      </div>
      <div
        role="tablist"
        ref={strip}
        aria-label="Open documents"
        data-testid="document-tabs-strip"
        className="doc-tabs"
      >
        {openTabs.map((tab) => {
          const title =
            resolveSmartVariables(tab.title, buildDocVariableContext(tab)).trim() || 'Untitled Document';
          const active = tab.id === activeDocId;
          return (
            <div key={tab.id} className={active ? 'current' : ''}>
              <button
                role="tab"
                title={title}
                aria-selected={active}
                onClick={() => onSelectTab(tab.id)}
              >
                <FileText />
                <span className="truncate">{title}</span>
              </button>
              {openTabs.length > 1 && (
                <button aria-label={`Close tab '${title}'`} onClick={() => onCloseTab(tab.id)}>
                  <X size={14} />
                </button>
              )}
            </div>
          );
        })}
      </div>
      <button
        className="studio-tool"
        data-testid="new-tab-btn"
        title="New document from template"
        aria-label="New document from template"
        onClick={onOpenTemplates}
      >
        <Plus />
      </button>
      <div
        className="save-label"
        role="status"
        title={
          saveState === 'memory'
            ? 'Session only. Download a backup before closing.'
            : 'Local storage on this device'
        }
      >
        <i data-state={saveState} />
        {saveState === 'saved' ? 'Saved' : saveState === 'saving' ? 'Saving…' : 'Session only'}
      </div>
      <div className="mast-actions">
        <button
          className="studio-tool wide-tool"
          aria-label="Open Command Palette (Ctrl+K)"
          title="Command palette (Ctrl+K)"
          onClick={onOpenCommandPalette}
        >
          <Search />
        </button>
        <StudioMenu
          className="desktop-mode"
          label="Document collaboration mode"
          testId="doc-mode-toggle"
          trigger={
            <>
              <ActiveModeIcon />
              <span>{modeMeta[documentMode].label}</span>
              {pendingSuggestionsCount > 0 && pendingSuggestionsCount}
              <ChevronDown size={13} />
            </>
          }
        >
          {modeOptions}
        </StudioMenu>
        <div className="view-tools" role="group" aria-label="Document view mode">
          {views}
        </div>
        <button
          className="studio-tool copilot-btn"
          aria-label="Open AI Copilot"
          title="AI Copilot (Ctrl+J)"
          onClick={onCopilot}
        >
          <Sparkles />
          <span>Copilot</span>
        </button>
        <StudioMenu label="Studio options" trigger={<MoreHorizontal />}>
          <div className="compact-options">
            <strong>Document mode</strong>
            {modeOptions}
            <strong>View</strong>
            {views}
          </div>
          {utilityActions}
        </StudioMenu>
        <div className="export-pair">
          <button
            className="studio-tool"
            disabled={isExporting}
            title="Export PDF"
            aria-label="Export PDF"
            onClick={() => onExport('pdf')}
          >
            {isExporting ? <Loader2 className="animate-spin" /> : <Download />}
            <span>Export PDF</span>
          </button>
          <button
            className="studio-tool"
            title="Export Center"
            aria-label="More export formats"
            aria-haspopup="dialog"
            aria-expanded={exportOpen}
            onClick={() => setExportOpen(true)}
          >
            <ChevronDown />
          </button>
        </div>
        <button
          className="studio-tool"
          title="Inspector"
          aria-label={(inspectorOpen ? 'Hide' : 'Show') + ' right inspector'}
          aria-pressed={inspectorOpen}
          onClick={onToggleInspector}
        >
          <PanelRight />
        </button>
      </div>
      {exportOpen && (
        <StudioDialog title="Export Center" onClose={() => setExportOpen(false)}>
          <div className="export-list" role="menu" aria-label="Export document formats">
            {formats.map(([id, Icon, name, description]) => (
              <button
                role="menuitem"
                key={id}
                disabled={isExporting}
                onClick={() => {
                  setExportOpen(false);
                  if (id === 'backup') onExportWorkspaceZip();
                  else if (id === 'print') onPrintVectorPdf();
                  else onExport(id);
                }}
              >
                <Icon />
                <span>
                  {name}
                  <small>{description}</small>
                </span>
              </button>
            ))}
          </div>
        </StudioDialog>
      )}
    </header>
  );
}
