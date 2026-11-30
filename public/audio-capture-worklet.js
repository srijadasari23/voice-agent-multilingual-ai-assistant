/**
 * Real-time AudioWorkletProcessor that captures browser microphone audio,
 * resamples from native hardware sampleRate to 16000 Hz mono, encodes strictly
 * as 16-bit PCM little-endian, and posts 1024-sample (~64ms) frames + RMS level.
 */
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
    if (!input || input.length === 0) {
      return true;
    }

    const primary = input[0];
    if (!primary || primary.length === 0) {
      return true;
    }

    const numChannels = input.length;
    const blockLen = primary.length;
    const mono = numChannels === 1 ? primary : new Float32Array(blockLen);
    if (numChannels > 1) {
      for (let i = 0; i < blockLen; i++) {
        let sum = 0;
        for (let ch = 0; ch < numChannels; ch++) {
          sum += input[ch][i] || 0;
        }
        mono[i] = sum / numChannels;
      }
    }

    if (sampleRate === this._targetRate) {
      for (let i = 0; i < blockLen; i++) {
        this._pushSample(mono[i]);
      }
    } else {
      const ratio = sampleRate / this._targetRate;
      if (!this._hasLastSample) {
        this._lastSample = mono[0];
        this._hasLastSample = true;
      }

      let pos = this._phase;
      while (pos < blockLen) {
        const idx = Math.floor(pos);
        const frac = pos - idx;
        const s0 = idx === 0 ? this._lastSample : mono[idx - 1];
        const s1 = mono[idx];
        const interpolated = s0 + (s1 - s0) * frac;
        this._pushSample(interpolated);
        pos += ratio;
      }

      this._phase = pos - blockLen;
      this._lastSample = mono[blockLen - 1];
    }

    return true;
  }

  _pushSample(sample) {
    this._buffer[this._bufferIndex++] = sample;
    if (this._bufferIndex < this._frameSize) {
      return;
    }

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
