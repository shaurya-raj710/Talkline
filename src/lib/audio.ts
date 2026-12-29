// Audio helpers for Gemini Live API (16kHz PCM in / 24kHz PCM out) and WAV playback

export function float32ToBase64Pcm16(float32: Float32Array): string {
  const len = float32.length;
  const bytes = new Uint8Array(len * 2);
  for (let i = 0; i < len; i += 1) {
    let s = float32[i];
    if (s > 1) s = 1;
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
      this.ctx = new AudioContext({ sampleRate: 24000 });
      this.nextStartTime = this.ctx.currentTime;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public enqueue(base64Pcm: string): void {
    const ctx = this.ensureContext();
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
const MAX_TTS_CACHE = 24;

function base64ToBlobUrl(base64: string, mimeType: string): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  return URL.createObjectURL(blob);
}

export async function requestTtsAudio(
  text: string,
  voiceId: string,
  pace: string
): Promise<HTMLAudioElement> {
  const cacheKey = `${voiceId}|${pace}|${text}`;
  const cachedUrl = ttsCache.get(cacheKey);
  if (cachedUrl) {
    return new Audio(cachedUrl);
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 45000);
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
    const mime = data.mimeType || 'audio/wav';
    const objectUrl = base64ToBlobUrl(data.audioBase64, mime);
    if (ttsCache.size >= MAX_TTS_CACHE) {
      const oldestKey = ttsCache.keys().next().value;
      if (oldestKey) {
        const oldUrl = ttsCache.get(oldestKey);
        if (oldUrl) URL.revokeObjectURL(oldUrl);
        ttsCache.delete(oldestKey);
      }
    }
    ttsCache.set(cacheKey, objectUrl);
    return new Audio(objectUrl);
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Voice audio timed out. Please try again.');
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}
