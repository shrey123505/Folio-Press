import { useRef, useState } from 'react';
import {
  Files, ListTree, Layers, FileText, Archive,
  Bookmark,
  Copy,
  FilePlus2,
  Folder,
  FolderOpen,
  FolderPlus,
  FolderSync,
  Pencil,
  RefreshCw,
  RotateCcw,
  Search,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  DocumentFolder,
  LeftRailTab,
  OutlineHeading,
  ReusableSnippet,
  StudioDocument,
} from '../types/document';
import { computeStatsFromHtml } from '../utils/documentEngine';
import { buildDocVariableContext, resolveSmartVariables } from '../utils/smartVariables';

interface LeftRailProps {
  open: boolean;
  onClose?: () => void;
  activeTab: LeftRailTab;
  onTabChange: (tab: LeftRailTab) => void;
  documents: StudioDocument[];
  folders: DocumentFolder[];
  snippets: ReusableSnippet[];
  activeDocId: string;
  outline: OutlineHeading[];
  pageCount: number;
  onSelectDocument: (id: string) => void;
  onOpenTemplates: () => void;
  onImportFile: (file: File) => void;
  onExportWorkspaceZip: () => void;
  onInsertSnippet: (snippet: ReusableSnippet) => void;
  onDeleteSnippet: (snippetId: string) => void;
  onToggleStar: (id: string) => void;
  onDuplicateDocument: (id: string) => void;
  onMoveToFolder: (docId: string, folderId: string | null) => void;
  onTrashDocument: (id: string) => void;
  onRestoreDocument: (id: string) => void;
  onPermanentlyDelete: (id: string) => void;
  onEmptyTrash: () => void;
  onCreateFolder: (name: string) => void;
  onRenameFolder: (id: string, name: string) => void;
  onDeleteFolder: (id: string) => void;
  onJumpToHeading: (index: number) => void;
  onJumpToPage: (pageIndex: number) => void;
  localSyncSupported: boolean;
  localSyncFolderName: string | null;
  localSyncStatus: string | null;
  onConnectLocalSync: () => void;
  onSyncNowLocalFolder: () => void;
}

