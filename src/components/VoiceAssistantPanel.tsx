import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  Clock,
  Loader2,
  Mic,
  MicOff,
  Send,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  ConversationLog,
  Language,
  PendingVoiceConfirmation,
  VoiceState,
} from '../types/business';
import { formatINR, LANGUAGE_LABELS, SAMPLE_COMMANDS } from '../lib/translations';
import { WaveformVisualizer } from './WaveformVisualizer';

interface VoiceAssistantPanelProps {
  voiceState: VoiceState;
  language: Language;
  onChangeLanguage: (lang: Language) => void;
  voiceEnabled: boolean;
  onToggleVoice: () => void;
  isSpeechSupported: boolean;
  isSpeaking: boolean;
  interimTranscript: string;
  audioLevels: number[];
  assistantReply: string;
  errorMessage: string | null;
  pendingConfirmation: PendingVoiceConfirmation | null;
  pendingReminderDraft: { title: string; date: string } | null;
  conversationLogs: ConversationLog[];
  onStartListening: () => void;
  onStopListening: () => void;
  onSubmitText: (text: string) => void;
  onConfirm: () => void;
  onCancel: () => void;
  onSubmitReminderTime: (timeStr: string) => void;
  onClearConversation: () => void;
  expanded?: boolean;
}

const PIPELINE_STEPS: VoiceState[] = [
  'IDLE',
  'LISTENING',
  'PROCESSING',
  'CONFIRMATION',
  'EXECUTING',
  'SUCCESS',
];

