import test from 'node:test';
import assert from 'node:assert/strict';
import {
  blocksToRichHtml,
  composeRunningFooterZones,
  computeStatsFromHtml,
  countSectionsInHtml,
  countWords,
  escapeHtml,
  estimateHtmlBlockHeightMm,
  extractOutlineFromHtml,
  findMatchesInText,
  formatPageNumberLabel,
  formatTocPageNumber,
  getPaperDimensionsMm,
  mergeStyledTextRuns,
  migrateLegacyDocument,
  normalizeImportedDocxHtml,
  paginateHtmlForPreview,
  parseMarkdownToHtml,
  resolveAccentHex,
  resolveHtmlTableFormulas,
  resolveMarginsMm,
  resolvePaperAccentHex,
  resolveWatermarkImage,
  resolveWatermarkText,
  sanitizeFilename,
  sanitizeHtmlFragment,
  serializeDocToMarkdown,
  serializeDocToPlainText,
  serializeDocToStandaloneHtml,
  splitHtmlByPageBreaks,
  toAlphaLabel,
  toRomanNumeral,
} from './documentEngine';
import {
  computeSafeSpaceWidth,
  layoutStyledLines,
  measureSafeTextWidth,
  positionLineTokens,
} from './pdfTextLayout';
import { computeWordDiff } from './diffEngine';
import { evaluateTableMatrix } from './tableFormulas';
import { resolveSmartVariables } from './smartVariables';
import { defaultChartSpec, renderChartSvg } from './chartSvg';
import { tokenizeCode } from './codeHighlight';
import {
  applyCssTextTransform,
  groupDomWordsIntoPdfRuns,
  normalizePdfWinAnsiText,
  planDocxSections,
  type DomWordBox,
} from './pdfDomLayout';
import type { PageSettings, StudioDocument } from '../types/document';

const baseSettings: PageSettings = {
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
  differentFirstPage: false,
  header: { left: 'Folio Press', center: '', right: 'Draft' },
  footer: { left: 'Confidential', center: '', right: '' },
  coverPage: {
    enabled: false,
    layout: 'executive',
    eyebrow: 'Quarterly Brief',
    author: 'Alex Morgan',
    date: '{{today}}',
  },
  watermark: {
    preset: 'none',
    customText: '',
    opacity: 0.12,
    color: '#64748B',
  },
};

const sampleDoc: StudioDocument = {
  id: 'doc-1',
  title: 'Quarterly Design Review',
  subtitle: 'Prepared for {{client_name}}',
  category: 'Report',
  folderId: null,
  starred: false,
  trashedAt: null,
  createdAt: '2026-11-24T22:00:00.000Z',
  updatedAt: '2026-11-24T22:00:00.000Z',
  variables: { client_name: 'Northstar Labs', invoice_no: 'INV-2026-09' },
  comments: [],
  settings: baseSettings,
  contentHtml:
    '<h2>Executive Summary</h2>' +
    '<p>This review covers <strong>key milestones</strong>, <em>shipping velocity</em>, and <code>API</code> readiness.</p>' +
    '<ul><li><p>Completed checkout redesign</p></li><li><p>Reduced latency by 34%</p></li></ul>' +
    '<table><tbody><tr><th><p>Deliverable</p></th><th><p>Owner</p></th></tr><tr><td><p>PDF Export</p></td><td><p>Maya</p></td></tr></tbody></table>' +
    '<div data-type="page-break" class="folio-page-break"><span>Page Break</span></div>' +
    '<h2>Appendix</h2>' +
    '<ul data-type="taskList"><li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked="checked" /><span></span></label><div><p>Verify print margins</p></div></li></ul>',
};

test('sanitizeFilename produces safe lowercase slug with extension', () => {
  assert.equal(sanitizeFilename('Q4 Invoice #2026 (Final)!', 'pdf'), 'q4-invoice-2026-final.pdf');
  assert.equal(sanitizeFilename('   ', 'docx'), 'untitled-document.docx');
});

test('getPaperDimensionsMm swaps width and height for landscape', () => {
  const portrait = getPaperDimensionsMm('a4', 'portrait');
  const landscape = getPaperDimensionsMm('a4', 'landscape');
  assert.equal(portrait.width, 210);
  assert.equal(portrait.height, 297);
  assert.equal(landscape.width, 297);
  assert.equal(landscape.height, 210);
});

test('resolveMarginsMm supports presets and clamped custom 4-side margins', () => {
  assert.deepEqual(resolveMarginsMm({ ...baseSettings, margins: 'compact' }), {
    top: 14,
    right: 14,
    bottom: 14,
    left: 14,
  });
  assert.deepEqual(
    resolveMarginsMm({
      ...baseSettings,
      margins: 'custom',
      customMargins: { top: 25, right: 18, bottom: 30, left: 20 },
    }),
    { top: 25, right: 18, bottom: 30, left: 20 }
  );
  assert.equal(
    resolveMarginsMm({
      ...baseSettings,
      margins: 'custom',
      customMargins: { top: 2, right: 100, bottom: 20, left: 20 },
    }).top,
    8
  );
});

test('resolveAccentHex supports 8 presets and custom hex override', () => {
  assert.equal(resolveAccentHex({ ...baseSettings, accent: 'plum' }), '#7E22CE');
  assert.equal(
    resolveAccentHex({ ...baseSettings, accent: 'cobalt', customAccentHex: '#0EA5E9' }),
    '#0EA5E9'
  );
});

