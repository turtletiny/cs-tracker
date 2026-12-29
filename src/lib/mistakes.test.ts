import { describe, expect, it } from "vitest";
import type { Attempt, MistakeEntry, Problem, TopicId } from "../types";
import { smartWeight } from "./problems";
import {
  addDays,
  buildReviews,
  clusterByTopic,
  countTags,
  dueCards,
  interleavedSet,
  latestNote,
  tagTrends,
  topicWeakness,
  weekStart,
  weeklyReflection,
} from "./mistakes";

const at = (day: string, hour = 12) => new Date(`${day}T${String(hour).padStart(2, "0")}:00:00`).toISOString();

let n = 0;
const attempt = (problemId: string, rating: Attempt["rating"], day: string): Attempt => ({
  id: `a${n++}`,
  problemId,
  rating,
  at: at(day),
});

const mistake = (problemId: string, tags: MistakeEntry["tags"], day: string, extra: Partial<MistakeEntry> = {}): MistakeEntry => ({
  id: `m${n++}`,
  problemId,
  attemptId: null,
  at: at(day),
  outcome: null,
  tags,
  note: "",
  insight: "",
  ...extra,
});

const problem = (id: string, topic: TopicId): Problem => ({ id, title: id, topic, difficulty: "Medium", url: "" });

describe("buildReviews", () => {
  it("puts failed and hard problems into review a day later", () => {
    const { cards } = buildReviews([attempt("a", "failed", "2026-03-01"), attempt("b", "hard", "2026-03-01"), attempt("c", "good", "2026-03-01")]);
    expect(cards.get("a")).toMatchObject({ step: 0, due: "2026-03-02" });
    expect(cards.get("b")).toMatchObject({ step: 0, due: "2026-03-02" });
    expect(cards.has("c")).toBe(false);
  });

  it("lengthens the interval on each clean re-solve, then retires the card", () => {
    const days = ["2026-03-01", "2026-03-02", "2026-03-05", "2026-03-12", "2026-03-26", "2026-04-25"];
    const attempts = [attempt("a", "failed", days[0]!), ...days.slice(1).map((d) => attempt("a", "good", d))];
    const { cards } = buildReviews(attempts);
    expect(cards.get("a")).toMatchObject({ step: 5, due: addDays("2026-04-25", 60), passes: 5 });

    const done = buildReviews([...attempts, attempt("a", "easy", "2026-06-24")]);
    expect(done.cards.has("a")).toBe(false);
    expect(done.events.at(-1)?.kind).toBe("graduate");
  });

  it("ignores a correct re-solve before it is due", () => {
    const { cards } = buildReviews([attempt("a", "failed", "2026-03-01"), attempt("a", "easy", "2026-03-01")]);
    expect(cards.get("a")).toMatchObject({ step: 0, due: "2026-03-02" });
  });

  it("resets on failure and steps back on hard", () => {
    const base = [attempt("a", "failed", "2026-03-01"), attempt("a", "good", "2026-03-02"), attempt("a", "good", "2026-03-05")];
    expect(buildReviews(base).cards.get("a")?.step).toBe(2);
    expect(buildReviews([...base, attempt("a", "hard", "2026-03-12")]).cards.get("a")).toMatchObject({
      step: 1,
      due: "2026-03-15",
      lapses: 1,
    });
    expect(buildReviews([...base, attempt("a", "failed", "2026-03-12")]).cards.get("a")).toMatchObject({
      step: 0,
      due: "2026-03-13",
      lapses: 1,
    });
  });

  it("orders due cards most overdue first", () => {
    const state = buildReviews([attempt("a", "failed", "2026-03-03"), attempt("b", "failed", "2026-03-01"), attempt("c", "failed", "2026-03-09")]);
    expect(dueCards(state, "2026-03-05").map((c) => c.problemId)).toEqual(["b", "a"]);
  });
});

