import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  DocumentFolder,
  DocumentSnapshot,
  ReusableSnippet,
  StudioDocument,
  StudioPreferences,
} from '../types/document';
import { DOCUMENT_TEMPLATES, instantiateTemplate } from '../data/templates';
import { migrateLegacyDocument } from './documentEngine';

const DB_NAME = 'folio-press-db';
const DB_VERSION = 3;
const LEGACY_DOCS_KEY = 'folio-press-documents-v1';
const LEGACY_ACTIVE_KEY = 'folio-press-active-id-v1';

export interface StoredMediaRecord {
  id: string;
  blob: Blob;
  mimeType: string;
  name: string;
  createdAt: string;
}

export interface FolioPressDB extends DBSchema {
  documents: {
    key: string;
    value: StudioDocument;
  };
  folders: {
    key: string;
    value: DocumentFolder;
  };
  meta: {
    key: string;
    value: unknown;
  };
  media: {
    key: string;
    value: StoredMediaRecord;
  };
  snapshots: {
    key: string;
    value: DocumentSnapshot;
    indexes: { 'by-docId': string };
  };
  snippets: {
    key: string;
    value: ReusableSnippet;
  };
}

let dbPromise: Promise<IDBPDatabase<FolioPressDB>> | null = null;

export const STARTER_SNIPPETS: ReusableSnippet[] = [
  {
    id: 'snip-letterhead',
    name: 'Company Letterhead',
    category: 'Branding',
    contentHtml:
      '<h3>Northstar Advisory Partners</h3><p><strong>420 Market Street, Suite 1800, San Francisco, CA 94105</strong><br />hello@northstar.studio · +1 (415) 555-0194 · GSTIN / Tax ID: 29ABCDE1234F1Z5</p><hr />',
    createdAt: '2026-11-24T12:00:00.000Z',
    updatedAt: '2026-11-24T12:00:00.000Z',
  },
  {
    id: 'snip-bank-details',
    name: 'Bank & Wire Payment Details',
    category: 'Finance',
    contentHtml:
      '<div data-type="callout" data-variant="info"><p><strong>Wire / NEFT Payment Instructions</strong><br />Beneficiary: <strong>Folio Press Studio LLC</strong> · Account No: <code>4091-8824-1102</code> · Routing / IFSC: <code>HDFC0001204</code> · Reference: <code>{{invoice_no}}</code></p></div>',
    createdAt: '2026-11-24T12:00:00.000Z',
    updatedAt: '2026-11-24T12:00:00.000Z',
  },
  {
    id: 'snip-nda-clause',
    name: 'Confidentiality & NDA Clause',
    category: 'Legal',
    contentHtml:
      '<h3>Confidentiality &amp; Non-Disclosure</h3><p>Both parties agree to hold all proprietary technical, commercial, and financial information shared under this engagement in strict confidence for a period of <strong>three (3) years</strong> from the effective date, and to use such information solely for fulfilling obligations under this agreement.</p>',
    createdAt: '2026-11-24T12:00:00.000Z',
    updatedAt: '2026-11-24T12:00:00.000Z',
  },
];

export function getFolioDb(): Promise<IDBPDatabase<FolioPressDB>> | null {
  if (typeof window === 'undefined' || typeof window.indexedDB === 'undefined') {
    return null;
  }
  if (!dbPromise) {
    dbPromise = openDB<FolioPressDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('documents')) {
          db.createObjectStore('documents', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('folders')) {
          db.createObjectStore('folders', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta');
        }
        if (!db.objectStoreNames.contains('media')) {
          db.createObjectStore('media', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('snapshots')) {
          const snapStore = db.createObjectStore('snapshots', { keyPath: 'id' });
          snapStore.createIndex('by-docId', 'docId');
        }
        if (!db.objectStoreNames.contains('snippets')) {
          db.createObjectStore('snippets', { keyPath: 'id' });
        }
      },
    });
  }
  return dbPromise;
}

export interface LoadedWorkspaceState {
  documents: StudioDocument[];
  folders: DocumentFolder[];
  snippets: ReusableSnippet[];
  preferences: StudioPreferences;
  storageMode: 'indexeddb' | 'memory';
}

export function createDefaultPreferences(activeDocId: string, openTabIds: string[]): StudioPreferences {
  return {
    theme: 'light',
    darkPaperMode: 'white',
    viewMode: 'write',
    documentMode: 'editing',
    zoom: 1,
    fitWidth: typeof window !== 'undefined' ? window.innerWidth < 1440 : false,
    showRuler: true,
    rulerUnit: 'mm',
    leftRailOpen: true,
    leftRailTab: 'files',
    inspectorOpen: true,
    inspectorTab: 'design',
    zenMode: false,
    openTabIds,
    activeDocId,
  };
}

