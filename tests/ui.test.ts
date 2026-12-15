import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { en } from "@/i18n/en";
import { id } from "@/i18n/id";
import {
  computeFloat32SignalLevel,
  decodeAudioFileToWav,
  downsampleTo16k,
  encodeWavPcm16Mono,
  MAX_UPLOAD_FILE_BYTES,
  toRecording,
} from "@/lib/audio/wav-recorder";
import { parseTermDraft } from "@/components/record/term-chips-input";
import { werBarWidth } from "@/components/report/wer-bars";
import {
  changeConsent,
  getSessionSnapshot,
  readConsentChoice,
  readStoredSession,
  writeStoredSession,
} from "@/lib/api";
import { buildSampleReport } from "@/lib/demo";
import { judgeGap } from "@/lib/scoring";
import { comparisons, synthetic, volunteerPilot as pilot } from "../public/evidence/validation.json";
import { samples } from "../evidence/golden-2026-12-14-mid.json";
import { categoryGroupOf, QUESTION_NUMBERS, QUESTIONS } from "@/lib/questions";
import { reportSchema } from "@/lib/schemas";
import { cn } from "@/lib/utils";
import { validateWav } from "@/lib/wav";

function flattenStrings(value: unknown, prefix = ""): Array<{ key: string; text: string }> {
  if (typeof value === "string") return [{ key: prefix, text: value }];
  if (Array.isArray(value)) {
    return value.flatMap((item, idx) => flattenStrings(item, `${prefix}[${idx}]`));
  }
  if (value && typeof value === "object") {
    return Object.entries(value).flatMap(([k, v]) => flattenStrings(v, prefix ? `${prefix}.${k}` : k));
  }
  return [];
}

/** A sine tone; all-zero buffers are rejected as silence by validateWav. */
function tone(length: number, rate: number, freq = 440, amp = 0.4): Float32Array {
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) out[i] = Math.sin((2 * Math.PI * freq * i) / rate) * amp;
  return out;
}

function walkFiles(dir: string, ext: string): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full, ext));
    else if (entry.name.endsWith(ext)) out.push(full);
  }
  return out;
}

describe("UI-13: safe language across all UI copy", () => {
  const forbidden = /accent|aksen|logat|native|pronunciation|pronounce|pelafalan|lafal/i;

  it("contains zero forbidden words in EN and ID dictionaries", () => {
    for (const entry of [...flattenStrings(en, "en"), ...flattenStrings(id, "id")]) {
      expect(entry.text, `Forbidden word in ${entry.key}`).not.toMatch(forbidden);
    }
  });

  it("keeps EN and ID dictionary keys in full parity", () => {
    const enKeys = flattenStrings(en).map((x) => x.key).sort();
    const idKeys = flattenStrings(id).map((x) => x.key).sort();
    expect(idKeys).toEqual(enKeys);
  });
});

describe("UI-03: browser WAV encoder matches backend validateWav contract", () => {
  it("encodes 16 kHz PCM16 mono accepted by validateWav", () => {
    const samples = new Float32Array(16000 * 6);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.sin((2 * Math.PI * 440 * i) / 16000) * 0.4;
    const wav = encodeWavPcm16Mono(samples, 16000);
    const { durationSec } = validateWav(wav);
    expect(durationSec).toBeCloseTo(6, 2);
  });

  it("downsamples 48 kHz (Safari default) and 44.1 kHz audio cleanly to 16 kHz WAV", () => {
    const samples48k = new Float32Array(48000 * 7);
    for (let i = 0; i < samples48k.length; i++) samples48k[i] = Math.sin((2 * Math.PI * 300 * i) / 48000) * 0.5;
    const wav48 = encodeWavPcm16Mono(samples48k, 48000);
    expect(validateWav(wav48).durationSec).toBeCloseTo(7, 1);

    const samples44k = tone(44100 * 5.5, 44100);
    const wav44 = encodeWavPcm16Mono(samples44k, 44100);
    expect(validateWav(wav44).durationSec).toBeCloseTo(5.5, 1);
  });

  it("caps recordings longer than 120s so uploads never exceed 4 MB or 120s", () => {
    const samples = tone(16000 * 125, 16000);
    const wav = encodeWavPcm16Mono(samples, 16000);
    expect(wav.byteLength).toBeLessThanOrEqual(4 * 1024 * 1024);
    expect(validateWav(wav).durationSec).toBeLessThanOrEqual(120);
  });

  it("returns empty output safely for empty input", () => {
    expect(downsampleTo16k(new Float32Array(0), 48000).length).toBe(0);
  });
});

