import { ApiError } from "./http";

export const MAX_AUDIO_BYTES = 4 * 1024 * 1024;
export const MIN_AUDIO_SEC = 5;
export const MAX_AUDIO_SEC = 120;
const SAMPLE_RATE = 16000;
const BYTES_PER_SEC = SAMPLE_RATE * 2;

const ascii = (v: DataView, at: number) =>
  String.fromCharCode(v.getUint8(at), v.getUint8(at + 1), v.getUint8(at + 2), v.getUint8(at + 3));

const unsupported = (message: string) => new ApiError(415, "unsupported_audio", message);

/** Accepts only WAV PCM 16-bit mono 16 kHz, 5 to 120 seconds, at most 4 MB. Returns the duration in seconds. */
export function validateWav(buf: ArrayBuffer): { durationSec: number } {
  if (buf.byteLength > MAX_AUDIO_BYTES) {
    throw new ApiError(413, "audio_too_large", "Audio must be 4 MB or smaller.");
  }
  if (buf.byteLength < 44) throw unsupported("Audio must be a WAV file.");
  const v = new DataView(buf);
  if (ascii(v, 0) !== "RIFF" || ascii(v, 8) !== "WAVE") throw unsupported("Audio must be a WAV file.");

  let format: { tag: number; channels: number; rate: number; bits: number } | null = null;
  let dataBytes: number | null = null;
  for (let off = 12; off + 8 <= buf.byteLength; ) {
    const id = ascii(v, off);
    const size = v.getUint32(off + 4, true);
    const body = off + 8;
    if (id === "fmt " && size >= 16 && body + 16 <= buf.byteLength) {
      let tag = v.getUint16(body, true);
      // WAVE_FORMAT_EXTENSIBLE carries the real format in its sub-format GUID.
      if (tag === 0xfffe && size >= 40 && body + 26 <= buf.byteLength) tag = v.getUint16(body + 24, true);
      format = { tag, channels: v.getUint16(body + 2, true), rate: v.getUint32(body + 4, true), bits: v.getUint16(body + 14, true) };
    } else if (id === "data") {
      dataBytes = Math.min(size, buf.byteLength - body);
      break;
    }
    off = body + size + (size % 2);
  }

  if (!format || dataBytes === null) throw unsupported("WAV file is missing its fmt or data chunk.");
  if (format.tag !== 1) throw unsupported("WAV audio must be uncompressed PCM.");
  if (format.channels !== 1) throw unsupported("WAV audio must be mono (1 channel).");
  if (format.rate !== SAMPLE_RATE) throw unsupported("WAV audio must be sampled at 16,000 Hz.");
  if (format.bits !== 16) throw unsupported("WAV audio must be 16-bit.");

  const durationSec = dataBytes / BYTES_PER_SEC;
  if (durationSec < MIN_AUDIO_SEC) throw new ApiError(400, "audio_too_short", "Recording must be at least 5 seconds long.");
  if (durationSec > MAX_AUDIO_SEC) throw new ApiError(413, "audio_too_long", "Recording must be 120 seconds or shorter.");
  return { durationSec };
}
