import type { Difficulty, Problem } from "../types";
import { normalizeUrl } from "./util";

export type PlatformId =
  | "leetcode"
  | "whitebox"
  | "codeforces"
  | "atcoder"
  | "cses"
  | "codechef"
  | "hackerrank"
  | "kattis"
  | "advent"
  | "euler"
  | "other";

/** What a problem's address says about it. */
export interface ProblemRef {
  /** Identifies the problem within its platform, however the link was written. */
  key: string;
  /** Tidied-up address. */
  url: string;
  /** Best guess from the address; empty if it doesn't say. */
  title: string;
}

/**
 * How a platform grades problems. `levels` are named steps, `rating` is a
 * number; both also map to Easy / Medium / Hard so platforms can be compared.
 */
export type Scale =
  | { kind: "levels"; levels: { label: string; hint: string; difficulty: Difficulty }[] }
  | { kind: "rating"; medium: number; hard: number };

export interface Platform {
  id: PlatformId;
  label: string;
  /** Matches the site itself and its subdomains. */
  hosts: string[];
  /** Where a problem added by title alone links to. */
  browseUrl: (title: string) => string;
  scale?: Scale;
  read?: (url: URL) => ProblemRef | null;
}

function titleFromSlug(slug: string): string {
  return slug
    .split("-")
    .map((w) => (/^(ii|iii|iv|vi{0,3}|ix)$/.test(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ");
}

export const PLATFORMS: Platform[] = [
  {
    id: "leetcode",
    label: "LeetCode",
    hosts: ["leetcode.com", "leetcode.cn"],
    browseUrl: (title) => `https://leetcode.com/problemset/?search=${encodeURIComponent(title)}`,
    read: ({ pathname }) => {
      const slug = pathname.match(/\/problems\/([^/]+)/i)?.[1]?.toLowerCase();
      return slug ? { key: slug, url: `https://leetcode.com/problems/${slug}/`, title: titleFromSlug(slug) } : null;
    },
  },
  {
    id: "whitebox",
    label: "WhiteBox",
    hosts: ["whitebox.ac"],
    browseUrl: () => "https://whitebox.ac/problems",
    scale: {
      kind: "levels",
      levels: [
        { label: "Easy", hint: "1–1.5", difficulty: "Easy" },
        { label: "Easy+", hint: "2–2.5", difficulty: "Easy" },
        { label: "Normal", hint: "3–3.5", difficulty: "Medium" },
        { label: "Normal+", hint: "4–4.5", difficulty: "Medium" },
        { label: "Hard", hint: "5–5.5", difficulty: "Hard" },
        { label: "Harder", hint: "6", difficulty: "Hard" },
        { label: "Insane", hint: "7–7.5", difficulty: "Hard" },
        { label: "Expert", hint: "8", difficulty: "Hard" },
        { label: "Master", hint: "9–9.5", difficulty: "Hard" },
        { label: "Grandmaster", hint: "10", difficulty: "Hard" },
        { label: "Glitched", hint: "11", difficulty: "Hard" },
      ],
    },
    read: ({ pathname }) => {
      const slug = pathname.match(/^\/problems\/([^/]+)/i)?.[1]?.toLowerCase();
      return slug ? { key: slug, url: `https://whitebox.ac/problems/${slug}`, title: titleFromSlug(slug) } : null;
    },
  },
  {
    id: "codeforces",
    label: "Codeforces",
    hosts: ["codeforces.com"],
    browseUrl: () => "https://codeforces.com/problemset",
    scale: { kind: "rating", medium: 1200, hard: 1900 },
    read: ({ pathname }) => {
      const set = pathname.match(/\/problemset\/problem\/(\d+)\/(\w+)/i);
      const contest = pathname.match(/\/(contest|gym)\/(\d+)\/problem\/(\w+)/i);
      const id = set?.[1] ?? contest?.[2];
      const index = (set?.[2] ?? contest?.[3])?.toUpperCase();
      if (!id || !index) return null;
      // Private group contests only open at their own address.
      const url = pathname.startsWith("/group/")
        ? `https://codeforces.com${pathname}`
        : contest?.[1]?.toLowerCase() === "gym"
          ? `https://codeforces.com/gym/${id}/problem/${index}`
          : `https://codeforces.com/problemset/problem/${id}/${index}`;
      return { key: `${id}${index}`, url, title: "" };
    },
  },
  {
    id: "atcoder",
    label: "AtCoder",
    hosts: ["atcoder.jp"],
    browseUrl: () => "https://kenkoooo.com/atcoder/",
    scale: { kind: "rating", medium: 800, hard: 1600 },
    read: ({ pathname }) => {
      const m = pathname.match(/\/contests\/([^/]+)\/tasks\/(\w+)/i);
      return m ? { key: m[2]!, url: `https://atcoder.jp/contests/${m[1]}/tasks/${m[2]}`, title: "" } : null;
    },
  },
  {
    id: "cses",
    label: "CSES",
    hosts: ["cses.fi"],
    browseUrl: () => "https://cses.fi/problemset/",
    read: ({ pathname }) => {
      const id = pathname.match(/\/problemset\/(?:task|submit|result|stats)\/(\d+)/)?.[1];
      return id ? { key: id, url: `https://cses.fi/problemset/task/${id}`, title: "" } : null;
    },
  },
  {
    id: "codechef",
    label: "CodeChef",
    hosts: ["codechef.com"],
    browseUrl: () => "https://www.codechef.com/practice",
    read: ({ pathname }) => {
      const code = pathname.match(/\/problems\/(\w+)/i)?.[1]?.toUpperCase();
      return code ? { key: code, url: `https://www.codechef.com/problems/${code}`, title: "" } : null;
    },
  },
  {
    id: "hackerrank",
    label: "HackerRank",
    hosts: ["hackerrank.com"],
    browseUrl: () => "https://www.hackerrank.com/domains",
    read: ({ pathname }) => {
      const m = pathname.match(/^(\/contests\/[^/]+)?\/challenges\/([^/]+)/i);
      if (!m) return null;
      const slug = m[2]!.toLowerCase();
      return { key: slug, url: `https://www.hackerrank.com${m[1] ?? ""}/challenges/${slug}/problem`, title: titleFromSlug(slug) };
    },
  },
  {
    id: "kattis",
    label: "Kattis",
    hosts: ["kattis.com"],
    browseUrl: () => "https://open.kattis.com/problems",
    read: ({ origin, pathname }) => {
      const m = pathname.match(/^(.*\/problems\/)(\w+)/i);
      return m ? { key: m[2]!.toLowerCase(), url: `${origin}${m[1]}${m[2]}`, title: titleFromSlug(m[2]!) } : null;
    },
  },
  {
    id: "advent",
    label: "Advent of Code",
    hosts: ["adventofcode.com"],
    browseUrl: () => "https://adventofcode.com/events",
    read: ({ pathname }) => {
      const m = pathname.match(/^\/(\d{4})\/day\/(\d+)/);
      return m
        ? { key: `${m[1]}-${m[2]}`, url: `https://adventofcode.com/${m[1]}/day/${m[2]}`, title: `Advent of Code ${m[1]}, Day ${m[2]}` }
        : null;
    },
  },
  {
    id: "euler",
    label: "Project Euler",
    hosts: ["projecteuler.net"],
    browseUrl: () => "https://projecteuler.net/archives",
    read: ({ pathname }) => {
      const id = pathname.match(/^\/problem=(\d+)/)?.[1];
      return id ? { key: id, url: `https://projecteuler.net/problem=${id}`, title: `Project Euler ${id}` } : null;
    },
  },
  { id: "other", label: "Other", hosts: [], browseUrl: () => "" },
];

export const PLATFORM_BY_ID = Object.fromEntries(PLATFORMS.map((p) => [p.id, p])) as Record<PlatformId, Platform>;

function toUrl(url: string): URL | null {
  try {
    return new URL(normalizeUrl(url));
  } catch {
    return null;
  }
}

/** A problem's platform is read from its link, so nothing extra has to be stored. */
export function platformOf(url: string): Platform {
  const host = toUrl(url)?.hostname.toLowerCase();
  // Problems added by title link to AtCoder Problems, the usual way to search AtCoder.
  if (host === "kenkoooo.com") return PLATFORM_BY_ID.atcoder;
  return PLATFORMS.find((p) => p.hosts.some((h) => host === h || host?.endsWith(`.${h}`))) ?? PLATFORM_BY_ID.other;
}

/** Null if the link isn't to a particular problem on a known platform. */
export function readProblemUrl(url: string): ProblemRef | null {
  const parsed = toUrl(url);
  return parsed ? (platformOf(url).read?.(parsed) ?? null) : null;
}

/** Easy / Medium / Hard for a platform's own level or rating; null if it isn't one. */
export function difficultyFor(platform: Platform, level: string): Difficulty | null {
  const { scale } = platform;
  if (scale?.kind === "levels") return scale.levels.find((l) => l.label === level)?.difficulty ?? null;
  if (scale?.kind !== "rating" || level.trim() === "") return null;
  const n = Number(level);
  if (!Number.isFinite(n)) return null;
  return n >= scale.hard ? "Hard" : n >= scale.medium ? "Medium" : "Easy";
}

/** Platforms that have at least one of these problems, with how many. */
export function platformCounts(problems: Problem[]): { platform: Platform; count: number }[] {
  const counts = new Map<PlatformId, number>();
  for (const p of problems) {
    const { id } = platformOf(p.url);
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return PLATFORMS.filter((p) => counts.has(p.id)).map((platform) => ({ platform, count: counts.get(platform.id)! }));
}
