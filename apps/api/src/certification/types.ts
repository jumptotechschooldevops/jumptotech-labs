// Public contract. No server imports or content files belong here.
export type Unit = {
  id: string;
  objective: string;
  title: string;
  explanation: string;
  concepts: string[];
  production: string;
  example: string;
  configuration: string | null;
  command: string;
  mistake: string;
  troubleshooting: string;
  interview: string;
  minutes: number;
  labs: string[];
  references: string[];
  checks: { id: string; question: string }[];
};
export type Prompt = {
  id: string;
  objective: string;
  difficulty: string;
  question: string;
  labs: string[];
  production: boolean;
  troubleshooting: boolean;
};
export type Model = {
  answer: string;
  simple: string;
  technical: string;
  example: string;
  followUp: string;
  misconception: string;
  rubric: string[];
  concepts: string[];
};
export type Question = { id: string; type: string; question: string; options: string[] };
export type Review = {
  correct: number[];
  incorrect: Record<string, string>;
  explanation: string;
  reference: string;
};
export type Form = { id: string; minutes: number; passingPercent: number; instructions: string };
export type Catalog = {
  units: Unit[];
  prompts: Prompt[];
  forms: Form[];
  domains: string[];
  threshold: number;
  beginner: string[];
  labNotes: Record<string, string>;
  available: string[];
  pool: { id: string; objective: string; difficulty: string }[];
};
export type Count = { right: number; total: number };
export type Attempt = {
  id: string;
  form: string;
  ids: string[];
  started: number;
  deadline?: number;
  ended?: number;
  answers: Record<string, number[]>;
  flags: string[];
  index: number;
  result?: {
    points: number;
    passed: boolean;
    domains: Record<string, Count>;
    objectives: Record<string, Count>;
  };
};
export type Progress = {
  revision: number;
  completed: string[];
  last?: string;
  bookmarks: string[];
  checks: { key: string; text: string; at: number }[];
  interviews: Record<string, { text: string; score?: number; again: boolean; revealed?: boolean }>;
  attempts: Attempt[];
  wrong: string[];
  practice: Record<string, Count>;
  activity: { at: number; label: string }[];
};
export type Snapshot = {
  state: Progress;
  now: number;
  items: Question[];
  feedback?: Review;
  model?: Model;
  check?: { answer: string; explanation: string };
};
export type Filter = { objective: string; domain: string; difficulty: string; mode: string; size: number };
