import { useState, type ReactNode } from 'react';
import {
  BookOpen,
  ChevronDown,
  FileStack,
  History,
  LayoutTemplate,
  MessageSquare,
  Palette,
  Plus,
  Ruler,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Type,
  Variable,
  X,
} from 'lucide-react';
import { DOCUMENT_STYLE_PRESETS } from '../data/stylePresets';
import type {
  AccentTone,
  CoverPageLayout,
  DarkPaperMode,
  DocumentSnapshot,
  FontTheme,
  PageMarginPreset,
  PageNumberFormat,
  PageNumberPosition,
  PageOrientation,
  PageSettings,
  PaperSize,
  RightInspectorTab,
  StudioDocument,
  ThemeMode,
  TrackedChangeItem,
  WatermarkPreset,
} from '../types/document';
import type { AiStatusResponse } from '../utils/aiClient';
import {
  ACCENT_PRESETS,
  countSectionsInHtml,
  resolveAccentHex,
} from '../utils/documentEngine';
import { BUILTIN_VARIABLE_DOCS } from '../utils/smartVariables';
import { AiCopilotPanel } from './inspector/AiCopilotPanel';
import { CommentsPanel } from './inspector/CommentsPanel';
import { HistoryPanel } from './inspector/HistoryPanel';

interface RightInspectorProps {
  open: boolean;
  onClose?: () => void;
  activeTab: RightInspectorTab;
  onTabChange: (tab: RightInspectorTab) => void;
  doc: StudioDocument;
  settings: PageSettings;
  variables: Record<string, string>;
  onUpdateSettings: (patch: Partial<PageSettings>) => void;
  onUpdateVariables: (variables: Record<string, string>) => void;
  onInsertToken: (token: string) => void;
  theme: ThemeMode;
  darkPaperMode: DarkPaperMode;
  onDarkPaperModeChange: (mode: DarkPaperMode) => void;
  // History props
  snapshots: DocumentSnapshot[];
  onSaveCheckpoint: (label: string) => void;
  onRestoreSnapshot: (snapshot: DocumentSnapshot) => void;
  onDeleteSnapshot: (snapshotId: string) => void;
  // Comments & Tracked Changes props
  trackedChanges: TrackedChangeItem[];
  activeCommentId: string | null;
  pendingCommentAnchor: string | null;
  onSubmitNewComment: (body: string) => void;
  onCancelPendingComment: () => void;
  onReplyComment: (commentId: string, body: string) => void;
  onToggleResolveComment: (commentId: string) => void;
  onDeleteComment: (commentId: string) => void;
  onJumpToComment: (commentId: string) => void;
  onAcceptChange: (changeId: string) => void;
  onRejectChange: (changeId: string) => void;
  onAcceptAllChanges: () => void;
  onRejectAllChanges: () => void;
  onJumpToChange: (from: number, to: number) => void;
  // AI Copilot props
  aiStatus: AiStatusResponse;
  onAiInsertMarkdown: (markdown: string, mode: 'insert' | 'replace') => void;
}

interface AccordionSectionProps {
  id: string;
  title: string;
  icon: typeof Palette;
  open: boolean;
  onToggle: () => void;
  rightSlot?: ReactNode;
  children: ReactNode;
}

function AccordionSection({
  id,
  title,
  icon: Icon,
  open,
  onToggle,
  rightSlot,
  children,
}: AccordionSectionProps) {
  return (
    <section className="rounded-lg border border-[#E2E6EC] bg-white/75 dark:border-[#2A303C] dark:bg-[#1A1E27]">
      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <button
          type="button"
          data-testid={`accordion-toggle-${id}`}
          aria-expanded={open}
          onClick={onToggle}
          className="flex min-w-0 flex-1 items-center gap-2 text-left text-[11.5px] font-semibold text-[#111827] hover:text-[#2563EB] dark:text-[#F1F5F9] dark:hover:text-[#60A5FA]"
        >
          <Icon className="h-3.5 w-3.5 shrink-0 text-[#64748B] dark:text-[#94A3B8]" />
          <span className="truncate">{title}</span>
          <ChevronDown
            className={`ml-auto h-3.5 w-3.5 shrink-0 text-[#94A3B8] transition-transform duration-150 ${
              open ? 'rotate-180' : ''
            }`}
          />
        </button>
        {rightSlot}
      </div>
      {open && (
        <div
          data-testid={`accordion-body-${id}`}
          className="space-y-3 border-t border-[#E2E6EC]/80 px-3 py-3 dark:border-[#2A303C]/80"
        >
          {children}
        </div>
      )}
    </section>
  );
}

