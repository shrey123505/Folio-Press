import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Editor } from '@tiptap/react';
import {
  FileText, History, MessageSquare, Sun, Moon, Maximize2, Eye, PenLine, SlidersHorizontal,
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  BarChart3,
  Bold,
  CheckSquare,
  ChevronDown,
  Code,
  Code2,
  Columns2,
  Columns3,
  GitBranch,
  Highlighter,
  Image as ImageIcon,
  IndentDecrease,
  IndentIncrease,
  Info,
  Italic,
  Link2,
  List,
  ListOrdered,
  ListTree,
  Minus,
  MoreHorizontal,
  Palette,
  PenTool,
  Plus,
  Redo2,
  Ruler,
  Scissors,
  Search,
  SeparatorHorizontal,
  Sigma,
  Strikethrough,
  Table2,
  Underline,
  Undo2,
} from 'lucide-react';
import { insertTableAtTopLevel } from '../editor/blockInsert';
import { StudioMenu } from './StudioControls';
import type { PageSettings, RightInspectorTab } from '../types/document';

interface FormattingRibbonProps {
  onInspect: (tab:RightInspectorTab) => void;
  onAddComment: () => void;
  suggesting: boolean;
  onTrack: () => void;
  onFocus: () => void;
  onPreview: () => void;
  onCompare: () => void;
  dark: boolean;
  onTheme: () => void;
  editor: Editor | null;
  settings: PageSettings;
  showRuler: boolean;
  onToggleRuler: () => void;
  onUpdateSettings: (patch: Partial<PageSettings>) => void;
  onOpenFindReplace: () => void;
  onOpenLinkPrompt: () => void;
  onTriggerImageUpload: () => void;
}

const TEXT_COLORS = [
  { label: 'Default', value: '' },
  { label: 'Pure Black', value: '#000000' },
  { label: 'Charcoal', value: '#18181B' },
  { label: 'Slate', value: '#475569' },
  { label: 'Cobalt', value: '#1D4ED8' },
  { label: 'Forest', value: '#15803D' },
  { label: 'Crimson', value: '#B91C1C' },
  { label: 'Amber', value: '#B45309' },
  { label: 'Plum', value: '#7E22CE' },
];

const FONT_SIZE_OPTIONS = [
  { value: '10pt', label: '10' },
  { value: '11pt', label: '11' },
  { value: '12pt', label: '12' },
  { value: '13pt', label: '13' },
  { value: '14pt', label: '14' },
  { value: '16pt', label: '16' },
  { value: '18pt', label: '18' },
  { value: '22pt', label: '22' },
  { value: '28pt', label: '28' },
];

const HIGHLIGHT_COLORS = [
  { label: 'None', value: '' },
  { label: 'Butter', value: '#FEF08A' },
  { label: 'Mint', value: '#BBF7D0' },
  { label: 'Sky', value: '#BFDBFE' },
  { label: 'Rose', value: '#FECDD3' },
  { label: 'Lavender', value: '#E9D5FF' },
];

function computePopoverCoords(trigger: HTMLElement | null, menuWidth: number) {
  if (!trigger || typeof window === 'undefined') {
    return { top: 88, left: 12 };
  }
  const rect = trigger.getBoundingClientRect();
  const top = Math.min(window.innerHeight - 60, rect.bottom + 6);
  const left = Math.max(8, Math.min(window.innerWidth - menuWidth - 8, rect.left));
  return { top, left };
}