test('resolvePaperAccentHex preserves accents on white paper and lifts low-luminance inks on Night Paper', () => {
  assert.equal(resolvePaperAccentHex({ ...baseSettings, accent: 'charcoal' }, false), '#18181B');
  assert.equal(resolvePaperAccentHex({ ...baseSettings, accent: 'charcoal' }, true), '#E2E8F0');
  const nightCobalt = resolvePaperAccentHex({ ...baseSettings, accent: 'cobalt' }, true);
  assert.notEqual(nightCobalt, '#1D4ED8');
  assert.equal(nightCobalt, '#97AEED');
  const nightBurgundy = resolvePaperAccentHex({ ...baseSettings, accent: 'burgundy' }, true);
  assert.notEqual(nightBurgundy, '#9F1239');
  assert.match(nightBurgundy, /^#[0-9A-F]{6}$/);
  // Already bright custom accent remains untouched on Night Paper
  assert.equal(
    resolvePaperAccentHex({ ...baseSettings, customAccentHex: '#38BDF8' }, true),
    '#38BDF8'
  );
});

test('migrateLegacyDocument converts legacy v1 blocks and initializes Phase 2 defaults', () => {
  const legacyRaw = {
    id: 'legacy-1',
    title: 'Legacy Proposal',
    subtitle: 'v1 document',
    category: 'Business',
    updatedAt: '2026-11-24T10:00:00.000Z',
    settings: {
      paperSize: 'letter',
      orientation: 'portrait',
      margins: 'wide',
      fontTheme: 'editorial',
      accent: 'forest',
      showPageNumbers: true,
      headerText: 'Old Header',
      footerText: 'Old Footer',
    },
    blocks: [
      { id: 'b1', type: 'h2', content: 'Intro' },
      { id: 'b2', type: 'paragraph', content: 'Hello **world** and *italic* `code`.' },
      { id: 'b3', type: 'pageBreak', content: '' },
      {
        id: 'b4',
        type: 'checklist',
        content: '',
        checklist: [{ id: 'c1', text: 'Ship Phase 1', checked: true }],
      },
    ],
  };

  const migrated = migrateLegacyDocument(legacyRaw);
  assert.equal(migrated.id, 'legacy-1');
  assert.equal(migrated.settings.header.left, 'Old Header');
  assert.equal(migrated.settings.footer.left, 'Old Footer');
  assert.equal(migrated.settings.paperSize, 'letter');
  assert.equal(migrated.settings.coverPage.enabled, false);
  assert.equal(migrated.settings.watermark.preset, 'none');
  assert.equal(migrated.settings.firstLineIndentMm, 0);
  assert.deepEqual(migrated.variables, {});
  assert.ok(migrated.contentHtml.includes('<h2>Intro</h2>'));
  assert.ok(migrated.contentHtml.includes('<strong>world</strong>'));
  assert.ok(migrated.contentHtml.includes('data-type="page-break"'));
  assert.ok(migrated.contentHtml.includes('data-checked="true"'));
});

test('splitHtmlByPageBreaks and extractOutlineFromHtml parse structure accurately', () => {
  const pages = splitHtmlByPageBreaks(sampleDoc.contentHtml);
  assert.equal(pages.length, 2);
  assert.ok(pages[1].includes('Appendix'));

  const outline = extractOutlineFromHtml(sampleDoc.contentHtml);
  assert.equal(outline.length, 2);
  assert.equal(outline[0].text, 'Executive Summary');
  assert.equal(outline[0].level, 2);
  assert.equal(outline[1].text, 'Appendix');
});

test('computeStatsFromHtml and countWords calculate stats accurately', () => {
  const stats = computeStatsFromHtml(
    sampleDoc.title,
    sampleDoc.subtitle,
    sampleDoc.contentHtml,
    sampleDoc.settings
  );
  assert.equal(stats.estimatedPages, 2);
  assert.ok(stats.words >= 28);
  assert.equal(countWords('नमस्ते दुनिया hello world'), 4);
});

test('serializeDocToMarkdown and parseMarkdownToHtml round-trip key structures', () => {
  const md = serializeDocToMarkdown(sampleDoc);
  assert.ok(md.includes('# Quarterly Design Review'));
  assert.ok(md.includes('**key milestones**'));
  assert.ok(md.includes('| Deliverable | Owner |'));
  assert.ok(md.includes('- [x] Verify print margins'));
  assert.ok(md.includes('<!-- pagebreak -->'));

  const imported = parseMarkdownToHtml(md);
  assert.equal(imported.title, 'Quarterly Design Review');
  assert.ok(imported.contentHtml.includes('<strong>key milestones</strong>'));
  assert.ok(imported.contentHtml.includes('<table>'));
});

test('serializeDocToStandaloneHtml sanitizes script tags, resolves smart variables, cover page, and watermarks', () => {
  const unsafeDoc: StudioDocument = {
    ...sampleDoc,
    title: '<script>alert(1)</script> Safe Title',
    settings: {
      ...baseSettings,
      coverPage: { ...baseSettings.coverPage, enabled: true, layout: 'split' },
      watermark: { preset: 'CONFIDENTIAL', customText: '', opacity: 0.14, color: '#64748B' },
    },
    contentHtml: '<p>Client: {{client_name}} <strong>bold</strong><script>alert(1)</script></p>',
  };
  const html = serializeDocToStandaloneHtml(unsafeDoc);
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(html.includes('Northstar Labs'));
  assert.ok(html.includes('CONFIDENTIAL'));
  assert.ok(html.includes('folio-cover'));
  assert.equal(resolveWatermarkText(unsafeDoc.settings), 'CONFIDENTIAL');
  assert.equal(escapeHtml('a & b < c > "d"'), 'a &amp; b &lt; c &gt; &quot;d&quot;');
  assert.ok(serializeDocToPlainText(sampleDoc).includes('QUARTERLY DESIGN REVIEW'));
  assert.ok(blocksToRichHtml([]).includes('<p></p>'));
});

test('findMatchesInText handles case sensitivity and whole word matching', () => {
  const text = 'Folio press folioPress FOLIO';
  assert.equal(findMatchesInText(text, 'folio', { matchCase: false, wholeWord: false }).length, 3);
  assert.equal(findMatchesInText(text, 'folio', { matchCase: true, wholeWord: false }).length, 1);
  assert.equal(findMatchesInText(text, 'folio', { matchCase: false, wholeWord: true }).length, 2);
});

// Phase 2 Tests: Mini-Excel Table Formulas
test('evaluateTableMatrix computes invoice cell references, ranges, ABOVE aggregates, and errors', () => {
  const invoiceMatrix = [
    ['Deliverable', 'Hours', 'Rate', 'Amount'],
    ['Architecture', '32', '$165', '=B2*C2'],
    ['Design System', '40', '$145', '=B3*C3'],
    ['QA Pass', '16', '$150', '=B4*C4'],
    ['Subtotal', '', '', '=SUM(D2:D4)'],
    ['Average', '', '', '=AVERAGE(D2:D4)'],
    ['Min', '', '', '=MIN(D2:D4)'],
    ['Max', '', '', '=MAX(D2:D4)'],
    ['Count', '', '', '=COUNT(D2:D4)'],
  ];

  const evaluated = evaluateTableMatrix(invoiceMatrix);
  assert.equal(evaluated[1][3].formatted, '$5,280.00');
  assert.equal(evaluated[2][3].formatted, '$5,800.00');
  assert.equal(evaluated[3][3].formatted, '$2,400.00');
  assert.equal(evaluated[4][3].formatted, '$13,480.00');
  assert.equal(evaluated[5][3].formatted, '$4,493.33');
  assert.equal(evaluated[6][3].formatted, '$2,400.00');
  assert.equal(evaluated[7][3].formatted, '$5,800.00');
  assert.equal(evaluated[8][3].value, 3);

  // ABOVE shorthand + edge cases (division by zero & cycle detection)
  const aboveMatrix = [
    ['Metric', 'Value'],
    ['Q1', '100'],
    ['Q2', '200'],
    ['Total', '=SUM(ABOVE)'],
    ['DivZero', '=B2/0'],
    ['CycleA', '=B7'],
    ['CycleB', '=B6'],
  ];
  const res = evaluateTableMatrix(aboveMatrix);
  assert.equal(res[3][1].formatted, '300');
  assert.equal(res[4][1].formatted, '#DIV/0!');
  assert.equal(res[5][1].formatted, '#CYCLE!');
});

test('resolveHtmlTableFormulas replaces formula cells with computed values in HTML', () => {
  const html =
    '<table><tbody>' +
    '<tr><th><p>Item</p></th><th><p>Qty</p></th><th><p>Price</p></th><th><p>Total</p></th></tr>' +
    '<tr><td><p>Desk</p></td><td><p>2</p></td><td><p>$500</p></td><td><p>=B2*C2</p></td></tr>' +
    '<tr><td><p>Sum</p></td><td><p></p></td><td><p></p></td><td><p>=SUM(ABOVE)</p></td></tr>' +
    '</tbody></table>';
  const resolved = resolveHtmlTableFormulas(html);
  assert.ok(resolved.includes('<p>$1,000.00</p>'));
  assert.ok(!resolved.includes('<p>=B2*C2</p>'));
  assert.ok(!resolved.includes('<p>=SUM(ABOVE)</p>'));
});

// Phase 2 Tests: Smart Variables ({{tokens}})
test('resolveSmartVariables resolves built-in and custom tokens safely', () => {
  const fixedDate = new Date(2026, 10, 26); // Nov 26, 2026
  const out = resolveSmartVariables(
    'Title: {{doc_title}} | Page {{page}}/{{total_pages}} | Client: {{CLIENT_NAME}} | Date: {{today}} | Unknown: {{missing}}',
    {
      docTitle: 'Master Agreement',
      page: 2,
      totalPages: 5,
      today: fixedDate,
      custom: { client_name: 'Apex & Co <VIP>' },
    },
    true
  );
  assert.ok(out.includes('Title: Master Agreement'));
  assert.ok(out.includes('Page 2/5'));
  assert.ok(out.includes('Client: Apex &amp; Co &lt;VIP&gt;'));
  assert.ok(out.includes('Nov 26, 2026'));
  assert.ok(out.includes('{{missing}}'));
});

// Phase 2 Tests: Embedded SVG Charts & Syntax Tokenizer
test('renderChartSvg produces crisp vector SVG for bar, line, and pie charts', () => {
  for (const type of ['bar', 'line', 'pie'] as const) {
    const svg = renderChartSvg(defaultChartSpec(type));
    assert.ok(svg.startsWith('<svg'));
    assert.ok(svg.includes('</svg>'));
    assert.ok(svg.includes('Q1'));
  }
});

test('tokenizeCode highlights keywords, strings, comments, and numbers', () => {
  const tokens = tokenizeCode('const total = 42; // invoice\nconst name = "Folio";', 'typescript');
  assert.ok(tokens.some((t) => t.type === 'keyword' && t.text === 'const'));
  assert.ok(tokens.some((t) => t.type === 'number' && t.text === '42'));
  assert.ok(tokens.some((t) => t.type === 'comment'));
  assert.ok(tokens.some((t) => t.type === 'string' && t.text === '"Folio"'));
});

// Phase 3 Tests: Version History Visual Diff, Sanitization Hardening & Comment Migration
test('computeWordDiff highlights additions, deletions, and exact word deltas', () => {
  const diff = computeWordDiff(
    'Folio Press ships fast local documents.',
    'Folio Press ships ultra fast offline studio documents with history.'
  );
  assert.equal(diff.addedWords, 5);
  assert.equal(diff.removedWords, 1);
  assert.ok(diff.segments.some((s) => s.type === 'add' && s.text.includes('offline')));
  assert.ok(diff.segments.some((s) => s.type === 'remove' && s.text.includes('local')));
  assert.equal(computeWordDiff('Same text', 'Same text').addedWords, 0);
});

test('sanitizeHtmlFragment strips scripts, iframes, inline event handlers, and javascript URLs', () => {
  const dirty =
    '<p onclick="alert(1)">Hello</p><script>evil()</script><iframe src="https://evil.test"></iframe><a href="javascript:alert(2)">Click</a><img src="data:text/html,boom" onerror="x()" />';
  const clean = sanitizeHtmlFragment(dirty);
  assert.ok(!clean.includes('<script'));
  assert.ok(!clean.includes('<iframe'));
  assert.ok(!clean.includes('onclick'));
  assert.ok(!clean.includes('onerror'));
  assert.ok(!clean.includes('javascript:'));
  assert.ok(!clean.includes('data:text/html'));
  assert.ok(clean.includes('Hello'));
});

test('migrateLegacyDocument preserves comments and replies safely', () => {
  const migrated = migrateLegacyDocument({
    id: 'doc-c',
    title: 'Reviewed Brief',
    contentHtml: '<p>Draft text</p>',
    comments: [
      {
        id: 'cmt-1',
        anchorText: 'Draft text',
        author: 'Reviewer',
        body: 'Clarify timeline',
        createdAt: '2026-11-26T10:00:00.000Z',
        resolved: false,
        replies: [{ id: 'rep-1', author: 'Author', body: 'Updated!', createdAt: '2026-11-26T10:05:00.000Z' }],
      },
    ],
  });
  assert.equal(migrated.comments.length, 1);
  assert.equal(migrated.comments[0].replies.length, 1);
  assert.equal(migrated.comments[0].body, 'Clarify timeline');
});

// Phase 5 Tests: Flexible Page Numbering, PDF Run Merging, Auto-Pagination, Clickable TOC & DOCX Normalization
test('toRomanNumeral, toAlphaLabel, formatPageNumberLabel, and formatTocPageNumber format all numbering styles', () => {
  assert.equal(toRomanNumeral(4, false), 'iv');
  assert.equal(toRomanNumeral(14, true), 'XIV');
  assert.equal(toAlphaLabel(1), 'A');
  assert.equal(toAlphaLabel(27), 'AA');

  assert.equal(
    formatPageNumberLabel(2, 11, { ...baseSettings, pageNumberFormat: 'page_x_of_y' }),
    'Page 2 of 11'
  );
  assert.equal(
    formatPageNumberLabel(2, 11, { ...baseSettings, pageNumberFormat: 'x_slash_y' }),
    '2 / 11'
  );
  assert.equal(
    formatPageNumberLabel(3, 11, { ...baseSettings, pageNumberFormat: 'number' }),
    '3'
  );
  assert.equal(
    formatPageNumberLabel(4, 11, { ...baseSettings, pageNumberFormat: 'roman_lower' }),
    'iv'
  );
  assert.equal(
    formatPageNumberLabel(4, 11, { ...baseSettings, pageNumberFormat: 'roman_upper' }),
    'IV'
  );
  assert.equal(
    formatPageNumberLabel(3, 11, { ...baseSettings, pageNumberFormat: 'alpha_upper' }),
    'C'
  );
  assert.equal(
    formatPageNumberLabel(5, 12, {
      ...baseSettings,
      pageNumberFormat: 'custom',
      pageNumberCustomPattern: '— {{page}} of {{total_pages}} —',
    }),
    '— 5 of 12 —'
  );
  assert.equal(
    formatTocPageNumber(6, { ...baseSettings, pageNumberFormat: 'roman_lower' }),
    'vi'
  );
});

test('composeRunningFooterZones places page numbers in left, center, or right cleanly', () => {
  const ctx = { docTitle: 'Thesis', page: 2, totalPages: 8, today: new Date(2026, 10, 26), custom: {} };
  const centered = composeRunningFooterZones(
    {
      ...baseSettings,
      footer: { left: 'Dept. of CS', center: '', right: 'Fall 2026' },
      showPageNumbers: true,
      pageNumberPosition: 'center',
      pageNumberFormat: 'x_slash_y',
    },
    2,
    8,
    ctx
  );
  assert.deepEqual(centered, { left: 'Dept. of CS', center: '2 / 8', right: 'Fall 2026' });

  const leftCombined = composeRunningFooterZones(
    {
      ...baseSettings,
      footer: { left: 'Confidential', center: '', right: '' },
      showPageNumbers: true,
      pageNumberPosition: 'left',
      pageNumberFormat: 'roman_lower',
    },
    3,
    8,
    ctx
  );
  assert.equal(leftCombined.left, 'Confidential · iii');
  assert.equal(leftCombined.center, '');
  assert.equal(leftCombined.right, '');
});

test('mergeStyledTextRuns merges contiguous same-styled tokens without collapsing word spaces', () => {
  const tokens = [
    { text: 'ORGANIZATION', bold: true },
    { text: ' ', bold: true },
    { text: 'PROFILE', bold: true },
    { text: ' ', bold: false },
    { text: 'Overview', bold: false },
  ];
  const merged = mergeStyledTextRuns(tokens, (a, b) => a.bold === b.bold);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].text, 'ORGANIZATION PROFILE');
  assert.equal(merged[1].text, ' Overview');
});

