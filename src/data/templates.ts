import type { DocumentTemplate, PageSettings, StudioDocument } from '../types/document';
import { blocksToRichHtml } from '../utils/documentEngine';

export const DEFAULT_PAGE_SETTINGS: PageSettings = {
  paperSize: 'a4',
  orientation: 'portrait',
  margins: 'standard',
  customMargins: { top: 22, right: 22, bottom: 22, left: 22 },
  firstLineIndentMm: 0,
  fontTheme: 'modern',
  lineHeight: 1.65,
  accent: 'cobalt',
  stylePreset: 'startup',
  showPageNumbers: true,
  pageNumberPosition: 'center',
  pageNumberFormat: 'page_x_of_y',
  pageNumberCustomPattern: '— {{page}} —',
  excludeCoverFromPageNumbers: true,
  breakBeforeH1: false,
  differentFirstPage: false,
  header: { left: 'Folio Press', center: '', right: '' },
  footer: { left: '', center: '', right: '' },
  coverPage: {
    enabled: false,
    layout: 'executive',
    eyebrow: 'Executive Document',
    author: 'Folio Press Studio',
    date: '{{today}}',
    hideTitleBannerWithCover: true,
  },
  watermark: {
    preset: 'none',
    customText: 'CONFIDENTIAL',
    opacity: 0.1,
    color: '#64748B',
  },
};

