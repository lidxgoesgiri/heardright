import { useApp } from "@/components/providers";
import { formatTemplate } from "@/i18n";
import { judgeGap } from "@/lib/scoring";
import { comparisons, synthetic, volunteerPilot as pilot } from "../../../public/evidence/validation.json";

/** Historical scores are fixed observations. Apply the same decision rule as the full report. */
export function SampleEvidence() {
  const { t, locale } = useApp();
  const copy = t.report;
  const percent = new Intl.NumberFormat(locale, { style: "percent", minimumFractionDigits: 2 });
  return (
    <section aria-labelledby="sample-check" className="rounded-[12px] border border-border-subtle bg-surface p-5 sm:p-6">
      <h3 id="sample-check" className="text-title text-ink">{copy.checkTitle}</h3>
      <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink-muted">{copy.checkBody}</p>
      <div className="mt-4 divide-y divide-border-subtle border-y border-border-subtle">
        {comparisons.map(({ id, said, heard }, index) => {
          const separated = judgeGap(said, heard).verdict === "meaningful";
          return (
            <div key={id} className="grid grid-cols-2 items-center gap-x-3 gap-y-2 py-3 sm:grid-cols-4">
              <h4 className="text-sm font-medium text-ink">{copy.checkLabels[index]}</h4>
              <span className={`justify-self-end text-sm font-medium sm:order-last ${separated ? "text-pencil" : "text-ink-muted"}`}>
                {separated ? copy.separated : copy.overlap}
              </span>
              {[said, heard].map((scores, i) => (
                <div key={i}>
                  <span className="block text-xs text-ink-muted">{copy.checkColumns[i]}</span>
                  <span className="font-mono text-sm tabular-nums text-ink">{scores.join(" · ")}</span>
                </div>
              ))}
            </div>
          );
        })}
      </div>
      <p className="mt-4 max-w-3xl text-sm leading-relaxed text-ink">{copy.checkChange}</p>
      <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink-muted">
        {formatTemplate(copy.engineChange, {
          old: percent.format(synthetic.paired.meanOldB),
          now: percent.format(synthetic.paired.meanNewB),
        })}
      </p>
      <p className="mt-2 max-w-3xl text-xs leading-relaxed text-ink-muted">{copy.checkSource}</p>
      <h3 className="mt-5 border-t border-border-subtle pt-5 text-title text-ink">{copy.pilotTitle}</h3>
      <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink">
        {formatTemplate(copy.pilotResults, {
          n: pilot.gradedAnswers,
          neutral: pilot.verdicts.not_meaningful,
          overlap: pilot.positiveMedianGapsRejectedForOverlap,
        })}
      </p>
      <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink-muted">
        {formatTemplate(copy.pilotLimits, {
          n: pilot.gradedAnswers,
          a: percent.format(pilot.engine_a.meanWer),
          b: percent.format(pilot.engine_b.meanWer),
        })}
      </p>
      <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink">
        {formatTemplate(copy.pilotFollowUp, {
          aBefore: percent.format(pilot.postFeedbackCase.before.werA),
          aAfter: percent.format(pilot.postFeedbackCase.after.werA),
          bBefore: percent.format(pilot.postFeedbackCase.before.werB),
          bAfter: percent.format(pilot.postFeedbackCase.after.werB),
          heardBefore: pilot.postFeedbackCase.before.heard.join(" · "),
          heardAfter: pilot.postFeedbackCase.after.heard.join(" · "),
        })}
      </p>
      <p className="mt-2 max-w-3xl text-xs leading-relaxed text-ink-muted">
        <a className="font-medium text-ink underline underline-offset-2" href="/evidence/validation.json">
          {copy.evidenceLabel}
        </a>
      </p>
    </section>
  );
}
