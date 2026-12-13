import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { DOCUMENT_TEMPLATES, instantiateTemplate } from '../data/templates';
import type { DocumentTemplate } from '../types/document';
import { serializeDocToStandaloneHtml } from '../utils/documentEngine';
import { StudioDialog } from './StudioControls';

interface TemplateModalProps {
  open: boolean;
  onClose: () => void;
  onSelectTemplate: (template: DocumentTemplate) => void;
}

export function TemplateModal({ open, ...props }: TemplateModalProps) {
  return open ? <Gallery {...props} /> : null;
}

function Gallery({ onClose, onSelectTemplate }: Omit<TemplateModalProps, 'open'>) {
  const [category, setCategory] = useState('All');
  const [query, setQuery] = useState('');
  const templates = useMemo(
    () =>
      DOCUMENT_TEMPLATES.map((t) => ({
        template: t,
        html: serializeDocToStandaloneHtml(instantiateTemplate(t)),
      })),
    [],
  );
  const results = templates.filter(
    ({ template: t }) =>
      (category === 'All' || t.category === category) &&
      [t.name, t.description, t.category, t.title]
        .join(' ')
        .toLowerCase()
        .includes(query.toLowerCase().trim()),
  );
  return (
    <StudioDialog title="Template gallery" className="gallery" onClose={onClose}>
      <label className="gallery-search">
        <Search size={16} />
        <input
          data-initial-focus
          type="search"
          placeholder="Search templates"
          aria-label="Search templates"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      <div className="gallery-filter">
        {['All', ...new Set(DOCUMENT_TEMPLATES.map((t) => t.category))].map((c) => (
          <button key={c} aria-pressed={category === c} onClick={() => setCategory(c)}>
            {c}
          </button>
        ))}
      </div>
      <div className="gallery-grid">
        {results.map(({ template: t, html }) => (
          <button key={t.id} onClick={() => onSelectTemplate(t)}>
            <div className="sample-page" inert>
              <iframe sandbox="" tabIndex={-1} aria-hidden="true" title={t.name} srcDoc={html} />
            </div>
            <small>
              {t.category} · {t.settings.paperSize.toUpperCase()}
            </small>
            <b>{t.name}</b>
            <p>{t.description}</p>
          </button>
        ))}
        {!results.length && (
          <button
            onClick={() => {
              setQuery('');
              setCategory('All');
            }}
          >
            No matches. Show all templates
          </button>
        )}
      </div>
    </StudioDialog>
  );
}
