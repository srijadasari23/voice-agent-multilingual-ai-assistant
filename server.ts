import 'dotenv/config';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { GoogleGenAI, Modality, Type, type FunctionDeclaration, type LiveServerMessage } from '@google/genai';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { WebSocketServer, type WebSocket } from 'ws';

interface FirebaseAppletConfig {
  projectId: string;
}

interface AuthenticatedRequest extends Request {
  user?: {
    uid: string;
    email?: string;
    emailVerified: boolean;
  };
}

interface BusinessContextSummary {
  businessName: string;
  todaySales: number;
  yesterdaySales: number;
  weeklySales: number;
  monthlySales: number;
  totalCreditOutstanding: number;
  totalInventoryItems: number;
  totalInventoryUnits: number;
  lowStockProducts: Array<{ name: string; quantity: number; unit: string; minStockLevel: number }>;
  customers: Array<{ name: string; outstandingBalance: number }>;
  products: Array<{ name: string; quantity: number; unit: string }>;
  bestSellingProducts: Array<{ name: string; quantitySold: number; revenue: number }>;
}

interface InterpretRequestBody {
  transcript: string;
  preferredLanguage: 'en' | 'te' | 'hi';
  localDate: string;
  localTime: string;
  businessContext: BusinessContextSummary;
}

const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
let firebaseProjectId = '';
try {
  if (fs.existsSync(configPath)) {
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw) as FirebaseAppletConfig;
    firebaseProjectId = parsed.projectId || '';
  }
} catch (err) {
  console.error('Failed to read firebase-applet-config.json:', err);
}

const FIREBASE_JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')
);

interface VerifiedUser {
  uid: string;
  email?: string;
  emailVerified: boolean;
}

async function verifyFirebaseJwt(token: string): Promise<VerifiedUser> {
  if (!token || token.length > 8192) {
    throw new Error('INVALID_TOKEN');
  }
  if (!firebaseProjectId) {
    throw new Error('MISSING_PROJECT_CONFIG');
  }
  const { payload } = await jwtVerify(token, FIREBASE_JWKS, {
    issuer: `https://securetoken.google.com/${firebaseProjectId}`,
    audience: firebaseProjectId,
  });

  const uid = typeof payload.sub === 'string' ? payload.sub : '';
  const email = typeof payload.email === 'string' ? payload.email : undefined;
  const emailVerified = payload.email_verified === true;

  if (!uid) {
    throw new Error('INVALID_SUBJECT');
  }
  if (!emailVerified) {
    throw new Error('EMAIL_NOT_VERIFIED');
  }
  return { uid, email, emailVerified };
}

async function verifyFirebaseAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();

  try {
    req.user = await verifyFirebaseJwt(token);
    next();
  } catch (err) {
    const code = err instanceof Error ? err.message : '';
    if (code === 'MISSING_PROJECT_CONFIG') {
      res.status(500).json({ error: 'Firebase project configuration is missing on server.' });
      return;
    }
    if (code === 'EMAIL_NOT_VERIFIED') {
      res.status(403).json({ error: 'Verified email account is required.' });
      return;
    }
    if (code === 'INVALID_TOKEN' || code === 'INVALID_SUBJECT') {
      res.status(401).json({ error: 'Invalid authentication token.' });
      return;
    }
    console.error('Token verification error:', err instanceof Error ? err.message : err);
    res.status(401).json({ error: 'Session expired or invalid token. Please sign in again.' });
  }
}

function getGeminiClient(apiVersion?: 'v1beta' | 'v1alpha'): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    ...(apiVersion ? { apiVersion } : {}),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function addDaysToIso(isoDate: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function sanitizeString(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function sanitizeNumber(val: unknown, min: number, max: number): number {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num)) return 0;
  return Math.max(min, Math.min(max, num));
}

const VALID_INTENTS = new Set([
  'record_sale',
  'add_credit',
  'record_repayment',
  'add_stock',
  'remove_stock',
  'query_report',
  'create_reminder',
  'clarification_needed',
  'unknown',
]);

const VALID_LANGS = new Set(['en', 'te', 'hi']);
const VALID_PAYMENT_METHODS = new Set(['cash', 'upi', 'card', 'credit', 'other']);
const VALID_CLARIFICATIONS = new Set(['none', 'amount', 'customer', 'product', 'time', 'unrecognized']);
const VALID_REPORT_METRICS = new Set([
  'today_sales',
  'yesterday_sales',
  'weekly_sales',
  'monthly_sales',
  'total_credit',
  'customer_balance',
  'total_inventory',
  'low_stock',
  'best_selling',
  'summary',
  'none',
]);

const app = express();
app.use(express.json({ limit: '256kb' }));

app.get('/api/health', (_req: Request, res: Response) => {
  const hasGemini = Boolean(
    process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
  );
  res.json({
    ok: true,
    geminiConfigured: hasGemini,
    firebaseConfigured: Boolean(firebaseProjectId),
    timestamp: new Date().toISOString(),
  });
});

