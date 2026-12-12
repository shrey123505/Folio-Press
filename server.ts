import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const PRIMARY_GEMINI_MODEL = 'gemini-4-hydrogen';
const FALLBACK_GEMINI_MODEL = 'gemini-3.5-flash-lite';

function extractApiErrorStatus(err: unknown): number {
  if (typeof err === 'object' && err !== null) {
    const rec = err as { status?: unknown; code?: unknown; message?: unknown };
    if (typeof rec.status === 'number') return rec.status;
    if (typeof rec.code === 'number') return rec.code;
    if (typeof rec.message === 'string') {
      const m = rec.message.match(/"code"\s*:\s*(\d{3})/);
      if (m) return Number(m[1]);
    }
  }
  return 502;
}

function isRetryableOrUnavailable(err: unknown, status: number): boolean {
  if (status === 503 || status === 500 || status === 502 || status === 504 || status === 429) {
    return true;
  }
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /UNAVAILABLE|high demand|overloaded|temporarily|ECONNRESET|ETIMEDOUT/i.test(msg);
}

async function generateWithFallback(
  ai: GoogleGenAI,
  params: { systemInstruction: string; userPrompt: string }
): Promise<{ text: string; model: string }> {
  const attempts: Array<{ model: string; delayMs: number }> = [
    { model: PRIMARY_GEMINI_MODEL, delayMs: 0 },
    { model: FALLBACK_GEMINI_MODEL, delayMs: 250 },
    { model: FALLBACK_GEMINI_MODEL, delayMs: 700 },
  ];

  let lastError: unknown = null;

  for (let i = 0; i < attempts.length; i += 1) {
    const { model, delayMs } = attempts[i];
    if (delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
    try {
      const response = await ai.models.generateContent({
        model,
        contents: params.userPrompt,
        config: {
          systemInstruction: params.systemInstruction,
        },
      });
      const text = (response.text ?? '').trim();
      if (text) {
        return { text, model };
      }
      lastError = new Error('Gemini returned an empty response.');
    } catch (err) {
      lastError = err;
      const status = extractApiErrorStatus(err);
      // Do not retry auth or bad-request errors
      if (status === 400 || status === 401 || status === 403) {
        throw err;
      }
      if (!isRetryableOrUnavailable(err, status) && i >= 1) {
        throw err;
      }
    }
  }

  throw lastError ?? new Error('Unable to reach Gemini right now.');
}

type AiAction =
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

const ALLOWED_ACTIONS = new Set<AiAction>([
  'improve',
  'grammar',
  'concise',
  'formal',
  'translate',
  'toTable',
  'toChecklist',
  'customSelection',
  'generateDocument',
  'inlineDraft',
]);

function buildPrompt(params: {
  action: AiAction;
  selectionText: string;
  prompt: string;
  documentTitle: string;
  documentExcerpt: string;
}): { systemInstruction: string; userPrompt: string } {
  const systemInstruction =
    'You are an expert editorial writing assistant inside Folio Press, a desktop document studio. ' +
    'Return clean, publication-ready Markdown only — no surrounding code fences (do not wrap the entire output in ```markdown), ' +
    'no meta commentary, no preamble like "Here is your text:". Use standard Markdown headings (#, ##, ###), bold (**text**), ' +
    'italic (*text*), bullet lists (- ), numbered lists (1. ), checklists (- [ ] ), and pipe tables (| Col | Col |) when structured layout helps.';

  const selection = params.selectionText.trim();
  const custom = params.prompt.trim();
  const docContext = params.documentTitle
    ? `Document title: "${params.documentTitle}".`
    : '';

  switch (params.action) {
    case 'improve':
      return {
        systemInstruction,
        userPrompt: `${docContext}\nImprove clarity, flow, and impact of the following passage while preserving its meaning and language:\n\n${selection}`,
      };
    case 'grammar':
      return {
        systemInstruction,
        userPrompt: `Fix all grammar, spelling, and punctuation errors in the following text without changing its tone or intent:\n\n${selection}`,
      };
    case 'concise':
      return {
        systemInstruction,
        userPrompt: `Rewrite the following text to be significantly tighter, clearer, and more concise while retaining every key fact:\n\n${selection}`,
      };
    case 'formal':
      return {
        systemInstruction,
        userPrompt: `Rewrite the following text in a polished, formal executive business tone:\n\n${selection}`,
      };
    case 'translate':
      return {
        systemInstruction,
        userPrompt:
          'Detect whether the text below is primarily Hindi (Devanagari/Hinglish) or English. ' +
          'If English, translate it into natural, professional Hindi (Devanagari script). ' +
          'If Hindi, translate it into crisp, professional English. Return only the translated text:\n\n' +
          selection,
      };
    case 'toTable':
      return {
        systemInstruction,
        userPrompt: `Convert the information below into a clean, well-structured Markdown table (| Header | ... |):\n\n${selection}`,
      };
    case 'toChecklist':
      return {
        systemInstruction,
        userPrompt: `Convert the passage below into a clear, actionable Markdown task checklist using "- [ ] " items:\n\n${selection}`,
      };
    case 'customSelection':
      return {
        systemInstruction,
        userPrompt: `${docContext}\nInstruction: ${custom || 'Improve the selected text.'}\n\nSelected text:\n${selection}`,
      };
    case 'inlineDraft':
      return {
        systemInstruction,
        userPrompt: `${docContext}\n${
          params.documentExcerpt ? `Existing document excerpt:\n${params.documentExcerpt}\n\n` : ''
        }Draft a cohesive section or passage for this document based on the request:\n${custom}`,
      };
    case 'generateDocument':
    default:
      return {
        systemInstruction,
        userPrompt: `${docContext}\n${
          params.documentExcerpt ? `Current document context:\n${params.documentExcerpt}\n\n` : ''
        }Generate a complete, structured document section or full document in clean Markdown for the following request. Use appropriate headings, crisp paragraphs, checklists, or Markdown tables where helpful:\n\n${custom}`,
      };
  }
}

async function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '512kb' }));

  app.get('/api/ai/status', (_req, res) => {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    const configured = Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY');
    res.json({
      configured,
      model: PRIMARY_GEMINI_MODEL,
      fallbackModel: FALLBACK_GEMINI_MODEL,
    });
  });

  app.post('/api/ai/generate', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      res.status(503).json({
        error:
          'Gemini AI Copilot is not configured yet. Add GEMINI_API_KEY in Settings > Secrets to enable AI writing assistance.',
        code: 'AI_UNCONFIGURED',
      });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const action = typeof body.action === 'string' && ALLOWED_ACTIONS.has(body.action as AiAction)
      ? (body.action as AiAction)
      : 'generateDocument';
    const selectionText =
      typeof body.selectionText === 'string' ? body.selectionText.slice(0, 16000) : '';
    const prompt = typeof body.prompt === 'string' ? body.prompt.slice(0, 6000) : '';
    const documentTitle =
      typeof body.documentTitle === 'string' ? body.documentTitle.slice(0, 300) : '';
    const documentExcerpt =
      typeof body.documentExcerpt === 'string' ? body.documentExcerpt.slice(0, 4000) : '';

    if (
      (action === 'generateDocument' || action === 'inlineDraft') &&
      prompt.trim().length === 0
    ) {
      res.status(400).json({ error: 'Please enter a prompt for the AI Copilot.' });
      return;
    }

    if (
      action !== 'generateDocument' &&
      action !== 'inlineDraft' &&
      selectionText.trim().length === 0 &&
      prompt.trim().length === 0
    ) {
      res.status(400).json({ error: 'Select text or enter a prompt before asking AI.' });
      return;
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const { systemInstruction, userPrompt } = buildPrompt({
        action,
        selectionText,
        prompt,
        documentTitle,
        documentExcerpt,
      });

      const { text, model } = await generateWithFallback(ai, {
        systemInstruction,
        userPrompt,
      });

      res.json({
        markdown: text,
        model,
      });
    } catch (err) {
      const status = extractApiErrorStatus(err);
      const safeMessage =
        status === 429
          ? 'Gemini rate limit reached. Please wait a moment and try again.'
          : status === 401 || status === 403
          ? 'Gemini API authentication failed. Please verify GEMINI_API_KEY in Settings > Secrets.'
          : status === 503
          ? 'Gemini is temporarily experiencing high demand. Please retry in a few seconds.'
          : 'Unable to reach Gemini right now. Please try again in a moment.';
      res.status(status >= 400 && status < 600 ? status : 502).json({ error: safeMessage });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Folio Press studio server listening on http://localhost:${PORT}`);
  });
}

void createApp();
