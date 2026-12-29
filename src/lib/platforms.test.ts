import { describe, expect, it } from "vitest";
import type { Problem } from "../types";
import { difficultyFor, PLATFORM_BY_ID, platformCounts, platformOf, PLATFORMS, readProblemUrl } from "./platforms";
import { matchProblems, parseProblemInput } from "./problems";

const problem = (id: string, title: string, url: string): Problem => ({ id, title, url, topic: "graphs", difficulty: "Medium" });

describe("readProblemUrl", () => {
  it.each([
    ["https://whitebox.ac/problems/url-shortener?tab=solutions", "whitebox", "url-shortener", "https://whitebox.ac/problems/url-shortener"],
    ["https://codeforces.com/contest/4/problem/a", "codeforces", "4A", "https://codeforces.com/problemset/problem/4/A"],
    ["https://codeforces.com/gym/100001/problem/B", "codeforces", "100001B", "https://codeforces.com/gym/100001/problem/B"],
    ["https://atcoder.jp/contests/abc138/tasks/abc138_d?lang=en", "atcoder", "abc138_d", "https://atcoder.jp/contests/abc138/tasks/abc138_d"],
    ["https://cses.fi/problemset/task/1068/", "cses", "1068", "https://cses.fi/problemset/task/1068"],
    ["https://www.codechef.com/problems/START01", "codechef", "START01", "https://www.codechef.com/problems/START01"],
    ["https://www.hackerrank.com/challenges/ctci-lru/problem", "hackerrank", "ctci-lru", "https://www.hackerrank.com/challenges/ctci-lru/problem"],
    ["https://open.kattis.com/problems/hello", "kattis", "hello", "https://open.kattis.com/problems/hello"],
    ["https://adventofcode.com/2025/day/3#part2", "advent", "2025-3", "https://adventofcode.com/2025/day/3"],
    ["https://projecteuler.net/problem=12", "euler", "12", "https://projecteuler.net/problem=12"],
  ])("%s", (link, platform, key, url) => {
    expect(platformOf(link).id).toBe(platform);
    expect(readProblemUrl(link)).toMatchObject({ key, url });
    // The tidied link still reads as the same problem.
    expect(readProblemUrl(url)?.key).toBe(key);
  });

  it("treats other sites and look-alike hosts as Other", () => {
    expect(["https://notleetcode.com/problems/x/", "https://example.com/p/1", ""].map((u) => platformOf(u).id)).toEqual(["other", "other", "other"]);
  });

  it("keeps the platform of problems added by title", () => {
    for (const p of PLATFORMS) {
      expect(platformOf(p.browseUrl("Two Sum")).id).toBe(p.id);
      expect(readProblemUrl(p.browseUrl("Two Sum"))).toBeNull();
    }
  });
});

describe("matching across platforms", () => {
  const list = [
    problem("lru-cache", "LRU Cache", "https://leetcode.com/problems/lru-cache/"),
    problem("ring", "Put a ring on it.", "https://whitebox.ac/problems/ringbuffer"),
    problem("design", "Design Netflix", "https://whitebox.ac/problems"),
  ];
  const match = (text: string, problems = list) => matchProblems(problems, parseProblemInput(text));

  it("matches by link even when the title was edited", () => {
    expect(match("whitebox.ac/problems/ringbuffer").exact?.id).toBe("ring");
    expect(match("https://whitebox.ac/problems/design-netflix").exact?.id).toBe("design");
  });

  it("keeps the same title on another platform separate", () => {
    expect(match("https://whitebox.ac/problems/lru-cache").exact).toBeNull();
    const both = [...list, problem("wb-lru", "LRU Cache", "https://whitebox.ac/problems/lru-cache")];
    const { exact, similar } = match("LRU Cache", both);
    expect(exact).toBeNull();
    expect(similar.map((p) => p.id)).toEqual(["lru-cache", "wb-lru"]);
  });

  it("counts problems per platform", () => {
    expect(platformCounts(list).map((c) => [c.platform.id, c.count])).toEqual([
      ["leetcode", 1],
      ["whitebox", 2],
    ]);
  });
});

describe("difficultyFor", () => {
  it("maps each platform’s scale to Easy / Medium / Hard", () => {
    const { whitebox, codeforces, atcoder, leetcode } = PLATFORM_BY_ID;
    expect(["Easy+", "Normal", "Glitched", "nope"].map((l) => difficultyFor(whitebox, l))).toEqual(["Easy", "Medium", "Hard", null]);
    expect(["800", "1200", "1900", ""].map((l) => difficultyFor(codeforces, l))).toEqual(["Easy", "Medium", "Hard", null]);
    expect(difficultyFor(atcoder, "920")).toBe("Medium");
    expect(difficultyFor(leetcode, "1500")).toBeNull();
  });
});