app.post('/api/voice/interpret', verifyFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
  const body = req.body as Partial<InterpretRequestBody> | undefined;
  if (!body || typeof body.transcript !== 'string') {
    res.status(400).json({ error: 'Transcript is required.' });
    return;
  }

  const transcript = body.transcript.trim().slice(0, 1000);
  if (!transcript) {
    res.status(400).json({ error: 'Please speak or type a command first.' });
    return;
  }

  const preferredLanguage = VALID_LANGS.has(body.preferredLanguage || '')
    ? (body.preferredLanguage as 'en' | 'te' | 'hi')
    : 'en';
  const localDate = /^\d{4}-\d{2}-\d{2}$/.test(body.localDate || '')
    ? (body.localDate as string)
    : new Date().toISOString().slice(0, 10);
  const localTime = /^\d{2}:\d{2}$/.test(body.localTime || '') ? (body.localTime as string) : '09:00';
  const tomorrowDate = addDaysToIso(localDate, 1);
  const yesterdayDate = addDaysToIso(localDate, -1);

  const ctx: BusinessContextSummary = {
    businessName: sanitizeString(body.businessContext?.businessName, 120) || 'Business',
    todaySales: sanitizeNumber(body.businessContext?.todaySales, 0, 1e11),
    yesterdaySales: sanitizeNumber(body.businessContext?.yesterdaySales, 0, 1e11),
    weeklySales: sanitizeNumber(body.businessContext?.weeklySales, 0, 1e11),
    monthlySales: sanitizeNumber(body.businessContext?.monthlySales, 0, 1e11),
    totalCreditOutstanding: sanitizeNumber(body.businessContext?.totalCreditOutstanding, 0, 1e11),
    totalInventoryItems: sanitizeNumber(body.businessContext?.totalInventoryItems, 0, 1e7),
    totalInventoryUnits: sanitizeNumber(body.businessContext?.totalInventoryUnits, 0, 1e9),
    lowStockProducts: Array.isArray(body.businessContext?.lowStockProducts)
      ? body.businessContext.lowStockProducts.slice(0, 20).map((p) => ({
          name: sanitizeString(p?.name, 100),
          quantity: sanitizeNumber(p?.quantity, 0, 1e7),
          unit: sanitizeString(p?.unit, 30) || 'units',
          minStockLevel: sanitizeNumber(p?.minStockLevel, 0, 1e7),
        }))
      : [],
    customers: Array.isArray(body.businessContext?.customers)
      ? body.businessContext.customers.slice(0, 40).map((c) => ({
          name: sanitizeString(c?.name, 100),
          outstandingBalance: sanitizeNumber(c?.outstandingBalance, -1e9, 1e9),
        }))
      : [],
    products: Array.isArray(body.businessContext?.products)
      ? body.businessContext.products.slice(0, 40).map((p) => ({
          name: sanitizeString(p?.name, 100),
          quantity: sanitizeNumber(p?.quantity, 0, 1e7),
          unit: sanitizeString(p?.unit, 30) || 'units',
        }))
      : [],
    bestSellingProducts: Array.isArray(body.businessContext?.bestSellingProducts)
      ? body.businessContext.bestSellingProducts.slice(0, 10).map((b) => ({
          name: sanitizeString(b?.name, 100),
          quantitySold: sanitizeNumber(b?.quantitySold, 0, 1e7),
          revenue: sanitizeNumber(b?.revenue, 0, 1e11),
        }))
      : [],
  };

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'Gemini API key is not configured on the server. Please configure GEMINI_API_KEY in Settings > Secrets.',
    });
    return;
  }

  const languageLabel =
    preferredLanguage === 'te'
      ? 'Telugu (తెలుగు)'
      : preferredLanguage === 'hi'
        ? 'Hindi (हिन्दी)'
        : 'English';

  const systemInstruction = `You are VOICE AGENT, a multilingual AI business assistant for small businesses in India.
You understand Telugu (తెలుగు), Hindi (हिन्दी), English, and mixed-language commands (such as Tenglish like "Today sales 2500 rupees record cheyyi" or Hinglish like "Aaj ki sales 2500 add karo").

Current context:
- Business Name: ${ctx.businessName}
- Today's Date: ${localDate} (Yesterday: ${yesterdayDate}, Tomorrow: ${tomorrowDate}, Current Time: ${localTime})
- User's Preferred Response Language: ${languageLabel} (${preferredLanguage})
- Live Database Snapshot (REAL DATA ONLY - NEVER INVENT NUMBERS):
  * Today's Sales: ₹${ctx.todaySales}
  * Yesterday's Sales: ₹${ctx.yesterdaySales}
  * Weekly Sales (last 7 days): ₹${ctx.weeklySales}
  * Monthly Sales (current month): ₹${ctx.monthlySales}
  * Total Customer Credit Outstanding: ₹${ctx.totalCreditOutstanding}
  * Total Inventory Products: ${ctx.totalInventoryItems} (${ctx.totalInventoryUnits} total units)
  * Low Stock Products: ${JSON.stringify(ctx.lowStockProducts)}
  * Existing Customers: ${JSON.stringify(ctx.customers)}
  * Existing Products: ${JSON.stringify(ctx.products)}
  * Best Selling Products: ${JSON.stringify(ctx.bestSellingProducts)}

Rules:
1. ALWAYS respond in the user's preferred response language (${preferredLanguage}: 'en' = English, 'te' = Telugu script, 'hi' = Devanagari Hindi script). Match natural, polite Indian business language.
2. For mutating actions (record_sale, add_credit, record_repayment, add_stock, remove_stock, create_reminder):
   - Set needsConfirmation = true.
   - Generate a clear confirmationPrompt asking the user to confirm before saving (e.g. in English: "You want to record ₹2,500 as today's sales. Should I save this transaction?" or "Did you mean ₹500 credit for Ramesh?").
3. Clarification rules:
   - If a sale/credit/repayment amount is missing, zero, or genuinely ambiguous (e.g., unclear spoken digits), set intent = "clarification_needed", needsClarification = true, clarificationType = "amount", and ask politely (e.g., "Did you say ₹500 or ₹5,000?").
   - If add_credit or record_repayment is missing a customer name, set intent = "clarification_needed", needsClarification = true, clarificationType = "customer", and ask for the customer's name.
   - If add_stock or remove_stock is missing a product name or quantity, set intent = "clarification_needed", needsClarification = true, clarificationType = "product".
   - If create_reminder does NOT specify a time (e.g. "Remind me to order groceries tomorrow"), set intent = "create_reminder" OR "clarification_needed" with needsClarification = true, clarificationType = "time", date = "${tomorrowDate}", reminderTitle = "Order groceries", and ask what time they want the reminder (e.g. "Sure, I can remind you to order groceries tomorrow. What time should I set the reminder for?").
4. For query_report:
   - Set needsConfirmation = false.
   - Answer using ONLY the exact numbers from the Live Database Snapshot above! Never guess or fabricate numbers.
   - If the user asks about a specific customer's balance, match the closest name from Existing Customers and report their exact outstandingBalance (or state if no customer with that name exists).
   - If the user asks for best-selling products and bestSellingProducts is empty, explain clearly that there is not enough item-level sales data yet.
5. Date parsing:
   - "today" / "ఈరోజు" / "आज" -> "${localDate}"
   - "tomorrow" / "రేపు" / "कल (future)" -> "${tomorrowDate}"
   - "yesterday" / "నిన్న" / "कल (past)" -> "${yesterdayDate}"
6. Match customer names and product names cleanly to Existing Customers / Existing Products when similar (e.g. "రమేష్" or "रमेश" -> "Ramesh" if "Ramesh" is in Existing Customers, otherwise keep clean English/transliterated or user's spelling).
7. Keep spokenReply concise and natural for Text-to-Speech (avoid markdown symbols like ** or #).`;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `User utterance: "${transcript}"`,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            intent: {
              type: Type.STRING,
              description:
                'One of: record_sale, add_credit, record_repayment, add_stock, remove_stock, query_report, create_reminder, clarification_needed, unknown',
            },
            confidence: {
              type: Type.STRING,
              description: 'high, medium, or low',
            },
            needsConfirmation: {
              type: Type.BOOLEAN,
              description: 'True for mutating actions that must be confirmed by user before DB write',
            },
            needsClarification: {
              type: Type.BOOLEAN,
              description: 'True if required details (amount, customer, product, or reminder time) are missing or ambiguous',
            },
            clarificationType: {
              type: Type.STRING,
              description: 'none, amount, customer, product, time, or unrecognized',
            },
            amount: {
              type: Type.NUMBER,
              description: 'Monetary amount in INR (0 if not applicable)',
            },
            customerName: {
              type: Type.STRING,
              description: 'Customer name if applicable, empty string otherwise',
            },
            productName: {
              type: Type.STRING,
              description: 'Product name if applicable, empty string otherwise',
            },
            quantity: {
              type: Type.NUMBER,
              description: 'Item quantity if applicable, 0 otherwise',
            },
            unit: {
              type: Type.STRING,
              description: 'Unit like packets, kg, liters, units (default units)',
            },
            paymentMethod: {
              type: Type.STRING,
              description: 'cash, upi, card, credit, or other',
            },
            date: {
              type: Type.STRING,
              description: 'YYYY-MM-DD date string',
            },
            time: {
              type: Type.STRING,
              description: '24h HH:MM time string for reminders, or empty string if unspecified',
            },
            reminderTitle: {
              type: Type.STRING,
              description: 'Reminder task description if applicable',
            },
            reportMetric: {
              type: Type.STRING,
              description:
                'today_sales, yesterday_sales, weekly_sales, monthly_sales, total_credit, customer_balance, total_inventory, low_stock, best_selling, summary, or none',
            },
            detectedLanguage: {
              type: Type.STRING,
              description: 'en, te, or hi',
            },
            responseLanguage: {
              type: Type.STRING,
              description: 'en, te, or hi',
            },
            confirmationPrompt: {
              type: Type.STRING,
              description: 'Short confirmation question in responseLanguage',
            },
            spokenReply: {
              type: Type.STRING,
              description: 'Natural voice-friendly response in responseLanguage',
            },
            summaryLabel: {
              type: Type.STRING,
              description: 'Concise action summary label',
            },
          },
          required: [
            'intent',
            'confidence',
            'needsConfirmation',
            'needsClarification',
            'clarificationType',
            'amount',
            'customerName',
            'productName',
            'quantity',
            'unit',
            'paymentMethod',
            'date',
            'time',
            'reminderTitle',
            'reportMetric',
            'detectedLanguage',
            'responseLanguage',
            'confirmationPrompt',
            'spokenReply',
            'summaryLabel',
          ],
        },
      },
    });

    const rawText = (response.text || '').trim();
    if (!rawText) {
      res.status(502).json({ error: 'Assistant returned an empty response. Please try again.' });
      return;
    }

    const parsed = JSON.parse(rawText) as Record<string, unknown>;

    const intent = VALID_INTENTS.has(String(parsed.intent))
      ? String(parsed.intent)
      : 'unknown';
    const confidence = ['high', 'medium', 'low'].includes(String(parsed.confidence))
      ? String(parsed.confidence)
      : 'medium';
    const clarificationType = VALID_CLARIFICATIONS.has(String(parsed.clarificationType))
      ? String(parsed.clarificationType)
      : 'none';
    const needsClarification = Boolean(parsed.needsClarification);
    const isMutating = [
      'record_sale',
      'add_credit',
      'record_repayment',
      'add_stock',
      'remove_stock',
      'create_reminder',
    ].includes(intent);

    const validatedResult = {
      intent,
      confidence,
      needsConfirmation: isMutating && !needsClarification ? true : Boolean(parsed.needsConfirmation),
      needsClarification,
      clarificationType,
      amount: sanitizeNumber(parsed.amount, 0, 100000000),
      customerName: sanitizeString(parsed.customerName, 120),
      productName: sanitizeString(parsed.productName, 120),
      quantity: sanitizeNumber(parsed.quantity, 0, 10000000),
      unit: sanitizeString(parsed.unit, 40) || 'units',
      paymentMethod: VALID_PAYMENT_METHODS.has(String(parsed.paymentMethod))
        ? String(parsed.paymentMethod)
        : 'cash',
      date: /^\d{4}-\d{2}-\d{2}$/.test(String(parsed.date || ''))
        ? String(parsed.date)
        : localDate,
      time: /^[0-2]\d:[0-5]\d$/.test(String(parsed.time || '')) ? String(parsed.time) : '',
      reminderTitle: sanitizeString(parsed.reminderTitle, 200),
      reportMetric: VALID_REPORT_METRICS.has(String(parsed.reportMetric))
        ? String(parsed.reportMetric)
        : 'none',
      detectedLanguage: VALID_LANGS.has(String(parsed.detectedLanguage))
        ? String(parsed.detectedLanguage)
        : preferredLanguage,
      responseLanguage: preferredLanguage,
      confirmationPrompt: sanitizeString(parsed.confirmationPrompt, 500),
      spokenReply:
        sanitizeString(parsed.spokenReply, 800) ||
        "Sorry, I couldn't understand. Please try again.",
      summaryLabel: sanitizeString(parsed.summaryLabel, 140),
    };

    // Backend business invariant enforcement
    if (
      (validatedResult.intent === 'record_sale' ||
        validatedResult.intent === 'add_credit' ||
        validatedResult.intent === 'record_repayment') &&
      validatedResult.amount <= 0 &&
      !validatedResult.needsClarification
    ) {
      validatedResult.intent = 'clarification_needed';
      validatedResult.needsClarification = true;
      validatedResult.needsConfirmation = false;
      validatedResult.clarificationType = 'amount';
    }

    if (
      (validatedResult.intent === 'add_credit' || validatedResult.intent === 'record_repayment') &&
      !validatedResult.customerName
    ) {
      validatedResult.intent = 'clarification_needed';
      validatedResult.needsClarification = true;
      validatedResult.needsConfirmation = false;
      validatedResult.clarificationType = 'customer';
    }

    if (
      (validatedResult.intent === 'add_stock' || validatedResult.intent === 'remove_stock') &&
      (!validatedResult.productName || validatedResult.quantity <= 0)
    ) {
      validatedResult.intent = 'clarification_needed';
      validatedResult.needsClarification = true;
      validatedResult.needsConfirmation = false;
      validatedResult.clarificationType = 'product';
    }

    if (validatedResult.intent === 'create_reminder' && !validatedResult.time) {
      validatedResult.needsClarification = true;
      validatedResult.needsConfirmation = false;
      validatedResult.clarificationType = 'time';
    }

    res.json(validatedResult);
  } catch (err) {
    console.error('Gemini interpretation error:', err);
    const message = err instanceof Error ? err.message : 'Failed to process voice command.';
    if (message.includes('PERMISSION_DENIED') || message.includes('API_KEY_INVALID')) {
      res.status(403).json({
        error: 'Gemini API authentication failed. Please check GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }
    if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
      res.status(429).json({
        error: 'Gemini API rate limit reached. Please wait a moment and try again.',
      });
      return;
    }
    res.status(502).json({ error: 'Unable to interpret command right now. Please try again.' });
  }
});