test('normalizeImportedDocxHtml preserves soft line breaks and prevents word smashing', () => {
  const raw = '<p>Submitted by:<br><strong>Alex</strong>Morgan\nRoll No: 42</p>';
  const normalized = normalizeImportedDocxHtml(raw);
  assert.ok(normalized.includes('<br />'));
  assert.ok(normalized.includes('<strong>Alex</strong> Morgan'));
  assert.ok(normalized.includes('<br />Roll No: 42'));
});

test('paginateHtmlForPreview auto-paginates long content, respects breakBeforeH1, and maps TOC heading pages', () => {
  const longPara = `<p>${'Publication typography ensures crisp reading flow across every sheet. '.repeat(26)}</p>`;
  const multiChapterHtml =
    '<div data-type="toc-block" class="folio-toc-block">Table of Contents</div>' +
    '<h1>Chapter One</h1>' +
    longPara +
    longPara +
    '<h2>Section 1.1</h2>' +
    longPara +
    '<h1>Chapter Two</h1>' +
    longPara;

  const autoRes = paginateHtmlForPreview(
    multiChapterHtml,
    { ...baseSettings, breakBeforeH1: false },
    true
  );
  assert.ok(autoRes.pages.length >= 2, 'Long multi-paragraph content should auto-split across sheets');
  assert.equal(autoRes.headingPageMap.length, 3);

  const chapterBreakRes = paginateHtmlForPreview(
    '<h1>Intro</h1><p>Short intro.</p><h1>Second Chapter</h1><p>Starts fresh.</p>',
    { ...baseSettings, breakBeforeH1: true },
    false
  );
  assert.equal(chapterBreakRes.pages.length, 2);
  assert.deepEqual(chapterBreakRes.headingPageMap, [1, 2]);
});