describe("notes and patterns", () => {
  const topics: Record<string, TopicId> = { a: "graphs", b: "graphs", c: "dp-1d" };
  const topicOf = (id: string) => topics[id];

  it("uses the newest note, falling back for empty fields", () => {
    const list = [
      mistake("a", ["edge-case"], "2026-03-01", { insight: "check empty grid" }),
      mistake("a", ["pattern"], "2026-03-05"),
    ];
    expect(latestNote(list, "a")).toMatchObject({ tags: ["pattern"], insight: "check empty grid", count: 2 });
    expect(latestNote(list, "z")).toBeNull();
  });

  it("counts categories and clusters them by topic", () => {
    const list = [
      mistake("a", ["edge-case", "pattern"], "2026-03-01"),
      mistake("b", ["edge-case"], "2026-03-02"),
      mistake("c", ["off-by-one"], "2026-03-03"),
    ];
    expect(countTags(list)[0]).toEqual({ tag: "edge-case", count: 2 });
    const clusters = clusterByTopic(list, topicOf);
    expect(clusters[0]).toMatchObject({ topic: "graphs", entries: 2 });
    expect(clusters[0]!.tags[0]).toEqual({ tag: "edge-case", count: 2 });
  });

  it("reports a mistake as fewer when its rate per attempt drops", () => {
    const now = new Date(at("2026-03-29")).getTime();
    const attempts = [
      ...Array.from({ length: 10 }, (_, i) => attempt("x", "good", `2026-02-1${i % 9}`)),
      ...Array.from({ length: 10 }, (_, i) => attempt("x", "good", `2026-03-${20 + (i % 8)}`)),
    ];
    const mistakes = [
      mistake("a", ["edge-case"], "2026-02-12"),
      mistake("a", ["edge-case"], "2026-02-13"),
      mistake("a", ["edge-case"], "2026-02-14"),
      mistake("a", ["edge-case"], "2026-03-25"),
      mistake("a", ["misread"], "2026-03-25"),
    ];
    const trends = tagTrends(mistakes, attempts, now);
    expect(trends.find((t) => t.tag === "edge-case")?.trend).toBe("fewer");
    expect(trends.find((t) => t.tag === "misread")?.trend).toBe("new");
    expect(trends.find((t) => t.tag === "pattern")).toBeUndefined();
    expect(trends.find((t) => t.tag === "edge-case")?.weekly.reduce((a, b) => a + b)).toBe(4);
  });

  it("scores the topic with most recent mistakes highest", () => {
    const now = new Date(at("2026-03-10")).getTime();
    const w = topicWeakness(
      [mistake("a", ["pattern"], "2026-03-09"), mistake("b", ["pattern"], "2026-03-09"), mistake("c", ["pattern"], "2026-03-09")],
      topicOf,
      now,
    );
    expect(w.get("graphs")).toBe(1);
    expect(w.get("dp-1d")).toBeCloseTo(0.5, 1);
  });
});

describe("interleavedSet", () => {
  it("never repeats a topic and skips problems already in review", () => {
    const pool = [problem("g1", "graphs"), problem("g2", "graphs"), problem("d1", "dp-1d"), problem("s1", "stack"), problem("t1", "trees")];
    for (let i = 0; i < 20; i++) {
      const set = interleavedSet(pool, {
        weakness: new Map([["graphs", 1]]),
        clusters: [],
        reviewIds: new Set(["d1"]),
        lastRating: new Map(),
      });
      expect(set).toHaveLength(3);
      expect(new Set(set.map((s) => s.problem.topic)).size).toBe(3);
      expect(set.some((s) => s.problem.id === "d1")).toBe(false);
    }
  });
});

describe("smartWeight", () => {
  it("leans toward weak topics and away from the topic just drawn", () => {
    const now = Date.now();
    const g = problem("g", "graphs");
    const base = smartWeight(g, undefined, now);
    expect(smartWeight(g, undefined, now, { weakness: new Map([["graphs", 1]]) })).toBe(base * 2);
    expect(smartWeight(g, undefined, now, { avoidTopic: "graphs" })).toBeLessThan(base);
  });
});

describe("weekly reflection", () => {
  it("finds the top mistakes, improvements and a focus", () => {
    const now = new Date(at("2026-03-29")).getTime();
    const topicOf = (id: string): TopicId | undefined => (id.startsWith("g") ? "graphs" : "stack");
    const attempts = [
      ...Array.from({ length: 6 }, () => attempt("x", "good", "2026-03-10")),
      ...Array.from({ length: 6 }, () => attempt("x", "good", "2026-03-26")),
    ];
    const mistakes = [
      mistake("s1", ["off-by-one"], "2026-03-08"),
      mistake("s1", ["off-by-one"], "2026-03-09"),
      mistake("s2", ["off-by-one"], "2026-03-10"),
      mistake("g1", ["edge-case"], "2026-03-26"),
      mistake("g2", ["edge-case"], "2026-03-27"),
    ];
    const r = weeklyReflection(mistakes, attempts, [], topicOf, now);
    expect(r.logged).toBe(2);
    expect(r.topThisWeek[0]).toEqual({ tag: "edge-case", count: 2 });
    expect(r.improved.map((x) => x.tag)).toEqual(["off-by-one"]);
    expect(r.focus).toEqual({ topic: "graphs", tag: "edge-case" });
  });

  it("weeks start on Monday", () => {
    expect(weekStart(new Date("2026-12-04T10:00:00"))).toBe("2026-11-30");
    expect(weekStart(new Date("2026-11-30T10:00:00"))).toBe("2026-11-30");
  });
});
