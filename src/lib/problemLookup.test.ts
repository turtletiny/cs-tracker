import { afterEach, describe, expect, it, vi } from "vitest";
import { atcoderRating, fetchProblemInfo, lookupProblem, parseProblemInfo, topicFromCodeforcesTags, topicFromTags } from "./problemLookup";

afterEach(() => vi.unstubAllGlobals());

describe("parseProblemInfo", () => {
  const info = { title: "Two Sum", difficulty: "Easy", tags: ["Array", "Hash Table"] };
  const topicTags = [{ name: "Array" }, { name: "Hash Table" }];

  it("reads both mirrors’ formats", () => {
    expect(parseProblemInfo({ title: "Two Sum", difficulty: "Easy", topicTags })).toEqual(info);
    expect(parseProblemInfo({ questionTitle: "Two Sum", difficulty: "Easy", topicTags })).toEqual(info);
  });

  it("rejects anything else", () => {
    expect([null, "oops", {}, { detail: "Question not found" }].map(parseProblemInfo)).toEqual([null, null, null, null]);
  });
});

describe("fetchProblemInfo", () => {
  const signal = new AbortController().signal;

  it("falls back to the second mirror", async () => {
    const fetch = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce(Response.json({ questionTitle: "Two Sum", difficulty: "Easy", topicTags: [] }));
    vi.stubGlobal("fetch", fetch);
    expect((await fetchProblemInfo("two-sum", signal))?.title).toBe("Two Sum");
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("gives null when both fail", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    expect(await fetchProblemInfo("two-sum", signal)).toBeNull();
  });
});

describe("topicFromTags", () => {
  it.each([
    ["arrays-hashing", ["Array", "Hash Table"], ""],
    ["trees", ["Dynamic Programming", "Tree", "Depth-First Search", "Binary Tree"], ""],
    ["tries", ["Array", "String", "Backtracking", "Trie", "Matrix"], ""],
    ["graphs", ["Array", "Depth-First Search", "Breadth-First Search", "Union-Find", "Matrix"], ""],
    ["advanced-graphs", ["Dynamic Programming", "Graph Theory", "Heap (Priority Queue)", "Shortest Path"], ""],
    ["dp-1d", ["Array", "Dynamic Programming"], ""],
    ["dp-2d", ["Array", "Dynamic Programming", "Matrix"], ""],
    ["intervals", ["Array", "Sorting"], "Merge Intervals"],
    [null, ["Database"], ""],
  ])("%s", (topic, tags, title) => {
    expect(topicFromTags(tags, title)).toBe(topic);
  });
});

describe("lookupProblem", () => {
  const signal = new AbortController().signal;

  it("retries Codeforces after a failure, then reuses the list", async () => {
    const problems = [
      { contestId: 4, index: "A", name: "Watermelon", rating: 800, tags: ["brute force", "math"] },
      { contestId: 9999, index: "B", name: "Fresh", tags: ["dp", "games"] },
    ];
    const fetch = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce(Response.json({ status: "OK", result: { problems } }));
    vi.stubGlobal("fetch", fetch);
    expect(await lookupProblem("codeforces", "4A", signal)).toBeNull();
    expect(await lookupProblem("codeforces", "4A", signal)).toMatchObject({ title: "Watermelon", level: "800", difficulty: "Easy" });
    expect(await lookupProblem("codeforces", "9999B", signal)).toMatchObject({ difficulty: null, topic: "game-theory" });
    expect(await lookupProblem("codeforces", "1Z", signal)).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("still gives AtCoder titles when ratings are down", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => (url.endsWith("problems.json") ? Response.json([{ id: "abc138_d", name: "Ki" }]) : new Response("", { status: 500 }))),
    );
    expect(await lookupProblem("atcoder", "abc138_d", signal)).toMatchObject({ title: "Ki", difficulty: null, topic: null });
  });

  it("doesn’t ask about platforms that can’t be looked up", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    expect(await lookupProblem("whitebox", "ringbuffer", signal)).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("reads tags and ratings", () => {
    expect(topicFromCodeforcesTags(["dfs and similar", "dp", "greedy", "trees"])).toBe("trees");
    expect(topicFromCodeforcesTags(["*special"])).toBeNull();
    expect([920, 400, -848].map(atcoderRating)).toEqual([920, 400, 18]);
  });
});
