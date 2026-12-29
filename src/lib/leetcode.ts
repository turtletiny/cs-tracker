import type { Attempt, Problem, Rating, TopicId } from "../types";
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

function titleFromSlug(slug: string): string {
  return slug
    .split("-")
    .map((w) => (/^(ii|iii|iv|vi{0,3}|ix)$/.test(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ");
}

export const leetcodeSlug = (url: string) => url.match(/leetcode\.(?:com|cn)\/problems\/([^/?#\s]+)/i)?.[1]?.toLowerCase() ?? null;

export interface ProblemInput {
  title: string;
  /** Empty when only a title was typed. */
  url: string;
}

/** Reads what was typed or pasted: a LeetCode link, any other link, or a title (“704. Binary Search” works too). */
export function parseProblemInput(input: string): ProblemInput {
  const text = input.trim();
  const slug = leetcodeSlug(text);
  if (slug) return { title: titleFromSlug(slug), url: `https://leetcode.com/problems/${slug}/` };
  if (/^(https?:\/\/\S+|[\w-]+(\.[\w-]+)+\/\S*)$/i.test(text)) return { title: "", url: normalizeUrl(text) };
  return { title: text.replace(/^\d+\.\s*/, ""), url: "" };
}

/** Problems already on the list that match: `exact` is the same problem, `similar` contain the typed text. */
export function matchProblems(problems: Problem[], input: ProblemInput): { exact: Problem | null; similar: Problem[] } {
  const slug = leetcodeSlug(input.url) ?? slugify(input.title);
  const exact =
    problems.find((p) => (input.url !== "" && p.url === input.url) || (slug !== "" && (leetcodeSlug(p.url) ?? slugify(p.title)) === slug)) ??
    null;
  const q = input.title.toLowerCase();
  const similar = input.url || !q ? [] : problems.filter((p) => p.title.toLowerCase().includes(q));
  return { exact, similar };
}

/** Where a problem added by title alone links to: a search finds it whatever its exact address is. */
export function searchUrl(title: string): string {
  return `https://leetcode.com/problemset/?search=${encodeURIComponent(title)}`;
}