test('serializeDocToStandaloneHtml emits clickable TOC links, Times New Roman academic theme, and hides duplicate banner with cover', () => {
  const academicDoc: StudioDocument = {
    ...sampleDoc,
    settings: {
      ...baseSettings,
      fontTheme: 'academic',
      coverPage: { ...baseSettings.coverPage, enabled: true, hideTitleBannerWithCover: true },
    },
    contentHtml:
      '<div data-type="toc-block">Table of Contents</div>' +
      '<h1>Chapter 1</h1><p>Intro body.</p><h2>Background</h2><p>Details.</p>',
  };
  const html = serializeDocToStandaloneHtml(academicDoc);
  assert.ok(html.includes('Times New Roman'));
  assert.ok(html.includes('href="#folio-h-0"'));
  assert.ok(html.includes('id="folio-h-0"'));
  assert.ok(html.includes('toc-leader'));
  assert.ok(!html.includes('<header class="doc-header">'));

  const migrated = migrateLegacyDocument({ id: 'p5', title: 'P5', contentHtml: '<p>Hi</p>' });
  assert.equal(migrated.settings.pageNumberPosition, 'center');
  assert.equal(migrated.settings.pageNumberFormat, 'page_x_of_y');
  assert.equal(migrated.settings.excludeCoverFromPageNumbers, true);
  assert.equal(migrated.settings.coverPage.hideTitleBannerWithCover, true);
  assert.equal(migrated.settings.breakBeforeH1, false);
});

