export const TARGET_SAMPLE_RATE = 16000;
export const MIN_RECORD_SEC = 5;
export const MAX_RECORD_SEC = 120;
export const MAX_WAV_BYTES = 4 * 1024 * 1024;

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
};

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
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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

    const buffer = encodeWavPcm16Mono(merged, sampleRate);
    const dataBytes = buffer.byteLength - 44;
    const durationSec = Math.round((dataBytes / (TARGET_SAMPLE_RATE * 2)) * 100) / 100;
    const blob = new Blob([buffer], { type: "audio/wav" });
    return { blob, buffer, durationSec };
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
