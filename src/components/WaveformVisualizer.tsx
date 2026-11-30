import React from 'react';
import type { VoiceState } from '../types/business';

interface WaveformVisualizerProps {
  levels: number[];
  state: VoiceState;
  isSpeaking: boolean;
}

export const WaveformVisualizer: React.FC<WaveformVisualizerProps> = ({
  levels,
  state,
  isSpeaking,
}) => {
  const isListening = state === 'LISTENING';
  const isAssistantSpeaking = state === 'ASSISTANT_SPEAKING' || isSpeaking;
  const isProcessing = state === 'PROCESSING' || state === 'EXECUTING';

  return (
    <div
      aria-hidden="true"
      className="flex items-center justify-center gap-1.5 h-12 px-4 rounded-xl bg-[#FAF8F2] border border-[#EAE5DA]"
    >
      {levels.map((level, idx) => {
        const barHeight =
          isListening || isAssistantSpeaking
            ? Math.max(18, Math.round(level * 100))
            : isProcessing
              ? 34 + ((idx * 17) % 44)
              : 16;

        const barColor = isListening
          ? 'bg-[#315C46]'
          : isAssistantSpeaking || isProcessing
            ? 'bg-[#E9A15B]'
            : state === 'ERROR'
              ? 'bg-red-300'
              : 'bg-[#D6D0C2]';

        return (
          <span
            key={idx}
            className={`w-1 rounded-full transition-all duration-100 ${barColor} ${
              isProcessing ? 'voice-bar' : ''
            }`}
            style={{
              height: `${barHeight}%`,
              animationDelay: `${idx * 55}ms`,
            }}
          />
        );
      })}
    </div>
  );
};