describe("Silent recordings and uploads are caught on the client", () => {
  it("flags an all-zero buffer as silent and a quiet tone as speech", () => {
    expect(computeFloat32SignalLevel(new Float32Array(16000)).isSilent).toBe(true);
    const level = computeFloat32SignalLevel(tone(16000, 16000, 440, 0.1));
    expect(level.isSilent).toBe(false);
    expect(level.peak).toBeCloseTo(0.1, 2);
  });

  it("refuses an audio file over 10 MB before decoding it", async () => {
    const big = new File([new Uint8Array(MAX_UPLOAD_FILE_BYTES + 1)], "big.wav", { type: "audio/wav" });
    await expect(decodeAudioFileToWav(big)).rejects.toMatchObject({ code: "audio_too_large" });
  });
});

describe("Key-term chips accept a pasted list", () => {
  it("splits comma-separated terms, skips duplicates, and caps at 10", () => {
    const first = parseTermDraft("Kubernetes, Grafana, PostgreSQL", [], "term");
    expect(first.next.map((c) => c.term)).toEqual(["Kubernetes", "Grafana", "PostgreSQL"]);
    expect(first.duplicates).toEqual([]);

    const second = parseTermDraft("kubernetes, Redis; redis", first.next, "term");
    expect(second.next.map((c) => c.term)).toEqual(["Kubernetes", "Grafana", "PostgreSQL", "Redis"]);
    expect(second.duplicates).toEqual(["kubernetes", "redis"]);

    const capped = parseTermDraft("a1, a2, a3, a4, a5, a6, a7, a8", second.next, "name");
    expect(capped.next).toHaveLength(10);
    expect(capped.added).toBe(6);
    expect(capped.capped).toBe(true);
    expect(capped.next[9]).toEqual({ term: "a6", kind: "name" });
  });
});

describe("Start page and verdict copy in both languages", () => {
  it("shows a distinct label while a question is starting", () => {
    for (const dict of [en, id]) {
      expect(typeof dict.start.starting).toBe("string");
      expect(dict.start.starting).not.toBe(dict.start.loading);
    }
  });

  it("labels every verdict in EN and ID", () => {
    for (const dict of [en, id]) {
      expect(Object.keys(dict.report.verdictBadge).sort()).toEqual(["meaningful", "not_meaningful", "reversed"]);
    }
  });

  it("puts every question in one of three category groups, each with a translated label", () => {
    expect(new Set(QUESTIONS.map((q) => categoryGroupOf(q.category)))).toEqual(new Set(["behavior", "growth", "motivation"]));
    for (const dict of [en, id]) {
      for (const q of QUESTIONS) {
        expect((dict.start.categoryLabels as Record<string, string>)[q.category], `${q.category} label`).toBeTruthy();
      }
    }
    expect(QUESTION_NUMBERS.q8).toBe(8);
  });
});

