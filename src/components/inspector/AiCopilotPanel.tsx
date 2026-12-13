import { StudioDialog } from '../StudioControls';
import { useEffect, useRef, useState } from 'react';
import { ArrowDownToLine, Loader2, Replace, Send, Sparkles, X } from 'lucide-react';
import type { StudioDocument } from '../../types/document';
import { requestAiAssist, type AiStatusResponse } from '../../utils/aiClient';
import {
  parseMarkdownToHtml,
  sanitizeHtmlFragment,
  extractPlainTextFromHtml,
} from '../../utils/documentEngine';

interface AiCopilotPanelProps {
  readOnly: boolean;
  doc: StudioDocument;
  aiStatus: AiStatusResponse;
  onInsertMarkdown: (markdown: string, mode: 'insert' | 'replace') => void;
}

const STARTER_PROMPTS = [
  {
    label: 'GST Invoice (₹45,000)',
    prompt:
      'Create a professional Indian GST Invoice for ₹45,000 web development & UI/UX services with 18% GST breakdown table, payment terms, and bank details section.',
  },
  {
    label: 'Offer Letter',
    prompt:
      'Draft a formal, warm employment offer letter for a Senior Product Engineer including compensation table, start date, benefits checklist, and acceptance signature section.',
  },
  {
    label: '5-Bullet Executive Summary',
    prompt:
      'Summarize the current document in 5 crisp executive bullet points highlighting key takeaways, metrics, and recommended next actions.',
  },
  {
    label: 'Project Milestone Plan',
    prompt:
      'Generate a structured 4-phase project roadmap with a Markdown timeline table (Phase, Deliverable, Owner, Target Week) and launch readiness checklist.',
  },
];

