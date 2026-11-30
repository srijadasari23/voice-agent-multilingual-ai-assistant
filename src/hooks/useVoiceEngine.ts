import { useCallback, useEffect, useRef, useState } from 'react';
import { auth } from '../lib/firebase';
import { LANGUAGE_LABELS } from '../lib/translations';
import type { GeminiVoiceName, Language, LiveConnectionState } from '../types/business';

export interface LiveToolCallPayload {
  callId: string;
  name: string;
  args: Record<string, unknown>;
}

export interface LivePendingConfirmationPayload {
  callId: string;
  clientRequestId: string;
  name: string;
  args: Record<string, unknown>;
  summary: string;
}

export interface LiveExecutePendingPayload {
  callId: string;
  clientRequestId: string;
  name: string;
  args: Record<string, unknown>;
}

interface UseVoiceEngineOptions {
  language: Language;
  businessName: string;
  voiceEnabled: boolean;
  voiceName: GeminiVoiceName;
  volume: number;
  onInputTranscription?: (text: string, finished: boolean) => void;
  onOutputTranscription?: (text: string, finished: boolean) => void;
  onTurnComplete?: () => void;
  onInterrupted?: () => void;
  onToolCall?: (payload: LiveToolCallPayload) => Promise<Record<string, unknown>>;
  onPendingConfirmation?: (payload: LivePendingConfirmationPayload) => void;
  onExecutePendingConfirmation?: (
    payload: LiveExecutePendingPayload
  ) => Promise<Record<string, unknown>>;
  onCancelPendingConfirmation?: (callId: string) => Promise<Record<string, unknown>>;
  onLiveError?: (message: string) => void;
}