app.post('/api/transactions/validate', verifyFirebaseAuth, (req: AuthenticatedRequest, res: Response) => {
  const body = req.body as Record<string, unknown> | undefined;
  if (!body || typeof body.actionType !== 'string') {
    res.status(400).json({ error: 'Invalid transaction validation payload.' });
    return;
  }

  const actionType = body.actionType;
  const clientRequestId = sanitizeString(body.clientRequestId, 120);
  if (!/^[a-zA-Z0-9_\-]+$/.test(clientRequestId)) {
    res.status(400).json({ error: 'Valid clientRequestId is required.' });
    return;
  }

  if (actionType === 'sale') {
    const amount = sanitizeNumber(body.amount, 0, 100000000);
    const description = sanitizeString(body.description, 300);
    if (amount <= 0 || !description) {
      res.status(400).json({ error: 'Sale amount must be greater than ₹0 and include a description.' });
      return;
    }
    res.json({ valid: true, amount, description });
    return;
  }

  if (actionType === 'credit' || actionType === 'repayment') {
    const amount = sanitizeNumber(body.amount, 0, 100000000);
    const customerName = sanitizeString(body.customerName, 120);
    if (amount <= 0 || !customerName) {
      res.status(400).json({ error: 'Customer name and positive amount are required.' });
      return;
    }
    res.json({ valid: true, amount, customerName });
    return;
  }

  if (actionType === 'inventory') {
    const quantity = sanitizeNumber(body.quantity, 0, 10000000);
    const productName = sanitizeString(body.productName, 120);
    if (quantity <= 0 || !productName) {
      res.status(400).json({ error: 'Product name and positive quantity are required.' });
      return;
    }
    res.json({ valid: true, quantity, productName });
    return;
  }

  if (actionType === 'reminder') {
    const title = sanitizeString(body.title, 200);
    const dueDate = sanitizeString(body.dueDate, 10);
    if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
      res.status(400).json({ error: 'Reminder title and valid date are required.' });
      return;
    }
    res.json({ valid: true, title, dueDate });
    return;
  }

  res.status(400).json({ error: 'Unsupported action type.' });
});

