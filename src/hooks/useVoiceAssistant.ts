import { useCallback, useRef, useState } from 'react';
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
  Language,
  ParsedVoiceIntent,
  PendingVoiceConfirmation,
  Product,
  VoiceState,
} from '../types/business';
import { useVoiceEngine } from './useVoiceEngine';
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

export function useVoiceAssistant(params: {
  business: Business | null;
  language: Language;
  voiceEnabled: boolean;
  customers: Customer[];
  products: Product[];
  snapshotContext: BusinessSnapshotContext;
}) {
  const { business, language, voiceEnabled, customers, products, snapshotContext } = params;
  const { showToast } = useToast();

  const [voiceState, setVoiceState] = useState<VoiceState>('IDLE');
  const [assistantReply, setAssistantReply] = useState<string>('');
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

  // Guard against concurrent double submissions
  const executingRef = useRef(false);
  const recentCommandRef = useRef<{ text: string; at: number }>({ text: '', at: 0 });

  const engine = useVoiceEngine({
    language,
    voiceEnabled,
    onFinalTranscript: (transcript) => {
      void processCommand(transcript);
    },
  });

  const processCommand = useCallback(
    async (rawText: string) => {
      const transcript = rawText.trim();
      if (!transcript) {
        setVoiceState('ERROR');
        const msg = VOICE_MESSAGES[language].speechFailed;
        setErrorMessage(msg);
        setAssistantReply(msg);
        engine.speak(msg, language);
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
      setVoiceState('PROCESSING');

      // Preserve clarification context across multi-turn voice follow-ups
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
          engine.speak(replyText, language);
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
          });
          setVoiceState('CONFIRMATION');
          engine.speak(replyText, language);
          return;
        }

        // Read-only report query or unknown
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
        engine.speak(replyText, language);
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
      if (!pendingConfirmation || !business || executingRef.current) return;
      executingRef.current = true;
      setVoiceState('EXECUTING');
      setErrorMessage(null);

      const { parsed, clientRequestId, assistantLogId } = pendingConfirmation;
      const msgs = VOICE_MESSAGES[language];

      try {
        // Server-side validation check before persisting to Firestore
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
            businessId: business.id,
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
            return;
          }
          successSpeech = msgs.saleSaved(parsed.amount);
        } else if (parsed.intent === 'add_credit' || parsed.intent === 'record_repayment') {
          const txType = parsed.intent === 'add_credit' ? 'credit' : 'repayment';
          const res = await recordCustomerCreditTransaction({
            businessId: business.id,
            customerName: parsed.customerName,
            type: txType,
            amount: parsed.amount,
            note: parsed.summaryLabel || `Voice ${txType}`,
            transactionDate: parsed.date || getTodayIsoDate(),
            source: 'voice',
            clientRequestId,
            existingCustomers: customers,
          });
          if (res.duplicate) {
            showToast(msgs.duplicateBlocked, 'info');
            setPendingConfirmation(null);
            setVoiceState('IDLE');
            return;
          }
          successSpeech =
            txType === 'credit'
              ? msgs.creditSaved(parsed.amount, parsed.customerName)
              : msgs.repaymentSaved(parsed.amount, parsed.customerName);
        } else if (parsed.intent === 'add_stock' || parsed.intent === 'remove_stock') {
          const stockType = parsed.intent === 'add_stock' ? 'add' : 'remove';
          const res = await adjustInventoryStock({
            businessId: business.id,
            productName: parsed.productName,
            type: stockType,
            quantity: parsed.quantity,
            unit: parsed.unit,
            note: parsed.summaryLabel || `Voice stock ${stockType}`,
            source: 'voice',
            clientRequestId,
            existingProducts: products,
          });
          if (res.duplicate) {
            showToast(msgs.duplicateBlocked, 'info');
            setPendingConfirmation(null);
            setVoiceState('IDLE');
            return;
          }
          successSpeech =
            stockType === 'add'
              ? msgs.stockAdded(parsed.quantity, parsed.unit, parsed.productName)
              : msgs.stockRemoved(parsed.quantity, parsed.unit, parsed.productName);
        } else if (parsed.intent === 'create_reminder') {
          const finalTime = overrideTime || parsed.time || '09:00';
          const res = await createReminderRecord({
            businessId: business.id,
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
            return;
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
          businessId: business.id,
          role: 'assistant',
          transcript: successSpeech,
          language,
          intent: parsed.intent,
          status: 'confirmed',
        });

        setPendingConfirmation(null);
        setAssistantReply(successSpeech);
        setVoiceState('SUCCESS');
        showToast(successSpeech, 'success');
        engine.speak(successSpeech, language);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to save transaction.';
        setErrorMessage(msg);
        setAssistantReply(msg);
        setVoiceState('ERROR');
        showToast(msg, 'error');
      } finally {
        executingRef.current = false;
      }
    },
    [business, customers, engine, language, pendingConfirmation, products, showToast]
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
    setPendingConfirmation(null);
    setPendingReminderDraft(null);
    setPendingClarificationContext(null);
    setAssistantReply(msgs.cancelled);
    setVoiceState('IDLE');
    engine.speak(msgs.cancelled, language);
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
      engine.speak(confirmPrompt, language);
    },
    [business, engine, language, pendingReminderDraft]
  );

  const clearConversation = useCallback(async () => {
    if (!business) return;
    await clearBusinessConversationLogs(business.id);
    setAssistantReply('');
    setPendingConfirmation(null);
    setPendingReminderDraft(null);
    setPendingClarificationContext(null);
    setErrorMessage(null);
    engine.setInterimTranscript('');
    setVoiceState('IDLE');
    showToast('Conversation history cleared.', 'info');
  }, [business, engine, showToast]);

  const startVoiceListening = useCallback(async () => {
    setErrorMessage(null);
    setVoiceState('LISTENING');
    await engine.startListening();
  }, [engine]);

  const stopVoiceListening = useCallback(() => {
    engine.stopListening();
    if (voiceState === 'LISTENING') {
      setVoiceState('IDLE');
    }
  }, [engine, voiceState]);

  const effectiveState: VoiceState = engine.isListening ? 'LISTENING' : voiceState;

  return {
    voiceState: effectiveState,
    assistantReply,
    pendingConfirmation,
    pendingReminderDraft,
    errorMessage: errorMessage || engine.micError,
    isSpeechSupported: engine.isSpeechSupported,
    isSpeaking: engine.isSpeaking,
    interimTranscript: engine.interimTranscript,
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
