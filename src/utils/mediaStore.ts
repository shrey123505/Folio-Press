import { getFolioDb } from './storage';

const objectUrlCache = new Map<string, string>();
const memoryBlobCache = new Map<string, Blob>();

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read blob'));
    reader.readAsDataURL(blob);
  });
}

export async function saveImageBlob(
  fileOrBlob: Blob,
  name = 'image.png'
): Promise<{ mediaId: string; objectUrl: string }> {
  const mediaId = `img-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const objectUrl = URL.createObjectURL(fileOrBlob);
  objectUrlCache.set(mediaId, objectUrl);
  memoryBlobCache.set(mediaId, fileOrBlob);

  const dbP = getFolioDb();
  if (dbP) {
    try {
      const db = await dbP;
      await db.put('media', {
        id: mediaId,
        blob: fileOrBlob,
        mimeType: fileOrBlob.type || 'image/png',
        name,
        createdAt: new Date().toISOString(),
      });
    } catch {
      // Fallback to in-memory cache if IndexedDB is unavailable
    }
  }

  return { mediaId, objectUrl };
}

export async function getMediaBlob(mediaId: string): Promise<Blob | null> {
  if (!mediaId) return null;
  const cached = memoryBlobCache.get(mediaId);
  if (cached) return cached;

  const dbP = getFolioDb();
  if (!dbP) return null;
  try {
    const db = await dbP;
    const record = await db.get('media', mediaId);
    if (record?.blob) {
      memoryBlobCache.set(mediaId, record.blob);
      return record.blob;
    }
  } catch {
    return null;
  }
  return null;
}

export async function resolveMediaObjectUrl(mediaId: string): Promise<string | null> {
  if (!mediaId) return null;
  const cachedUrl = objectUrlCache.get(mediaId);
  if (cachedUrl) return cachedUrl;

  const blob = await getMediaBlob(mediaId);
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  objectUrlCache.set(mediaId, url);
  return url;
}

export async function resolveMediaDataUrl(mediaId: string): Promise<string | null> {
  const blob = await getMediaBlob(mediaId);
  if (!blob) return null;
  return blobToDataUrl(blob);
}

/**
 * Replaces `data-media-id` images with embedded Data URLs in an HTML string
 * so standalone HTML, Print-to-PDF, jsPDF, and DOCX exports remain 100% self-contained.
 */
export async function inlineMediaUrlsInHtml(html: string): Promise<string> {
  if (!html || !html.includes('data-media-id')) return html;
  const parser = new DOMParser();
  const parsed = parser.parseFromString(html, 'text/html');
  const imgs = Array.from(parsed.querySelectorAll('img[data-media-id]'));

  for (const img of imgs) {
    const mediaId = img.getAttribute('data-media-id');
    if (!mediaId) continue;
    const dataUrl = await resolveMediaDataUrl(mediaId);
    if (dataUrl) {
      img.setAttribute('src', dataUrl);
    }
  }
  return parsed.body.innerHTML;
}
