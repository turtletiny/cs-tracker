/** The pillars the app ships with. */
export type SeedPillarId =
  | "programming"
  | "architecture"
  | "algorithms"
  | "math"
  | "os"
  | "networking"
  | "databases"
  | "languages"
  | "distributed";

/** Seeded pillars use their SeedPillarId; ones you add get a generated id. */
export type PillarId = string;

export interface Resource {
  id: string;
  label: string;
  url: string;
}

/**
 * One resource on a pillar's roadmap. It shows as one node per chapter (or
 * other part) followed by a completion milestone, or as a lone milestone if
 * it has no parts.
 */
export interface Rung {
  id: string;
  label: string;
  url: string;
  /** Optional sub-track within the pillar, e.g. "LeetCode". */
  track: string;
  /** When set, chapters and progress come from this book instead of the fields below. */
  bookId: string | null;
  /** Number of parts, or null for a single milestone. */
  chapters: number | null;
  chaptersDone: number;
  /** What a part is called: "chapter", "project", "lab"… */
  unit: string;
  chapterTitles: string[];
  /** Other pillars this step also builds. */
  related: PillarId[];
  startedAt: string | null;
  doneAt: string | null;
}

export interface PillarState {
  id: PillarId;
  title: string;
  /** Shorter name for tight spaces (roadmap rows, the web, tags). */
  short: string;
  /** One-line description shown under the title. */
  why: string;
  /** Name of the pillar's icon (see components/PillarIcon). */
  icon?: string;
  /** True for pillars you added; only these can be deleted. */
  custom?: boolean;
  /** True for pillars you’re working on right now; they come first on the overview. */
  focus?: boolean;
  bookId: string | null;
  rungs: Rung[];
  resources: Resource[];
  notes: string;
}

export interface ScheduleBlock {
  id: string;
  /** HH:MM, 24-hour */
  start: string;
  end: string;
  label: string;
  pillarId: PillarId | null;
  /** 0 = Sunday … 6 = Saturday */
  days: number[];
}

export type BookStatus = "want" | "reading" | "finished" | "abandoned";

export interface ReadingEntry {
  id: string;
  /** yyyy-mm-dd */
  date: string;
  /** Chapters completed as of the end of the session. */
  chapter: number | null;
  minutes: number | null;
  note: string;
}

export interface Book {
  id: string;
  title: string;
  author: string;
  coverUrl: string;
  totalChapters: number | null;
  currentChapter: number;
  chapterTitles?: string[];
  status: BookStatus;
  pillarId: PillarId | null;
  startedAt: string | null;
  finishedAt: string | null;
  rating: number | null;
  entries: ReadingEntry[];
  createdAt: string;
}

export type ChecklistId = "dsa";

export interface ChecklistItem {
  id: string;
  list: ChecklistId;
  group: string;
  label: string;
  doneAt: string | null;
}

/** Topics on the NeetCode roadmap. */
export type NeetCodeTopicId =
  | "arrays-hashing"
  | "two-pointers"
  | "sliding-window"
  | "stack"
  | "binary-search"
  | "linked-list"
  | "trees"
  | "tries"
  | "heap"
  | "backtracking"
  | "graphs"
  | "advanced-graphs"
  | "dp-1d"
  | "dp-2d"
  | "greedy"
  | "intervals"
  | "math-geometry"
  | "bit-manipulation";

export type TopicId =
  | NeetCodeTopicId
  | "implementation"
  | "constructive"
  | "number-theory"
  | "combinatorics"
  | "range-queries"
  | "strings"
  | "game-theory"
  | "build-data-structures"
  | "object-design"
  | "concurrency"
  | "memory-performance"
  | "operating-systems"
  | "networking"
  | "distributed-systems"
  | "system-design"
  | "debugging"
  | "machine-learning";

export type Difficulty = "Easy" | "Medium" | "Hard";

export interface Problem {
  id: string;
  title: string;
  topic: TopicId;
  difficulty: Difficulty;
  /** The platform's own grading, e.g. "1400" on Codeforces or "Normal+" on WhiteBox. */
  level?: string;
  /** Also says which platform it's on (see lib/platforms). Empty if it was added without a link. */
  url: string;
  custom?: boolean;
}

export type Rating = "easy" | "good" | "hard" | "failed";

export interface Attempt {
  id: string;
  problemId: string;
  rating: Rating;
  /** ISO timestamp */
  at: string;
  /** How long it took, if you noted it. */
  minutes?: number;
}

/** Why an attempt went wrong. Labels live in lib/mistakes.ts. */
export type MistakeTag =
  | "pattern"
  | "implementation"
  | "edge-case"
  | "complexity"
  | "off-by-one"
  | "misread"
  | "time"
  | "language"
  | "gave-up";

/** Finer detail on how a hard or failed attempt ended. Optional. */
export type MistakeOutcome = "hints" | "struggled" | "partial" | "solution";

/** One entry in the mistake log, written right after a hard or failed attempt. */
export interface MistakeEntry {
  id: string;
  problemId: string;
  /** The attempt it was written for, or null if that attempt was deleted. */
  attemptId: string | null;
  /** ISO timestamp */
  at: string;
  outcome: MistakeOutcome | null;
  tags: MistakeTag[];
  /** What went wrong, in your own words. */
  note: string;
  /** The key insight missed, or what to do differently next time. */
  insight: string;
}
