export type AiAssistAction =
  | 'improve'
  | 'grammar'
  | 'concise'
  | 'formal'
  | 'translate'
  | 'toTable'
  | 'toChecklist'
  | 'customSelection'
  | 'generateDocument'
  | 'inlineDraft';

export interface AiStatusResponse {
  configured: boolean;
  model: string;
}

export interface AiGenerateRequest {
  action: AiAssistAction;
  selectionText?: string;
  prompt?: string;
  documentTitle?: string;
  documentExcerpt?: string;
}

export interface AiGenerateResponse {
  markdown: string;
  model: string;
}

export async function fetchAiStatus(): Promise<AiStatusResponse> {
  try {
    const resp = await fetch('/api/ai/status');
    if (!resp.ok) {
      return { configured: false, model: 'gemini-4-hydrogen' };
    }
    const data = (await resp.json()) as Partial<AiStatusResponse>;
    return {
      configured: Boolean(data.configured),
      model: typeof data.model === 'string' ? data.model : 'gemini-4-hydrogen',
    };
  } catch {
    return { configured: false, model: 'gemini-4-hydrogen' };
  }
}

export async function requestAiAssist(
  payload: AiGenerateRequest,
  options?: { signal?: AbortSignal; timeoutMs?: number }
): Promise<AiGenerateResponse> {
  const controller = new AbortController();
  const timeoutMs = options?.timeoutMs ?? 35_000;
  const externalSignal = options?.signal;

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const resp = await fetch('/api/ai/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const data = (await resp.json().catch(() => ({}))) as {
      markdown?: string;
      model?: string;
      error?: string;
    };
    if (!resp.ok) {
      throw new Error(data.error || `Gemini AI Copilot request failed (HTTP ${resp.status}).`);
    }
    if (!data.markdown || !data.markdown.trim()) {
      throw new Error('Gemini returned an empty draft. Please try again.');
    }
    return {
      markdown: data.markdown,
      model: data.model ?? 'gemini-4-hydrogen',
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Gemini request timed out or was cancelled. Please try again.');
    }
    throw err instanceof Error ? err : new Error('Gemini AI Copilot request failed.');
  } finally {
    globalThis.clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}
