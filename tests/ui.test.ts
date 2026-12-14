import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { en } from "@/i18n/en";
import { id } from "@/i18n/id";
import { downsampleTo16k, encodeWavPcm16Mono } from "@/lib/audio/wav-recorder";
import { buildSampleReport } from "@/lib/demo";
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

    const samples44k = new Float32Array(44100 * 5.5);
    const wav44 = encodeWavPcm16Mono(samples44k, 44100);
    expect(validateWav(wav44).durationSec).toBeCloseTo(5.5, 1);
  });

  it("caps recordings longer than 120s so uploads never exceed 4 MB or 120s", () => {
    const samples = new Float32Array(16000 * 125);
    const wav = encodeWavPcm16Mono(samples, 16000);
    expect(wav.byteLength).toBeLessThanOrEqual(4 * 1024 * 1024);
    expect(validateWav(wav).durationSec).toBeLessThanOrEqual(120);
  });

  it("returns empty output safely for empty input", () => {
    expect(downsampleTo16k(new Float32Array(0), 48000).length).toBe(0);
  });
});

describe("UI-05: sample report exposes every required reportSchema field", () => {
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