test('serializeDocToMarkdown cleanly fences empty and filled code blocks with surrounding newlines around LaTeX and headings', () => {
  const mdDoc: StudioDocument = {
    ...sampleDoc,
    title: 'Technical Spec',
    subtitle: '',
    contentHtml:
      '<h2>Snippet</h2>' +
      '<pre data-language="typescript" class="folio-code-block"><code class="language-typescript"></code></pre>' +
      '<div data-type="math-block" data-latex="E = mc^2" class="folio-math-block">$$E = mc^2$$</div>' +
      '<pre data-language="python" class="folio-code-block"><code class="language-python">def add(a, b):\n    return a + b</code></pre>' +
      '<h2>Next Section</h2>' +
      '<p>Inline formula <span data-type="inline-math" data-latex="a^2+b^2=c^2">$a^2+b^2=c^2$</span> done.</p>',
  };

  const md = serializeDocToMarkdown(mdDoc);
  assert.ok(md.includes('## Snippet\n\n```typescript\n\n```\n\n$$'), 'Empty code block must be cleanly fenced and separated from adjacent LaTeX');
  assert.ok(md.includes('$$\nE = mc^2\n$$\n\n```python'), 'LaTeX block must be cleanly separated from following code block');
  assert.ok(md.includes('def add(a, b):\n    return a + b\n```\n\n## Next Section'), 'Filled code block must be separated from following heading');
  assert.ok(!md.includes('```$$'), 'Fenced backticks must never concatenate directly with $$');
  assert.ok(!md.includes('```#'), 'Fenced backticks must never concatenate directly with headings');
  assert.ok(md.includes('$a^2+b^2=c^2$'), 'Inline LaTeX math must serialize cleanly');
});

test('findEscapeContainerDepth detects enclosing tables and callouts for top-level block insertion', async () => {
  const { findEscapeContainerDepth } = await import('../editor/blockInsert');
  assert.equal(
    findEscapeContainerDepth([
      { depth: 1, name: 'table' },
      { depth: 2, name: 'tableRow' },
      { depth: 3, name: 'tableCell' },
      { depth: 4, name: 'paragraph' },
    ]),
    1
  );
  assert.equal(
    findEscapeContainerDepth([
      { depth: 1, name: 'callout' },
      { depth: 2, name: 'paragraph' },
    ]),
    1
  );
  assert.equal(
    findEscapeContainerDepth([
      { depth: 1, name: 'paragraph' },
    ]),
    null
  );
});

// Phase 6 Tests: Page 2 Start Numbering, Section Breaks, Empty-Line Parity, PDF Bold Spacing, Image Watermarks & Empty Title
test('differentFirstPageStartNumber starts Page 2 numbering at 1 (Roman i) independently of Cover Page Builder', () => {
  const html =
    '<p>Cover content on page 1</p>' +
    '<div data-type="page-break" class="folio-page-break"><span>Page Break</span></div>' +
    '<h1>Abstract</h1><p>Front matter page.</p>' +
    '<div data-type="page-break" class="folio-page-break"><span>Page Break</span></div>' +
    '<h1>Acknowledgements</h1><p>Second front matter page.</p>';

  const res = paginateHtmlForPreview(
    html,
    {
      ...baseSettings,
      coverPage: { ...baseSettings.coverPage, enabled: false },
      differentFirstPage: true,
      differentFirstPageStartNumber: 1,
      pageNumberFormat: 'roman_lower',
    },
    false
  );

  assert.equal(res.sheets.length, 3);
  assert.equal(res.sheets[0].hideHeaderFooter, true);
  assert.equal(res.sheets[1].hideHeaderFooter, false);
  assert.equal(res.sheets[1].displayPageNum, 1);
  assert.equal(formatTocPageNumber(res.sheets[1].displayPageNum, res.sheets[1].effectiveSettings), 'i');
  assert.equal(res.sheets[2].displayPageNum, 2);
  assert.equal(formatTocPageNumber(res.sheets[2].displayPageNum, res.sheets[2].effectiveSettings), 'ii');
  assert.deepEqual(res.headingPageLabels, ['i', 'ii']);
});

test('Section Breaks switch numbering format (Roman -> Arabic restart at 1) and section headers cleanly', () => {
  const html =
    '<h1>Front Matter</h1><p>Abstract text.</p>' +
    '<div data-type="section-break" class="folio-section-break"><span>Section Break</span></div>' +
    '<h1>Chapter 1</h1><p>Main chapter body.</p>';

  assert.equal(countSectionsInHtml(html), 2);

  const res = paginateHtmlForPreview(
    html,
    {
      ...baseSettings,
      pageNumberFormat: 'roman_lower',
      sectionSettings: {
        1: {
          pageNumberFormat: 'number',
          restartNumbering: true,
          startAt: 1,
          header: { left: 'Chapter 1 Header', center: '', right: '' },
        },
      },
    },
    false
  );

  assert.equal(res.sectionCount, 2);
  assert.equal(res.sheets.length, 2);
  assert.equal(res.sheets[0].sectionIndex, 0);
  assert.equal(res.sheets[0].effectiveSettings.pageNumberFormat, 'roman_lower');
  assert.equal(res.sheets[1].sectionIndex, 1);
  assert.equal(res.sheets[1].displayPageNum, 1);
  assert.equal(res.sheets[1].effectiveSettings.pageNumberFormat, 'number');
  assert.equal(res.sheets[1].effectiveSettings.header.left, 'Chapter 1 Header');
  assert.deepEqual(res.headingPageLabels, ['i', '1']);
});

