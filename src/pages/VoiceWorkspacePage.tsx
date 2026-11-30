import React from 'react';
import { Globe, MessageSquareText, Mic } from 'lucide-react';
import type {
  ConversationLog,
  GeminiVoiceName,
  Language,
  LiveConnectionState,
  PendingVoiceConfirmation,
  VoiceState,
} from '../types/business';
import { SAMPLE_COMMANDS } from '../lib/translations';
import { VoiceAssistantPanel } from '../components/VoiceAssistantPanel';

interface VoiceWorkspacePageProps {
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
}

export const VoiceWorkspacePage: React.FC<VoiceWorkspacePageProps> = (props) => {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-7">
        <VoiceAssistantPanel {...props} expanded />
      </div>

      <div className="lg:col-span-5 space-y-6">
        <div className="bg-white border border-[#EAE5DA] rounded-2xl p-6">
          <div className="flex items-center gap-2.5">
            <Globe className="w-5 h-5 text-[#315C46]" />
            <h2 className="font-display text-base font-bold text-[#292B27]">
              Multilingual Voice Command Guide
            </h2>
          </div>
          <p className="mt-2 text-xs text-[#5C5F58] leading-relaxed">
            Click any phrase below to test it immediately, or speak naturally in Telugu, Hindi, English, or mixed phrasing.
          </p>

          <div className="mt-5 space-y-5">
            {(
              [
                { code: 'te' as Language, title: 'Telugu (తెలుగు)' },
                { code: 'hi' as Language, title: 'Hindi (हिन्दी)' },
                { code: 'en' as Language, title: 'English' },
              ] as const
            ).map((group) => (
              <div key={group.code} className="space-y-2">
                <h3 className="text-xs font-semibold text-[#315C46]">{group.title}</h3>
                <div className="space-y-1.5">
                  {SAMPLE_COMMANDS[group.code].map((phrase) => (
                    <button
                      key={phrase}
                      type="button"
                      onClick={() => {
                        props.onChangeLanguage(group.code);
                        props.onSubmitText(phrase);
                      }}
                      className="w-full text-left px-3.5 py-2.5 rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] text-xs text-[#292B27] hover:border-[#315C46]/40 hover:bg-[#E6EFE6]/50 transition-colors cursor-pointer"
                    >
                      {phrase}
                    </button>
                  ))}
                </div>
              </div>
            ))}

            <div className="space-y-2 pt-2 border-t border-[#EAE5DA]">
              <h3 className="text-xs font-semibold text-[#315C46]">Mixed-Language Commands</h3>
              <button
                type="button"
                onClick={() => props.onSubmitText('Today sales 2500 rupees record cheyyi.')}
                className="w-full text-left px-3.5 py-2.5 rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] text-xs text-[#292B27] hover:border-[#315C46]/40 hover:bg-[#E6EFE6]/50 transition-colors cursor-pointer"
              >
                Today sales 2500 rupees record cheyyi.
              </button>
              <button
                type="button"
                onClick={() => props.onSubmitText('Ramesh khata mein 500 rupees credit add karo.')}
                className="w-full text-left px-3.5 py-2.5 rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] text-xs text-[#292B27] hover:border-[#315C46]/40 hover:bg-[#E6EFE6]/50 transition-colors cursor-pointer"
              >
                Ramesh khata mein 500 rupees credit add karo.
              </button>
            </div>
          </div>
        </div>

        <div className="bg-white border border-[#EAE5DA] rounded-2xl p-6 space-y-3">
          <div className="flex items-center gap-2.5">
            <Mic className="w-4 h-4 text-[#E9A15B]" />
            <h3 className="font-display text-sm font-bold text-[#292B27]">
              Microphone &amp; Browser Compatibility
            </h3>
          </div>
          <p className="text-xs text-[#5C5F58] leading-relaxed">
            Browser security restricts background microphone access before you interact. Tap <strong>Start Conversation</strong> when ready to talk—your voice streams in real time to Gemini Live, and replies play directly through your speakers. If microphone access is unavailable, type in the input bar to receive spoken AI responses.
          </p>
          <div className="flex items-center gap-2 text-xs text-[#315C46] pt-1">
            <MessageSquareText className="w-4 h-4 shrink-0" />
            <span>Every confirmed voice command writes atomically with duplicate protection.</span>
          </div>
        </div>
      </div>
    </div>
  );
};
