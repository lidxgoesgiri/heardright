import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/http";
import { validateWav } from "@/lib/wav";
import { makeWav } from "./helpers/wav";

const errorOf = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    if (e instanceof ApiError) return { status: e.status, code: e.code };
  }
  return null;
};

describe("WAV validator", () => {
  it("accepts PCM 16-bit mono 16 kHz and returns the duration", () => {
    expect(validateWav(makeWav({ seconds: 10 }))).toEqual({ durationSec: 10 });
  });
  it("rejects the wrong sample rate", () => {
    expect(errorOf(() => validateWav(makeWav({ seconds: 10, rate: 44100 })))).toEqual({ status: 415, code: "unsupported_audio" });
  });
  it("rejects stereo", () => {
    expect(errorOf(() => validateWav(makeWav({ seconds: 10, channels: 2 })))).toEqual({ status: 415, code: "unsupported_audio" });
  });
  it("rejects 8-bit and non-PCM audio", () => {
    expect(errorOf(() => validateWav(makeWav({ seconds: 10, bits: 8 })))?.status).toBe(415);
    expect(errorOf(() => validateWav(makeWav({ seconds: 10, format: 3 })))?.status).toBe(415);
  });
  it("rejects recordings that are too short", () => {
    expect(errorOf(() => validateWav(makeWav({ seconds: 3 })))).toEqual({ status: 400, code: "audio_too_short" });
  });
  it("rejects recordings that are too long", () => {
    expect(errorOf(() => validateWav(makeWav({ seconds: 121 })))).toEqual({ status: 413, code: "audio_too_long" });
  });
  it("rejects files over 4 MB", () => {
    expect(errorOf(() => validateWav(new ArrayBuffer(4 * 1024 * 1024 + 1)))).toEqual({ status: 413, code: "audio_too_large" });
  });
  it("rejects files that are not WAV", () => {
    expect(errorOf(() => validateWav(new TextEncoder().encode("ID3".padEnd(64, "x")).buffer as ArrayBuffer))?.status).toBe(415);
  });
});
