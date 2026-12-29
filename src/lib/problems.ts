import type { Attempt, Problem, Rating, TopicId } from "../types";
import { platformOf, readProblemUrl } from "./platforms";
import { normalizeUrl } from "./util";

export const RATINGS: { id: Rating; label: string; hint: string }[] = [
  { id: "easy", label: "Easy", hint: "Solved quickly, no hints" },
  { id: "good", label: "Good", hint: "Solved with some thought" },
  { id: "hard", label: "Hard", hint: "Struggled, but got there" },
  { id: "failed", label: "Failed", hint: "Needed the solution" },
];

export interface ProblemStat {
  count: number;
  last: Attempt | null;
}

/** Attempts are stored newest-first; the first one seen per problem is the latest. */
export function buildStats(attempts: Attempt[]): Map<string, ProblemStat> {
  const stats = new Map<string, ProblemStat>();
  for (const a of attempts) {
    const s = stats.get(a.problemId);
    if (s) {
      s.count += 1;
      if (s.last && a.at > s.last.at) s.last = a;
    } else {
      stats.set(a.problemId, { count: 1, last: a });
    }
  }
  return stats;
}

export type PickMode = "smart" | "new" | "review" | "any";

export const PICK_MODES: { id: PickMode; label: string; hint: string }[] = [
  { id: "smart", label: "Smart", hint: "Favours unseen problems, ones you struggled with and topics in your mistake log, and mixes topics" },
  { id: "new", label: "Unseen", hint: "Only problems you haven’t attempted" },
  { id: "review", label: "Review", hint: "Only problems last rated hard or failed" },
  { id: "any", label: "Any", hint: "Uniformly random" },
];

const RATING_WEIGHT: Record<Rating, number> = { failed: 5, hard: 4, good: 1.5, easy: 0.5 };

export function weightFor(stat: ProblemStat | undefined, now: number): number {
  if (!stat?.last) return 3;
  const days = Math.max(0, (now - new Date(stat.last.at).getTime()) / 86_400_000);
  // Problems you haven't seen in a while drift back up.
  return RATING_WEIGHT[stat.last.rating] * (1 + Math.min(days, 30) / 10);
}

export function candidatesFor(pool: Problem[], stats: Map<string, ProblemStat>, mode: PickMode): Problem[] {
  switch (mode) {
    case "new":
      return pool.filter((p) => !stats.has(p.id));
    case "review":
      return pool.filter((p) => {
        const r = stats.get(p.id)?.last?.rating;
        return r === "hard" || r === "failed";
      });
    default:
      return pool;
  }
}

export interface SmartOptions {
  /** 0–1 per topic, from the mistake log; those topics come up more. */
  weakness?: Map<TopicId, number>;
  /** The topic just drawn; it comes up less, so practice stays interleaved. */
  avoidTopic?: TopicId | null;
}

/** Smart-mode weight once the mistake log and the last topic are taken into account. */
export function smartWeight(problem: Problem, stat: ProblemStat | undefined, now: number, opts: SmartOptions = {}): number {
  let w = weightFor(stat, now);
  w *= 1 + (opts.weakness?.get(problem.topic) ?? 0);
  if (opts.avoidTopic && problem.topic === opts.avoidTopic) w *= 0.3;
  return w;
}

export function pickProblem(
  pool: Problem[],
  stats: Map<string, ProblemStat>,
  mode: PickMode,
  opts: { excludeId?: string | null; random?: () => number; now?: number } & SmartOptions = {},
): Problem | null {
  const random = opts.random ?? Math.random;
  const now = opts.now ?? Date.now();
  let candidates = candidatesFor(pool, stats, mode);
  if (candidates.length > 1 && opts.excludeId) {
    candidates = candidates.filter((p) => p.id !== opts.excludeId);
  }
  if (candidates.length === 0) return null;

  if (mode !== "smart") {
    return candidates[Math.floor(random() * candidates.length)] ?? null;
  }

  const weights = candidates.map((p) => smartWeight(p, stats.get(p.id), now, opts));
  const total = weights.reduce((a, b) => a + b, 0);
  let r = random() * total;
  for (let i = 0; i < candidates.length; i++) {
    r -= weights[i]!;
    if (r < 0) return candidates[i]!;
  }
  return candidates[candidates.length - 1]!;
}

/** Whole minutes from a text field, or null if it’s blank or not a sensible time. */
export function parseMinutes(input: string): number | null {
  const n = Math.round(Number(input));
  return Number.isFinite(n) && n > 0 && n <= 1440 ? n : null;
}

export function slugify(title: string): string {
  return title
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export interface ProblemInput {
  title: string;
  /** Empty when only a title was typed. */
  url: string;
}

/** Reads what was typed or pasted: a link to any platform, or a title (“704. Binary Search” works too). */
export function parseProblemInput(input: string): ProblemInput {
  const text = input.trim();
  const link = /^[\w-]+(\.[\w-]+)+\/\S*$/.test(text) ? text : text.match(/https?:\/\/\S+/i)?.[0];
  if (link) {
    const ref = readProblemUrl(link);
    return ref ? { title: ref.title, url: ref.url } : { title: "", url: normalizeUrl(link) };
  }
  return { title: text.replace(/^\d+\.\s*/, ""), url: "" };
}

/** Problems already on the list that match: `exact` is the same problem, `similar` contain the typed text. */
export function matchProblems(problems: Problem[], input: ProblemInput): { exact: Problem | null; similar: Problem[] } {
  const slug = slugify(input.title);

  if (input.url) {
    const platform = platformOf(input.url);
    const key = readProblemUrl(input.url)?.key;
    const same = (p: Problem) => {
      if (!key) return p.url === input.url;
      if (platformOf(p.url) !== platform) return false;
      const other = readProblemUrl(p.url);
      // One added by title has no address of its own to compare.
      return other ? other.key === key : slug !== "" && slugify(p.title) === slug;
    };
    return { exact: problems.find(same) ?? null, similar: [] };
  }

  if (!input.title) return { exact: null, similar: [] };
  const sameTitle = problems.filter(
    (p) => slug !== "" && (slugify(p.title) === slug || (platformOf(p.url).id === "leetcode" && readProblemUrl(p.url)?.key === slug)),
  );
  const q = input.title.toLowerCase();
  const similar = problems.filter((p) => sameTitle.includes(p) || p.title.toLowerCase().includes(q));
  // The same title on two platforms is two problems: leave the choice open.
  return { exact: sameTitle.length === 1 ? sameTitle[0]! : null, similar };
}
