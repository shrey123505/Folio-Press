import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { DOCUMENT_TEMPLATES } from '../data/templates';
import type { DocumentTemplate } from '../types/document';
import { resolveAccentHex } from '../utils/documentEngine';

interface TemplateModalProps {
  open: boolean;
  onClose: () => void;
  onSelectTemplate: (template: DocumentTemplate) => void;
}

function MiniaturePagePreview({ template }: { template: DocumentTemplate }) {
  const accent = resolveAccentHex(template.settings);

  return (
    <div
      aria-hidden="true"
      className="relative mb-3 flex aspect-[210/140] w-full flex-col justify-between overflow-hidden rounded border border-[#E2E6EC] bg-white p-3 shadow-2xs dark:border-[#2A303C] dark:bg-[#1B1E26]"
    >
      <div className="space-y-1.5">
        {/* Title bar */}
        <div
          className="h-2 rounded-xs"
          style={{
            backgroundColor: accent,
            width: template.layoutPreview === 'blank' ? '34%' : '62%',
            opacity: template.layoutPreview === 'blank' ? 0.25 : 0.9,
          }}
        />
        <div className="h-1 w-2/5 rounded-xs bg-[#CBD5E1] dark:bg-[#475569]" />
        <div className="my-1.5 h-px w-full bg-[#E2E6EC] dark:bg-[#2A303C]" />

        {template.layoutPreview === 'proposal' && (
          <div className="space-y-1.5">
            <div className="h-1 w-full rounded-xs bg-[#CBD5E1]/80 dark:bg-[#475569]" />
            <div className="h-1 w-5/6 rounded-xs bg-[#CBD5E1]/70 dark:bg-[#475569]" />
            <div className="mt-1.5 grid grid-cols-3 gap-0.5 rounded border border-[#E2E6EC] p-1 dark:border-[#2A303C]">
              <div className="h-1.5 bg-[#E2E6EC] dark:bg-[#2A303C]" />
              <div className="h-1.5 bg-[#E2E6EC] dark:bg-[#2A303C]" />
              <div className="h-1.5 bg-[#E2E6EC] dark:bg-[#2A303C]" />
              <div className="h-1 bg-[#F1F5F9] dark:bg-[#161920]" />
              <div className="h-1 bg-[#F1F5F9] dark:bg-[#161920]" />
              <div className="h-1 bg-[#F1F5F9] dark:bg-[#161920]" />
            </div>
          </div>
        )}

        {template.layoutPreview === 'invoice' && (
          <div className="space-y-1.5">
            <div className="grid grid-cols-4 gap-1 border-b border-[#E2E6EC] pb-1 dark:border-[#2A303C]">
              <div className="col-span-2 h-1.5 rounded-xs bg-[#94A3B8]/50" />
              <div className="h-1.5 rounded-xs bg-[#94A3B8]/50" />
              <div className="h-1.5 rounded-xs bg-[#94A3B8]/50" />
            </div>
            <div className="grid grid-cols-4 gap-1">
              <div className="col-span-2 h-1 rounded-xs bg-[#CBD5E1]/70 dark:bg-[#475569]" />
              <div className="h-1 rounded-xs bg-[#CBD5E1]/70 dark:bg-[#475569]" />
              <div className="h-1 rounded-xs bg-[#CBD5E1]/70 dark:bg-[#475569]" />
            </div>
            <div className="flex justify-end pt-1">
              <div className="h-2 w-1/3 rounded-xs" style={{ backgroundColor: accent, opacity: 0.7 }} />
            </div>
          </div>
        )}

        {template.layoutPreview === 'resume' && (
          <div className="space-y-1.5">
            <div className="h-1.5 w-1/4 rounded-xs" style={{ backgroundColor: accent, opacity: 0.7 }} />
            <div className="h-1 w-full rounded-xs bg-[#CBD5E1]/80 dark:bg-[#475569]" />
            <div className="h-1 w-4/5 rounded-xs bg-[#CBD5E1]/70 dark:bg-[#475569]" />
            <div className="h-1.5 w-1/3 rounded-xs pt-0.5" style={{ backgroundColor: accent, opacity: 0.7 }} />
            <div className="h-1 w-5/6 rounded-xs bg-[#CBD5E1]/70 dark:bg-[#475569]" />
          </div>
        )}

        {template.layoutPreview === 'minutes' && (
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5">
              <div className="h-2 w-2 rounded-xs" style={{ backgroundColor: accent }} />
              <div className="h-1 w-3/4 rounded-xs bg-[#CBD5E1]/80 dark:bg-[#475569]" />
            </div>
            <div className="flex items-center gap-1.5">
              <div className="h-2 w-2 rounded-xs border" style={{ borderColor: accent }} />
              <div className="h-1 w-2/3 rounded-xs bg-[#CBD5E1]/80 dark:bg-[#475569]" />
            </div>
            <div className="flex items-center gap-1.5">
              <div className="h-2 w-2 rounded-xs border" style={{ borderColor: accent }} />
              <div className="h-1 w-4/5 rounded-xs bg-[#CBD5E1]/80 dark:bg-[#475569]" />
            </div>
          </div>
        )}

        {template.layoutPreview === 'letter' && (
          <div className="space-y-1.5 pt-0.5">
            <div className="h-1 w-1/3 rounded-xs bg-[#94A3B8]/80" />
            <div className="h-1 w-full rounded-xs bg-[#CBD5E1]/80 dark:bg-[#475569]" />
            <div className="h-1 w-full rounded-xs bg-[#CBD5E1]/70 dark:bg-[#475569]" />
            <div className="h-1 w-3/4 rounded-xs bg-[#CBD5E1]/70 dark:bg-[#475569]" />
            <div className="pt-1.5 h-1.5 w-1/4 rounded-xs" style={{ backgroundColor: accent, opacity: 0.65 }} />
          </div>
        )}

        {template.layoutPreview === 'blank' && (
          <div className="pt-4 text-center font-mono text-[10px] text-[#94A3B8]">
            Clean Sheet
          </div>
        )}
      </div>

      <div className="flex items-center justify-between text-[9px] text-[#94A3B8] tabular-nums">
        <span>{template.settings.paperSize.toUpperCase()}</span>
        <span>{template.settings.fontTheme}</span>
      </div>
    </div>
  );
}

