export type Question = { id: string; text: string; category: string; keyTerms: string[] };

// Source of truth for the bank. supabase/migrations/0001_init.sql seeds the same rows (a test keeps them in sync).
export const QUESTIONS: Question[] = [
  {
    id: "q1",
    text: "Tell me about yourself and what you are looking for in your next role.",
    category: "introduction",
    keyTerms: ["experience", "background", "skills", "goal"],
  },
  {
    id: "q2",
    text: "Describe a challenging project you worked on. What was your role, and what was the result?",
    category: "behavioral",
    keyTerms: ["project", "challenge", "role", "result", "deadline"],
  },
  {
    id: "q3",
    text: "Tell me about a time you disagreed with a teammate. How did you handle it?",
    category: "teamwork",
    keyTerms: ["teammate", "disagreement", "feedback", "compromise", "outcome"],
  },
  {
    id: "q4",
    text: "Describe a mistake you made at work or in school, and what you learned from it.",
    category: "growth",
    keyTerms: ["mistake", "responsibility", "lesson", "improve"],
  },
  {
    id: "q5",
    text: "What is your greatest strength, and how has it helped you deliver results?",
    category: "strengths",
    keyTerms: ["strength", "example", "impact", "result"],
  },
  {
    id: "q6",
    text: "Give an example of a time you took the lead on something without being asked.",
    category: "leadership",
    keyTerms: ["initiative", "lead", "stakeholders", "result"],
  },
  {
    id: "q7",
    text: "How do you prioritize your work when you have several deadlines at the same time?",
    category: "time management",
    keyTerms: ["prioritize", "deadline", "schedule", "communicate"],
  },
  {
    id: "q8",
    text: "Why do you want to work at this company, and where do you see yourself in three years?",
    category: "motivation",
    keyTerms: ["company", "mission", "growth", "career"],
  },
];

export const questionById = (id: string) => QUESTIONS.find((q) => q.id === id);

/** 1-based position in the bank, shown instead of the internal id ("Question 4", not "q4"). A lookup, not a call, so render code stays a plain read. */
export const QUESTION_NUMBERS: Readonly<Record<string, number>> = Object.fromEntries(QUESTIONS.map((q, k) => [q.id, k + 1]));

export type CategoryGroup = "behavior" | "growth" | "motivation";

// Eight one-question categories fold into three filters, so the /start filter row stays short.
const CATEGORY_GROUPS: Record<string, CategoryGroup> = {
  behavioral: "behavior",
  teamwork: "behavior",
  "time management": "behavior",
  growth: "growth",
  strengths: "growth",
  leadership: "growth",
  introduction: "motivation",
  motivation: "motivation",
};

export const categoryGroupOf = (category: string): CategoryGroup | undefined => CATEGORY_GROUPS[category];
