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
  const isActive = state === 'LISTENING' || state === 'PROCESSING' || isSpeaking;

  return (
    <div
      aria-hidden="true"
      className="flex items-center justify-center gap-1.5 h-12 px-4 rounded-xl bg-[#FAF8F2] border border-[#EAE5DA]"
    >
      {levels.map((level, idx) => {
        const barHeight =
          state === 'LISTENING'
            ? Math.max(20, Math.round(level * 100))
            : state === 'PROCESSING' || isSpeaking
              ? 35 + ((idx * 19) % 55)
              : 18;
        const barColor =
          state === 'LISTENING'
            ? 'bg-[#315C46]'
            : state === 'PROCESSING' || isSpeaking
              ? 'bg-[#E9A15B]'
              : 'bg-[#D6D0C2]';

        return (
          <span
            key={idx}
            className={`w-1 rounded-full transition-all duration-150 ${barColor} ${
              isActive && state !== 'LISTENING' ? 'voice-bar' : ''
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
