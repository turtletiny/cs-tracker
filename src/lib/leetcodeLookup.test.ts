import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchProblemInfo, parseProblemInfo, topicFromTags } from "./leetcodeLookup";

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