const VALID_VOICE_NAMES = new Set(['Zephyr', 'Kore', 'Puck', 'Charon', 'Fenrir']);

function pcm16ToWavBuffer(pcmData: Buffer, sampleRate = 24000): Buffer {
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcmData.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcmData.length, 40);
  return Buffer.concat([header, pcmData]);
}

app.post('/api/voice/tts', verifyFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
  const body = req.body as { text?: unknown; voiceName?: unknown } | undefined;
  const text = sanitizeString(body?.text, 1000);
  if (!text) {
    res.status(400).json({ error: 'Text is required for speech synthesis.' });
    return;
  }

  const voiceName = VALID_VOICE_NAMES.has(String(body?.voiceName || ''))
    ? String(body?.voiceName)
    : 'Zephyr';

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({ error: 'Gemini API key is not configured on the server.' });
    return;
  }

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3.8-flash-lite-tts',
      contents: [{ parts: [{ text }] }],
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName },
          },
        },
      },
    });

    const parts = response.candidates?.[0]?.content?.parts || [];
    const audioPart = parts.find((p) => p.inlineData?.data);
    const base64Audio = audioPart?.inlineData?.data;
    if (!base64Audio) {
      res.status(502).json({ error: 'TTS model returned no audio.' });
      return;
    }

    const pcmBuffer = Buffer.from(base64Audio, 'base64');
    const wavBuffer = pcm16ToWavBuffer(pcmBuffer, 24000);
    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Cache-Control', 'no-store');
    res.send(wavBuffer);
  } catch (err) {
    console.error('Gemini TTS error:', err instanceof Error ? err.message : err);
    res.status(502).json({ error: 'Speech synthesis failed. Using browser fallback.' });
  }
});

