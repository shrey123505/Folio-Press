import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EditorContent, type Editor } from '@tiptap/react';
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  BarChart3,
  Bold,
  Bookmark,
  BookmarkPlus,
  CheckSquare,
  Code,
  Code2,
  Columns2,
  Columns3,
  Copy,
  Eraser,
  GitBranch,
  GitCompareArrows,
  GripVertical,
  Heading1,
  Heading2,
  Heading3,
  Highlighter,
  Image as ImageIcon,
  Info,
  Italic,
  Link2,
  List,
  ListOrdered,
  ListTree,
  Loader2,
  Lock,
  MessageSquarePlus,
  Minus,
  MoreHorizontal,
  Palette,
  PenTool,
  Pilcrow,
  Quote,
  Replace,
  Scissors,
  Send,
  SeparatorHorizontal,
  Sigma,
  Sparkles,
  Strikethrough,
  Table2,
  Trash2,
  Underline,
  X,
} from 'lucide-react';
import { insertTableAtTopLevel } from '../editor/blockInsert';
import { insertImageFileIntoEditor } from '../editor/nodes/SmartImageNode';
import type {
  DarkPaperMode,
  DocumentMode,
  ReusableSnippet,
  StudioDocument,
  ThemeMode,
} from '../types/document';
import {
  requestAiAssist,
  type AiAssistAction,
  type AiStatusResponse,
} from '../utils/aiClient';
import {
  composeRunningFooterZones,
  getPaperDimensionsMm,
  resolveMarginsMm,
  resolvePaperAccentHex,
  resolveWatermarkImage,
  resolveWatermarkText,
} from '../utils/documentEngine';
import { buildDocVariableContext, resolveSmartVariables } from '../utils/smartVariables';
import { CoverPageView } from './CoverPageView';

interface PaperEditorProps {
  doc: StudioDocument;
  editor: Editor | null;
  theme: ThemeMode;
  darkPaperMode: DarkPaperMode;
  documentMode: DocumentMode;
  onDocumentModeChange: (mode: DocumentMode) => void;
  zoom: number;
  fitWidth: boolean;
  totalPages: number;
  snippets: ReusableSnippet[];
  aiStatus: AiStatusResponse;
  aiTriggerSignal: number;
  onUpdateTitle: (title: string) => void;
  onUpdateSubtitle: (subtitle: string) => void;
  onOpenLinkPrompt: () => void;
  onTriggerImageUpload: () => void;
  onStartCommentFromSelection: () => void;
  onClickCommentAnchor: (commentId: string) => void;
  onRequestSaveSnippet: (html: string) => void;
  onInsertSnippet: (snippet: ReusableSnippet) => void;
  onApplyAiMarkdown: (
    markdown: string,
    mode: 'replaceSelection' | 'insertBelow',
    range?: { from: number; to: number }
  ) => void;
  onNotify?: (message: string) => void;
  compact?: boolean;
  isMobile?: boolean;
}

interface SlashCommandItem {
  id: string;
  label: string;
  description: string;
  keywords: string;
  icon: typeof Pilcrow;
  action: (
    editor: Editor,
    helpers: {
      onTriggerImageUpload: () => void;
      openInlineAi: () => void;
    }
  ) => void;
}

const BASE_SLASH_COMMANDS: SlashCommandItem[] = [
  {
    id: 'ai',
    label: 'Ask Gemini AI',
    description: 'Draft a paragraph, table, or checklist inline',
    keywords: 'ai gemini copilot write draft generate assist',
    icon: Sparkles,
    action: (_ed, helpers) => helpers.openInlineAi(),
  },
  {
    id: 'h1',
    label: 'Heading 1',
    description: 'Large document section title',
    keywords: 'h1 title heading large',
    icon: Heading1,
    action: (ed) => ed.chain().focus().setHeading({ level: 1 }).run(),
  },
  {
    id: 'h2',
    label: 'Heading 2',
    description: 'Primary section heading',
    keywords: 'h2 heading section',
    icon: Heading2,
    action: (ed) => ed.chain().focus().setHeading({ level: 2 }).run(),
  },
  {
    id: 'h3',
    label: 'Heading 3',
    description: 'Compact subsection heading',
    keywords: 'h3 subheading',
    icon: Heading3,
    action: (ed) => ed.chain().focus().setHeading({ level: 3 }).run(),
  },
  {
    id: 'paragraph',
    label: 'Paragraph',
    description: 'Plain body text block',
    keywords: 'text body paragraph p',
    icon: Pilcrow,
    action: (ed) => ed.chain().focus().setParagraph().run(),
  },
  {
    id: 'bulletList',
    label: 'Bullet List',
    description: 'Unordered bulleted items',
    keywords: 'bullet list ul points',
    icon: List,
    action: (ed) => ed.chain().focus().toggleBulletList().run(),
  },
  {
    id: 'numberedList',
    label: 'Numbered List',
    description: 'Ordered sequential list',
    keywords: 'numbered ordered list ol 1',
    icon: ListOrdered,
    action: (ed) => ed.chain().focus().toggleOrderedList().run(),
  },
  {
    id: 'checklist',
    label: 'Checklist',
    description: 'Interactive task checkboxes',
    keywords: 'checklist todo task checkbox',
    icon: CheckSquare,
    action: (ed) => ed.chain().focus().toggleTaskList().run(),
  },
  {
    id: 'table',
    label: 'Smart Table',
    description: '3×3 table with formulas & merge',
    keywords: 'table grid columns rows excel formula',
    icon: Table2,
    action: (ed) => insertTableAtTopLevel(ed, { rows: 3, cols: 3, withHeaderRow: true }),
  },
  {
    id: 'image',
    label: 'Smart Image',
    description: 'Upload resizable image with caption',
    keywords: 'image photo picture media figure upload',
    icon: ImageIcon,
    action: (_ed, helpers) => helpers.onTriggerImageUpload(),
  },
  {
    id: 'columns2',
    label: '2 Columns (50 / 50)',
    description: 'Side-by-side equal two-column layout',
    keywords: 'columns two 2 layout grid side',
    icon: Columns2,
    action: (ed) => ed.chain().focus().insertColumns('2-equal').run(),
  },
  {
    id: 'columnsSidebar',
    label: '2 Columns (35 / 65)',
    description: 'Asymmetric sidebar & main column',
    keywords: 'columns sidebar asymmetric 35 65',
    icon: Columns2,
    action: (ed) => ed.chain().focus().insertColumns('2-sidebar').run(),
  },
  {
    id: 'columns3',
    label: '3 Columns Grid',
    description: 'Three equal side-by-side columns',
    keywords: 'columns three 3 grid layout',
    icon: Columns3,
    action: (ed) => ed.chain().focus().insertColumns('3-equal').run(),
  },
  {
    id: 'callout',
    label: 'Callout Box',
    description: 'Info, Tip, Warning, Danger, or Note box',
    keywords: 'callout info tip warning danger note alert box',
    icon: Info,
    action: (ed) => ed.chain().focus().insertCallout('info').run(),
  },
  {
    id: 'code',
    label: 'Code Block',
    description: 'Syntax-highlighted code with Copy button',
    keywords: 'code block syntax typescript python json sql bash',
    icon: Code2,
    action: (ed) => ed.chain().focus().insertSmartCodeBlock('typescript').run(),
  },
  {
    id: 'math',
    label: 'Math Equation',
    description: 'LaTeX block equation rendered with KaTeX',
    keywords: 'math equation latex katex formula',
    icon: Sigma,
    action: (ed) => ed.chain().focus().insertMathBlock().run(),
  },
  {
    id: 'diagram',
    label: 'Mermaid Diagram',
    description: 'Flowcharts & sequence diagrams with SVG preview',
    keywords: 'diagram mermaid flowchart sequence graph svg',
    icon: GitBranch,
    action: (ed) => ed.chain().focus().insertMermaidDiagram().run(),
  },
  {
    id: 'chart',
    label: 'SVG Chart',
    description: 'Interactive Bar, Line, or Pie vector chart',
    keywords: 'chart bar line pie graph svg data',
    icon: BarChart3,
    action: (ed) => ed.chain().focus().insertChartBlock('bar').run(),
  },
  {
    id: 'signature',
    label: 'Digital Signature',
    description: 'Draw or upload signature with signer details',
    keywords: 'signature sign draw approval legal',
    icon: PenTool,
    action: (ed) => ed.chain().focus().insertSignatureBlock().run(),
  },
  {
    id: 'toc',
    label: 'Table of Contents',
    description: 'Auto-updating outline of H1/H2/H3 headings',
    keywords: 'toc table of contents outline index',
    icon: ListTree,
    action: (ed) => ed.chain().focus().insertTocBlock().run(),
  },
  {
    id: 'dotLeader',
    label: 'Dot-Leader Row (TOC / LOF)',
    description: 'Left title + dotted leader + right page number',
    keywords: 'dot leader toc lof lot figures tables index dots',
    icon: MoreHorizontal,
    action: (ed) => ed.chain().focus().insertDotLeaderRow().run(),
  },
  {
    id: 'quote',
    label: 'Quote',
    description: 'Editorial pull-quote block',
    keywords: 'quote blockquote',
    icon: Quote,
    action: (ed) => ed.chain().focus().toggleBlockquote().run(),
  },
  {
    id: 'divider',
    label: 'Divider',
    description: 'Subtle horizontal rule',
    keywords: 'divider hr line rule',
    icon: Minus,
    action: (ed) => ed.chain().focus().setHorizontalRule().run(),
  },
  {
    id: 'pageBreak',
    label: 'Page Break',
    description: 'Start a fresh printed page',
    keywords: 'page break new page split',
    icon: Scissors,
    action: (ed) => ed.chain().focus().insertPageBreak().run(),
  },
  {
    id: 'sectionBreak',
    label: 'Section Break (Next Page)',
    description: 'New page with independent numbering & headers',
    keywords: 'section break next page roman arabic chapter',
    icon: SeparatorHorizontal,
    action: (ed) => ed.chain().focus().insertSectionBreak().run(),
  },
];

