import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function getAiClients() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
  const audioAi = new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
  return { ai, audioAi };
}

function isTransientGeminiError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  const status =
    typeof (err as { status?: unknown })?.status === 'number'
      ? (err as { status: number }).status
      : 0;
  return (
    status === 503 ||
    status === 429 ||
    msg.includes('503') ||
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('try again later') ||
    msg.includes('resource_exhausted') ||
    msg.includes('429')
  );
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

type NonStreamingModelParams = Extract<
  Parameters<GoogleGenAI['interactions']['create']>[0],
  { model: string }
> & { stream?: false };

type InteractionResult = Extract<
  Awaited<ReturnType<GoogleGenAI['interactions']['create']>>,
  { output_text?: string }
>;

async function createInteractionWithFallback(
  ai: GoogleGenAI,
  params: NonStreamingModelParams,
): Promise<InteractionResult> {
  const primaryModel = params.model;
  const fallbackModel = 'gemini-3.5-flash-lite';

  const makeFallbackParams = (): NonStreamingModelParams => {
    const rawGenCfg = (params as { generation_config?: Record<string, unknown> }).generation_config;
    const genCfg = rawGenCfg && typeof rawGenCfg === 'object' ? { ...rawGenCfg } : undefined;
    if (genCfg && 'thinking_level' in genCfg) {
      delete genCfg.thinking_level;
    }
    const next = {
      ...params,
      model: fallbackModel,
    } as NonStreamingModelParams & { generation_config?: Record<string, unknown> };
    if (genCfg && Object.keys(genCfg).length > 0) {
      next.generation_config = genCfg;
    } else {
      delete next.generation_config;
    }
    return next;
  };

  try {
    return (await ai.interactions.create(params)) as InteractionResult;
  } catch (err) {
    if (!isTransientGeminiError(err)) throw err;
  }

  // Fallback to gemini-3.5-flash-lite when primary model experiences 503 high-demand spikes
  if (primaryModel !== fallbackModel) {
    await sleep(700);
    try {
      return (await ai.interactions.create(makeFallbackParams())) as InteractionResult;
    } catch (err) {
      if (!isTransientGeminiError(err)) throw err;
    }
  }

  // Final brief retry
  await sleep(1400);
  try {
    return (await ai.interactions.create(
      primaryModel !== fallbackModel ? makeFallbackParams() : params,
    )) as InteractionResult;
  } catch (err) {
    if (!isTransientGeminiError(err)) throw err;
    await sleep(1600);
    return (await ai.interactions.create(params)) as InteractionResult;
  }
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || msg.includes('403')) {
    return { status: 403, message: 'Gemini API key is missing or invalid. Please check Settings > Secrets.' };
  }
  if (
    msg.includes('503') ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded')
  ) {
    return {
      status: 503,
      message: 'AI servers are temporarily busy due to high demand. Please wait a few seconds and click Retry Scan.',
    };
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
    return { status: 429, message: 'Gemini API rate limit reached. Please try again shortly.' };
  }
  return { status: 500, message: msg || 'AI service request failed.' };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '20mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // 1. AI Voice / Quick-Text Order Parser for POS Cart
  app.post('/api/ai/pos-parse', async (req, res) => {
    try {
      const clients = getAiClients();
      if (!clients) {
        return res.status(503).json({ error: 'GEMINI_API_KEY is not configured in Settings > Secrets.' });
      }

      const { audioBase64, mimeType, text, catalog = [] } = req.body ?? {};
      let orderText = typeof text === 'string' ? text.trim() : '';

      if (audioBase64 && typeof audioBase64 === 'string') {
        const transcribeRes = await clients.audioAi.interactions.create({
          model: 'gemini-3.5-transcribe',
          input: [
            {
              type: 'audio',
              data: audioBase64,
              mime_type: typeof mimeType === 'string' ? mimeType : 'audio/webm',
            },
            {
              type: 'text',
              text: 'Transcribe this Indian grocery/kirana store order accurately. It may mix Marathi, Hindi, Hinglish, and English (e.g. sakhar, tur dal, tel, atta, poha, biscuit). Return only the spoken text.',
            },
          ],
          store: false,
        });
        orderText = (transcribeRes.output_text || '').trim();
      }

      if (!orderText) {
        return res.status(400).json({ error: 'No voice audio or order text provided.' });
      }

      const extraction = await createInteractionWithFallback(clients.ai, {
        model: 'gemini-4-hydrogen',
        system_instruction: `You are an Indian Kirana / Grocery POS order parser.
Map the customer's Hinglish, Marathi, Hindi, or English order into exact items from the provided store catalog using their names and regional aliases.
Rules:
1. Convert spoken units to match the catalog item's unit! For example, if a catalog item has unit "KG" and the user says "500 gram tur dal" or "pav kilo sakhar" (0.25) or "adha kilo" (0.5), return qty: 0.5 or 0.25. If the catalog item has unit "GM" and user says "1 kg", return qty: 1000.
2. Always include matchedItemId from the catalog when a match exists.
3. Also detect if the user mentioned a customer name or discount if any.`,
        input: `Customer Order: "${orderText}"\nStore Catalog:\n${JSON.stringify(catalog)}`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              customerHint: { type: 'string' },
              items: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    matchedItemId: { type: 'string' },
                    spokenName: { type: 'string' },
                    qty: { type: 'number' },
                    unit: { type: 'string' },
                  },
                  required: ['spokenName', 'qty'],
                },
              },
              unmatchedNotes: { type: 'string' },
            },
            required: ['items'],
          },
        },
      });

      const parsed = parseAiJson(extraction.output_text, { items: [] });
      res.json({ transcript: orderText, parsed });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 2. Mira AI Purchase Bill Scanner (Photo / Image / PDF -> Party, Items, Qty, GST, HSN + Learned Memory)
  app.post('/api/ai/purchase-ocr', async (req, res) => {
    try {
      const clients = getAiClients();
      if (!clients) {
        return res.status(503).json({ error: 'GEMINI_API_KEY is not configured in Settings > Secrets.' });
      }

      const {
        fileBase64,
        imageBase64,
        mimeType,
        catalog = [],
        suppliers = [],
        miraMemory = { supplierRules: [], itemRules: [] },
      } = req.body ?? {};
      const payloadBase64 = typeof fileBase64 === 'string' && fileBase64 ? fileBase64 : imageBase64;
      if (!payloadBase64 || typeof payloadBase64 !== 'string') {
        return res.status(400).json({ error: 'Purchase bill image or PDF is required.' });
      }

      const resolvedMime =
        typeof mimeType === 'string' && mimeType.trim() ? mimeType.trim() : 'image/jpeg';
      const isPdf = resolvedMime === 'application/pdf' || resolvedMime.endsWith('/pdf');

      const compactCatalog = Array.isArray(catalog) ? catalog.slice(0, 220) : [];
      const compactSuppliers = Array.isArray(suppliers) ? suppliers.slice(0, 80) : [];
      const supplierRules = Array.isArray(miraMemory?.supplierRules)
        ? miraMemory.supplierRules.slice(0, 60)
        : [];
      const itemRules = Array.isArray(miraMemory?.itemRules)
        ? miraMemory.itemRules.slice(0, 120)
        : [];

      const mediaBlock = isPdf
        ? {
            type: 'document' as const,
            mime_type: 'application/pdf',
            data: payloadBase64,
          }
        : {
            type: 'image' as const,
            mime_type: resolvedMime,
            data: payloadBase64,
          };

      const contextText = [
        'Extract supplier/party details (name, GSTIN, phone, 2-digit state code), bill number, bill date (YYYY-MM-DD), tax mode (inclusive or exclusive), printed grand total, and EVERY purchased line item.',
        'For each line item extract: rawName (exact text on the bill), clean name, matchedCatalogItemId (if it matches a Store Catalog item), hsnCode, batchNo, expiryDate (YYYY-MM-DD if visible), qty, unit (PCS/PACK/BAG/KG/GM/LTR/ML/BOX), purchaseRate (unit rate before or after tax per bill), discountPct, mrp, gstRate (total GST percentage combining CGST+SGST or IGST: 0, 5, 12, 18, or 28), and lineTotal.',
        compactSuppliers.length > 0
          ? `Known Suppliers:\n${JSON.stringify(compactSuppliers)}`
          : '',
        compactCatalog.length > 0
          ? `Store Catalog:\n${JSON.stringify(compactCatalog)}`
          : '',
        supplierRules.length > 0 || itemRules.length > 0
          ? `Mira AI Learned Corrections (MUST prioritize these past user corrections when matching):\n${JSON.stringify({ supplierRules, itemRules })}`
          : '',
      ]
        .filter(Boolean)
        .join('\n\n');

      const extraction = await createInteractionWithFallback(clients.ai, {
        model: 'gemini-4-hydrogen',
        generation_config: {
          thinking_level: 'low',
        },
        system_instruction: `You are Mira AI, an expert Indian GST Purchase Bill OCR & accounting extraction engine for retail/wholesale stores.
Rules:
1. Read multi-page PDFs or photos of printed/handwritten bills accurately.
2. Always preserve rawName exactly as printed on the bill alongside the clean/matched item name so the app can track corrections.
3. Combine CGST% + SGST% into total gstRate (e.g. 2.5% CGST + 2.5% SGST = 5; 9% + 9% = 18).
4. Set taxMode to "inclusive" if item rates already include GST, otherwise "exclusive".
5. Derive supplierStateCode (2 digits, e.g. "27") from GSTIN prefix or supplier address when available.
6. Format invoiceDate and expiryDate as YYYY-MM-DD when readable, or empty string if absent.
7. Apply Mira AI Learned Corrections whenever the supplier or item pattern matches a previous correction.`,
        input: [
          mediaBlock,
          {
            type: 'text',
            text: contextText,
          },
        ],
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              supplierName: { type: 'string' },
              supplierGstin: { type: 'string' },
              supplierPhone: { type: 'string' },
              supplierStateCode: { type: 'string' },
              invoiceNumber: { type: 'string' },
              invoiceDate: { type: 'string' },
              taxMode: { type: 'string', enum: ['exclusive', 'inclusive'] },
              billGrandTotal: { type: 'number' },
              items: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    rawName: { type: 'string' },
                    name: { type: 'string' },
                    matchedCatalogItemId: { type: 'string' },
                    hsnCode: { type: 'string' },
                    batchNo: { type: 'string' },
                    expiryDate: { type: 'string' },
                    qty: { type: 'number' },
                    unit: { type: 'string' },
                    purchaseRate: { type: 'number' },
                    discountPct: { type: 'number' },
                    mrp: { type: 'number' },
                    gstRate: { type: 'number' },
                    lineTotal: { type: 'number' },
                  },
                  required: ['rawName', 'name', 'qty', 'purchaseRate'],
                },
              },
            },
            required: ['supplierName', 'items'],
          },
        },
      });

      const parsed = parseAiJson(extraction.output_text, { supplierName: '', items: [] });
      res.json(parsed);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 3. AI WhatsApp Payment Follow-Up Drafter
  app.post('/api/ai/payment-followup', async (req, res) => {
    try {
      const clients = getAiClients();
      if (!clients) {
        return res.status(503).json({ error: 'GEMINI_API_KEY is not configured in Settings > Secrets.' });
      }
      const { storeName, upiId, partyName, balanceDue, tone = 'polite', lang = 'en' } = req.body ?? {};
      const interaction = await createInteractionWithFallback(clients.ai, {
        model: 'gemini-4-hydrogen',
        system_instruction: `Draft a crisp, respectful WhatsApp Udhar payment reminder for an Indian kirana/retail store in ${lang === 'hi' ? 'Hindi (Devanagari)' : 'English/Hinglish'}. Tone: ${tone}. Include the ₹ pending balance and UPI ID if available. No brackets or placeholders.`,
        input: JSON.stringify({ storeName, upiId, partyName, balanceDue }),
        store: false,
      });
      res.json({ message: interaction.output_text || '' });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 4. AI Profit & Stock Insights
  app.post('/api/ai/business-insights', async (req, res) => {
    try {
      const clients = getAiClients();
      if (!clients) {
        return res.status(503).json({ error: 'GEMINI_API_KEY is not configured in Settings > Secrets.' });
      }
      const { metrics } = req.body ?? {};
      const interaction = await createInteractionWithFallback(clients.ai, {
        model: 'gemini-4-hydrogen',
        system_instruction: `You are a retail margin & inventory analyst for an Indian supermarket/kirana store. Review bill-wise profit, top margin SKUs, slow stock, expiring batches, and Udhar receivables. Return concise JSON insights with ₹ values.`,
        input: JSON.stringify(metrics ?? {}),
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              headline: { type: 'string' },
              insights: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    detail: { type: 'string' },
                    action: { type: 'string' },
                  },
                  required: ['title', 'detail', 'action'],
                },
              },
            },
            required: ['headline', 'insights'],
          },
        },
      });
      res.json(parseAiJson(interaction.output_text, { headline: '', insights: [] }));
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 5. Gemini AI Store Assistant (Multi-turn chat + live store context + optional image)
  app.post('/api/ai/assistant', async (req, res) => {
    try {
      const clients = getAiClients();
      if (!clients) {
        return res.status(503).json({ error: 'GEMINI_API_KEY is not configured in Settings > Secrets.' });
      }
      const {
        prompt,
        history = [],
        storeContext = {},
        imageBase64,
        mimeType,
        lang = 'en',
      } = req.body ?? {};
      const userPrompt = typeof prompt === 'string' ? prompt.trim() : '';
      if (!userPrompt && !imageBase64) {
        return res.status(400).json({ error: 'Enter a question or attach an image.' });
      }

      const safeHistory = Array.isArray(history)
        ? history
            .slice(-10)
            .filter(
              (m): m is { role: 'user' | 'assistant'; text: string } =>
                Boolean(m) &&
                (m.role === 'user' || m.role === 'assistant') &&
                typeof m.text === 'string' &&
                m.text.trim().length > 0,
            )
        : [];

      const historyText =
        safeHistory.length > 0
          ? safeHistory
              .map((m) => `${m.role === 'user' ? 'User' : 'Gemini Assistant'}: ${m.text.trim()}`)
              .join('\n')
          : '';

      const textBlock = [
        `Live Store Data Snapshot:\n${JSON.stringify(storeContext)}`,
        historyText ? `Recent Conversation:\n${historyText}` : '',
        `Current Question:\n${userPrompt || 'Please inspect this attached image for our store.'}`,
      ]
        .filter(Boolean)
        .join('\n\n');

      const inputPayload =
        typeof imageBase64 === 'string' && imageBase64.length > 0
          ? [
              {
                type: 'image' as const,
                mime_type: typeof mimeType === 'string' ? mimeType : 'image/jpeg',
                data: imageBase64,
              },
              {
                type: 'text' as const,
                text: textBlock,
              },
            ]
          : textBlock;

      const systemInstruction = `You are Gemini AI Assistant built into an Indian Retail & Kirana POS & GST Accounting app.
Language preference: ${lang === 'hi' ? 'Reply in clear Hindi (or Hinglish if the user asks in English/Hinglish).' : 'Reply in clear English (or match Hindi/Hinglish/Marathi if the user writes in those languages).'}.
Rules:
1. Ground every number, item name, stock count, invoice, party due, GST figure, and expiry alert strictly in the provided Live Store Data Snapshot. Never fabricate numbers or invoices.
2. If the snapshot omits purchase cost, profit, banking, or Udhar data due to staff role restrictions, clearly inform the user that those figures are restricted for their active staff role.
3. Format currency in ₹ (INR) with concise bullet points and practical next steps (e.g., reorder quantities, Udhar follow-up messages, GST/HSN checks).`;

      const interaction = await createInteractionWithFallback(clients.ai, {
        model: 'gemini-4-hydrogen',
        system_instruction: systemInstruction,
        input: inputPayload,
        store: false,
      });

      res.json({
        reply: (interaction.output_text || '').trim() || 'No response generated.',
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  app.use(
    (
      err: unknown,
      req: express.Request,
      res: express.Response,
      next: express.NextFunction,
    ) => {
      if (req.path.startsWith('/api/')) {
        const anyErr = err as { status?: number; type?: string; message?: string };
        const status =
          anyErr?.type === 'entity.too.large'
            ? 413
            : typeof anyErr?.status === 'number'
              ? anyErr.status
              : 500;
        const message =
          status === 413
            ? 'Uploaded bill file is too large. Please upload an image or PDF under 6 MB.'
            : anyErr?.message || 'API request error.';
        return res.status(status).json({ error: message });
      }
      return next(err);
    },
  );

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.get('/manifest.webmanifest', (_req, res) => {
      res.type('application/manifest+json');
      res.sendFile(path.join(distPath, 'manifest.webmanifest'));
    });
    app.get('/sw.js', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.type('application/javascript');
      res.sendFile(path.join(distPath, 'sw.js'));
    });
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`KiranaPOS server running on http://localhost:${PORT}`);
  });
}

function parseAiJson<T>(txt: string | undefined, fallback: T): T {
  if (!txt || !txt.trim()) return fallback;
  const cleaned = txt
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      try {
        return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as T;
      } catch {
        return fallback;
      }
    }
    return fallback;
  }
}

startServer();
