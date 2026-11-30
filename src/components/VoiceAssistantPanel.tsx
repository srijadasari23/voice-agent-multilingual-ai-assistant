import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  Clock,
  Loader2,
  Mic,
  MicOff,
  RefreshCw,
  Send,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  ConversationLog,
  GeminiVoiceName,
  Language,
  LiveConnectionState,
  PendingVoiceConfirmation,
  VoiceState,
} from '../types/business';
import { formatINR, LANGUAGE_LABELS, SAMPLE_COMMANDS } from '../lib/translations';
import { WaveformVisualizer } from './WaveformVisualizer';

interface VoiceAssistantPanelProps {
  voiceState: VoiceState;
  connectionState: LiveConnectionState;
  statusMessage: string;
  micAvailable: boolean;
  isMuted: boolean;
  voiceName: GeminiVoiceName;
  volume: number;
  onChangeVolume: (val: number) => void;
  onToggleMute: () => void;
  onRetryConnection: () => void;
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

const DISPLAY_STATES: Array<{ key: 'READY' | 'LISTENING' | 'THINKING' | 'SPEAKING' | 'ERROR'; label: string }> = [
  { key: 'READY', label: 'READY' },
  { key: 'LISTENING', label: 'LISTENING' },
  { key: 'THINKING', label: 'THINKING' },
  { key: 'SPEAKING', label: 'SPEAKING' },
  { key: 'ERROR', label: 'ERROR' },
];

function mapToDisplayState(
  voiceState: VoiceState,
  isSpeaking: boolean
): 'READY' | 'LISTENING' | 'THINKING' | 'SPEAKING' | 'ERROR' {
  if (voiceState === 'ERROR') return 'ERROR';
  if (voiceState === 'ASSISTANT_SPEAKING' || isSpeaking) return 'SPEAKING';
  if (voiceState === 'PROCESSING' || voiceState === 'EXECUTING') return 'THINKING';
  if (voiceState === 'LISTENING' || voiceState === 'INTERRUPTED') return 'LISTENING';
  return 'READY';
}

export const VoiceAssistantPanel: React.FC<VoiceAssistantPanelProps> = ({
  voiceState,
  connectionState,
  statusMessage,
  micAvailable,
  isMuted,
  voiceName,
  volume,
  onChangeVolume,
  onToggleMute,
  onRetryConnection,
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

  const isSessionActive =
    voiceState === 'LISTENING' ||
    voiceState === 'ASSISTANT_SPEAKING' ||
    voiceState === 'INTERRUPTED' ||
    connectionState === 'connected' ||
    connectionState === 'connecting' ||
    connectionState === 'reconnecting';

  const isBusy =
    voiceState === 'PROCESSING' ||
    voiceState === 'EXECUTING' ||
    connectionState === 'connecting';

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualText.trim() || voiceState === 'EXECUTING') return;
    onSubmitText(manualText.trim());
    setManualText('');
  };

  const connectionBadge = (() => {
    switch (connectionState) {
      case 'connected':
        return {
          label: 'Live Connected',
          cls: 'bg-[#E6EFE6] border-[#315C46]/25 text-[#315C46]',
          icon: <Wifi className="w-3 h-3" />,
        };
      case 'connecting':
        return {
          label: 'Connecting...',
          cls: 'bg-[#FFF9F2] border-[#E9A15B]/45 text-[#9C5714]',
          icon: <Loader2 className="w-3 h-3 animate-spin" />,
        };
      case 'reconnecting':
        return {
          label: 'Reconnecting...',
          cls: 'bg-[#FFF9F2] border-[#E9A15B] text-[#9C5714]',
          icon: <RefreshCw className="w-3 h-3 animate-spin" />,
        };
      case 'fallback':
        return {
          label: 'Text / Fallback',
          cls: 'bg-[#FAF8F2] border-[#EAE5DA] text-[#5C5F58]',
          icon: <WifiOff className="w-3 h-3" />,
        };
      default:
        return {
          label: 'Ready',
          cls: 'bg-[#FAF8F2] border-[#EAE5DA] text-[#5C5F58]',
          icon: <Mic className="w-3 h-3" />,
        };
    }
  })();

