import type { StudioDocument } from '../types/document';
import { resolveAccentHex } from '../utils/documentEngine';
import { buildDocVariableContext, resolveSmartVariables } from '../utils/smartVariables';

interface CoverPageViewProps {
  doc: StudioDocument;
  isNightPaper: boolean;
  totalPages: number;
  compact?: boolean;
}

export function CoverPageView({
  doc,
  isNightPaper,
  totalPages,
  compact = false,
}: CoverPageViewProps) {
  const { coverPage } = doc.settings;
  if (!coverPage?.enabled) return null;

  const accent = resolveAccentHex(doc.settings);
  const ctx = buildDocVariableContext(doc, 1, totalPages);
  const title = resolveSmartVariables(doc.title || 'Untitled Document', ctx);
  const subtitle = resolveSmartVariables(doc.subtitle || '', ctx);
  const eyebrow = resolveSmartVariables(coverPage.eyebrow || '', ctx);
  const author = resolveSmartVariables(coverPage.author || '', ctx);
  const dateStr = resolveSmartVariables(coverPage.date || '{{today}}', ctx);

  if (coverPage.layout === 'split') {
    return (
      <div
        data-testid="cover-page-sheet"
        className="flex flex-1 flex-col justify-between"
      >
        <div
          className="rounded-md px-6 py-10 text-white"
          style={{ backgroundColor: accent }}
        >
          {eyebrow && (
            <div className="text-[11px] font-semibold uppercase tracking-[0.16em] opacity-85">
              {eyebrow}
            </div>
          )}
          <h1
            className={`doc-heading-display mt-3 font-bold leading-tight tracking-tight ${
              compact ? 'text-2xl' : 'text-4xl'
            }`}
          >
            {title}
          </h1>
          {subtitle && (
            <p className="mt-3 max-w-xl text-sm leading-relaxed opacity-90">{subtitle}</p>
          )}
        </div>

        <div className="mt-auto flex items-end justify-between border-t border-current/15 pt-5 text-xs opacity-75">
          <div>
            <div className="text-[10px] uppercase tracking-wider opacity-70">Prepared By</div>
            <div className="mt-0.5 font-semibold">{author}</div>
          </div>
          <div className="text-right">
            <div className="text-[10px] uppercase tracking-wider opacity-70">Date</div>
            <div className="mt-0.5 font-medium tabular-nums">{dateStr}</div>
          </div>
        </div>
      </div>
    );
  }

  if (coverPage.layout === 'editorial') {
    return (
      <div
        data-testid="cover-page-sheet"
        className="flex flex-1 flex-col items-center justify-center text-center"
      >
        {eyebrow && (
          <div
            className="text-[11px] font-semibold uppercase tracking-[0.2em]"
            style={{ color: isNightPaper ? '#93C5FD' : accent }}
          >
            {eyebrow}
          </div>
        )}
        <div
          className="my-5 h-px w-16"
          style={{ backgroundColor: isNightPaper ? '#93C5FD' : accent }}
        />
        <h1
          className={`doc-heading-display max-w-lg font-bold leading-tight tracking-tight ${
            compact ? 'text-2xl' : 'text-[38px]'
          }`}
        >
          {title}
        </h1>
        {subtitle && (
          <p className="mt-4 max-w-md text-sm leading-relaxed opacity-70">{subtitle}</p>
        )}
        <div className="mt-14 space-y-1 text-xs opacity-70">
          {author && <div className="font-semibold">{author}</div>}
          {dateStr && <div className="tabular-nums">{dateStr}</div>}
        </div>
      </div>
    );
  }

  // Executive Minimal (default)
  return (
    <div
      data-testid="cover-page-sheet"
      className="flex flex-1 flex-col justify-between py-6"
    >
      <div className="flex items-center justify-between text-xs opacity-65">
        <span className="font-semibold uppercase tracking-[0.14em]" style={{ color: isNightPaper ? '#93C5FD' : accent }}>
          {eyebrow || 'Executive Brief'}
        </span>
        <span className="tabular-nums">{dateStr}</span>
      </div>

      <div className="my-auto py-12">
        <div
          className="mb-5 h-1 w-12 rounded-full"
          style={{ backgroundColor: isNightPaper ? '#93C5FD' : accent }}
        />
        <h1
          className={`doc-heading-display max-w-2xl font-bold leading-[1.14] tracking-tight ${
            compact ? 'text-2xl' : 'text-[40px]'
          }`}
        >
          {title}
        </h1>
        {subtitle && (
          <p className="mt-4 max-w-xl text-[15px] leading-relaxed opacity-70">{subtitle}</p>
        )}
      </div>

      <div className="flex items-center justify-between border-t border-current/15 pt-4 text-xs opacity-70">
        <span className="font-medium">{author}</span>
        <span>{doc.category}</span>
      </div>
    </div>
  );
}
