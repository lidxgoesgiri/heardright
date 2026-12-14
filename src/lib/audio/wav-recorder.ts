export const TARGET_SAMPLE_RATE = 16000;
export const MIN_RECORD_SEC = 5;
export const MAX_RECORD_SEC = 120;
export const MAX_WAV_BYTES = 4 * 1024 * 1024;
/** Raw size cap for a picked audio file, before it is decoded and re-encoded to WAV. */
export const MAX_UPLOAD_FILE_BYTES = 10 * 1024 * 1024;
/** Below both levels a take is silence (muted or dead mic). The server check in lib/wav.ts uses the same numbers. */
export const MIN_SPEECH_RMS = 0.002;
export const MIN_SPEECH_PEAK = 0.015;

export function computeFloat32SignalLevel(samples: Float32Array): { rms: number; peak: number; isSilent: boolean } {
  let sumSq = 0;
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    sumSq += samples[i] * samples[i];
    if (Math.abs(samples[i]) > peak) peak = Math.abs(samples[i]);
  }
  const rms = samples.length ? Math.sqrt(sumSq / samples.length) : 0;
  return { rms, peak, isSilent: rms < MIN_SPEECH_RMS && peak < MIN_SPEECH_PEAK };
}

/** Linear downsampler (with simple box-filter averaging) from sourceRate to 16 kHz. */
export function downsampleTo16k(samples: Float32Array, sourceRate: number): Float32Array {
  if (sourceRate <= 0 || samples.length === 0) return new Float32Array(0);
  if (sourceRate === TARGET_SAMPLE_RATE) return samples;
  const ratio = sourceRate / TARGET_SAMPLE_RATE;
  const outLength = Math.max(1, Math.floor(samples.length / ratio));
  const out = new Float32Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(samples.length, Math.floor((i + 1) * ratio));
    if (end <= start) {
      out[i] = samples[Math.min(start, samples.length - 1)];
    } else {
      let sum = 0;
      for (let j = start; j < end; j++) sum += samples[j];
      out[i] = sum / (end - start);
    }
  }
  return out;
}

/** Encodes mono Float32 PCM samples into a strict 16-bit mono 16 kHz RIFF/WAVE ArrayBuffer. */
export function encodeWavPcm16Mono(samples: Float32Array, sourceRate: number): ArrayBuffer {
  const mono16k = downsampleTo16k(samples, sourceRate);
  // Enforce <= 120s and <= 4 MB hard cap so the encoder never violates backend limits.
  const maxSamples = Math.min(MAX_RECORD_SEC * TARGET_SAMPLE_RATE, Math.floor((MAX_WAV_BYTES - 44) / 2));
  const length = Math.min(mono16k.length, maxSamples);
  const dataBytes = length * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  };

  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true); // PCM fmt chunk size
  view.setUint16(20, 1, true); // PCM uncompressed
  view.setUint16(22, 1, true); // Mono (1 channel)
  view.setUint32(24, TARGET_SAMPLE_RATE, true); // 16,000 Hz
  view.setUint32(28, TARGET_SAMPLE_RATE * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // 16-bit
  writeAscii(36, "data");
  view.setUint32(40, dataBytes, true);

  let offset = 44;
  for (let i = 0; i < length; i++) {
    const clamped = Math.max(-1, Math.min(1, mono16k[i]));
    const int16 = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
    view.setInt16(offset, int16, true);
    offset += 2;
  }

  return buffer;
}

const WORKLET_CODE = `
class PcmCaptureProcessor extends AudioWorkletProcessor {
  process(inputs) {
    const input = inputs[0];
    if (input && input[0] && input[0].length > 0) {
      this.port.postMessage(new Float32Array(input[0]));
    }
    return true;
  }
}
registerProcessor("hr-pcm-capture", PcmCaptureProcessor);
`;

export type RecordingResult = {
  blob: Blob;
  buffer: ArrayBuffer;
  durationSec: number;
  rms: number;
  peak: number;
  isSilent: boolean;
};

