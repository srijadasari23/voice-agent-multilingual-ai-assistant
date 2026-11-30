import { useCallback, useEffect, useRef, useState } from 'react';
import { auth } from '../lib/firebase';
import {
  adjustInventoryStock,
  clearBusinessConversationLogs,
  createReminderRecord,
  logConversationEntry,
  makeSafeId,
  recordCustomerCreditTransaction,
  recordSale,
  updateConversationEntryStatus,
} from '../lib/firestoreService';
import { getTodayIsoDate, VOICE_MESSAGES } from '../lib/translations';
import type {
  Business,
  ClarificationType,
  Customer,
  GeminiVoiceName,
  Language,
  ParsedVoiceIntent,
  PaymentMethod,
  PendingVoiceConfirmation,
  Product,
  Reminder,
  Sale,
  VoiceIntentType,
  VoiceState,
} from '../types/business';
import {
  useVoiceEngine,
  type LiveExecutePendingPayload,
  type LivePendingConfirmationPayload,
  type LiveToolCallPayload,
} from './useVoiceEngine';
import { useToast } from '../components/ToastProvider';

interface BusinessSnapshotContext {
  todaySales: number;
  yesterdaySales: number;
  weeklySales: number;
  monthlySales: number;
  totalCreditOutstanding: number;
  totalInventoryItems: number;
  totalInventoryUnits: number;
  lowStockProducts: Array<{ name: string; quantity: number; unit: string; minStockLevel: number }>;
  bestSellingProducts: Array<{ name: string; quantitySold: number; revenue: number }>;
}

const VOICE_NAME_KEY = 'voice_agent_speaker_voice';
const VOICE_VOLUME_KEY = 'voice_agent_speaker_volume';

function loadSavedVoiceName(): GeminiVoiceName {
  if (typeof window === 'undefined') return 'Zephyr';
  const saved = window.localStorage.getItem(VOICE_NAME_KEY);
  if (saved === 'Zephyr' || saved === 'Kore' || saved === 'Puck' || saved === 'Charon' || saved === 'Fenrir') {
    return saved;
  }
  return 'Zephyr';
}

function loadSavedVolume(): number {
  if (typeof window === 'undefined') return 0.9;
  const raw = Number(window.localStorage.getItem(VOICE_VOLUME_KEY));
  return Number.isFinite(raw) ? Math.max(0, Math.min(1, raw)) : 0.9;
}

function mapToolNameToIntent(toolName: string, args: Record<string, unknown>): VoiceIntentType {
  if (toolName === 'record_sale') return 'record_sale';
  if (toolName === 'add_customer_credit') return 'add_credit';
  if (toolName === 'record_credit_repayment') return 'record_repayment';
  if (toolName === 'add_inventory_stock') return 'add_stock';
  if (toolName === 'update_inventory') {
    return String(args.action || 'add').toLowerCase() === 'remove' ? 'remove_stock' : 'add_stock';
  }
  if (toolName === 'create_reminder') return 'create_reminder';
  return 'unknown';
}