export function TemplateModal({ open, onClose, onSelectTemplate }: TemplateModalProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>('All');

  useEffect(() => {
    if (!open) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const categories = ['All', ...Array.from(new Set(DOCUMENT_TEMPLATES.map((t) => t.category)))];
  const visibleTemplates =
    selectedCategory === 'All'
      ? DOCUMENT_TEMPLATES
      : DOCUMENT_TEMPLATES.filter((t) => t.category === selectedCategory);

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label="Close template gallery"
        onClick={onClose}
        className="fixed inset-0 bg-black/45 backdrop-blur-[1px]"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="template-modal-title"
        className="relative z-10 w-full max-w-3xl overflow-hidden rounded-xl border border-[#E2E6EC] bg-[#F8F9FB] shadow-2xl dark:border-[#2A303C] dark:bg-[#161920]"
      >
        <div className="flex items-center justify-between border-b border-[#E2E6EC] bg-white px-6 py-4 dark:border-[#2A303C] dark:bg-[#1E222B]">
          <div>
            <h2 id="template-modal-title" className="text-base font-bold text-[#111827] dark:text-[#F1F5F9]">
              Template Gallery
            </h2>
            <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#94A3B8]">
              Start with a print-ready layout. Every template supports rich PDF, Word (.docx), HTML, and Markdown export.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#111827] dark:text-[#94A3B8] dark:hover:bg-[#2A303C] dark:hover:text-[#F1F5F9]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Category Filter Bar */}
        <div className="flex items-center gap-1.5 overflow-x-auto border-b border-[#E2E6EC] bg-[#F8F9FB] px-6 py-2.5 dark:border-[#2A303C] dark:bg-[#161920]">
          {categories.map((cat) => {
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                aria-pressed={active}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#2563EB] text-white'
                    : 'text-[#64748B] hover:bg-[#E2E6EC]/60 hover:text-[#111827] dark:text-[#94A3B8] dark:hover:bg-[#2A303C] dark:hover:text-[#F1F5F9]'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>

        <div className="studio-scroll grid max-h-[65vh] grid-cols-1 gap-4 overflow-y-auto p-6 sm:grid-cols-2 lg:grid-cols-3">
          {visibleTemplates.map((template) => (
            <button
              key={template.id}
              type="button"
              onClick={() => onSelectTemplate(template)}
              className="group flex flex-col justify-between rounded-lg border border-[#E2E6EC] bg-white p-3.5 text-left transition-colors hover:border-[#2563EB] focus-visible:outline-2 focus-visible:outline-blue-600 dark:border-[#2A303C] dark:bg-[#1E222B] dark:hover:border-[#3B82F6]"
            >
              <div>
                <MiniaturePagePreview template={template} />
                <div className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8]">
                  {template.category} · {template.settings.paperSize.toUpperCase()}
                </div>
                <div className="mt-0.5 text-sm font-semibold text-[#111827] group-hover:text-[#2563EB] dark:text-[#F1F5F9] dark:group-hover:text-[#60A5FA]">
                  {template.name}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[#64748B] dark:text-[#94A3B8]">
                  {template.description}
                </p>
              </div>
              <div className="mt-3 text-xs font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                Use template →
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
