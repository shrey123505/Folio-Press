import type { StudioDocument } from '../types/document';

export interface SmartVariableContext {
  docTitle: string;
  page?: number;
  totalPages?: number;
  today?: Date;
  custom?: Record<string, string>;
}

export const BUILTIN_VARIABLE_DOCS: Array<{ token: string; label: string; description: string }> = [
  { token: '{{today}}', label: 'Today’s Date', description: 'Current formatted date' },
  { token: '{{doc_title}}', label: 'Document Title', description: 'Live title of this document' },
  { token: '{{page}}', label: 'Current Page', description: 'Active printed page number' },
  { token: '{{total_pages}}', label: 'Total Pages', description: 'Total sheet count' },
];

export function formatIsoToday(date: Date = new Date()): string {
  try {
    return date.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function buildVariableMap(ctx: SmartVariableContext): Record<string, string> {
  const map: Record<string, string> = {};
  if (ctx.custom) {
    for (const [k, v] of Object.entries(ctx.custom)) {
      const normalized = k.trim().toLowerCase().replace(/\s+/g, '_');
      if (normalized) map[normalized] = v;
    }
  }
  map.today = formatIsoToday(ctx.today);
  map.doc_title = ctx.docTitle || 'Untitled Document';
  map.page = String(ctx.page ?? 1);
  map.total_pages = String(ctx.totalPages ?? 1);
  return map;
}

/**
 * Resolves `{{variable_name}}` tokens in plain text or HTML strings.
 * Unknown variables remain intact so authors can spot typos or fill them in later.
 */
export function resolveSmartVariables(
  input: string,
  ctx: SmartVariableContext,
  escapeForHtml = false
): string {
  if (!input || !input.includes('{{')) return input;
  const map = buildVariableMap(ctx);
  return input.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (full, rawKey: string) => {
    const key = rawKey.trim().toLowerCase();
    if (!(key in map)) return full;
    const val = map[key];
    if (!escapeForHtml) return val;
    return val
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  });
}

export function buildDocVariableContext(
  doc: StudioDocument,
  page = 1,
  totalPages = 1,
  today?: Date
): SmartVariableContext {
  return {
    docTitle: doc.title,
    page,
    totalPages,
    today,
    custom: doc.variables ?? {},
  };
}