export const DOCUMENT_TEMPLATES: DocumentTemplate[] = [
  {
    id: 'tpl-proposal',
    name: 'Project Proposal',
    category: 'Business',
    layoutPreview: 'proposal',
    description: 'Executive summary, project scope, deliverables schedule, and sign-off checklist.',
    title: 'Q1 Platform Redesign Proposal',
    subtitle: 'Prepared for Northstar Logistics · November 2026',
    settings: {
      ...DEFAULT_PAGE_SETTINGS,
      fontTheme: 'modern',
      accent: 'cobalt',
      header: { left: 'Northstar Logistics — Redesign Proposal', center: '', right: 'Q1 2027' },
      footer: { left: 'Confidential · Draft v1.0', center: '', right: '' },
    },
    contentHtml: blocksToRichHtml([
      { id: 'p-1', type: 'h2', content: 'Executive Summary' },
      {
        id: 'p-2',
        type: 'paragraph',
        content:
          'This proposal outlines an eight-week engagement to modernize the **Northstar Dispatch Portal**. Our primary objective is to cut average dispatch scheduling time by *35%* while introducing real-time route visibility across regional hubs.',
      },
      {
        id: 'p-3',
        type: 'quote',
        content:
          'Every minute saved during morning dispatch translates directly into faster carrier handoffs and higher on-time delivery rates across all six distribution centers.',
      },
      { id: 'p-4', type: 'h2', content: 'Deliverables & Milestones' },
      {
        id: 'p-5',
        type: 'table',
        content: '',
        table: {
          headers: ['Phase', 'Deliverable', 'Timeline', 'Fee (USD)'],
          rows: [
            ['Phase 1', 'Workflow Audit & Information Architecture', 'Weeks 1–2', '$6,500'],
            ['Phase 2', 'Interactive Prototype & Usability Testing', 'Weeks 3–4', '$8,000'],
            ['Phase 3', 'Production Frontend & Dispatch API Integration', 'Weeks 5–7', '$14,500'],
            ['Phase 4', 'QA Sign-off, Training & Rollout', 'Week 8', '$4,000'],
          ],
        },
      },
      { id: 'p-6', type: 'h2', content: 'Key Outcomes' },
      {
        id: 'p-7',
        type: 'bulletList',
        content: '',
        items: [
          'Unified single-screen manifest builder replacing three legacy spreadsheets.',
          'Automated PDF waybill and invoice export directly from each shipment record.',
          'WCAG AA accessible interface engineered for desktop operations and warehouse tablets.',
        ],
      },
      { id: 'p-8', type: 'divider', content: '' },
      { id: 'p-9', type: 'h3', content: 'Approval Checklist' },
      {
        id: 'p-10',
        type: 'checklist',
        content: '',
        checklist: [
          { id: 'chk-1', text: 'Confirm project timeline and weekly review cadence', checked: true },
          { id: 'chk-2', text: 'Provide staging API credentials for dispatch service', checked: false },
          { id: 'chk-3', text: 'Sign statement of work and authorize kickoff deposit', checked: false },
        ],
      },
    ]),
  },
  {
    id: 'tpl-invoice',
    name: 'Client Invoice',
    category: 'Finance',
    layoutPreview: 'invoice',
    description: 'Smart itemized billing statement with live Excel-style formulas and dynamic tokens.',
    title: 'Invoice #{{invoice_no}}',
    subtitle: 'Issued {{today}} · Due Net 30 · Prepared for {{client_name}}',
    variables: {
      invoice_no: 'INV-2026-0418',
      client_name: 'Meridian Robotics Inc.',
      project_code: 'MR-DESIGN-26',
    },
    settings: {
      ...DEFAULT_PAGE_SETTINGS,
      paperSize: 'letter',
      fontTheme: 'modern',
      accent: 'charcoal',
      stylePreset: 'swiss',
      header: { left: 'Atelier Kestrel Studio LLC', center: '', right: 'Invoice #{{invoice_no}}' },
      footer: { left: 'Thank you for your business · billing@atelierkestrel.com', center: '', right: '' },
    },
    contentHtml: blocksToRichHtml([
      {
        id: 'inv-1',
        type: 'paragraph',
        content:
          '**Bill To:** {{client_name}}, 420 Harbor Way, Suite 600, Seattle, WA 98109 · Project: `{{project_code}}`',
      },
      { id: 'inv-2', type: 'divider', content: '' },
      { id: 'inv-3', type: 'h2', content: 'Itemized Services (Live Formulas)' },
      {
        id: 'inv-4',
        type: 'table',
        content: '',
        table: {
          headers: ['Description', 'Quantity', 'Unit Rate', 'Amount'],
          rows: [
            ['Product Design System Architecture', '32 hrs', '$165.00', '=B2*C2'],
            ['Interactive Component Library (React)', '40 hrs', '$175.00', '=B3*C3'],
            ['Accessibility Audit & Remediation', '8 hrs', '$150.00', '=B4*C4'],
            ['Subtotal', '', '', '=SUM(D2:D4)'],
            ['Tax (0% — B2B Services)', '', '', '$0.00'],
            ['Total Due (USD)', '', '', '=D5+D6'],
          ],
        },
      },
      { id: 'inv-5', type: 'h3', content: 'Payment Instructions' },
      {
        id: 'inv-6',
        type: 'bulletList',
        content: '',
        items: [
          'ACH / Wire Transfer: **First Republic Commercial** · Routing `121000358` · Account `0048291044`',
          'Please reference invoice number `{{invoice_no}}` in the payment memo.',
          'Late balances past 30 days may incur a 1.5% monthly finance charge.',
        ],
      },
    ]),
  },
  {
    id: 'tpl-resume',
    name: 'Professional Resume',
    category: 'Career',
    layoutPreview: 'resume',
    description: 'Structured editorial curriculum vitae highlighting experience, impact, and skills.',
    title: 'Elena Rostova',
    subtitle: 'Staff Product Designer · San Francisco, CA · elena@rostovadesign.com',
    settings: {
      ...DEFAULT_PAGE_SETTINGS,
      paperSize: 'letter',
      margins: 'compact',
      customMargins: { top: 14, right: 14, bottom: 14, left: 14 },
      fontTheme: 'editorial',
      accent: 'charcoal',
      showPageNumbers: false,
      header: { left: '', center: '', right: '' },
      footer: { left: 'Elena Rostova — Curriculum Vitae', center: '', right: '' },
    },
    contentHtml: blocksToRichHtml([
      { id: 'res-1', type: 'h2', content: 'Profile' },
      {
        id: 'res-2',
        type: 'paragraph',
        content:
          'Product designer with 9+ years leading complex enterprise workflows, design systems, and developer tools. Focused on crisp information architecture, measurable conversion lift, and close engineering partnership.',
      },
      { id: 'res-3', type: 'h2', content: 'Experience' },
      { id: 'res-4', type: 'h3', content: 'Staff Product Designer — Linearis Cloud (2023 – Present)' },
      {
        id: 'res-5',
        type: 'bulletList',
        content: '',
        items: [
          'Led end-to-end redesign of the analytics query workbench used by 42,000 weekly active engineers.',
          'Built a token-driven multi-theme component library reducing UI defect rates by 48%.',
          'Mentored a team of 5 senior designers across core platform and billing surfaces.',
        ],
      },
      { id: 'res-6', type: 'h3', content: 'Senior Product Designer — HarborPay (2020 – 2023)' },
      {
        id: 'res-7',
        type: 'bulletList',
        content: '',
        items: [
          'Redesigned merchant onboarding and KYC document verification, improving completion from 61% to 84%.',
          'Partnered with front-end engineering to launch accessible PDF statement generation.',
        ],
      },
      { id: 'res-8', type: 'h2', content: 'Education & Skills' },
      {
        id: 'res-9',
        type: 'table',
        content: '',
        table: {
          headers: ['Area', 'Details'],
          rows: [
            ['Education', 'B.S. Human-Computer Interaction, University of Washington'],
            ['Design Systems', 'Figma Variables, WCAG AA Auditing, Typography Systems'],
            ['Engineering', 'TypeScript, React, Tailwind CSS, Print & PDF CSS'],
          ],
        },
      },
    ]),
  },
  {
    id: 'tpl-minutes',
    name: 'Meeting Minutes',
    category: 'Operations',
    layoutPreview: 'minutes',
    description: 'Structured meeting record with attendees, key decisions, and assigned action items.',
    title: 'Weekly Product Sync — Nov 24',
    subtitle: 'Facilitator: David Chen · Duration: 45 minutes',
    settings: {
      ...DEFAULT_PAGE_SETTINGS,
      fontTheme: 'technical',
      accent: 'forest',
      header: { left: 'Product & Engineering Weekly Sync', center: '', right: 'Minutes' },
      footer: { left: 'Internal Distribution', center: '', right: '' },
    },
    contentHtml: blocksToRichHtml([
      { id: 'm-1', type: 'h2', content: 'Attendees' },
      {
        id: 'm-2',
        type: 'paragraph',
        content: 'David Chen (Product), Priya Nair (Engineering Lead), Marcus Bell (Design), Sofia Ortiz (QA).',
      },
      { id: 'm-3', type: 'h2', content: 'Key Decisions' },
      {
        id: 'm-4',
        type: 'numberedList',
        content: '',
        items: [
          'Ship native `.docx` and `.pdf` export together in Release 2.4 rather than staging separately.',
          'Freeze database schema changes on Thursday at 17:00 PST for release branch cut.',
          'Adopt A4 and US Letter presets as default paper configurations.',
        ],
      },
      { id: 'm-5', type: 'h2', content: 'Action Items' },
      {
        id: 'm-6',
        type: 'checklist',
        content: '',
        checklist: [
          { id: 'mc-1', text: 'Priya: Complete pagination regression tests for multi-page tables', checked: true },
          { id: 'mc-2', text: 'Marcus: Finalize editorial serif print stylesheet', checked: false },
          { id: 'mc-3', text: 'Sofia: Validate exported DOCX files in Word and LibreOffice', checked: false },
        ],
      },
    ]),
  },
  {
    id: 'tpl-letter',
    name: 'Formal Business Letter',
    category: 'Correspondence',
    layoutPreview: 'letter',
    description: 'Classic editorial letterhead format suitable for contracts, offers, and executive notices.',
    title: 'Partnership Confirmation Letter',
    subtitle: 'November 24, 2026 · Ref: LTR-2026-88',
    settings: {
      ...DEFAULT_PAGE_SETTINGS,
      margins: 'wide',
      customMargins: { top: 30, right: 30, bottom: 30, left: 30 },
      fontTheme: 'editorial',
      accent: 'burgundy',
      header: { left: 'Alder & Finch Advisory', center: '', right: 'San Francisco' },
      footer: { left: '100 Market Street, Suite 1400 · San Francisco, CA 94105', center: '', right: '' },
    },
    contentHtml: blocksToRichHtml([
      { id: 'l-1', type: 'paragraph', content: 'Dear **Ms. Catherine Brooks**,' },
      {
        id: 'l-2',
        type: 'paragraph',
        content:
          'We are pleased to formally confirm the renewal of our strategic advisory partnership for the 2027 fiscal year. Over the past twelve months, our joint work expanded regional operations into three new markets while maintaining strict compliance benchmarks.',
      },
      {
        id: 'l-3',
        type: 'paragraph',
        content:
          'Attached to this correspondence you will find the updated quarterly review schedule. Please let us know if any dates require adjustment prior to our January kickoff session.',
      },
      { id: 'l-4', type: 'divider', content: '' },
      { id: 'l-5', type: 'paragraph', content: 'Warm regards,\n**Jonathan Mercer**, Managing Partner' },
    ]),
  },
  {
    id: 'tpl-blank',
    name: 'Blank Document',
    category: 'General',
    layoutPreview: 'blank',
    description: 'Start from a clean, distraction-free sheet ready for PDF or Word export.',
    title: 'Untitled Document',
    subtitle: '',
    settings: {
      ...DEFAULT_PAGE_SETTINGS,
      header: { left: '', center: '', right: '' },
      footer: { left: '', center: '', right: '' },
    },
    contentHtml: '<p></p>',
  },
];

export function instantiateTemplate(
  template: DocumentTemplate,
  folderId: string | null = null
): StudioDocument {
  const now = new Date().toISOString();
  return {
    id: `doc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    title: template.title,
    subtitle: template.subtitle,
    category: template.category,
    folderId,
    starred: false,
    trashedAt: null,
    createdAt: now,
    updatedAt: now,
    settings: {
      ...DEFAULT_PAGE_SETTINGS,
      ...template.settings,
      customMargins: { ...template.settings.customMargins },
      header: { ...template.settings.header },
      footer: { ...template.settings.footer },
      coverPage: { ...DEFAULT_PAGE_SETTINGS.coverPage, ...(template.settings.coverPage ?? {}) },
      watermark: { ...DEFAULT_PAGE_SETTINGS.watermark, ...(template.settings.watermark ?? {}) },
    },
    variables: { ...(template.variables ?? {}) },
    comments: [],
    contentHtml: template.contentHtml,
  };
}
