import type { Difficulty, TopicId } from "../types";
import { difficultyFor, PLATFORM_BY_ID, type PlatformId } from "./platforms";

export interface ProblemInfo {
  title: string;
  difficulty: Difficulty;
  /** LeetCode's own topic tags. */
  tags: string[];
}

/**
 * leetcode.com doesn't let other sites call its API from the browser, so these
 * public mirrors are asked instead, in order. Only the problem's slug is sent.
 */
const SOURCES = [
  (slug: string) => `https://leetcode-api-pied.vercel.app/problem/${encodeURIComponent(slug)}`,
  (slug: string) => `https://alfa-leetcode-api.onrender.com/select?titleSlug=${encodeURIComponent(slug)}`,
];
const TIMEOUT_MS = 8000;

/** Reads either mirror's response; null if it isn't a problem. */
export function parseProblemInfo(data: unknown): ProblemInfo | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  const title = d.title ?? d.questionTitle;
  const difficulty = d.difficulty;
  if (typeof title !== "string" || !title) return null;
  if (difficulty !== "Easy" && difficulty !== "Medium" && difficulty !== "Hard") return null;
  const tags = Array.isArray(d.topicTags) ? d.topicTags.map((t) => t?.name).filter((n) => typeof n === "string") : [];
  return { title, difficulty, tags };
}

/** Null when no source knows the problem or none can be reached. */
export async function fetchProblemInfo(slug: string, signal: AbortSignal): Promise<ProblemInfo | null> {
  for (const source of SOURCES) {
    if (signal.aborted) return null;
    try {
      const res = await fetch(source(slug), { signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]) });
      const info = res.ok ? parseProblemInfo(await res.json()) : null;
      if (info) return info;
    } catch {
      // Down, slow or offline: try the next one.
    }
  }
  return null;
}

/** Most telling tags first: "Array" is on nearly everything, "Trie" says it all. */
const TOPIC_RULES: [TopicId, string[]][] = [
  ["linked-list", ["Linked List"]],
  ["sliding-window", ["Sliding Window"]],
  ["trees", ["Binary Tree", "Binary Search Tree", "Tree"]],
  [
    "advanced-graphs",
    ["Shortest Path", "Dijkstra's Algorithm", "Minimum Spanning Tree", "Eulerian Circuit", "Strongly Connected Component", "Biconnected Component"],
  ],
  ["backtracking", ["Backtracking"]],
  ["dp-1d", ["Dynamic Programming"]],
  ["graphs", ["Graph Theory", "Graph", "Topological Sort", "Depth-First Search", "Breadth-First Search"]],
  ["heap", ["Heap (Priority Queue)"]],
  ["greedy", ["Greedy"]],
  ["stack", ["Stack", "Monotonic Stack"]],
  ["bit-manipulation", ["Bit Manipulation"]],
  ["two-pointers", ["Two Pointers"]],
  ["binary-search", ["Binary Search"]],
  ["graphs", ["Union-Find"]],
  ["math-geometry", ["Math", "Geometry", "Matrix", "Number Theory", "Simulation"]],
  ["arrays-hashing", ["Array", "Hash Table", "String", "Sorting", "Prefix Sum", "Counting"]],
];

/** The closest of the tracker's topics to LeetCode's tags. A best guess; null if nothing fits. */
export function topicFromTags(tags: string[], title = ""): TopicId | null {
  const has = (...names: string[]) => names.some((n) => tags.includes(n));
  // LeetCode has no tag for intervals.
  if (/\bintervals?\b|\bmeeting rooms?\b/i.test(title)) return "intervals";
  if (has("Dynamic Programming") && !has("Backtracking", "Binary Tree", "Tree")) {
    if (has("Greedy")) return "greedy";
    if (has("Matrix", "Longest Common Subsequence")) return "dp-2d";
    if (!has("Shortest Path")) return "dp-1d";
  }
  if (has("Trie")) return "tries";
  if (has("Two Pointers") && has("Greedy") && !has("Heap (Priority Queue)")) return "two-pointers";
  return TOPIC_RULES.find(([, names]) => has(...names))?.[0] ?? null;
}

/** What could be found out about a problem from its link. Null fields are left for you to fill in. */
export interface Lookup {
  title: string;
  difficulty: Difficulty | null;
  /** The platform's own rating. */
  level?: string;
  tags: string[];
  topic: TopicId | null;
}

