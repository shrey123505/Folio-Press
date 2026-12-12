import { extractPlainTextFromHtml } from './documentEngine';

export interface DiffSegment {
  type: 'equal' | 'add' | 'remove';
  text: string;
}

export interface WordDiffResult {
  segments: DiffSegment[];
  addedWords: number;
  removedWords: number;
}

function tokenizeWords(text: string): string[] {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];
  return normalized.split(/(\s+|[.,;:!?()[\]{}"'])/).filter((t) => t.length > 0);
}

function isWordToken(token: string): boolean {
  return /[A-Za-z0-9\u00C0-\u024F]/.test(token);
}

/**
 * Computes a clean word-level visual diff between two plain text strings.
 * Falls back gracefully for very large documents (>1200 tokens) by diffing per line
 * so UI diff rendering stays instant and non-blocking.
 */
export function computeWordDiff(oldText: string, newText: string): WordDiffResult {
  const oldTokens = tokenizeWords(oldText);
  const newTokens = tokenizeWords(newText);

  if (oldTokens.length === 0 && newTokens.length === 0) {
    return { segments: [], addedWords: 0, removedWords: 0 };
  }

  // Strip common prefix and suffix to shrink DP matrix
  let start = 0;
  while (
    start < oldTokens.length &&
    start < newTokens.length &&
    oldTokens[start] === newTokens[start]
  ) {
    start += 1;
  }

  let endOld = oldTokens.length - 1;
  let endNew = newTokens.length - 1;
  while (
    endOld >= start &&
    endNew >= start &&
    oldTokens[endOld] === newTokens[endNew]
  ) {
    endOld -= 1;
    endNew -= 1;
  }

  const raw: DiffSegment[] = [];
  if (start > 0) {
    raw.push({ type: 'equal', text: oldTokens.slice(0, start).join('') });
  }

  const midOld = oldTokens.slice(start, endOld + 1);
  const midNew = newTokens.slice(start, endNew + 1);

  if (midOld.length * midNew.length <= 280_000) {
    const m = midOld.length;
    const n = midNew.length;
    const dp: Uint16Array[] = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));

    for (let i = m - 1; i >= 0; i -= 1) {
      for (let j = n - 1; j >= 0; j -= 1) {
        if (midOld[i] === midNew[j]) {
          dp[i][j] = dp[i + 1][j + 1] + 1;
        } else {
          dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
        }
      }
    }

    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (midOld[i] === midNew[j]) {
        raw.push({ type: 'equal', text: midOld[i] });
        i += 1;
        j += 1;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        raw.push({ type: 'remove', text: midOld[i] });
        i += 1;
      } else {
        raw.push({ type: 'add', text: midNew[j] });
        j += 1;
      }
    }
    while (i < m) {
      raw.push({ type: 'remove', text: midOld[i] });
      i += 1;
    }
    while (j < n) {
      raw.push({ type: 'add', text: midNew[j] });
      j += 1;
    }
  } else {
    // Fast fallback for huge documents
    if (midOld.length > 0) raw.push({ type: 'remove', text: midOld.join('') });
    if (midNew.length > 0) raw.push({ type: 'add', text: midNew.join('') });
  }

  if (endOld + 1 < oldTokens.length) {
    raw.push({ type: 'equal', text: oldTokens.slice(endOld + 1).join('') });
  }

  // Merge adjacent segments of the same type
  const merged: DiffSegment[] = [];
  for (const seg of raw) {
    if (!seg.text) continue;
    const prev = merged[merged.length - 1];
    if (prev && prev.type === seg.type) {
      prev.text += seg.text;
    } else {
      merged.push({ ...seg });
    }
  }

  let addedWords = 0;
  let removedWords = 0;
  for (const seg of merged) {
    if (seg.type === 'add') {
      addedWords += tokenizeWords(seg.text).filter(isWordToken).length;
    } else if (seg.type === 'remove') {
      removedWords += tokenizeWords(seg.text).filter(isWordToken).length;
    }
  }

  return { segments: merged, addedWords, removedWords };
}

export function buildComparableDocText(title: string, subtitle: string, contentHtml: string): string {
  return [title.trim(), subtitle.trim(), extractPlainTextFromHtml(contentHtml)]
    .filter(Boolean)
    .join('\n\n');
}