export function toRecording(samples: Float32Array, sampleRate: number): RecordingResult {
  // Measure signal level on the exact 16 kHz capped samples that reach the server WAV (B14).
  const mono16k = downsampleTo16k(samples, sampleRate);
  const maxSamples = Math.min(MAX_RECORD_SEC * TARGET_SAMPLE_RATE, Math.floor((MAX_WAV_BYTES - 44) / 2));
  const capped = mono16k.length > maxSamples ? mono16k.subarray(0, maxSamples) : mono16k;
  const buffer = encodeWavPcm16Mono(capped, TARGET_SAMPLE_RATE);
  const durationSec = Math.round(((buffer.byteLength - 44) / (TARGET_SAMPLE_RATE * 2)) * 100) / 100;
  return { blob: new Blob([buffer], { type: "audio/wav" }), buffer, durationSec, ...computeFloat32SignalLevel(capped) };
}

const audioContextCtor = (): typeof AudioContext | undefined =>
  typeof window === "undefined"
    ? undefined
    : window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

/** Fast metadata duration probe so far-too-long compressed files fail before a full PCM decode into RAM (B13). */
function probeAudioDuration(file: File): Promise<number | null> {
  if (typeof document === "undefined" || typeof URL === "undefined" || !URL.createObjectURL) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    const audio = document.createElement("audio");
    const url = URL.createObjectURL(file);
    let settled = false;
    const finish = (value: number | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      audio.onloadedmetadata = null;
      audio.onerror = null;
      audio.src = "";
      URL.revokeObjectURL(url);
      resolve(value);
    };
    const timer = window.setTimeout(() => finish(null), 3000);
    audio.preload = "metadata";
    audio.onloadedmetadata = () => {
      const d = audio.duration;
      finish(Number.isFinite(d) && d > 0 ? d : null);
    };
    audio.onerror = () => finish(null);
    audio.src = url;
  });
}

export type AudioFileErrorCode = "audio_too_large" | "audio_too_short" | "audio_too_long" | "file_decode_failed";

export class AudioFileError extends Error {
  constructor(public readonly code: AudioFileErrorCode) {
    super(code);
    this.name = "AudioFileError";
  }
}

/** Decodes a picked audio file (any format the browser plays) into the same 16 kHz mono WAV a live take produces. */
export async function decodeAudioFileToWav(file: File): Promise<RecordingResult> {
  if (file.size > MAX_UPLOAD_FILE_BYTES) throw new AudioFileError("audio_too_large");
  // Metadata length is only an estimate (a VBR MP3 without a header can be far off), so it only stops files far
  // too long to decode safely; the exact 5-120 s check below runs on the decoded audio.
  const probedDuration = await probeAudioDuration(file);
  if (probedDuration !== null && probedDuration > MAX_RECORD_SEC * 2) throw new AudioFileError("audio_too_long");
  const AudioCtx = audioContextCtor();
  if (!AudioCtx) throw new AudioFileError("file_decode_failed");
  const ctx = new AudioCtx();
  let decoded: AudioBuffer;
  try {
    decoded = await ctx.decodeAudioData(await file.arrayBuffer());
  } catch {
    throw new AudioFileError("file_decode_failed");
  } finally {
    void ctx.close().catch(() => {});
  }
  if (decoded.duration < MIN_RECORD_SEC) throw new AudioFileError("audio_too_short");
  if (decoded.duration > MAX_RECORD_SEC) throw new AudioFileError("audio_too_long");
  const mono = new Float32Array(decoded.length);
  for (let c = 0; c < decoded.numberOfChannels; c++) {
    const channel = decoded.getChannelData(c);
    for (let i = 0; i < mono.length; i++) mono[i] += channel[i] / decoded.numberOfChannels;
  }
  return toRecording(mono, decoded.sampleRate);
}

/**
 * Browser audio recorder capturing raw mono PCM via AudioContext + AudioWorklet
 * (falling back to ScriptProcessorNode if AudioWorklet is unavailable) and encoding to 16 kHz PCM16 WAV.
 */
export class WavRecorder {
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private fallbackNode: ScriptProcessorNode | null = null;
  private muteGain: GainNode | null = null;
  private chunks: Float32Array[] = [];
  private totalSamples = 0;
  private actualSampleRate = TARGET_SAMPLE_RATE;
  private workletUrl: string | null = null;