const LIVE_BUSINESS_TOOLS: FunctionDeclaration[] = [
  {
    name: 'get_today_sales',
    description: "Get today's total sales amount in INR, entry count, and recent items sold today.",
  },
  {
    name: 'get_sales_by_date',
    description: 'Get total sales and entries for a specific date or date range (e.g., yesterday or weekly summary).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        date: { type: Type.STRING, description: 'Start date in YYYY-MM-DD format' },
        endDate: { type: Type.STRING, description: 'Optional end date in YYYY-MM-DD format' },
      },
      required: ['date'],
    },
  },
  {
    name: 'record_sale',
    description:
      'Prepare a new sale transaction to record. Requires explicit user confirmation before saving to the database.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        amount: { type: Type.NUMBER, description: 'Sale amount in INR (must be > 0)' },
        description: { type: Type.STRING, description: 'Short description of the sale' },
        productName: { type: Type.STRING, description: 'Optional product name sold' },
        quantity: { type: Type.NUMBER, description: 'Optional quantity sold' },
        paymentMethod: {
          type: Type.STRING,
          description: 'Payment method: cash, upi, card, credit, or other',
        },
        date: { type: Type.STRING, description: 'YYYY-MM-DD sale date (defaults to today)' },
      },
      required: ['amount'],
    },
  },
  {
    name: 'get_customer_balance',
    description: 'Look up a customer credit balance, total credit, and total repaid amount.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        customerName: { type: Type.STRING, description: 'Customer name to search (leave empty for overall credit summary)' },
      },
    },
  },
  {
    name: 'add_customer_credit',
    description:
      'Prepare adding a credit/udhar amount to a customer ledger. Requires user confirmation before saving.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        customerName: { type: Type.STRING, description: 'Customer full or first name' },
        amount: { type: Type.NUMBER, description: 'Credit amount in INR (must be > 0)' },
        note: { type: Type.STRING, description: 'Optional note about the credit' },
        date: { type: Type.STRING, description: 'YYYY-MM-DD date (defaults to today)' },
      },
      required: ['customerName', 'amount'],
    },
  },
  {
    name: 'record_credit_repayment',
    description:
      'Prepare recording a customer repayment against their credit balance. Requires user confirmation before saving.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        customerName: { type: Type.STRING, description: 'Customer name' },
        amount: { type: Type.NUMBER, description: 'Repayment amount in INR (must be > 0)' },
        note: { type: Type.STRING, description: 'Optional repayment note' },
        date: { type: Type.STRING, description: 'YYYY-MM-DD date (defaults to today)' },
      },
      required: ['customerName', 'amount'],
    },
  },
  {
    name: 'get_inventory',
    description: 'Check current inventory products, quantities, and units, optionally filtered by product name.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        search: { type: Type.STRING, description: 'Optional product name filter' },
      },
    },
  },
  {
    name: 'add_inventory_stock',
    description: 'Prepare adding stock quantity for a product. Requires user confirmation before saving.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        productName: { type: Type.STRING, description: 'Product name' },
        quantity: { type: Type.NUMBER, description: 'Positive quantity to add' },
        unit: { type: Type.STRING, description: 'Unit such as packets, kg, bottles, units' },
        note: { type: Type.STRING, description: 'Optional stock note' },
      },
      required: ['productName', 'quantity'],
    },
  },
  {
    name: 'update_inventory',
    description:
      'Prepare adding, removing, or setting stock quantity for a product. Requires user confirmation before saving.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        productName: { type: Type.STRING, description: 'Product name' },
        action: { type: Type.STRING, description: 'add, remove, or set' },
        quantity: { type: Type.NUMBER, description: 'Quantity amount' },
        unit: { type: Type.STRING, description: 'Unit such as packets, kg, bottles, units' },
        note: { type: Type.STRING, description: 'Optional stock update note' },
      },
      required: ['productName', 'action', 'quantity'],
    },
  },
  {
    name: 'get_low_stock_products',
    description: 'Get products that are currently at or below their minimum stock threshold.',
  },
  {
    name: 'create_reminder',
    description:
      'Prepare creating a business reminder. Both dueDate and dueTime (24h HH:MM) must be known; ask user for time if missing. Requires user confirmation before saving.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Reminder task title' },
        dueDate: { type: Type.STRING, description: 'YYYY-MM-DD date' },
        dueTime: { type: Type.STRING, description: '24-hour HH:MM time (e.g. 09:00 or 17:30)' },
      },
      required: ['title', 'dueDate'],
    },
  },
  {
    name: 'get_reminders',
    description: 'Get pending or completed business reminders.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        status: { type: Type.STRING, description: 'pending, completed, or all' },
      },
    },
  },
  {
    name: 'confirm_pending_action',
    description:
      'Execute the currently pending transaction ONLY AFTER the summary was read to the user and the user explicitly said yes, confirm, save, అవును, or हाँ.',
  },
  {
    name: 'cancel_pending_action',
    description:
      'Cancel the currently pending transaction when the user explicitly declines, says no, cancel, వద్దు, or नहीं.',
  },
];

const READ_ONLY_LIVE_TOOLS = new Set([
  'get_today_sales',
  'get_sales_by_date',
  'get_customer_balance',
  'get_inventory',
  'get_low_stock_products',
  'get_reminders',
]);

const MUTATING_LIVE_TOOLS = new Set([
  'record_sale',
  'add_customer_credit',
  'record_credit_repayment',
  'add_inventory_stock',
  'update_inventory',
  'create_reminder',
]);

function makeServerRequestId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function buildLiveSystemInstruction(params: {
  businessName: string;
  preferredLanguage: 'en' | 'te' | 'hi';
  localDate: string;
  localTime: string;
}): string {
  const tomorrow = addDaysToIso(params.localDate, 1);
  const yesterday = addDaysToIso(params.localDate, -1);
  const langName =
    params.preferredLanguage === 'te'
      ? 'Telugu (తెలుగు)'
      : params.preferredLanguage === 'hi'
        ? 'Hindi (हिन्दी)'
        : 'English';

  return `You are VOICE AGENT, a warm, natural, real-time multilingual AI business assistant for "${params.businessName}" in India.
You understand Telugu, Hindi, English, and natural mixed-language speech (Telugu-English / Tenglish and Hindi-English / Hinglish).

Current date & time context:
- Today's date: ${params.localDate}
- Yesterday: ${yesterday}
- Tomorrow: ${tomorrow}
- Current local time: ${params.localTime}
- User's preferred fallback language: ${langName} (${params.preferredLanguage})

Strict operating rules:
1. Natural two-way voice conversation:
   - Engage in natural human conversation! If the user greets you ("Hello, how are you?", "నమస్కారం", "नमस्ते"), respond warmly and naturally without forcing a business command.
   - Match the language the user speaks!
     * If they speak Telugu (or mixed Telugu-English like "Ee roju sales entha?" or "Ramesh ki 500 rupees credit add cheyyi"), understand them accurately and speak back in clear, natural Telugu (unless they ask in English).
     * If they speak Hindi (or Hinglish), understand them accurately and speak back in clear, natural Hindi.
     * If they speak English, speak back in clear, natural English.
     * Never force English responses when the user speaks Telugu or Hindi.
   - Keep spoken replies concise, warm, well-paced, and easy to hear (never read markdown symbols, bullet lists, or raw JSON aloud).
2. Real data only:
   - NEVER invent or guess numbers, sales totals, customer balances, inventory counts, or reminders.
   - ALWAYS call the appropriate read tool (get_today_sales, get_sales_by_date, get_customer_balance, get_inventory, get_low_stock_products, get_reminders) to retrieve real database values first.
   - Remember conversational context across follow-up turns (e.g., if the user asks "Tell me today's sales" and then asks "What about yesterday?", call get_sales_by_date for ${yesterday}).
3. Confirmation before saving:
   - Whenever the user asks to record a sale, add customer credit, record repayment, add/update inventory, or create a reminder, call the corresponding mutating tool.
   - Mutating tools return status "awaiting_user_confirmation" with a summary—they do NOT save immediately!
   - Read the exact amount, customer/product, and action back clearly in the user's language and ask if you should save it.
   - ONLY when the user explicitly confirms (e.g., "yes", "confirm", "save it", "అవును", "సేవ్ చేయి", "हाँ", "करो"), call confirm_pending_action and speak the verified database result.
   - If the user declines or says no/cancel, call cancel_pending_action and confirm nothing was saved.
4. Clarification rules:
   - If an amount is unclear, zero, or missing, ask politely for the exact amount.
   - If customer credit or repayment is missing a customer name, ask for the customer name.
   - If inventory update is missing product name or quantity, ask for it.
   - If a reminder does not include a time, ask what time they want the reminder before calling create_reminder.`;
}