const QUICK_AI_ACTIONS: Array<{ id: AiAssistAction; label: string }> = [
  { id: 'improve', label: 'Improve Writing' },
  { id: 'grammar', label: 'Fix Grammar' },
  { id: 'concise', label: 'Make Concise' },
  { id: 'formal', label: 'Formal / Executive' },
  { id: 'translate', label: 'Hindi ↔ English' },
  { id: 'toTable', label: 'Convert to Table' },
  { id: 'toChecklist', label: 'Action Checklist' },
];

const BUBBLE_COLORS = ['#18181B', '#1D4ED8', '#15803D', '#B91C1C', '#7E22CE'];
const BUBBLE_HIGHLIGHTS = ['#FEF08A', '#BBF7D0', '#BFDBFE', '#FECDD3'];

function AutoTextarea({
  value,
  onChange,
  placeholder,
  ariaLabel,
  className,
  style,
  readOnly,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  ariaLabel: string;
  className: string;
  style?: React.CSSProperties;
  readOnly?: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const applyHeight = () => {
      const current = el.style.height;
      el.style.height = 'auto';
      const next = `${Math.max(el.scrollHeight, 28)}px`;
      if (next !== current || el.style.height !== next) {
        el.style.height = next;
      }
    };

    applyHeight();
    if (typeof ResizeObserver === 'undefined') return;

    let lastWidth = Math.round(el.clientWidth);
    let rafId: number | null = null;

    const obs = new ResizeObserver((entries) => {
      const entryWidth = Math.round(entries[0]?.contentRect?.width ?? el.clientWidth);
      if (entryWidth === lastWidth) return;
      lastWidth = entryWidth;
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        rafId = null;
        applyHeight();
      });
    });

    obs.observe(el);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      obs.disconnect();
    };
  }, [value]);

  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      readOnly={readOnly}
      tabIndex={readOnly ? -1 : 0}
      aria-readonly={readOnly ? 'true' : undefined}
      onChange={(e) => {
        if (!readOnly) onChange(e.target.value);
      }}
      placeholder={placeholder}
      aria-label={ariaLabel}
      style={style}
      className={`w-full resize-none overflow-hidden bg-transparent focus:outline-none ${className}`}
    />
  );
}