  return (
    <div className="bg-white border border-[#EAE5DA] rounded-2xl p-5 sm:p-6 flex flex-col gap-5">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="font-display text-lg font-bold text-[#292B27]">
              AI Voice Assistant
            </h2>
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[11px] font-medium ${connectionBadge.cls}`}
            >
              {connectionBadge.icon}
              <span>{connectionBadge.label}</span>
            </span>
          </div>
          <p className="text-xs text-[#6F726B] mt-0.5">
            Language:{' '}
            <span className="font-semibold text-[#315C46]">
              {LANGUAGE_LABELS[language].name} ({LANGUAGE_LABELS[language].native})
            </span>{' '}
            · Voice: <span className="font-medium text-[#292B27]">{voiceName}</span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleVoice}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
              voiceEnabled
                ? 'bg-[#E6EFE6] border-[#315C46]/20 text-[#315C46]'
                : 'bg-[#FFF9F2] border-[#E9A15B] text-[#9C5714]'
            }`}
          >
            {voiceEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span>{voiceEnabled ? 'Mute Voice' : 'Resume Voice'}</span>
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

      {/* Real-Time Voice State Bar */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1" aria-label="Voice assistant state">
        {DISPLAY_STATES.map((step) => {
          const active = mapToDisplayState(voiceState, isSpeaking) === step.key;
          return (
            <span
              key={step.key}
              className={`px-2.5 py-1 rounded-lg text-[10px] font-mono-tabular font-medium whitespace-nowrap transition-colors border ${
                active
                  ? step.key === 'ERROR'
                    ? 'bg-red-50 border-red-200 text-red-800'
                    : step.key === 'SPEAKING' || step.key === 'THINKING'
                      ? 'bg-[#E9A15B] border-[#E9A15B] text-[#292B27]'
                      : 'bg-[#315C46] border-[#315C46] text-white'
                  : 'bg-[#FAF8F2] border-[#EAE5DA] text-[#8C8F87]'
              }`}
            >
              {step.label}
            </span>
          );
        })}
        {(voiceState === 'CONFIRMATION' || voiceState === 'CLARIFICATION') && (
          <span className="px-2 py-1 rounded-lg text-[10px] font-mono-tabular font-medium whitespace-nowrap border bg-[#E9A15B] border-[#E9A15B] text-[#292B27]">
            {voiceState}
          </span>
        )}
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

      {/* Center Microphone & Live Voice Controls */}
      <div className="flex flex-col items-center justify-center py-4 px-4 rounded-2xl bg-[#FAF8F2] border border-[#EAE5DA]">
        <button
          type="button"
          disabled={voiceState === 'EXECUTING' || connectionState === 'connecting'}
          onClick={isSessionActive ? onStopListening : onStartListening}
          aria-label={isSessionActive ? 'Stop listening' : 'Start listening'}
          className={`relative w-20 h-20 rounded-full flex items-center justify-center transition-transform duration-200 cursor-pointer disabled:opacity-50 ${
            isSessionActive
              ? voiceState === 'ASSISTANT_SPEAKING'
                ? 'bg-[#E9A15B] text-[#292B27] scale-105 shadow-lg'
                : 'bg-[#E9A15B] text-[#292B27] scale-105 shadow-lg'
              : isBusy
                ? 'bg-[#315C46]/80 text-white'
                : 'bg-[#315C46] text-white hover:bg-[#274A38] hover:scale-105 shadow-md'
          }`}
        >
          {isSessionActive && !isMuted && (
            <span className="absolute inset-0 rounded-full border-4 border-[#E9A15B]/45 animate-ping" />
          )}
          {isBusy ? (
            <Loader2 className="w-8 h-8 animate-spin" />
          ) : isSessionActive ? (
            <Square className="w-7 h-7 fill-current" />
          ) : isSpeechSupported && micAvailable ? (
            <Mic className="w-8 h-8" />
          ) : (
            <MicOff className="w-7 h-7" />
          )}
        </button>

        {/* Live Status Pill */}
        <p className="mt-3 text-xs font-semibold text-[#315C46]" aria-live="polite">
          {statusMessage}
        </p>

        {/* Primary Action Buttons */}
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            disabled={isSessionActive || isBusy}
            onClick={onStartListening}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#315C46] text-white text-xs font-medium hover:bg-[#274A38] transition-colors cursor-pointer disabled:opacity-45 whitespace-nowrap"
          >
            <Mic className="w-3.5 h-3.5" />
            Start Conversation
          </button>

          <button
            type="button"
            disabled={!isSessionActive}
            onClick={onToggleMute}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-medium transition-colors cursor-pointer disabled:opacity-45 whitespace-nowrap ${
              isMuted
                ? 'border-[#E9A15B] bg-[#FFF9F2] text-[#9C5714]'
                : 'border-[#EAE5DA] bg-white text-[#292B27] hover:bg-[#FAF8F2]'
            }`}
          >
            {isMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
            {isMuted ? 'Unmute Mic' : 'Mute Mic'}
          </button>

          <button
            type="button"
            disabled={!isSessionActive}
            onClick={onStopListening}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#EAE5DA] bg-white text-[#292B27] text-xs font-medium hover:bg-[#FAF8F2] transition-colors cursor-pointer disabled:opacity-45 whitespace-nowrap"
          >
            <Square className="w-3.5 h-3.5" />
            Stop
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={onRetryConnection}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#315C46]/30 bg-[#E6EFE6] text-[#315C46] text-xs font-medium hover:bg-[#D7E7D7] transition-colors cursor-pointer disabled:opacity-45 whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Restart
          </button>
        </div>

        {/* Real Audio Level Visualizer */}
        <div className="w-full mt-4">
          <WaveformVisualizer
            levels={audioLevels}
            state={voiceState}
            isSpeaking={isSpeaking}
          />
        </div>

        {/* Speaker Volume Slider */}
        <div className="w-full mt-3 flex items-center gap-3 px-1">
          <Volume2 className="w-3.5 h-3.5 text-[#6F726B] shrink-0" />
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={voiceEnabled ? volume : 0}
            onChange={(e) => onChangeVolume(Number(e.target.value))}
            aria-label="Assistant speaker volume"
            className="flex-1 accent-[#315C46] cursor-pointer h-1.5"
          />
          <span className="text-[11px] font-mono-tabular text-[#6F726B] w-8 text-right">
            {Math.round((voiceEnabled ? volume : 0) * 100)}%
          </span>
        </div>

        <p className="mt-2 text-[11px] text-[#6F726B] text-center">
          {isSpeechSupported && micAvailable
            ? 'Real-time voice conversation in Telugu, Hindi, English, or mixed phrasing. Speak naturally or interrupt anytime.'
            : 'Microphone unavailable in this browser. Type your command below in Telugu, Hindi, or English.'}
        </p>
      </div>

      {/* Live Speech Transcription */}
      {interimTranscript && (
        <div className="rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] px-4 py-3">
          <p className="text-[11px] font-medium text-[#6F726B]">Live User Transcription</p>
          <p className="mt-1 text-sm text-[#292B27]">{interimTranscript}</p>
        </div>
      )}

      {/* Error Display */}
      {errorMessage && (
        <div className="flex items-start justify-between gap-2.5 rounded-xl border border-red-200 bg-red-50/70 px-4 py-3 text-sm text-red-900">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <p className="leading-snug">{errorMessage}</p>
          </div>
          <button
            type="button"
            onClick={onRetryConnection}
            className="shrink-0 text-xs font-semibold text-red-800 hover:underline cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Pending Confirmation Card */}
      {pendingConfirmation && (
        <div className="rounded-2xl border border-[#E9A15B] bg-[#FFF9F2] p-4 space-y-3">
          <div>
            <p className="text-xs font-semibold text-[#9C5714]">
              Confirmation Required — Tap Confirm or Say &ldquo;Yes&rdquo;
            </p>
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
          disabled={!manualText.trim() || voiceState === 'EXECUTING'}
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
              disabled={voiceState === 'EXECUTING'}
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
                    {LANGUAGE_LABELS[entry.language]?.native || entry.language} ·{' '}
                    {entry.status.replace('_', ' ')}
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
