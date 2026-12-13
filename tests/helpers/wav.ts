/** Builds a silent WAV file in memory. */
export function makeWav({ seconds, rate = 16000, channels = 1, bits = 16, format = 1 }: {
  seconds: number;
  rate?: number;
  channels?: number;
  bits?: number;
  format?: number;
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
  return buf;
}
