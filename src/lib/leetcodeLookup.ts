import type { Difficulty, TopicId } from "../types";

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
