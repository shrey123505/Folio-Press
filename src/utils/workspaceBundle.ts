import type {
  DocumentFolder,
  DocumentSnapshot,
  ReusableSnippet,
  StudioDocument,
} from '../types/document';
import {
  migrateLegacyDocument,
  normalizeImportedDocxHtml,
  sanitizeFilename,
  sanitizeHtmlFragment,
} from './documentEngine';
import {
  exportAllMediaRecords,
  importMediaRecords,
  importSnapshotsBatch,
  importSnippetsBatch,
  listAllSnapshots,
  type StoredMediaRecord,
} from './storage';

const MAX_ZIP_ENTRIES = 500;
const MAX_SINGLE_ENTRY_BYTES = 25 * 1024 * 1024; // 25 MB safety cap

function isSafeZipPath(entryPath: string): boolean {
  if (!entryPath || entryPath.startsWith('/') || entryPath.startsWith('\\')) return false;
  if (entryPath.includes('..') || entryPath.includes('\0')) return false;
  return true;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Imports an existing Microsoft Word `.docx` file using lazy-loaded `mammoth`
 * and sanitizes the resulting HTML cleanly for TipTap.
 */
export async function importDocxFile(
  file: File
): Promise<{ title: string; contentHtml: string; warnings: number }> {
  const mammothMod = await import('mammoth');
  const mammoth = mammothMod.default ?? mammothMod;
  const arrayBuffer = await file.arrayBuffer();
  const result = await mammoth.convertToHtml(
    { arrayBuffer },
    { includeDefaultStyleMap: true }
  );
  const safeHtml = sanitizeHtmlFragment(
    normalizeImportedDocxHtml(result.value || '<p></p>')
  );

  const titleFromFile = file.name.replace(/\.docx$/i, '').trim() || 'Imported Word Document';
  // If first element is an h1, use it as document title for a crisp import experience
  let title = titleFromFile;
  let contentHtml = safeHtml || '<p></p>';

  const parser = new DOMParser();
  const parsed = parser.parseFromString(contentHtml, 'text/html');
  const firstChild = parsed.body.firstElementChild;
  if (firstChild && firstChild.tagName.toLowerCase() === 'h1' && firstChild.textContent?.trim()) {
    title = firstChild.textContent.trim();
    firstChild.remove();
    contentHtml = parsed.body.innerHTML.trim() || '<p></p>';
  }

  return {
    title,
    contentHtml,
    warnings: result.messages?.length ?? 0,
  };
}

interface MediaManifestEntry {
  id: string;
  name: string;
  mimeType: string;
  createdAt: string;
  file: string;
}

interface WorkspaceManifest {
  format: 'folio-press-workspace';
  version: 3;
  exportedAt: string;
  documentCount: number;
  snippetCount: number;
  snapshotCount: number;
  media: MediaManifestEntry[];
}

/**
 * Exports the entire workspace (documents, folders, snippets, version snapshots, and IndexedDB media)
 * into a portable `.folio` ZIP bundle using lazy-loaded `jszip`.
 */
export async function exportWorkspaceFolioZip(params: {
  documents: StudioDocument[];
  folders: DocumentFolder[];
  snippets: ReusableSnippet[];
}): Promise<string> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();

  const [snapshots, mediaRecords] = await Promise.all([
    listAllSnapshots(),
    exportAllMediaRecords(),
  ]);

  const mediaManifest: MediaManifestEntry[] = [];
  for (const rec of mediaRecords) {
    const ext = rec.mimeType.includes('jpeg')
      ? 'jpg'
      : rec.mimeType.includes('webp')
      ? 'webp'
      : rec.mimeType.includes('gif')
      ? 'gif'
      : 'png';
    const file = `media/${rec.id}.${ext}`;
    zip.file(file, rec.blob);
    mediaManifest.push({
      id: rec.id,
      name: rec.name,
      mimeType: rec.mimeType,
      createdAt: rec.createdAt,
      file,
    });
  }

  const manifest: WorkspaceManifest = {
    format: 'folio-press-workspace',
    version: 3,
    exportedAt: new Date().toISOString(),
    documentCount: params.documents.length,
    snippetCount: params.snippets.length,
    snapshotCount: snapshots.length,
    media: mediaManifest,
  };

  zip.file('manifest.json', JSON.stringify(manifest, null, 2));
  zip.file('documents.json', JSON.stringify(params.documents, null, 2));
  zip.file('folders.json', JSON.stringify(params.folders, null, 2));
  zip.file('snippets.json', JSON.stringify(params.snippets, null, 2));
  zip.file('snapshots.json', JSON.stringify(snapshots, null, 2));

  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  const dateStamp = new Date().toISOString().slice(0, 10);
  const filename = sanitizeFilename(`folio-press-workspace-${dateStamp}`, 'folio');
  triggerBlobDownload(blob, filename);
  return filename;
}

