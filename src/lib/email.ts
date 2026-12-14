export const EMAIL_VERSION = "email-v2";

export type EmailInput = {
  company?: string;
  position?: string;
  interviewDate?: string;
  heardWer: number;
  missedTerms: string[];
};

// Strip line breaks so a value can never add lines or headers when used in a mailto: link.
const field = (value: string | undefined, placeholder: string) =>
  value?.replace(/[\r\n\t]+/g, " ").trim().slice(0, 80) || placeholder;

/**
 * email-v2: fixed template asking for a human review or another interview format. Not legal advice.
 * Changed from v1: a word error rate that rounds to 0% is never quoted as "missed about 0% of my words".
 */
export function buildEmail(input: EmailInput): { subject: string; body: string } {
  const company = field(input.company, "[Company]");
  const position = field(input.position, "[Position]");
  const date = field(input.interviewDate, "[Interview date]");
  const pct = Math.round(input.heardWer * 100);
  const terms = input.missedTerms.slice(0, 3).map((t) => `"${t}"`).join(", ");
  const finding =
    pct > 0
      ? `one of them changed or missed about ${pct}% of my words${terms ? `, including key terms such as ${terms}` : ""}`
      : terms
        ? `one of them missed key terms such as ${terms}`
        : "some wording or formatting nuances can still differ in automated transcription";

  return {
    subject: `Request for a human review of my interview for the ${position} role`,
    body: [
      `Dear ${company} recruitment team,`,
      "",
      `Thank you for the opportunity to interview for the ${position} role on ${date}.`,
      "",
      `I would like to kindly ask whether a member of your team could review my recorded answers, or whether I could complete the interview in another format, such as a live conversation. When I tested a similar answer with two speech-to-text engines, ${finding}. Because a written transcript may not fully reflect what I said, a human review would help make sure my answers are assessed on their content.`,
      "",
      "Thank you for your time and consideration.",
      "",
      "Kind regards,",
      "[Your name]",
    ].join("\n"),
  };
}
