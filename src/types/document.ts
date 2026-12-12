export type BlockType =
  | 'h1'
  | 'h2'
  | 'h3'
  | 'paragraph'
  | 'bulletList'
  | 'numberedList'
  | 'checklist'
  | 'quote'
  | 'table'
  | 'divider'
  | 'pageBreak';

export interface ChecklistItem {
  id: string;
  text: string;
  checked: boolean;
}

/**
 * Legacy v1 block structure retained solely for zero-loss migration
 * from older localStorage documents (`folio-press-documents-v1`).
 */
export interface LegacyDocumentBlock {
  id: string;
  type: BlockType;
  content: string;
  items?: string[];
  checklist?: ChecklistItem[];
  table?: {
    headers: string[];
    rows: string[][];
  };
}

export type PaperSize = 'a4' | 'letter' | 'legal';
export type PageOrientation = 'portrait' | 'landscape';
export type PageMarginPreset = 'compact' | 'standard' | 'wide' | 'custom';
export type FontTheme = 'modern' | 'editorial' | 'technical' | 'academic';
export type AccentTone =
  | 'charcoal'
  | 'cobalt'
  | 'forest'
  | 'burgundy'
  | 'indigo'
  | 'teal'
  | 'amber'
  | 'plum';

export type CoverPageLayout = 'executive' | 'split' | 'editorial';
export type WatermarkPreset = 'none' | 'CONFIDENTIAL' | 'DRAFT' | 'APPROVED' | 'SAMPLE' | 'custom';
export type StylePresetId = 'swiss' | 'executive' | 'legal' | 'tech' | 'startup' | 'academic';
export type PageNumberPosition = 'left' | 'center' | 'right';
export type PageNumberFormat =
  | 'page_x_of_y'
  | 'x_slash_y'
  | 'number'
  | 'roman_lower'
  | 'roman_upper'
  | 'alpha_upper'
  | 'custom';

export interface CoverPageSettings {
  enabled: boolean;
  layout: CoverPageLayout;
  eyebrow: string;
  author: string;
  date: string;
  hideTitleBannerWithCover?: boolean;
}

export type WatermarkMode = 'text' | 'image';

export interface WatermarkSettings {
  mode?: WatermarkMode;
  preset: WatermarkPreset;
  customText: string;
  opacity: number;
  color: string;
  imageDataUrl?: string;
  imageScalePct?: number;
  imageWashout?: boolean;
  hideOnFirstPage?: boolean;
}

export interface CustomMarginsMm {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface RunningZones {
  left: string;
  center: string;
  right: string;
}

export interface SectionPageSettings {
  pageNumberFormat?: PageNumberFormat;
  restartNumbering?: boolean;
  startAt?: number;
  header?: RunningZones;
  footer?: RunningZones;
}

export interface PageSettings {
  paperSize: PaperSize;
  orientation: PageOrientation;
  margins: PageMarginPreset;
  customMargins: CustomMarginsMm;
  firstLineIndentMm: number;
  fontTheme: FontTheme;
  lineHeight: number;
  accent: AccentTone;
  customAccentHex?: string;
  stylePreset?: StylePresetId;
  showPageNumbers: boolean;
  pageNumberPosition?: PageNumberPosition;
  pageNumberFormat?: PageNumberFormat;
  pageNumberCustomPattern?: string;
  excludeCoverFromPageNumbers?: boolean;
  breakBeforeH1?: boolean;
  differentFirstPage: boolean;
  differentFirstPageStartNumber?: number | null;
  sectionSettings?: Record<number, SectionPageSettings>;
  header: RunningZones;
  footer: RunningZones;
  coverPage: CoverPageSettings;
  watermark: WatermarkSettings;
}

export interface CommentReply {
  id: string;
  author: string;
  body: string;
  createdAt: string;
}

export interface DocumentComment {
  id: string;
  anchorText: string;
  author: string;
  body: string;
  createdAt: string;
  resolved: boolean;
  replies: CommentReply[];
}

export interface DocumentSnapshot {
  id: string;
  docId: string;
  label: string;
  isManual: boolean;
  createdAt: string;
  title: string;
  subtitle: string;
  contentHtml: string;
  wordCount: number;
}

export interface ReusableSnippet {
  id: string;
  name: string;
  category: string;
  contentHtml: string;
  createdAt: string;
  updatedAt: string;
}

export interface TrackedChangeItem {
  id: string;
  type: 'insert' | 'delete';
  text: string;
  author: string;
  createdAt: string;
  from: number;
  to: number;
}

export interface DocumentFolder {
  id: string;
  name: string;
  createdAt: string;
}

export interface StudioDocument {
  id: string;
  title: string;
  subtitle: string;
  category: string;
  folderId: string | null;
  starred: boolean;
  trashedAt: string | null;
  createdAt: string;
  updatedAt: string;
  settings: PageSettings;
  variables: Record<string, string>;
  comments: DocumentComment[];
  contentHtml: string;
}

export interface DocumentTemplate {
  id: string;
  name: string;
  category: string;
  description: string;
  layoutPreview: 'proposal' | 'invoice' | 'resume' | 'minutes' | 'letter' | 'blank';
  settings: PageSettings;
  variables?: Record<string, string>;
  title: string;
  subtitle: string;
  contentHtml: string;
}

export type DocumentMode = 'editing' | 'suggesting' | 'viewing';
export type ViewMode = 'write' | 'preview' | 'compare';
export type LeftRailTab = 'files' | 'outline' | 'pages' | 'snippets';
export type RightInspectorTab = 'design' | 'pro' | 'history' | 'comments' | 'ai';
export type ThemeMode = 'light' | 'dark';
export type DarkPaperMode = 'white' | 'night';
export type ExportFormat = 'pdf' | 'docx' | 'html' | 'markdown' | 'txt' | 'png';
export type RulerUnit = 'mm' | 'in';

export interface StudioPreferences {
  theme: ThemeMode;
  darkPaperMode: DarkPaperMode;
  viewMode: ViewMode;
  documentMode: DocumentMode;
  zoom: number;
  fitWidth: boolean;
  showRuler: boolean;
  rulerUnit: RulerUnit;
  leftRailOpen: boolean;
  leftRailTab: LeftRailTab;
  inspectorOpen: boolean;
  inspectorTab: RightInspectorTab;
  zenMode: boolean;
  openTabIds: string[];
  activeDocId: string;
}

export interface OutlineHeading {
  id: string;
  level: 1 | 2 | 3;
  text: string;
  index: number;
  estimatedPage?: number;
}