export function RightInspector({
  open,
  onClose,
  activeTab,
  onTabChange,
  doc,
  settings,
  variables,
  onUpdateSettings,
  onUpdateVariables,
  onInsertToken,
  theme,
  darkPaperMode,
  onDarkPaperModeChange,
  snapshots,
  onSaveCheckpoint,
  onRestoreSnapshot,
  onDeleteSnapshot,
  trackedChanges,
  activeCommentId,
  pendingCommentAnchor,
  onSubmitNewComment,
  onCancelPendingComment,
  onReplyComment,
  onToggleResolveComment,
  onDeleteComment,
  onJumpToComment,
  onAcceptChange,
  onRejectChange,
  onAcceptAllChanges,
  onRejectAllChanges,
  onJumpToChange,
  aiStatus,
  onAiInsertMarkdown,
}: RightInspectorProps) {
  const [newVarKey, setNewVarKey] = useState('');
  const [newVarValue, setNewVarValue] = useState('');
  const [sectionScope, setSectionScope] = useState<'all' | number>('all');

  const sectionCount = countSectionsInHtml(doc.contentHtml);
  const activeSectionIdx =
    sectionScope !== 'all' && sectionScope < sectionCount ? sectionScope : null;
  const activeSectionCfg =
    activeSectionIdx !== null ? settings.sectionSettings?.[activeSectionIdx] : undefined;

  const updateActiveSectionCfg = (patch: {
    pageNumberFormat?: PageNumberFormat;
    restartNumbering?: boolean;
    startAt?: number;
    header?: PageSettings['header'];
    footer?: PageSettings['footer'];
  }) => {
    if (activeSectionIdx === null) return;
    const prevAll = settings.sectionSettings ?? {};
    const prevSec = prevAll[activeSectionIdx] ?? {};
    onUpdateSettings({
      sectionSettings: {
        ...prevAll,
        [activeSectionIdx]: { ...prevSec, ...patch },
      },
    });
  };

  const handleWatermarkImageUpload = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onUpdateSettings({
          watermark: {
            ...watermark,
            mode: 'image',
            imageDataUrl: reader.result,
            imageScalePct: watermark.imageScalePct ?? 55,
            imageWashout: watermark.imageWashout !== false,
            opacity: watermark.opacity ?? 0.12,
          },
        });
      }
    };
    reader.readAsDataURL(file);
  };
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    presets: true,
    page: true,
    typography: true,
    headerFooter: false,
    cover: true,
    pagination: true,
    watermark: false,
    variables: false,
  });

  if (!open) return null;

  const toggleSection = (key: string) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const activeHex = resolveAccentHex(settings);
  const coverPage = settings.coverPage ?? {
    enabled: false,
    layout: 'executive' as CoverPageLayout,
    eyebrow: '',
    author: '',
    date: '{{today}}',
    hideTitleBannerWithCover: true,
  };
  const watermark = settings.watermark ?? {
    preset: 'none' as WatermarkPreset,
    customText: '',
    opacity: 0.12,
    color: '#64748B',
  };

  const pageNumberPosition: PageNumberPosition = settings.pageNumberPosition ?? 'center';
  const pageNumberFormat: PageNumberFormat = settings.pageNumberFormat ?? 'page_x_of_y';
  const excludeCoverFromPageNumbers = settings.excludeCoverFromPageNumbers !== false;
  const hideTitleBannerWithCover = coverPage.hideTitleBannerWithCover !== false;

  const labelClass = 'block text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8]';
  const inputClass =
    'mt-1 w-full rounded-md border border-[#E2E6EC] bg-white px-2.5 py-1.5 text-xs text-[#111827] placeholder:text-[#94A3B8] focus:border-[#2563EB] focus:outline-none dark:border-[#2A303C] dark:bg-[#1E222B] dark:text-[#F1F5F9]';

  const handleAddVariable = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedKey = newVarKey
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_.-]+/g, '_')
      .replace(/^_+|_+$/g, '');
    if (!cleanedKey) return;
    onUpdateVariables({
      ...variables,
      [cleanedKey]: newVarValue.trim() || 'Value',
    });
    setNewVarKey('');
    setNewVarValue('');
  };

  const customEntries = Object.entries(variables ?? {});
  const reviewCount =
    (doc.comments ?? []).filter((c) => !c.resolved).length + trackedChanges.length;

  const tabs: Array<{
    id: RightInspectorTab;
    label: string;
    icon: typeof Palette;
    badge?: number;
  }> = [
    { id: 'design', label: 'Design', icon: Palette },
    { id: 'pro', label: 'Pro', icon: SlidersHorizontal },
    { id: 'history', label: 'History', icon: History },
    { id: 'comments', label: 'Review', icon: MessageSquare, badge: reviewCount },
    { id: 'ai', label: 'AI', icon: Sparkles },
  ];

  return (
    <aside
      aria-label="Document inspector"
      data-testid="right-inspector"
      className="no-print fixed inset-y-0 right-0 z-50 flex w-[min(88vw,320px)] shrink-0 flex-col border-l border-[#E2E6EC] bg-[#F8F9FB] shadow-2xl lg:static lg:z-auto lg:w-[304px] lg:shadow-none dark:border-[#2A303C] dark:bg-[#161920]"
    >
      {/* Mobile Drawer Header */}
      <div className="flex items-center justify-between border-b border-[#E2E6EC] px-3 py-2 lg:hidden dark:border-[#2A303C]">
        <span className="text-xs font-bold tracking-tight text-[#111827] dark:text-[#F1F5F9]">
          Document Inspector
        </span>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close inspector drawer"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#64748B] hover:bg-[#E2E6EC]/70 hover:text-[#111827] dark:text-[#94A3B8] dark:hover:bg-[#2A303C]"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Compact 5-Tab Navigation Bar */}
      <div
        role="tablist"
        aria-label="Inspector sections"
        className="grid shrink-0 grid-cols-5 gap-0.5 border-b border-[#E2E6EC] bg-[#F1F4F8] p-1 dark:border-[#2A303C] dark:bg-[#12151C]"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`inspector-tab-${tab.id}`}
              onClick={() => onTabChange(tab.id)}
              className={`relative flex flex-col items-center justify-center gap-0.5 rounded-md py-1.5 text-[10.5px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-blue-600 ${
                active
                  ? 'bg-white text-[#111827] shadow-xs dark:bg-[#1E222B] dark:text-[#F1F5F9]'
                  : 'text-[#64748B] hover:text-[#111827] dark:text-[#94A3B8] dark:hover:text-[#F1F5F9]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
              {typeof tab.badge === 'number' && tab.badge > 0 && (
                <span className="absolute right-1 top-0.5 rounded-full bg-[#2563EB] px-1 text-[9px] font-bold leading-3.5 text-white tabular-nums">
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Scrollable Inspector Body */}
      <div className="studio-scroll flex-1 overflow-y-auto">
        {activeTab === 'design' && (
          <div className="space-y-2.5 p-3">
            {/* 1. Style Presets Accordion */}
            <AccordionSection
              id="presets"
              title="Style Presets"
              icon={LayoutTemplate}
              open={openSections.presets}
              onToggle={() => toggleSection('presets')}
            >
              <div className="space-y-1.5">
                {DOCUMENT_STYLE_PRESETS.map((preset) => {
                  const isActive = settings.stylePreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      data-testid={`style-preset-${preset.id}`}
                      onClick={() => onUpdateSettings(preset.patch)}
                      aria-pressed={isActive}
                      className={`flex w-full items-center gap-2.5 rounded-md border px-2.5 py-2 text-left transition-colors ${
                        isActive
                          ? 'border-[#2563EB] bg-[#EFF6FF]/80 dark:border-[#3B82F6] dark:bg-blue-500/15'
                          : 'border-[#E2E6EC] bg-white hover:border-[#CBD5E1] dark:border-[#2A303C] dark:bg-[#1E222B] dark:hover:border-[#3B4454]'
                      }`}
                    >
                      <span className="flex shrink-0 flex-col gap-0.5">
                        <span
                          className="h-2.5 w-2.5 rounded-full border border-black/15"
                          style={{ backgroundColor: preset.swatches[0] }}
                        />
                        <span
                          className="h-2.5 w-2.5 rounded-full border border-black/15"
                          style={{ backgroundColor: preset.swatches[1] }}
                        />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-xs font-semibold text-[#111827] dark:text-[#F1F5F9]">
                          {preset.name}
                        </span>
                        <span className="block truncate text-[10.5px] text-[#64748B] dark:text-[#94A3B8]">
                          {preset.tagline}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </AccordionSection>

            {/* 2. Page & Margins Accordion */}
            <AccordionSection
              id="page"
              title="Page & Margins"
              icon={Ruler}
              open={openSections.page}
              onToggle={() => toggleSection('page')}
            >
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="insp-paper-size" className={labelClass}>
                    Paper Size
                  </label>
                  <select
                    id="insp-paper-size"
                    value={settings.paperSize}
                    onChange={(e) => onUpdateSettings({ paperSize: e.target.value as PaperSize })}
                    className={inputClass}
                  >
                    <option value="a4">A4 (210×297)</option>
                    <option value="letter">US Letter</option>
                    <option value="legal">US Legal</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="insp-orientation" className={labelClass}>
                    Orientation
                  </label>
                  <select
                    id="insp-orientation"
                    value={settings.orientation}
                    onChange={(e) =>
                      onUpdateSettings({ orientation: e.target.value as PageOrientation })
                    }
                    className={inputClass}
                  >
                    <option value="portrait">Portrait</option>
                    <option value="landscape">Landscape</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="insp-margins" className={labelClass}>
                  Margins
                </label>
                <select
                  id="insp-margins"
                  value={settings.margins}
                  onChange={(e) =>
                    onUpdateSettings({ margins: e.target.value as PageMarginPreset })
                  }
                  className={inputClass}
                >
                  <option value="compact">Compact (14 mm)</option>
                  <option value="standard">Standard (22 mm)</option>
                  <option value="wide">Wide (30 mm)</option>
                  <option value="custom">Custom (mm)</option>
                </select>
              </div>

              {settings.margins === 'custom' && (
                <div className="grid grid-cols-2 gap-2 rounded-md border border-[#E2E6EC] bg-[#F8F9FB] p-2.5 dark:border-[#2A303C] dark:bg-[#161920]">
                  {(['top', 'right', 'bottom', 'left'] as const).map((side) => (
                    <div key={side}>
                      <label
                        htmlFor={`insp-margin-${side}`}
                        className="block text-[10.5px] capitalize text-[#64748B] dark:text-[#94A3B8]"
                      >
                        {side} (mm)
                      </label>
                      <input
                        id={`insp-margin-${side}`}
                        type="number"
                        min={8}
                        max={60}
                        value={settings.customMargins[side]}
                        onChange={(e) =>
                          onUpdateSettings({
                            customMargins: {
                              ...settings.customMargins,
                              [side]: Number(e.target.value) || 14,
                            },
                          })
                        }
                        className="mt-0.5 w-full rounded border border-[#E2E6EC] bg-white px-2 py-1 text-xs tabular-nums text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-[#2A303C] dark:bg-[#1E222B] dark:text-[#F1F5F9]"
                      />
                    </div>
                  ))}
                </div>
              )}
            </AccordionSection>

            {/* 3. Typography & Ink Accordion */}
            <AccordionSection
              id="typography"
              title="Typography & Ink"
              icon={Type}
              open={openSections.typography}
              onToggle={() => toggleSection('typography')}
            >
              <div>
                <label htmlFor="insp-font-theme" className={labelClass}>
                  Document Font Theme
                </label>
                <select
                  id="insp-font-theme"
                  value={settings.fontTheme}
                  onChange={(e) => onUpdateSettings({ fontTheme: e.target.value as FontTheme })}
                  className={inputClass}
                >
                  <option value="modern">Modern Sans (Jakarta)</option>
                  <option value="academic">Academic Classic (Times New Roman)</option>
                  <option value="editorial">Editorial Serif (Playfair + Source)</option>
                  <option value="technical">Technical Mono (JetBrains)</option>
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <span className={labelClass}>Accent Ink</span>
                  <span className="font-mono text-[10.5px] text-[#64748B] tabular-nums dark:text-[#94A3B8]">
                    {activeHex}
                  </span>
                </div>
                <div className="mt-2 grid grid-cols-5 gap-2">
                  {(Object.keys(ACCENT_PRESETS) as AccentTone[]).map((tone) => {
                    const selected = !settings.customAccentHex && settings.accent === tone;
                    return (
                      <button
                        key={tone}
                        type="button"
                        onClick={() =>
                          onUpdateSettings({ accent: tone, customAccentHex: undefined })
                        }
                        aria-label={`Set accent ink to ${ACCENT_PRESETS[tone].label}`}
                        aria-pressed={selected}
                        title={ACCENT_PRESETS[tone].label}
                        className={`h-7 w-7 rounded-full border transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                          selected
                            ? 'scale-110 ring-2 ring-[#2563EB] ring-offset-2 dark:ring-offset-[#161920]'
                            : 'border-black/15 hover:scale-105 dark:border-white/20'
                        }`}
                        style={{ backgroundColor: ACCENT_PRESETS[tone].hex }}
                      />
                    );
                  })}

                  <label
                    title="Custom hex ink color"
                    className="relative flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-dashed border-[#94A3B8] text-[11px] font-bold text-[#64748B] hover:border-[#2563EB] dark:text-[#94A3B8]"
                  >
                    <span aria-hidden="true">+</span>
                    <input
                      type="color"
                      aria-label="Pick custom accent hex color"
                      value={activeHex}
                      onChange={(e) => onUpdateSettings({ customAccentHex: e.target.value })}
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>

              {theme === 'dark' && (
                <div className="pt-1">
                  <span className={labelClass}>Dark Mode Paper Surface</span>
                  <div className="mt-1.5 grid grid-cols-2 gap-1 rounded-md border border-[#2A303C] bg-[#0F1115] p-0.5">
                    <button
                      type="button"
                      onClick={() => onDarkPaperModeChange('white')}
                      aria-pressed={darkPaperMode === 'white'}
                      className={`rounded py-1 text-[11.5px] font-semibold transition-colors ${
                        darkPaperMode === 'white'
                          ? 'bg-[#1E222B] text-[#F1F5F9]'
                          : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                      }`}
                    >
                      White Paper
                    </button>
                    <button
                      type="button"
                      onClick={() => onDarkPaperModeChange('night')}
                      aria-pressed={darkPaperMode === 'night'}
                      className={`rounded py-1 text-[11.5px] font-semibold transition-colors ${
                        darkPaperMode === 'night'
                          ? 'bg-[#1E222B] text-[#F1F5F9]'
                          : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                      }`}
                    >
                      Night Paper
                    </button>
                  </div>
                </div>
              )}
            </AccordionSection>

            {/* 4. Header, Footer & Page Numbers Accordion */}
            <AccordionSection
              id="headerFooter"
              title="Header, Footer & Page Numbers"
              icon={FileStack}
              open={openSections.headerFooter}
              onToggle={() => toggleSection('headerFooter')}
            >
              {sectionCount > 1 && (
                <div className="rounded-md border border-[#CBD5E1] bg-[#EFF6FF]/60 p-2 dark:border-[#2A303C] dark:bg-blue-500/10">
                  <label htmlFor="insp-section-scope" className={labelClass}>
                    Apply to
                  </label>
                  <select
                    id="insp-section-scope"
                    data-testid="section-scope-select"
                    value={activeSectionIdx === null ? 'all' : String(activeSectionIdx)}
                    onChange={(e) =>
                      setSectionScope(e.target.value === 'all' ? 'all' : Number(e.target.value))
                    }
                    className={inputClass}
                  >
                    <option value="all">Whole Document</option>
                    {Array.from({ length: sectionCount }, (_, idx) => (
                      <option key={idx} value={String(idx)}>
                        Section {idx + 1}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <div className={labelClass}>
                  Running Header (Left · Center · Right)
                  {activeSectionIdx !== null ? ` — Sec ${activeSectionIdx + 1}` : ''}
                </div>
                <div className="mt-1 grid grid-cols-3 gap-1.5">
                  {(['left', 'center', 'right'] as const).map((zone) => {
                    const currentHeader =
                      activeSectionIdx !== null
                        ? activeSectionCfg?.header ?? settings.header
                        : settings.header;
                    return (
                      <input
                        key={zone}
                        type="text"
                        value={currentHeader[zone]}
                        onChange={(e) => {
                          const nextHeader = { ...currentHeader, [zone]: e.target.value };
                          if (activeSectionIdx !== null) {
                            updateActiveSectionCfg({ header: nextHeader });
                          } else {
                            onUpdateSettings({ header: nextHeader });
                          }
                        }}
                        placeholder={zone[0].toUpperCase() + zone.slice(1)}
                        aria-label={`Running header ${zone}`}
                        className="w-full rounded-md border border-[#E2E6EC] bg-white px-2 py-1 text-[11.5px] text-[#111827] placeholder:text-[#94A3B8] focus:border-[#2563EB] focus:outline-none dark:border-[#2A303C] dark:bg-[#1E222B] dark:text-[#F1F5F9]"
                      />
                    );
                  })}
                </div>
              </div>

              <div>
                <div className={labelClass}>
                  Running Footer (Left · Center · Right)
                  {activeSectionIdx !== null ? ` — Sec ${activeSectionIdx + 1}` : ''}
                </div>
                <div className="mt-1 grid grid-cols-3 gap-1.5">
                  {(['left', 'center', 'right'] as const).map((zone) => {
                    const currentFooter =
                      activeSectionIdx !== null
                        ? activeSectionCfg?.footer ?? settings.footer
                        : settings.footer;
                    return (
                      <input
                        key={zone}
                        type="text"
                        value={currentFooter[zone]}
                        onChange={(e) => {
                          const nextFooter = { ...currentFooter, [zone]: e.target.value };
                          if (activeSectionIdx !== null) {
                            updateActiveSectionCfg({ footer: nextFooter });
                          } else {
                            onUpdateSettings({ footer: nextFooter });
                          }
                        }}
                        placeholder={zone[0].toUpperCase() + zone.slice(1)}
                        aria-label={`Running footer ${zone}`}
                        className="w-full rounded-md border border-[#E2E6EC] bg-white px-2 py-1 text-[11.5px] text-[#111827] placeholder:text-[#94A3B8] focus:border-[#2563EB] focus:outline-none dark:border-[#2A303C] dark:bg-[#1E222B] dark:text-[#F1F5F9]"
                      />
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2.5 border-t border-[#E2E6EC] pt-2.5 dark:border-[#2A303C]">
                <label className="flex items-center gap-2 text-xs font-medium text-[#111827] dark:text-[#F1F5F9]">
                  <input
                    type="checkbox"
                    data-testid="toggle-page-numbers"
                    checked={settings.showPageNumbers}
                    onChange={(e) => onUpdateSettings({ showPageNumbers: e.target.checked })}
                    className="h-3.5 w-3.5 rounded border-[#CBD5E1] accent-[#2563EB]"
                  />
                  <span>Show page numbers</span>
                </label>

                {settings.showPageNumbers && (
                  <div className="space-y-2.5 rounded-md border border-[#E2E6EC] bg-[#F8F9FB] p-2.5 dark:border-[#2A303C] dark:bg-[#161920]">
                    {activeSectionIdx === null && (
                      <div>
                        <span className={labelClass}>Page Number Position</span>
                        <div className="mt-1 grid grid-cols-3 gap-1">
                          {(['left', 'center', 'right'] as const).map((pos) => (
                            <button
                              key={pos}
                              type="button"
                              data-testid={`page-num-pos-${pos}`}
                              onClick={() => onUpdateSettings({ pageNumberPosition: pos })}
                              aria-pressed={pageNumberPosition === pos}
                              className={`rounded border px-2 py-1 text-[11px] font-semibold capitalize transition-colors ${
                                pageNumberPosition === pos
                                  ? 'border-[#2563EB] bg-[#EFF6FF] text-[#2563EB] dark:bg-blue-500/20 dark:text-[#60A5FA]'
                                  : 'border-[#E2E6EC] bg-white text-[#475569] hover:bg-[#F1F5F9] dark:border-[#2A303C] dark:bg-[#1E222B] dark:text-[#94A3B8]'
                              }`}
                            >
                              {pos}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div>
                      <label htmlFor="insp-page-num-format" className={labelClass}>
                        Page Number Format
                        {activeSectionIdx !== null ? ` (Section ${activeSectionIdx + 1})` : ''}
                      </label>
                      <select
                        id="insp-page-num-format"
                        data-testid="page-num-format-select"
                        value={
                          activeSectionIdx !== null
                            ? activeSectionCfg?.pageNumberFormat ?? pageNumberFormat
                            : pageNumberFormat
                        }
                        onChange={(e) => {
                          const fmt = e.target.value as PageNumberFormat;
                          if (activeSectionIdx !== null) {
                            updateActiveSectionCfg({ pageNumberFormat: fmt });
                          } else {
                            onUpdateSettings({ pageNumberFormat: fmt });
                          }
                        }}
                        className={inputClass}
                      >
                        <option value="page_x_of_y">Page 1 of 11</option>
                        <option value="x_slash_y">1 / 11</option>
                        <option value="number">1, 2, 3</option>
                        <option value="roman_lower">Roman Lower (i, ii, iii)</option>
                        <option value="roman_upper">Roman Upper (I, II, III)</option>
                        <option value="alpha_upper">Letters (A, B, C)</option>
                        <option value="custom">Custom Pattern…</option>
                      </select>
                    </div>

                    {activeSectionIdx !== null && (
                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <label className="flex items-center gap-2 text-[11.5px] text-[#111827] dark:text-[#F1F5F9]">
                          <input
                            type="checkbox"
                            data-testid="section-restart-numbering"
                            checked={Boolean(activeSectionCfg?.restartNumbering)}
                            onChange={(e) =>
                              updateActiveSectionCfg({
                                restartNumbering: e.target.checked,
                                startAt: activeSectionCfg?.startAt ?? 1,
                              })
                            }
                            className="h-3.5 w-3.5 rounded border-[#CBD5E1] accent-[#2563EB]"
                          />
                          <span>Restart numbering at</span>
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={999}
                          disabled={!activeSectionCfg?.restartNumbering}
                          data-testid="section-start-at-input"
                          value={activeSectionCfg?.startAt ?? 1}
                          onChange={(e) =>
                            updateActiveSectionCfg({
                              startAt: Math.max(1, Number(e.target.value) || 1),
                            })
                          }
                          aria-label="Section start page number"
                          className="w-14 rounded border border-[#E2E6EC] bg-white px-2 py-0.5 text-center text-xs tabular-nums text-[#111827] disabled:opacity-45 dark:border-[#2A303C] dark:bg-[#1E222B] dark:text-[#F1F5F9]"
                        />
                      </div>
                    )}

                    {(activeSectionIdx === null ? pageNumberFormat : activeSectionCfg?.pageNumberFormat ?? pageNumberFormat) === 'custom' && (
                      <div>
                        <label htmlFor="insp-page-num-custom" className={labelClass}>
                          Custom Pattern ({'{{page}}'}, {'{{total_pages}}'})
                        </label>
                        <input
                          id="insp-page-num-custom"
                          type="text"
                          value={settings.pageNumberCustomPattern ?? '— {{page}} —'}
                          onChange={(e) =>
                            onUpdateSettings({ pageNumberCustomPattern: e.target.value })
                          }
                          placeholder="— {{page}} —"
                          className={inputClass}
                        />
                      </div>
                    )}

                    {coverPage.enabled && (
                      <label className="flex items-center gap-2 text-[11.5px] text-[#111827] dark:text-[#F1F5F9]">
                        <input
                          type="checkbox"
                          data-testid="toggle-exclude-cover-num"
                          checked={excludeCoverFromPageNumbers}
                          onChange={(e) =>
                            onUpdateSettings({ excludeCoverFromPageNumbers: e.target.checked })
                          }
                          className="h-3.5 w-3.5 rounded border-[#CBD5E1] accent-[#2563EB]"
                        />
                        <span>Start page 1 after Cover Page</span>
                      </label>
                    )}
                  </div>
                )}

                <label className="flex items-center gap-2 text-xs text-[#111827] dark:text-[#F1F5F9]">
                  <input
                    type="checkbox"
                    data-testid="toggle-different-first-page"
                    checked={settings.differentFirstPage}
                    onChange={(e) =>
                      onUpdateSettings({
                        differentFirstPage: e.target.checked,
                        differentFirstPageStartNumber: e.target.checked
                          ? settings.differentFirstPageStartNumber ?? 1
                          : null,
                      })
                    }
                    className="h-3.5 w-3.5 rounded border-[#CBD5E1] accent-[#2563EB]"
                  />
                  <span>Different first page (hide header/footer on p.1)</span>
                </label>

                {settings.differentFirstPage && (
                  <div className="ml-5 flex items-center justify-between gap-2 rounded-md border border-[#E2E6EC] bg-[#F8F9FB] px-2.5 py-1.5 dark:border-[#2A303C] dark:bg-[#161920]">
                    <label className="flex items-center gap-1.5 text-[11px] text-[#334155] dark:text-[#CBD5E1]">
                      <input
                        type="checkbox"
                        data-testid="toggle-page2-start-num"
                        checked={typeof settings.differentFirstPageStartNumber === 'number'}
                        onChange={(e) =>
                          onUpdateSettings({
                            differentFirstPageStartNumber: e.target.checked ? 1 : null,
                          })
                        }
                        className="h-3.5 w-3.5 rounded border-[#CBD5E1] accent-[#2563EB]"
                      />
                      <span>Start Page 2 numbering at:</span>
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={999}
                      disabled={typeof settings.differentFirstPageStartNumber !== 'number'}
                      data-testid="page2-start-num-input"
                      value={settings.differentFirstPageStartNumber ?? 1}
                      onChange={(e) =>
                        onUpdateSettings({
                          differentFirstPageStartNumber: Math.max(1, Number(e.target.value) || 1),
                        })
                      }
                      aria-label="Start Page 2 numbering at"
                      className="w-12 rounded border border-[#E2E6EC] bg-white px-1.5 py-0.5 text-center text-xs tabular-nums text-[#111827] disabled:opacity-45 dark:border-[#2A303C] dark:bg-[#1E222B] dark:text-[#F1F5F9]"
                    />
                  </div>
                )}
              </div>
            </AccordionSection>
          </div>
        )}

        {activeTab === 'pro' && (
          <div className="space-y-2.5 p-3">
            {/* 1. Cover Page Builder Accordion */}
            <AccordionSection
              id="cover"
              title="Cover Page Builder"
              icon={BookOpen}
              open={openSections.cover}
              onToggle={() => toggleSection('cover')}
              rightSlot={
                <label className="inline-flex shrink-0 items-center gap-1.5 text-[11px] font-medium text-[#111827] dark:text-[#F1F5F9]">
                  <input
                    type="checkbox"
                    data-testid="toggle-cover-page"
                    checked={coverPage.enabled}
                    onChange={(e) =>
                      onUpdateSettings({
                        coverPage: { ...coverPage, enabled: e.target.checked },
                      })
                    }
                    className="h-3.5 w-3.5 rounded border-[#CBD5E1] accent-[#2563EB]"
                  />
                  <span>On</span>
                </label>
              }
            >
              {!coverPage.enabled ? (
                <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                  Enable Cover Page to render a dedicated publication title sheet on Page 1 with zero headers or footers.
                </p>
              ) : (
                <div className="space-y-2.5">
                  <div>
                    <span className={labelClass}>Cover Layout</span>
                    <div className="mt-1.5 grid grid-cols-3 gap-1">
                      {(
                        [
                          ['executive', 'Executive'],
                          ['split', 'Accent Split'],
                          ['editorial', 'Editorial'],
                        ] as const
                      ).map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() =>
                            onUpdateSettings({
                              coverPage: { ...coverPage, layout: id },
                            })
                          }
                          aria-pressed={coverPage.layout === id}
                          className={`rounded border px-1.5 py-1.5 text-[10.5px] font-semibold transition-colors ${
                            coverPage.layout === id
                              ? 'border-[#2563EB] bg-[#EFF6FF] text-[#2563EB] dark:bg-blue-500/20 dark:text-[#60A5FA]'
                              : 'border-[#E2E6EC] text-[#475569] hover:bg-[#F8F9FB] dark:border-[#2A303C] dark:text-[#94A3B8] dark:hover:bg-[#2A303C]'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label htmlFor="insp-cover-eyebrow" className={labelClass}>
                      Eyebrow / Category
                    </label>
                    <input
                      id="insp-cover-eyebrow"
                      type="text"
                      value={coverPage.eyebrow}
                      onChange={(e) =>
                        onUpdateSettings({
                          coverPage: { ...coverPage, eyebrow: e.target.value },
                        })
                      }
                      placeholder="Quarterly Review · Confidential"
                      className={inputClass}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label htmlFor="insp-cover-author" className={labelClass}>
                        Author / Team
                      </label>
                      <input
                        id="insp-cover-author"
                        type="text"
                        value={coverPage.author}
                        onChange={(e) =>
                          onUpdateSettings({
                            coverPage: { ...coverPage, author: e.target.value },
                          })
                        }
                        placeholder="Alex Morgan"
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label htmlFor="insp-cover-date" className={labelClass}>
                        Date
                      </label>
                      <input
                        id="insp-cover-date"
                        type="text"
                        value={coverPage.date}
                        onChange={(e) =>
                          onUpdateSettings({
                            coverPage: { ...coverPage, date: e.target.value },
                          })
                        }
                        placeholder="{{today}}"
                        className={inputClass}
                      />
                    </div>
                  </div>

                  <label className="flex items-start gap-2 pt-1 text-[11.5px] text-[#111827] dark:text-[#F1F5F9]">
                    <input
                      type="checkbox"
                      data-testid="toggle-hide-title-banner"
                      checked={hideTitleBannerWithCover}
                      onChange={(e) =>
                        onUpdateSettings({
                          coverPage: { ...coverPage, hideTitleBannerWithCover: e.target.checked },
                        })
                      }
                      className="mt-0.5 h-3.5 w-3.5 rounded border-[#CBD5E1] accent-[#2563EB]"
                    />
                    <span>Hide duplicate title banner on Page 2</span>
                  </label>
                </div>
              )}
            </AccordionSection>

            {/* 2. Pagination & Chapters Accordion */}
            <AccordionSection
              id="pagination"
              title="Pagination & Chapters"
              icon={FileStack}
              open={openSections.pagination}
              onToggle={() => toggleSection('pagination')}
            >
              <label className="flex items-start gap-2 text-xs text-[#111827] dark:text-[#F1F5F9]">
                <input
                  type="checkbox"
                  data-testid="toggle-break-before-h1"
                  checked={Boolean(settings.breakBeforeH1)}
                  onChange={(e) => onUpdateSettings({ breakBeforeH1: e.target.checked })}
                  className="mt-0.5 h-3.5 w-3.5 rounded border-[#CBD5E1] accent-[#2563EB]"
                />
                <span>
                  <span className="block font-medium">Start each Heading 1 on a New Page</span>
                  <span className="mt-0.5 block text-[10.5px] text-[#64748B] dark:text-[#94A3B8]">
                    Automatically begins every major chapter (H1) on a fresh sheet in Preview, PDF, Word, and HTML.
                  </span>
                </span>
              </label>
            </AccordionSection>

            {/* 3. Diagonal Watermark Accordion (Text or Image Logo) */}
            <AccordionSection
              id="watermark"
              title="Diagonal Watermark"
              icon={Shield}
              open={openSections.watermark}
              onToggle={() => toggleSection('watermark')}
            >
              {/* Clean 2-option Segmented Toggle: [ Text ] | [ Image ] */}
              <div className="grid grid-cols-2 gap-1 rounded-md border border-[#E2E6EC] bg-[#F8F9FB] p-0.5 dark:border-[#2A303C] dark:bg-[#161920]">
                <button
                  type="button"
                  data-testid="watermark-mode-text"
                  aria-pressed={(watermark.mode ?? 'text') === 'text'}
                  onClick={() => onUpdateSettings({ watermark: { ...watermark, mode: 'text' } })}
                  className={`rounded py-1 text-[11.5px] font-semibold transition-colors ${
                    (watermark.mode ?? 'text') === 'text'
                      ? 'bg-white text-[#111827] shadow-2xs dark:bg-[#1E222B] dark:text-[#F1F5F9]'
                      : 'text-[#64748B] hover:text-[#111827] dark:text-[#94A3B8] dark:hover:text-[#F1F5F9]'
                  }`}
                >
                  Text
                </button>
                <button
                  type="button"
                  data-testid="watermark-mode-image"
                  aria-pressed={watermark.mode === 'image'}
                  onClick={() =>
                    onUpdateSettings({
                      watermark: {
                        ...watermark,
                        mode: 'image',
                        imageScalePct: watermark.imageScalePct ?? 55,
                        imageWashout: watermark.imageWashout !== false,
                      },
                    })
                  }
                  className={`rounded py-1 text-[11.5px] font-semibold transition-colors ${
                    watermark.mode === 'image'
                      ? 'bg-white text-[#111827] shadow-2xs dark:bg-[#1E222B] dark:text-[#F1F5F9]'
                      : 'text-[#64748B] hover:text-[#111827] dark:text-[#94A3B8] dark:hover:text-[#F1F5F9]'
                  }`}
                >
                  Image
                </button>
              </div>

              {(watermark.mode ?? 'text') === 'text' ? (
                <>
                  <div>
                    <label htmlFor="insp-watermark-preset" className={labelClass}>
                      Watermark Stamp
                    </label>
                    <select
                      id="insp-watermark-preset"
                      data-testid="watermark-select"
                      value={watermark.preset}
                      onChange={(e) =>
                        onUpdateSettings({
                          watermark: { ...watermark, mode: 'text', preset: e.target.value as WatermarkPreset },
                        })
                      }
                      className={inputClass}
                    >
                      <option value="none">None</option>
                      <option value="CONFIDENTIAL">CONFIDENTIAL</option>
                      <option value="DRAFT">DRAFT</option>
                      <option value="APPROVED">APPROVED</option>
                      <option value="SAMPLE">SAMPLE</option>
                      <option value="custom">Custom Text…</option>
                    </select>
                  </div>

                  {watermark.preset === 'custom' && (
                    <div>
                      <label htmlFor="insp-watermark-custom" className={labelClass}>
                        Custom Watermark Text
                      </label>
                      <input
                        id="insp-watermark-custom"
                        type="text"
                        value={watermark.customText}
                        onChange={(e) =>
                          onUpdateSettings({
                            watermark: { ...watermark, customText: e.target.value },
                          })
                        }
                        placeholder="INTERNAL REVIEW ONLY"
                        className={inputClass}
                      />
                    </div>
                  )}

                  {watermark.preset !== 'none' && (
                    <div className="space-y-2 rounded-md border border-[#E2E6EC] bg-[#F8F9FB] p-2.5 dark:border-[#2A303C] dark:bg-[#161920]">
                      <div className="grid grid-cols-[1fr_auto] items-center gap-3">
                        <div>
                          <div className="flex items-center justify-between text-[10.5px] text-[#64748B] dark:text-[#94A3B8]">
                            <span>Opacity</span>
                            <span className="font-mono tabular-nums">
                              {Math.round((watermark.opacity ?? 0.12) * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={4}
                            max={35}
                            value={Math.round((watermark.opacity ?? 0.12) * 100)}
                            onChange={(e) =>
                              onUpdateSettings({
                                watermark: { ...watermark, opacity: Number(e.target.value) / 100 },
                              })
                            }
                            aria-label="Watermark opacity"
                            className="mt-1 w-full accent-[#2563EB]"
                          />
                        </div>
                        <label className="flex flex-col items-center text-[10px] text-[#64748B] dark:text-[#94A3B8]">
                          <span>Color</span>
                          <input
                            type="color"
                            value={watermark.color || '#64748B'}
                            onChange={(e) =>
                              onUpdateSettings({
                                watermark: { ...watermark, color: e.target.value },
                              })
                            }
                            aria-label="Watermark color"
                            className="mt-1 h-6 w-8 cursor-pointer rounded border border-[#E2E6EC] bg-transparent"
                          />
                        </label>
                      </div>
                      <label className="flex items-center gap-2 text-[11px] text-[#334155] dark:text-[#CBD5E1]">
                        <input
                          type="checkbox"
                          checked={Boolean(watermark.hideOnFirstPage)}
                          onChange={(e) =>
                            onUpdateSettings({
                              watermark: { ...watermark, hideOnFirstPage: e.target.checked },
                            })
                          }
                          className="h-3.5 w-3.5 rounded border-[#CBD5E1] accent-[#2563EB]"
                        />
                        <span>Hide watermark on Page 1</span>
                      </label>
                    </div>
                  )}
                </>
              ) : (
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2">
                    <label className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-dashed border-[#CBD5E1] bg-[#F8F9FB] px-2.5 py-2 text-xs font-medium text-[#334155] transition-colors hover:border-[#2563EB] hover:text-[#2563EB] dark:border-[#3B4454] dark:bg-[#161920] dark:text-[#CBD5E1]">
                      <span>{watermark.imageDataUrl ? 'Replace Image…' : 'Upload Image (PNG / JPG)'}</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/svg+xml"
                        data-testid="watermark-image-input"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleWatermarkImageUpload(file);
                          e.target.value = '';
                        }}
                        className="sr-only"
                      />
                    </label>
                    {watermark.imageDataUrl && (
                      <button
                        type="button"
                        data-testid="watermark-image-clear"
                        onClick={() =>
                          onUpdateSettings({
                            watermark: { ...watermark, imageDataUrl: '' },
                          })
                        }
                        className="rounded-md border border-[#E2E6EC] px-2.5 py-2 text-xs font-medium text-red-600 hover:bg-red-50 dark:border-[#2A303C] dark:text-red-400 dark:hover:bg-red-500/10"
                      >
                        Clear
                      </button>
                    )}
                  </div>

                  {watermark.imageDataUrl && (
                    <div className="space-y-2.5 rounded-md border border-[#E2E6EC] bg-[#F8F9FB] p-2.5 dark:border-[#2A303C] dark:bg-[#161920]">
                      <div className="flex justify-center rounded border border-[#E2E6EC] bg-white p-2 dark:border-[#2A303C]">
                        <img
                          src={watermark.imageDataUrl}
                          alt="Watermark preview"
                          className="max-h-14 max-w-full object-contain"
                          style={{
                            opacity: Math.max(0.25, watermark.opacity ?? 0.12),
                            filter:
                              watermark.imageWashout !== false
                                ? 'grayscale(35%) contrast(75%) brightness(120%)'
                                : undefined,
                          }}
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between text-[10.5px] text-[#64748B] dark:text-[#94A3B8]">
                          <span>Size / Scale</span>
                          <span className="font-mono tabular-nums">
                            {watermark.imageScalePct ?? 55}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={25}
                          max={95}
                          data-testid="watermark-image-scale"
                          value={watermark.imageScalePct ?? 55}
                          onChange={(e) =>
                            onUpdateSettings({
                              watermark: { ...watermark, imageScalePct: Number(e.target.value) },
                            })
                          }
                          aria-label="Watermark image scale"
                          className="mt-1 w-full accent-[#2563EB]"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between text-[10.5px] text-[#64748B] dark:text-[#94A3B8]">
                          <span>Opacity</span>
                          <span className="font-mono tabular-nums">
                            {Math.round((watermark.opacity ?? 0.12) * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={5}
                          max={50}
                          data-testid="watermark-image-opacity"
                          value={Math.round((watermark.opacity ?? 0.12) * 100)}
                          onChange={(e) =>
                            onUpdateSettings({
                              watermark: { ...watermark, opacity: Number(e.target.value) / 100 },
                            })
                          }
                          aria-label="Watermark image opacity"
                          className="mt-1 w-full accent-[#2563EB]"
                        />
                      </div>

                      <div className="space-y-1.5 pt-0.5">
                        <label className="flex items-center gap-2 text-[11px] text-[#334155] dark:text-[#CBD5E1]">
                          <input
                            type="checkbox"
                            data-testid="watermark-image-washout"
                            checked={watermark.imageWashout !== false}
                            onChange={(e) =>
                              onUpdateSettings({
                                watermark: { ...watermark, imageWashout: e.target.checked },
                              })
                            }
                            className="h-3.5 w-3.5 rounded border-[#CBD5E1] accent-[#2563EB]"
                          />
                          <span>Washout (soften logo behind text)</span>
                        </label>
                        <label className="flex items-center gap-2 text-[11px] text-[#334155] dark:text-[#CBD5E1]">
                          <input
                            type="checkbox"
                            data-testid="watermark-image-hide-p1"
                            checked={Boolean(watermark.hideOnFirstPage)}
                            onChange={(e) =>
                              onUpdateSettings({
                                watermark: { ...watermark, hideOnFirstPage: e.target.checked },
                              })
                            }
                            className="h-3.5 w-3.5 rounded border-[#CBD5E1] accent-[#2563EB]"
                          />
                          <span>Hide on Page 1</span>
                        </label>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </AccordionSection>

            {/* 4. Smart Variables Accordion */}
            <AccordionSection
              id="variables"
              title="Smart Variables ({{tokens}})"
              icon={Variable}
              open={openSections.variables}
              onToggle={() => toggleSection('variables')}
            >
              <div className="space-y-1">
                <div className="text-[10.5px] font-medium text-[#64748B] dark:text-[#94A3B8]">
                  Built-in (click to insert)
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {BUILTIN_VARIABLE_DOCS.map((item) => (
                    <button
                      key={item.token}
                      type="button"
                      onClick={() => onInsertToken(item.token)}
                      title={item.description}
                      className="rounded border border-[#E2E6EC] bg-white px-2 py-1 text-left font-mono text-[10.5px] text-[#2563EB] hover:border-[#2563EB] hover:bg-[#EFF6FF] dark:border-[#2A303C] dark:bg-[#1E222B] dark:text-[#60A5FA] dark:hover:bg-blue-500/15"
                    >
                      {item.token}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-[10.5px] font-medium text-[#64748B] dark:text-[#94A3B8]">
                  Document Custom Fields
                </div>
                {customEntries.length > 0 ? (
                  <div className="space-y-1.5">
                    {customEntries.map(([key, val]) => (
                      <div
                        key={key}
                        className="rounded-md border border-[#E2E6EC] bg-white p-2 dark:border-[#2A303C] dark:bg-[#1E222B]"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <button
                            type="button"
                            onClick={() => onInsertToken(`{{${key}}}`)}
                            title="Insert token at cursor"
                            className="truncate font-mono text-[10.5px] font-semibold text-[#2563EB] hover:underline dark:text-[#60A5FA]"
                          >
                            {`{{${key}}}`}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const next = { ...variables };
                              delete next[key];
                              onUpdateVariables(next);
                            }}
                            aria-label={`Remove variable ${key}`}
                            className="rounded p-0.5 text-[#94A3B8] hover:text-red-600"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                        <input
                          type="text"
                          value={val}
                          onChange={(e) =>
                            onUpdateVariables({
                              ...variables,
                              [key]: e.target.value,
                            })
                          }
                          aria-label={`Value for ${key}`}
                          className="mt-1 w-full rounded border border-[#E2E6EC] bg-[#F8F9FB] px-2 py-1 text-xs text-[#111827] focus:border-[#2563EB] focus:bg-white focus:outline-none dark:border-[#2A303C] dark:bg-[#161920] dark:text-[#F1F5F9]"
                        />
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-[#94A3B8]">
                    Add custom tokens like client_name or invoice_no to reuse across pages and exports.
                  </p>
                )}

                <form onSubmit={handleAddVariable} className="space-y-1.5 pt-1">
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      value={newVarKey}
                      onChange={(e) => setNewVarKey(e.target.value)}
                      placeholder="client_name"
                      aria-label="New variable key"
                      className="w-full rounded border border-[#E2E6EC] bg-white px-2 py-1 font-mono text-[11px] text-[#111827] placeholder:text-[#94A3B8] focus:border-[#2563EB] focus:outline-none dark:border-[#2A303C] dark:bg-[#1E222B] dark:text-[#F1F5F9]"
                    />
                    <input
                      type="text"
                      value={newVarValue}
                      onChange={(e) => setNewVarValue(e.target.value)}
                      placeholder="Acme Corp"
                      aria-label="New variable value"
                      className="w-full rounded border border-[#E2E6EC] bg-white px-2 py-1 text-[11px] text-[#111827] placeholder:text-[#94A3B8] focus:border-[#2563EB] focus:outline-none dark:border-[#2A303C] dark:bg-[#1E222B] dark:text-[#F1F5F9]"
                    />
                  </div>
                  <button
                    type="submit"
                    className="inline-flex w-full items-center justify-center gap-1 rounded-md border border-[#E2E6EC] bg-white py-1.5 text-xs font-medium text-[#111827] transition-colors hover:border-[#2563EB] hover:text-[#2563EB] dark:border-[#2A303C] dark:bg-[#1E222B] dark:text-[#F1F5F9]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Variable</span>
                  </button>
                </form>
              </div>
            </AccordionSection>
          </div>
        )}

        {activeTab === 'history' && (
          <HistoryPanel
            doc={doc}
            snapshots={snapshots}
            onSaveCheckpoint={onSaveCheckpoint}
            onRestoreSnapshot={onRestoreSnapshot}
            onDeleteSnapshot={onDeleteSnapshot}
          />
        )}

        {activeTab === 'comments' && (
          <CommentsPanel
            comments={doc.comments ?? []}
            trackedChanges={trackedChanges}
            activeCommentId={activeCommentId}
            pendingAnchorText={pendingCommentAnchor}
            onSubmitNewComment={onSubmitNewComment}
            onCancelPendingComment={onCancelPendingComment}
            onReplyComment={onReplyComment}
            onToggleResolveComment={onToggleResolveComment}
            onDeleteComment={onDeleteComment}
            onJumpToComment={onJumpToComment}
            onAcceptChange={onAcceptChange}
            onRejectChange={onRejectChange}
            onAcceptAllChanges={onAcceptAllChanges}
            onRejectAllChanges={onRejectAllChanges}
            onJumpToChange={onJumpToChange}
          />
        )}

        {activeTab === 'ai' && (
          <AiCopilotPanel
            doc={doc}
            aiStatus={aiStatus}
            onInsertMarkdown={onAiInsertMarkdown}
          />
        )}
      </div>
    </aside>
  );
}