test('empty spacer paragraphs (<p></p>, <p><br></p>, <p>&nbsp;</p>) estimate identical single-line height', () => {
  const hEmpty = estimateHtmlBlockHeightMm('<p></p>', 166, 1.65).heightMm;
  const hBr = estimateHtmlBlockHeightMm('<p><br></p>', 166, 1.65).heightMm;
  const hNbsp = estimateHtmlBlockHeightMm('<p>&nbsp;</p>', 166, 1.65).heightMm;
  assert.equal(hEmpty, hBr);
  assert.equal(hEmpty, hNbsp);
  assert.ok(hEmpty > 6 && hEmpty < 14);
});

test('pdfTextLayout strictly preserves spaces across bold/regular boundaries, leading indents, and justify spacing', () => {
  // Simulate jsPDF bug where raw measure(' ') returns 0 or drops trailing space width
  const buggyJsPdfMeasure = (text: string): number => text.trim().length * 2.0;

  const spaceW = computeSafeSpaceWidth(buggyJsPdfMeasure, 11);
  assert.ok(spaceW >= 1.0, 'Safe space width must enforce a non-zero floor even if font reports 0');

  const safeSpanW = measureSafeTextWidth('entitled ', buggyJsPdfMeasure, 11);
  assert.ok(safeSpanW > buggyJsPdfMeasure('entitled'), 'Trailing space must add measurable width');

  const spans = [
    { text: 'entitled ', bold: false, italic: false, underline: false, strike: false, code: false },
    { text: '"DATA ANALYTICS"', bold: true, italic: false, underline: false, strike: false, code: false },
    { text: ' by ', bold: false, italic: false, underline: false, strike: false, code: false },
    { text: 'Patel ', bold: true, italic: false, underline: false, strike: false, code: false },
    { text: 'and', bold: false, italic: false, underline: false, strike: false, code: false },
  ];

  const lines = layoutStyledLines(spans, {
    maxWidthMm: 160,
    baseFontSizePt: 11,
    measureChunk: (t) => t.length * 2.0,
    measureSpace: (_s, pt) => computeSafeSpaceWidth(buggyJsPdfMeasure, pt),
  });
  assert.equal(lines.length, 1);

  const ops = positionLineTokens(lines[0], 20, 160, 'left');
  const words = ops.filter((o) => !o.isSpace);
  assert.deepEqual(
    words.map((w) => w.text),
    ['entitled', '"DATA', 'ANALYTICS"', 'by', 'Patel', 'and']
  );

  // Verify strict non-overlapping gap between every consecutive word (especially bold/regular transitions!)
  for (let i = 1; i < words.length; i += 1) {
    const prev = words[i - 1];
    const curr = words[i];
    const gap = curr.x - (prev.x + prev.width);
    assert.ok(
      gap >= spaceW * 0.95,
      `Expected clean space gap between "${prev.text}" and "${curr.text}", got ${gap}`
    );
  }

  // Verify leading non-breaking space indentation is preserved
  const indentedLines = layoutStyledLines(
    [{ text: '\u00A0\u00A0\u00A0\u00A0Indented line', bold: false, italic: false, underline: false, strike: false, code: false }],
    {
      maxWidthMm: 160,
      baseFontSizePt: 11,
      preserveLeadingSpaces: true,
      measureChunk: (t) => t.length * 2.0,
      measureSpace: () => 1.5,
    }
  );
  const indentedOps = positionLineTokens(indentedLines[0], 20, 160, 'left');
  const firstWord = indentedOps.find((o) => !o.isSpace)!;
  assert.equal(firstWord.x, 20 + 4 * 1.5);

  // Verify justify alignment expands gaps on soft-wrapped lines
  const justifyLines = layoutStyledLines(
    [{ text: 'Alpha Beta Gamma Delta Epsilon Zeta Eta Theta', bold: false, italic: false, underline: false, strike: false, code: false }],
    {
      maxWidthMm: 45,
      baseFontSizePt: 11,
      measureChunk: (t) => t.length * 2.0,
      measureSpace: () => 1.5,
    }
  );
  assert.ok(justifyLines.length >= 2 && justifyLines[0].isSoftWrapped);
  const justifiedOps = positionLineTokens(justifyLines[0], 10, 45, 'justify');
  const lastWordLine1 = justifiedOps.filter((o) => !o.isSpace).pop()!;
  assert.ok(
    Math.abs(lastWordLine1.x + lastWordLine1.width - 55) < 0.01,
    'Justified soft-wrapped line should flush neatly to the right edge'
  );
});

test('image watermark resolution, borderless tables, dot-leader rows, and cleared empty title in standalone HTML', () => {
  const wmSettings: PageSettings = {
    ...baseSettings,
    watermark: {
      mode: 'image',
      preset: 'CONFIDENTIAL',
      customText: '',
      opacity: 0.14,
      color: '#64748B',
      imageDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      imageScalePct: 60,
      imageWashout: true,
      hideOnFirstPage: true,
    },
  };
  assert.equal(resolveWatermarkText(wmSettings), '');
  const resolvedImg = resolveWatermarkImage(wmSettings);
  assert.ok(resolvedImg);
  assert.equal(resolvedImg.scalePct, 60);
  assert.equal(resolvedImg.washout, true);
  assert.equal(resolvedImg.hideOnFirstPage, true);

  const blankTitleDoc: StudioDocument = {
    ...sampleDoc,
    title: '',
    subtitle: '',
    settings: wmSettings,
    contentHtml:
      '<table data-borders="none"><tbody><tr><td><p>Left</p></td><td><p>Right</p></td></tr></tbody></table>' +
      '<div data-type="dot-leader" data-title="Figure 1.1 System Flow" data-page="12" data-indent="0" class="folio-dot-leader"></div>',
  };

  const html = serializeDocToStandaloneHtml(blankTitleDoc);
  assert.ok(!html.includes('Untitled Document'), 'Cleared empty title must not inject Untitled Document');
  assert.ok(!html.includes('<header class="doc-header">'), 'Empty title and subtitle must not emit title banner');
  assert.ok(
    html.includes('<div class="watermark"><img src="data:image/png;base64,iVBORw0KGgo="'),
    'Image watermark must be rendered in standalone HTML'
  );
  assert.ok(html.includes('data-borders="none"'), 'Borderless table attribute must be preserved');
  assert.ok(html.includes('Figure 1.1 System Flow'), 'Dot-leader title must render in standalone HTML');
});