const INLINE_WORKLET_CODE = `
class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._targetRate = 16000;
    this._frameSize = 1024;
    this._buffer = new Float32Array(this._frameSize);
    this._bufferIndex = 0;
    this._phase = 0;
    this._lastSample = 0;
    this._hasLastSample = false;
  }
  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0) return true;
    const primary = input[0];
    if (!primary || primary.length === 0) return true;
    const numChannels = input.length;
    const blockLen = primary.length;
    const mono = numChannels === 1 ? primary : new Float32Array(blockLen);
    if (numChannels > 1) {
      for (let i = 0; i < blockLen; i++) {
        let sum = 0;
        for (let ch = 0; ch < numChannels; ch++) sum += input[ch][i] || 0;
        mono[i] = sum / numChannels;
      }
    }
    if (sampleRate === this._targetRate) {
      for (let i = 0; i < blockLen; i++) this._pushSample(mono[i]);
    } else {
      const ratio = sampleRate / this._targetRate;
      if (!this._hasLastSample) { this._lastSample = mono[0]; this._hasLastSample = true; }
      let pos = this._phase;
      while (pos < blockLen) {
        const idx = Math.floor(pos);
        const frac = pos - idx;
        const s0 = idx === 0 ? this._lastSample : mono[idx - 1];
        const s1 = mono[idx];
        this._pushSample(s0 + (s1 - s0) * frac);
        pos += ratio;
      }
      this._phase = pos - blockLen;
      this._lastSample = mono[blockLen - 1];
    }
    return true;
  }
  _pushSample(sample) {
    this._buffer[this._bufferIndex++] = sample;
    if (this._bufferIndex < this._frameSize) return;
    const pcmBuffer = new ArrayBuffer(this._frameSize * 2);
    const view = new DataView(pcmBuffer);
    let sumSq = 0;
    for (let i = 0; i < this._frameSize; i++) {
      const clamped = Math.max(-1, Math.min(1, this._buffer[i]));
      sumSq += clamped * clamped;
      const int16 = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
      view.setInt16(i * 2, int16, true);
    }
    const rms = Math.sqrt(sumSq / this._frameSize);
    this._bufferIndex = 0;
    this.port.postMessage({ pcmBuffer, rms }, [pcmBuffer]);
  }
}
registerProcessor('pcm-capture-processor', PcmCaptureProcessor);
`;

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToUint8(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function buildAudioBarsFromRms(rms: number): number[] {
  const normalized = Math.min(1, Math.max(0.14, rms * 5.2));
  const weights = [0.42, 0.58, 0.72, 0.85, 0.96, 1.0, 0.9, 0.78, 0.82, 0.94, 1.0, 0.88, 0.74, 0.6, 0.48, 0.38];
  return weights.map((w, idx) => {
    const jitter = ((idx % 3) - 1) * 0.04;
    return Math.min(1, Math.max(0.14, normalized * w + jitter));
  });
}

function createSafeAudioContext(preferredSampleRate?: number): AudioContext {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (preferredSampleRate) {
    try {
      return new AudioCtx({ sampleRate: preferredSampleRate });
    } catch {
      return new AudioCtx();
    }
  }
  return new AudioCtx();
}

export function useVoiceEngine(options: UseVoiceEngineOptions) {
  const {
    language,
    businessName,
    voiceEnabled,
    voiceName,
    volume,
    onInputTranscription,
    onOutputTranscription,
    onTurnComplete,
    onInterrupted,
    onToolCall,
    onPendingConfirmation,
    onExecutePendingConfirmation,
    onCancelPendingConfirmation,
    onLiveError,
  } = options;

  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [connectionState, setConnectionState] = useState<LiveConnectionState>('disconnected');
  const [statusMessage, setStatusMessage] = useState<string>('Microphone ready');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [micError, setMicError] = useState<string | null>(null);
  const [micAvailable, setMicAvailable] = useState(true);
  const [audioLevels, setAudioLevels] = useState<number[]>(() => new Array(16).fill(0.14));

  const callbacksRef = useRef({
    onInputTranscription,
    onOutputTranscription,
    onTurnComplete,
    onInterrupted,
    onToolCall,
    onPendingConfirmation,
    onExecutePendingConfirmation,
    onCancelPendingConfirmation,
    onLiveError,
  });
  callbacksRef.current = {
    onInputTranscription,
    onOutputTranscription,
    onTurnComplete,
    onInterrupted,
    onToolCall,
    onPendingConfirmation,
    onExecutePendingConfirmation,
    onCancelPendingConfirmation,
    onLiveError,
  };

  const settingsRef = useRef({ language, businessName, voiceEnabled, voiceName, volume });
  settingsRef.current = { language, businessName, voiceEnabled, voiceName, volume };

  const wsRef = useRef<WebSocket | null>(null);
  const liveReadyRef = useRef(false);
  const sessionWantedRef = useRef(false);
  const isMutedRef = useRef(false);
  const reconnectAttemptRef = useRef(0);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputTurnBufferRef = useRef('');

  const mediaStreamRef = useRef<MediaStream | null>(null);
  const inputAudioCtxRef = useRef<AudioContext | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const silentGainRef = useRef<GainNode | null>(null);

  const outputAudioCtxRef = useRef<AudioContext | null>(null);
  const outputGainRef = useRef<GainNode | null>(null);
  const nextPlayTimeRef = useRef(0);
  const activeOutputSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const fallbackSourceRef = useRef<AudioBufferSourceNode | null>(null);

  const isTtsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const isAudioWorkletSupported =
    typeof window !== 'undefined' &&
    typeof AudioContext !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
      setMicAvailable(false);
      return;
    }

    const checkDevices = async () => {
      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const hasMic = devices.some((d) => d.kind === 'audioinput');
        setMicAvailable(hasMic);
        if (!hasMic && sessionWantedRef.current) {
          setMicError('Microphone disconnected. Please reconnect a microphone and try again.');
          setStatusMessage('Microphone disconnected');
        }
      } catch {
        // Ignore before user grants permission
      }
    };

    void checkDevices();
    navigator.mediaDevices.addEventListener?.('devicechange', checkDevices);
    return () => {
      navigator.mediaDevices.removeEventListener?.('devicechange', checkDevices);
    };
  }, []);

  // Keep output GainNode synced immediately when user mutes/unmutes assistant speaker or drags volume
  useEffect(() => {
    if (outputGainRef.current && outputAudioCtxRef.current) {
      const effectiveGain = voiceEnabled ? Math.max(0, Math.min(1, volume)) : 0;
      outputGainRef.current.gain.setValueAtTime(effectiveGain, outputAudioCtxRef.current.currentTime);
    }
  }, [volume, voiceEnabled]);

  const ensureOutputAudioContext = useCallback(() => {
    if (!outputAudioCtxRef.current || outputAudioCtxRef.current.state === 'closed') {
      const ctx = createSafeAudioContext(24000);
      const gain = ctx.createGain();
      const effectiveGain = settingsRef.current.voiceEnabled
        ? Math.max(0, Math.min(1, settingsRef.current.volume))
        : 0;
      gain.gain.setValueAtTime(effectiveGain, ctx.currentTime);
      gain.connect(ctx.destination);
      outputAudioCtxRef.current = ctx;
      outputGainRef.current = gain;
      nextPlayTimeRef.current = 0;
    }
    if (outputAudioCtxRef.current.state === 'suspended') {
      void outputAudioCtxRef.current.resume();
    }
    return outputAudioCtxRef.current;
  }, []);

  // Must be called synchronously inside click gesture to unlock speaker playback on Chrome/Safari/iOS
  const unlockSpeakerInUserGesture = useCallback(() => {
    try {
      const outCtx = ensureOutputAudioContext();
      const silentBuffer = outCtx.createBuffer(1, 1, outCtx.sampleRate);
      const src = outCtx.createBufferSource();
      src.buffer = silentBuffer;
      src.connect(outCtx.destination);
      src.start(0);
    } catch {
      // Ignore if browser restricts before interaction
    }
  }, [ensureOutputAudioContext]);

  const stopQueuedOutputAudio = useCallback(() => {
    for (const src of activeOutputSourcesRef.current) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Ignore already stopped sources
      }
    }
    activeOutputSourcesRef.current.clear();
    nextPlayTimeRef.current = 0;

    if (fallbackSourceRef.current) {
      try {
        fallbackSourceRef.current.stop();
        fallbackSourceRef.current.disconnect();
      } catch {
        // Ignore
      }
      fallbackSourceRef.current = null;
    }

    if (isTtsSupported) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  }, [isTtsSupported]);

  const enqueuePcm24kAudio = useCallback(
    (base64Pcm: string) => {
      if (!base64Pcm) return;
      const outCtx = ensureOutputAudioContext();
      const gainNode = outputGainRef.current;
      if (!gainNode) return;

      const bytes = base64ToUint8(base64Pcm);
      const sampleCount = Math.floor(bytes.byteLength / 2);
      if (sampleCount === 0) return;

      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const floatSamples = new Float32Array(sampleCount);
      let energySum = 0;
      for (let i = 0; i < sampleCount; i++) {
        const s = view.getInt16(i * 2, true) / 32768;
        floatSamples[i] = s;
        energySum += s * s;
      }

      // 24kHz PCM buffer; Web Audio natively resamples to outCtx.sampleRate without pitch shift
      const audioBuffer = outCtx.createBuffer(1, sampleCount, 24000);
      audioBuffer.copyToChannel(floatSamples, 0);

      const source = outCtx.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(gainNode);

      const now = outCtx.currentTime;
      const startAt = Math.max(now + 0.015, nextPlayTimeRef.current);
      nextPlayTimeRef.current = startAt + audioBuffer.duration;

      activeOutputSourcesRef.current.add(source);
      setIsSpeaking(true);

      const rms = Math.sqrt(energySum / sampleCount);
      if (rms > 0.004 && settingsRef.current.voiceEnabled) {
        setAudioLevels(buildAudioBarsFromRms(rms));
      }

      source.onended = () => {
        activeOutputSourcesRef.current.delete(source);
        if (activeOutputSourcesRef.current.size === 0) {
          setIsSpeaking(false);
          if (sessionWantedRef.current) {
            setStatusMessage(isMutedRef.current ? 'Microphone muted' : 'Listening...');
          }
        }
      };

      source.start(startAt);
    },
    [ensureOutputAudioContext]
  );

  const releaseMicrophonePipeline = useCallback(() => {
    if (workletNodeRef.current) {
      workletNodeRef.current.port.onmessage = null;
      try {
        workletNodeRef.current.disconnect();
      } catch {
        // Ignore
      }
      workletNodeRef.current = null;
    }
    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.disconnect();
      } catch {
        // Ignore
      }
      sourceNodeRef.current = null;
    }
    if (silentGainRef.current) {
      try {
        silentGainRef.current.disconnect();
      } catch {
        // Ignore
      }
      silentGainRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => {
        track.onended = null;
        track.stop();
      });
      mediaStreamRef.current = null;
    }
    if (inputAudioCtxRef.current && inputAudioCtxRef.current.state !== 'closed') {
      inputAudioCtxRef.current.close().catch(() => {});
      inputAudioCtxRef.current = null;
    }
    setAudioLevels(new Array(16).fill(0.14));
  }, []);

  const closeLiveSocket = useCallback(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    liveReadyRef.current = false;
    if (wsRef.current) {
      const ws = wsRef.current;
      wsRef.current = null;
      ws.onopen = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        ws.close(1000, 'Client stopped session');
      }
    }
  }, []);

  const stopListening = useCallback(() => {
    sessionWantedRef.current = false;
    reconnectAttemptRef.current = 0;
    inputTurnBufferRef.current = '';
    closeLiveSocket();
    releaseMicrophonePipeline();
    stopQueuedOutputAudio();
    setIsListening(false);
    setIsMuted(false);
    isMutedRef.current = false;
    setConnectionState('disconnected');
    setStatusMessage('Microphone ready');
  }, [closeLiveSocket, releaseMicrophonePipeline, stopQueuedOutputAudio]);

  const openLiveWebSocket = useCallback(async () => {
    if (!auth.currentUser) {
      throw new Error('Please sign in first to use the live voice assistant.');
    }

    const token = await auth.currentUser.getIdToken();
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/api/live`;

    closeLiveSocket();
    setConnectionState(reconnectAttemptRef.current > 0 ? 'reconnecting' : 'connecting');
    setStatusMessage(
      reconnectAttemptRef.current > 0
        ? 'Connection lost. Reconnecting...'
        : 'Connecting live voice assistant...'
    );

    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;
      let settled = false;

      const connectTimeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          ws.close();
          reject(new Error('Live voice server timed out.'));
        }
      }, 15000);

      ws.onopen = () => {
        const now = new Date();
        const localDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
        const localTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

        ws.send(
          JSON.stringify({
            type: 'init',
            token,
            preferredLanguage: settingsRef.current.language,
            voiceName: settingsRef.current.voiceName,
            businessName: settingsRef.current.businessName,
            localDate,
            localTime,
          })
        );
      };

      ws.onmessage = (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(event.data)) as Record<string, unknown>;
        } catch {
          return;
        }

        const msgType = typeof msg.type === 'string' ? msg.type : '';

        if (msgType === 'ready') {
          clearTimeout(connectTimeout);
          liveReadyRef.current = true;
          reconnectAttemptRef.current = 0;
          setConnectionState('connected');
          setStatusMessage(isMutedRef.current ? 'Microphone muted' : 'Listening...');
          if (!settled) {
            settled = true;
            resolve();
          }
          return;
        }

        if (msgType === 'audio' && typeof msg.data === 'string') {
          setStatusMessage('Assistant is speaking...');
          enqueuePcm24kAudio(msg.data);
          return;
        }

        if (msgType === 'input_transcription') {
          const text = typeof msg.text === 'string' ? msg.text : '';
          const finished = Boolean(msg.finished);
          if (text) {
            inputTurnBufferRef.current = `${inputTurnBufferRef.current}${text}`;
            setInterimTranscript(inputTurnBufferRef.current.trim());
          }
          callbacksRef.current.onInputTranscription?.(text, finished);
          if (finished) {
            inputTurnBufferRef.current = '';
            if (activeOutputSourcesRef.current.size === 0) {
              setStatusMessage('Thinking...');
            }
          }
          return;
        }

        if (msgType === 'output_transcription') {
          const text = typeof msg.text === 'string' ? msg.text : '';
          const finished = Boolean(msg.finished);
          callbacksRef.current.onOutputTranscription?.(text, finished);
          return;
        }

        if (msgType === 'interrupted') {
          stopQueuedOutputAudio();
          setStatusMessage('Interrupted — Listening...');
          callbacksRef.current.onInterrupted?.();
          return;
        }

        if (msgType === 'turn_complete') {
          inputTurnBufferRef.current = '';
          callbacksRef.current.onTurnComplete?.();
          if (activeOutputSourcesRef.current.size === 0 && sessionWantedRef.current) {
            setStatusMessage(isMutedRef.current ? 'Microphone muted' : 'Listening...');
          }
          return;
        }

        if (msgType === 'tool_call') {
          const callId = String(msg.callId || '');
          const name = String(msg.name || '');
          const args = (msg.args || {}) as Record<string, unknown>;
          setStatusMessage('Checking business records...');
          void (async () => {
            const result = callbacksRef.current.onToolCall
              ? await callbacksRef.current.onToolCall({ callId, name, args })
              : { ok: false, error: 'Tool executor unavailable.' };
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'tool_result', callId, result }));
            }
          })();
          return;
        }

        if (msgType === 'pending_confirmation') {
          callbacksRef.current.onPendingConfirmation?.({
            callId: String(msg.callId || ''),
            clientRequestId: String(msg.clientRequestId || ''),
            name: String(msg.name || ''),
            args: (msg.args || {}) as Record<string, unknown>,
            summary: String(msg.summary || ''),
          });
          return;
        }

        if (msgType === 'execute_pending_confirmation') {
          const callId = String(msg.callId || '');
          const payload: LiveExecutePendingPayload = {
            callId,
            clientRequestId: String(msg.clientRequestId || ''),
            name: String(msg.name || ''),
            args: (msg.args || {}) as Record<string, unknown>,
          };
          setStatusMessage('Saving confirmed entry...');
          void (async () => {
            const result = callbacksRef.current.onExecutePendingConfirmation
              ? await callbacksRef.current.onExecutePendingConfirmation(payload)
              : { ok: false, error: 'Executor unavailable.' };
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'tool_result', callId, result }));
            }
          })();
          return;
        }

        if (msgType === 'cancel_pending_confirmation') {
          const callId = String(msg.callId || '');
          void (async () => {
            const result = callbacksRef.current.onCancelPendingConfirmation
              ? await callbacksRef.current.onCancelPendingConfirmation(callId)
              : { cancelled: true };
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'tool_result', callId, result }));
            }
          })();
          return;
        }

        if (msgType === 'error') {
          const errMsg = typeof msg.message === 'string' ? msg.message : 'Live voice connection error.';
          clearTimeout(connectTimeout);
          setMicError(errMsg);
          callbacksRef.current.onLiveError?.(errMsg);
          if (!settled) {
            settled = true;
            reject(new Error(errMsg));
          }
          return;
        }

        if (msgType === 'session_closed') {
          const reason = typeof msg.reason === 'string' ? msg.reason : 'Live voice session closed.';
          if (!settled) {
            clearTimeout(connectTimeout);
            settled = true;
            reject(new Error(reason));
          }
        }
      };

      ws.onerror = () => {
        clearTimeout(connectTimeout);
        if (!settled) {
          settled = true;
          reject(new Error('Could not connect to live voice WebSocket.'));
        }
      };

      ws.onclose = (ev) => {
        clearTimeout(connectTimeout);
        liveReadyRef.current = false;
        if (!settled) {
          settled = true;
          reject(new Error(ev.reason || 'Live voice connection closed.'));
          return;
        }

        if (sessionWantedRef.current && ev.code !== 1000 && ev.code !== 1008 && ev.code !== 1011) {
          if (reconnectAttemptRef.current < 3) {
            const attempt = reconnectAttemptRef.current;
            reconnectAttemptRef.current += 1;
            setConnectionState('reconnecting');
            setStatusMessage('Connection lost. Reconnecting...');
            const delayMs = 1000 * Math.pow(2, attempt);
            reconnectTimerRef.current = setTimeout(() => {
              if (!sessionWantedRef.current) return;
              void openLiveWebSocket().catch((err) => {
                if (reconnectAttemptRef.current >= 3) {
                  const msg =
                    err instanceof Error
                      ? err.message
                      : 'Connection lost. Please tap Restart or use text input below.';
                  sessionWantedRef.current = false;
                  releaseMicrophonePipeline();
                  setIsListening(false);
                  setConnectionState('fallback');
                  setStatusMessage('Connection lost');
                  setMicError(msg);
                  callbacksRef.current.onLiveError?.(msg);
                }
              });
            }, delayMs);
          } else {
            sessionWantedRef.current = false;
            releaseMicrophonePipeline();
            setIsListening(false);
            setConnectionState('fallback');
            setStatusMessage('Connection lost');
            const msg = 'Connection lost after retries. Tap Restart or type your command below.';
            setMicError(msg);
            callbacksRef.current.onLiveError?.(msg);
          }
        }
      };
    });
  }, [closeLiveSocket, enqueuePcm24kAudio, releaseMicrophonePipeline, stopQueuedOutputAudio]);

  const startListening = useCallback(async () => {
    if (sessionWantedRef.current && wsRef.current?.readyState === WebSocket.OPEN) {
      return;
    }

    // Unlock AudioContext immediately inside the click gesture before any await
    unlockSpeakerInUserGesture();

    setMicError(null);
    stopQueuedOutputAudio();
    inputTurnBufferRef.current = '';

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setConnectionState('disconnected');
      setStatusMessage('Offline');
      setMicError('You appear to be offline. Connect to the internet to use the voice assistant.');
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof AudioContext === 'undefined') {
      setConnectionState('fallback');
      setStatusMessage('Microphone unsupported');
      setMicError(
        'Real-time microphone streaming is unavailable in this browser. Use the command input box below.'
      );
      return;
    }

    if (!auth.currentUser) {
      setMicError('Please sign in first to start the voice assistant.');
      return;
    }

    sessionWantedRef.current = true;
    reconnectAttemptRef.current = 0;
    setInterimTranscript('');
    setStatusMessage('Requesting microphone permission...');

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } catch (err) {
      sessionWantedRef.current = false;
      setConnectionState('disconnected');
      const errName = err instanceof Error ? err.name : '';
      let msg = 'Unable to access microphone. Please check your device or type your command below.';
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        msg =
          'Microphone permission required. Please allow microphone access in your browser settings, or type your command below.';
        setStatusMessage('Microphone permission required');
      } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        setMicAvailable(false);
        msg = 'No microphone detected. Please connect a microphone or type your command below.';
        setStatusMessage('No microphone found');
      } else if (errName === 'NotReadableError' || errName === 'TrackStartError') {
        msg = 'Microphone is busy in another application. Close the other app and tap Restart.';
        setStatusMessage('Microphone busy');
      }
      setMicError(msg);
      callbacksRef.current.onLiveError?.(msg);
      return;
    }

    mediaStreamRef.current = stream;
    setMicAvailable(true);

    const audioTrack = stream.getAudioTracks()[0];
    if (audioTrack) {
      audioTrack.onended = () => {
        if (sessionWantedRef.current) {
          stopListening();
          const disconnectMsg =
            'Microphone was disconnected. Reconnect your microphone and tap Start Conversation.';
          setMicError(disconnectMsg);
          setStatusMessage('Microphone disconnected');
          callbacksRef.current.onLiveError?.(disconnectMsg);
        }
      };
    }

    try {
      ensureOutputAudioContext();

      // Use native hardware sampleRate on input AudioContext so Firefox/Safari/Bluetooth never fail mismatch;
      // PcmCaptureProcessor resamples cleanly from any hardware rate to 16000 Hz PCM!
      const inCtx = createSafeAudioContext();
      inputAudioCtxRef.current = inCtx;
      if (inCtx.state === 'suspended') {
        await inCtx.resume();
      }

      if (!inCtx.audioWorklet) {
        throw new Error('AudioWorklet is not supported in this browser.');
      }

      try {
        await inCtx.audioWorklet.addModule('/audio-capture-worklet.js');
      } catch {
        const blobUrl = URL.createObjectURL(
          new Blob([INLINE_WORKLET_CODE], { type: 'application/javascript' })
        );
        try {
          await inCtx.audioWorklet.addModule(blobUrl);
        } finally {
          URL.revokeObjectURL(blobUrl);
        }
      }

      if (!sessionWantedRef.current) {
        releaseMicrophonePipeline();
        return;
      }

      const sourceNode = inCtx.createMediaStreamSource(stream);
      const workletNode = new AudioWorkletNode(inCtx, 'pcm-capture-processor');
      const silentGain = inCtx.createGain();
      silentGain.gain.setValueAtTime(0, inCtx.currentTime);

      workletNode.port.onmessage = (evt: MessageEvent<{ pcmBuffer?: ArrayBuffer; rms?: number }>) => {
        const { pcmBuffer, rms = 0 } = evt.data || {};
        if (!isMutedRef.current && activeOutputSourcesRef.current.size === 0) {
          setAudioLevels(buildAudioBarsFromRms(rms));
        } else if (isMutedRef.current && activeOutputSourcesRef.current.size === 0) {
          setAudioLevels(new Array(16).fill(0.14));
        }

        if (
          pcmBuffer &&
          !isMutedRef.current &&
          liveReadyRef.current &&
          wsRef.current?.readyState === WebSocket.OPEN
        ) {
          const base64 = uint8ToBase64(new Uint8Array(pcmBuffer));
          wsRef.current.send(JSON.stringify({ type: 'audio', data: base64 }));
        }
      };

      sourceNode.connect(workletNode);
      workletNode.connect(silentGain);
      silentGain.connect(inCtx.destination);

      sourceNodeRef.current = sourceNode;
      workletNodeRef.current = workletNode;
      silentGainRef.current = silentGain;

      await openLiveWebSocket();
      setIsListening(true);
      setIsMuted(false);
      isMutedRef.current = false;
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not start real-time voice session. You can use the command input below.';
      sessionWantedRef.current = false;
      closeLiveSocket();
      releaseMicrophonePipeline();
      setIsListening(false);
      setConnectionState('fallback');
      setStatusMessage('Fallback ready');
      setMicError(msg);
      callbacksRef.current.onLiveError?.(msg);
    }
  }, [
    closeLiveSocket,
    ensureOutputAudioContext,
    openLiveWebSocket,
    releaseMicrophonePipeline,
    stopListening,
    stopQueuedOutputAudio,
    unlockSpeakerInUserGesture,
  ]);

  const restartSession = useCallback(async () => {
    stopListening();
    await new Promise((r) => setTimeout(r, 150));
    await startListening();
  }, [startListening, stopListening]);

  const toggleMute = useCallback(() => {
    const next = !isMutedRef.current;
    isMutedRef.current = next;
    setIsMuted(next);
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = !next;
      });
    }
    if (next && wsRef.current?.readyState === WebSocket.OPEN && liveReadyRef.current) {
      wsRef.current.send(JSON.stringify({ type: 'audio_stream_end' }));
    }
    if (sessionWantedRef.current) {
      setStatusMessage(next ? 'Microphone muted' : 'Listening...');
    }
  }, []);

  const sendLiveNotice = useCallback((text: string) => {
    if (wsRef.current?.readyState === WebSocket.OPEN && liveReadyRef.current) {
      wsRef.current.send(JSON.stringify({ type: 'client_notice', text }));
    }
  }, []);

  const sendLiveText = useCallback((text: string): boolean => {
    if (wsRef.current?.readyState === WebSocket.OPEN && liveReadyRef.current) {
      wsRef.current.send(JSON.stringify({ type: 'text', text }));
      setStatusMessage('Thinking...');
      return true;
    }
    return false;
  }, []);

  const speakWithBrowserFallback = useCallback(
    (text: string, overrideLang?: Language) => {
      if (!isTtsSupported || !text.trim()) return;
      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        const targetLang = overrideLang || settingsRef.current.language;
        const bcp47 = LANGUAGE_LABELS[targetLang].bcp47;
        utterance.lang = bcp47;
        utterance.volume = Math.max(0, Math.min(1, settingsRef.current.volume));
        utterance.rate = 0.98;
        const voices = window.speechSynthesis.getVoices();
        const match =
          voices.find((v) => v.lang.toLowerCase() === bcp47.toLowerCase()) ||
          voices.find((v) => v.lang.toLowerCase().startsWith(targetLang)) ||
          voices.find((v) => v.lang.toLowerCase().includes('in'));
        if (match) utterance.voice = match;
        utterance.onstart = () => setIsSpeaking(true);
        utterance.onend = () => setIsSpeaking(false);
        utterance.onerror = () => setIsSpeaking(false);
        window.speechSynthesis.speak(utterance);
      } catch {
        setIsSpeaking(false);
      }
    },
    [isTtsSupported]
  );

  const speak = useCallback(
    async (text: string, overrideLang?: Language, force = false) => {
      const clean = text.trim();
      if (!clean) return;
      if (!force && !settingsRef.current.voiceEnabled) return;

      unlockSpeakerInUserGesture();
      stopQueuedOutputAudio();

      if (auth.currentUser && (typeof navigator === 'undefined' || navigator.onLine)) {
        try {
          const idToken = await auth.currentUser.getIdToken();
          const resp = await fetch('/api/voice/tts', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({
              text: clean.slice(0, 1000),
              voiceName: settingsRef.current.voiceName,
            }),
          });

          if (resp.ok) {
            const wavArrayBuf = await resp.arrayBuffer();
            const outCtx = ensureOutputAudioContext();
            const decoded = await outCtx.decodeAudioData(wavArrayBuf.slice(0));
            const src = outCtx.createBufferSource();
            src.buffer = decoded;

            const gain = outCtx.createGain();
            gain.gain.setValueAtTime(
              Math.max(0, Math.min(1, settingsRef.current.volume)),
              outCtx.currentTime
            );
            src.connect(gain);
            gain.connect(outCtx.destination);

            fallbackSourceRef.current = src;
            setIsSpeaking(true);
            src.onended = () => {
              if (fallbackSourceRef.current === src) {
                fallbackSourceRef.current = null;
              }
              setIsSpeaking(false);
            };
            src.start();
            return;
          }
        } catch {
          // Fall through to browser speechSynthesis
        }
      }

      speakWithBrowserFallback(clean, overrideLang);
    },
    [ensureOutputAudioContext, speakWithBrowserFallback, stopQueuedOutputAudio, unlockSpeakerInUserGesture]
  );

  useEffect(() => {
    return () => {
      sessionWantedRef.current = false;
      closeLiveSocket();
      releaseMicrophonePipeline();
      stopQueuedOutputAudio();
      if (outputAudioCtxRef.current && outputAudioCtxRef.current.state !== 'closed') {
        outputAudioCtxRef.current.close().catch(() => {});
      }
    };
  }, [closeLiveSocket, releaseMicrophonePipeline, stopQueuedOutputAudio]);

  return {
    isSpeechSupported: isAudioWorkletSupported,
    isTtsSupported,
    micAvailable,
    isListening,
    isSpeaking,
    isMuted,
    connectionState,
    statusMessage,
    interimTranscript,
    setInterimTranscript,
    micError,
    setMicError,
    audioLevels,
    startListening,
    stopListening,
    restartSession,
    toggleMute,
    sendLiveNotice,
    sendLiveText,
    speak,
    stopSpeaking: stopQueuedOutputAudio,
  };
}