export interface ImportedWorkspaceBundle {
  documents: StudioDocument[];
  folders: DocumentFolder[];
  snippets: ReusableSnippet[];
  snapshots: DocumentSnapshot[];
  mediaCount: number;
}

/**
 * Imports a portable `.folio` ZIP workspace backup with path-traversal and schema validation.
 */
export async function importWorkspaceFolioZip(file: File): Promise<ImportedWorkspaceBundle> {
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(await file.arrayBuffer());

  const entryNames = Object.keys(zip.files);
  if (entryNames.length > MAX_ZIP_ENTRIES) {
    throw new Error('Archive exceeds maximum allowed file count.');
  }
  for (const name of entryNames) {
    if (!isSafeZipPath(name)) {
      throw new Error('Archive contains an unsafe file path.');
    }
  }

  const readJson = async <T,>(path: string, fallback: T): Promise<T> => {
    const entry = zip.file(path);
    if (!entry) return fallback;
    const text = await entry.async('string');
    if (text.length > MAX_SINGLE_ENTRY_BYTES) {
      throw new Error(`Archive entry ${path} is too large.`);
    }
    return JSON.parse(text) as T;
  };

  const manifest = await readJson<Partial<WorkspaceManifest>>('manifest.json', {});
  const rawDocs = await readJson<unknown[]>('documents.json', []);
  const rawFolders = await readJson<DocumentFolder[]>('folders.json', []);
  const rawSnippets = await readJson<ReusableSnippet[]>('snippets.json', []);
  const rawSnapshots = await readJson<DocumentSnapshot[]>('snapshots.json', []);

  const documents = Array.isArray(rawDocs)
    ? rawDocs
        .filter((d): d is Record<string, unknown> => Boolean(d && typeof d === 'object'))
        .map((d) => {
          const migrated = migrateLegacyDocument(d);
          return {
            ...migrated,
            contentHtml: sanitizeHtmlFragment(migrated.contentHtml),
          };
        })
    : [];

  const folders = Array.isArray(rawFolders)
    ? rawFolders.filter((f) => f && typeof f.id === 'string' && typeof f.name === 'string')
    : [];

  const snippets = Array.isArray(rawSnippets)
    ? rawSnippets
        .filter((s) => s && typeof s.id === 'string' && typeof s.name === 'string')
        .map((s) => ({
          ...s,
          contentHtml: sanitizeHtmlFragment(s.contentHtml || '<p></p>'),
        }))
    : [];

  const snapshots = Array.isArray(rawSnapshots)
    ? rawSnapshots
        .filter((s) => s && typeof s.id === 'string' && typeof s.docId === 'string')
        .map((s) => ({
          ...s,
          contentHtml: sanitizeHtmlFragment(s.contentHtml || '<p></p>'),
        }))
    : [];

  // Restore embedded media blobs
  const restoredMedia: StoredMediaRecord[] = [];
  if (Array.isArray(manifest.media)) {
    for (const item of manifest.media) {
      if (!item?.file || !isSafeZipPath(item.file)) continue;
      const entry = zip.file(item.file);
      if (!entry) continue;
      const buf = await entry.async('arraybuffer');
      if (buf.byteLength > MAX_SINGLE_ENTRY_BYTES) continue;
      restoredMedia.push({
        id: item.id,
        name: item.name || 'image.png',
        mimeType: item.mimeType || 'image/png',
        createdAt: item.createdAt || new Date().toISOString(),
        blob: new Blob([buf], { type: item.mimeType || 'image/png' }),
      });
    }
  }

  await Promise.all([
    importMediaRecords(restoredMedia),
    importSnapshotsBatch(snapshots),
    importSnippetsBatch(snippets),
  ]);

  return {
    documents,
    folders,
    snippets,
    snapshots,
    mediaCount: restoredMedia.length,
  };
}