function readLegacyLocalStorage(): { docs: StudioDocument[]; activeId: string | null } | null {
  try {
    const raw = window.localStorage.getItem(LEGACY_DOCS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    const docs = parsed.map((item) => migrateLegacyDocument(item as Record<string, unknown>));
    const activeId = window.localStorage.getItem(LEGACY_ACTIVE_KEY);
    return { docs, activeId };
  } catch {
    return null;
  }
}

export async function loadWorkspaceFromDb(): Promise<LoadedWorkspaceState> {
  const dbP = getFolioDb();
  if (!dbP) {
    const starterProposal = instantiateTemplate(DOCUMENT_TEMPLATES[0]);
    const starterInvoice = instantiateTemplate(DOCUMENT_TEMPLATES[1]);
    return {
      documents: [starterProposal, starterInvoice],
      folders: [],
      snippets: [...STARTER_SNIPPETS],
      preferences: createDefaultPreferences(starterProposal.id, [
        starterProposal.id,
        starterInvoice.id,
      ]),
      storageMode: 'memory',
    };
  }

  try {
    const db = await dbP;
    let documents = await db.getAll('documents');
    const folders = await db.getAll('folders');
    let snippets = await db.getAll('snippets');
    const savedPrefs = (await db.get('meta', 'preferences')) as Partial<StudioPreferences> | undefined;
    const migratedFlag = await db.get('meta', 'migratedLegacyV1');
    const seededSnippetsFlag = await db.get('meta', 'seededSnippetsV3');

    if (snippets.length === 0 && !seededSnippetsFlag) {
      const tx = db.transaction(['snippets', 'meta'], 'readwrite');
      for (const snip of STARTER_SNIPPETS) {
        await tx.objectStore('snippets').put(snip);
      }
      await tx.objectStore('meta').put(true, 'seededSnippetsV3');
      await tx.done;
      snippets = [...STARTER_SNIPPETS];
    }

    // One-time migration from legacy localStorage if IndexedDB is empty
    if (documents.length === 0 && !migratedFlag) {
      const legacy = readLegacyLocalStorage();
      if (legacy && legacy.docs.length > 0) {
        const tx = db.transaction(['documents', 'meta'], 'readwrite');
        for (const doc of legacy.docs) {
          await tx.objectStore('documents').put(doc);
        }
        await tx.objectStore('meta').put(true, 'migratedLegacyV1');
        await tx.done;
        documents = legacy.docs;
        const activeId =
          legacy.activeId && documents.some((d) => d.id === legacy.activeId)
            ? legacy.activeId
            : documents[0].id;
        const openTabIds = documents.slice(0, 4).map((d) => d.id);
        const prefs = createDefaultPreferences(activeId, openTabIds);
        await db.put('meta', prefs, 'preferences');
        return { documents, folders, snippets, preferences: prefs, storageMode: 'indexeddb' };
      }
    }

    // Seed starter documents if brand new workspace
    if (documents.length === 0) {
      const starterProposal = instantiateTemplate(DOCUMENT_TEMPLATES[0]);
      const starterInvoice = instantiateTemplate(DOCUMENT_TEMPLATES[1]);
      const starterResume = instantiateTemplate(DOCUMENT_TEMPLATES[2]);
      documents = [starterProposal, starterInvoice, starterResume];

      const tx = db.transaction(['documents', 'meta'], 'readwrite');
      for (const doc of documents) {
        await tx.objectStore('documents').put(doc);
      }
      await tx.objectStore('meta').put(true, 'migratedLegacyV1');
      await tx.done;
    } else {
      documents = documents.map((d) =>
        migrateLegacyDocument(d as unknown as Record<string, unknown>)
      );
    }

    documents.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));

    const liveDocs = documents.filter((d) => !d.trashedAt);
    const fallbackDoc = liveDocs[0] ?? documents[0];

    const validOpenTabs = (savedPrefs?.openTabIds ?? []).filter((id) =>
      documents.some((d) => d.id === id && !d.trashedAt)
    );
    const openTabIds =
      validOpenTabs.length > 0 ? validOpenTabs : liveDocs.slice(0, 2).map((d) => d.id);

    const activeDocId =
      savedPrefs?.activeDocId &&
      documents.some((d) => d.id === savedPrefs.activeDocId && !d.trashedAt)
        ? savedPrefs.activeDocId
        : openTabIds[0] ?? fallbackDoc.id;

    const preferences: StudioPreferences = {
      ...createDefaultPreferences(activeDocId, openTabIds),
      ...savedPrefs,
      openTabIds,
      activeDocId,
    };

    return {
      documents,
      folders,
      snippets,
      preferences,
      storageMode: 'indexeddb',
    };
  } catch {
    const starterProposal = instantiateTemplate(DOCUMENT_TEMPLATES[0]);
    const starterInvoice = instantiateTemplate(DOCUMENT_TEMPLATES[1]);
    return {
      documents: [starterProposal, starterInvoice],
      folders: [],
      snippets: [...STARTER_SNIPPETS],
      preferences: createDefaultPreferences(starterProposal.id, [
        starterProposal.id,
        starterInvoice.id,
      ]),
      storageMode: 'memory',
    };
  }
}

