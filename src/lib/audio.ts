// Audio helpers for Gemini Live API (16kHz PCM in / 24kHz PCM out), WAV playback, and browser fallback

export function downsampleFloat32(
  input: Float32Array,
  fromRate: number,
  toRate = 16000
): Float32Array {
  if (!fromRate || fromRate === toRate || fromRate < toRate) {
    return input;
  }
  const ratio = fromRate / toRate;
  const newLength = Math.max(1, Math.round(input.length / ratio));
  const result = new Float32Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;
  while (offsetResult < result.length) {
    const nextOffsetBuffer = Math.min(input.length, Math.round((offsetResult + 1) * ratio));
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer; i += 1) {
      accum += input[i];
      count += 1;
    }
    result[offsetResult] = count > 0 ? accum / count : 0;
    offsetResult += 1;
    offsetBuffer = nextOffsetBuffer;
  }
  return result;
}

export function createInputAudioContext(preferredRate = 16000): AudioContext {
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  try {
    return new Ctor({ sampleRate: preferredRate });
  } catch {
    return new Ctor();
  }
}

export function float32ToBase64Pcm16(float32: Float32Array): string {
  const len = float32.length;
  const bytes = new Uint8Array(len * 2);
  for (let i = 0; i < len; i += 1) {
    let s = float32[i];
    if (!Number.isFinite(s)) s = 0;
    else if (s > 1) s = 1;
    else if (s < -1) s = -1;
    const val = s < 0 ? (s * 0x8000) | 0 : (s * 0x7fff) | 0;
    bytes[i * 2] = val & 0xff;
    bytes[i * 2 + 1] = (val >> 8) & 0xff;
  }
  const parts: string[] = [];
  const chunkSize = 0x4000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
  }
  return btoa(parts.join(''));
}

export function base64Pcm16ToFloat32(base64: string): Float32Array<ArrayBuffer> {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const samples = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i += 1) {
    float32[i] = samples[i] / 0x8000;
  }
  return float32;
}

export class PcmStreamPlayer {
  private ctx: AudioContext | null = null;
  private nextStartTime = 0;
  private activeSources = new Set<AudioBufferSourceNode>();
  public onSpeakingChange?: (speaking: boolean) => void;

  private ensureContext(): AudioContext {
    if (!this.ctx || this.ctx.state === 'closed') {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      try {
        this.ctx = new Ctor({ sampleRate: 24000 });
      } catch {
        this.ctx = new Ctor();
      }
      this.nextStartTime = this.ctx.currentTime;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  // Must be called synchronously inside a user click gesture so Chrome/Safari allow PCM playback
  public unlock(): void {
    try {
      const ctx = this.ensureContext();
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }
    } catch {
      // ignore if AudioContext blocked until next gesture
    }
  }

  public enqueue(base64Pcm: string): void {
    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const floatData = base64Pcm16ToFloat32(base64Pcm);
    if (floatData.length === 0) return;

    const buffer = ctx.createBuffer(1, floatData.length, 24000);
    buffer.copyToChannel(floatData, 0);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const startAt = Math.max(this.nextStartTime, ctx.currentTime + 0.02);
    source.start(startAt);
    this.nextStartTime = startAt + buffer.duration;

    this.activeSources.add(source);
    this.onSpeakingChange?.(true);

    source.onended = () => {
      this.activeSources.delete(source);
      if (this.activeSources.size === 0) {
        this.onSpeakingChange?.(false);
      }
    };
  }

  public stop(): void {
    for (const source of this.activeSources) {
      try {
        source.stop();
      } catch {
        // ignore stopped source
      }
    }
    this.activeSources.clear();
    if (this.ctx && this.ctx.state !== 'closed') {
      this.nextStartTime = this.ctx.currentTime;
    }
    this.onSpeakingChange?.(false);
  }

  public dispose(): void {
    this.onSpeakingChange = undefined;
    this.stop();
    if (this.ctx && this.ctx.state !== 'closed') {
      void this.ctx.close();
    }
    this.ctx = null;
  }
}

const ttsCache = new Map<string, string>();
const MAX_TTS_CACHE = 32;

function base64ToBlobUrl(base64: string, mimeType: string): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  return URL.createObjectURL(blob);
}

function cacheObjectUrl(cacheKey: string, objectUrl: string) {
  if (ttsCache.size >= MAX_TTS_CACHE) {
    const oldestKey = ttsCache.keys().next().value;
    if (oldestKey) {
      const oldUrl = ttsCache.get(oldestKey);
      if (oldUrl) URL.revokeObjectURL(oldUrl);
      ttsCache.delete(oldestKey);
    }
  }
  ttsCache.set(cacheKey, objectUrl);
}

export function audioElementFromBase64(
  audioBase64: string,
  mimeType = 'audio/wav',
  cacheKey?: string
): HTMLAudioElement {
  if (cacheKey) {
    const existing = ttsCache.get(cacheKey);
    if (existing) {
      return new Audio(existing);
    }
  }
  const objectUrl = base64ToBlobUrl(audioBase64, mimeType);
  if (cacheKey) {
    cacheObjectUrl(cacheKey, objectUrl);
  }
  return new Audio(objectUrl);
}

export async function requestTtsAudio(
  text: string,
  voiceId: string,
  pace: string,
  signal?: AbortSignal
): Promise<HTMLAudioElement> {
  const cacheKey = `${voiceId}|${pace}|${text}`;
  const cachedUrl = ttsCache.get(cacheKey);
  if (cachedUrl) {
    return new Audio(cachedUrl);
  }

  const controller = new AbortController();
  const onParentAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) {
      controller.abort();
    } else {
      signal.addEventListener('abort', onParentAbort, { once: true });
    }
  }
  const timer = window.setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, voiceId, pace }),
      signal: controller.signal,
    });
    const rawText = await res.text();
    let data: { error?: string; audioBase64?: string; mimeType?: string } = {};
    try {
      data = JSON.parse(rawText);
    } catch {
      throw new Error('Voice service returned an unexpected response. Please try again.');
    }
    if (!res.ok || !data.audioBase64) {
      throw new Error(data.error || 'Could not generate voice preview.');
    }
    return audioElementFromBase64(data.audioBase64, data.mimeType || 'audio/wav', cacheKey);
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error(
        signal?.aborted ? 'Voice request cancelled.' : 'Voice audio timed out. Please try again.'
      );
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
    if (signal) {
      signal.removeEventListener('abort', onParentAbort);
    }
  }
}

export function stopBrowserVoice(): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore speechSynthesis cleanup errors
  }
}

export function speakBrowserVoice(
  text: string,
  gender: 'female' | 'male',
  pace: string,
  onStart?: () => void,
  onEnd?: () => void
): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text.trim()) {
    return false;
  }
  try {
    const synth = window.speechSynthesis;
    synth.cancel();

    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'en-US';
    utter.rate = pace === 'calm' ? 0.92 : pace === 'challenge' ? 1.06 : 1.0;

    const voices = synth.getVoices();
    const enVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
    const femaleHints = /samantha|victoria|karen|moira|zira|aria|jenny|female|google us english/i;
    const maleHints = /alex|daniel|fred|david|guy|mark|male|arthur|oliver/i;
    const preferred =
      enVoices.find((v) => (gender === 'female' ? femaleHints.test(v.name) : maleHints.test(v.name))) ||
      enVoices[0] ||
      voices[0];
    if (preferred) {
      utter.voice = preferred;
    }

    utter.onstart = () => onStart?.();
    utter.onend = () => onEnd?.();
    utter.onerror = () => onEnd?.();

    synth.speak(utter);
    return true;
  } catch {
    return false;
  }
}
