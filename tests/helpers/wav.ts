/** Builds a WAV file in memory: 16-bit PCM carries a 440 Hz tone (amplitude 0.15) unless `silent`; other formats stay zeroed. */
export function makeWav({ seconds, rate = 16000, channels = 1, bits = 16, format = 1, silent = false }: {
  seconds: number;
  rate?: number;
  channels?: number;
  bits?: number;
  format?: number;
  silent?: boolean;
}): ArrayBuffer {
  const dataBytes = Math.round(seconds * rate * channels * (bits / 8));
  const buf = new ArrayBuffer(44 + dataBytes);
  const v = new DataView(buf);
  const text = (at: number, s: string) => [...s].forEach((c, k) => v.setUint8(at + k, c.charCodeAt(0)));
  text(0, "RIFF");
  v.setUint32(4, 36 + dataBytes, true);
  text(8, "WAVE");
  text(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, format, true);
  v.setUint16(22, channels, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * channels * (bits / 8), true);
  v.setUint16(32, channels * (bits / 8), true);
  v.setUint16(34, bits, true);
  text(36, "data");
  v.setUint32(40, dataBytes, true);
  if (!silent && bits === 16 && format === 1) {
    const frames = Math.floor(dataBytes / (2 * channels));
    for (let k = 0; k < frames; k++) {
      const sample = Math.round(Math.sin((2 * Math.PI * 440 * k) / rate) * 0.15 * 0x7fff);
      for (let c = 0; c < channels; c++) v.setInt16(44 + (k * channels + c) * 2, sample, true);
    }
  }
  return buf;
}