/** Codeforces tags, most telling first. */
const CODEFORCES_RULES: [TopicId, string[]][] = [
  ["game-theory", ["games"]],
  ["strings", ["string suffix structures", "strings", "hashing", "expression parsing"]],
  ["advanced-graphs", ["shortest paths", "flows", "graph matchings", "2-sat"]],
  ["trees", ["trees"]],
  ["number-theory", ["number theory", "chinese remainder theorem"]],
  ["combinatorics", ["combinatorics", "probabilities"]],
  ["dp-1d", ["dp"]],
  ["graphs", ["graphs", "dfs and similar"]],
  ["range-queries", ["data structures", "dsu"]],
  ["two-pointers", ["two pointers"]],
  ["binary-search", ["binary search", "ternary search"]],
  ["bit-manipulation", ["bitmasks"]],
  ["constructive", ["constructive algorithms"]],
  ["greedy", ["greedy"]],
  ["math-geometry", ["geometry", "math", "matrices", "fft"]],
  ["arrays-hashing", ["sortings"]],
  ["implementation", ["implementation", "brute force"]],
];

export function topicFromCodeforcesTags(tags: string[]): TopicId | null {
  return CODEFORCES_RULES.find(([, names]) => names.some((n) => tags.includes(n)))?.[0] ?? null;
}

/** Neither site can be asked about one problem, so the whole list is fetched once per visit. */
const LIST_TIMEOUT_MS = 30_000;
const lists = new Map<string, Promise<unknown>>();

function fetchList(url: string): Promise<unknown> {
  let list = lists.get(url);
  if (!list) {
    list = fetch(url, { signal: AbortSignal.timeout(LIST_TIMEOUT_MS) }).then((res) => {
      if (!res.ok) throw new Error(`${res.status} from ${url}`);
      return res.json();
    });
    lists.set(url, list);
    // Try again next time rather than remembering a failure.
    list.catch(() => lists.delete(url));
  }
  return list;
}

type CodeforcesList = { result: { problems: { contestId?: number; index: string; name: string; rating?: number; tags: string[] }[] } };

async function lookupCodeforces(key: string): Promise<Lookup | null> {
  const data = (await fetchList("https://codeforces.com/api/problemset.problems")) as CodeforcesList;
  const p = data.result.problems.find((x) => `${x.contestId}${x.index}` === key);
  if (!p) return null;
  const level = p.rating === undefined ? undefined : String(p.rating);
  return {
    title: p.name,
    difficulty: level ? difficultyFor(PLATFORM_BY_ID.codeforces, level) : null,
    level,
    tags: p.tags,
    topic: topicFromCodeforcesTags(p.tags),
  };
}

/** AtCoder Problems’ estimates go below zero for the easiest tasks; the site shows them squeezed above it, like this. */
export function atcoderRating(raw: number): number {
  return Math.round(raw >= 400 ? raw : 400 / Math.exp(1 - raw / 400));
}

async function lookupAtCoder(key: string): Promise<Lookup | null> {
  const base = "https://kenkoooo.com/atcoder/resources";
  const [problems, models] = (await Promise.all([
    fetchList(`${base}/problems.json`),
    // The title is still worth having without the rating.
    fetchList(`${base}/problem-models.json`).catch(() => ({})),
  ])) as [{ id: string; name: string }[], Record<string, { difficulty?: number } | undefined>];
  const p = problems.find((x) => x.id === key);
  if (!p) return null;
  const raw = models[key]?.difficulty;
  const level = raw === undefined ? undefined : String(atcoderRating(raw));
  return { title: p.name, difficulty: level ? difficultyFor(PLATFORM_BY_ID.atcoder, level) : null, level, tags: [], topic: null };
}

/** Platforms whose problems can be looked up from the browser. WhiteBox and the rest don’t allow it. */
const LOOKUPS: Partial<Record<PlatformId, (key: string, signal: AbortSignal) => Promise<Lookup | null>>> = {
  leetcode: async (slug, signal) => {
    const info = await fetchProblemInfo(slug, signal);
    return info && { ...info, topic: topicFromTags(info.tags, info.title) };
  },
  codeforces: lookupCodeforces,
  atcoder: lookupAtCoder,
};

export const canLookUp = (platform: PlatformId) => platform in LOOKUPS;

/** Null when the problem isn't known or the source can't be reached. */
export async function lookupProblem(platform: PlatformId, key: string, signal: AbortSignal): Promise<Lookup | null> {
  try {
    return (await LOOKUPS[platform]?.(key, signal)) ?? null;
  } catch {
    return null;
  }
}