export function AiCopilotPanel({ doc, readOnly, aiStatus, onInsertMarkdown }: AiCopilotPanelProps) {
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [activePresetLabel, setActivePresetLabel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [previewMarkdown, setPreviewMarkdown] = useState<string | null>(null);
  const [abortController, setAbortController] = useState<AbortController | null>(null);

  const preview = useRef<HTMLElement>(null);
  useEffect(() => () => abortController?.abort(), [abortController]);
  useEffect(() => {
    if (previewMarkdown) preview.current?.scrollIntoView({ block: 'nearest' });
  }, [previewMarkdown]);
  const runPrompt = async (textToRun: string, presetLabel: string | null = null) => {
    const trimmed = textToRun.trim();
    if (!trimmed || loading) return;

    const controller = new AbortController();
    setAbortController(controller);
    setLoading(true);
    setActivePresetLabel(presetLabel);
    setError(null);

    try {
      const excerpt = extractPlainTextFromHtml(doc.contentHtml).slice(0, 3500);
      const res = await requestAiAssist(
        {
          action: 'generateDocument',
          prompt: trimmed,
          documentTitle: doc.title,
          documentExcerpt: excerpt,
        },
        { signal: controller.signal },
      );
      setPreviewMarkdown(res.markdown);
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(
        err instanceof Error ? err.message : 'Unable to generate content right now. Please try again.',
      );
    } finally {
      setLoading(false);
      setActivePresetLabel(null);
      setAbortController(null);
    }
  };

  const handleQuickGeneratorClick = async (label: string, presetPrompt: string) => {
    if (loading) return;
    setPrompt(presetPrompt);
    try {
      await runPrompt(presetPrompt, label);
    } finally {
      setLoading(false);
      setActivePresetLabel(null);
    }
  };

  return (
    <div className="space-y-4 p-4" data-testid="ai-copilot-panel">
      {/* Connection Status Note (Zero API key inputs per platform security) */}
      <div className="rounded-md border border-[#E2E6EC] bg-white p-2.5 text-xs dark:border-[#2A303C] dark:bg-[#1E222B]">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 font-semibold text-[#111827] dark:text-[#F1F5F9]">
            <Sparkles className="h-3.5 w-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
            <span>Gemini AI Copilot</span>
          </span>
          <span
            className={`text-[10.5px] font-semibold ${
              aiStatus.configured
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-[#64748B] dark:text-[#94A3B8]'
            }`}
          >
            {aiStatus.configured ? 'Ready' : 'Offline'}
          </span>
        </div>
        <p className="mt-1 text-[11px] leading-relaxed text-[#64748B] dark:text-[#94A3B8]">
          {aiStatus.configured
            ? 'Powered by Gemini on the server. Preview every draft before inserting into your document.'
            : 'Offline studio mode active. To enable AI drafting and selection rewrites, set GEMINI_API_KEY on the server.'}
        </p>
      </div>

      {/* Custom Prompt Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void runPrompt(prompt, null);
        }}
        className="space-y-2 border-t border-[#E2E6EC] pt-3.5 dark:border-[#2A303C]"
      >
        <label
          htmlFor="ai-copilot-prompt"
          className="block text-[11px] font-semibold text-[#64748B] dark:text-[#94A3B8]"
        >
          What would you like to draft?
        </label>
        <textarea
          id="ai-copilot-prompt"
          rows={4}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Describe a document, table, checklist, or executive summary to draft…"
          className="w-full resize-none rounded-md border border-[#E2E6EC] bg-white p-2.5 text-xs text-[#111827] placeholder:text-[#94A3B8] focus:border-[#2563EB] focus:outline-none dark:border-[#2A303C] dark:bg-[#1E222B] dark:text-[#F1F5F9]"
        />
        <div className="flex items-center gap-1.5">
          <button
            type="submit"
            disabled={loading || !prompt.trim()}
            data-testid="ai-generate-btn"
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md bg-[#2563EB] py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-50 dark:bg-[#3B82F6] dark:hover:bg-[#2563EB]"
          >
            {loading ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span role="status">Drafting with Gemini…</span>
              </>
            ) : (
              <>
                <Send className="h-3.5 w-3.5" />
                <span>Generate Preview</span>
              </>
            )}
          </button>
          {loading && abortController && (
            <button
              type="button"
              onClick={() => abortController.abort()}
              aria-label="Cancel AI generation"
              className="rounded-md border border-[#E2E6EC] bg-white px-2.5 py-2 text-xs font-medium text-[#64748B] hover:bg-[#F8F9FB] hover:text-[#111827] dark:border-[#2A303C] dark:bg-[#1E222B] dark:text-[#94A3B8] dark:hover:text-[#F1F5F9]"
            >
              Cancel
            </button>
          )}
        </div>
      </form>

      {error && (
        <div
          role="alert"
          data-testid="ai-error-alert"
          className="flex items-start justify-between gap-2 rounded-md border border-red-300 bg-red-50 p-2.5 text-[11.5px] leading-relaxed text-red-900 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-200"
        >
          <span className="min-w-0 flex-1">
            {error}{' '}
            <button className="underline" onClick={() => void runPrompt(prompt)}>
              Retry
            </button>
          </span>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Dismiss error"
            className="shrink-0 rounded p-0.5 text-red-700 hover:bg-red-100 dark:text-red-300 dark:hover:bg-red-500/20"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Preview before modifying document */}
      {previewMarkdown && (
        <section
          ref={preview}
          data-testid="ai-preview-card"
          className="space-y-2 rounded-lg border border-[#2563EB] bg-white p-3 shadow-sm dark:border-[#3B82F6] dark:bg-[#1E222B]"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-[#2563EB] dark:text-[#60A5FA]">
              Draft Preview
            </span>
            <button
              type="button"
              onClick={() => setPreviewMarkdown(null)}
              aria-label="Discard draft"
              className="rounded p-0.5 text-[#64748B] hover:bg-[#F1F5F9] dark:text-[#94A3B8] dark:hover:bg-[#2A303C]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div
            className="draft-preview"
            dangerouslySetInnerHTML={{
              __html: sanitizeHtmlFragment(parseMarkdownToHtml(previewMarkdown).contentHtml),
            }}
          />
          <details>
            <summary>Markdown source</summary>
            <pre className="whitespace-pre-wrap break-words text-xs">{previewMarkdown}</pre>
          </details>
          {readOnly && <p className="text-xs">Switch to editing to use this draft.</p>}
          <fieldset
            disabled={readOnly || loading}
            className="grid grid-cols-2 gap-1.5 disabled:opacity-50"
          >
            <button
              type="button"
              onClick={() => {
                onInsertMarkdown(previewMarkdown, 'insert');
                setPreviewMarkdown(null);
              }}
              className="inline-flex items-center justify-center gap-1 rounded-md bg-[#2563EB] py-1.5 text-[11px] font-semibold text-white hover:bg-[#1D4ED8]"
            >
              <ArrowDownToLine className="h-3 w-3" />
              <span>Insert</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmReplace(true);
              }}
              className="inline-flex items-center justify-center gap-1 rounded-md border border-[#E2E6EC] bg-white py-1.5 text-[11px] font-semibold text-[#111827] hover:border-[#2563EB] dark:border-[#2A303C] dark:bg-[#161920] dark:text-[#F1F5F9]"
            >
              <Replace className="h-3 w-3" />
              <span>Replace Doc</span>
            </button>
          </fieldset>
        </section>
      )}
      {confirmReplace && previewMarkdown && (
        <StudioDialog title="Replace document?" onClose={() => setConfirmReplace(false)}>
          <p className="dialog-copy">Replace the current document with this draft?</p>
          <div className="dialog-actions">
            <button data-initial-focus onClick={() => setConfirmReplace(false)}>
              Cancel
            </button>
            <button
              className="danger"
              onClick={() => {
                onInsertMarkdown(previewMarkdown, 'replace');
                setPreviewMarkdown(null);
                setConfirmReplace(false);
              }}
            >
              Confirm
            </button>
          </div>
        </StudioDialog>
      )}
      <section className="space-y-1.5">
        <div className="text-[11px] font-semibold text-[#64748B] dark:text-[#94A3B8]">Quick drafts</div>
        <div className="grid grid-cols-1 gap-1.5">
          {STARTER_PROMPTS.map((item, index) => {
            const isThisActive = loading && activePresetLabel === item.label;
            return (
              <button
                key={item.label}
                type="button"
                disabled={loading}
                onClick={() => void handleQuickGeneratorClick(item.label, item.prompt)}
                className="flex items-center justify-between gap-2 rounded-md border border-[#E2E6EC] bg-white px-2.5 py-2 text-left text-xs font-medium text-[#111827] transition-colors hover:border-[#2563EB] hover:bg-[#EFF6FF]/60 disabled:opacity-50 dark:border-[#2A303C] dark:bg-[#1E222B] dark:text-[#F1F5F9] dark:hover:border-[#3B82F6] dark:hover:bg-blue-500/15"
              >
                <span>
                  <small className="block opacity-75">
                    {['Finance', 'Correspondence', 'Summary', 'Planning'][index]}
                  </small>
                  {item.label}
                </span>
                {isThisActive && (
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#2563EB]" />
                )}
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