export function PaperEditor({
  doc,
  editor,
  theme,
  darkPaperMode,
  documentMode,
  onDocumentModeChange,
  zoom,
  fitWidth,
  totalPages,
  snippets,
  aiStatus,
  aiTriggerSignal,
  onUpdateTitle,
  onUpdateSubtitle,
  onOpenLinkPrompt,
  onTriggerImageUpload,
  onStartCommentFromSelection,
  onClickCommentAnchor,
  onRequestSaveSnippet,
  onInsertSnippet,
  onApplyAiMarkdown,
  onNotify,
  compact = false,
  isMobile = false,
}: PaperEditorProps) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const [draggingImage, setDraggingImage] = useState(false);

  // Floating Bubble Toolbar state
  const [bubblePos, setBubblePos] = useState<{
    top: number;
    left: number;
    placedBelow: boolean;
  } | null>(null);
  const [bubbleColorOpen, setBubbleColorOpen] = useState<'text' | 'highlight' | null>(null);

  // Inline Ask AI Selection / Slash Popover state
  const [aiPopover, setAiPopover] = useState<{
    mode: 'selection' | 'inline';
    top: number;
    left: number;
    from: number;
    to: number;
    selectionText: string;
  } | null>(null);
  const [aiCustomPrompt, setAiCustomPrompt] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiResultMarkdown, setAiResultMarkdown] = useState<string | null>(null);

  // Slash Command state
  const [slashState, setSlashState] = useState<{
    open: boolean;
    query: string;
    from: number;
    to: number;
    top: number;
    left: number;
    flipUp: boolean;
    selectedIndex: number;
  } | null>(null);

  // Left Block Action Handle state
  const [handleState, setHandleState] = useState<{
    top: number;
    nodePos: number;
    nodeSize: number;
    index: number;
    totalBlocks: number;
  } | null>(null);
  const [blockMenuOpen, setBlockMenuOpen] = useState(false);

  const isViewing = documentMode === 'viewing';

  const openAiPopoverAtSelection = useCallback(
    (forceInline = false) => {
      if (!editor || isViewing) return;
      const sheet = sheetRef.current;
      if (!sheet) return;
      const sheetRect = sheet.getBoundingClientRect();
      const scale = fitWidth ? 1 : zoom || 1;
      const { from, to, empty } = editor.state.selection;
      const coords = editor.view.coordsAtPos(to);
      const top = Math.max(40, (coords.bottom - sheetRect.top) / scale + 8);
      const left = Math.max(
        24,
        Math.min(sheetRect.width / scale - 410, (coords.left - sheetRect.left) / scale - 40)
      );
      const selectionText = empty ? '' : editor.state.doc.textBetween(from, to, '\n');
      setAiError(null);
      setAiResultMarkdown(null);
      setAiCustomPrompt('');
      setAiPopover({
        mode: forceInline || empty ? 'inline' : 'selection',
        top,
        left,
        from,
        to,
        selectionText,
      });
    },
    [editor, isViewing, zoom, fitWidth]
  );

  // External Ctrl+J trigger from App
  useEffect(() => {
    if (aiTriggerSignal > 0) {
      openAiPopoverAtSelection(false);
    }
  }, [aiTriggerSignal, openAiPopoverAtSelection]);

  const allSlashItems = useMemo<SlashCommandItem[]>(() => {
    const snippetItems: SlashCommandItem[] = snippets.map((snip) => ({
      id: `snippet-${snip.id}`,
      label: `Snippet: ${snip.name}`,
      description: `Insert saved ${snip.category} snippet`,
      keywords: `snippet reusable template ${snip.name.toLowerCase()} ${snip.category.toLowerCase()}`,
      icon: Bookmark,
      action: () => onInsertSnippet(snip),
    }));
    return [...BASE_SLASH_COMMANDS, ...snippetItems];
  }, [snippets, onInsertSnippet]);

  const filteredSlashItems = useMemo(() => {
    if (!slashState?.open) return [];
    const q = slashState.query.trim().toLowerCase();
    if (!q) return allSlashItems;
    return allSlashItems.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.keywords.includes(q) ||
        item.description.toLowerCase().includes(q)
    );
  }, [slashState, allSlashItems]);

  const executeSlashCommand = useCallback(
    (item: SlashCommandItem) => {
      if (!editor || !slashState) return;
      editor
        .chain()
        .focus()
        .deleteRange({ from: slashState.from, to: slashState.to })
        .run();
      item.action(editor, {
        onTriggerImageUpload,
        openInlineAi: () => openAiPopoverAtSelection(true),
      });
      setSlashState(null);
    },
    [editor, slashState, onTriggerImageUpload, openAiPopoverAtSelection]
  );

  const runSelectionAi = async (action: AiAssistAction, customPrompt = '') => {
    if (!aiPopover || aiLoading) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await requestAiAssist({
        action,
        selectionText: aiPopover.selectionText,
        prompt: customPrompt,
        documentTitle: doc.title,
      });
      setAiResultMarkdown(res.markdown);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to reach Gemini right now.');
    } finally {
      setAiLoading(false);
    }
  };

  // Track Selection Bubble Toolbar, Slash Commands, and Active Top-Level Block Handle
  useEffect(() => {
    if (!editor) return;

    const updateOverlays = () => {
      if (isViewing) {
        setBubblePos(null);
        setSlashState(null);
        setHandleState(null);
        return;
      }
      const sheet = sheetRef.current;
      if (!sheet) return;
      const sheetRect = sheet.getBoundingClientRect();
      const scale = fitWidth ? 1 : zoom || 1;
      const { state, view } = editor;
      const { from, to, empty } = state.selection;

      // 1. Update Floating Selection Bubble Toolbar with viewport & heading-aware flip
      if (!empty && editor.isFocused) {
        try {
          const startCoords = view.coordsAtPos(from);
          const endCoords = view.coordsAtPos(to);
          const midX = (startCoords.left + endCoords.right) / 2;

          // Flip below selection if near top chrome (<56px clearance) or on first line under a heading
          const clearanceAbove = startCoords.top - 116;
          let nearHeadingAbove = false;
          const $fromPos = state.selection.$from;
          if ($fromPos.depth >= 1) {
            const blockIdx = $fromPos.index(0);
            if (blockIdx > 0 && state.doc.child(blockIdx - 1).type.name === 'heading') {
              const blockDom = view.nodeDOM($fromPos.before(1)) as HTMLElement | null;
              if (blockDom && blockDom.getBoundingClientRect) {
                nearHeadingAbove = startCoords.top - blockDom.getBoundingClientRect().top < 30;
              }
            }
          }

          const placedBelow = clearanceAbove < 56 || nearHeadingAbove;
          const top = placedBelow
            ? (endCoords.bottom - sheetRect.top) / scale + 10
            : Math.max(8, (startCoords.top - sheetRect.top) / scale - 46);
          const maxLeft = Math.max(12, sheetRect.width / scale - 450);
          const left = Math.max(
            12,
            Math.min(maxLeft, (midX - sheetRect.left) / scale - 220)
          );
          setBubblePos({ top, left, placedBelow });
        } catch {
          setBubblePos(null);
        }
      } else {
        setBubblePos(null);
        setBubbleColorOpen(null);
      }

      // 2. Update Slash Command Menu (`/` at start of line or after space) with smart bottom-edge flip
      if (empty && editor.isFocused) {
        const $from = state.selection.$from;
        const textBefore = $from.parent.textBetween(0, $from.parentOffset, '\uFFFC', '\uFFFC');
        const match = textBefore.match(/(?:^|\s)\/([a-zA-Z0-9]*)$/);
        if (match) {
          const query = match[1] ?? '';
          const slashStart = from - query.length - 1;
          try {
            const coords = view.coordsAtPos(from);
            const flipUp = window.innerHeight - coords.bottom < 330;
            const top = flipUp
              ? Math.max(40, (coords.top - sheetRect.top) / scale - 6)
              : (coords.bottom - sheetRect.top) / scale + 6;
            const maxSlashLeft = Math.max(16, sheetRect.width / scale - 304);
            const left = Math.max(
              16,
              Math.min(maxSlashLeft, (coords.left - sheetRect.left) / scale)
            );
            setSlashState((prev) => ({
              open: true,
              query,
              from: slashStart,
              to: from,
              top,
              left,
              flipUp,
              selectedIndex: prev?.query === query ? prev.selectedIndex : 0,
            }));
          } catch {
            setSlashState(null);
          }
        } else {
          setSlashState(null);
        }
      } else {
        setSlashState(null);
      }

      // 3. Update Left Block Handle Position for the active top-level node
      try {
        const $pos = state.selection.$from;
        if ($pos.depth >= 1) {
          const blockPos = $pos.before(1);
          const node = state.doc.nodeAt(blockPos);
          if (node) {
            const domNode = view.nodeDOM(blockPos) as HTMLElement | null;
            if (domNode && domNode.getBoundingClientRect) {
              const blockRect = domNode.getBoundingClientRect();
              const top = (blockRect.top - sheetRect.top) / scale + 2;
              const index = $pos.index(0);
              setHandleState({
                top,
                nodePos: blockPos,
                nodeSize: node.nodeSize,
                index,
                totalBlocks: state.doc.childCount,
              });
            }
          }
        }
      } catch {
        // Ignore transient selection states
      }
    };

    editor.on('selectionUpdate', updateOverlays);
    editor.on('update', updateOverlays);
    editor.on('focus', updateOverlays);
    return () => {
      editor.off('selectionUpdate', updateOverlays);
      editor.off('update', updateOverlays);
      editor.off('focus', updateOverlays);
    };
  }, [editor, zoom, fitWidth, isViewing]);

  // Keyboard navigation for Slash Command menu
  useEffect(() => {
    if (!slashState?.open || filteredSlashItems.length === 0) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setSlashState((prev) =>
          prev
            ? {
                ...prev,
                selectedIndex: (prev.selectedIndex + 1) % filteredSlashItems.length,
              }
            : null
        );
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setSlashState((prev) =>
          prev
            ? {
                ...prev,
                selectedIndex:
                  (prev.selectedIndex - 1 + filteredSlashItems.length) %
                  filteredSlashItems.length,
              }
            : null
        );
      } else if (event.key === 'Enter') {
        event.preventDefault();
        const chosen = filteredSlashItems[slashState.selectedIndex] ?? filteredSlashItems[0];
        if (chosen) executeSlashCommand(chosen);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        setSlashState(null);
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [slashState, filteredSlashItems, executeSlashCommand]);

  // Capture selected HTML cleanly for Save as Reusable Snippet
  const captureSelectionHtml = () => {
    if (!editor) return;
    const { from, to, empty } = editor.state.selection;
    if (empty) return;
    const text = editor.state.doc.textBetween(from, to, '\n').trim();
    if (!text) return;
    const escaped = text
      .split('\n')
      .map((line) => `<p>${line.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`)
      .join('');
    onRequestSaveSnippet(escaped);
  };

  const captureActiveBlockHtml = () => {
    if (!editor || !handleState) return;
    const domNode = editor.view.nodeDOM(handleState.nodePos) as HTMLElement | null;
    if (domNode && domNode.outerHTML) {
      onRequestSaveSnippet(domNode.outerHTML);
    } else {
      const node = editor.state.doc.nodeAt(handleState.nodePos);
      if (node?.textContent) {
        onRequestSaveSnippet(`<p>${node.textContent}</p>`);
      }
    }
    setBlockMenuOpen(false);
  };

  // Clipboard image paste (Ctrl+V) and PC drag-and-drop image handling
  const handlePaperPaste = async (event: React.ClipboardEvent) => {
    if (!editor || isViewing) return;
    const items = Array.from(event.clipboardData?.items ?? []);
    const imageItem = items.find((i) => i.type.startsWith('image/'));
    if (!imageItem) return;
    const file = imageItem.getAsFile();
    if (!file) return;
    event.preventDefault();
    await insertImageFileIntoEditor(editor, file);
    onNotify?.('Pasted image into document.');
  };

  const handlePaperDragOver = (event: React.DragEvent) => {
    if (isViewing) return;
    if (Array.from(event.dataTransfer?.types ?? []).includes('Files')) {
      event.preventDefault();
      setDraggingImage(true);
    }
  };

  const handlePaperDragLeave = () => {
    setDraggingImage(false);
  };

  const handlePaperDrop = async (event: React.DragEvent) => {
    setDraggingImage(false);
    if (!editor || isViewing) return;
    const files = Array.from(event.dataTransfer?.files ?? []).filter((f) =>
      f.type.startsWith('image/')
    );
    if (files.length === 0) return;
    event.preventDefault();
    for (const file of files) {
      await insertImageFileIntoEditor(editor, file);
    }
    onNotify?.(
      files.length === 1
        ? `Inserted "${files[0].name}" onto paper.`
        : `Inserted ${files.length} images onto paper.`
    );
  };

  // Block Handle Operations
  const moveActiveBlock = (direction: 'up' | 'down') => {
    if (!editor || !handleState) return;
    const { state, view } = editor;
    const docNode = state.doc;
    const { index } = handleState;
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= docNode.childCount) return;

    const nodes = [];
    for (let i = 0; i < docNode.childCount; i += 1) {
      nodes.push(docNode.child(i));
    }
    const [moved] = nodes.splice(index, 1);
    nodes.splice(targetIndex, 0, moved);

    const newDoc = docNode.type.create(docNode.attrs, nodes);
    const tr = state.tr.replaceWith(0, docNode.content.size, newDoc.content);
    view.dispatch(tr);
    editor.commands.focus();
    setBlockMenuOpen(false);
  };

  const duplicateActiveBlock = () => {
    if (!editor || !handleState) return;
    const { state, view } = editor;
    const node = state.doc.nodeAt(handleState.nodePos);
    if (!node) return;
    const insertPos = handleState.nodePos + handleState.nodeSize;
    const tr = state.tr.insert(insertPos, node.copy(node.content));
    view.dispatch(tr);
    editor.commands.focus();
    setBlockMenuOpen(false);
  };

  const deleteActiveBlock = () => {
    if (!editor || !handleState) return;
    const { state, view } = editor;
    const tr = state.tr.delete(handleState.nodePos, handleState.nodePos + handleState.nodeSize);
    view.dispatch(tr);
    editor.commands.focus();
    setBlockMenuOpen(false);
  };

  const turnBlockInto = (type: string) => {
    if (!editor || !handleState) return;
    editor.commands.setTextSelection(handleState.nodePos + 1);
    const chain = editor.chain().focus();
    if (type === 'paragraph') chain.setParagraph().run();
    else if (type === 'h1') chain.setHeading({ level: 1 }).run();
    else if (type === 'h2') chain.setHeading({ level: 2 }).run();
    else if (type === 'h3') chain.setHeading({ level: 3 }).run();
    else if (type === 'quote') chain.toggleBlockquote().run();
    else if (type === 'bulletList') chain.toggleBulletList().run();
    else if (type === 'numberedList') chain.toggleOrderedList().run();
    else if (type === 'checklist') chain.toggleTaskList().run();
    setBlockMenuOpen(false);
  };

  const { settings } = doc;
  const dims = getPaperDimensionsMm(settings.paperSize, settings.orientation);
  const margins = resolveMarginsMm(settings);
  const isNightPaper = theme === 'dark' && darkPaperMode === 'night';
  const accentHex = resolvePaperAccentHex(settings, isNightPaper);
  const watermarkText = resolveWatermarkText(settings);
  const watermarkImage = resolveWatermarkImage(settings);
  const excludeCoverFromNum = Boolean(
    settings.coverPage?.enabled && settings.excludeCoverFromPageNumbers !== false
  );
  const firstSheetNum = settings.coverPage?.enabled && !excludeCoverFromNum ? 2 : 1;
  const displayTotalPages = Math.max(
    firstSheetNum,
    totalPages - (excludeCoverFromNum ? 1 : 0)
  );
  const varCtx = buildDocVariableContext(doc, firstSheetNum, displayTotalPages);

  const pxPerMm = 3.85;
  const marginScale = compact ? 0.65 : 1;
  const padTopPx = isMobile ? 42 : Math.round(margins.top * pxPerMm * marginScale);
  const padRightPx = isMobile ? 18 : Math.round(margins.right * pxPerMm * marginScale);
  const padBottomPx = isMobile ? 42 : Math.round(margins.bottom * pxPerMm * marginScale);
  const padLeftPx = isMobile ? 18 : Math.round(margins.left * pxPerMm * marginScale);
  const paperWidthPx = Math.round(dims.width * pxPerMm);
  const paperMinHeightPx = isMobile ? 560 : Math.round(dims.height * pxPerMm);

  const fontClass =
    settings.fontTheme === 'academic'
      ? 'doc-font-academic'
      : settings.fontTheme === 'editorial'
      ? 'doc-font-editorial'
      : settings.fontTheme === 'technical'
      ? 'doc-font-technical'
      : 'doc-font-modern';

  const paperSurfaceClass = isNightPaper ? 'folio-paper-night' : 'folio-paper-white';

  const headerZones = {
    left: resolveSmartVariables(settings.header.left, varCtx).trim(),
    center: resolveSmartVariables(settings.header.center, varCtx).trim(),
    right: resolveSmartVariables(settings.header.right, varCtx).trim(),
  };
  const footerZones = composeRunningFooterZones(
    settings,
    firstSheetNum,
    displayTotalPages,
    varCtx
  );
  const hasHeader = Boolean(headerZones.left || headerZones.center || headerZones.right);
  const hasFooter = Boolean(footerZones.left || footerZones.center || footerZones.right);
  const hideBanner = Boolean(
    settings.coverPage?.enabled && settings.coverPage.hideTitleBannerWithCover !== false
  );

  const effectiveScale = fitWidth || isMobile ? 1 : zoom;
  const scaledWidthPx = Math.round(paperWidthPx * effectiveScale);
  const subtitleHasVars = doc.subtitle.includes('{{');
  const resolvedSubtitlePreview = subtitleHasVars
    ? resolveSmartVariables(doc.subtitle, varCtx)
    : '';

  return (
    <div
      className={`flex min-h-full w-full flex-col items-center gap-4 sm:gap-5 ${
        isMobile ? 'px-2.5 py-3' : compact ? 'px-4 py-4' : 'px-6 py-6 md:px-12'
      }`}
    >
      {/* Subtle Mode Banner for Suggesting or Viewing Modes */}
      {documentMode === 'suggesting' && (
        <div
          data-testid="suggesting-mode-banner"
          className="no-print flex items-center gap-2.5 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] px-3.5 py-1.5 text-xs text-[#1E40AF] dark:border-blue-500/35 dark:bg-blue-500/15 dark:text-[#93C5FD]"
        >
          <GitCompareArrows className="h-3.5 w-3.5 shrink-0" />
          <span>
            <strong>Suggesting mode active:</strong> New text appears underlined and deletions appear struck-through. Review in the right inspector.
          </span>
        </div>
      )}

      {documentMode === 'viewing' && (
        <div
          data-testid="viewing-mode-banner"
          className="no-print flex items-center gap-2.5 rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-1.5 text-xs text-[#475569] shadow-2xs dark:border-[#2A303C] dark:bg-[#1E222B] dark:text-[#94A3B8]"
        >
          <Lock className="h-3.5 w-3.5 shrink-0" />
          <span>
            <strong>Viewing mode (Read-only):</strong> Editing is locked to prevent accidental changes.
          </span>
          <button
            type="button"
            onClick={() => onDocumentModeChange('editing')}
            className="ml-1 rounded bg-[#2563EB] px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-[#1D4ED8]"
          >
            Edit Document
          </button>
        </div>
      )}

      {/* Optional Cover Page Sheet (Page 1, no header/footer) */}
      {settings.coverPage?.enabled && (
        <div
          style={{
            width: fitWidth ? '100%' : `${scaledWidthPx}px`,
            maxWidth: fitWidth ? `${paperWidthPx}px` : undefined,
            minWidth: fitWidth ? undefined : `${scaledWidthPx}px`,
          }}
          className="flex justify-center"
        >
          <div
            className={`relative flex flex-col overflow-hidden rounded-[4px] border transition-colors ${paperSurfaceClass} ${fontClass}`}
            style={{
              width: fitWidth ? '100%' : `${paperWidthPx}px`,
              minHeight: `${Math.round(paperMinHeightPx * 0.88)}px`,
              paddingTop: `${padTopPx}px`,
              paddingRight: `${padRightPx}px`,
              paddingBottom: `${padBottomPx}px`,
              paddingLeft: `${padLeftPx}px`,
              transform: !fitWidth && !isMobile && effectiveScale !== 1 ? `scale(${effectiveScale})` : undefined,
              transformOrigin: 'top center',
              ['--doc-accent' as string]: accentHex,
            }}
          >
            {!settings.watermark?.hideOnFirstPage && watermarkImage && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-0 flex items-center justify-center overflow-hidden select-none"
              >
                <img
                  src={watermarkImage.dataUrl}
                  alt=""
                  style={{
                    width: `${watermarkImage.scalePct}%`,
                    maxWidth: `${watermarkImage.scalePct}%`,
                    maxHeight: `${watermarkImage.scalePct}%`,
                    opacity: watermarkImage.opacity,
                    filter: watermarkImage.washout
                      ? 'grayscale(35%) contrast(75%) brightness(120%)'
                      : undefined,
                  }}
                  className="object-contain"
                />
              </div>
            )}
            {!settings.watermark?.hideOnFirstPage && !watermarkImage && watermarkText && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-0 flex items-center justify-center overflow-hidden select-none"
              >
                <span
                  className="-rotate-35 text-center text-[40px] font-extrabold uppercase tracking-[0.22em] sm:text-[64px]"
                  style={{
                    color: settings.watermark?.color || '#64748B',
                    opacity: settings.watermark?.opacity ?? 0.12,
                  }}
                >
                  {watermarkText}
                </span>
              </div>
            )}
            <div className="relative z-10 flex flex-1 flex-col">
              <CoverPageView doc={doc} isNightPaper={isNightPaper} totalPages={totalPages} />
            </div>
          </div>
        </div>
      )}

      {/* Main Editable Paper Sheet */}
      <div
        style={{
          width: fitWidth || isMobile ? '100%' : `${scaledWidthPx}px`,
          maxWidth: fitWidth || isMobile ? `${paperWidthPx}px` : undefined,
          minWidth: fitWidth || isMobile ? undefined : `${scaledWidthPx}px`,
        }}
        className="flex justify-center"
      >
        <div
          ref={sheetRef}
          data-testid="paper-sheet"
          data-readonly={isViewing ? 'true' : 'false'}
          onPaste={handlePaperPaste}
          onDragOver={handlePaperDragOver}
          onDragLeave={handlePaperDragLeave}
          onDrop={handlePaperDrop}
          className={`relative rounded-[4px] border transition-colors ${paperSurfaceClass} ${fontClass} ${
            draggingImage ? 'ring-2 ring-[#2563EB] ring-offset-2' : ''
          }`}
          style={{
            width: fitWidth || isMobile ? '100%' : `${paperWidthPx}px`,
            minHeight: `${paperMinHeightPx}px`,
            paddingTop: `${padTopPx}px`,
            paddingRight: `${padRightPx}px`,
            paddingBottom: `${padBottomPx}px`,
            paddingLeft: `${padLeftPx}px`,
            transform: !fitWidth && !isMobile && effectiveScale !== 1 ? `scale(${effectiveScale})` : undefined,
            transformOrigin: 'top center',
            ['--doc-accent' as string]: accentHex,
            ['--doc-line-height' as string]: String(settings.lineHeight || 1.65),
            ['--doc-first-line-indent' as string]: `${settings.firstLineIndentMm || 0}mm`,
          }}
        >
          {/* Subtle Watermark behind paper content (Image or Text) */}
          {watermarkImage && !(settings.watermark?.hideOnFirstPage && !settings.coverPage?.enabled) && (
            <div
              aria-hidden="true"
              data-testid="paper-image-watermark"
              className="pointer-events-none absolute inset-0 z-0 flex items-center justify-center overflow-hidden select-none"
            >
              <img
                src={watermarkImage.dataUrl}
                alt=""
                style={{
                  width: `${watermarkImage.scalePct}%`,
                  maxWidth: `${watermarkImage.scalePct}%`,
                  maxHeight: `${watermarkImage.scalePct}%`,
                  opacity: watermarkImage.opacity,
                  filter: watermarkImage.washout
                    ? 'grayscale(35%) contrast(75%) brightness(120%)'
                    : undefined,
                }}
                className="object-contain"
              />
            </div>
          )}
          {!watermarkImage &&
            watermarkText &&
            !(settings.watermark?.hideOnFirstPage && !settings.coverPage?.enabled) && (
              <div
                aria-hidden="true"
                data-testid="paper-watermark"
                className="pointer-events-none absolute inset-0 z-0 flex items-center justify-center overflow-hidden select-none"
              >
                <span
                  className="-rotate-35 text-center text-[64px] font-extrabold uppercase tracking-[0.22em]"
                  style={{
                    color: settings.watermark?.color || '#64748B',
                    opacity: settings.watermark?.opacity ?? 0.12,
                  }}
                >
                  {watermarkText}
                </span>
              </div>
            )}

          {/* Drag-and-drop image overlay hint */}
          {draggingImage && (
            <div className="pointer-events-none absolute inset-4 z-40 flex items-center justify-center rounded-lg border-2 border-dashed border-[#2563EB] bg-[#EFF6FF]/80 text-sm font-semibold text-[#1D4ED8] dark:bg-[#1E222B]/85 dark:text-[#60A5FA]">
              Drop image anywhere to insert onto paper
            </div>
          )}

          {/* Running Header Preview inside Paper Top Margin */}
          {hasHeader && (!settings.differentFirstPage || settings.coverPage?.enabled) && (
            <div
              className={`pointer-events-none absolute inset-x-0 top-4 z-10 text-[11px] opacity-55 ${
                headerZones.center
                  ? 'grid grid-cols-3 gap-2'
                  : 'flex items-center justify-between gap-4'
              }`}
              style={{
                paddingLeft: `${padLeftPx}px`,
                paddingRight: `${padRightPx}px`,
              }}
            >
              <span className="text-left leading-tight">{headerZones.left}</span>
              {headerZones.center && (
                <span className="text-center leading-tight">{headerZones.center}</span>
              )}
              <span className="text-right leading-tight">{headerZones.right}</span>
            </div>
          )}

          {/* Left Block Drag/Action Handle (⋮⋮) — desktop only to keep mobile margins clean */}
          {handleState && editor && !isViewing && !isMobile && (
            <div
              className="no-print absolute z-20 hidden md:block"
              style={{
                top: `${handleState.top}px`,
                left: `${Math.max(8, padLeftPx - 34)}px`,
              }}
            >
              <button
                type="button"
                onClick={() => setBlockMenuOpen((prev) => !prev)}
                aria-label="Block actions menu"
                title="Block actions: Move, Duplicate, Save Snippet, Turn into, Delete"
                className="inline-flex h-6 w-6 items-center justify-center rounded text-[#94A3B8] transition-colors hover:bg-neutral-200/70 hover:text-[#111827] dark:hover:bg-[#2A303C] dark:hover:text-[#F1F5F9]"
              >
                <GripVertical className="h-3.5 w-3.5" />
              </button>

              {blockMenuOpen && (
                <div
                  role="menu"
                  aria-label="Block options"
                  className="absolute left-0 top-7 z-40 w-52 rounded-lg border border-[#E2E6EC] bg-white py-1 text-[#111827] shadow-xl dark:border-[#2A303C] dark:bg-[#1E222B] dark:text-[#F1F5F9]"
                >
                  <button
                    type="button"
                    disabled={handleState.index === 0}
                    onClick={() => moveActiveBlock('up')}
                    className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs hover:bg-[#F8F9FB] disabled:opacity-35 dark:hover:bg-[#2A303C]"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                    <span>Move up</span>
                  </button>
                  <button
                    type="button"
                    disabled={handleState.index >= handleState.totalBlocks - 1}
                    onClick={() => moveActiveBlock('down')}
                    className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs hover:bg-[#F8F9FB] disabled:opacity-35 dark:hover:bg-[#2A303C]"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                    <span>Move down</span>
                  </button>
                  <button
                    type="button"
                    onClick={duplicateActiveBlock}
                    className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs hover:bg-[#F8F9FB] dark:hover:bg-[#2A303C]"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span>Duplicate block</span>
                  </button>
                  <button
                    type="button"
                    onClick={captureActiveBlockHtml}
                    className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-[#2563EB] hover:bg-[#EFF6FF] dark:text-[#60A5FA] dark:hover:bg-blue-500/15"
                  >
                    <BookmarkPlus className="h-3.5 w-3.5" />
                    <span>Save as Reusable Snippet</span>
                  </button>

                  <div className="my-1 border-t border-[#E2E6EC] dark:border-[#2A303C]" />
                  <div className="px-3 py-1 text-[10.5px] font-semibold text-[#64748B] dark:text-[#94A3B8]">
                    Turn into
                  </div>
                  {(
                    [
                      ['paragraph', 'Paragraph'],
                      ['h1', 'Heading 1'],
                      ['h2', 'Heading 2'],
                      ['h3', 'Heading 3'],
                      ['quote', 'Quote'],
                      ['bulletList', 'Bullet List'],
                      ['numberedList', 'Numbered List'],
                      ['checklist', 'Checklist'],
                    ] as const
                  ).map(([t, label]) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => turnBlockInto(t)}
                      className="block w-full px-3 py-1 text-left text-xs hover:bg-[#F8F9FB] dark:hover:bg-[#2A303C]"
                    >
                      {label}
                    </button>
                  ))}

                  <div className="my-1 border-t border-[#E2E6EC] dark:border-[#2A303C]" />
                  <button
                    type="button"
                    onClick={deleteActiveBlock}
                    className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete block</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Floating Selection Bubble Toolbar */}
          {bubblePos && editor && !isViewing && (
            <div
              role="toolbar"
              aria-label="Selection formatting toolbar"
              data-testid="bubble-toolbar"
              data-placement={bubblePos.placedBelow ? 'bottom' : 'top'}
              onMouseDown={(e) => e.preventDefault()}
              style={{ top: `${bubblePos.top}px`, left: `${isMobile ? 8 : bubblePos.left}px` }}
              className="no-print absolute z-30 flex max-w-[calc(100%-16px)] items-center gap-0.5 overflow-x-auto rounded-lg border border-[#E2E6EC] bg-[#111827] px-1.5 py-1 text-white shadow-xl dark:border-[#3B4454] dark:bg-[#0F1115]"
            >
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleBold().run()}
                aria-label="Selection bold"
                className={`inline-flex h-7 w-7 items-center justify-center rounded hover:bg-white/15 ${
                  editor.isActive('bold') ? 'bg-blue-600 text-white' : ''
                }`}
              >
                <Bold className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleItalic().run()}
                aria-label="Selection italic"
                className={`inline-flex h-7 w-7 items-center justify-center rounded hover:bg-white/15 ${
                  editor.isActive('italic') ? 'bg-blue-600 text-white' : ''
                }`}
              >
                <Italic className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleUnderline().run()}
                aria-label="Selection underline"
                className={`inline-flex h-7 w-7 items-center justify-center rounded hover:bg-white/15 ${
                  editor.isActive('underline') ? 'bg-blue-600 text-white' : ''
                }`}
              >
                <Underline className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleStrike().run()}
                aria-label="Selection strikethrough"
                className={`inline-flex h-7 w-7 items-center justify-center rounded hover:bg-white/15 ${
                  editor.isActive('strike') ? 'bg-blue-600 text-white' : ''
                }`}
              >
                <Strikethrough className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleCode().run()}
                aria-label="Selection inline code"
                className={`inline-flex h-7 w-7 items-center justify-center rounded hover:bg-white/15 ${
                  editor.isActive('code') ? 'bg-blue-600 text-white' : ''
                }`}
              >
                <Code className="h-3.5 w-3.5" />
              </button>

              <div className="mx-0.5 h-4 w-px bg-white/20" />

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setBubbleColorOpen((p) => (p === 'text' ? null : 'text'))}
                  aria-label="Selection text color"
                  className="inline-flex h-7 w-7 items-center justify-center rounded hover:bg-white/15"
                >
                  <Palette className="h-3.5 w-3.5" />
                </button>
                {bubbleColorOpen === 'text' && (
                  <div className="absolute left-0 top-8 flex items-center gap-1 rounded-md border border-[#2A303C] bg-[#1E222B] p-1.5 shadow-lg">
                    {BUBBLE_COLORS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => {
                          editor.chain().focus().setColor(hex).run();
                          setBubbleColorOpen(null);
                        }}
                        aria-label={`Set selection color ${hex}`}
                        className="h-4.5 w-4.5 rounded-full border border-white/30"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                )}
              </div>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setBubbleColorOpen((p) => (p === 'highlight' ? null : 'highlight'))}
                  aria-label="Selection highlight"
                  className={`inline-flex h-7 w-7 items-center justify-center rounded hover:bg-white/15 ${
                    editor.isActive('highlight') ? 'bg-blue-600 text-white' : ''
                  }`}
                >
                  <Highlighter className="h-3.5 w-3.5" />
                </button>
                {bubbleColorOpen === 'highlight' && (
                  <div className="absolute left-0 top-8 flex items-center gap-1 rounded-md border border-[#2A303C] bg-[#1E222B] p-1.5 shadow-lg">
                    {BUBBLE_HIGHLIGHTS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => {
                          editor.chain().focus().setHighlight({ color: hex }).run();
                          setBubbleColorOpen(null);
                        }}
                        aria-label={`Highlight selection ${hex}`}
                        className="h-4.5 w-4.5 rounded-full border border-white/30"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={onOpenLinkPrompt}
                aria-label="Selection add link"
                className={`inline-flex h-7 w-7 items-center justify-center rounded hover:bg-white/15 ${
                  editor.isActive('link') ? 'bg-blue-600 text-white' : ''
                }`}
              >
                <Link2 className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={() => editor.chain().focus().unsetAllMarks().run()}
                aria-label="Clear selection formatting"
                title="Clear formatting"
                className="inline-flex h-7 w-7 items-center justify-center rounded hover:bg-white/15"
              >
                <Eraser className="h-3.5 w-3.5" />
              </button>

              <div className="mx-0.5 h-4 w-px bg-white/20" />

              {/* Phase 3 Bubble Actions: Comment, Save Snippet, Ask AI */}
              <button
                type="button"
                onClick={onStartCommentFromSelection}
                data-testid="bubble-comment-btn"
                title="Add Comment (Ctrl+Alt+M)"
                className="inline-flex h-7 items-center gap-1 rounded px-2 text-[11px] font-semibold hover:bg-white/15 whitespace-nowrap"
              >
                <MessageSquarePlus className="h-3.5 w-3.5" />
                <span>Comment</span>
              </button>

              <button
                type="button"
                onClick={captureSelectionHtml}
                data-testid="bubble-snippet-btn"
                title="Save Selection as Reusable Snippet"
                aria-label="Save selection as reusable snippet"
                className="inline-flex h-7 w-7 items-center justify-center rounded hover:bg-white/15"
              >
                <BookmarkPlus className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={() => openAiPopoverAtSelection(false)}
                data-testid="bubble-ask-ai-btn"
                title="Ask Gemini AI (Ctrl+J)"
                className="inline-flex h-7 items-center gap-1 rounded bg-[#2563EB] px-2 text-[11px] font-semibold text-white hover:bg-[#1D4ED8] whitespace-nowrap"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Ask AI</span>
              </button>
            </div>
          )}

          {/* Inline Ask AI Selection / Slash Popover */}
          {aiPopover && (
            <div
              role="dialog"
              aria-label="Ask Gemini AI"
              data-testid="ask-ai-popover"
              style={{ top: `${aiPopover.top}px`, left: `${aiPopover.left}px` }}
              className="no-print absolute z-40 w-[390px] max-w-[calc(100%-32px)] rounded-xl border border-[#CBD5E1] bg-white p-3 text-[#111827] shadow-2xl dark:border-[#3B4454] dark:bg-[#1E222B] dark:text-[#F1F5F9]"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold">
                  <Sparkles className="h-3.5 w-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                  <span>
                    {aiPopover.mode === 'selection'
                      ? 'Ask Gemini AI on Selection'
                      : 'Draft Inline with Gemini AI'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setAiPopover(null)}
                  aria-label="Close Ask AI"
                  className="rounded p-0.5 text-[#64748B] hover:bg-[#F1F5F9] dark:text-[#94A3B8] dark:hover:bg-[#2A303C]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              {!aiStatus.configured && (
                <p className="mt-2 rounded-md border border-[#E2E6EC] bg-[#F8F9FB] px-2.5 py-1.5 text-[11px] text-[#64748B] dark:border-[#2A303C] dark:bg-[#161920] dark:text-[#94A3B8]">
                  Gemini AI is optional and currently offline. Configure <code className="font-mono">GEMINI_API_KEY</code> in Settings &gt; Secrets to enable live AI generation.
                </p>
              )}

              {aiPopover.mode === 'selection' && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {QUICK_AI_ACTIONS.map((act) => (
                    <button
                      key={act.id}
                      type="button"
                      disabled={aiLoading}
                      onClick={() => void runSelectionAi(act.id)}
                      className="rounded-md border border-[#E2E6EC] bg-[#F8F9FB] px-2 py-1 text-[11px] font-medium text-[#334155] transition-colors hover:border-[#2563EB] hover:bg-[#EFF6FF] hover:text-[#1D4ED8] disabled:opacity-50 dark:border-[#2A303C] dark:bg-[#161920] dark:text-[#CBD5E1] dark:hover:border-[#3B82F6] dark:hover:text-[#93C5FD]"
                    >
                      {act.label}
                    </button>
                  ))}
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!aiCustomPrompt.trim()) return;
                  void runSelectionAi(
                    aiPopover.mode === 'selection' ? 'customSelection' : 'inlineDraft',
                    aiCustomPrompt
                  );
                }}
                className="mt-2.5 flex items-center gap-1.5"
              >
                <input
                  type="text"
                  autoFocus
                  value={aiCustomPrompt}
                  onChange={(e) => setAiCustomPrompt(e.target.value)}
                  placeholder={
                    aiPopover.mode === 'selection'
                      ? 'Or type a custom instruction…'
                      : 'Draft a project timeline, summary, or clause…'
                  }
                  className="min-w-0 flex-1 rounded-md border border-[#E2E6EC] bg-[#F8F9FB] px-2.5 py-1.5 text-xs text-[#111827] placeholder:text-[#94A3B8] focus:border-[#2563EB] focus:bg-white focus:outline-none dark:border-[#2A303C] dark:bg-[#161920] dark:text-[#F1F5F9]"
                />
                <button
                  type="submit"
                  disabled={aiLoading || !aiCustomPrompt.trim()}
                  className="inline-flex h-7.5 shrink-0 items-center gap-1 rounded-md bg-[#2563EB] px-2.5 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
                >
                  {aiLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                </button>
              </form>

              {aiError && (
                <div className="mt-2 rounded-md border border-amber-300 bg-amber-50 p-2 text-[11px] text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
                  {aiError}
                </div>
              )}

              {aiResultMarkdown && (
                <div className="mt-2.5 space-y-2 border-t border-[#E2E6EC] pt-2.5 dark:border-[#2A303C]">
                  <div className="studio-scroll max-h-44 overflow-y-auto rounded-md border border-[#E2E6EC] bg-[#F8F9FB] p-2 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-[#1F2937] dark:border-[#2A303C] dark:bg-[#161920] dark:text-[#E2E8F0]">
                    {aiResultMarkdown}
                  </div>
                  <div className="flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setAiResultMarkdown(null)}
                      className="rounded-md border border-[#E2E6EC] px-2.5 py-1 text-[11px] font-medium text-[#64748B] hover:bg-[#F8F9FB] dark:border-[#2A303C] dark:text-[#94A3B8] dark:hover:bg-[#2A303C]"
                    >
                      Discard
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onApplyAiMarkdown(aiResultMarkdown, 'insertBelow', {
                          from: aiPopover.from,
                          to: aiPopover.to,
                        });
                        setAiPopover(null);
                      }}
                      className="inline-flex items-center gap-1 rounded-md border border-[#2563EB] bg-[#EFF6FF] px-2.5 py-1 text-[11px] font-semibold text-[#1D4ED8] hover:bg-[#DBEAFE] dark:border-[#3B82F6] dark:bg-blue-500/20 dark:text-[#93C5FD]"
                    >
                      <ArrowDownToLine className="h-3 w-3" />
                      <span>Insert Below</span>
                    </button>
                    {aiPopover.mode === 'selection' && (
                      <button
                        type="button"
                        onClick={() => {
                          onApplyAiMarkdown(aiResultMarkdown, 'replaceSelection', {
                            from: aiPopover.from,
                            to: aiPopover.to,
                          });
                          setAiPopover(null);
                        }}
                        className="inline-flex items-center gap-1 rounded-md bg-[#2563EB] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#1D4ED8]"
                      >
                        <Replace className="h-3 w-3" />
                        <span>Replace</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Notion-style `/` Slash Command Menu (Blocks + Snippets + /ai) */}
          {slashState?.open && filteredSlashItems.length > 0 && !isViewing && (
            <div
              role="listbox"
              aria-label="Slash command menu"
              data-testid="slash-menu"
              data-placement={slashState.flipUp ? 'top' : 'bottom'}
              onMouseDown={(e) => e.preventDefault()}
              style={{
                top: `${slashState.top}px`,
                left: `${slashState.left}px`,
                transform: slashState.flipUp ? 'translateY(-100%)' : undefined,
              }}
              className="no-print absolute z-40 w-76 overflow-hidden rounded-lg border border-[#E2E6EC] bg-white py-1 text-[#111827] shadow-xl dark:border-[#2A303C] dark:bg-[#1E222B] dark:text-[#F1F5F9]"
            >
              <div className="px-3 py-1 text-[10.5px] font-semibold text-[#64748B] dark:text-[#94A3B8]">
                Insert Block or Snippet {slashState.query ? `· "${slashState.query}"` : ''}
              </div>
              <div className="studio-scroll max-h-72 overflow-y-auto">
                {filteredSlashItems.map((item, idx) => {
                  const Icon = item.icon;
                  const active = idx === slashState.selectedIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="option"
                      aria-selected={active}
                      onClick={() => executeSlashCommand(item)}
                      className={`flex w-full items-center gap-2.5 px-3 py-1.5 text-left transition-colors ${
                        active
                          ? 'bg-[#EFF6FF] text-[#2563EB] dark:bg-blue-500/20 dark:text-[#60A5FA]'
                          : 'hover:bg-[#F8F9FB] dark:hover:bg-[#2A303C]/60'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0 opacity-75" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-semibold">{item.label}</div>
                        <div className="truncate text-[10.5px] opacity-65">{item.description}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Direct-on-Paper Document Title & Subtitle (hidden when Cover Page enabled & hideTitleBannerWithCover !== false) */}
          {!hideBanner && (
            <div
              data-testid="paper-title-banner"
              className="relative z-10 mb-6 border-b border-current/12 pb-4"
            >
              <AutoTextarea
                value={doc.title}
                readOnly={isViewing}
                onChange={onUpdateTitle}
                placeholder="Document Title"
                ariaLabel="Paper document title"
                style={{ color: accentHex }}
                className="doc-heading-display text-[22px] font-bold leading-tight tracking-tight placeholder:opacity-35 sm:text-[28px]"
              />
              <AutoTextarea
                value={doc.subtitle}
                readOnly={isViewing}
                onChange={onUpdateSubtitle}
                placeholder="Add subtitle, date, author, or {{smart_tokens}}…"
                ariaLabel="Document subtitle"
                className="mt-1.5 text-[13px] leading-relaxed opacity-65 placeholder:opacity-45 sm:text-[13.5px]"
              />
              {subtitleHasVars && resolvedSubtitlePreview !== doc.subtitle && (
                <div className="no-print mt-1 font-sans text-[11px] text-[#2563EB] opacity-85 dark:text-[#60A5FA]">
                  Resolved: {resolvedSubtitlePreview}
                </div>
              )}
            </div>
          )}

          {/* TipTap Direct-on-Paper ProseMirror Editor */}
          <div
            className="relative z-10"
            onClick={(e) => {
              if (blockMenuOpen) setBlockMenuOpen(false);
              const target = e.target as HTMLElement | null;
              const anchor = target?.closest?.('[data-comment-id]') as HTMLElement | null;
              const cId = anchor?.getAttribute('data-comment-id');
              if (cId) {
                onClickCommentAnchor(cId);
              }
            }}
          >
            <EditorContent editor={editor} className="folio-prose min-h-[420px] sm:min-h-[540px]" />
          </div>

          {/* Running Footer Preview inside Paper Bottom Margin */}
          {hasFooter && (!settings.differentFirstPage || settings.coverPage?.enabled) && (
            <div
              className={`pointer-events-none absolute inset-x-0 bottom-4 z-10 border-t border-current/10 pt-2 text-[11px] opacity-55 tabular-nums ${
                footerZones.center
                  ? 'grid grid-cols-3 gap-2'
                  : 'flex items-center justify-between gap-4'
              }`}
              style={{
                paddingLeft: `${padLeftPx}px`,
                paddingRight: `${padRightPx}px`,
              }}
            >
              <span className="text-left leading-tight">{footerZones.left}</span>
              {footerZones.center && (
                <span className="text-center leading-tight">{footerZones.center}</span>
              )}
              <span className="text-right leading-tight">{footerZones.right}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
