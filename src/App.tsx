import { StudioDialog } from './components/StudioControls';
import type { RightInspectorTab } from './types/document';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useEditor } from '@tiptap/react';
import { X } from 'lucide-react';
import { CommandPalette, type PaletteAction } from './components/CommandPalette';
import { DocumentPreview } from './components/DocumentPreview';
import { FindReplaceBar } from './components/FindReplaceBar';
import { FormattingRibbon } from './components/FormattingRibbon';
import { LeftRail } from './components/LeftRail';
import { MarginRuler } from './components/MarginRuler';
import { PaperEditor } from './components/PaperEditor';
import { RightInspector } from './components/RightInspector';
import { ShortcutsModal } from './components/ShortcutsModal';
import { SnippetSaveModal } from './components/SnippetSaveModal';
import { StatusBar } from './components/StatusBar';
import { TableContextBar } from './components/TableContextBar';
import { TemplateModal } from './components/TemplateModal';
import { TopBar } from './components/TopBar';
import {
  DEFAULT_PAGE_SETTINGS,
  DOCUMENT_TEMPLATES,
  instantiateTemplate,
} from './data/templates';
import { createFolioExtensions } from './editor/extensions';
import { insertTableAtTopLevel } from './editor/blockInsert';
import {
  acceptAllTrackedChanges,
  acceptTrackedChange,
  listTrackedChanges,
  rejectAllTrackedChanges,
  rejectTrackedChange,
  trackChangesModeRef,
} from './editor/marks/TrackChangesExtension';
import { insertImageFileIntoEditor } from './editor/nodes/SmartImageNode';
import type {
  DocumentComment,
  DocumentFolder,
  DocumentMode,
  DocumentSnapshot,
  DocumentTemplate,
  ExportFormat,
  PageSettings,
  ReusableSnippet,
  StudioDocument,
  StudioPreferences,
  TrackedChangeItem,
  ViewMode,
} from './types/document';
import { fetchAiStatus, type AiStatusResponse } from './utils/aiClient';
import {
  computeStatsFromHtml,
  countWords,
  extractOutlineFromHtml,
  migrateLegacyDocument,
  parseMarkdownToHtml,
  sanitizeHtmlFragment,
} from './utils/documentEngine';
import { exportDocument, printVectorPdf } from './utils/exporters';
import {
  isLocalFolderSyncSupported,
  pickLocalSyncDirectory,
  syncDocumentsToLocalFolder,
  type LocalSyncDirectoryHandle,
} from './utils/folderSync';
import {
  createDefaultPreferences,
  deleteSnapshot,
  deleteSnippetFromDb,
  listSnapshotsForDoc,
  loadWorkspaceFromDb,
  saveSnapshot,
  saveSnippetToDb,
  saveWorkspaceToDb,
  STARTER_SNIPPETS,
} from './utils/storage';
import {
  exportWorkspaceFolioZip,
  importDocxFile,
  importWorkspaceFolioZip,
} from './utils/workspaceBundle';