export const VoiceAssistantPanel: React.FC<VoiceAssistantPanelProps> = ({
  voiceState,
  language,
  onChangeLanguage,
  voiceEnabled,
  onToggleVoice,
  isSpeechSupported,
  isSpeaking,
  interimTranscript,
  audioLevels,
  assistantReply,
  errorMessage,
  pendingConfirmation,
  pendingReminderDraft,
  conversationLogs,
  onStartListening,
  onStopListening,
  onSubmitText,
  onConfirm,
  onCancel,
  onSubmitReminderTime,
  onClearConversation,
  expanded = false,
}) => {
  const [manualText, setManualText] = useState('');
  const [reminderTimeInput, setReminderTimeInput] = useState('09:00');

  const isListening = voiceState === 'LISTENING';
  const isBusy = voiceState === 'PROCESSING' || voiceState === 'EXECUTING';

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualText.trim() || isBusy) return;
    onSubmitText(manualText.trim());
    setManualText('');
  };

  return (
    <div className="bg-white border border-[#EAE5DA] rounded-2xl p-5 sm:p-6 flex flex-col gap-5">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-[#292B27]">
            AI Voice Assistant
          </h2>
          <p className="text-xs text-[#6F726B] mt-0.5">
            Language: <span className="font-semibold text-[#315C46]">{LANGUAGE_LABELS[language].name} ({LANGUAGE_LABELS[language].native})</span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleVoice}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
              voiceEnabled
                ? 'bg-[#E6EFE6] border-[#315C46]/20 text-[#315C46]'
                : 'bg-[#FAF8F2] border-[#EAE5DA] text-[#6F726B]'
            }`}
          >
            {voiceEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span>{voiceEnabled ? 'Spoken On' : 'Muted'}</span>
          </button>

          <button
            type="button"
            onClick={onClearConversation}
            disabled={conversationLogs.length === 0 && !assistantReply}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#EAE5DA] bg-white text-xs font-medium text-[#5C5F58] hover:bg-[#FAF8F2] transition-colors cursor-pointer disabled:opacity-40"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear</span>
          </button>
        </div>
      </div>

      {/* Pipeline State Bar */}
      <div className="flex items-center gap-1 overflow-x-auto pb-1" aria-label="Voice assistant state">
        {PIPELINE_STEPS.map((step, idx) => {
          const active = voiceState === step;
          return (
            <React.Fragment key={step}>
              <span
                className={`px-2 py-1 rounded-lg text-[11px] font-mono-tabular font-medium whitespace-nowrap transition-colors ${
                  active
                    ? step === 'SUCCESS'
                      ? 'bg-[#315C46] text-white'
                      : step === 'CONFIRMATION'
                        ? 'bg-[#E9A15B] text-[#292B27]'
                        : 'bg-[#E6EFE6] text-[#315C46]'
                    : 'text-[#8C8F87]'
                }`}
              >
                {step}
              </span>
              {idx < PIPELINE_STEPS.length - 1 && (
                <span className="text-[#D4CFC3] text-xs" aria-hidden="true">
                  →
                </span>
              )}
            </React.Fragment>
          );
        })}
      </div>

      {/* Language Switcher */}
      <div className="grid grid-cols-3 gap-2 p-1 bg-[#FAF8F2] border border-[#EAE5DA] rounded-xl">
        {(['en', 'te', 'hi'] as Language[]).map((lang) => (
          <button
            key={lang}
            type="button"
            onClick={() => onChangeLanguage(lang)}
            className={`py-2 px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              language === lang
                ? 'bg-white text-[#315C46] shadow-xs border border-[#EAE5DA]'
                : 'text-[#5C5F58] hover:text-[#292B27]'
            }`}
          >
            {LANGUAGE_LABELS[lang].native}
          </button>
        ))}
      </div>

      {/* Center Microphone Controls */}
      <div className="flex flex-col items-center justify-center py-4 px-4 rounded-2xl bg-[#FAF8F2] border border-[#EAE5DA]">
        <button
          type="button"
          disabled={isBusy}
          onClick={isListening ? onStopListening : onStartListening}
          aria-label={isListening ? 'Stop listening' : 'Start listening'}
          className={`relative w-20 h-20 rounded-full flex items-center justify-center transition-transform duration-200 cursor-pointer disabled:opacity-50 ${
            isListening
              ? 'bg-[#E9A15B] text-[#292B27] scale-105 shadow-lg'
              : isBusy
                ? 'bg-[#315C46]/80 text-white'
                : 'bg-[#315C46] text-white hover:bg-[#274A38] hover:scale-105 shadow-md'
          }`}
        >
          {isListening && (
            <span className="absolute inset-0 rounded-full border-4 border-[#E9A15B]/45 animate-ping" />
          )}
          {isBusy ? (
            <Loader2 className="w-8 h-8 animate-spin" />
          ) : isListening ? (
            <Square className="w-7 h-7 fill-current" />
          ) : isSpeechSupported ? (
            <Mic className="w-8 h-8" />
          ) : (
            <MicOff className="w-7 h-7" />
          )}
        </button>

        <div className="mt-4 flex items-center gap-2.5">
          <button
            type="button"
            disabled={isListening || isBusy}
            onClick={onStartListening}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#315C46] text-white text-xs font-medium hover:bg-[#274A38] transition-colors cursor-pointer disabled:opacity-45 whitespace-nowrap"
          >
            <Mic className="w-3.5 h-3.5" />
            Start Listening
          </button>
          <button
            type="button"
            disabled={!isListening}
            onClick={onStopListening}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[#EAE5DA] bg-white text-[#292B27] text-xs font-medium hover:bg-[#FAF8F2] transition-colors cursor-pointer disabled:opacity-45 whitespace-nowrap"
          >
            <Square className="w-3.5 h-3.5" />
            Stop Listening
          </button>
        </div>

        <div className="w-full mt-4">
          <WaveformVisualizer
            levels={audioLevels}
            state={voiceState}
            isSpeaking={isSpeaking}
          />
        </div>

        <p className="mt-2.5 text-[11px] text-[#6F726B] text-center">
          {isSpeechSupported
            ? 'Foreground voice capture: tap Start Listening and speak clearly in Telugu, Hindi, or English.'
            : 'Speech recognition is unavailable in this browser. Type your command below in Telugu, Hindi, or English.'}
        </p>
      </div>

      {/* Live Speech Transcription */}
      {interimTranscript && (
        <div className="rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] px-4 py-3">
          <p className="text-[11px] font-medium text-[#6F726B]">Live Transcription</p>
          <p className="mt-1 text-sm text-[#292B27]">{interimTranscript}</p>
        </div>
      )}

      {/* Error Display */}
      {errorMessage && (
        <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50/70 px-4 py-3 text-sm text-red-900">
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <p className="leading-snug">{errorMessage}</p>
        </div>
      )}

      {/* Pending Confirmation Card */}
      {pendingConfirmation && (
        <div className="rounded-2xl border border-[#E9A15B] bg-[#FFF9F2] p-4 space-y-3">
          <div>
            <p className="text-xs font-semibold text-[#9C5714]">Confirmation Required</p>
            <p className="mt-1 text-sm font-medium text-[#292B27]">
              {pendingConfirmation.parsed.confirmationPrompt}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs text-[#5C5F58] pt-1 border-t border-[#EAE5DA]">
            <div>
              <span className="text-[#8C8F87]">Action:</span>{' '}
              <span className="font-medium text-[#292B27]">
                {pendingConfirmation.parsed.intent.replace('_', ' ')}
              </span>
            </div>
            {pendingConfirmation.parsed.amount > 0 && (
              <div>
                <span className="text-[#8C8F87]">Amount:</span>{' '}
                <span className="font-semibold font-mono-tabular text-[#315C46]">
                  {formatINR(pendingConfirmation.parsed.amount)}
                </span>
              </div>
            )}
            {pendingConfirmation.parsed.customerName && (
              <div>
                <span className="text-[#8C8F87]">Customer:</span>{' '}
                <span className="font-medium text-[#292B27]">
                  {pendingConfirmation.parsed.customerName}
                </span>
              </div>
            )}
            {pendingConfirmation.parsed.productName && (
              <div>
                <span className="text-[#8C8F87]">Product:</span>{' '}
                <span className="font-medium text-[#292B27]">
                  {pendingConfirmation.parsed.productName} ({pendingConfirmation.parsed.quantity}{' '}
                  {pendingConfirmation.parsed.unit})
                </span>
              </div>
            )}
            {pendingConfirmation.parsed.date && (
              <div>
                <span className="text-[#8C8F87]">Date:</span>{' '}
                <span className="font-mono-tabular text-[#292B27]">
                  {pendingConfirmation.parsed.date}
                  {pendingConfirmation.parsed.time ? ` ${pendingConfirmation.parsed.time}` : ''}
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="button"
              disabled={voiceState === 'EXECUTING'}
              onClick={onConfirm}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#315C46] text-white text-sm font-medium hover:bg-[#274A38] transition-colors cursor-pointer disabled:opacity-50"
            >
              <Check className="w-4 h-4" />
              Confirm
            </button>
            <button
              type="button"
              disabled={voiceState === 'EXECUTING'}
              onClick={onCancel}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#EAE5DA] bg-white text-[#292B27] text-sm font-medium hover:bg-[#FAF8F2] transition-colors cursor-pointer disabled:opacity-50"
            >
              <X className="w-4 h-4" />
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Clarification: Reminder Time Picker */}
      {voiceState === 'CLARIFICATION' && pendingReminderDraft && (
        <div className="rounded-2xl border border-[#E9A15B] bg-[#FFF9F2] p-4 space-y-3">
          <div className="flex items-start gap-2">
            <Clock className="w-4 h-4 text-[#9C5714] mt-0.5 shrink-0" />
            <div>
              <p className="text-xs font-semibold text-[#9C5714]">Specify Reminder Time</p>
              <p className="text-sm text-[#292B27] mt-0.5">
                {pendingReminderDraft.title} ({pendingReminderDraft.date})
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="time"
              value={reminderTimeInput}
              onChange={(e) => setReminderTimeInput(e.target.value)}
              className="px-3 py-2 rounded-xl border border-[#EAE5DA] bg-white text-sm font-mono-tabular text-[#292B27]"
            />
            <button
              type="button"
              onClick={() => onSubmitReminderTime(reminderTimeInput)}
              className="flex-1 px-4 py-2 rounded-xl bg-[#315C46] text-white text-sm font-medium hover:bg-[#274A38] cursor-pointer"
            >
              Continue with Time
            </button>
          </div>
        </div>
      )}

      {/* Assistant Response Display */}
      {assistantReply && !pendingConfirmation && (
        <div
          className={`rounded-xl border px-4 py-3 ${
            voiceState === 'CLARIFICATION'
              ? 'border-[#E9A15B] bg-[#FFF9F2]'
              : 'border-[#315C46]/20 bg-[#E6EFE6]/55'
          }`}
        >
          <p
            className={`text-[11px] font-semibold ${
              voiceState === 'CLARIFICATION' ? 'text-[#9C5714]' : 'text-[#315C46]'
            }`}
          >
            {voiceState === 'CLARIFICATION'
              ? 'Clarification Needed — Reply by Voice or Text'
              : 'Assistant Response'}
          </p>
          <p className="mt-1 text-sm text-[#292B27] leading-relaxed">{assistantReply}</p>
        </div>
      )}

      {/* Manual Command Input (Always Usable Fallback) */}
      <form onSubmit={handleManualSubmit} className="flex items-center gap-2">
        <input
          type="text"
          value={manualText}
          onChange={(e) => setManualText(e.target.value)}
          placeholder={
            language === 'te'
              ? 'లేదా ఇక్కడ తెలుగు / ఇంగ్లీష్‌లో టైప్ చేయండి...'
              : language === 'hi'
                ? 'या यहाँ हिंदी / अंग्रेजी में टाइप करें...'
                : 'Or type a command in English, Telugu, or Hindi...'
          }
          className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] text-sm text-[#292B27] placeholder:text-[#8C8F87] focus:outline-none focus:border-[#315C46] focus:bg-white transition-colors"
        />
        <button
          type="submit"
          disabled={!manualText.trim() || isBusy}
          aria-label="Send command"
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#315C46] text-white text-sm font-medium hover:bg-[#274A38] transition-colors cursor-pointer disabled:opacity-45 shrink-0"
        >
          <Send className="w-4 h-4" />
          <span className="hidden sm:inline">Send</span>
        </button>
      </form>

      {/* Quick Example Commands */}
      <div>
        <p className="text-[11px] font-medium text-[#6F726B] mb-2">
          Try a {LANGUAGE_LABELS[language].name} command
        </p>
        <div className="flex flex-wrap gap-1.5">
          {SAMPLE_COMMANDS[language].slice(0, expanded ? 5 : 3).map((cmd) => (
            <button
              key={cmd}
              type="button"
              disabled={isBusy}
              onClick={() => onSubmitText(cmd)}
              className="text-left text-xs px-3 py-1.5 rounded-lg border border-[#EAE5DA] bg-[#FAF8F2] text-[#3F423C] hover:border-[#315C46]/40 hover:bg-[#E6EFE6]/50 transition-colors cursor-pointer disabled:opacity-50"
            >
              {cmd}
            </button>
          ))}
        </div>
      </div>

      {/* Conversation History */}
      <div className="border-t border-[#EAE5DA] pt-4">
        <div className="flex items-center justify-between mb-2.5">
          <h3 className="text-xs font-semibold text-[#5C5F58]">Conversation History</h3>
          <span className="text-[11px] text-[#8C8F87] font-mono-tabular">
            {conversationLogs.length} turns
          </span>
        </div>

        <div
          className={`space-y-2.5 overflow-y-auto pr-1 ${
            expanded ? 'max-h-96' : 'max-h-56'
          }`}
        >
          {conversationLogs.length === 0 ? (
            <p className="text-xs text-[#8C8F87] py-4 text-center">
              No voice interactions yet. Tap Start Listening or select a sample command above.
            </p>
          ) : (
            conversationLogs.slice(-20).map((entry) => (
              <div
                key={entry.id}
                className={`rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
                  entry.role === 'user'
                    ? 'bg-[#FAF8F2] border border-[#EAE5DA] text-[#292B27] ml-4'
                    : 'bg-[#E6EFE6]/55 border border-[#315C46]/15 text-[#292B27] mr-4'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1 text-[10px] text-[#6F726B]">
                  <span className="font-semibold">
                    {entry.role === 'user' ? 'You' : 'VOICE AGENT'}
                  </span>
                  <span>
                    {LANGUAGE_LABELS[entry.language]?.native || entry.language} · {entry.status.replace('_', ' ')}
                  </span>
                </div>
                <p>{entry.transcript}</p>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