// Phase 7 Tests: WYSIWYG PDF DOM Run Grouping & OOXML DOCX Section/Watermark Planning
test('groupDomWordsIntoPdfRuns merges bold centered headings into space-preserving runs without word gluing', () => {
  const pxPerMm = 3.78;
  const measureTextMm = (text: string, _fam: string, style: string, pt: number) => {
    const charW = pt * 0.21 * (style.includes('bold') ? 1.08 : 1.0);
    return text.length * charW;
  };

  const mkWord = (
    text: string,
    leftPx: number,
    rightPx: number,
    blockId: number,
    baselinePx: number,
    opts?: Partial<DomWordBox>
  ): DomWordBox => ({
    text,
    leftPx,
    topPx: baselinePx - 14,
    rightPx,
    bottomPx: baselinePx + 3,
    baselinePx,
    blockId,
    blockLeftPx: 80,
    blockRightPx: 710,
    blockAlign: 'center',
    fontFamily: 'helvetica',
    fontStyle: 'bold',
    fontSizePt: 15,
    colorRgb: [17, 24, 39],
    underline: false,
    strike: false,
    ...opts,
  });

  const words: DomWordBox[] = [
    mkWord('DATA', 310, 362, 1, 120),
    mkWord('ANALYTICS', 369, 480, 1, 120),
    mkWord('Technology,', 290, 392, 2, 150),
    mkWord('Dharmaj', 399, 476, 2, 150),
    mkWord('TABLE', 80, 126, 3, 200, { blockAlign: 'left', fontSizePt: 10 }),
    mkWord('OF', 131, 150, 3, 200, { blockAlign: 'left', fontSizePt: 10 }),
    mkWord('CONTENTS', 155, 224, 3, 200, { blockAlign: 'left', fontSizePt: 10 }),
  ];

  const ops = groupDomWordsIntoPdfRuns(words, { pxPerMm, measureTextMm });
  assert.equal(ops.length, 3);
  assert.equal(ops[0].text, 'DATA ANALYTICS');
  assert.equal(ops[1].text, 'Technology, Dharmaj');
  assert.equal(ops[2].text, 'TABLE OF CONTENTS');

  // Centered heading must be centered around its DOM center inside [80/3.78, 710/3.78]
  const domCenterMm = (310 + 480) / 2 / pxPerMm;
  const opCenterMm = ops[0].xMm + ops[0].widthMm / 2;
  assert.ok(Math.abs(opCenterMm - domCenterMm) < 0.5, 'Centered bold heading must stay centered');
});

test('groupDomWordsIntoPdfRuns preserves style-boundary spaces, attached punctuation, and 2-column alignment isolation', () => {
  const pxPerMm = 3.78;
  const measureTextMm = (text: string, _fam: string, style: string, pt: number) =>
    text.length * pt * 0.2 * (style.includes('bold') ? 1.06 : 1.0);

  // Regular -> Bold -> attached comma -> Regular on same line
  const mixedWords: DomWordBox[] = [
    {
      text: 'by',
      leftPx: 80,
      topPx: 90,
      rightPx: 96,
      bottomPx: 106,
      baselinePx: 103,
      blockId: 10,
      blockLeftPx: 80,
      blockRightPx: 710,
      blockAlign: 'left',
      fontFamily: 'times',
      fontStyle: 'normal',
      fontSizePt: 11,
      colorRgb: [24, 24, 27],
      underline: false,
      strike: false,
    },
    {
      text: 'Patel',
      leftPx: 101,
      topPx: 90,
      rightPx: 138,
      bottomPx: 106,
      baselinePx: 103,
      blockId: 10,
      blockLeftPx: 80,
      blockRightPx: 710,
      blockAlign: 'left',
      fontFamily: 'times',
      fontStyle: 'bold',
      fontSizePt: 11,
      colorRgb: [24, 24, 27],
      underline: false,
      strike: false,
    },
    {
      text: ',',
      leftPx: 138,
      topPx: 90,
      rightPx: 141,
      bottomPx: 106,
      baselinePx: 103,
      blockId: 10,
      blockLeftPx: 80,
      blockRightPx: 710,
      blockAlign: 'left',
      fontFamily: 'times',
      fontStyle: 'normal',
      fontSizePt: 11,
      colorRgb: [24, 24, 27],
      underline: false,
      strike: false,
    },
    {
      text: 'Guide',
      leftPx: 146,
      topPx: 90,
      rightPx: 184,
      bottomPx: 106,
      baselinePx: 103,
      blockId: 10,
      blockLeftPx: 80,
      blockRightPx: 710,
      blockAlign: 'left',
      fontFamily: 'times',
      fontStyle: 'normal',
      fontSizePt: 11,
      colorRgb: [24, 24, 27],
      underline: false,
      strike: false,
    },
  ];

  const mixedOps = groupDomWordsIntoPdfRuns(mixedWords, { pxPerMm, measureTextMm });
  assert.deepEqual(
    mixedOps.map((o) => o.text),
    ['by', 'Patel', ', Guide']
  );
  const gapByPatel = mixedOps[1].xMm - (mixedOps[0].xMm + mixedOps[0].widthMm);
  const gapPatelComma = mixedOps[2].xMm - (mixedOps[1].xMm + mixedOps[1].widthMm);
  assert.ok(gapByPatel >= 0.8, 'Space between regular and bold word must be preserved');
  assert.ok(gapPatelComma < 0.05, 'Attached comma after bold word must NOT gain a spurious space');

  // 2-Column layout: Column 1 (left-aligned) & Column 2 (right-aligned + centered signature) on same Y baseline
  const twoColWords: DomWordBox[] = [
    {
      text: 'Left',
      leftPx: 80,
      topPx: 200,
      rightPx: 106,
      bottomPx: 216,
      baselinePx: 213,
      blockId: 21,
      blockLeftPx: 80,
      blockRightPx: 380,
      blockAlign: 'left',
      fontFamily: 'helvetica',
      fontStyle: 'normal',
      fontSizePt: 11,
      colorRgb: [24, 24, 27],
      underline: false,
      strike: false,
    },
    {
      text: 'Right',
      leftPx: 620,
      topPx: 200,
      rightPx: 656,
      bottomPx: 216,
      baselinePx: 213,
      blockId: 22,
      blockLeftPx: 410,
      blockRightPx: 710,
      blockAlign: 'right',
      fontFamily: 'helvetica',
      fontStyle: 'bold',
      fontSizePt: 11,
      colorRgb: [24, 24, 27],
      underline: false,
      strike: false,
    },
    {
      text: 'Column',
      leftPx: 662,
      topPx: 200,
      rightPx: 710,
      bottomPx: 216,
      baselinePx: 213,
      blockId: 22,
      blockLeftPx: 410,
      blockRightPx: 710,
      blockAlign: 'right',
      fontFamily: 'helvetica',
      fontStyle: 'bold',
      fontSizePt: 11,
      colorRgb: [24, 24, 27],
      underline: false,
      strike: false,
    },
  ];

  const colOps = groupDomWordsIntoPdfRuns(twoColWords, { pxPerMm, measureTextMm });
  assert.equal(colOps.length, 2);
  assert.equal(colOps[0].text, 'Left');
  assert.equal(colOps[1].text, 'Right Column');
  // Column 2 right-aligned run must stay flush to Column 2's right edge (~710/3.78 = 187.8mm), NEVER snap left!
  const col2RightEdgeMm = colOps[1].xMm + colOps[1].widthMm;
  assert.ok(
    Math.abs(col2RightEdgeMm - 710 / pxPerMm) < 0.5,
    `Column 2 right-aligned text must align to right edge, got ${col2RightEdgeMm}`
  );
  assert.ok(colOps[1].xMm > 410 / pxPerMm, 'Column 2 text must stay inside Column 2 bounds');
});