  async start(deviceId?: string): Promise<AnalyserNode> {
    this.cleanup();
    this.chunks = [];
    this.totalSamples = 0;

    const constraints: MediaStreamConstraints = {
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
      },
      video: false,
    };

    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    this.stream = stream;
    try {
      return await this.connect(stream);
    } catch (e) {
      // Release the mic: otherwise the browser keeps it open after a failed start.
      this.cleanup();
      throw e;
    }
  }

  private async connect(stream: MediaStream): Promise<AnalyserNode> {
    const AudioCtx = audioContextCtor() as typeof AudioContext;
    let ctx: AudioContext;
    try {
      ctx = new AudioCtx({ sampleRate: TARGET_SAMPLE_RATE });
    } catch {
      ctx = new AudioCtx();
    }
    if (ctx.state === "suspended") await ctx.resume();
    this.ctx = ctx;
    this.actualSampleRate = ctx.sampleRate || TARGET_SAMPLE_RATE;

    let source: MediaStreamAudioSourceNode;
    try {
      source = ctx.createMediaStreamSource(stream);
    } catch (e) {
      // Firefox will not connect a mic to a context at another sample rate: record at the native rate and downsample later.
      if (ctx.sampleRate !== TARGET_SAMPLE_RATE) throw e;
      void ctx.close().catch(() => {});
      ctx = new AudioCtx();
      if (ctx.state === "suspended") await ctx.resume();
      this.ctx = ctx;
      this.actualSampleRate = ctx.sampleRate || TARGET_SAMPLE_RATE;
      source = ctx.createMediaStreamSource(stream);
    }
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.72;

    const muteGain = ctx.createGain();
    muteGain.gain.value = 0;

    this.source = source;
    this.analyser = analyser;
    this.muteGain = muteGain;

    source.connect(analyser);

    const pushChunk = (chunk: Float32Array) => {
      const copy = new Float32Array(chunk.length);
      copy.set(chunk);
      this.chunks.push(copy);
      this.totalSamples += copy.length;
    };

    let workletReady = false;
    if (typeof AudioWorkletNode !== "undefined" && ctx.audioWorklet) {
      try {
        const blob = new Blob([WORKLET_CODE], { type: "application/javascript" });
        const url = URL.createObjectURL(blob);
        this.workletUrl = url;
        await ctx.audioWorklet.addModule(url);
        const node = new AudioWorkletNode(ctx, "hr-pcm-capture");
        node.port.onmessage = (e: MessageEvent<Float32Array>) => {
          if (e.data instanceof Float32Array) pushChunk(e.data);
        };
        analyser.connect(node);
        node.connect(muteGain);
        muteGain.connect(ctx.destination);
        this.workletNode = node;
        workletReady = true;
      } catch {
        workletReady = false;
      }
    }

    if (!workletReady) {
      // Fallback for older browsers / restricted contexts without AudioWorklet
      const processor = ctx.createScriptProcessor(4096, 1, 1);
      processor.onaudioprocess = (event: AudioProcessingEvent) => {
        const channelData = event.inputBuffer.getChannelData(0);
        pushChunk(channelData);
      };
      analyser.connect(processor);
      processor.connect(muteGain);
      muteGain.connect(ctx.destination);
      this.fallbackNode = processor;
    }

    return analyser;
  }

  getAnalyser(): AnalyserNode | null {
    return this.analyser;
  }

  async stop(): Promise<RecordingResult> {
    const merged = new Float32Array(this.totalSamples);
    let offset = 0;
    for (const chunk of this.chunks) {
      merged.set(chunk, offset);
      offset += chunk.length;
    }
    const sampleRate = this.actualSampleRate;
    this.cleanup();
    return toRecording(merged, sampleRate);
  }

  cleanup() {
    try {
      this.workletNode?.disconnect();
    } catch {
      // Ignore disconnect errors.
    }
    try {
      this.fallbackNode?.disconnect();
    } catch {
      // Ignore disconnect errors.
    }
    try {
      this.analyser?.disconnect();
    } catch {
      // Ignore disconnect errors.
    }
    try {
      this.source?.disconnect();
    } catch {
      // Ignore disconnect errors.
    }
    try {
      this.muteGain?.disconnect();
    } catch {
      // Ignore disconnect errors.
    }
    if (this.stream) {
      for (const track of this.stream.getTracks()) track.stop();
    }
    if (this.ctx && this.ctx.state !== "closed") {
      void this.ctx.close().catch(() => {});
    }
    if (this.workletUrl) {
      URL.revokeObjectURL(this.workletUrl);
      this.workletUrl = null;
    }
    this.workletNode = null;
    this.fallbackNode = null;
    this.analyser = null;
    this.source = null;
    this.muteGain = null;
    this.stream = null;
    this.ctx = null;
  }
}