export function LeftRail({
  open,
  onClose,
  activeTab,
  onTabChange,
  documents,
  folders,
  snippets,
  activeDocId,
  outline,
  pageCount,
  onSelectDocument,
  onOpenTemplates,
  onImportFile,
  onExportWorkspaceZip,
  onInsertSnippet,
  onDeleteSnippet,
  onToggleStar,
  onDuplicateDocument,
  onMoveToFolder,
  onTrashDocument,
  onRestoreDocument,
  onPermanentlyDelete,
  onEmptyTrash,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onJumpToHeading,
  onJumpToPage,
  localSyncSupported,
  localSyncFolderName,
  localSyncStatus,
  onConnectLocalSync,
  onSyncNowLocalFolder,
}: LeftRailProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFolderId, setSelectedFolderId] = useState<'all' | 'starred' | 'trash' | string>('all');
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [dragOverImport, setDragOverImport] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!open) return null;

  const liveDocs = documents.filter((d) => !d.trashedAt);
  const trashedDocs = documents.filter((d) => Boolean(d.trashedAt));
  const starredCount = liveDocs.filter((d) => d.starred).length;

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const visibleDocs = (selectedFolderId === 'trash' ? trashedDocs : liveDocs).filter((d) => {
    if (selectedFolderId === 'starred' && !d.starred) return false;
    if (
      selectedFolderId !== 'all' &&
      selectedFolderId !== 'starred' &&
      selectedFolderId !== 'trash' &&
      d.folderId !== selectedFolderId
    ) {
      return false;
    }
    if (!normalizedQuery) return true;
    const resolvedTitle = resolveSmartVariables(d.title, buildDocVariableContext(d)).toLowerCase();
    return (
      d.title.toLowerCase().includes(normalizedQuery) ||
      resolvedTitle.includes(normalizedQuery) ||
      d.category.toLowerCase().includes(normalizedQuery) ||
      d.subtitle.toLowerCase().includes(normalizedQuery)
    );
  });

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    onImportFile(file);
    event.target.value = '';
  };

  const handleDropImport = (event: React.DragEvent) => {
    event.preventDefault();
    setDragOverImport(false);
    const file = event.dataTransfer?.files?.[0];
    if (file) {
      onImportFile(file);
    }
  };

  const commitNewFolder = () => {
    const trimmed = newFolderName.trim();
    if (trimmed) {
      onCreateFolder(trimmed);
    }
    setNewFolderName('');
    setCreatingFolder(false);
  };

  const commitRenameFolder = (id: string) => {
    const trimmed = renameText.trim();
    if (trimmed) {
      onRenameFolder(id, trimmed);
    }
    setRenamingFolderId(null);
    setRenameText('');
  };

  return (
    <aside
      onDragOver={(e) => {
        if (Array.from(e.dataTransfer?.types ?? []).includes('Files')) {
          e.preventDefault();
          setDragOverImport(true);
        }
      }}
      onDragLeave={() => setDragOverImport(false)}
      onDrop={handleDropImport}
      data-testid="left-rail"
      className={`no-print fixed inset-y-0 left-0 z-50 flex w-[min(86vw,280px)] shrink-0 flex-col border-r border-[#E2E6EC] bg-[#F8F9FB] shadow-2xl lg:static lg:z-auto lg:w-[248px] lg:shadow-none dark:border-[#2A303C] dark:bg-[#161920] ${
        dragOverImport ? 'ring-2 ring-inset ring-[#2563EB]' : ''
      }`}
    >
      {/* Mobile Drawer Header */}
      <div className="flex items-center justify-between border-b border-[#E2E6EC] px-3 py-2 lg:hidden dark:border-[#2A303C]">
        <span className="text-xs font-bold tracking-tight text-[#111827] dark:text-[#F1F5F9]">
          Workspace &amp; Outline
        </span>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close left navigation drawer"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#64748B] hover:bg-[#E2E6EC]/70 hover:text-[#111827] dark:text-[#94A3B8] dark:hover:bg-[#2A303C]"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Compact 4-Tab Switcher: Files | Outline | Pages | Snippets */}
      <div
        role="tablist"
        aria-label="Left rail sections"
        className="grid grid-cols-4 gap-0.5 border-b border-[#E2E6EC] p-1.5 dark:border-[#2A303C]"
      >
        {(
          [
            { id: 'files', icon:Files, label: 'Files' },
            { id: 'outline', icon:ListTree, label: 'Outline' },
            { id: 'pages', icon:Layers, label: 'Pages' },
            { id: 'snippets', icon:Bookmark, label: 'Snippets' },
          ] as const
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`left-tab-${tab.id}`}
              onClick={() => onTabChange(tab.id)}
              className={`rounded-md py-1 text-[11px] font-semibold transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-blue-600 ${
                active
                  ? 'bg-white text-[#111827] shadow-2xs dark:bg-[#1E222B] dark:text-[#F1F5F9]'
                  : 'text-[#64748B] hover:text-[#111827] dark:text-[#94A3B8] dark:hover:text-[#F1F5F9]'
              }`}
            >
              <tab.icon size={16}/>{tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: FILES, FOLDERS, SNIPPETS, STARRED & TRASH */}
      {activeTab === 'files' && (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="border-b border-[#E2E6EC] p-3 dark:border-[#2A303C]">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onOpenTemplates}
                className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-md bg-[#111827] px-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#1F2937] whitespace-nowrap focus-visible:outline-2 focus-visible:outline-blue-600 dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8]"
              >
                <FilePlus2 className="h-3.5 w-3.5" />
                <span>New Document</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                aria-label="Import Word .docx, .folio backup, Markdown, HTML, JSON, or text file"
                title="Import .docx, .folio, .md, .html, .json, or .txt"
                className="inline-flex h-8 items-center justify-center gap-1 rounded-md border border-[#E2E6EC] bg-white px-2 text-xs font-medium text-[#475569] transition-colors hover:bg-[#F1F5F9] hover:text-[#111827] whitespace-nowrap shrink-0 dark:border-[#2A303C] dark:bg-[#1E222B] dark:text-[#94A3B8] dark:hover:text-[#F1F5F9]"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Import</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                data-testid="file-import-input"
                accept=".docx,.folio,.json,.md,.markdown,.txt,.html,.htm"
                onChange={handleFileChange}
                className="sr-only"
                aria-label="Import file input"
              />
            </div>

            <div className="relative mt-2.5">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#94A3B8]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search documents"
                placeholder="Search documents"
                className="w-full rounded-md border border-[#E2E6EC] bg-white py-1.5 pl-8 pr-2.5 text-xs text-[#111827] placeholder:text-[#94A3B8] focus:border-[#2563EB] focus:outline-none dark:border-[#2A303C] dark:bg-[#1E222B] dark:text-[#F1F5F9]"
              />
            </div>
          </div>

          <div className="studio-scroll flex-1 overflow-y-auto px-2 py-2.5">
            {/* Smart Views */}
            <div className="space-y-0.5">
              <button
                type="button"
                aria-pressed={selectedFolderId==='all'} onClick={() => setSelectedFolderId('all')}
                className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
                  selectedFolderId === 'all'
                    ? 'bg-white text-[#111827] shadow-2xs dark:bg-[#1E222B] dark:text-[#F1F5F9]'
                    : 'text-[#475569] hover:bg-[#E2E6EC]/50 dark:text-[#94A3B8] dark:hover:bg-[#1E222B]/60'
                }`}
              >
                <span className="flex items-center gap-2">
                  <FolderOpen className="h-3.5 w-3.5 opacity-70" />
                  <span>All Documents</span>
                </span>
                <span className="text-[11px] text-[#94A3B8] tabular-nums">{liveDocs.length}</span>
              </button>

              <button
                type="button"
                aria-pressed={selectedFolderId==='starred'} onClick={() => setSelectedFolderId('starred')}
                className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
                  selectedFolderId === 'starred'
                    ? 'bg-white text-[#111827] shadow-2xs dark:bg-[#1E222B] dark:text-[#F1F5F9]'
                    : 'text-[#475569] hover:bg-[#E2E6EC]/50 dark:text-[#94A3B8] dark:hover:bg-[#1E222B]/60'
                }`}
              >
                <span className="flex items-center gap-2">
                  <Star className="h-3.5 w-3.5 opacity-70" />
                  <span>Starred</span>
                </span>
                <span className="text-[11px] text-[#94A3B8] tabular-nums">{starredCount}</span>
              </button>

              <button
                type="button"
                aria-pressed={selectedFolderId==='trash'} onClick={() => setSelectedFolderId('trash')}
                className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
                  selectedFolderId === 'trash'
                    ? 'bg-white text-[#111827] shadow-2xs dark:bg-[#1E222B] dark:text-[#F1F5F9]'
                    : 'text-[#475569] hover:bg-[#E2E6EC]/50 dark:text-[#94A3B8] dark:hover:bg-[#1E222B]/60'
                }`}
              >
                <span className="flex items-center gap-2">
                  <Trash2 className="h-3.5 w-3.5 opacity-70" />
                  <span>Trash Bin</span>
                </span>
                <span className="text-[11px] text-[#94A3B8] tabular-nums">{trashedDocs.length}</span>
              </button>
            </div>

            {/* Folders Section */}
            <div className="mt-4 border-t border-[#E2E6EC] pt-3 dark:border-[#2A303C]">
              <div className="mb-1.5 flex items-center justify-between px-2">
                <span className="text-[11px] font-semibold text-[#64748B] dark:text-[#94A3B8]">
                  Folders
                </span>
                <button
                  type="button"
                  onClick={() => setCreatingFolder((prev) => !prev)}
                  aria-label="Create new folder"
                  title="New Folder"
                  className="inline-flex h-5 w-5 items-center justify-center rounded text-[#64748B] hover:bg-[#E2E6EC]/70 hover:text-[#111827] dark:text-[#94A3B8] dark:hover:bg-[#2A303C] dark:hover:text-[#F1F5F9]"
                >
                  <FolderPlus className="h-3.5 w-3.5" />
                </button>
              </div>

              {creatingFolder && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    commitNewFolder();
                  }}
                  className="mb-2 flex items-center gap-1 px-1"
                >
                  <input
                    type="text"
                    autoFocus
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    placeholder="Folder name..."
                    aria-label="New folder name"
                    className="min-w-0 flex-1 rounded border border-[#2563EB] bg-white px-2 py-1 text-xs text-[#111827] focus:outline-none dark:bg-[#1E222B] dark:text-[#F1F5F9]"
                  />
                  <button
                    type="submit"
                    className="rounded bg-[#2563EB] px-2 py-1 text-[11px] font-semibold text-white"
                  >
                    Add
                  </button>
                </form>
              )}

              {folders.length === 0 ? (
                <p className="px-2 text-[11px] text-[#94A3B8]">No folders yet.</p>
              ) : (
                <ul className="space-y-0.5">
                  {folders.map((folder) => {
                    const count = liveDocs.filter((d) => d.folderId === folder.id).length;
                    const active = selectedFolderId === folder.id;
                    return (
                      <li key={folder.id} className="group flex items-center gap-1">
                        {renamingFolderId === folder.id ? (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              commitRenameFolder(folder.id);
                            }}
                            className="flex flex-1 items-center gap-1 px-1"
                          >
                            <input
                              type="text"
                              autoFocus
                              value={renameText}
                              onChange={(e) => setRenameText(e.target.value)}
                              aria-label="Rename folder"
                              className="min-w-0 flex-1 rounded border border-[#2563EB] bg-white px-1.5 py-0.5 text-xs text-[#111827] focus:outline-none dark:bg-[#1E222B] dark:text-[#F1F5F9]"
                            />
                            <button
                              type="submit"
                              className="rounded bg-[#2563EB] px-1.5 py-0.5 text-[10px] font-semibold text-white"
                            >
                              Save
                            </button>
                          </form>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => setSelectedFolderId(folder.id)}
                              className={`flex min-w-0 flex-1 items-center justify-between rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
                                active
                                  ? 'bg-white text-[#111827] shadow-2xs dark:bg-[#1E222B] dark:text-[#F1F5F9]'
                                  : 'text-[#475569] hover:bg-[#E2E6EC]/50 dark:text-[#94A3B8] dark:hover:bg-[#1E222B]/60'
                              }`}
                            >
                              <span className="flex min-w-0 items-center gap-2">
                                <Folder className="h-3.5 w-3.5 shrink-0 opacity-70" />
                                <span className="truncate">{folder.name}</span>
                              </span>
                              <span className="text-[11px] text-[#94A3B8] tabular-nums">{count}</span>
                            </button>
                            <div className="hidden items-center group-hover:flex group-focus-within:flex">
                              <button
                                type="button"
                                onClick={() => {
                                  setRenamingFolderId(folder.id);
                                  setRenameText(folder.name);
                                }}
                                aria-label={`Rename folder '${folder.name}'`}
                                className="inline-flex h-6 w-6 items-center justify-center rounded text-[#64748B] hover:text-[#111827] dark:text-[#94A3B8] dark:hover:text-[#F1F5F9]"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (selectedFolderId === folder.id) setSelectedFolderId('all');
                                  onDeleteFolder(folder.id);
                                }}
                                aria-label={`Delete folder '${folder.name}'`}
                                className="inline-flex h-6 w-6 items-center justify-center rounded text-[#64748B] hover:text-red-600 dark:text-[#94A3B8]"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {/* Documents List */}
            <div className="mt-4 border-t border-[#E2E6EC] pt-3 dark:border-[#2A303C]">
              <div className="mb-1.5 flex items-center justify-between px-2">
                <span className="text-[11px] font-semibold text-[#64748B] dark:text-[#94A3B8]">
                  {selectedFolderId === 'trash'
                    ? 'Trash Bin'
                    : selectedFolderId === 'starred'
                    ? 'Starred Files'
                    : 'Documents'}
                </span>
                {selectedFolderId === 'trash' && trashedDocs.length > 0 ? (
                  <button
                    type="button"
                    onClick={onEmptyTrash}
                    className="text-[11px] font-medium text-red-600 hover:underline dark:text-red-400"
                  >
                    Empty Trash
                  </button>
                ) : (
                  <span className="text-[11px] text-[#94A3B8] tabular-nums">{visibleDocs.length}</span>
                )}
              </div>

              {visibleDocs.length === 0 ? (
                <div className="px-2 py-5 text-center text-xs text-[#94A3B8]">
                  {selectedFolderId === 'trash'
                    ? 'Trash is empty.'
                    : normalizedQuery
                    ? `No matches for "${searchQuery}".`
                    : selectedFolderId==='starred' ? 'Star a document to find it here.' : 'Assign a document to this folder from All Documents.'}
                </div>
              ) : (
                <ul className="space-y-1" data-testid="document-list">
                  {visibleDocs.map((doc) => {
                    const isActive = doc.id === activeDocId && !doc.trashedAt;
                    const displayTitle =
                      resolveSmartVariables(doc.title, buildDocVariableContext(doc)).trim() ||
                      'Untitled Document';
                    const stats = computeStatsFromHtml(
                      doc.title,
                      doc.subtitle,
                      doc.contentHtml,
                      doc.settings
                    );

                    return (
                      <li
                        key={doc.id} aria-current={isActive}
                        className={`group rounded-lg border transition-colors ${
                          isActive
                            ? 'border-[#E2E6EC] bg-white shadow-2xs dark:border-[#2A303C] dark:bg-[#1E222B]'
                            : 'border-transparent hover:bg-white/70 dark:hover:bg-[#1E222B]/60'
                        }`}
                      >
                        <div className="file-row"><FileText size={17}/>
                          <button
                            type="button"
                            title={displayTitle} disabled={Boolean(doc.trashedAt)}
                            onClick={() => onSelectDocument(doc.id)}
                            className="min-w-0 flex-1 text-left focus-visible:outline-2 focus-visible:outline-blue-600"
                          >
                            <div className="truncate text-xs font-semibold text-[#111827] dark:text-[#F1F5F9]">
                              {displayTitle}
                            </div>
                            <div className="mt-0.5 flex items-center gap-1 text-[11px] text-[#64748B] tabular-nums dark:text-[#94A3B8]">
                              <span>{doc.category}</span>
                              <span aria-hidden="true">·</span>
                              <span>{stats.words}w</span>
                              <span aria-hidden="true">·</span>
                              <span>{stats.estimatedPages}p</span>
                            </div>
                          </button>

                          {!doc.trashedAt ? (
                            <div className="flex shrink-0 items-center gap-0.5">
                              <button
                                type="button"
                                onClick={() => onToggleStar(doc.id)}
                                aria-label={doc.starred ? `Unstar '${displayTitle}'` : `Star '${displayTitle}'`}
                                className={`inline-flex h-6 w-6 items-center justify-center rounded transition-colors ${
                                  doc.starred
                                    ? 'text-amber-500'
                                    : 'text-[#94A3B8] opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 hover:text-amber-500'
                                }`}
                              >
                                <Star className={`h-3.5 w-3.5 ${doc.starred ? 'fill-amber-400' : ''}`} />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDuplicateDocument(doc.id)}
                                aria-label={`Duplicate '${displayTitle}'`}
                                className="inline-flex h-6 w-6 items-center justify-center rounded text-[#94A3B8] opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 hover:text-[#111827] dark:hover:text-[#F1F5F9]"
                              >
                                <Copy className="h-3 w-3" />
                              </button>
                              {liveDocs.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => onTrashDocument(doc.id)}
                                  aria-label={`Move '${displayTitle}' to Trash`}
                                  className="inline-flex h-6 w-6 items-center justify-center rounded text-[#94A3B8] opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 hover:text-red-600"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          ) : (
                            <div className="flex shrink-0 items-center gap-0.5">
                              <button
                                type="button"
                                onClick={() => onRestoreDocument(doc.id)}
                                aria-label={`Restore '${displayTitle}'`}
                                title="Restore document"
                                className="inline-flex h-6 w-6 items-center justify-center rounded text-[#2563EB] hover:bg-[#EFF6FF] dark:text-[#60A5FA] dark:hover:bg-blue-500/20"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onPermanentlyDelete(doc.id)}
                                aria-label={`Permanently delete '${displayTitle}'`}
                                title="Delete permanently"
                                className="inline-flex h-6 w-6 items-center justify-center rounded text-[#94A3B8] hover:text-red-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}
                        </div>

                        {!doc.trashedAt && folders.length > 0 && isActive && (
                          <div className="border-t border-[#E2E6EC]/70 px-2 py-1 dark:border-[#2A303C]">
                            <select
                              aria-label={`Assign folder for '${displayTitle}'`}
                              value={doc.folderId ?? ''}
                              onChange={(e) =>
                                onMoveToFolder(doc.id, e.target.value ? e.target.value : null)
                              }
                              className="w-full bg-transparent text-[11px] text-[#64748B] focus:outline-none dark:text-[#94A3B8]"
                            >
                              <option value="">No folder</option>
                              {folders.map((f) => (
                                <option key={f.id} value={f.id}>
                                  Folder: {f.name}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>

          {/* Sidebar Footer: Local Folder Sync & Portable .folio Workspace Backup */}
          <div className="border-t border-[#E2E6EC] bg-[#F1F4F8]/80 p-2.5 dark:border-[#2A303C] dark:bg-[#12151C]">
            <div className="flex items-center justify-between gap-1.5">
              {localSyncFolderName ? (
                <button
                  type="button"
                  onClick={onSyncNowLocalFolder}
                  title={`Auto-mirroring to "${localSyncFolderName}". Click to sync now.`}
                  className="inline-flex min-w-0 flex-1 items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-2 py-1.5 text-[11px] font-medium text-[#111827] transition-colors hover:border-[#2563EB] dark:border-[#2A303C] dark:bg-[#1E222B] dark:text-[#F1F5F9]"
                >
                  <RefreshCw className="h-3 w-3 shrink-0 text-[#2563EB] dark:text-[#60A5FA]" />
                  <span className="truncate">{localSyncFolderName}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onConnectLocalSync}
                  disabled={!localSyncSupported}
                  title={
                    localSyncSupported
                      ? 'Mirror documents automatically to a local PC folder (.md + .folio.json)'
                      : 'Local Folder Sync requires a Chromium browser with File System Access API'
                  }
                  data-testid="local-folder-sync-btn"
                  className="inline-flex min-w-0 flex-1 items-center gap-1.5 rounded-md border border-[#E2E6EC] bg-white px-2 py-1.5 text-[11px] font-medium text-[#475569] transition-colors hover:border-[#2563EB] hover:text-[#111827] disabled:cursor-not-allowed disabled:opacity-55 whitespace-nowrap dark:border-[#2A303C] dark:bg-[#1E222B] dark:text-[#94A3B8] dark:hover:text-[#F1F5F9]"
                >
                  <FolderSync className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">
                    {localSyncSupported ? 'Folder sync' : 'Folder Sync (Chrome)'}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={onExportWorkspaceZip}
                title="Export full workspace backup (.folio ZIP)"
                aria-label="Export full workspace backup (.folio ZIP)"
                data-testid="export-folio-zip-btn"
                className="inline-flex h-7.5 shrink-0 items-center gap-1 rounded-md border border-[#E2E6EC] bg-white px-2 text-[11px] font-medium text-[#475569] transition-colors hover:border-[#2563EB] hover:text-[#111827] dark:border-[#2A303C] dark:bg-[#1E222B] dark:text-[#94A3B8] dark:hover:text-[#F1F5F9]"
              >
                <Archive className="h-3.5 w-3.5" />
                <span>Backup</span>
              </button>
            </div>
            {localSyncStatus && (
              <div className="mt-1 truncate px-0.5 text-[10px] text-[#64748B] dark:text-[#94A3B8]">
                {localSyncStatus}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: LIVE OUTLINE */}
      {activeTab === 'outline' && (
        <div className="studio-scroll flex-1 overflow-y-auto p-3">
          <div className="mb-2 flex items-center justify-between px-1">
            <h2 className="text-[11px] font-semibold text-[#64748B] dark:text-[#94A3B8]">
              Document Headings
            </h2>
            <span className="text-[11px] text-[#94A3B8] tabular-nums">{outline.length}</span>
          </div>

          {outline.length === 0 ? (
            <p className="px-1 py-4 text-xs leading-relaxed text-[#94A3B8]">
              Add H1, H2, or H3 headings (or type <code className="font-mono"># </code>) to build a live navigable outline.
            </p>
          ) : (
            <ul className="space-y-0.5">
              {outline.map((heading) => (
                <li key={heading.id}>
                  <button
                    type="button"
                    onClick={() => onJumpToHeading(heading.index)}
                    className={`w-full truncate rounded-md py-1.5 text-left text-xs text-[#475569] transition-colors hover:bg-white hover:text-[#111827] dark:text-[#94A3B8] dark:hover:bg-[#1E222B] dark:hover:text-[#F1F5F9] ${
                      heading.level === 3
                        ? 'pl-6 pr-2'
                        : heading.level === 2
                        ? 'pl-3.5 pr-2 font-medium'
                        : 'px-2 font-semibold text-[#111827] dark:text-[#F1F5F9]'
                    }`}
                  >
                    {heading.text}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* TAB 3: MINI PAGE NAVIGATOR */}
      {activeTab === 'pages' && (
        <div className="studio-scroll flex-1 overflow-y-auto p-3">
          <div className="mb-2.5 flex items-center justify-between px-1">
            <h2 className="text-[11px] font-semibold text-[#64748B] dark:text-[#94A3B8]">
              Pages Navigator
            </h2>
            <span className="text-[11px] text-[#94A3B8] tabular-nums">{pageCount} total</span>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            {Array.from({ length: Math.max(1, pageCount) }, (_, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => onJumpToPage(idx)}
                className="group flex flex-col items-center rounded-lg border border-[#E2E6EC] bg-white p-2.5 transition-colors hover:border-[#2563EB] focus-visible:outline-2 focus-visible:outline-blue-600 dark:border-[#2A303C] dark:bg-[#1E222B] dark:hover:border-[#3B82F6]"
              >
                <div className="flex aspect-[210/297] w-full flex-col gap-1.5 rounded border border-[#E2E6EC] bg-[#F8F9FB] p-2 dark:border-[#2A303C] dark:bg-[#161920]">
                  <div className="h-1.5 w-3/4 rounded-xs bg-[#CBD5E1] dark:bg-[#475569]" />
                  <div className="h-1 w-full rounded-xs bg-[#E2E6EC] dark:bg-[#2A303C]" />
                  <div className="h-1 w-5/6 rounded-xs bg-[#E2E6EC] dark:bg-[#2A303C]" />
                  <div className="h-1 w-2/3 rounded-xs bg-[#E2E6EC] dark:bg-[#2A303C]" />
                </div>
                <span className="mt-1.5 text-[11px] font-medium text-[#475569] tabular-nums group-hover:text-[#2563EB] dark:text-[#94A3B8] dark:group-hover:text-[#60A5FA]">
                  Page {idx + 1}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: REUSABLE SNIPPETS LIBRARY */}
      {activeTab === 'snippets' && (
        <div className="studio-scroll flex-1 overflow-y-auto p-3">
          <div className="mb-2 flex items-center justify-between px-1">
            <h2 className="flex items-center gap-1.5 text-[11px] font-semibold text-[#64748B] dark:text-[#94A3B8]">
              <Bookmark className="h-3 w-3" />
              <span>Snippets Library</span>
            </h2>
            <span className="text-[11px] text-[#94A3B8] tabular-nums">{snippets.length}</span>
          </div>

          <p className="mb-3 px-1 text-[11px] leading-relaxed text-[#64748B] dark:text-[#94A3B8]">
            Click any snippet to insert at cursor, or type{' '}
            <code className="rounded bg-[#E2E6EC]/70 px-1 font-mono text-[10.5px] text-[#111827] dark:bg-[#2A303C] dark:text-[#F1F5F9]">
              /snippet
            </code>{' '}
            on paper.
          </p>

          <div className="space-y-1.5" data-testid="snippets-library-list">
            {snippets.length === 0 ? (
              <p className="px-1 py-4 text-xs text-[#94A3B8]">
                Select any text or block and choose Save as Reusable Snippet.
              </p>
            ) : (
              snippets.map((snip) => (
                <div
                  key={snip.id}
                  className="group flex items-center gap-1 rounded-lg border border-transparent bg-white/75 px-2.5 py-2 transition-colors hover:border-[#E2E6EC] hover:bg-white dark:bg-[#1E222B]/60 dark:hover:border-[#2A303C] dark:hover:bg-[#1E222B]"
                >
                  <button
                    type="button"
                    onClick={() => onInsertSnippet(snip)}
                    title={`Click to insert "${snip.name}" at cursor`}
                    className="min-w-0 flex-1 text-left focus-visible:outline-2 focus-visible:outline-blue-600"
                  >
                    <div className="truncate text-xs font-semibold text-[#111827] dark:text-[#F1F5F9]">
                      {snip.name}
                    </div>
                    <div className="mt-0.5 text-[10.5px] text-[#64748B] dark:text-[#94A3B8]">
                      {snip.category} · /snippet
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteSnippet(snip.id)}
                    aria-label={`Delete snippet '${snip.name}'`}
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-[#94A3B8] opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 hover:text-red-600"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