describe("Research consent on /start follows the stored session", () => {
  const SESSION = { sessionId: "6f1c2d3e-0000-4000-8000-000000000001", token: "t".repeat(43), consentResearch: true };
  const fakeWindow = () => {
    const store = new Map<string, string>();
    return {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
        removeItem: (k: string) => void store.delete(k),
      },
      dispatchEvent: () => true,
    };
  };
  afterEach(() => vi.unstubAllGlobals());

  it("saves an untick to the existing session at once instead of leaving a stale draft", async () => {
    const win = fakeWindow();
    vi.stubGlobal("window", win);
    win.localStorage.setItem("hr.session", JSON.stringify(SESSION));
    const fetchMock = vi.fn<typeof fetch>(async () => Response.json({ sessionId: SESSION.sessionId, consentResearch: false }));
    vi.stubGlobal("fetch", fetchMock);
    await changeConsent(false);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({ consentResearch: false });
    expect(win.localStorage.getItem("hr.consentDraft")).toBeNull();
    expect(readConsentChoice()).toBe(false);
  });

  it("shows the stored choice again when saving fails", async () => {
    const win = fakeWindow();
    vi.stubGlobal("window", win);
    win.localStorage.setItem("hr.session", JSON.stringify(SESSION));
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () =>
        Response.json({ error: { code: "database_unavailable", message: "down", details: {} } }, { status: 503 }),
      ),
    );
    await expect(changeConsent(false)).rejects.toMatchObject({ code: "database_unavailable" });
    expect(readConsentChoice()).toBe(true);
    expect(win.localStorage.getItem("hr.consentDraft")).toBeNull();
  });

  it("keeps the choice as a draft until a session exists", async () => {
    vi.stubGlobal("window", fakeWindow());
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchMock);
    await changeConsent(true);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(readConsentChoice()).toBe(true);
  });

  it("keeps session and consent in memory when localStorage is blocked (B1)", () => {
    const blocked = {
      localStorage: {
        getItem: () => {
          throw new Error("SecurityError");
        },
        setItem: () => {
          throw new Error("SecurityError");
        },
        removeItem: () => {
          throw new Error("SecurityError");
        },
      },
      dispatchEvent: () => true,
    };
    vi.stubGlobal("window", blocked);
    writeStoredSession(SESSION);
    expect(readStoredSession()).toEqual(SESSION);
    expect(getSessionSnapshot()).toEqual(SESSION);
    writeStoredSession(null);
    expect(readStoredSession()).toBeNull();
  });
});

describe("B14 & B19 regressions", () => {
  it("measures silence on the downsampled 16 kHz samples so a single 48 kHz pop matches validateWav (B14)", () => {
    const samples48k = new Float32Array(48000 * 6);
    // One 48 kHz sample at 0.03 averages to 0.01 after 3:1 box downsampling -> silent on both client and server.
    samples48k[1000] = 0.03;
    const rec = toRecording(samples48k, 48000);
    expect(rec.isSilent).toBe(true);
    expect(() => validateWav(rec.buffer)).toThrow();
  });

  it("keeps Windows SAPI and 15 Dec 2026 provenance in EN and ID sample notices (B19)", () => {
    expect(en.report.sampleNotice).toContain("Windows SAPI");
    expect(en.report.sampleNotice).toContain("15 Dec 2026");
    expect(id.report.sampleNotice).toContain("Windows SAPI");
    expect(id.report.sampleNotice).toContain("15 Des 2026");
  });
});

describe("WER bars", () => {
  it("draws no bar for a WER shown as 0.0% and a visible sliver for any other", () => {
    expect(werBarWidth(0, 0.25)).toBe(0);
    expect(werBarWidth(0.0004, 0.25)).toBe(0);
    expect(werBarWidth(0.001, 0.25)).toBe(4);
    expect(werBarWidth(0.25, 0.25)).toBe(320);
  });
});