test('applyCssTextTransform and normalizePdfWinAnsiText handle casing and WinAnsi symbols cleanly', () => {
  assert.equal(applyCssTextTransform('Table of Contents', 'uppercase'), 'TABLE OF CONTENTS');
  assert.equal(applyCssTextTransform('hello world', 'capitalize'), 'Hello World');
  assert.equal(normalizePdfWinAnsiText('a → b ≤ c\u00A0d', 'helvetica'), 'a -> b <= c d');
  assert.equal(normalizePdfWinAnsiText('नमस्ते भारत', 'NotoDevanagari'), 'नमस्ते भारत');
});

test('planDocxSections splits differentFirstPage custom start cleanly without invalid start=0 and tracks watermark flags', () => {
  const plans = planDocxSections({
    settings: {
      ...baseSettings,
      coverPage: { ...baseSettings.coverPage, enabled: false },
      differentFirstPage: true,
      differentFirstPageStartNumber: 1,
      pageNumberFormat: 'roman_lower',
      watermark: {
        ...baseSettings.watermark,
        mode: 'image',
        imageDataUrl: 'data:image/png;base64,abc',
        hideOnFirstPage: true,
      },
      sectionSettings: {
        1: {
          pageNumberFormat: 'number',
          restartNumbering: true,
          startAt: 1,
        },
      },
    },
    logicalSectionCount: 2,
    hasPage2InFirstSection: true,
    hasWatermark: true,
  });

  // Expect 3 OOXML sections: Page 1 Lead (no chrome, no watermark, no start=0), Page 2+ Roman i (start=1), Section 2 Arabic 1 (start=1)
  assert.equal(plans.length, 3);
  assert.equal(plans[0].isDifferentFirstPageLead, true);
  assert.equal(plans[0].suppressChrome, true);
  assert.equal(plans[0].includeWatermarkOnDefaultHeader, false);
  assert.equal(plans[0].pageNumberStart, undefined);

  assert.equal(plans[1].isDifferentFirstPageLead, false);
  assert.equal(plans[1].suppressChrome, false);
  assert.equal(plans[1].includeWatermarkOnDefaultHeader, true);
  assert.equal(plans[1].pageNumberStart, 1);
  assert.equal(plans[1].pageNumberFormat, 'roman_lower');

  assert.equal(plans[2].logicalSectionIndex, 1);
  assert.equal(plans[2].includeWatermarkOnDefaultHeader, true);
  assert.equal(plans[2].pageNumberStart, 1);
  assert.equal(plans[2].pageNumberFormat, 'number');

  // Verify ZERO sections ever emit start=0
  for (const p of plans) {
    assert.notEqual(p.pageNumberStart, 0, 'DOCX OOXML section must never emit w:pgNumType w:start="0"');
  }
});

test('planDocxSections preserves watermark on Page 1 when hideOnFirstPage is false', () => {
  const plans = planDocxSections({
    settings: {
      ...baseSettings,
      differentFirstPage: true,
      differentFirstPageStartNumber: 1,
      pageNumberFormat: 'roman_lower',
      watermark: {
        ...baseSettings.watermark,
        mode: 'image',
        imageDataUrl: 'data:image/png;base64,abc',
        hideOnFirstPage: false,
      },
    },
    logicalSectionCount: 1,
    hasPage2InFirstSection: true,
    hasWatermark: true,
  });

  assert.equal(plans.length, 2);
  assert.equal(plans[0].includeWatermarkOnDefaultHeader, true);
  assert.equal(plans[1].includeWatermarkOnDefaultHeader, true);
});





