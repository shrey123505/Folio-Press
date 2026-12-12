import { useMemo, useState } from 'react';
import { BookmarkCheck, Clock, History, RotateCcw, Trash2 } from 'lucide-react';
import type { DocumentSnapshot, StudioDocument } from '../../types/document';
import { buildComparableDocText, computeWordDiff } from '../../utils/diffEngine';

interface HistoryPanelProps {
  doc: StudioDocument;
  snapshots: DocumentSnapshot[];
  onSaveCheckpoint: (label: string) => void;
  onRestoreSnapshot: (snapshot: DocumentSnapshot) => void;
  onDeleteSnapshot: (snapshotId: string) => void;
}

function formatTimestamp(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function HistoryPanel({
  doc,
  snapshots,
  onSaveCheckpoint,
  onRestoreSnapshot,
  onDeleteSnapshot,
}: HistoryPanelProps) {
  const [checkpointLabel, setCheckpointLabel] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [diffMode, setDiffMode] = useState<'inline' | 'split'>('inline');

  const currentComparable = useMemo(
    () => buildComparableDocText(doc.title, doc.subtitle, doc.contentHtml),
    [doc.title, doc.subtitle, doc.contentHtml]
  );

  const selectedSnapshot = useMemo(
    () => snapshots.find((s) => s.id === selectedId) ?? snapshots[0] ?? null,
    [snapshots, selectedId]
  );

  const snapshotDiffs = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeWordDiff>>();
    for (const snap of snapshots) {
      const snapText = buildComparableDocText(snap.title, snap.subtitle, snap.contentHtml);
      map.set(snap.id, computeWordDiff(snapText, currentComparable));
    }
    return map;
  }, [snapshots, currentComparable]);

  const activeDiff = selectedSnapshot ? snapshotDiffs.get(selectedSnapshot.id) ?? null : null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const label = checkpointLabel.trim() || `Checkpoint ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    onSaveCheckpoint(label);
    setCheckpointLabel('');
  };

  return (
    <div className="space-y-4 p-4" data-testid="history-panel">
      {/* Manual Named Checkpoint Form */}
      <section className="space-y-2">
        <h3 className="flex items-center gap-1.5 text-[11px] font-semibold text-[#64748B] dark:text-[#94A3B8]">
          <BookmarkCheck className="h-3.5 w-3.5" />
          <span>Save Named Checkpoint</span>
        </h3>
        <form onSubmit={handleSave} className="space-y-1.5">
          <input
            type="text"
            value={checkpointLabel}
            onChange={(e) => setCheckpointLabel(e.target.value)}
            placeholder="e.g., v1.0 Sent to Client"
            aria-label="Checkpoint name"
            data-testid="checkpoint-label-input"
            className="w-full rounded-md border border-[#E2E6EC] bg-white px-2.5 py-1.5 text-xs text-[#111827] placeholder:text-[#94A3B8] focus:border-[#2563EB] focus:outline-none dark:border-[#2A303C] dark:bg-[#1E222B] dark:text-[#F1F5F9]"
          />
          <button
            type="submit"
            data-testid="save-checkpoint-btn"
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-[#2563EB] py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB]"
          >
            <History className="h-3.5 w-3.5" />
            <span>Save Checkpoint</span>
          </button>
        </form>
        <p className="text-[10.5px] leading-relaxed text-[#64748B] dark:text-[#94A3B8]">
          Auto-snapshots are also captured locally in IndexedDB while you edit.
        </p>
      </section>

      {/* Snapshots Timeline */}
      <section className="space-y-2 border-t border-[#E2E6EC] pt-3.5 dark:border-[#2A303C]">
        <div className="flex items-center justify-between">
          <h3 className="text-[11px] font-semibold text-[#64748B] dark:text-[#94A3B8]">
            Version Timeline
          </h3>
          <span className="text-[11px] text-[#94A3B8] tabular-nums">{snapshots.length}</span>
        </div>

        {snapshots.length === 0 ? (
          <div className="rounded-md border border-dashed border-[#CBD5E1] p-4 text-center text-xs text-[#64748B] dark:border-[#2A303C] dark:text-[#94A3B8]">
            No saved snapshots for this document yet. Save a checkpoint above to start tracking revisions.
          </div>
        ) : (
          <ul className="max-h-52 space-y-1.5 overflow-y-auto pr-0.5 studio-scroll" data-testid="snapshot-list">
            {snapshots.map((snap) => {
              const isSelected = selectedSnapshot?.id === snap.id;
              const diff = snapshotDiffs.get(snap.id);
              return (
                <li
                  key={snap.id}
                  className={`group rounded-md border transition-colors ${
                    isSelected
                      ? 'border-[#2563EB] bg-[#EFF6FF]/70 dark:border-[#3B82F6] dark:bg-blue-500/15'
                      : 'border-[#E2E6EC] bg-white hover:border-[#CBD5E1] dark:border-[#2A303C] dark:bg-[#1E222B]'
                  }`}
                >
                  <div className="flex items-start gap-1.5 p-2">
                    <button
                      type="button"
                      onClick={() => setSelectedId(snap.id)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-semibold text-[#111827] dark:text-[#F1F5F9]">
                          {snap.label}
                        </span>
                        {snap.isManual && (
                          <span className="shrink-0 rounded bg-[#2563EB]/12 px-1 py-0.5 text-[9.5px] font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                            Named
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-[#64748B] tabular-nums dark:text-[#94A3B8]">
                        <Clock className="h-3 w-3 shrink-0 opacity-70" />
                        <span>{formatTimestamp(snap.createdAt)}</span>
                        <span>·</span>
                        <span>{snap.wordCount}w</span>
                      </div>
                      {diff && (
                        <div className="mt-1 flex items-center gap-2 font-mono text-[10.5px] tabular-nums">
                          <span className="text-emerald-700 dark:text-emerald-400">
                            +{diff.addedWords} words
                          </span>
                          <span className="text-rose-700 dark:text-rose-400">
                            -{diff.removedWords} words
                          </span>
                        </div>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => onDeleteSnapshot(snap.id)}
                      aria-label={`Delete snapshot ${snap.label}`}
                      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-[#94A3B8] opacity-0 transition-opacity group-hover:opacity-100 hover:text-red-600"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Visual Diff Preview & 1-Click Restore */}
      {selectedSnapshot && activeDiff && (
        <section
          className="space-y-2.5 border-t border-[#E2E6EC] pt-3.5 dark:border-[#2A303C]"
          data-testid="snapshot-diff-preview"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[11px] font-semibold text-[#64748B] dark:text-[#94A3B8]">
              Diff vs Current
            </h3>
            <div className="inline-flex rounded border border-[#E2E6EC] bg-white p-0.5 text-[10px] dark:border-[#2A303C] dark:bg-[#1E222B]">
              <button
                type="button"
                onClick={() => setDiffMode('inline')}
                className={`rounded px-1.5 py-0.5 font-semibold ${
                  diffMode === 'inline'
                    ? 'bg-[#2563EB] text-white'
                    : 'text-[#64748B] dark:text-[#94A3B8]'
                }`}
              >
                Inline
              </button>
              <button
                type="button"
                onClick={() => setDiffMode('split')}
                className={`rounded px-1.5 py-0.5 font-semibold ${
                  diffMode === 'split'
                    ? 'bg-[#2563EB] text-white'
                    : 'text-[#64748B] dark:text-[#94A3B8]'
                }`}
              >
                Split
              </button>
            </div>
          </div>

          {diffMode === 'inline' ? (
            <div className="studio-scroll max-h-56 overflow-y-auto rounded-md border border-[#E2E6EC] bg-white p-2.5 text-[11.5px] leading-relaxed whitespace-pre-wrap dark:border-[#2A303C] dark:bg-[#1E222B]">
              {activeDiff.addedWords === 0 && activeDiff.removedWords === 0 ? (
                <span className="text-[#64748B] dark:text-[#94A3B8]">
                  Identical to the current document.
                </span>
              ) : (
                activeDiff.segments.map((seg, idx) => {
                  if (seg.type === 'add') {
                    return (
                      <ins
                        key={idx}
                        className="rounded-xs bg-emerald-100 px-0.5 text-emerald-900 no-underline dark:bg-emerald-500/25 dark:text-emerald-200"
                      >
                        {seg.text}
                      </ins>
                    );
                  }
                  if (seg.type === 'remove') {
                    return (
                      <del
                        key={idx}
                        className="rounded-xs bg-rose-100 px-0.5 text-rose-900 line-through dark:bg-rose-500/25 dark:text-rose-200"
                      >
                        {seg.text}
                      </del>
                    );
                  }
                  return (
                    <span key={idx} className="text-[#475569] dark:text-[#94A3B8]">
                      {seg.text}
                    </span>
                  );
                })
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-1.5">
              <div className="studio-scroll max-h-52 overflow-y-auto rounded-md border border-[#E2E6EC] bg-white p-2 text-[11px] leading-relaxed whitespace-pre-wrap dark:border-[#2A303C] dark:bg-[#1E222B]">
                <div className="mb-1 text-[10px] font-semibold text-[#64748B] dark:text-[#94A3B8]">
                  Snapshot
                </div>
                {activeDiff.segments
                  .filter((s) => s.type !== 'add')
                  .map((seg, idx) => (
                    <span
                      key={idx}
                      className={
                        seg.type === 'remove'
                          ? 'rounded-xs bg-rose-100 text-rose-900 line-through dark:bg-rose-500/25 dark:text-rose-200'
                          : 'text-[#475569] dark:text-[#94A3B8]'
                      }
                    >
                      {seg.text}
                    </span>
                  ))}
              </div>
              <div className="studio-scroll max-h-52 overflow-y-auto rounded-md border border-[#E2E6EC] bg-white p-2 text-[11px] leading-relaxed whitespace-pre-wrap dark:border-[#2A303C] dark:bg-[#1E222B]">
                <div className="mb-1 text-[10px] font-semibold text-[#64748B] dark:text-[#94A3B8]">
                  Current
                </div>
                {activeDiff.segments
                  .filter((s) => s.type !== 'remove')
                  .map((seg, idx) => (
                    <span
                      key={idx}
                      className={
                        seg.type === 'add'
                          ? 'rounded-xs bg-emerald-100 text-emerald-900 dark:bg-emerald-500/25 dark:text-emerald-200'
                          : 'text-[#475569] dark:text-[#94A3B8]'
                      }
                    >
                      {seg.text}
                    </span>
                  ))}
              </div>
            </div>
          )}

          <button
            type="button"
            data-testid="restore-version-btn"
            onClick={() => onRestoreSnapshot(selectedSnapshot)}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-[#2563EB] bg-[#EFF6FF] py-1.5 text-xs font-semibold text-[#1D4ED8] transition-colors hover:bg-[#DBEAFE] dark:border-[#3B82F6] dark:bg-blue-500/15 dark:text-[#60A5FA] dark:hover:bg-blue-500/25"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Restore This Version</span>
          </button>
        </section>
      )}
    </div>
  );
}