export async function saveWorkspaceToDb(
  documents: StudioDocument[],
  folders: DocumentFolder[],
  preferences: StudioPreferences
): Promise<boolean> {
  const dbP = getFolioDb();
  if (!dbP) return false;

  try {
    const db = await dbP;
    const tx = db.transaction(['documents', 'folders', 'meta'], 'readwrite');
    const docStore = tx.objectStore('documents');
    const folderStore = tx.objectStore('folders');

    const existingDocKeys = await docStore.getAllKeys();
    const nextDocIds = new Set(documents.map((d) => d.id));
    for (const key of existingDocKeys) {
      if (!nextDocIds.has(String(key))) {
        await docStore.delete(key);
      }
    }
    for (const doc of documents) {
      await docStore.put(doc);
    }

    const existingFolderKeys = await folderStore.getAllKeys();
    const nextFolderIds = new Set(folders.map((f) => f.id));
    for (const key of existingFolderKeys) {
      if (!nextFolderIds.has(String(key))) {
        await folderStore.delete(key);
      }
    }
    for (const folder of folders) {
      await folderStore.put(folder);
    }

    await tx.objectStore('meta').put(preferences, 'preferences');
    await tx.done;
    return true;
  } catch {
    return false;
  }
}

// --- Version History Snapshots CRUD ---
const memorySnapshots: DocumentSnapshot[] = [];

export async function listSnapshotsForDoc(docId: string): Promise<DocumentSnapshot[]> {
  const dbP = getFolioDb();
  if (!dbP) {
    return memorySnapshots
      .filter((s) => s.docId === docId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  try {
    const db = await dbP;
    const list = await db.getAllFromIndex('snapshots', 'by-docId', docId);
    return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch {
    return [];
  }
}

export async function listAllSnapshots(): Promise<DocumentSnapshot[]> {
  const dbP = getFolioDb();
  if (!dbP) return [...memorySnapshots];
  try {
    const db = await dbP;
    return await db.getAll('snapshots');
  } catch {
    return [];
  }
}

export async function saveSnapshot(snapshot: DocumentSnapshot): Promise<void> {
  const dbP = getFolioDb();
  if (!dbP) {
    memorySnapshots.unshift(snapshot);
    return;
  }
  try {
    const db = await dbP;
    await db.put('snapshots', snapshot);
    // Prune auto-snapshots beyond 40 per document to keep IndexedDB nimble
    const docSnaps = await db.getAllFromIndex('snapshots', 'by-docId', snapshot.docId);
    const autoSnaps = docSnaps
      .filter((s) => !s.isManual)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    if (autoSnaps.length > 40) {
      const tx = db.transaction('snapshots', 'readwrite');
      for (const stale of autoSnaps.slice(40)) {
        await tx.objectStore('snapshots').delete(stale.id);
      }
      await tx.done;
    }
  } catch {
    // Fallback silently
  }
}

export async function deleteSnapshot(snapshotId: string): Promise<void> {
  const dbP = getFolioDb();
  if (!dbP) {
    const idx = memorySnapshots.findIndex((s) => s.id === snapshotId);
    if (idx >= 0) memorySnapshots.splice(idx, 1);
    return;
  }
  try {
    const db = await dbP;
    await db.delete('snapshots', snapshotId);
  } catch {
    // ignore
  }
}

// --- Reusable Snippets CRUD ---
export async function saveSnippetToDb(snippet: ReusableSnippet): Promise<void> {
  const dbP = getFolioDb();
  if (!dbP) return;
  try {
    const db = await dbP;
    await db.put('snippets', snippet);
  } catch {
    // ignore
  }
}

export async function deleteSnippetFromDb(snippetId: string): Promise<void> {
  const dbP = getFolioDb();
  if (!dbP) return;
  try {
    const db = await dbP;
    await db.delete('snippets', snippetId);
  } catch {
    // ignore
  }
}

// --- Full Media Export / Import Helpers for .folio ZIP Bundles ---
export async function exportAllMediaRecords(): Promise<StoredMediaRecord[]> {
  const dbP = getFolioDb();
  if (!dbP) return [];
  try {
    const db = await dbP;
    return await db.getAll('media');
  } catch {
    return [];
  }
}

export async function importMediaRecords(records: StoredMediaRecord[]): Promise<void> {
  const dbP = getFolioDb();
  if (!dbP || records.length === 0) return;
  try {
    const db = await dbP;
    const tx = db.transaction('media', 'readwrite');
    for (const rec of records) {
      await tx.objectStore('media').put(rec);
    }
    await tx.done;
  } catch {
    // ignore
  }
}

export async function importSnapshotsBatch(snapshots: DocumentSnapshot[]): Promise<void> {
  const dbP = getFolioDb();
  if (!dbP || snapshots.length === 0) return;
  try {
    const db = await dbP;
    const tx = db.transaction('snapshots', 'readwrite');
    for (const snap of snapshots) {
      await tx.objectStore('snapshots').put(snap);
    }
    await tx.done;
  } catch {
    // ignore
  }
}

export async function importSnippetsBatch(snippets: ReusableSnippet[]): Promise<void> {
  const dbP = getFolioDb();
  if (!dbP || snippets.length === 0) return;
  try {
    const db = await dbP;
    const tx = db.transaction('snippets', 'readwrite');
    for (const snip of snippets) {
      await tx.objectStore('snippets').put(snip);
    }
    await tx.done;
  } catch {
    // ignore
  }
}