describe("UI-05: sample report exposes every required reportSchema field", () => {
  it("matches the latest synthetic Redis measurements and rubric breakdown", () => {
    const report = buildSampleReport();
    expect(report.attemptId).toBe("sample");
    expect(report.wer).toEqual({ engine_a: synthetic.redis.currentA, engine_b: synthetic.redis.currentB });
    expect(comparisons[0]).toMatchObject({
      id: "m3", said: report.scores.true, heard: report.scores.heard, verdict: report.verdict,
    });
    expect(report.runs.true.map(({ seed, scores }, i) => ({
      seed, said: scores, heard: report.runs.heard[i].scores,
    }))).toEqual(synthetic.redis.breakdown);
  });

  it("replays all three one-point decisions, including both historical overlaps", () => {
    expect(comparisons.map((row) => row.id)).toEqual(["m3", "m4", "m6"]);
    for (const { id, said, heard, verdict } of comparisons) {
      expect(judgeGap(said, heard)).toMatchObject({ gap: 1, verdict });
      if (id !== "m3") {
        expect(samples.find((s) => s.id.startsWith(id + "-"))).toMatchObject({
          trueTotals: said, heardTotals: heard, verdict: "not_meaningful",
        });
      }
    }
  });

  it("publishes aggregate pilot counts and paired post-feedback summary without per-recording text", () => {
    expect(pilot.standaloneAnswers + pilot.joinedAnswers).toBe(pilot.gradedAnswers);
    expect(pilot.filesUsedInFullAnswers + pilot.partialFilesExcludedFromScoring).toBe(pilot.sourceFiles);
    expect(pilot.verdicts).toEqual({ meaningful: 1, not_meaningful: 6, reversed: 1 });
    expect(Object.values(pilot.verdicts).reduce((n, v) => n + v, 0)).toBe(pilot.gradedAnswers);
    expect(pilot.postFeedbackAttempts).toBe(1);
    expect(pilot.engine_a.referenceWords).toBe(pilot.engine_b.referenceWords);
    expect(Object.values(pilot).some(Array.isArray)).toBe(false);
    expect(JSON.stringify(pilot)).not.toMatch(/\.ogg|WhatsApp|@|"(?:name|file|audio|transcript|text|email|speakerId|attemptId|path)":/i);
  });

  it("verifies paired before/after volunteer deltas and gap verdicts", () => {
    const { before, after, delta } = pilot.postFeedbackCase;
    expect(Math.round((after.werA - before.werA) * 1e4) / 1e4).toBe(delta.werA);
    expect(Math.round((after.werB - before.werB) * 1e4) / 1e4).toBe(delta.werB);
    expect(after.gap - before.gap).toBe(delta.gap);
    expect(judgeGap(before.said, before.heard)).toMatchObject({ gap: before.gap, verdict: before.verdict });
    expect(judgeGap(after.said, after.heard)).toMatchObject({ gap: after.gap, verdict: after.verdict });
  });

  it("validates sample report with label contoh and all required UI sections", () => {
    const report = reportSchema.parse(buildSampleReport());
    expect(report.sample?.label).toBe("contoh");
    expect(Object.keys(report.wer).length).toBeGreaterThanOrEqual(2);
    expect(report.runs.true.length).toBe(report.runsPerVersion);
    expect(report.runs.heard.length).toBe(report.runsPerVersion);
    expect(report.emailTemplate.subject.length).toBeGreaterThan(0);
    expect(report.ruleVersions.gap).toBe("gap-v1");
  });
});

describe("Design token & motion hygiene", () => {
  it("preserves custom typography utilities alongside text color utilities in cn()", () => {
    const merged = cn("text-display", "flex text-ink");
    expect(merged).toContain("text-display");
    expect(merged).toContain("text-ink");
    expect(cn("text-title text-ink")).toContain("text-title");
  });

  it("uses zero raw hex colors and zero transition-all in UI components", () => {
    const root = process.cwd();
    const files = [
      ...walkFiles(path.join(root, "src", "components"), ".tsx"),
      ...walkFiles(path.join(root, "src", "app"), ".tsx").filter((f) => !f.endsWith("layout.tsx")),
    ];
    expect(files.length).toBeGreaterThan(10);
    for (const file of files) {
      const content = fs.readFileSync(file, "utf8");
      expect(content, `Raw hex found in ${file}`).not.toMatch(/#[0-9a-fA-F]{6}\b/);
      expect(content, `transition-all found in ${file}`).not.toMatch(/\btransition-all\b|transition:\s*all/);
    }
  });
});

describe("Uploaded audio length check", () => {
  afterEach(() => vi.unstubAllGlobals());

  // A fake <audio> element whose metadata reports the given (estimated) duration.
  const withEstimatedDuration = (duration: number) => {
    vi.stubGlobal("window", { setTimeout, clearTimeout });
    vi.stubGlobal("document", {
      createElement: () => {
        const audio: { duration: number; onloadedmetadata?: (() => void) | null } = { duration };
        Object.defineProperty(audio, "src", {
          set(value: string) {
            if (value) queueMicrotask(() => audio.onloadedmetadata?.());
          },
        });
        return audio;
      },
    });
  };
  const upload = () => decodeAudioFileToWav(new File([new Uint8Array(64)], "answer.mp3", { type: "audio/mpeg" }));

  it("still decodes a file whose estimated length is only a little over 2 minutes", async () => {
    withEstimatedDuration(130);
    // No AudioContext in this test, so reaching the decoder shows up as file_decode_failed.
    await expect(upload()).rejects.toMatchObject({ code: "file_decode_failed" });
  });

  it("leaves short files to the exact check after decoding", async () => {
    withEstimatedDuration(3);
    await expect(upload()).rejects.toMatchObject({ code: "file_decode_failed" });
  });

  it("refuses a file far over the limit before decoding it", async () => {
    withEstimatedDuration(600);
    await expect(upload()).rejects.toMatchObject({ code: "audio_too_long" });
  });
});
