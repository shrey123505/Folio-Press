import { useState } from 'react';
import {
  Check,
  CheckCheck,
  GitCompareArrows,
  MessageSquare,
  Reply,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import type { DocumentComment, TrackedChangeItem } from '../../types/document';

interface CommentsPanelProps {
  comments: DocumentComment[];
  trackedChanges: TrackedChangeItem[];
  activeCommentId: string | null;
  pendingAnchorText: string | null;
  onSubmitNewComment: (body: string) => void;
  onCancelPendingComment: () => void;
  onReplyComment: (commentId: string, body: string) => void;
  onToggleResolveComment: (commentId: string) => void;
  onDeleteComment: (commentId: string) => void;
  onJumpToComment: (commentId: string) => void;
  onAcceptChange: (changeId: string) => void;
  onRejectChange: (changeId: string) => void;
  onAcceptAllChanges: () => void;
  onRejectAllChanges: () => void;
  onJumpToChange: (from: number, to: number) => void;
}

function formatShortTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function CommentsPanel({
  comments,
  trackedChanges,
  activeCommentId,
  pendingAnchorText,
  onSubmitNewComment,
  onCancelPendingComment,
  onReplyComment,
  onToggleResolveComment,
  onDeleteComment,
  onJumpToComment,
  onAcceptChange,
  onRejectChange,
  onAcceptAllChanges,
  onRejectAllChanges,
  onJumpToChange,
}: CommentsPanelProps) {
  const [filter, setFilter] = useState<'all' | 'open' | 'resolved'>('open');
  const [newCommentBody, setNewCommentBody] = useState('');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  const openCount = comments.filter((c) => !c.resolved).length;
  const resolvedCount = comments.filter((c) => c.resolved).length;

  const visibleComments = comments.filter((c) => {
    if (filter === 'open') return !c.resolved;
    if (filter === 'resolved') return c.resolved;
    return true;
  });

  const handleCreateComment = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newCommentBody.trim();
    if (!trimmed) return;
    onSubmitNewComment(trimmed);
    setNewCommentBody('');
  };

  const handleSendReply = (commentId: string, e: React.FormEvent) => {
    e.preventDefault();
    const text = (replyDrafts[commentId] ?? '').trim();
    if (!text) return;
    onReplyComment(commentId, text);
    setReplyDrafts((prev) => ({ ...prev, [commentId]: '' }));
  };

  return (
    <div className="space-y-4 p-4" data-testid="comments-panel">
      {/* Tracked Changes (Suggesting Mode) Section */}
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-[11px] font-semibold text-[#64748B] dark:text-[#94A3B8]">
            <GitCompareArrows className="h-3.5 w-3.5" />
            <span>Tracked Changes ({trackedChanges.length})</span>
          </h3>
          {trackedChanges.length > 0 && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onAcceptAllChanges}
                data-testid="accept-all-changes-btn"
                className="rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-semibold text-white hover:bg-emerald-700"
              >
                Accept All
              </button>
              <button
                type="button"
                onClick={onRejectAllChanges}
                data-testid="reject-all-changes-btn"
                className="rounded border border-[#E2E6EC] bg-white px-1.5 py-0.5 text-[10px] font-semibold text-[#475569] hover:border-red-400 hover:text-red-600 dark:border-[#2A303C] dark:bg-[#1E222B] dark:text-[#94A3B8]"
              >
                Reject All
              </button>
            </div>
          )}
        </div>

        {trackedChanges.length === 0 ? (
          <p className="rounded-md border border-dashed border-[#CBD5E1] px-3 py-2.5 text-[11px] text-[#64748B] dark:border-[#2A303C] dark:text-[#94A3B8]">
            No pending suggestions. Switch to <strong>Suggesting</strong> mode in the top bar to track insertions and deletions.
          </p>
        ) : (
          <ul className="space-y-1.5" data-testid="tracked-changes-list">
            {trackedChanges.map((item) => (
              <li
                key={item.id}
                className="rounded-md border border-[#E2E6EC] bg-white p-2 text-xs dark:border-[#2A303C] dark:bg-[#1E222B]"
              >
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onJumpToChange(item.from, item.to)}
                    className="text-[10.5px] font-semibold text-[#475569] hover:text-[#2563EB] dark:text-[#94A3B8]"
                  >
                    {item.type === 'insert' ? 'Insertion' : 'Deletion'} · {item.author}
                  </button>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onAcceptChange(item.id)}
                      aria-label={`Accept ${item.type}`}
                      title="Accept change"
                      className="inline-flex h-5.5 w-5.5 items-center justify-center rounded bg-emerald-50 text-emerald-700 hover:bg-emerald-600 hover:text-white dark:bg-emerald-500/20 dark:text-emerald-300"
                    >
                      <Check className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onRejectChange(item.id)}
                      aria-label={`Reject ${item.type}`}
                      title="Reject change"
                      className="inline-flex h-5.5 w-5.5 items-center justify-center rounded bg-rose-50 text-rose-700 hover:bg-rose-600 hover:text-white dark:bg-rose-500/20 dark:text-rose-300"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onJumpToChange(item.from, item.to)}
                  className={`mt-1 block w-full truncate text-left text-xs ${
                    item.type === 'insert'
                      ? 'text-[#1D4ED8] underline dark:text-[#93C5FD]'
                      : 'text-rose-700 line-through dark:text-rose-300'
                  }`}
                >
                  {item.text}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Pending New Comment Composer */}
      {pendingAnchorText !== null && (
        <form
          onSubmit={handleCreateComment}
          data-testid="new-comment-form"
          className="space-y-2 rounded-lg border border-[#2563EB] bg-white p-2.5 shadow-sm dark:border-[#3B82F6] dark:bg-[#1E222B]"
        >
          <div className="text-[10.5px] font-semibold text-[#2563EB] dark:text-[#60A5FA]">
            New Comment on Selection
          </div>
          <blockquote className="truncate rounded bg-amber-50 px-2 py-1 text-[11px] italic text-amber-900 dark:bg-amber-500/15 dark:text-amber-200">
            &ldquo;{pendingAnchorText}&rdquo;
          </blockquote>
          <textarea
            rows={2}
            autoFocus
            value={newCommentBody}
            onChange={(e) => setNewCommentBody(e.target.value)}
            placeholder="Write a comment or feedback…"
            aria-label="New comment text"
            data-testid="new-comment-input"
            className="w-full resize-none rounded border border-[#E2E6EC] bg-[#F8F9FB] px-2 py-1.5 text-xs text-[#111827] focus:border-[#2563EB] focus:bg-white focus:outline-none dark:border-[#2A303C] dark:bg-[#161920] dark:text-[#F1F5F9]"
          />
          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={onCancelPendingComment}
              className="rounded px-2 py-1 text-[11px] font-medium text-[#64748B] hover:bg-[#F1F5F9] dark:text-[#94A3B8] dark:hover:bg-[#2A303C]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!newCommentBody.trim()}
              data-testid="submit-comment-btn"
              className="rounded bg-[#2563EB] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
            >
              Comment
            </button>
          </div>
        </form>
      )}

      {/* Threaded Comments Section */}
      <section className="space-y-2.5 border-t border-[#E2E6EC] pt-3.5 dark:border-[#2A303C]">
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-[11px] font-semibold text-[#64748B] dark:text-[#94A3B8]">
            <MessageSquare className="h-3.5 w-3.5" />
            <span>Comments</span>
          </h3>
          <div className="inline-flex rounded border border-[#E2E6EC] bg-white p-0.5 text-[10px] dark:border-[#2A303C] dark:bg-[#1E222B]">
            {(
              [
                ['open', `Open (${openCount})`],
                ['resolved', `Resolved (${resolvedCount})`],
                ['all', 'All'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`rounded px-1.5 py-0.5 font-semibold whitespace-nowrap ${
                  filter === key
                    ? 'bg-[#2563EB] text-white'
                    : 'text-[#64748B] hover:text-[#111827] dark:text-[#94A3B8] dark:hover:text-[#F1F5F9]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {visibleComments.length === 0 ? (
          <p className="rounded-md border border-dashed border-[#CBD5E1] px-3 py-4 text-center text-[11px] text-[#64748B] dark:border-[#2A303C] dark:text-[#94A3B8]">
            {filter === 'resolved'
              ? 'No resolved comment threads.'
              : 'Select any text on the paper and click Comment (or Ctrl+Alt+M) to start a thread.'}
          </p>
        ) : (
          <ul className="space-y-2.5" data-testid="comment-thread-list">
            {visibleComments.map((comment) => {
              const isActive = activeCommentId === comment.id;
              return (
                <li
                  key={comment.id}
                  className={`rounded-lg border p-2.5 transition-colors ${
                    isActive
                      ? 'border-[#2563EB] bg-[#EFF6FF]/60 dark:border-[#3B82F6] dark:bg-blue-500/15'
                      : 'border-[#E2E6EC] bg-white dark:border-[#2A303C] dark:bg-[#1E222B]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onJumpToComment(comment.id)}
                      className="min-w-0 flex-1 text-left"
                      title="Jump to highlighted anchor text"
                    >
                      <div className="flex items-center gap-1.5 text-[11px]">
                        <span className="font-semibold text-[#111827] dark:text-[#F1F5F9]">
                          {comment.author}
                        </span>
                        <span className="text-[#94A3B8]">{formatShortTime(comment.createdAt)}</span>
                      </div>
                      {comment.anchorText && (
                        <div className="mt-1 truncate rounded bg-amber-50 px-1.5 py-0.5 text-[10.5px] italic text-amber-900 dark:bg-amber-500/15 dark:text-amber-200">
                          &ldquo;{comment.anchorText}&rdquo;
                        </div>
                      )}
                    </button>

                    <div className="flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => onToggleResolveComment(comment.id)}
                        aria-label={comment.resolved ? 'Reopen comment' : 'Resolve comment'}
                        title={comment.resolved ? 'Reopen' : 'Resolve'}
                        className={`inline-flex h-6 w-6 items-center justify-center rounded transition-colors ${
                          comment.resolved
                            ? 'text-[#2563EB] hover:bg-[#EFF6FF] dark:text-[#60A5FA]'
                            : 'text-emerald-600 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-500/15'
                        }`}
                      >
                        {comment.resolved ? (
                          <RotateCcw className="h-3.5 w-3.5" />
                        ) : (
                          <CheckCheck className="h-3.5 w-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteComment(comment.id)}
                        aria-label="Delete comment thread"
                        title="Delete thread"
                        className="inline-flex h-6 w-6 items-center justify-center rounded text-[#94A3B8] hover:text-red-600"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>

                  <p className="mt-1.5 text-xs leading-relaxed text-[#1F2937] dark:text-[#E2E8F0]">
                    {comment.body}
                  </p>

                  {/* Replies */}
                  {comment.replies.length > 0 && (
                    <ul className="mt-2 space-y-1.5 border-t border-[#E2E6EC] pt-2 dark:border-[#2A303C]">
                      {comment.replies.map((reply) => (
                        <li key={reply.id} className="text-[11.5px]">
                          <div className="flex items-center gap-1.5 text-[10.5px]">
                            <span className="font-semibold text-[#111827] dark:text-[#F1F5F9]">
                              {reply.author}
                            </span>
                            <span className="text-[#94A3B8]">
                              {formatShortTime(reply.createdAt)}
                            </span>
                          </div>
                          <p className="text-[#475569] dark:text-[#CBD5E1]">{reply.body}</p>
                        </li>
                      ))}
                    </ul>
                  )}

                  {!comment.resolved && (
                    <form
                      onSubmit={(e) => handleSendReply(comment.id, e)}
                      className="mt-2 flex items-center gap-1 border-t border-[#E2E6EC] pt-2 dark:border-[#2A303C]"
                    >
                      <input
                        type="text"
                        value={replyDrafts[comment.id] ?? ''}
                        onChange={(e) =>
                          setReplyDrafts((prev) => ({ ...prev, [comment.id]: e.target.value }))
                        }
                        placeholder="Reply…"
                        aria-label="Reply to comment"
                        className="min-w-0 flex-1 rounded border border-[#E2E6EC] bg-[#F8F9FB] px-2 py-1 text-[11px] text-[#111827] focus:border-[#2563EB] focus:bg-white focus:outline-none dark:border-[#2A303C] dark:bg-[#161920] dark:text-[#F1F5F9]"
                      />
                      <button
                        type="submit"
                        disabled={!(replyDrafts[comment.id] ?? '').trim()}
                        aria-label="Send reply"
                        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded bg-[#2563EB] text-white hover:bg-[#1D4ED8] disabled:opacity-40"
                      >
                        <Reply className="h-3 w-3" />
                      </button>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
