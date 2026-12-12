import type { PageSettings, StylePresetId } from '../types/document';

export interface DocumentStylePreset {
  id: StylePresetId;
  name: string;
  tagline: string;
  swatches: [string, string];
  patch: Partial<PageSettings>;
}

export const DOCUMENT_STYLE_PRESETS: DocumentStylePreset[] = [
  {
    id: 'swiss',
    name: 'Swiss Minimal',
    tagline: 'Clean Jakarta Sans · Charcoal ink · Generous grid',
    swatches: ['#18181B', '#E2E6EC'],
    patch: {
      stylePreset: 'swiss',
      fontTheme: 'modern',
      accent: 'charcoal',
      customAccentHex: undefined,
      lineHeight: 1.6,
      margins: 'standard',
      customMargins: { top: 22, right: 22, bottom: 22, left: 22 },
      firstLineIndentMm: 0,
    },
  },
  {
    id: 'executive',
    name: 'Executive Editorial',
    tagline: 'Playfair + Source Serif · Burgundy ink · Wide margins',
    swatches: ['#9F1239', '#FFF1F2'],
    patch: {
      stylePreset: 'executive',
      fontTheme: 'editorial',
      accent: 'burgundy',
      customAccentHex: undefined,
      lineHeight: 1.75,
      margins: 'wide',
      customMargins: { top: 28, right: 28, bottom: 28, left: 28 },
      firstLineIndentMm: 0,
    },
  },
  {
    id: 'legal',
    name: 'Legal Brief',
    tagline: 'Editorial Serif · Double-spaced · First-line indent',
    swatches: ['#18181B', '#F4F4F5'],
    patch: {
      stylePreset: 'legal',
      fontTheme: 'editorial',
      accent: 'charcoal',
      customAccentHex: undefined,
      lineHeight: 2,
      margins: 'wide',
      customMargins: { top: 25, right: 25, bottom: 25, left: 30 },
      firstLineIndentMm: 8,
    },
  },
  {
    id: 'tech',
    name: 'Tech Spec',
    tagline: 'JetBrains headings · Teal accent · Compact density',
    swatches: ['#0F766E', '#F0FDFA'],
    patch: {
      stylePreset: 'tech',
      fontTheme: 'technical',
      accent: 'teal',
      customAccentHex: undefined,
      lineHeight: 1.5,
      margins: 'compact',
      customMargins: { top: 15, right: 15, bottom: 15, left: 15 },
      firstLineIndentMm: 0,
    },
  },
  {
    id: 'startup',
    name: 'Modern Startup',
    tagline: 'Jakarta Sans · Cobalt accent · Crisp presentation',
    swatches: ['#1D4ED8', '#EFF6FF'],
    patch: {
      stylePreset: 'startup',
      fontTheme: 'modern',
      accent: 'cobalt',
      customAccentHex: undefined,
      lineHeight: 1.65,
      margins: 'standard',
      customMargins: { top: 22, right: 22, bottom: 22, left: 22 },
      firstLineIndentMm: 0,
    },
  },
  {
    id: 'academic',
    name: 'Academic Classic (Times New Roman)',
    tagline: 'Times New Roman · Charcoal ink · 1.5× spacing · 25 mm margins',
    swatches: ['#18181B', '#E5E7EB'],
    patch: {
      stylePreset: 'academic',
      fontTheme: 'academic',
      accent: 'charcoal',
      customAccentHex: undefined,
      lineHeight: 1.5,
      margins: 'custom',
      customMargins: { top: 25, right: 25, bottom: 25, left: 25 },
      firstLineIndentMm: 0,
    },
  },
];
