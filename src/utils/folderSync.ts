import type { StudioDocument } from '../types/document';
import { sanitizeFilename, serializeDocToMarkdown } from './documentEngine';

export interface LocalSyncDirectoryHandle {
  name: string;
  getFileHandle: (
    name: string,
    options?: { create?: boolean }
  ) => Promise<{
    createWritable: () => Promise<{
      write: (data: string | Blob) => Promise<void>;
      close: () => Promise<void>;
    }>;
  }>;
}

export function isLocalFolderSyncSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker ===
      'function'
  );
}

export async function pickLocalSyncDirectory(): Promise<LocalSyncDirectoryHandle | null> {
  if (!isLocalFolderSyncSupported()) return null;
  const picker = (
    window as unknown as {
      showDirectoryPicker: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<LocalSyncDirectoryHandle>;
    }
  ).showDirectoryPicker;
  try {
    return await picker({ mode: 'readwrite' });
  } catch {
    return null;
  }
}

export async function syncDocumentsToLocalFolder(
  handle: LocalSyncDirectoryHandle,
  documents: StudioDocument[]
): Promise<{ syncedCount: number; syncedAt: string }> {
  const liveDocs = documents.filter((d) => !d.trashedAt);
  let syncedCount = 0;

  for (const doc of liveDocs) {
    const mdName = sanitizeFilename(doc.title || doc.id, 'md');
    const jsonName = sanitizeFilename(doc.title || doc.id, 'folio.json');

    const mdHandle = await handle.getFileHandle(mdName, { create: true });
    const mdWritable = await mdHandle.createWritable();
    await mdWritable.write(serializeDocToMarkdown(doc));
    await mdWritable.close();

    const jsonHandle = await handle.getFileHandle(jsonName, { create: true });
    const jsonWritable = await jsonHandle.createWritable();
    await jsonWritable.write(JSON.stringify(doc, null, 2));
    await jsonWritable.close();

    syncedCount += 1;
  }

  return {
    syncedCount,
    syncedAt: new Date().toISOString(),
  };
}
