import 'dotenv/config';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { GoogleGenAI, Type } from '@google/genai';
import { createRemoteJWKSet, jwtVerify } from 'jose';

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
  if (!token || token.length > 8192) {
    res.status(401).json({ error: 'Invalid authentication token.' });
    return;
  }

  if (!firebaseProjectId) {
    res.status(500).json({ error: 'Firebase project configuration is missing on server.' });
    return;
  }

  try {
    const { payload } = await jwtVerify(token, FIREBASE_JWKS, {
      issuer: `https://securetoken.google.com/${firebaseProjectId}`,
      audience: firebaseProjectId,
    });

    const uid = typeof payload.sub === 'string' ? payload.sub : '';
    const email = typeof payload.email === 'string' ? payload.email : undefined;
    const emailVerified = payload.email_verified === true;

    if (!uid) {
      res.status(401).json({ error: 'Invalid user token subject.' });
      return;
    }

    if (!emailVerified) {
      res.status(403).json({ error: 'Verified email account is required.' });
      return;
    }

    req.user = { uid, email, emailVerified };
    next();
  } catch (err) {
    console.error('Token verification error:', err instanceof Error ? err.message : err);
    res.status(401).json({ error: 'Session expired or invalid token. Please sign in again.' });
  }
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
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

startServer().catch((err) => {
  console.error('Failed to start VOICE AGENT server:', err);
  process.exit(1);
});