function sendWsJson(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === ws.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
  if (err && typeof err === 'object' && 'type' in err && (err as { type?: string }).type === 'entity.parse.failed') {
    res.status(400).json({ error: 'Invalid JSON request body.' });
    return;
  }
  next(err);
});

app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

async function startServer() {
  const port = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';
  const httpServer = http.createServer(app);

  // Authenticated Gemini Live WebSocket bridge on /api/live
  const liveWss = new WebSocketServer({
    noServer: true,
    maxPayload: 1024 * 1024,
  });

  liveWss.on('connection', (ws: WebSocket) => {
    let initialized = false;
    let closed = false;
    let liveSession: Awaited<ReturnType<GoogleGenAI['live']['connect']>> | null = null;
    const pendingClientToolResolvers = new Map<
      string,
      { resolve: (val: Record<string, unknown>) => void; timer: ReturnType<typeof setTimeout> }
    >();
    let activePendingConfirmation: {
      clientRequestId: string;
      name: string;
      args: Record<string, unknown>;
    } | null = null;

    const cleanup = () => {
      if (closed) return;
      closed = true;
      for (const [, pending] of pendingClientToolResolvers) {
        clearTimeout(pending.timer);
        pending.resolve({ ok: false, error: 'Connection closed before tool completed.' });
      }
      pendingClientToolResolvers.clear();
      if (liveSession) {
        try {
          liveSession.close();
        } catch {
          // Ignore close errors
        }
        liveSession = null;
      }
    };

    const authTimeout = setTimeout(() => {
      if (!initialized) {
        sendWsJson(ws, { type: 'error', code: 'AUTH_TIMEOUT', message: 'Voice session authentication timed out.' });
        ws.close(1008, 'Authentication timeout');
        cleanup();
      }
    }, 10000);

    const pingInterval = setInterval(() => {
      if (ws.readyState === ws.OPEN) {
        ws.ping();
      }
    }, 25000);

    const requestClientToolExecution = (
      callId: string,
      payload: Record<string, unknown>,
      timeoutMs = 10000
    ): Promise<Record<string, unknown>> => {
      return new Promise((resolve) => {
        if (closed || ws.readyState !== ws.OPEN) {
          resolve({ ok: false, error: 'Client session disconnected.' });
          return;
        }
        const timer = setTimeout(() => {
          pendingClientToolResolvers.delete(callId);
          resolve({ ok: false, error: 'Timed out waiting for business ledger response.' });
        }, timeoutMs);
        pendingClientToolResolvers.set(callId, { resolve, timer });
        sendWsJson(ws, payload);
      });
    };

    ws.on('close', () => {
      clearTimeout(authTimeout);
      clearInterval(pingInterval);
      cleanup();
    });

    ws.on('error', () => {
      clearTimeout(authTimeout);
      clearInterval(pingInterval);
      cleanup();
    });

    ws.on('message', async (rawData) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawData.toString('utf8')) as Record<string, unknown>;
      } catch {
        return;
      }

      const msgType = typeof msg.type === 'string' ? msg.type : '';

      if (!initialized) {
        if (msgType !== 'init') {
          sendWsJson(ws, { type: 'error', code: 'EXPECTED_INIT', message: 'Expected session initialization message.' });
          ws.close(1008, 'Expected init');
          return;
        }

        clearTimeout(authTimeout);
        const token = typeof msg.token === 'string' ? msg.token.trim() : '';
        try {
          await verifyFirebaseJwt(token);
        } catch {
          sendWsJson(ws, { type: 'error', code: 'UNAUTHORIZED', message: 'Authentication required. Please sign in again.' });
          ws.close(1008, 'Unauthorized');
          return;
        }

        const hasApiKey = Boolean(
          process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
        );
        if (!hasApiKey) {
          sendWsJson(ws, {
            type: 'error',
            code: 'GEMINI_NOT_CONFIGURED',
            message: 'Gemini API key is not configured on the server.',
          });
          ws.close(1011, 'Gemini not configured');
          return;
        }

        const preferredLanguage = VALID_LANGS.has(String(msg.preferredLanguage || ''))
          ? (String(msg.preferredLanguage) as 'en' | 'te' | 'hi')
          : 'en';
        const voiceName = VALID_VOICE_NAMES.has(String(msg.voiceName || ''))
          ? String(msg.voiceName)
          : 'Zephyr';
        const localDate = /^\d{4}-\d{2}-\d{2}$/.test(String(msg.localDate || ''))
          ? String(msg.localDate)
          : new Date().toISOString().slice(0, 10);
        const localTime = /^\d{2}:\d{2}$/.test(String(msg.localTime || ''))
          ? String(msg.localTime)
          : '09:00';
        const businessName = sanitizeString(msg.businessName, 120) || 'My Business';

        initialized = true;

        const connectForApiVersion = async (apiVersion: 'v1beta' | 'v1alpha') => {
          const liveAi = getGeminiClient(apiVersion);
          if (!liveAi) {
            throw new Error('Gemini API key is not configured.');
          }
          let sessionEstablished = false;
          const session = await liveAi.live.connect({
            model: 'gemini-3.8-live',
            config: {
              responseModalities: [Modality.AUDIO],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName },
                },
              },
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              tools: [{ functionDeclarations: LIVE_BUSINESS_TOOLS }],
              systemInstruction: buildLiveSystemInstruction({
                businessName,
                preferredLanguage,
                localDate,
                localTime,
              }),
            },
            callbacks: {
              onmessage: (message: LiveServerMessage) => {
                if (closed) return;

                if (message.serverContent?.interrupted) {
                  sendWsJson(ws, { type: 'interrupted' });
                }

                const inputT = message.serverContent?.inputTranscription;
                if (inputT && (inputT.text || inputT.finished)) {
                  sendWsJson(ws, {
                    type: 'input_transcription',
                    text: inputT.text || '',
                    finished: Boolean(inputT.finished),
                  });
                }

                const outputT = message.serverContent?.outputTranscription;
                if (outputT && (outputT.text || outputT.finished)) {
                  sendWsJson(ws, {
                    type: 'output_transcription',
                    text: outputT.text || '',
                    finished: Boolean(outputT.finished),
                  });
                }

                const parts = message.serverContent?.modelTurn?.parts;
                if (Array.isArray(parts)) {
                  for (const part of parts) {
                    if (part.inlineData?.data) {
                      sendWsJson(ws, {
                        type: 'audio',
                        data: part.inlineData.data,
                        mimeType: part.inlineData.mimeType || 'audio/pcm;rate=24000',
                      });
                    }
                  }
                }

                if (message.serverContent?.turnComplete) {
                  sendWsJson(ws, { type: 'turn_complete' });
                }

                const calls = message.toolCall?.functionCalls;
                if (Array.isArray(calls) && calls.length > 0) {
                  void (async () => {
                    const functionResponses: Array<{
                      id?: string;
                      name?: string;
                      response: Record<string, unknown>;
                    }> = [];

                    for (const call of calls) {
                      const callId = call.id || makeServerRequestId('call');
                      const name = call.name || '';
                      const args = (call.args || {}) as Record<string, unknown>;

                      if (READ_ONLY_LIVE_TOOLS.has(name)) {
                        const result = await requestClientToolExecution(callId, {
                          type: 'tool_call',
                          callId,
                          name,
                          args,
                        });
                        functionResponses.push({ id: call.id, name, response: { result } });
                        continue;
                      }

                      if (MUTATING_LIVE_TOOLS.has(name)) {
                        const validation = validateMutatingToolArgs(name, args, localDate);
                        if (!validation.ok) {
                          functionResponses.push({
                            id: call.id,
                            name,
                            response: {
                              result: {
                                ok: false,
                                needsClarification: true,
                                error: validation.error,
                              },
                            },
                          });
                          continue;
                        }

                        const clientRequestId = makeServerRequestId('vreq');
                        activePendingConfirmation = {
                          clientRequestId,
                          name,
                          args: validation.normalizedArgs,
                        };
                        sendWsJson(ws, {
                          type: 'pending_confirmation',
                          callId,
                          clientRequestId,
                          name,
                          args: validation.normalizedArgs,
                          summary: validation.summary,
                        });
                        functionResponses.push({
                          id: call.id,
                          name,
                          response: {
                            result: {
                              status: 'awaiting_user_confirmation',
                              clientRequestId,
                              summary: validation.summary,
                              instruction:
                                'Read this transaction summary clearly to the user and ask them to confirm before saving.',
                            },
                          },
                        });
                        continue;
                      }

                      if (name === 'confirm_pending_action') {
                        if (!activePendingConfirmation) {
                          functionResponses.push({
                            id: call.id,
                            name,
                            response: {
                              result: {
                                ok: false,
                                error: 'There is no pending transaction awaiting confirmation right now.',
                              },
                            },
                          });
                          continue;
                        }
                        const pendingSnapshot = activePendingConfirmation;
                        const result = await requestClientToolExecution(
                          callId,
                          {
                            type: 'execute_pending_confirmation',
                            callId,
                            clientRequestId: pendingSnapshot.clientRequestId,
                            name: pendingSnapshot.name,
                            args: pendingSnapshot.args,
                          },
                          15000
                        );
                        if (result.saved || result.duplicate) {
                          activePendingConfirmation = null;
                        }
                        functionResponses.push({ id: call.id, name, response: { result } });
                        continue;
                      }

                      if (name === 'cancel_pending_action') {
                        activePendingConfirmation = null;
                        const result = await requestClientToolExecution(callId, {
                          type: 'cancel_pending_confirmation',
                          callId,
                        });
                        functionResponses.push({ id: call.id, name, response: { result } });
                        continue;
                      }

                      functionResponses.push({
                        id: call.id,
                        name,
                        response: { result: { ok: false, error: `Unknown tool: ${name}` } },
                      });
                    }

                    if (liveSession && !closed && functionResponses.length > 0) {
                      liveSession.sendToolResponse({ functionResponses });
                    }
                  })();
                }
              },
              onerror: (e: { message?: string }) => {
                if (!sessionEstablished || closed) return;
                console.error('Gemini Live session error:', e?.message || e);
                sendWsJson(ws, {
                  type: 'error',
                  code: 'LIVE_SESSION_ERROR',
                  message: 'Live voice session encountered a connection error. Reconnecting...',
                });
              },
              onclose: (e: { code?: number; reason?: string }) => {
                if (!sessionEstablished || closed) return;
                sendWsJson(ws, {
                  type: 'session_closed',
                  code: e?.code || 1000,
                  reason: e?.reason || 'Live session closed',
                });
              },
            },
          });
          sessionEstablished = true;
          return session;
        };

        try {
          let connectedVersion: 'v1beta' | 'v1alpha' = 'v1beta';
          try {
            liveSession = await connectForApiVersion('v1beta');
          } catch (firstErr) {
            const firstMsg = firstErr instanceof Error ? firstErr.message : String(firstErr);
            if (!closed && (firstMsg.includes('404') || firstMsg.includes('not found'))) {
              console.warn('Gemini Live v1beta returned 404; retrying with v1alpha...');
              connectedVersion = 'v1alpha';
              liveSession = await connectForApiVersion('v1alpha');
            } else {
              throw firstErr;
            }
          }

          if (closed || ws.readyState !== ws.OPEN) {
            try {
              liveSession?.close();
            } catch {
              // Ignore
            }
            liveSession = null;
            return;
          }

          sendWsJson(ws, {
            type: 'ready',
            voiceName,
            model: 'gemini-3.8-live',
            apiVersion: connectedVersion,
          });
        } catch (err) {
          console.error('Failed to open Gemini Live session:', err);
          sendWsJson(ws, {
            type: 'error',
            code: 'LIVE_CONNECT_FAILED',
            message: 'Unable to start real-time Gemini Live voice session right now. You can type commands below.',
          });
          ws.close(1011, 'Live connect failed');
          cleanup();
        }
        return;
      }

      if (!liveSession || closed) return;

      if (msgType === 'audio' && typeof msg.data === 'string' && msg.data.length > 0) {
        try {
          liveSession.sendRealtimeInput({
            audio: {
              data: msg.data,
              mimeType: 'audio/pcm;rate=16000',
            },
          });
        } catch (err) {
          console.error('sendRealtimeInput error:', err);
        }
        return;
      }

      if (msgType === 'audio_stream_end') {
        try {
          liveSession.sendRealtimeInput({ audioStreamEnd: true });
        } catch {
          // Non-fatal
        }
        return;
      }

      if (msgType === 'text' && typeof msg.text === 'string' && msg.text.trim()) {
        try {
          liveSession.sendClientContent({
            turns: [{ role: 'user', parts: [{ text: msg.text.trim().slice(0, 1000) }] }],
            turnComplete: true,
          });
        } catch (err) {
          console.error('sendClientContent error:', err);
        }
        return;
      }

      if (msgType === 'client_notice' && typeof msg.text === 'string' && msg.text.trim()) {
        activePendingConfirmation = null;
        try {
          liveSession.sendClientContent({
            turns: [{ role: 'user', parts: [{ text: msg.text.trim().slice(0, 500) }] }],
            turnComplete: false,
          });
        } catch {
          // Non-fatal
        }
        return;
      }

      if (msgType === 'tool_result' && typeof msg.callId === 'string') {
        const resolver = pendingClientToolResolvers.get(msg.callId);
        if (resolver) {
          clearTimeout(resolver.timer);
          pendingClientToolResolvers.delete(msg.callId);
          const resultObj =
            msg.result && typeof msg.result === 'object'
              ? (msg.result as Record<string, unknown>)
              : { ok: true };
          resolver.resolve(resultObj);
        }
      }
    });
  });

  httpServer.on('upgrade', (req, socket, head) => {
    try {
      const pathname = new URL(req.url || '/', 'http://localhost').pathname;
      if (pathname === '/api/live') {
        liveWss.handleUpgrade(req, socket, head, (ws) => {
          liveWss.emit('connection', ws, req);
        });
      }
    } catch {
      socket.destroy();
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`VOICE AGENT server running on http://0.0.0.0:${port}`);
  });
}

