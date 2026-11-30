import { useCallback, useEffect, useRef, useState } from 'react';
import type { Language } from '../types/business';
import { LANGUAGE_LABELS } from '../lib/translations';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
  message?: string;
}

interface SpeechRecognitionLike extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function useVoiceEngine(options: {
  language: Language;
  voiceEnabled: boolean;
  onFinalTranscript: (transcript: string) => void;
}) {
  const { language, voiceEnabled, onFinalTranscript } = options;
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [micError, setMicError] = useState<string | null>(null);
  const [audioLevels, setAudioLevels] = useState<number[]>(new Array(16).fill(0.18));

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const finalBufferRef = useRef('');
  const manualStopRef = useRef(false);
  const onFinalRef = useRef(onFinalTranscript);
  onFinalRef.current = onFinalTranscript;

  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastSubmittedRef = useRef<{ text: string; at: number }>({ text: '', at: 0 });

  const isSpeechSupported = Boolean(getSpeechRecognitionCtor());
  const isTtsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  const stopAudioMeter = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setAudioLevels(new Array(16).fill(0.18));
  }, []);

  const startAudioMeter = useCallback(async () => {
    try {
      if (!navigator.mediaDevices?.getUserMedia) return;
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      source.connect(analyser);
      const dataArray = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        analyser.getByteFrequencyData(dataArray);
        const bars: number[] = [];
        for (let i = 0; i < 16; i++) {
          const val = dataArray[i] || 0;
          bars.push(Math.max(0.16, Math.min(1, val / 170)));
        }
        setAudioLevels(bars);
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();
    } catch {
      // Fallback animated bars handled in UI when mic stream is shared exclusively
    }
  }, []);

  const stopSpeaking = useCallback(() => {
    if (isTtsSupported) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  }, [isTtsSupported]);

  const speak = useCallback(
    (text: string, overrideLang?: Language) => {
      if (!voiceEnabled || !isTtsSupported || !text.trim()) return;
      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        const targetLang = overrideLang || language;
        const bcp47 = LANGUAGE_LABELS[targetLang].bcp47;
        utterance.lang = bcp47;
        utterance.rate = 0.98;
        utterance.pitch = 1.0;

        const voices = window.speechSynthesis.getVoices();
        const exactVoice =
          voices.find((v) => v.lang.toLowerCase() === bcp47.toLowerCase()) ||
          voices.find((v) => v.lang.toLowerCase().startsWith(targetLang)) ||
          voices.find((v) => v.lang.toLowerCase().includes('in'));
        if (exactVoice) {
          utterance.voice = exactVoice;
        }

        utterance.onstart = () => setIsSpeaking(true);
        utterance.onend = () => setIsSpeaking(false);
        utterance.onerror = () => setIsSpeaking(false);
        window.speechSynthesis.speak(utterance);
      } catch {
        setIsSpeaking(false);
      }
    },
    [voiceEnabled, isTtsSupported, language]
  );

  const stopListening = useCallback(() => {
    manualStopRef.current = true;
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors if already ended
      }
    }
    stopAudioMeter();
    setIsListening(false);
  }, [stopAudioMeter]);

  const startListening = useCallback(async () => {
    setMicError(null);
    stopSpeaking();

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setMicError(
        'Voice recognition is not supported in this browser. You can type your command below in Telugu, Hindi, or English.'
      );
      return;
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setMicError('You appear to be offline. Please reconnect to use speech recognition.');
      return;
    }

    // Request mic permission proactively so permission denials are caught clearly
    if (navigator.mediaDevices?.getUserMedia) {
      try {
        const permStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        permStream.getTracks().forEach((t) => t.stop());
      } catch (err) {
        const msg =
          err instanceof Error && err.name === 'NotAllowedError'
            ? 'Microphone access was denied. Please allow microphone permissions in your browser settings or type your command below.'
            : 'Unable to access microphone. Please check your audio device or type your command below.';
        setMicError(msg);
        return;
      }
    }

    try {
      if (recognitionRef.current) {
        recognitionRef.current.abort();
      }
    } catch {
      // Ignore abort errors
    }

    const recognition = new Ctor();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognition.lang = LANGUAGE_LABELS[language].bcp47;

    finalBufferRef.current = '';
    manualStopRef.current = false;
    setInterimTranscript('');

    recognition.onstart = () => {
      setIsListening(true);
      const isMobile =
        typeof navigator !== 'undefined' &&
        /android|iphone|ipad|ipod/i.test(navigator.userAgent);
      if (!isMobile) {
        void startAudioMeter();
      }
    };

    recognition.onresult = (event: SpeechRecognitionEventLike) => {
      let interim = '';
      let finalChunk = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const text = result[0]?.transcript || '';
        if (result.isFinal) {
          finalChunk += text + ' ';
        } else {
          interim += text;
        }
      }
      if (finalChunk) {
        finalBufferRef.current = (finalBufferRef.current + ' ' + finalChunk).trim();
      }
      setInterimTranscript((finalBufferRef.current + ' ' + interim).trim());
    };

    recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
      stopAudioMeter();
      setIsListening(false);
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setMicError(
          'Microphone permission is blocked. Enable microphone access in your browser bar or enter your command manually.'
        );
      } else if (event.error === 'no-speech') {
        setMicError("Sorry, I didn't hear anything. Please tap the microphone and speak again.");
      } else if (event.error === 'audio-capture') {
        setMicError('No microphone device was detected. Please connect a mic or type your command.');
      } else if (event.error === 'network') {
        setMicError('Speech recognition network error. Check your internet connection and try again.');
      } else if (event.error !== 'aborted') {
        setMicError("Sorry, I couldn't understand. Please try again.");
      }
    };

    recognition.onend = () => {
      stopAudioMeter();
      setIsListening(false);
      const captured = finalBufferRef.current.trim();
      finalBufferRef.current = '';
      if (captured) {
        const normalized = captured.toLowerCase();
        const now = Date.now();
        if (
          lastSubmittedRef.current.text === normalized &&
          now - lastSubmittedRef.current.at < 2500
        ) {
          return;
        }
        lastSubmittedRef.current = { text: normalized, at: now };
        setInterimTranscript(captured);
        onFinalRef.current(captured);
      }
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      setIsListening(false);
      stopAudioMeter();
      setMicError('Could not start microphone listener. Please try again.');
    }
  }, [language, startAudioMeter, stopAudioMeter, stopSpeaking]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.abort();
      } catch {
        // Ignore
      }
      stopAudioMeter();
      stopSpeaking();
    };
  }, [stopAudioMeter, stopSpeaking]);

  return {
    isSpeechSupported,
    isTtsSupported,
    isListening,
    isSpeaking,
    interimTranscript,
    setInterimTranscript,
    micError,
    setMicError,
    audioLevels,
    startListening,
    stopListening,
    speak,
    stopSpeaking,
  };
}