export function useVoiceAssistant(params: {
  business: Business | null;
  language: Language;
  voiceEnabled: boolean;
  sales: Sale[];
  customers: Customer[];
  products: Product[];
  reminders: Reminder[];
  snapshotContext: BusinessSnapshotContext;
}) {
  const { business, language, voiceEnabled, sales, customers, products, reminders, snapshotContext } =
    params;
  const { showToast } = useToast();

  const [voiceState, setVoiceState] = useState<VoiceState>('IDLE');
  const [assistantReply, setAssistantReply] = useState<string>('');
  const [liveUserTranscript, setLiveUserTranscript] = useState<string>('');
  const [voiceName, setVoiceNameState] = useState<GeminiVoiceName>(loadSavedVoiceName);
  const [volume, setVolumeState] = useState<number>(loadSavedVolume);
  const [pendingConfirmation, setPendingConfirmation] =
    useState<PendingVoiceConfirmation | null>(null);
  const [pendingReminderDraft, setPendingReminderDraft] = useState<{
    title: string;
    date: string;
  } | null>(null);
  const [pendingClarificationContext, setPendingClarificationContext] = useState<{
    originalTranscript: string;
    clarificationType: ClarificationType;
    assistantQuestion: string;
  } | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Refs to keep live callbacks fresh without recreating WebSocket handlers
  const executingRef = useRef(false);
  const recentCommandRef = useRef<{ text: string; at: number }>({ text: '', at: 0 });
  const liveDataRef = useRef({
    business,
    language,
    sales,
    customers,
    products,
    reminders,
    snapshotContext,
    pendingConfirmation,
  });
  liveDataRef.current = {
    business,
    language,
    sales,
    customers,
    products,
    reminders,
    snapshotContext,
    pendingConfirmation,
  };

  const liveInputBufferRef = useRef('');
  const liveOutputBufferRef = useRef('');
  const interruptedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isInterruptedFlash, setIsInterruptedFlash] = useState(false);

  const setVoiceName = useCallback((next: GeminiVoiceName) => {
    setVoiceNameState(next);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(VOICE_NAME_KEY, next);
    }
  }, []);

  const setVolume = useCallback((next: number) => {
    const clamped = Math.max(0, Math.min(1, next));
    setVolumeState(clamped);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(VOICE_VOLUME_KEY, String(clamped));
    }
  }, []);

  // Executes any confirmed write operation (shared by UI Confirm button AND Live voice "Yes")
  const executeConfirmedWrite = useCallback(
    async (
      pending: PendingVoiceConfirmation,
      overrideTime?: string
    ): Promise<{ saved: boolean; duplicate: boolean; message: string }> => {
      const currentBusiness = liveDataRef.current.business;
      const currentLang = liveDataRef.current.language;
      const currentCustomers = liveDataRef.current.customers;
      const currentProducts = liveDataRef.current.products;

      if (!currentBusiness) {
        return { saved: false, duplicate: false, message: 'No active business selected.' };
      }
      if (executingRef.current) {
        return { saved: false, duplicate: false, message: 'Transaction is already being saved.' };
      }

      executingRef.current = true;
      setVoiceState('EXECUTING');
      setErrorMessage(null);

      const { parsed, clientRequestId, assistantLogId } = pending;
      const msgs = VOICE_MESSAGES[currentLang];

      try {
        if (auth.currentUser) {
          const idToken = await auth.currentUser.getIdToken();
          let validationPayload: Record<string, unknown> | null = null;
          if (parsed.intent === 'record_sale') {
            validationPayload = {
              actionType: 'sale',
              clientRequestId,
              amount: parsed.amount,
              description: parsed.summaryLabel || parsed.productName || 'Voice recorded sale',
            };
          } else if (parsed.intent === 'add_credit' || parsed.intent === 'record_repayment') {
            validationPayload = {
              actionType: parsed.intent === 'add_credit' ? 'credit' : 'repayment',
              clientRequestId,
              amount: parsed.amount,
              customerName: parsed.customerName,
            };
          } else if (parsed.intent === 'add_stock' || parsed.intent === 'remove_stock') {
            validationPayload = {
              actionType: 'inventory',
              clientRequestId,
              quantity: parsed.quantity,
              productName: parsed.productName,
            };
          } else if (parsed.intent === 'create_reminder') {
            validationPayload = {
              actionType: 'reminder',
              clientRequestId,
              title: parsed.reminderTitle || parsed.summaryLabel || 'Business reminder',
              dueDate: parsed.date || getTodayIsoDate(),
            };
          }

          if (validationPayload) {
            const valResp = await fetch('/api/transactions/validate', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${idToken}`,
              },
              body: JSON.stringify(validationPayload),
            });
            if (!valResp.ok) {
              const errData = (await valResp.json().catch(() => ({}))) as { error?: string };
              throw new Error(errData.error || 'Transaction validation failed.');
            }
          }
        }

        let successSpeech = '';

        if (parsed.intent === 'record_sale') {
          const res = await recordSale({
            businessId: currentBusiness.id,
            amount: parsed.amount,
            description: parsed.summaryLabel || parsed.productName || 'Voice recorded sale',
            productName: parsed.productName,
            quantity: parsed.quantity,
            paymentMethod: parsed.paymentMethod,
            saleDate: parsed.date || getTodayIsoDate(),
            source: 'voice',
            clientRequestId,
          });
          if (res.duplicate) {
            showToast(msgs.duplicateBlocked, 'info');
            setPendingConfirmation(null);
            setVoiceState('IDLE');
            return { saved: false, duplicate: true, message: msgs.duplicateBlocked };
          }
          successSpeech = msgs.saleSaved(parsed.amount);
        } else if (parsed.intent === 'add_credit' || parsed.intent === 'record_repayment') {
          const txType = parsed.intent === 'add_credit' ? 'credit' : 'repayment';
          const res = await recordCustomerCreditTransaction({
            businessId: currentBusiness.id,
            customerName: parsed.customerName,
            type: txType,
            amount: parsed.amount,
            note: parsed.summaryLabel || `Voice ${txType}`,
            transactionDate: parsed.date || getTodayIsoDate(),
            source: 'voice',
            clientRequestId,
            existingCustomers: currentCustomers,
          });
          if (res.duplicate) {
            showToast(msgs.duplicateBlocked, 'info');
            setPendingConfirmation(null);
            setVoiceState('IDLE');
            return { saved: false, duplicate: true, message: msgs.duplicateBlocked };
          }
          successSpeech =
            txType === 'credit'
              ? msgs.creditSaved(parsed.amount, parsed.customerName)
              : msgs.repaymentSaved(parsed.amount, parsed.customerName);
        } else if (parsed.intent === 'add_stock' || parsed.intent === 'remove_stock') {
          const stockType = parsed.intent === 'add_stock' ? 'add' : 'remove';
          const res = await adjustInventoryStock({
            businessId: currentBusiness.id,
            productName: parsed.productName,
            type: stockType,
            quantity: parsed.quantity,
            unit: parsed.unit,
            note: parsed.summaryLabel || `Voice stock ${stockType}`,
            source: 'voice',
            clientRequestId,
            existingProducts: currentProducts,
          });
          if (res.duplicate) {
            showToast(msgs.duplicateBlocked, 'info');
            setPendingConfirmation(null);
            setVoiceState('IDLE');
            return { saved: false, duplicate: true, message: msgs.duplicateBlocked };
          }
          successSpeech =
            stockType === 'add'
              ? msgs.stockAdded(parsed.quantity, parsed.unit, parsed.productName)
              : msgs.stockRemoved(parsed.quantity, parsed.unit, parsed.productName);
        } else if (parsed.intent === 'create_reminder') {
          const finalTime = overrideTime || parsed.time || '09:00';
          const res = await createReminderRecord({
            businessId: currentBusiness.id,
            title: parsed.reminderTitle || parsed.summaryLabel || 'Business reminder',
            dueDate: parsed.date || getTodayIsoDate(),
            dueTime: finalTime,
            source: 'voice',
            clientRequestId,
          });
          if (res.duplicate) {
            showToast(msgs.duplicateBlocked, 'info');
            setPendingConfirmation(null);
            setVoiceState('IDLE');
            return { saved: false, duplicate: true, message: msgs.duplicateBlocked };
          }
          successSpeech = msgs.reminderSaved(
            parsed.reminderTitle || parsed.summaryLabel,
            parsed.date || getTodayIsoDate(),
            finalTime
          );
        }

        if (assistantLogId) {
          await updateConversationEntryStatus(assistantLogId, 'confirmed');
        }
        await logConversationEntry({
          businessId: currentBusiness.id,
          role: 'assistant',
          transcript: successSpeech,
          language: currentLang,
          intent: parsed.intent,
          status: 'confirmed',
        });

        setPendingConfirmation(null);
        setAssistantReply(successSpeech);
        setVoiceState('SUCCESS');
        showToast(successSpeech, 'success');
        return { saved: true, duplicate: false, message: successSpeech };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to save transaction.';
        setErrorMessage(msg);
        setAssistantReply(msg);
        setVoiceState('ERROR');
        showToast(msg, 'error');
        return { saved: false, duplicate: false, message: msg };
      } finally {
        executingRef.current = false;
      }
    },
    [showToast]
  );

  // Execute live read-only tools directly against real-time Firestore-backed state
  const handleLiveToolCall = useCallback(async (payload: LiveToolCallPayload) => {
    const { name, args } = payload;
    const { sales: curSales, customers: curCustomers, products: curProducts, reminders: curReminders, snapshotContext: snap } =
      liveDataRef.current;
    const today = getTodayIsoDate();

    if (name === 'get_today_sales') {
      const todayEntries = curSales.filter((s) => s.saleDate === today);
      return {
        ok: true,
        date: today,
        totalSalesInr: snap.todaySales,
        salesCount: todayEntries.length,
        recentEntries: todayEntries.slice(0, 5).map((s) => ({
          amount: s.amount,
          description: s.description,
          paymentMethod: s.paymentMethod,
        })),
      };
    }

    if (name === 'get_sales_by_date') {
      const startDate = String(args.date || today);
      const endDate = String(args.endDate || startDate);
      const matching = curSales.filter((s) => s.saleDate >= startDate && s.saleDate <= endDate);
      const total = matching.reduce((sum, s) => sum + s.amount, 0);
      return {
        ok: true,
        startDate,
        endDate,
        totalSalesInr: total,
        salesCount: matching.length,
        entries: matching.slice(0, 8).map((s) => ({
          date: s.saleDate,
          amount: s.amount,
          description: s.description,
        })),
      };
    }

    if (name === 'get_customer_balance') {
      const search = String(args.customerName || '').trim().toLowerCase();
      if (!search) {
        return {
          ok: true,
          totalOutstandingCreditInr: snap.totalCreditOutstanding,
          customerCount: curCustomers.length,
          topBalances: curCustomers
            .filter((c) => c.outstandingBalance > 0)
            .slice(0, 5)
            .map((c) => ({ name: c.name, outstandingBalance: c.outstandingBalance })),
        };
      }
      const match =
        curCustomers.find((c) => c.nameLower === search) ||
        curCustomers.find((c) => c.nameLower.includes(search) || search.includes(c.nameLower));
      if (!match) {
        return {
          ok: true,
          found: false,
          message: `No customer named "${args.customerName}" was found in the ledger.`,
        };
      }
      return {
        ok: true,
        found: true,
        customerName: match.name,
        outstandingBalance: match.outstandingBalance,
        totalCredit: match.totalCredit,
        totalRepaid: match.totalRepaid,
      };
    }

    if (name === 'get_inventory') {
      const search = String(args.search || '').trim().toLowerCase();
      const filtered = search
        ? curProducts.filter((p) => p.nameLower.includes(search) || search.includes(p.nameLower))
        : curProducts;
      return {
        ok: true,
        totalProducts: curProducts.length,
        totalUnits: snap.totalInventoryUnits,
        items: filtered.slice(0, 15).map((p) => ({
          name: p.name,
          quantity: p.quantity,
          unit: p.unit,
          minStockLevel: p.minStockLevel,
          isLowStock: p.quantity <= p.minStockLevel,
        })),
      };
    }

    if (name === 'get_low_stock_products') {
      return {
        ok: true,
        lowStockCount: snap.lowStockProducts.length,
        items: snap.lowStockProducts,
      };
    }

    if (name === 'get_reminders') {
      const statusFilter = String(args.status || 'pending').toLowerCase();
      const filtered =
        statusFilter === 'all'
          ? curReminders
          : curReminders.filter((r) => r.status === statusFilter);
      return {
        ok: true,
        count: filtered.length,
        reminders: filtered.slice(0, 10).map((r) => ({
          title: r.title,
          dueDate: r.dueDate,
          dueTime: r.dueTime,
          status: r.status,
        })),
      };
    }

    return { ok: false, error: `Unsupported read tool: ${name}` };
  }, []);

  const handleLivePendingConfirmation = useCallback((payload: LivePendingConfirmationPayload) => {
    const { business: curBusiness, language: curLang } = liveDataRef.current;
    const intent = mapToolNameToIntent(payload.name, payload.args);
    const args = payload.args;

    const parsed: ParsedVoiceIntent = {
      intent,
      confidence: 'high',
      needsConfirmation: true,
      needsClarification: false,
      clarificationType: 'none',
      amount: Number(args.amount || 0),
      customerName: String(args.customerName || ''),
      productName: String(args.productName || ''),
      quantity: Number(args.quantity || 0),
      unit: String(args.unit || 'units'),
      paymentMethod: (String(args.paymentMethod || 'cash') as PaymentMethod) || 'cash',
      date: String(args.date || args.dueDate || getTodayIsoDate()),
      time: String(args.dueTime || ''),
      reminderTitle: String(args.title || ''),
      reportMetric: 'none',
      detectedLanguage: curLang,
      responseLanguage: curLang,
      confirmationPrompt: payload.summary,
      spokenReply: payload.summary,
      summaryLabel: String(args.description || args.note || args.title || payload.summary),
    };

    const pending: PendingVoiceConfirmation = {
      clientRequestId: payload.clientRequestId,
      originalTranscript: liveInputBufferRef.current || payload.summary,
      parsed,
      liveCallId: payload.callId,
      sourceMode: 'live',
    };

    setPendingConfirmation(pending);
    setVoiceState('CONFIRMATION');

    if (curBusiness && auth.currentUser) {
      void logConversationEntry({
        businessId: curBusiness.id,
        role: 'assistant',
        transcript: payload.summary,
        language: curLang,
        intent,
        status: 'pending_confirmation',
      }).then((logId) => {
        setPendingConfirmation((prev) =>
          prev && prev.clientRequestId === payload.clientRequestId
            ? { ...prev, assistantLogId: logId }
            : prev
        );
      });
    }
  }, []);

  const handleLiveExecutePendingConfirmation = useCallback(
    async (payload: LiveExecutePendingPayload) => {
      const currentPending = liveDataRef.current.pendingConfirmation;
      const targetPending: PendingVoiceConfirmation =
        currentPending && currentPending.clientRequestId === payload.clientRequestId
          ? currentPending
          : {
              clientRequestId: payload.clientRequestId,
              originalTranscript: liveInputBufferRef.current || payload.name,
              sourceMode: 'live',
              parsed: {
                intent: mapToolNameToIntent(payload.name, payload.args),
                confidence: 'high',
                needsConfirmation: true,
                needsClarification: false,
                clarificationType: 'none',
                amount: Number(payload.args.amount || 0),
                customerName: String(payload.args.customerName || ''),
                productName: String(payload.args.productName || ''),
                quantity: Number(payload.args.quantity || 0),
                unit: String(payload.args.unit || 'units'),
                paymentMethod:
                  (String(payload.args.paymentMethod || 'cash') as PaymentMethod) || 'cash',
                date: String(payload.args.date || payload.args.dueDate || getTodayIsoDate()),
                time: String(payload.args.dueTime || ''),
                reminderTitle: String(payload.args.title || ''),
                reportMetric: 'none',
                detectedLanguage: liveDataRef.current.language,
                responseLanguage: liveDataRef.current.language,
                confirmationPrompt: '',
                spokenReply: '',
                summaryLabel: String(
                  payload.args.description || payload.args.note || payload.args.title || ''
                ),
              },
            };

      return executeConfirmedWrite(targetPending);
    },
    [executeConfirmedWrite]
  );

  const handleLiveCancelPending = useCallback(async () => {
    const curBusiness = liveDataRef.current.business;
    const curLang = liveDataRef.current.language;
    const curPending = liveDataRef.current.pendingConfirmation;
    const msgs = VOICE_MESSAGES[curLang];

    if (curPending?.assistantLogId) {
      await updateConversationEntryStatus(curPending.assistantLogId, 'cancelled');
    }
    if (curBusiness) {
      await logConversationEntry({
        businessId: curBusiness.id,
        role: 'assistant',
        transcript: msgs.cancelled,
        language: curLang,
        intent: curPending?.parsed.intent || 'cancelled',
        status: 'cancelled',
      });
    }
    setPendingConfirmation(null);
    setAssistantReply(msgs.cancelled);
    setVoiceState('LISTENING');
    return { cancelled: true, message: msgs.cancelled };
  }, []);

  const engine = useVoiceEngine({
    language,
    businessName: business?.name || 'My Business',
    voiceEnabled,
    voiceName,
    volume,
    onInputTranscription: (text, finished) => {
      if (text) {
        liveInputBufferRef.current = `${liveInputBufferRef.current}${text}`;
        setLiveUserTranscript(liveInputBufferRef.current.trim());
      }
      if (finished && liveInputBufferRef.current.trim()) {
        const curBusiness = liveDataRef.current.business;
        const curLang = liveDataRef.current.language;
        const finalUserText = liveInputBufferRef.current.trim();
        liveInputBufferRef.current = '';
        if (curBusiness) {
          void logConversationEntry({
            businessId: curBusiness.id,
            role: 'user',
            transcript: finalUserText,
            language: curLang,
            intent: 'live_voice',
            status: 'answered',
          });
        }
      }
    },
    onOutputTranscription: (text) => {
      if (text) {
        liveOutputBufferRef.current = liveOutputBufferRef.current
          ? `${liveOutputBufferRef.current}${text}`
          : text;
        setAssistantReply(liveOutputBufferRef.current);
      }
    },
    onTurnComplete: () => {
      const curBusiness = liveDataRef.current.business;
      const curLang = liveDataRef.current.language;
      const finalAssistantText = liveOutputBufferRef.current.trim();
      liveOutputBufferRef.current = '';
      if (finalAssistantText && curBusiness) {
        void logConversationEntry({
          businessId: curBusiness.id,
          role: 'assistant',
          transcript: finalAssistantText,
          language: curLang,
          intent: 'live_voice',
          status: 'answered',
        });
      }
    },
    onInterrupted: () => {
      liveOutputBufferRef.current = '';
      setIsInterruptedFlash(true);
      if (interruptedTimerRef.current) clearTimeout(interruptedTimerRef.current);
      interruptedTimerRef.current = setTimeout(() => {
        setIsInterruptedFlash(false);
      }, 1500);
    },
    onToolCall: handleLiveToolCall,
    onPendingConfirmation: handleLivePendingConfirmation,
    onExecutePendingConfirmation: handleLiveExecutePendingConfirmation,
    onCancelPendingConfirmation: handleLiveCancelPending,
    onLiveError: (msg) => {
      setErrorMessage(msg);
      setVoiceState('ERROR');
    },
  });

  useEffect(() => {
    return () => {
      if (interruptedTimerRef.current) {
        clearTimeout(interruptedTimerRef.current);
      }
    };
  }, []);

  // Text / fallback command processor (and works cleanly even when mic isn't active)
  const processCommand = useCallback(
    async (rawText: string) => {
      const transcript = rawText.trim();
      if (!transcript) {
        setVoiceState('ERROR');
        const msg = VOICE_MESSAGES[language].speechFailed;
        setErrorMessage(msg);
        setAssistantReply(msg);
        void engine.speak(msg, language);
        return;
      }

      if (!business || !auth.currentUser) {
        setErrorMessage('Please sign in and select a business first.');
        setVoiceState('ERROR');
        return;
      }

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        const offlineMsg = 'You are offline. Voice AI requires an internet connection.';
        setErrorMessage(offlineMsg);
        setVoiceState('ERROR');
        showToast(offlineMsg, 'error');
        return;
      }

      const norm = transcript.toLowerCase();
      const nowMs = Date.now();
      if (
        recentCommandRef.current.text === norm &&
        nowMs - recentCommandRef.current.at < 1500
      ) {
        return;
      }
      recentCommandRef.current = { text: norm, at: nowMs };

      setErrorMessage(null);
      engine.setMicError(null);
      setPendingConfirmation(null);
      setLiveUserTranscript(transcript);

      // If an active Gemini Live two-way session is connected, send via Live so AI speaks back natively
      if (
        engine.connectionState === 'connected' &&
        !pendingReminderDraft &&
        !pendingClarificationContext &&
        engine.sendLiveText(transcript)
      ) {
        liveOutputBufferRef.current = '';
        await logConversationEntry({
          businessId: business.id,
          role: 'user',
          transcript,
          language,
          intent: 'live_voice',
          status: 'answered',
        });
        return;
      }

      setVoiceState('PROCESSING');

      const combinedTranscript = pendingReminderDraft
        ? `Previous incomplete reminder "${pendingReminderDraft.title}" on ${pendingReminderDraft.date}. User follow-up: "${transcript}". If the follow-up provides a time, complete create_reminder; if it is a clearly unrelated new command, handle the new command.`
        : pendingClarificationContext
          ? `Previous incomplete request: "${pendingClarificationContext.originalTranscript}". Assistant asked (${pendingClarificationContext.clarificationType}): "${pendingClarificationContext.assistantQuestion}". User follow-up answer: "${transcript}". Combine them to complete the original business command if applicable, or handle as a new command if clearly unrelated.`
          : transcript;

      try {
        await logConversationEntry({
          businessId: business.id,
          role: 'user',
          transcript,
          language,
          intent: 'pending',
          status: 'answered',
        });

        const idToken = await auth.currentUser.getIdToken();
        const now = new Date();
        const localTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

        const resp = await fetch('/api/voice/interpret', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            transcript: combinedTranscript,
            preferredLanguage: language,
            localDate: getTodayIsoDate(),
            localTime,
            businessContext: {
              businessName: business.name,
              ...snapshotContext,
              customers: customers.slice(0, 40).map((c) => ({
                name: c.name,
                outstandingBalance: c.outstandingBalance,
              })),
              products: products.slice(0, 40).map((p) => ({
                name: p.name,
                quantity: p.quantity,
                unit: p.unit,
              })),
            },
          }),
        });

        const data = (await resp.json()) as ParsedVoiceIntent & { error?: string };
        if (!resp.ok) {
          throw new Error(data.error || 'Failed to understand command.');
        }

        const replyText =
          data.needsConfirmation && data.confirmationPrompt
            ? data.confirmationPrompt
            : data.spokenReply;

        setAssistantReply(replyText);

        if (data.needsClarification) {
          if (data.clarificationType === 'time' && data.reminderTitle) {
            setPendingReminderDraft({
              title: data.reminderTitle,
              date: data.date || getTodayIsoDate(),
            });
            setPendingClarificationContext(null);
          } else {
            setPendingReminderDraft(null);
            setPendingClarificationContext({
              originalTranscript: pendingClarificationContext?.originalTranscript || transcript,
              clarificationType: data.clarificationType,
              assistantQuestion: replyText,
            });
          }

          await logConversationEntry({
            businessId: business.id,
            role: 'assistant',
            transcript: replyText,
            language,
            intent: data.intent,
            status: 'answered',
          });
          setVoiceState('CLARIFICATION');
          void engine.speak(replyText, language);
          return;
        }

        setPendingReminderDraft(null);
        setPendingClarificationContext(null);

        if (data.needsConfirmation) {
          const logId = await logConversationEntry({
            businessId: business.id,
            role: 'assistant',
            transcript: replyText,
            language,
            intent: data.intent,
            status: 'pending_confirmation',
          });

          setPendingConfirmation({
            clientRequestId: makeSafeId('vreq'),
            originalTranscript: transcript,
            parsed: data,
            assistantLogId: logId,
            sourceMode: 'text',
          });
          setVoiceState('CONFIRMATION');
          void engine.speak(replyText, language);
          return;
        }

        const isUnknown = data.intent === 'unknown';
        await logConversationEntry({
          businessId: business.id,
          role: 'assistant',
          transcript: replyText,
          language,
          intent: data.intent,
          status: isUnknown ? 'error' : 'answered',
        });

        setVoiceState(isUnknown ? 'ERROR' : 'SUCCESS');
        if (isUnknown) {
          setErrorMessage(replyText);
        }
        void engine.speak(replyText, language);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : VOICE_MESSAGES[language].speechFailed;
        setErrorMessage(msg);
        setAssistantReply(msg);
        setVoiceState('ERROR');
        showToast(msg, 'error');
      }
    },
    [
      business,
      customers,
      engine,
      language,
      pendingClarificationContext,
      pendingReminderDraft,
      products,
      showToast,
      snapshotContext,
    ]
  );

  const confirmPendingAction = useCallback(
    async (overrideTime?: string) => {
      if (!pendingConfirmation || !business) return;
      const result = await executeConfirmedWrite(pendingConfirmation, overrideTime);
      if (result.saved) {
        if (pendingConfirmation.sourceMode === 'live' && engine.connectionState === 'connected') {
          engine.sendLiveNotice(
            `[System update: User confirmed via button. Saved successfully: ${result.message}]`
          );
        } else {
          void engine.speak(result.message, language);
        }
      }
    },
    [business, engine, executeConfirmedWrite, language, pendingConfirmation]
  );

  const cancelPendingAction = useCallback(async () => {
    const msgs = VOICE_MESSAGES[language];
    if (pendingConfirmation?.assistantLogId) {
      await updateConversationEntryStatus(pendingConfirmation.assistantLogId, 'cancelled');
    }
    if (business) {
      await logConversationEntry({
        businessId: business.id,
        role: 'assistant',
        transcript: msgs.cancelled,
        language,
        intent: pendingConfirmation?.parsed.intent || 'cancelled',
        status: 'cancelled',
      });
    }
    const wasLive = pendingConfirmation?.sourceMode === 'live';
    setPendingConfirmation(null);
    setPendingReminderDraft(null);
    setPendingClarificationContext(null);
    setAssistantReply(msgs.cancelled);
    setVoiceState(engine.isListening ? 'LISTENING' : 'IDLE');
    if (wasLive && engine.connectionState === 'connected') {
      engine.sendLiveNotice('[System update: User clicked Cancel on screen. Transaction cancelled.]');
    } else {
      void engine.speak(msgs.cancelled, language);
    }
  }, [business, engine, language, pendingConfirmation]);

  const submitReminderWithTime = useCallback(
    async (timeStr: string) => {
      if (!pendingReminderDraft || !business) return;
      const msgs = VOICE_MESSAGES[language];
      const title = pendingReminderDraft.title;
      const date = pendingReminderDraft.date;
      setPendingReminderDraft(null);

      const confirmPrompt =
        language === 'te'
          ? `"${title}" కోసం ${date} ${timeStr} కు రిమైండర్ సేవ్ చేయాలా?`
          : language === 'hi'
            ? `"${title}" के लिए ${date} को ${timeStr} बजे रिमाइंडर सहेजें?`
            : `Set a reminder for "${title}" on ${date} at ${timeStr}?`;

      const logId = await logConversationEntry({
        businessId: business.id,
        role: 'assistant',
        transcript: confirmPrompt,
        language,
        intent: 'create_reminder',
        status: 'pending_confirmation',
      });

      setPendingConfirmation({
        clientRequestId: makeSafeId('vreq'),
        originalTranscript: `${title} at ${timeStr}`,
        assistantLogId: logId,
        sourceMode: 'text',
        parsed: {
          intent: 'create_reminder',
          confidence: 'high',
          needsConfirmation: true,
          needsClarification: false,
          clarificationType: 'none',
          amount: 0,
          customerName: '',
          productName: '',
          quantity: 0,
          unit: 'units',
          paymentMethod: 'cash',
          date,
          time: timeStr,
          reminderTitle: title,
          reportMetric: 'none',
          detectedLanguage: language,
          responseLanguage: language,
          confirmationPrompt: confirmPrompt,
          spokenReply: msgs.reminderSaved(title, date, timeStr),
          summaryLabel: title,
        },
      });
      setAssistantReply(confirmPrompt);
      setVoiceState('CONFIRMATION');
      void engine.speak(confirmPrompt, language);
    },
    [business, engine, language, pendingReminderDraft]
  );

  const clearConversation = useCallback(async () => {
    if (!business) return;
    await clearBusinessConversationLogs(business.id);
    setAssistantReply('');
    setLiveUserTranscript('');
    liveInputBufferRef.current = '';
    liveOutputBufferRef.current = '';
    setPendingConfirmation(null);
    setPendingReminderDraft(null);
    setPendingClarificationContext(null);
    setErrorMessage(null);
    engine.setInterimTranscript('');
    setVoiceState(engine.isListening ? 'LISTENING' : 'IDLE');
    showToast('Conversation history cleared.', 'info');
  }, [business, engine, showToast]);

  const startVoiceListening = useCallback(async () => {
    setErrorMessage(null);
    liveInputBufferRef.current = '';
    liveOutputBufferRef.current = '';
    await engine.startListening();
  }, [engine]);

  const stopVoiceListening = useCallback(() => {
    engine.stopListening();
    setVoiceState('IDLE');
  }, [engine]);

  const retryConnection = useCallback(async () => {
    setErrorMessage(null);
    engine.setMicError(null);
    liveInputBufferRef.current = '';
    liveOutputBufferRef.current = '';
    await engine.restartSession();
  }, [engine]);

  // Compute authoritative VoiceState reflecting real hardware/Live state
  let effectiveState: VoiceState = voiceState;
  if (errorMessage || engine.micError) {
    effectiveState = 'ERROR';
  } else if (voiceState === 'EXECUTING') {
    effectiveState = 'EXECUTING';
  } else if (pendingConfirmation) {
    effectiveState = 'CONFIRMATION';
  } else if (isInterruptedFlash) {
    effectiveState = 'INTERRUPTED';
  } else if (engine.isSpeaking) {
    effectiveState = 'ASSISTANT_SPEAKING';
  } else if (engine.connectionState === 'connecting' || engine.connectionState === 'reconnecting') {
    effectiveState = 'PROCESSING';
  } else if (engine.isListening) {
    effectiveState = 'LISTENING';
  }

  return {
    voiceState: effectiveState,
    connectionState: engine.connectionState,
    statusMessage: engine.statusMessage,
    micAvailable: engine.micAvailable,
    isMuted: engine.isMuted,
    voiceName,
    volume,
    setVoiceName,
    setVolume,
    toggleMute: engine.toggleMute,
    retryConnection,
    restartSession: retryConnection,
    assistantReply,
    pendingConfirmation,
    pendingReminderDraft,
    errorMessage: errorMessage || engine.micError,
    isSpeechSupported: engine.isSpeechSupported,
    isSpeaking: engine.isSpeaking,
    interimTranscript: liveUserTranscript || engine.interimTranscript,
    setInterimTranscript: engine.setInterimTranscript,
    audioLevels: engine.audioLevels,
    startListening: startVoiceListening,
    stopListening: stopVoiceListening,
    processManualCommand: processCommand,
    confirmPendingAction,
    cancelPendingAction,
    submitReminderWithTime,
    clearConversation,
    speak: engine.speak,
    stopSpeaking: engine.stopSpeaking,
  };
}