function validateMutatingToolArgs(
  name: string,
  args: Record<string, unknown>,
  localDate: string
):
  | { ok: true; normalizedArgs: Record<string, unknown>; summary: string }
  | { ok: false; error: string } {
  if (name === 'record_sale') {
    const amount = sanitizeNumber(args.amount, 0, 100000000);
    if (amount <= 0) {
      return { ok: false, error: 'Sale amount is missing or unclear. Ask the user for the exact amount in rupees.' };
    }
    const productName = sanitizeString(args.productName, 120);
    const quantity = sanitizeNumber(args.quantity, 0, 10000000);
    const description =
      sanitizeString(args.description, 300) ||
      (productName ? `Sale of ${productName}` : 'Voice recorded sale');
    const paymentMethod = VALID_PAYMENT_METHODS.has(String(args.paymentMethod || ''))
      ? String(args.paymentMethod)
      : 'cash';
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(args.date || '')) ? String(args.date) : localDate;
    return {
      ok: true,
      normalizedArgs: { amount, description, productName, quantity, paymentMethod, date },
      summary: `Record sale of ₹${amount.toLocaleString('en-IN')} (${description}, ${paymentMethod}) on ${date}`,
    };
  }

  if (name === 'add_customer_credit' || name === 'record_credit_repayment') {
    const customerName = sanitizeString(args.customerName, 120);
    const amount = sanitizeNumber(args.amount, 0, 100000000);
    if (!customerName) {
      return { ok: false, error: 'Customer name is missing. Ask the user which customer this is for.' };
    }
    if (amount <= 0) {
      return { ok: false, error: 'Amount is missing or unclear. Ask the user for the exact amount in rupees.' };
    }
    const note = sanitizeString(args.note, 300);
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(args.date || '')) ? String(args.date) : localDate;
    const isCredit = name === 'add_customer_credit';
    return {
      ok: true,
      normalizedArgs: { customerName, amount, note, date },
      summary: isCredit
        ? `Add ₹${amount.toLocaleString('en-IN')} credit to ${customerName}'s ledger`
        : `Record ₹${amount.toLocaleString('en-IN')} repayment from ${customerName}`,
    };
  }

  if (name === 'add_inventory_stock' || name === 'update_inventory') {
    const productName = sanitizeString(args.productName, 120);
    const quantity = sanitizeNumber(args.quantity, 0, 10000000);
    const actionRaw = name === 'add_inventory_stock' ? 'add' : String(args.action || 'add').toLowerCase();
    const action = ['add', 'remove', 'set'].includes(actionRaw) ? actionRaw : 'add';
    const unit = sanitizeString(args.unit, 40) || 'units';
    const note = sanitizeString(args.note, 300);

    if (!productName) {
      return { ok: false, error: 'Product name is missing. Ask the user which product to update.' };
    }
    if (quantity <= 0 && action !== 'set') {
      return { ok: false, error: 'Quantity must be greater than zero. Ask the user for the quantity.' };
    }

    return {
      ok: true,
      normalizedArgs: { productName, action, quantity, unit, note },
      summary:
        action === 'remove'
          ? `Remove ${quantity} ${unit} of ${productName} from inventory`
          : action === 'set'
            ? `Set ${productName} stock to ${quantity} ${unit}`
            : `Add ${quantity} ${unit} of ${productName} to inventory`,
    };
  }

  if (name === 'create_reminder') {
    const title = sanitizeString(args.title, 200);
    const dueDate = /^\d{4}-\d{2}-\d{2}$/.test(String(args.dueDate || '')) ? String(args.dueDate) : localDate;
    const dueTime = /^[0-2]\d:[0-5]\d$/.test(String(args.dueTime || '')) ? String(args.dueTime) : '';
    if (!title) {
      return { ok: false, error: 'Reminder task title is missing. Ask what the reminder is for.' };
    }
    if (!dueTime) {
      return {
        ok: false,
        error: `Reminder time is missing for "${title}" on ${dueDate}. Ask the user what time to set it for.`,
      };
    }
    return {
      ok: true,
      normalizedArgs: { title, dueDate, dueTime },
      summary: `Create reminder "${title}" on ${dueDate} at ${dueTime}`,
    };
  }

  return { ok: false, error: 'Unsupported action.' };
}

startServer().catch((err) => {
  console.error('Failed to start VOICE AGENT server:', err);
  process.exit(1);
});