export function FormattingRibbon({
  onInspect, onAddComment, suggesting, onTrack, onFocus, onPreview, onCompare, dark, onTheme,
  editor,
  settings,
  showRuler,
  onToggleRuler,
  onUpdateSettings,
  onOpenFindReplace,
  onOpenLinkPrompt,
  onTriggerImageUpload,
}: FormattingRibbonProps) {
  const [colorMenu, setColorMenu] = useState<'text' | 'highlight' | null>(null);
  const [colorCoords, setColorCoords] = useState<{ top: number; left: number }>({ top: 88, left: 12 });
  const [customHexInput, setCustomHexInput] = useState('#000000');
  const [insertMenuOpen, setInsertMenuOpen] = useState(false);
  const [insertCoords, setInsertCoords] = useState<{ top: number; left: number }>({ top: 88, left: 12 });

  const strip=useRef<HTMLDivElement>(null);
  const [overflow,setOverflow] = useState(false);
  useEffect(()=>{
    const bar=strip.current!;
    const observer=new ResizeObserver(()=>setOverflow(bar.scrollWidth>bar.parentElement!.clientWidth-parseFloat(getComputedStyle(bar.parentElement!).paddingInlineStart)*2+1));
    observer.observe(bar.parentElement!);
    return ()=>observer.disconnect();
  },[]);
  const insertBtnRef = useRef<HTMLButtonElement>(null);
  const insertPortalRef = useRef<HTMLDivElement>(null);
  const textColorBtnRef = useRef<HTMLButtonElement>(null);
  const highlightBtnRef = useRef<HTMLButtonElement>(null);
  const colorPortalRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!insertMenuOpen && !colorMenu) return;
    const popup = insertMenuOpen ? insertPortalRef.current : colorPortalRef.current;
    popup?.querySelector('button')?.focus({preventScroll:true});
    const onClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        insertMenuOpen &&
        !insertBtnRef.current?.contains(target) &&
        !insertPortalRef.current?.contains(target)
      ) {
        setInsertMenuOpen(false);
      }
      if (
        colorMenu &&
        !textColorBtnRef.current?.contains(target) &&
        !highlightBtnRef.current?.contains(target) &&
        !colorPortalRef.current?.contains(target)
      ) {
        setColorMenu(null);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        (insertMenuOpen ? insertBtnRef : colorMenu==='text' ? textColorBtnRef : highlightBtnRef).current?.focus();
        setInsertMenuOpen(false);
        setColorMenu(null);
      }
    };
    const onResize = () => {
      setInsertMenuOpen(false);
      setColorMenu(null);
    };
    window.addEventListener('mousedown', onClickOutside);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('mousedown', onClickOutside);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
    };
  }, [insertMenuOpen, colorMenu]);

  const disabled = !editor;

  const currentBlockStyle = editor?.isActive('heading', { level: 1 })
    ? 'h1'
    : editor?.isActive('heading', { level: 2 })
    ? 'h2'
    : editor?.isActive('heading', { level: 3 })
    ? 'h3'
    : editor?.isActive('blockquote')
    ? 'quote'
    : 'paragraph';

  const applyBlockStyle = (val: string) => {
    if (!editor) return;
    const chain = editor.chain().focus();
    if (val === 'h1') chain.setHeading({ level: 1 }).run();
    else if (val === 'h2') chain.setHeading({ level: 2 }).run();
    else if (val === 'h3') chain.setHeading({ level: 3 }).run();
    else if (val === 'quote') chain.toggleBlockquote().run();
    else chain.setParagraph().run();
  };

  const currentFontFamily =
    (editor?.getAttributes('textStyle')?.fontFamily as string | undefined) || '';
  const rawFontSize =
    (editor?.getAttributes('textStyle')?.fontSize as string | undefined) || '';
  const currentFontSize = (() => {
    if (!rawFontSize) return '11pt';
    if (FONT_SIZE_OPTIONS.some((o) => o.value === rawFontSize)) return rawFontSize;
    const pxMatch = rawFontSize.match(/^([\d.]+)px$/i);
    if (pxMatch) {
      const approxPt = Math.round(Number(pxMatch[1]) * 0.75);
      const nearest = FONT_SIZE_OPTIONS.find((o) => Number(o.label) === approxPt);
      if (nearest) return nearest.value;
    }
    return '11pt';
  })();

  const activeBlockLineHeight =
    (editor?.getAttributes('paragraph')?.blockLineHeight as string | null | undefined) ||
    (editor?.getAttributes('heading')?.blockLineHeight as string | null | undefined) ||
    null;
  const displayedLineHeight = activeBlockLineHeight || String(settings.lineHeight || 1.65);

  const btnBase =
    'inline-flex h-7 w-7 shrink-0 items-center justify-center rounded text-[#475569] transition-colors hover:bg-[#E2E6EC]/70 hover:text-[#111827] disabled:opacity-35 focus-visible:outline-2 focus-visible:outline-blue-600 dark:text-[#94A3B8] dark:hover:bg-[#2A303C] dark:hover:text-[#F1F5F9]';
  const btnActive =
    'bg-[#EFF6FF] text-[#2563EB] dark:bg-blue-500/20 dark:text-[#60A5FA]';

  const runInsert = (fn: () => void) => {
    setInsertMenuOpen(false);
    fn();
  };

  const toggleColorMenu = (kind: 'text' | 'highlight') => {
    if (colorMenu === kind) {
      setColorMenu(null);
      return;
    }
    const trigger = kind === 'text' ? textColorBtnRef.current : highlightBtnRef.current;
    setColorCoords(computePopoverCoords(trigger, 280));
    setInsertMenuOpen(false);
    setColorMenu(kind);
  };

  const toggleInsertMenu = () => {
    if (insertMenuOpen) {
      setInsertMenuOpen(false);
      return;
    }
    setInsertCoords(computePopoverCoords(insertBtnRef.current, 240));
    setColorMenu(null);
    setInsertMenuOpen(true);
  };

  return (
    <div
      role="toolbar"
      aria-label="Document formatting ribbon"
      className="no-print ribbon"
    >
      <div className="ribbon-nav">
        <StudioMenu label="Home" className="home-menu" trigger="Home">
          <button onClick={()=>applyBlockStyle('paragraph')}><FileText/>Body text</button>
          {[1,2,3].map(level=><button key={level} onClick={()=>applyBlockStyle('h'+level)}>Heading {level}</button>)}
          <button onClick={()=>applyBlockStyle('quote')}>Quote</button>
          <button onClick={()=>editor?.chain().focus().unsetAllMarks().run()}>Clear text formatting</button>
          <button onClick={onOpenFindReplace}><Search/>Find and replace</button>
        </StudioMenu>
        <button className="studio-tool" ref={insertBtnRef} disabled={disabled} data-testid="ribbon-insert-menu"
          onClick={toggleInsertMenu} aria-expanded={insertMenuOpen}>Insert<ChevronDown size={12}/></button>
        <StudioMenu label="Layout" trigger={<>Layout<ChevronDown size={12}/></>}>
          <button onClick={()=>onInspect('design')}><Palette/>Page design &amp; margins</button>
          <button onClick={()=>onInspect('pro')}><SlidersHorizontal/>Cover, watermark &amp; variables</button>
          <strong>Orientation</strong>
          {(['portrait','landscape'] as const).map(o=>
            <button key={o} className="capitalize" aria-pressed={settings.orientation===o} onClick={()=>onUpdateSettings({orientation:o})}>{o}</button>)}
        </StudioMenu>
        <StudioMenu label="Review" trigger={<>Review<ChevronDown size={12}/></>}>
          <button onClick={onAddComment}><MessageSquare/>Add comment</button>
          <button aria-pressed={suggesting} onClick={onTrack}><PenLine/>{suggesting?'Stop suggesting':'Track changes'}</button>
          <button onClick={()=>onInspect('comments')}><CheckSquare/>Comments &amp; changes</button>
          <button onClick={()=>onInspect('history')}><History/>Version history</button>
        </StudioMenu>
        <StudioMenu label="View" trigger={<>View<ChevronDown size={12}/></>}>
          <button onClick={onPreview}><Eye/>Preview pages</button>
          <button onClick={onCompare}><Columns2/>Compare with preview</button>
          <button onClick={onFocus}><Maximize2/>Focus mode</button>
          <button onClick={onToggleRuler} aria-pressed={showRuler}><Ruler/>Margin ruler</button>
          <button onClick={onTheme}>{dark?<Sun/>:<Moon/>}{dark?'Light theme':'Dark theme'}</button>
        </StudioMenu>
        <div className="ribbon-utilities">
          <button className="studio-tool" aria-label="Toggle margin ruler" title="Margin ruler" aria-pressed={showRuler} onClick={onToggleRuler}><Ruler/>Ruler</button>
          <button className="studio-tool" data-testid="ribbon-find-btn" aria-label="Find and Replace (Ctrl+F)" onClick={onOpenFindReplace}><Search/>Find</button>
          <button className="studio-tool" aria-label="Toggle theme" title="Toggle theme" onClick={onTheme}>{dark?<Sun/>:<Moon/>}</button>
        </div>
      </div>
      <div className="format-row">
      <div ref={strip} className="format-tools studio-scroll">
        {/* Undo / Redo */}
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            disabled={disabled || !editor?.can().undo()}
            onClick={() => editor?.chain().focus().undo().run()}
            aria-label="Undo (Ctrl+Z)"
            title="Undo (Ctrl+Z)"
            className={btnBase}
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={disabled || !editor?.can().redo()}
            onClick={() => editor?.chain().focus().redo().run()}
            aria-label="Redo (Ctrl+Y)"
            title="Redo (Ctrl+Y)"
            className={btnBase}
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="mx-0.5 h-4 w-px shrink-0 bg-[#E2E6EC] dark:bg-[#2A303C]" />

        {/* Block Style Selector */}
        <select
          aria-label="Block style"
          disabled={disabled}
          value={currentBlockStyle}
          onChange={(e) => applyBlockStyle(e.target.value)}
          className="h-7 w-24 shrink-0 rounded border border-[#E2E6EC] bg-white px-1.5 text-xs font-medium text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-[#2A303C] dark:bg-[#1E222B] dark:text-[#F1F5F9]"
        >
          <option value="paragraph">Body</option>
          <option value="h1">Heading 1</option>
          <option value="h2">Heading 2</option>
          <option value="h3">Heading 3</option>
          <option value="quote">Quote</option>
        </select>

        {/* Font Family & Font Size */}
        <select
          aria-label="Selection font family"
          disabled={disabled}
          value={currentFontFamily}
          onChange={(e) => {
            if (!editor) return;
            if (!e.target.value) editor.chain().focus().unsetFontFamily().run();
            else editor.chain().focus().setFontFamily(e.target.value).run();
          }}
          className="h-7 w-[118px] shrink-0 rounded border border-[#E2E6EC] bg-white px-1.5 text-xs text-[#111827] focus:border-[#2563EB] focus:outline-none sm:w-[124px] dark:border-[#2A303C] dark:bg-[#1E222B] dark:text-[#F1F5F9]"
        >
          <option value="">Theme Font</option>
          <option value='"Times New Roman", Times, Georgia, serif'>Times New Roman</option>
          <option value='Georgia, "Times New Roman", serif'>Georgia</option>
          <option value='Garamond, "EB Garamond", Georgia, serif'>Garamond</option>
          <option value="Plus Jakarta Sans, Noto Sans Devanagari, sans-serif">Jakarta Sans</option>
          <option value="Source Serif 4, Noto Sans Devanagari, serif">Source Serif</option>
          <option value="Playfair Display, Noto Sans Devanagari, serif">Playfair</option>
          <option value="JetBrains Mono, monospace">JetBrains Mono</option>
        </select>

        <select
          aria-label="Selection font size"
          data-testid="ribbon-font-size"
          disabled={disabled}
          value={currentFontSize}
          onChange={(e) => {
            if (!editor) return;
            if (e.target.value === '11pt') editor.chain().focus().unsetFontSize().run();
            else editor.chain().focus().setFontSize(e.target.value).run();
          }}
          className="h-7 w-14 shrink-0 rounded border border-[#E2E6EC] bg-white px-1 text-xs tabular-nums text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-[#2A303C] dark:bg-[#1E222B] dark:text-[#F1F5F9]"
        >
          {FONT_SIZE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <div className="mx-0.5 h-4 w-px shrink-0 bg-[#E2E6EC] dark:bg-[#2A303C]" />

        {/* Inline Marks: B I U S Code */}
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            disabled={disabled}
            onClick={() => editor?.chain().focus().toggleBold().run()}
            aria-label="Bold (Ctrl+B)"
            aria-pressed={editor?.isActive('bold') ?? false}
            title="Bold (Ctrl+B)"
            className={`${btnBase} ${editor?.isActive('bold') ? btnActive : ''}`}
          >
            <Bold className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => editor?.chain().focus().toggleItalic().run()}
            aria-label="Italic (Ctrl+I)"
            aria-pressed={editor?.isActive('italic') ?? false}
            title="Italic (Ctrl+I)"
            className={`${btnBase} ${editor?.isActive('italic') ? btnActive : ''}`}
          >
            <Italic className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => editor?.chain().focus().toggleUnderline().run()}
            aria-label="Underline (Ctrl+U)"
            aria-pressed={editor?.isActive('underline') ?? false}
            title="Underline (Ctrl+U)"
            className={`${btnBase} ${editor?.isActive('underline') ? btnActive : ''}`}
          >
            <Underline className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => editor?.chain().focus().toggleStrike().run()}
            aria-label="Strikethrough"
            aria-pressed={editor?.isActive('strike') ?? false}
            title="Strikethrough"
            className={`${btnBase} ${editor?.isActive('strike') ? btnActive : ''}`}
          >
            <Strikethrough className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => editor?.chain().focus().toggleCode().run()}
            aria-label="Inline code"
            aria-pressed={editor?.isActive('code') ?? false}
            title="Inline Code"
            className={`${btnBase} ${editor?.isActive('code') ? btnActive : ''}`}
          >
            <Code className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Text Color & Highlight */}
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            ref={textColorBtnRef}
            type="button"
            disabled={disabled}
            onClick={() => toggleColorMenu('text')}
            aria-label="Text color"
            title="Text Color"
            className={`${btnBase} ${colorMenu === 'text' ? btnActive : ''}`}
          >
            <Palette className="h-3.5 w-3.5" />
          </button>
          <button
            ref={highlightBtnRef}
            type="button"
            disabled={disabled}
            onClick={() => toggleColorMenu('highlight')}
            aria-label="Highlight color"
            title="Highlight Color"
            className={`${btnBase} ${colorMenu === 'highlight' || editor?.isActive('highlight') ? btnActive : ''}`}
          >
            <Highlighter className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="mx-0.5 h-4 w-px shrink-0 bg-[#E2E6EC] dark:bg-[#2A303C]" />

        {/* Alignment & Line Spacing */}
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            disabled={disabled}
            onClick={() => editor?.chain().focus().setTextAlign('left').run()}
            aria-label="Align left"
            aria-pressed={editor?.isActive({ textAlign: 'left' }) ?? false}
            title="Align Left"
            className={`${btnBase} ${editor?.isActive({ textAlign: 'left' }) ? btnActive : ''}`}
          >
            <AlignLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => editor?.chain().focus().setTextAlign('center').run()}
            aria-label="Align center"
            aria-pressed={editor?.isActive({ textAlign: 'center' }) ?? false}
            title="Align Center"
            className={`${btnBase} ${editor?.isActive({ textAlign: 'center' }) ? btnActive : ''}`}
          >
            <AlignCenter className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => editor?.chain().focus().setTextAlign('right').run()}
            aria-label="Align right"
            aria-pressed={editor?.isActive({ textAlign: 'right' }) ?? false}
            title="Align Right"
            className={`${btnBase} ${editor?.isActive({ textAlign: 'right' }) ? btnActive : ''}`}
          >
            <AlignRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => editor?.chain().focus().setTextAlign('justify').run()}
            aria-label="Justify text"
            aria-pressed={editor?.isActive({ textAlign: 'justify' }) ?? false}
            title="Justify"
            className={`${btnBase} ${editor?.isActive({ textAlign: 'justify' }) ? btnActive : ''}`}
          >
            <AlignJustify className="h-3.5 w-3.5" />
          </button>

          <select
            aria-label="Line spacing"
            data-testid="ribbon-line-spacing"
            value={displayedLineHeight}
            onChange={(e) => {
              const val = e.target.value;
              if (val === '__doc_all__') {
                const targetLh = Number(activeBlockLineHeight || settings.lineHeight || 1.65);
                onUpdateSettings({ lineHeight: targetLh });
                editor?.chain().focus().setBlockLineHeight(null).run();
                return;
              }
              if (val === '__reset__') {
                editor?.chain().focus().setBlockLineHeight(null).run();
                return;
              }
              if (editor) {
                editor.chain().focus().setBlockLineHeight(val).run();
              } else {
                onUpdateSettings({ lineHeight: Number(val) });
              }
            }}
            title="Paragraph Line Spacing (applies to selected paragraphs)"
            className="ml-0.5 h-7 w-[64px] shrink-0 rounded border border-[#E2E6EC] bg-white px-1 text-xs tabular-nums text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-[#2A303C] dark:bg-[#1E222B] dark:text-[#F1F5F9]"
          >
            <optgroup label="Selected Paragraph(s)">
              <option value="1.15">1.15×</option>
              <option value="1.5">1.5×</option>
              <option value="1.65">1.65×</option>
              <option value="1.75">1.75×</option>
              <option value="2">2.0×</option>
            </optgroup>
            <optgroup label="Document Default">
              <option value="__reset__">Doc default ({settings.lineHeight || 1.65}×)</option>
              <option value="__doc_all__">Apply to all</option>
            </optgroup>
          </select>
        </div>

        <div className="mx-0.5 h-4 w-px shrink-0 bg-[#E2E6EC] dark:bg-[#2A303C]" />

        {/* Lists & Indentation */}
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            disabled={disabled}
            onClick={() => editor?.chain().focus().toggleBulletList().run()}
            aria-label="Bullet list"
            aria-pressed={editor?.isActive('bulletList') ?? false}
            title="Bullet List"
            className={`${btnBase} ${editor?.isActive('bulletList') ? btnActive : ''}`}
          >
            <List className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => editor?.chain().focus().toggleOrderedList().run()}
            aria-label="Numbered list"
            aria-pressed={editor?.isActive('orderedList') ?? false}
            title="Numbered List"
            className={`${btnBase} ${editor?.isActive('orderedList') ? btnActive : ''}`}
          >
            <ListOrdered className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => editor?.chain().focus().toggleTaskList().run()}
            aria-label="Checklist"
            aria-pressed={editor?.isActive('taskList') ?? false}
            title="Checklist"
            className={`${btnBase} ${editor?.isActive('taskList') ? btnActive : ''}`}
          >
            <CheckSquare className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={disabled}
            data-testid="ribbon-decrease-indent"
            onClick={() => editor?.chain().focus().decreaseIndent().run()}
            aria-label="Decrease paragraph indent (Shift+Tab)"
            title="Decrease Indent (Shift+Tab)"
            className={btnBase}
          >
            <IndentDecrease className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={disabled}
            data-testid="ribbon-increase-indent"
            onClick={() => editor?.chain().focus().increaseIndent().run()}
            aria-label="Increase paragraph indent (Tab)"
            title="Increase Indent (Tab)"
            className={btnBase}
          >
            <IndentIncrease className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="mx-0.5 h-4 w-px shrink-0 bg-[#E2E6EC] dark:bg-[#2A303C]" />

        {/* Quick Insert Buttons + Portal Pro Blocks Dropdown */}
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              if (editor) insertTableAtTopLevel(editor, { rows: 3, cols: 3, withHeaderRow: true });
            }}
            aria-label="Insert table"
            title="Insert 3×3 Smart Table"
            className={btnBase}
          >
            <Table2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={onTriggerImageUpload}
            aria-label="Insert image"
            title="Insert Image (or Paste / Drag & Drop)"
            className={btnBase}
          >
            <ImageIcon className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => editor?.chain().focus().insertPageBreak().run()}
            aria-label="Insert page break"
            title="Insert Page Break (Ctrl+Enter)"
            className={btnBase}
          >
            <Scissors className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={onOpenLinkPrompt}
            aria-label="Insert or edit link (Ctrl+K)"
            aria-pressed={editor?.isActive('link') ?? false}
            title="Insert Link"
            className={`${btnBase} ${editor?.isActive('link') ? btnActive : ''}`}
          >
            <Link2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => editor?.chain().focus().setHorizontalRule().run()}
            aria-label="Insert horizontal divider"
            title="Horizontal Divider"
            className={btnBase}
          >
            <Minus className="h-3.5 w-3.5" />
          </button>

        </div>
      </div>

      {overflow && <button className="studio-tool ribbon-more" aria-label="Scroll formatting tools" title="More formatting tools"
        onClick={()=>{
          const el=strip.current!;
          el.scrollTo({left:el.scrollLeft+el.clientWidth>=el.scrollWidth-2 ? 0 : el.scrollLeft+el.clientWidth*0.8});
        }}><MoreHorizontal size={16}/></button>}
      </div>
      {/* Portal Color / Highlight Popover (never clips inside scrollable ribbon) */}
      {colorMenu &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={colorPortalRef}
            data-testid={`color-popover-${colorMenu}`}
            style={{ top: `${colorCoords.top}px`, left: `${colorCoords.left}px` }}
            className="no-print fixed z-[80] flex flex-col gap-2 rounded-lg border border-[#E2E6EC] bg-white p-2.5 shadow-xl dark:border-[#2A303C] dark:bg-[#1E222B]"
          >
            <div className="flex items-center gap-1.5">
              {(colorMenu === 'text' ? TEXT_COLORS : HIGHLIGHT_COLORS).map((swatch) => (
                <button
                  key={swatch.label}
                  type="button"
                  aria-label={`${colorMenu === 'text' ? 'Text color' : 'Highlight'} ${swatch.label}`}
                  title={swatch.label}
                  onClick={() => {
                    if (!editor) return;
                    if (colorMenu === 'text') {
                      if (!swatch.value) editor.chain().focus().unsetColor().run();
                      else editor.chain().focus().setColor(swatch.value).run();
                    } else {
                      if (!swatch.value) editor.chain().focus().unsetHighlight().run();
                      else editor.chain().focus().setHighlight({ color: swatch.value }).run();
                    }
                    setColorMenu(null);
                  }}
                  className="flex h-5 w-5 items-center justify-center rounded-full border border-[#CBD5E1] text-[10px] font-bold transition-transform hover:scale-110 dark:border-[#475569]"
                  style={{
                    backgroundColor: swatch.value || 'transparent',
                  }}
                >
                  {!swatch.value ? '×' : ''}
                </button>
              ))}
            </div>

            {colorMenu === 'text' && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const cleaned = customHexInput.trim();
                  if (/^#[0-9a-fA-F]{3,6}$/.test(cleaned) && editor) {
                    editor.chain().focus().setColor(cleaned).run();
                    setColorMenu(null);
                  }
                }}
                className="flex items-center gap-1.5 border-t border-[#E2E6EC] pt-2 dark:border-[#2A303C]"
              >
                <input
                  type="color"
                  aria-label="Pick custom text color"
                  value={/^#[0-9a-fA-F]{6}$/.test(customHexInput) ? customHexInput : '#000000'}
                  onChange={(e) => {
                    setCustomHexInput(e.target.value);
                    editor?.chain().focus().setColor(e.target.value).run();
                  }}
                  className="h-6 w-6 shrink-0 cursor-pointer rounded border border-[#E2E6EC] bg-transparent p-0"
                />
                <input
                  type="text"
                  data-testid="custom-text-color-hex"
                  value={customHexInput}
                  onChange={(e) => setCustomHexInput(e.target.value)}
                  placeholder="#000000"
                  aria-label="Custom hex text color"
                  className="h-6 w-20 rounded border border-[#E2E6EC] bg-[#F8F9FB] px-1.5 font-mono text-[11px] text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-[#2A303C] dark:bg-[#161920] dark:text-[#F1F5F9]"
                />
                <button
                  type="submit"
                  className="h-6 rounded bg-[#2563EB] px-2 text-[11px] font-semibold text-white hover:bg-[#1D4ED8]"
                >
                  Apply
                </button>
              </form>
            )}
          </div>,
          document.body
        )}

      {/* Portal + Insert Pro Blocks Dropdown (never clips inside scrollable ribbon) */}
      {insertMenuOpen &&
        editor &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={insertPortalRef}
            role="menu"
            aria-label="Insert pro blocks"
            data-testid="ribbon-insert-dropdown"
            style={{ top: insertCoords.top, left: insertCoords.left, maxHeight:`calc(100dvh - ${insertCoords.top + 10}px)` }}
            className="no-print fixed z-[80] max-h-[calc(100vh-110px)] w-60 max-w-[calc(100vw-16px)] overflow-y-auto rounded-lg border border-[#E2E6EC] bg-white py-1.5 text-xs text-[#111827] shadow-2xl dark:border-[#2A303C] dark:bg-[#1E222B] dark:text-[#F1F5F9]"
          >
            <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
              Layout &amp; Media
            </div>
            <button
              type="button"
              onClick={() => runInsert(onTriggerImageUpload)}
              className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left hover:bg-[#F8F9FB] dark:hover:bg-[#2A303C]"
            >
              <ImageIcon className="h-3.5 w-3.5 text-[#2563EB]" />
              <span>Smart Image (Upload)</span>
            </button>
            <button
              type="button"
              onClick={() =>
                runInsert(() => insertTableAtTopLevel(editor, { rows: 3, cols: 3, withHeaderRow: true }))
              }
              className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left hover:bg-[#F8F9FB] dark:hover:bg-[#2A303C]"
            >
              <Table2 className="h-3.5 w-3.5 text-[#2563EB]" />
              <span>Smart Table (3×3)</span>
            </button>
            <button
              type="button"
              onClick={() => runInsert(() => editor.chain().focus().insertColumns('2-equal').run())}
              className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left hover:bg-[#F8F9FB] dark:hover:bg-[#2A303C]"
            >
              <Columns2 className="h-3.5 w-3.5 text-[#2563EB]" />
              <span>2 Columns (50 / 50)</span>
            </button>
            <button
              type="button"
              onClick={() => runInsert(() => editor.chain().focus().insertColumns('2-sidebar').run())}
              className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left hover:bg-[#F8F9FB] dark:hover:bg-[#2A303C]"
            >
              <Columns2 className="h-3.5 w-3.5 text-[#0F766E]" />
              <span>2 Columns (35 / 65 Sidebar)</span>
            </button>
            <button
              type="button"
              onClick={() => runInsert(() => editor.chain().focus().insertColumns('3-equal').run())}
              className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left hover:bg-[#F8F9FB] dark:hover:bg-[#2A303C]"
            >
              <Columns3 className="h-3.5 w-3.5 text-[#2563EB]" />
              <span>3 Columns Grid</span>
            </button>
            <button
              type="button"
              onClick={() => runInsert(() => editor.chain().focus().insertPageBreak().run())}
              className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left hover:bg-[#F8F9FB] dark:hover:bg-[#2A303C]"
            >
              <Scissors className="h-3.5 w-3.5 text-[#64748B]" />
              <span>Page Break</span>
            </button>
            <button
              type="button"
              data-testid="insert-section-break-btn"
              onClick={() => runInsert(() => editor.chain().focus().insertSectionBreak().run())}
              className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left hover:bg-[#F8F9FB] dark:hover:bg-[#2A303C]"
            >
              <SeparatorHorizontal className="h-3.5 w-3.5 text-[#4338CA]" />
              <span>Section Break (Next Page)</span>
            </button>

            <div className="my-1 border-t border-[#E2E6EC] dark:border-[#2A303C]" />
            <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
              Pro Publishing &amp; Technical
            </div>
            <button
              type="button"
              onClick={() => runInsert(() => editor.chain().focus().insertCallout('info').run())}
              className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left hover:bg-[#F8F9FB] dark:hover:bg-[#2A303C]"
            >
              <Info className="h-3.5 w-3.5 text-[#2563EB]" />
              <span>Callout Box</span>
            </button>
            <button
              type="button"
              onClick={() => runInsert(() => editor.chain().focus().insertSmartCodeBlock('typescript').run())}
              className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left hover:bg-[#F8F9FB] dark:hover:bg-[#2A303C]"
            >
              <Code2 className="h-3.5 w-3.5 text-[#7E22CE]" />
              <span>Code Block (Syntax)</span>
            </button>
            <button
              type="button"
              onClick={() => runInsert(() => editor.chain().focus().insertMathBlock().run())}
              className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left hover:bg-[#F8F9FB] dark:hover:bg-[#2A303C]"
            >
              <Sigma className="h-3.5 w-3.5 text-[#0F766E]" />
              <span>Math Equation (LaTeX)</span>
            </button>
            <button
              type="button"
              onClick={() => runInsert(() => editor.chain().focus().insertInlineMath('E = mc^2').run())}
              className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left hover:bg-[#F8F9FB] dark:hover:bg-[#2A303C]"
            >
              <Sigma className="h-3.5 w-3.5 text-[#64748B]" />
              <span>Inline Math ($...$)</span>
            </button>
            <button
              type="button"
              onClick={() => runInsert(() => editor.chain().focus().insertMermaidDiagram().run())}
              className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left hover:bg-[#F8F9FB] dark:hover:bg-[#2A303C]"
            >
              <GitBranch className="h-3.5 w-3.5 text-[#B45309]" />
              <span>Mermaid Diagram</span>
            </button>
            <button
              type="button"
              onClick={() => runInsert(() => editor.chain().focus().insertChartBlock('bar').run())}
              className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left hover:bg-[#F8F9FB] dark:hover:bg-[#2A303C]"
            >
              <BarChart3 className="h-3.5 w-3.5 text-[#2563EB]" />
              <span>Embedded SVG Chart</span>
            </button>
            <button
              type="button"
              onClick={() => runInsert(() => editor.chain().focus().insertSignatureBlock().run())}
              className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left hover:bg-[#F8F9FB] dark:hover:bg-[#2A303C]"
            >
              <PenTool className="h-3.5 w-3.5 text-[#111827] dark:text-[#F1F5F9]" />
              <span>Digital Signature</span>
            </button>
            <button
              type="button"
              onClick={() => runInsert(() => editor.chain().focus().insertTocBlock().run())}
              className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left hover:bg-[#F8F9FB] dark:hover:bg-[#2A303C]"
            >
              <ListTree className="h-3.5 w-3.5 text-[#15803D]" />
              <span>Auto Table of Contents</span>
            </button>
            <button
              type="button"
              data-testid="insert-dot-leader-btn"
              onClick={() => runInsert(() => editor.chain().focus().insertDotLeaderRow().run())}
              className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left hover:bg-[#F8F9FB] dark:hover:bg-[#2A303C]"
            >
              <MoreHorizontal className="h-3.5 w-3.5 text-[#0F766E]" />
              <span>Dot-Leader Row (TOC / LOF)</span>
            </button>
          </div>,
          document.body
        )}
    </div>
  );
}