export default function App() {
  const [bootstrapped, setBootstrapped] = useState(false);
  const [documents, setDocuments] = useState<StudioDocument[]>(() => {
    const starter = instantiateTemplate(DOCUMENT_TEMPLATES[0]);
    return [starter];
  });
  const [folders, setFolders] = useState<DocumentFolder[]>([]);
  const [snippets, setSnippets] = useState<ReusableSnippet[]>(() => [...STARTER_SNIPPETS]);
  const [snapshots, setSnapshots] = useState<DocumentSnapshot[]>([]);
  const [prefs, setPrefs] = useState<StudioPreferences>(() => {
    const base = createDefaultPreferences('', []);
    if (typeof window !== 'undefined' && window.innerWidth < 1200) {
      return { ...base, leftRailOpen: false, inspectorOpen: false };
    }
    return base;
  });
  const [storageMode, setStorageMode] = useState<'indexeddb' | 'memory'>('indexeddb');
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'memory'>('saved');

  // Phase 3 Collaboration, AI, Sync & Modals State
  const [aiStatus, setAiStatus] = useState<AiStatusResponse>({
    configured: false,
    model: 'gemini-4-hydrogen',
  });
  const [aiTriggerSignal, setAiTriggerSignal] = useState(0);
  const [trackedChanges, setTrackedChanges] = useState<TrackedChangeItem[]>([]);
  const [activeCommentId, setActiveCommentId] = useState<string | null>(null);
  const [pendingComment, setPendingComment] = useState<{
    from: number;
    to: number;
    anchorText: string;
  } | null>(null);
  const [snippetDraftHtml, setSnippetDraftHtml] = useState<string | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [localSyncHandle, setLocalSyncHandle] = useState<LocalSyncDirectoryHandle | null>(null);
  const [localSyncStatus, setLocalSyncStatus] = useState<string | null>(null);

  // Overlays & Transient UI
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [findReplaceOpen, setFindReplaceOpen] = useState(false);
  const [linkDialogOpen, setLinkDialogOpen] = useState(false);
  const [linkUrlInput, setLinkUrlInput] = useState('');
  const [selectionWords, setSelectionWords] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [failure, setFailure] = useState<string | null>(null);
  const [confirmation, confirmAction] = useState<{message:string; run:()=>void} | null>(null);
  const [mobileRuler, setMobileRuler] = useState(false);
  const [phoneZoom, setPhoneZoom] = useState(1);
  const [isExporting, setIsExporting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [, setEditorTick] = useState(0);

  const syncingEditorRef = useRef(false);
  const activeDocIdRef = useRef<string>('');
  const lastAutoSnapshotHashRef = useRef<string>('');
  const prePreviewSidebarsRef = useRef<{
    leftRailOpen: boolean;
    inspectorOpen: boolean;
  } | null>(null);
  const imageFileInputRef = useRef<HTMLInputElement>(null);
  const localSyncSupported = useMemo(() => isLocalFolderSyncSupported(), []);

  // Responsive viewport detection for seamless Desktop + Mobile experience
  const [isMobileViewport, setIsMobileViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [isCompactViewport, setIsCompactViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 1200 : false
  );

  const desktopPanels = useRef<Pick<StudioPreferences,'leftRailOpen'|'inspectorOpen'> | null>(null);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mobileMq = window.matchMedia('(max-width: 767px)');
    const compactMq = window.matchMedia('(max-width: 1199px)');

    const syncViewport = () => {
      setIsMobileViewport(mobileMq.matches);
      setIsCompactViewport(compactMq.matches);
      if (compactMq.matches && !desktopPanels.current) {
        setPrefs(prev => {
          desktopPanels.current = {leftRailOpen:prev.leftRailOpen, inspectorOpen:prev.inspectorOpen};
          return {...prev,leftRailOpen:false,inspectorOpen:false};
        });
      } else if (!compactMq.matches && desktopPanels.current) {
        const panels = desktopPanels.current;
        desktopPanels.current = null;
        setPrefs(prev=>({...prev,...panels}));
      }
    };

    mobileMq.addEventListener('change', syncViewport);
    compactMq.addEventListener('change', syncViewport);
    return () => {
      mobileMq.removeEventListener('change', syncViewport);
      compactMq.removeEventListener('change', syncViewport);
    };
  }, []);

  // Keep keyboard navigation inside the compact drawer while it obscures the canvas.
  useEffect(() => {
    if (!isCompactViewport || prefs.zenMode || !bootstrapped) return;
    const drawer = document.querySelector<HTMLElement>('.studio aside');
    if (!drawer) return;
    const trigger = document.activeElement;
    const controls = () => [...drawer.querySelectorAll<HTMLElement>(
      'button:not(:disabled),input:not(:disabled),select,textarea,[tabindex="0"]'
    )].filter(el => el.offsetWidth > 1);
    if (!drawer.contains(trigger)) controls()[0]?.focus({preventScroll:true});
    const cycle = (event:KeyboardEvent) => {
      if (event.key!=='Tab'||document.querySelector('dialog[open],[aria-modal=true]')) return;
      const items=controls();
      if(event.shiftKey ? document.activeElement===items[0] : document.activeElement===items.at(-1)){
        event.preventDefault();
        (event.shiftKey ? items.at(-1) : items[0])?.focus();
      }
    };
    document.addEventListener('keydown',cycle);
    return ()=>{
      document.removeEventListener('keydown',cycle);
      if(trigger instanceof HTMLElement && trigger.isConnected && document.activeElement===document.body)
        trigger.focus({preventScroll:true});
    };
  },[isCompactViewport,bootstrapped,prefs.zenMode,prefs.leftRailOpen,prefs.inspectorOpen]);

  // Load workspace from IndexedDB + check optional server AI status
  useEffect(() => {
    let active = true;
    loadWorkspaceFromDb().then((loaded) => {
      if (!active) return;
      const compactNow = typeof window !== 'undefined' && window.innerWidth < 1200;
      if (compactNow) desktopPanels.current = {
        leftRailOpen:loaded.preferences.leftRailOpen, inspectorOpen:loaded.preferences.inspectorOpen
      };
      setDocuments(loaded.documents);
      setFolders(loaded.folders);
      setSnippets(loaded.snippets);
      setPrefs(
        compactNow
          ? {
              ...loaded.preferences,
              leftRailOpen: false,
              inspectorOpen: false,
            }
          : loaded.preferences
      );
      setStorageMode(loaded.storageMode);
      setSaveState(loaded.storageMode === 'indexeddb' ? 'saved' : 'memory');
      setBootstrapped(true);
    });
    fetchAiStatus().then((status) => {
      if (active) setAiStatus(status);
    });
    return () => {
      active = false;
    };
  }, []);

  // Sync Tailwind v4 `.dark` class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (prefs.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [prefs.theme]);

  const liveDocs = useMemo(() => documents.filter((d) => !d.trashedAt), [documents]);

  const activeDoc = useMemo(() => {
    return (
      liveDocs.find((d) => d.id === prefs.activeDocId) ??
      liveDocs[0] ??
      documents[0]
    );
  }, [liveDocs, documents, prefs.activeDocId]);

  useEffect(() => {
    activeDocIdRef.current = activeDoc?.id ?? '';
  }, [activeDoc?.id]);

  // Load Version History snapshots whenever active document changes
  useEffect(() => {
    if (!bootstrapped || !activeDoc?.id) return;
    let active = true;
    listSnapshotsForDoc(activeDoc.id).then((list) => {
      if (!active) return;
      setSnapshots(list);
      const latest = list[0];
      lastAutoSnapshotHashRef.current = latest
        ? `${latest.title}::${latest.subtitle}::${latest.contentHtml}`
        : `${activeDoc.title}::${activeDoc.subtitle}::${activeDoc.contentHtml}`;
    });
    return () => {
      active = false;
    };
  }, [bootstrapped, activeDoc?.id]);

  const openTabs = useMemo(() => {
    const map = new Map(liveDocs.map((d) => [d.id, d]));
    const resolved = prefs.openTabIds
      .map((id) => map.get(id))
      .filter((d): d is StudioDocument => Boolean(d));
    if (resolved.length === 0 && activeDoc) return [activeDoc];
    if (activeDoc && !resolved.some((d) => d.id === activeDoc.id)) {
      return [...resolved, activeDoc];
    }
    return resolved;
  }, [liveDocs, prefs.openTabIds, activeDoc]);

  // Debounced IndexedDB autosave (+ optional Local Folder Sync mirror)
  useEffect(() => {
    if (!bootstrapped) return;
    if (storageMode !== 'indexeddb') {
      setSaveState('memory');
      return;
    }
    setSaveState('saving');
    const timer = window.setTimeout(() => {
      saveWorkspaceToDb(documents, folders, desktopPanels.current ? {...prefs,...desktopPanels.current} : prefs).then((ok) => {
        setSaveState(ok ? 'saved' : 'memory');
      });
      if (localSyncHandle) {
        syncDocumentsToLocalFolder(localSyncHandle, documents)
          .then(({ syncedCount }) => {
            setLocalSyncStatus(
              `Synced ${syncedCount} files · ${new Date().toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })}`
            );
          })
          .catch(() => {
            setLocalSyncStatus('Sync paused (re-authorize folder)');
          });
      }
    }, 360);
    return () => window.clearTimeout(timer);
  }, [bootstrapped, storageMode, documents, folders, prefs, localSyncHandle]);

  // Automatic Periodic Version History Snapshot Engine (every 2 minutes when edits occur)
  useEffect(() => {
    if (!bootstrapped || !activeDoc) return;
    const interval = window.setInterval(() => {
      const hash = `${activeDoc.title}::${activeDoc.subtitle}::${activeDoc.contentHtml}`;
      if (hash === lastAutoSnapshotHashRef.current) return;
      lastAutoSnapshotHashRef.current = hash;
      const stats = computeStatsFromHtml(
        activeDoc.title,
        activeDoc.subtitle,
        activeDoc.contentHtml,
        activeDoc.settings
      );
      const snap: DocumentSnapshot = {
        id: `snap-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        docId: activeDoc.id,
        label: 'Auto-snapshot',
        isManual: false,
        createdAt: new Date().toISOString(),
        title: activeDoc.title,
        subtitle: activeDoc.subtitle,
        contentHtml: activeDoc.contentHtml,
        wordCount: stats.words,
      };
      void saveSnapshot(snap).then(() => {
        setSnapshots((prev) => [snap, ...prev]);
      });
    }, 120_000);
    return () => window.clearInterval(interval);
  }, [bootstrapped, activeDoc]);

  const showNotice = useCallback((message: string) => {
    setNotice(message);
    window.setTimeout(() => {
      setNotice((current) => (current === message ? null : current));
    }, 3400);
  }, []);

  const updatePrefs = useCallback((patch: Partial<StudioPreferences>) => {
    setPrefs((prev) => ({
      ...prev, ...patch,
      ...(window.innerWidth < 1200 && patch.inspectorOpen ? {leftRailOpen:false} : {}),
    }));
  }, []);

  const handleViewModeChange = useCallback(
    (nextMode: ViewMode) => {
      setPrefs((prev) => {
        if (nextMode === 'preview' || nextMode === 'compare') {
          if (prev.viewMode === 'write') {
            prePreviewSidebarsRef.current = {
              leftRailOpen: prev.leftRailOpen,
              inspectorOpen: prev.inspectorOpen,
            };
          }
          return {
            ...prev,
            viewMode: nextMode,
            leftRailOpen: false,
            inspectorOpen: false,
          };
        }

        // Returning to Write mode: restore sidebars to their pre-Preview/Compare state on desktop
        const saved = prePreviewSidebarsRef.current;
        prePreviewSidebarsRef.current = null;
        if (prev.viewMode !== 'write' && saved) {
          const compactNow = typeof window !== 'undefined' && window.innerWidth < 1200;
          return {
            ...prev,
            viewMode: 'write',
            leftRailOpen: compactNow ? false : saved.leftRailOpen,
            inspectorOpen: compactNow ? false : saved.inspectorOpen,
          };
        }

        return { ...prev, viewMode: nextMode };
      });
    },
    []
  );

  const handleToggleLeftRail = useCallback(() => {
    setPrefs((prev) => {
      const nextOpen = !prev.leftRailOpen;
      const compactNow = typeof window !== 'undefined' && window.innerWidth < 1200;
      return {
        ...prev,
        leftRailOpen: nextOpen,
        inspectorOpen: compactNow && nextOpen ? false : prev.inspectorOpen,
      };
    });
  }, []);

  const handleToggleInspector = useCallback(() => {
    setPrefs((prev) => {
      const nextOpen = !prev.inspectorOpen;
      const compactNow = typeof window !== 'undefined' && window.innerWidth < 1200;
      return {
        ...prev,
        inspectorOpen: nextOpen,
        leftRailOpen: compactNow && nextOpen ? false : prev.leftRailOpen,
      };
    });
  }, []);

  const updateActiveDoc = useCallback(
    (updater: (doc: StudioDocument) => StudioDocument) => {
      const targetId = activeDocIdRef.current;
      if (!targetId) return;
      setDocuments((prev) =>
        prev.map((doc) =>
          doc.id === targetId
            ? { ...updater(doc), updatedAt: new Date().toISOString() }
            : doc
        )
      );
    },
    []
  );

  const documentMode: DocumentMode = prefs.documentMode ?? 'editing';

  // TipTap WYSIWYG Editor Instance
  const extensions = useMemo(() => createFolioExtensions(), []);
  const editor = useEditor({
    extensions,
    editable: documentMode !== 'viewing',
    content: activeDoc?.contentHtml ?? '<p></p>',
    onUpdate: ({ editor: ed }) => {
      if (syncingEditorRef.current) return;
      const html = ed.getHTML();
      updateActiveDoc((doc) => ({ ...doc, contentHtml: html }));
      setTrackedChanges(listTrackedChanges(ed));
      setEditorTick((t) => (t + 1) % 10000);
    },
    onSelectionUpdate: ({ editor: ed }) => {
      const { from, to, empty } = ed.state.selection;
      if (empty) {
        setSelectionWords(0);
      } else {
        const selectedText = ed.state.doc.textBetween(from, to, ' ');
        setSelectionWords(countWords(selectedText));
      }
      setEditorTick((t) => (t + 1) % 10000);
    },
  });

  // Sync Document Mode (Editing | Suggesting | Viewing) into ProseMirror plugin, editable flag, and DOM attribute
  useEffect(() => {
    trackChangesModeRef.current = documentMode;
    if (editor) {
      const editable = documentMode !== 'viewing';
      editor.setEditable(editable, false);
      const domEl = editor.view?.dom;
      if (domEl) {
        domEl.setAttribute('contenteditable', editable ? 'true' : 'false');
        domEl.setAttribute('aria-readonly', editable ? 'false' : 'true');
      }
      if (!editable) {
        editor.commands.blur();
      }
      setEditorTick((t) => (t + 1) % 10000);
    }
  }, [editor, documentMode]);

  // Sync TipTap content whenever active document changes or workspace finishes bootstrapping
  useEffect(() => {
    if (!editor || !activeDoc) return;
    const currentHtml = editor.getHTML();
    if (currentHtml !== activeDoc.contentHtml) {
      syncingEditorRef.current = true;
      editor.commands.setContent(activeDoc.contentHtml || '<p></p>', { emitUpdate: false });
      try {
        editor.commands.setTextSelection(1);
      } catch {
        // Ignore if doc has no text position at 1
      }
      syncingEditorRef.current = false;
      setSelectionWords(0);
      setCurrentPage(1);
      setTrackedChanges(listTrackedChanges(editor));
      setEditorTick((t) => (t + 1) % 10000);
    } else {
      setTrackedChanges(listTrackedChanges(editor));
    }
  }, [editor, activeDoc?.id, bootstrapped]);

  const openLinkPrompt = useCallback(() => {
    if (!editor) return;
    const prevHref = (editor.getAttributes('link')?.href as string | undefined) ?? '';
    setLinkUrlInput(prevHref);
    setLinkDialogOpen(true);
  }, [editor]);

  const applyLinkUrl = () => {
    if (!editor) return;
    const trimmed = linkUrlInput.trim();
    if (!trimmed) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
    } else {
      const normalized = /^https?:\/\/|^mailto:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
      editor.chain().focus().extendMarkRange('link').setLink({ href: normalized }).run();
    }
    setLinkDialogOpen(false);
  };

  const triggerImageUpload = useCallback(() => {
    imageFileInputRef.current?.click();
  }, []);

  const handleImageFilePicked = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []).filter((f) =>
      f.type.startsWith('image/')
    );
    event.target.value = '';
    if (!editor || files.length === 0) return;
    for (const file of files) {
      await insertImageFileIntoEditor(editor, file);
    }
    showNotice(
      files.length === 1 ? `Inserted "${files[0].name}".` : `Inserted ${files.length} images.`
    );
  };

  // --- Phase 3: Version History Actions ---
  const handleSaveCheckpoint = useCallback(
    async (label: string) => {
      if (!activeDoc) return;
      const stats = computeStatsFromHtml(
        activeDoc.title,
        activeDoc.subtitle,
        activeDoc.contentHtml,
        activeDoc.settings
      );
      const snap: DocumentSnapshot = {
        id: `snap-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        docId: activeDoc.id,
        label: label.trim() || 'Named Checkpoint',
        isManual: true,
        createdAt: new Date().toISOString(),
        title: activeDoc.title,
        subtitle: activeDoc.subtitle,
        contentHtml: activeDoc.contentHtml,
        wordCount: stats.words,
      };
      await saveSnapshot(snap);
      lastAutoSnapshotHashRef.current = `${snap.title}::${snap.subtitle}::${snap.contentHtml}`;
      setSnapshots((prev) => [snap, ...prev]);
      showNotice(`Saved checkpoint "${snap.label}".`);
    },
    [activeDoc, showNotice]
  );

  const handleRestoreSnapshot = useCallback(
    async (snapshot: DocumentSnapshot) => {
      if (!activeDoc || !editor) return;
      // Safely snapshot current state before restoring
      const currentStats = computeStatsFromHtml(
        activeDoc.title,
        activeDoc.subtitle,
        activeDoc.contentHtml,
        activeDoc.settings
      );
      const safetySnap: DocumentSnapshot = {
        id: `snap-${Date.now().toString(36)}-pre`,
        docId: activeDoc.id,
        label: `Before restoring "${snapshot.label}"`,
        isManual: false,
        createdAt: new Date().toISOString(),
        title: activeDoc.title,
        subtitle: activeDoc.subtitle,
        contentHtml: activeDoc.contentHtml,
        wordCount: currentStats.words,
      };
      await saveSnapshot(safetySnap);

      const safeHtml = sanitizeHtmlFragment(snapshot.contentHtml || '<p></p>');
      syncingEditorRef.current = true;
      editor.commands.setContent(safeHtml, { emitUpdate: false });
      syncingEditorRef.current = false;

      updateActiveDoc((d) => ({
        ...d,
        title: snapshot.title,
        subtitle: snapshot.subtitle,
        contentHtml: safeHtml,
      }));
      lastAutoSnapshotHashRef.current = `${snapshot.title}::${snapshot.subtitle}::${safeHtml}`;
      setSnapshots((prev) => [safetySnap, ...prev]);
      setTrackedChanges(listTrackedChanges(editor));
      showNotice(`Restored "${snapshot.label}" (current state auto-saved first).`);
    },
    [activeDoc, editor, updateActiveDoc, showNotice]
  );

  const handleDeleteSnapshot = useCallback(async (snapshotId: string) => {
    await deleteSnapshot(snapshotId);
    setSnapshots((prev) => prev.filter((s) => s.id !== snapshotId));
  }, []);

  // --- Phase 3: Comments & Tracked Changes Actions ---
  const handleStartCommentFromSelection = useCallback(() => {
    if (!editor) return;
    const { from, to, empty } = editor.state.selection;
    if (empty) {
      showNotice('Select text on the paper to attach a comment.');
      return;
    }
    const anchorText = editor.state.doc.textBetween(from, to, ' ').trim();
    if (!anchorText) return;
    setPendingComment({ from, to, anchorText });
    updatePrefs({ inspectorOpen: true, inspectorTab: 'comments' });
  }, [editor, showNotice, updatePrefs]);

  const handleSubmitNewComment = useCallback(
    (body: string) => {
      if (!editor || !pendingComment) return;
      const id = `cmt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
      editor
        .chain()
        .focus()
        .setTextSelection({ from: pendingComment.from, to: pendingComment.to })
        .setCommentMark(id)
        .run();

      const newComment: DocumentComment = {
        id,
        anchorText: pendingComment.anchorText.slice(0, 140),
        author: 'You',
        body,
        createdAt: new Date().toISOString(),
        resolved: false,
        replies: [],
      };
      const latestHtml = editor.getHTML();
      updateActiveDoc((doc) => ({
        ...doc,
        contentHtml: latestHtml,
        comments: [newComment, ...(doc.comments ?? [])],
      }));
      setPendingComment(null);
      setActiveCommentId(id);
      showNotice('Added comment thread.');
    },
    [editor, pendingComment, updateActiveDoc, showNotice]
  );

  const handleReplyComment = useCallback(
    (commentId: string, body: string) => {
      const reply = {
        id: `rep-${Date.now().toString(36)}`,
        author: 'You',
        body,
        createdAt: new Date().toISOString(),
      };
      updateActiveDoc((doc) => ({
        ...doc,
        comments: (doc.comments ?? []).map((c) =>
          c.id === commentId ? { ...c, replies: [...c.replies, reply] } : c
        ),
      }));
    },
    [updateActiveDoc]
  );

  const handleToggleResolveComment = useCallback(
    (commentId: string) => {
      updateActiveDoc((doc) => ({
        ...doc,
        comments: (doc.comments ?? []).map((c) =>
          c.id === commentId ? { ...c, resolved: !c.resolved } : c
        ),
      }));
    },
    [updateActiveDoc]
  );

  const handleDeleteComment = useCallback(
    (commentId: string) => {
      editor?.chain().unsetCommentMark(commentId).run();
      const latestHtml = editor?.getHTML();
      updateActiveDoc((doc) => ({
        ...doc,
        contentHtml: latestHtml ?? doc.contentHtml,
        comments: (doc.comments ?? []).filter((c) => c.id !== commentId),
      }));
      if (activeCommentId === commentId) setActiveCommentId(null);
    },
    [editor, updateActiveDoc, activeCommentId]
  );

  const handleJumpToComment = useCallback(
    (commentId: string) => {
      setActiveCommentId(commentId);
      updatePrefs({ inspectorOpen: true, inspectorTab: 'comments' });
      const el = document.querySelector(`[data-comment-id="${commentId}"]`) as HTMLElement | null;
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.setAttribute('data-active-comment', 'true');
        window.setTimeout(() => el.removeAttribute('data-active-comment'), 1800);
      }
    },
    [updatePrefs]
  );

  const handleAcceptChange = useCallback(
    (changeId: string) => {
      if (!editor) return;
      acceptTrackedChange(editor, changeId);
      setTrackedChanges(listTrackedChanges(editor));
      updateActiveDoc((d) => ({ ...d, contentHtml: editor.getHTML() }));
    },
    [editor, updateActiveDoc]
  );

  const handleRejectChange = useCallback(
    (changeId: string) => {
      if (!editor) return;
      rejectTrackedChange(editor, changeId);
      setTrackedChanges(listTrackedChanges(editor));
      updateActiveDoc((d) => ({ ...d, contentHtml: editor.getHTML() }));
    },
    [editor, updateActiveDoc]
  );

  const handleAcceptAllChanges = useCallback(() => {
    if (!editor) return;
    acceptAllTrackedChanges(editor);
    setTrackedChanges([]);
    updateActiveDoc((d) => ({ ...d, contentHtml: editor.getHTML() }));
    showNotice('Accepted all suggested changes.');
  }, [editor, updateActiveDoc, showNotice]);

  const handleRejectAllChanges = useCallback(() => {
    if (!editor) return;
    rejectAllTrackedChanges(editor);
    setTrackedChanges([]);
    updateActiveDoc((d) => ({ ...d, contentHtml: editor.getHTML() }));
    showNotice('Rejected all suggested changes.');
  }, [editor, updateActiveDoc, showNotice]);

  const handleJumpToChange = useCallback(
    (from: number, to: number) => {
      if (!editor) return;
      editor.chain().focus().setTextSelection({ from, to }).run();
    },
    [editor]
  );

  // --- Phase 3: Reusable Snippets Actions ---
  const handleSaveReusableSnippet = useCallback(
    async (name: string, category: string) => {
      if (!snippetDraftHtml) return;
      const now = new Date().toISOString();
      const snippet: ReusableSnippet = {
        id: `snip-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        name,
        category,
        contentHtml: sanitizeHtmlFragment(snippetDraftHtml),
        createdAt: now,
        updatedAt: now,
      };
      await saveSnippetToDb(snippet);
      setSnippets((prev) => [snippet, ...prev]);
      setSnippetDraftHtml(null);
      showNotice(`Saved reusable snippet "${name}".`);
    },
    [snippetDraftHtml, showNotice]
  );

  const handleInsertSnippet = useCallback(
    (snippet: ReusableSnippet) => {
      if (!editor || documentMode === 'viewing') return;
      editor.chain().focus().insertContent(sanitizeHtmlFragment(snippet.contentHtml)).run();
      showNotice(`Inserted snippet "${snippet.name}".`);
    },
    [editor, documentMode, showNotice]
  );

  const handleDeleteSnippet = useCallback(
    async (snippetId: string) => {
      await deleteSnippetFromDb(snippetId);
      setSnippets((prev) => prev.filter((s) => s.id !== snippetId));
      showNotice('Removed snippet.');
    },
    [showNotice]
  );

  // --- Phase 3: AI Markdown Insertion ---
  const handleAiInsertMarkdownFromPanel = useCallback(
    (markdown: string, mode: 'insert' | 'replace') => {
      if (!editor || documentMode === 'viewing') return;
      const parsed = parseMarkdownToHtml(markdown);
      const html = sanitizeHtmlFragment(parsed.contentHtml);
      if (mode === 'replace') {
        editor.commands.setContent(html, { emitUpdate: true });
        if (parsed.title && parsed.title !== 'Imported Document') {
          updateActiveDoc((d) => ({ ...d, title: parsed.title, contentHtml: editor.getHTML() }));
        }
        showNotice('Replaced document with Gemini draft.');
      } else {
        editor.chain().focus().insertContent(html).run();
        showNotice('Inserted Gemini draft into document.');
      }
    },
    [editor, documentMode, updateActiveDoc, showNotice]
  );

  const handleApplyAiSelectionMarkdown = useCallback(
    (
      markdown: string,
      mode: 'replaceSelection' | 'insertBelow',
      range?: { from: number; to: number }
    ) => {
      if (!editor || documentMode === 'viewing') return;
      const parsed = parseMarkdownToHtml(markdown);
      const html = sanitizeHtmlFragment(parsed.contentHtml);
      if (mode === 'replaceSelection' && range) {
        editor.chain().focus().insertContentAt({ from: range.from, to: range.to }, html).run();
        showNotice('Replaced selection with Gemini rewrite.');
      } else if (range) {
        editor.chain().focus().insertContentAt(range.to, html).run();
        showNotice('Inserted Gemini draft below selection.');
      } else {
        editor.chain().focus().insertContent(html).run();
      }
    },
    [editor, documentMode, showNotice]
  );

  // --- Phase 3: Local Folder Sync & .folio ZIP Backup ---
  const handleConnectLocalSync = useCallback(async () => {
    const handle = await pickLocalSyncDirectory();
    if (!handle) return;
    setLocalSyncHandle(handle);
    try {
      const { syncedCount } = await syncDocumentsToLocalFolder(handle, documents);
      setLocalSyncStatus(`Synced ${syncedCount} files to ${handle.name}`);
      showNotice(`Connected local sync folder "${handle.name}".`);
    } catch {
      setLocalSyncStatus('Failed to write to selected folder');
    }
  }, [documents, showNotice]);

  const handleSyncNowLocalFolder = useCallback(async () => {
    if (!localSyncHandle) return;
    try {
      const { syncedCount } = await syncDocumentsToLocalFolder(localSyncHandle, documents);
      setLocalSyncStatus(
        `Synced ${syncedCount} files · ${new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        })}`
      );
      showNotice(`Mirrored ${syncedCount} documents to "${localSyncHandle.name}".`);
    } catch {
      showNotice('Local folder sync failed. Please reconnect folder.');
    }
  }, [localSyncHandle, documents, showNotice]);

  const handleExportWorkspaceZip = useCallback(async () => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      const filename = await exportWorkspaceFolioZip({ documents, folders, snippets });
      showNotice(`Downloaded workspace backup ${filename}`);
    } catch {
      setFailure('Workspace backup failed. Check available storage and try again.');
    } finally {
      setIsExporting(false);
    }
  }, [isExporting, documents, folders, snippets, showNotice]);

  // Global Studio Keyboard Shortcuts: Ctrl+K, Ctrl+F/H, Ctrl+/, Ctrl+J, Ctrl+Alt+M, F11, Escape
  useEffect(() => {
    const handleGlobalKey = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return;
      if (e.key==='Escape' && !document.querySelector('[aria-modal=true]') && document.querySelector('[data-testid=mobile-drawer-backdrop]')) {
        updatePrefs({leftRailOpen:false,inspectorOpen:false});
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (editor && editor.isFocused && !editor.state.selection.empty) {
          openLinkPrompt();
        } else {
          setCommandPaletteOpen((open) => !open);
        }
      } else if (mod && (e.key.toLowerCase() === 'f' || e.key.toLowerCase() === 'h')) {
        e.preventDefault();
        setFindReplaceOpen(true);
      } else if (mod && e.key === '/') {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
      } else if (mod && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        if (editor && editor.isFocused && documentMode !== 'viewing') {
          setAiTriggerSignal((n) => n + 1);
        } else {
          updatePrefs({ inspectorOpen: true, inspectorTab: 'ai' });
        }
      } else if (mod && e.altKey && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        handleStartCommentFromSelection();
      } else if (e.key === 'F11') {
        e.preventDefault();
        setPrefs((prev) => ({ ...prev, zenMode: !prev.zenMode }));
      } else if (e.key === 'Escape') {
        const hasOpenModal =
          commandPaletteOpen ||
          shortcutsOpen ||
          templateModalOpen ||
          findReplaceOpen ||
          linkDialogOpen ||
          snippetDraftHtml !== null ||
          Boolean(document.querySelector('[role="dialog"]'));
        if (!hasOpenModal && prefs.zenMode) {
          e.preventDefault();
          setPrefs((prev) => ({ ...prev, zenMode: false }));
        }
      }
    };
    window.addEventListener('keydown', handleGlobalKey);
    return () => window.removeEventListener('keydown', handleGlobalKey);
  }, [
    editor,
    documentMode,
    openLinkPrompt,
    handleStartCommentFromSelection,
    updatePrefs,
    prefs.zenMode,
    commandPaletteOpen,
    shortcutsOpen,
    templateModalOpen,
    findReplaceOpen,
    linkDialogOpen,
    snippetDraftHtml,
  ]);

  // Document & Tab Actions
  const handleSelectDocument = useCallback((id: string) => {
    setPendingComment(null);
    setActiveCommentId(null);
    const compactNow = typeof window !== 'undefined' && window.innerWidth < 1200;
    setPrefs((prev) => {
      const tabs = prev.openTabIds.includes(id)
        ? prev.openTabIds
        : [...prev.openTabIds, id];
      return {
        ...prev,
        activeDocId: id,
        openTabIds: tabs,
        leftRailOpen: compactNow ? false : prev.leftRailOpen,
      };
    });
  }, []);

  const handleCloseTab = useCallback((id: string) => {
    setPrefs((prev) => {
      const nextTabs = prev.openTabIds.filter((t) => t !== id);
      if (nextTabs.length === 0) return prev;
      const nextActive =
        prev.activeDocId === id ? nextTabs[nextTabs.length - 1] : prev.activeDocId;
      return { ...prev, openTabIds: nextTabs, activeDocId: nextActive };
    });
  }, []);

  const handleSelectTemplate = useCallback(
    (template: DocumentTemplate) => {
      const created = instantiateTemplate(template);
      setDocuments((prev) => [created, ...prev]);
      setPrefs((prev) => ({
        ...prev,
        activeDocId: created.id,
        openTabIds: [...prev.openTabIds, created.id],
      }));
      if (window.innerWidth < 1200) updatePrefs({leftRailOpen:false,inspectorOpen:false});
      setTemplateModalOpen(false);
      showNotice(`Created "${created.title}" from ${template.name}.`);
    },
    [showNotice]
  );

  const handleToggleStar = (id: string) => {
    setDocuments((prev) =>
      prev.map((d) => (d.id === id ? { ...d, starred: !d.starred } : d))
    );
  };

  const handleDuplicateDocument = (id: string) => {
    const source = documents.find((d) => d.id === id);
    if (!source) return;
    const now = new Date().toISOString();
    const copy: StudioDocument = {
      ...source,
      id: `doc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      title: `${source.title || 'Untitled Document'} (Copy)`,
      createdAt: now,
      updatedAt: now,
      trashedAt: null,
      variables: { ...(source.variables ?? {}) },
      comments: [],
      settings: {
        ...source.settings,
        customMargins: { ...source.settings.customMargins },
        header: { ...source.settings.header },
        footer: { ...source.settings.footer },
        coverPage: { ...source.settings.coverPage },
        watermark: { ...source.settings.watermark },
      },
    };
    setDocuments((prev) => [copy, ...prev]);
    handleSelectDocument(copy.id);
    showNotice(`Duplicated "${source.title || 'Untitled Document'}".`);
  };

  const handleMoveToFolder = (docId: string, folderId: string | null) => {
    setDocuments((prev) =>
      prev.map((d) => (d.id === docId ? { ...d, folderId } : d))
    );
  };

  const handleTrashDocument = (id: string) => {
    const remainingLive = liveDocs.filter((d) => d.id !== id);
    if (remainingLive.length === 0) return;
    const target = documents.find((d) => d.id === id);
    setDocuments((prev) =>
      prev.map((d) => (d.id === id ? { ...d, trashedAt: new Date().toISOString() } : d))
    );
    setPrefs((prev) => {
      const nextTabs = prev.openTabIds.filter((t) => t !== id);
      const safeTabs = nextTabs.length > 0 ? nextTabs : [remainingLive[0].id];
      const nextActive = prev.activeDocId === id ? safeTabs[0] : prev.activeDocId;
      return { ...prev, openTabIds: safeTabs, activeDocId: nextActive };
    });
    if (target) {
      showNotice(`Moved "${target.title || 'Untitled Document'}" to Trash.`);
    }
  };

  const handleRestoreDocument = (id: string) => {
    const target = documents.find((d) => d.id === id);
    setDocuments((prev) =>
      prev.map((d) => (d.id === id ? { ...d, trashedAt: null } : d))
    );
    if (target) {
      showNotice(`Restored "${target.title || 'Untitled Document'}".`);
    }
  };

  const handlePermanentlyDelete = (id: string) => {
    setDocuments((prev) => prev.filter((d) => d.id !== id));
    showNotice('Deleted permanently.');
  };

  const handleEmptyTrash = () => {
    setDocuments((prev) => prev.filter((d) => !d.trashedAt));
    showNotice('Trash emptied.');
  };

  const handleCreateFolder = (name: string) => {
    const folder: DocumentFolder = {
      id: `fld-${Date.now().toString(36)}`,
      name,
      createdAt: new Date().toISOString(),
    };
    setFolders((prev) => [...prev, folder]);
  };

  const handleRenameFolder = (id: string, name: string) => {
    setFolders((prev) => prev.map((f) => (f.id === id ? { ...f, name } : f)));
  };

  const handleDeleteFolder = (id: string) => {
    setFolders((prev) => prev.filter((f) => f.id !== id));
    setDocuments((prev) =>
      prev.map((d) => (d.folderId === id ? { ...d, folderId: null } : d))
    );
  };

  // Unified Importer: .docx (mammoth), .folio ZIP (jszip), .folio.json, .html, .md, .txt
  const handleImportFile = useCallback(
    async (file: File) => {
      const lower = file.name.toLowerCase();
      try {
        // 1. Portable .folio ZIP workspace bundle
        if (lower.endsWith('.folio') || lower.endsWith('.zip')) {
          const imported = await importWorkspaceFolioZip(file);
          if (imported.documents.length > 0) {
            setDocuments((prev) => {
              const existingIds = new Set(prev.map((d) => d.id));
              const fresh = imported.documents.filter((d) => !existingIds.has(d.id));
              const merged = prev.map((d) => imported.documents.find((n) => n.id === d.id) ?? d);
              return [...fresh, ...merged];
            });
            handleSelectDocument(imported.documents[0].id);
          }
          if (imported.folders.length > 0) {
            setFolders((prev) => {
              const ids = new Set(prev.map((f) => f.id));
              return [...prev, ...imported.folders.filter((f) => !ids.has(f.id))];
            });
          }
          if (imported.snippets.length > 0) {
            setSnippets((prev) => {
              const ids = new Set(prev.map((s) => s.id));
              return [...imported.snippets.filter((s) => !ids.has(s.id)), ...prev];
            });
          }
          showNotice(
            `Restored ${imported.documents.length} docs, ${imported.snippets.length} snippets & ${imported.mediaCount} images from "${file.name}".`
          );
          return;
        }

        // 2. Microsoft Word .docx import (lazy-loaded mammoth)
        if (lower.endsWith('.docx')) {
          const docxResult = await importDocxFile(file);
          const now = new Date().toISOString();
          const importedDoc: StudioDocument = {
            id: `doc-${Date.now().toString(36)}`,
            title: docxResult.title,
            subtitle: `Imported from ${file.name}`,
            category: 'Word Import',
            folderId: null,
            starred: false,
            trashedAt: null,
            createdAt: now,
            updatedAt: now,
            variables: {},
            comments: [],
            settings: {
              ...DEFAULT_PAGE_SETTINGS,
              customMargins: { ...DEFAULT_PAGE_SETTINGS.customMargins },
              header: { left: '', center: '', right: '' },
              footer: { left: '', center: '', right: '' },
              coverPage: { ...DEFAULT_PAGE_SETTINGS.coverPage },
              watermark: { ...DEFAULT_PAGE_SETTINGS.watermark },
            },
            contentHtml: docxResult.contentHtml,
          };
          setDocuments((prev) => [importedDoc, ...prev]);
          handleSelectDocument(importedDoc.id);
          showNotice(`Imported Word document "${file.name}".`);
          return;
        }

        // 3. Single JSON / .folio.json document import
        const text = await file.text();
        if (lower.endsWith('.json')) {
          const parsed = JSON.parse(text) as Record<string, unknown>;
          const migrated = migrateLegacyDocument({
            ...parsed,
            id: `doc-${Date.now().toString(36)}`,
          });
          migrated.contentHtml = sanitizeHtmlFragment(migrated.contentHtml);
          setDocuments((prev) => [migrated, ...prev]);
          handleSelectDocument(migrated.id);
          showNotice(`Imported JSON document "${migrated.title}".`);
          return;
        }

        // 4. HTML, Markdown, or Plain Text import
        const now = new Date().toISOString();
        const isHtml = /\.html?$/i.test(file.name);
        let title = file.name.replace(/\.(md|markdown|txt|html?)$/i, '') || 'Imported Document';
        let subtitle = '';
        let contentHtml = '<p></p>';

        if (isHtml) {
          const parser = new DOMParser();
          const parsed = parser.parseFromString(text, 'text/html');
          const parsedTitle = parsed.querySelector('title')?.textContent?.trim();
          if (parsedTitle) title = parsedTitle;
          contentHtml = sanitizeHtmlFragment(parsed.body.innerHTML || '<p></p>');
        } else {
          const parsed = parseMarkdownToHtml(text);
          if (parsed.title !== 'Imported Document') title = parsed.title;
          subtitle = parsed.subtitle;
          contentHtml = parsed.contentHtml;
        }

        const importedDoc: StudioDocument = {
          id: `doc-${Date.now().toString(36)}`,
          title,
          subtitle,
          category: 'Imported',
          folderId: null,
          starred: false,
          trashedAt: null,
          createdAt: now,
          updatedAt: now,
          variables: {},
          comments: [],
          settings: {
            ...DEFAULT_PAGE_SETTINGS,
            customMargins: { ...DEFAULT_PAGE_SETTINGS.customMargins },
            header: { left: '', center: '', right: '' },
            footer: { left: '', center: '', right: '' },
            coverPage: { ...DEFAULT_PAGE_SETTINGS.coverPage },
            watermark: { ...DEFAULT_PAGE_SETTINGS.watermark },
          },
          contentHtml,
        };

        setDocuments((prev) => [importedDoc, ...prev]);
        handleSelectDocument(importedDoc.id);
        showNotice(`Imported "${file.name}".`);
      } catch {
        showNotice(`Could not import "${file.name}". Please check the file format.`);
      }
    },
    [handleSelectDocument, showNotice]
  );

  const handleUpdateSettings = (patch: Partial<PageSettings>) => {
    updateActiveDoc((doc) => ({
      ...doc,
      settings: { ...doc.settings, ...patch },
    }));
  };

  const handleUpdateVariables = (variables: Record<string, string>) => {
    updateActiveDoc((doc) => ({ ...doc, variables }));
  };

  const handleInsertToken = useCallback(
    (token: string) => {
      if (!editor || documentMode === 'viewing') return;
      editor.chain().focus().insertContent(token).run();
      showNotice(`Inserted ${token}`);
    },
    [editor, documentMode, showNotice]
  );

  const handleExport = useCallback(
    async (format: ExportFormat) => {
      if (isExporting || !activeDoc) return;
      setIsExporting(true);
      try {
        const filename = await exportDocument(activeDoc, format);
        showNotice(`Downloaded ${filename}`);
      } catch (error) {
        setFailure('Could not export '+format.toUpperCase()+'. '+(error instanceof Error ? error.message : 'Please try again.'));
      } finally {
        setIsExporting(false);
      }
    },
    [isExporting, activeDoc, showNotice]
  );

  const handlePrintVectorPdf = useCallback(() => {
    if (!activeDoc) return;
    void printVectorPdf(activeDoc).catch(()=>setFailure('Could not prepare the print view. Please try again.'));
  }, [activeDoc]);

  const handleJumpToHeading = useCallback(
    (headingIndex: number) => {
      if (typeof window !== 'undefined' && window.innerWidth < 1200) {
        updatePrefs({ leftRailOpen: false });
      }
      if (prefs.viewMode === 'preview') {
        const headings = document.querySelectorAll(
          '[data-testid="preview-pages"] h1, [data-testid="preview-pages"] h2, [data-testid="preview-pages"] h3'
        );
        headings[headingIndex]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
      const editorHeadings = document.querySelectorAll(
        '.folio-prose h1, .folio-prose h2, .folio-prose h3'
      );
      const target = editorHeadings[headingIndex];
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    },
    [prefs.viewMode, updatePrefs]
  );

  const handleJumpToPage = useCallback(
    (pageIndex: number) => {
      if (window.innerWidth < 1200) updatePrefs({leftRailOpen:false});
      setCurrentPage(pageIndex + 1);
      if (prefs.viewMode === 'write') {
        handleViewModeChange('preview');
        window.setTimeout(() => {
          document.getElementById(`preview-page-${pageIndex}`)?.scrollIntoView({
            behavior: 'smooth',
            block: 'start',
          });
        }, 80);
      } else {
        document.getElementById(`preview-page-${pageIndex}`)?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
      }
    },
    [prefs.viewMode, handleViewModeChange]
  );

  const handlePaletteAction = useCallback(
    (action: PaletteAction) => {
      if (action === 'exportPdf') void handleExport('pdf');
      else if (action === 'exportDocx') void handleExport('docx');
      else if (action === 'exportPng') void handleExport('png');
      else if (action === 'exportFolioZip') void handleExportWorkspaceZip();
      else if (action === 'printPdf') handlePrintVectorPdf();
      else if (action === 'saveCheckpoint') {
        void handleSaveCheckpoint(
          `Checkpoint ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
        );
        updatePrefs({ inspectorOpen: true, inspectorTab: 'history' });
      } else if (action === 'openHistory') {
        updatePrefs({ inspectorOpen: true, inspectorTab: 'history' });
      } else if (action === 'openComments') {
        updatePrefs({ inspectorOpen: true, inspectorTab: 'comments' });
      } else if (action === 'openAiCopilot') {
        updatePrefs({ inspectorOpen: true, inspectorTab: 'ai' });
      } else if (action === 'openShortcuts') {
        setShortcutsOpen(true);
      } else if (action === 'toggleTheme') {
        updatePrefs({ theme: prefs.theme === 'dark' ? 'light' : 'dark' });
      } else if (action === 'toggleZen') {
        updatePrefs({ zenMode: !prefs.zenMode });
      } else if (action === 'toggleRuler') {
        updatePrefs({ showRuler: !prefs.showRuler });
      } else if (action === 'toggleCoverPage' && activeDoc) {
        handleUpdateSettings({
          coverPage: {
            ...activeDoc.settings.coverPage,
            enabled: !activeDoc.settings.coverPage?.enabled,
          },
        });
      } else if (action === 'findReplace') {
        setFindReplaceOpen(true);
      } else if (action === 'insertTable') {
        if (editor) insertTableAtTopLevel(editor, { rows: 3, cols: 3, withHeaderRow: true });
      } else if (action === 'insertPageBreak') {
        editor?.chain().focus().insertPageBreak().run();
      } else if (action === 'insertImage') {
        triggerImageUpload();
      } else if (action === 'insertColumns2') {
        editor?.chain().focus().insertColumns('2-equal').run();
      } else if (action === 'insertColumns3') {
        editor?.chain().focus().insertColumns('3-equal').run();
      } else if (action === 'insertCallout') {
        editor?.chain().focus().insertCallout('info').run();
      } else if (action === 'insertCode') {
        editor?.chain().focus().insertSmartCodeBlock('typescript').run();
      } else if (action === 'insertMath') {
        editor?.chain().focus().insertMathBlock().run();
      } else if (action === 'insertDiagram') {
        editor?.chain().focus().insertMermaidDiagram().run();
      } else if (action === 'insertChart') {
        editor?.chain().focus().insertChartBlock('bar').run();
      } else if (action === 'insertSignature') {
        editor?.chain().focus().insertSignatureBlock().run();
      } else if (action === 'insertToc') {
        editor?.chain().focus().insertTocBlock().run();
      }
    },
    [
      activeDoc,
      editor,
      handleExport,
      handleExportWorkspaceZip,
      handlePrintVectorPdf,
      handleSaveCheckpoint,
      prefs.showRuler,
      prefs.theme,
      prefs.zenMode,
      triggerImageUpload,
      updatePrefs,
    ]
  );

  const stats = useMemo(
    () =>
      activeDoc
        ? computeStatsFromHtml(
            activeDoc.title,
            activeDoc.subtitle,
            activeDoc.contentHtml,
            activeDoc.settings
          )
        : { words: 0, characters: 0, estimatedPages: 1, readingMinutes: 1 },
    [activeDoc]
  );

  const totalPagesWithCover =
    stats.estimatedPages + (activeDoc?.settings.coverPage?.enabled ? 1 : 0);

  const outline = useMemo(
    () => (activeDoc ? extractOutlineFromHtml(activeDoc.contentHtml) : []),
    [activeDoc?.contentHtml]
  );

  const inspect = (inspectorTab:RightInspectorTab) => updatePrefs({ inspectorOpen:true, inspectorTab });
  const closeDrawers = () => updatePrefs({leftRailOpen:false, inspectorOpen:false});
  if (!bootstrapped || !activeDoc) return <div className="grid h-dvh place-items-center" role="status">Opening Folio Press…</div>;

  return (
    <div className="studio flex h-dvh flex-col overflow-hidden bg-[#ECEEF2] text-[#111827] dark:bg-[#0F1115] dark:text-[#F1F5F9]">
      {/* Hidden PC Image Picker for Smart Images */}
      <input
        ref={imageFileInputRef}
        type="file"
        accept="image/*"
        multiple
        data-testid="smart-image-file-input"
        onChange={handleImageFilePicked}
        className="hidden"
      />

      {/* Zone 1: Studio header + Multi-Document Tabs + 3-Way Collaboration Mode */}
      {!prefs.zenMode && (
        <TopBar
          saveState={saveState}
          onCopilot={()=>inspect('ai')}
          openTabs={openTabs}
          activeDocId={activeDoc.id}
          onSelectTab={handleSelectDocument}
          onCloseTab={handleCloseTab}
          onOpenTemplates={() => setTemplateModalOpen(true)}
          onOpenCommandPalette={() => setCommandPaletteOpen(true)}
          onOpenShortcuts={() => setShortcutsOpen(true)}
          documentMode={documentMode}
          onDocumentModeChange={(mode) => updatePrefs({ documentMode: mode })}
          viewMode={prefs.viewMode}
          onViewModeChange={handleViewModeChange}
          theme={prefs.theme}
          onToggleTheme={() =>
            updatePrefs({ theme: prefs.theme === 'dark' ? 'light' : 'dark' })
          }
          leftRailOpen={prefs.leftRailOpen}
          onToggleLeftRail={handleToggleLeftRail}
          inspectorOpen={prefs.inspectorOpen}
          onToggleInspector={handleToggleInspector}
          zenMode={prefs.zenMode}
          onToggleZenMode={() => updatePrefs({ zenMode: !prefs.zenMode })}
          onExport={handleExport}
          onExportWorkspaceZip={handleExportWorkspaceZip}
          onPrintVectorPdf={handlePrintVectorPdf}
          isExporting={isExporting}
          pendingSuggestionsCount={trackedChanges.length}
        />
      )}

      {/* Subtle Floating Exit Pill in Zen Focus Mode */}
      {prefs.zenMode && (
        <button
          type="button"
          data-testid="exit-zen-btn"
          onClick={() => updatePrefs({ zenMode: false })}
          className="no-print fixed right-4 top-3 z-50 inline-flex items-center gap-1.5 rounded-md border border-[#E2E6EC] bg-white/90 px-2.5 py-1 text-[11px] font-semibold text-[#475569] shadow-sm backdrop-blur-xs transition-colors hover:border-[#2563EB] hover:text-[#111827] dark:border-[#2A303C] dark:bg-[#1E222B]/90 dark:text-[#CBD5E1] dark:hover:text-[#F1F5F9]"
        >
          <span>Exit Focus</span>
          <kbd className="rounded bg-[#ECEEF2] px-1 py-0.5 font-mono text-[9.5px] text-[#64748B] dark:bg-[#0F1115] dark:text-[#94A3B8]">
            Esc
          </kbd>
        </button>
      )}

      {/* Zone 2: Formatting Ribbon + Contextual Smart Table Bar */}
      {!prefs.zenMode && prefs.viewMode !== 'preview' && documentMode !== 'viewing' && (
        <>
          <FormattingRibbon
            editor={editor}
            settings={activeDoc.settings}
            onInspect={inspect}
            onAddComment={handleStartCommentFromSelection}
            suggesting={documentMode==='suggesting'}
            onTrack={()=>updatePrefs({documentMode:documentMode==='suggesting'?'editing':'suggesting'})}
            onFocus={()=>updatePrefs({zenMode:true})}
            onPreview={()=>handleViewModeChange('preview')}
            onCompare={()=>handleViewModeChange('compare')}
            onTheme={()=>updatePrefs({theme:prefs.theme==='dark'?'light':'dark'})}
            dark={prefs.theme==='dark'}
            showRuler={isMobileViewport ? mobileRuler : prefs.showRuler ?? true}
            onToggleRuler={() => isMobileViewport ? setMobileRuler(!mobileRuler) : updatePrefs({ showRuler: !(prefs.showRuler ?? true) })}
            onUpdateSettings={handleUpdateSettings}
            onOpenFindReplace={() => setFindReplaceOpen(true)}
            onOpenLinkPrompt={openLinkPrompt}
            onTriggerImageUpload={triggerImageUpload}
          />
          <TableContextBar editor={editor} />
        </>
      )}

      {/* Zones 3 & 4: Collapsible Left Rail + Center Paginated Canvas + Collapsible Right Inspector */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Mobile/Tablet Drawer Backdrop */}
        {!prefs.zenMode && isCompactViewport && (prefs.leftRailOpen || prefs.inspectorOpen) && (
          <button
            type="button"
            aria-label="Close sidebar overlay"
            data-testid="mobile-drawer-backdrop"
            onClick={() => updatePrefs({ leftRailOpen: false, inspectorOpen: false })}
            className="no-print fixed inset-0 z-40 bg-black/45"
          />
        )}

        {!prefs.zenMode && (
          <LeftRail
            open={prefs.leftRailOpen}
            onClose={closeDrawers}
            activeTab={prefs.leftRailTab}
            onTabChange={(leftRailTab) => updatePrefs({ leftRailTab })}
            documents={documents}
            folders={folders}
            snippets={snippets}
            activeDocId={activeDoc.id}
            outline={outline}
            pageCount={totalPagesWithCover}
            onSelectDocument={handleSelectDocument}
            onOpenTemplates={() => setTemplateModalOpen(true)}
            onImportFile={file=>{
              if (/\.(folio|zip)$/i.test(file.name)) {
                confirmAction({message:'Restore this backup? Documents with matching IDs will be replaced.',run:()=>handleImportFile(file)});
              } else void handleImportFile(file);
            }}
            onExportWorkspaceZip={handleExportWorkspaceZip}
            onInsertSnippet={(snip) => {
              handleInsertSnippet(snip);
              if (isCompactViewport) updatePrefs({ leftRailOpen: false });
            }}
            onDeleteSnippet={(id)=>confirmAction({message:"Delete this reusable snippet?",run:()=>handleDeleteSnippet(id)})}
            onToggleStar={handleToggleStar}
            onDuplicateDocument={handleDuplicateDocument}
            onMoveToFolder={handleMoveToFolder}
            onTrashDocument={handleTrashDocument}
            onRestoreDocument={handleRestoreDocument}
            onPermanentlyDelete={(id)=>confirmAction({message:"Permanently delete this document? This cannot be undone.",run:()=>handlePermanentlyDelete(id)})}
            onEmptyTrash={()=>confirmAction({message:"Permanently delete every document in the trash? This cannot be undone.",run:()=>handleEmptyTrash()})}
            onCreateFolder={handleCreateFolder}
            onRenameFolder={handleRenameFolder}
            onDeleteFolder={(id)=>confirmAction({message:"Delete this folder? Its documents will remain in All Documents.",run:()=>handleDeleteFolder(id)})}
            onJumpToHeading={handleJumpToHeading}
            onJumpToPage={handleJumpToPage}
            localSyncSupported={localSyncSupported}
            localSyncFolderName={localSyncHandle?.name ?? null}
            localSyncStatus={localSyncStatus}
            onConnectLocalSync={handleConnectLocalSync}
            onSyncNowLocalFolder={handleSyncNowLocalFolder}
          />
        )}

        {/* Center Paginated Canvas */}
        <main className="relative flex min-w-0 flex-1 flex-col overflow-hidden bg-[#ECEEF2] dark:bg-[#0F1115]">
          <FindReplaceBar
            open={findReplaceOpen}
            editor={editor}
            onClose={() => setFindReplaceOpen(false)}
          />

          {prefs.viewMode === 'write' && (
            <div className="studio-scroll h-full w-full overflow-auto">
              <div className="min-h-full" style={isMobileViewport && phoneZoom !== 1 ? {width:'100vw',zoom:phoneZoom}:undefined}>
              <div
                className={`flex min-h-full flex-col ${
                  isMobileViewport || prefs.fitWidth ? 'min-w-0 w-full' : 'min-w-fit'
                }`}
              >
                {(isMobileViewport ? mobileRuler : prefs.showRuler ?? true) && !prefs.zenMode && (
                  <MarginRuler
                    settings={activeDoc.settings}
                    zoom={prefs.zoom}
                    fitWidth={prefs.fitWidth}
                    unit={prefs.rulerUnit ?? 'mm'}
                    onToggleUnit={() =>
                      updatePrefs({ rulerUnit: (prefs.rulerUnit ?? 'mm') === 'mm' ? 'in' : 'mm' })
                    }
                    onUpdateSettings={handleUpdateSettings}
                  />
                )}
                <PaperEditor
                  doc={activeDoc}
                  editor={editor}
                  theme={prefs.theme}
                  darkPaperMode={prefs.darkPaperMode}
                  documentMode={documentMode}
                  onDocumentModeChange={(mode) => updatePrefs({ documentMode: mode })}
                  zoom={isMobileViewport ? 1 : prefs.zoom}
                  fitWidth={prefs.fitWidth || isMobileViewport}
                  isMobile={isMobileViewport}
                  totalPages={totalPagesWithCover}
                  snippets={snippets}
                  aiStatus={aiStatus}
                  aiTriggerSignal={aiTriggerSignal}
                  onUpdateTitle={(title) => updateActiveDoc((d) => ({ ...d, title }))}
                  onUpdateSubtitle={(subtitle) => updateActiveDoc((d) => ({ ...d, subtitle }))}
                  onOpenLinkPrompt={openLinkPrompt}
                  onTriggerImageUpload={triggerImageUpload}
                  onStartCommentFromSelection={handleStartCommentFromSelection}
                  onClickCommentAnchor={handleJumpToComment}
                  onRequestSaveSnippet={(html) => setSnippetDraftHtml(html)}
                  onInsertSnippet={handleInsertSnippet}
                  onApplyAiMarkdown={handleApplyAiSelectionMarkdown}
                  onNotify={showNotice}
                />
              </div>
              </div>
            </div>
          )}

          {prefs.viewMode === 'preview' && (
            <div className="studio-scroll h-full w-full overflow-auto">
              <div className="min-h-full" style={isMobileViewport && phoneZoom !== 1 ? {width:'100vw',zoom:phoneZoom}:undefined}>
              <DocumentPreview
                doc={activeDoc}
                theme={prefs.theme}
                darkPaperMode={prefs.darkPaperMode}
                zoom={isMobileViewport ? 1 : prefs.zoom}
                fitWidth={prefs.fitWidth || isMobileViewport}
                isMobile={isMobileViewport}
                onPrintVectorPdf={handlePrintVectorPdf}
              />
              </div>
            </div>
          )}

          {prefs.viewMode === 'compare' && (
            <div className="grid h-full w-full grid-cols-1 grid-rows-2 md:grid-rows-1 md:grid-cols-2 divide-[#E2E6EC] lg:grid-cols-2 lg:divide-x dark:divide-[#2A303C]">
              <div className="studio-scroll h-full min-w-0 overflow-auto">
                <PaperEditor
                  doc={activeDoc}
                  editor={editor}
                  theme={prefs.theme}
                  darkPaperMode={prefs.darkPaperMode}
                  documentMode={documentMode}
                  onDocumentModeChange={(mode) => updatePrefs({ documentMode: mode })}
                  zoom={1}
                  fitWidth={true}
                  compact
                  isMobile={isMobileViewport}
                  totalPages={totalPagesWithCover}
                  snippets={snippets}
                  aiStatus={aiStatus}
                  aiTriggerSignal={aiTriggerSignal}
                  onUpdateTitle={(title) => updateActiveDoc((d) => ({ ...d, title }))}
                  onUpdateSubtitle={(subtitle) => updateActiveDoc((d) => ({ ...d, subtitle }))}
                  onOpenLinkPrompt={openLinkPrompt}
                  onTriggerImageUpload={triggerImageUpload}
                  onStartCommentFromSelection={handleStartCommentFromSelection}
                  onClickCommentAnchor={handleJumpToComment}
                  onRequestSaveSnippet={(html) => setSnippetDraftHtml(html)}
                  onInsertSnippet={handleInsertSnippet}
                  onApplyAiMarkdown={handleApplyAiSelectionMarkdown}
                  onNotify={showNotice}
                />
              </div>
              <div className="studio-scroll h-full min-w-0 overflow-auto bg-[#E4E7ED] lg:block dark:bg-[#0B0D11]">
                <DocumentPreview
                  doc={activeDoc}
                  theme={prefs.theme}
                  darkPaperMode={prefs.darkPaperMode}
                  zoom={1}
                  fitWidth={true}
                  onPrintVectorPdf={handlePrintVectorPdf}
                  compact
                />
              </div>
            </div>
          )}
        </main>

        {/* Right Collapsible 5-Tab Inspector */}
        {!prefs.zenMode && (
          <RightInspector
            open={prefs.inspectorOpen}
            onClose={closeDrawers}
            activeTab={prefs.inspectorTab ?? 'design'}
            onTabChange={(inspectorTab) => updatePrefs({ inspectorTab })}
            doc={activeDoc}
            settings={activeDoc.settings}
            variables={activeDoc.variables ?? {}}
            onUpdateSettings={handleUpdateSettings}
            onUpdateVariables={handleUpdateVariables}
            onInsertToken={handleInsertToken}
            theme={prefs.theme}
            darkPaperMode={prefs.darkPaperMode}
            onDarkPaperModeChange={(darkPaperMode) => updatePrefs({ darkPaperMode })}
            snapshots={snapshots}
            onSaveCheckpoint={handleSaveCheckpoint}
            onRestoreSnapshot={(snapshot)=>confirmAction({message:"Restore this version? Your current work will be saved as a checkpoint.",run:()=>handleRestoreSnapshot(snapshot)})}
            onDeleteSnapshot={(id)=>confirmAction({message:"Delete this checkpoint permanently?",run:()=>handleDeleteSnapshot(id)})}
            trackedChanges={trackedChanges}
            activeCommentId={activeCommentId}
            pendingCommentAnchor={pendingComment?.anchorText ?? null}
            onSubmitNewComment={handleSubmitNewComment}
            onCancelPendingComment={() => setPendingComment(null)}
            onReplyComment={handleReplyComment}
            onToggleResolveComment={handleToggleResolveComment}
            onDeleteComment={(id)=>confirmAction({message:"Delete this comment and its replies?",run:()=>handleDeleteComment(id)})}
            onJumpToComment={handleJumpToComment}
            onAcceptChange={handleAcceptChange}
            onRejectChange={handleRejectChange}
            onAcceptAllChanges={()=>confirmAction({message:"Accept all pending suggestions?",run:()=>handleAcceptAllChanges()})}
            onRejectAllChanges={()=>confirmAction({message:"Reject all pending suggestions?",run:()=>handleRejectAllChanges()})}
            onJumpToChange={handleJumpToChange}
            aiStatus={aiStatus}
            readOnly={documentMode==='viewing'}
            onAiInsertMarkdown={handleAiInsertMarkdownFromPanel}
          />
        )}
      </div>

      {/* Zone 5: Status Bar */}
      <StatusBar
        words={stats.words}
        characters={stats.characters}
        selectionWords={selectionWords}
        readingMinutes={stats.readingMinutes}
        currentPage={Math.min(currentPage, totalPagesWithCover)}
        totalPages={totalPagesWithCover}
        settings={activeDoc.settings}
        saveState={saveState}
        notice={isExporting ? 'Preparing download…' : notice}
        zoom={isMobileViewport ? phoneZoom : prefs.zoom}
        fitWidth={isMobileViewport ? phoneZoom === 1 : prefs.fitWidth}
        onZoomChange={(zoom) => isMobileViewport ? setPhoneZoom(zoom) : updatePrefs({ zoom, fitWidth: false })}
        onToggleFitWidth={() => isMobileViewport ? setPhoneZoom(1) : updatePrefs({ fitWidth: !prefs.fitWidth })}
        zenMode={prefs.zenMode}
        onToggleZenMode={() => updatePrefs({ zenMode: !prefs.zenMode })}
      />

      {confirmation && <StudioDialog title="Confirm action" onClose={()=>confirmAction(null)}>
        <p className="dialog-copy">{confirmation.message}</p>
        <div className="dialog-actions">
          <button data-initial-focus onClick={()=>confirmAction(null)}>Cancel</button>
          <button className="danger" onClick={()=>{confirmation.run(); confirmAction(null);}}>Confirm</button>
        </div>
      </StudioDialog>}
      {failure && <StudioDialog title="Export failed" onClose={()=>setFailure(null)}>
        <p role="alert" className="dialog-copy">{failure}</p>
        <div className="dialog-actions"><button onClick={()=>setFailure(null)}>Dismiss</button></div>
      </StudioDialog>}
      {/* Modals & Power Overlays */}
      <TemplateModal
        open={templateModalOpen}
        onClose={() => setTemplateModalOpen(false)}
        onSelectTemplate={handleSelectTemplate}
      />

      <CommandPalette
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        documents={documents}
        snippets={snippets}
        outline={outline}
        theme={prefs.theme}
        onSelectDocument={handleSelectDocument}
        onSelectTemplate={handleSelectTemplate}
        onInsertSnippet={handleInsertSnippet}
        onJumpToHeading={handleJumpToHeading}
        onRunAction={handlePaletteAction}
      />

      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

      <SnippetSaveModal
        open={snippetDraftHtml !== null}
        previewHtml={snippetDraftHtml ?? ''}
        onClose={() => setSnippetDraftHtml(null)}
        onSave={handleSaveReusableSnippet}
      />

      {/* Accessible Inline Link Dialog (No window.prompt) */}
      {linkDialogOpen && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center p-4">
          <button
            type="button"
            aria-label="Close link dialog"
            onClick={() => setLinkDialogOpen(false)}
            className="fixed inset-0 bg-black/40"
          />
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="link-dialog-title"
            onSubmit={(e) => {
              e.preventDefault();
              applyLinkUrl();
            }}
            className="relative z-10 w-full max-w-sm rounded-xl border border-[#E2E6EC] bg-white p-4 shadow-2xl dark:border-[#2A303C] dark:bg-[#1E222B]"
          >
            <div className="flex items-center justify-between">
              <h2
                id="link-dialog-title"
                className="text-sm font-semibold text-[#111827] dark:text-[#F1F5F9]"
              >
                Insert or Edit Link
              </h2>
              <button
                type="button"
                onClick={() => setLinkDialogOpen(false)}
                aria-label="Close"
                className="rounded p-1 text-[#64748B] hover:bg-[#F1F5F9] dark:text-[#94A3B8] dark:hover:bg-[#2A303C]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <label
              htmlFor="folio-link-url"
              className="mt-3 block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]"
            >
              Destination URL (leave blank to remove link)
            </label>
            <input
              id="folio-link-url"
              type="text"
              autoFocus
              value={linkUrlInput}
              onChange={(e) => setLinkUrlInput(e.target.value)}
              placeholder="https://example.com"
              className="mt-1.5 w-full rounded-md border border-[#E2E6EC] bg-[#F8F9FB] px-3 py-2 text-xs text-[#111827] focus:border-[#2563EB] focus:bg-white focus:outline-none dark:border-[#2A303C] dark:bg-[#161920] dark:text-[#F1F5F9]"
            />
            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setLinkDialogOpen(false)}
                className="rounded-md border border-[#E2E6EC] px-3 py-1.5 text-xs font-medium text-[#475569] hover:bg-[#F8F9FB] dark:border-[#2A303C] dark:text-[#94A3B8] dark:hover:bg-[#2A303C]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-md bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
              >
                Apply Link
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
