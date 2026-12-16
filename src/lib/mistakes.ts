import type { Attempt, MistakeEntry, MistakeOutcome, MistakeTag, Problem, Rating, TopicId } from "../types";
import { todayISO } from "./util";

export const MISTAKE_TAGS: { id: MistakeTag; label: string; short: string }[] = [
  { id: "pattern", label: "Didn’t recognise the pattern", short: "Pattern" },
  { id: "implementation", label: "Knew the pattern, implemented it wrong", short: "Implementation" },
  { id: "edge-case", label: "Missed an edge case", short: "Edge case" },
  { id: "complexity", label: "Wrong time/space complexity", short: "Complexity" },
  { id: "off-by-one", label: "Off-by-one or indexing error", short: "Off-by-one" },
  { id: "misread", label: "Misread the problem", short: "Misread" },
  { id: "time", label: "Ran out of time", short: "Out of time" },
  { id: "language", label: "Forgot a language/library detail", short: "Language detail" },
  { id: "gave-up", label: "Gave up too early", short: "Gave up early" },
];

export const TAG_BY_ID = Object.fromEntries(MISTAKE_TAGS.map((t) => [t.id, t])) as Record<
  MistakeTag,
  (typeof MISTAKE_TAGS)[number]
>;

export const OUTCOMES: Record<"hard" | "failed", { id: MistakeOutcome; label: string }[]> = {
  hard: [
    { id: "hints", label: "Needed hints" },
    { id: "struggled", label: "Struggled alone" },
  ],
  failed: [
    { id: "partial", label: "Partly solved" },
    { id: "solution", label: "Needed the solution" },
  ],
};

export const OUTCOME_LABEL: Record<MistakeOutcome, string> = {
  hints: "Needed hints",
  struggled: "Struggled alone",
  partial: "Partly solved",
  solution: "Needed the solution",
};

/** Ratings that open the mistake capture and put a problem into review. */
export function needsReflection(r: Rating): r is "hard" | "failed" {
  return r === "hard" || r === "failed";
}

const DAY = 86_400_000;

export function addDays(dateISO: string, days: number): string {
  const d = new Date(`${dateISO}T00:00:00`);
  d.setDate(d.getDate() + days);
  return todayISO(d);
}

export function daysBetween(fromISO: string, toISO: string): number {
  return Math.round((new Date(`${toISO}T00:00:00`).getTime() - new Date(`${fromISO}T00:00:00`).getTime()) / DAY);
}

/* ------------------------------------------------------------------
   Spaced review
   Derived entirely from attempts, so undoing or deleting an attempt,
   importing a backup or rating from anywhere keeps the schedule right.
------------------------------------------------------------------ */

/** Days until the next review after each successful re-solve. Passing the last step retires the card. */
export const INTERVALS = [1, 3, 7, 14, 30, 60];

export interface ReviewCard {
  problemId: string;
  /** Index into INTERVALS. */
  step: number;
  /** yyyy-mm-dd */
  due: string;
  /** Times it has gone wrong again while in review. */
  lapses: number;
  /** Successful re-solves so far. */
  passes: number;
  /** ISO timestamp of the attempt that put it in review. */
  since: string;
}

export type ReviewEventKind = "start" | "pass" | "lapse" | "graduate";

export interface ReviewEvent {
  problemId: string;
  at: string;
  kind: ReviewEventKind;
}

export interface ReviewState {
  /** Problems currently in review. */
  cards: Map<string, ReviewCard>;
  events: ReviewEvent[];
}

/**
 * Failed → back to a 1-day interval. Hard → into review if it wasn’t,
 * otherwise one step shorter. Easy/good on or after the due day → one step
 * longer, and off the list after the 2-month step. Solving it again before
 * it’s due doesn’t move the schedule: recall only counts once there’s been
 * time to forget.
 */
export function buildReviews(attempts: Attempt[]): ReviewState {
  const cards = new Map<string, ReviewCard>();
  const events: ReviewEvent[] = [];
  const sorted = [...attempts].sort((a, b) => a.at.localeCompare(b.at));

  for (const a of sorted) {
    const day = todayISO(new Date(a.at));
    const card = cards.get(a.problemId);

    if (a.rating === "failed" || (a.rating === "hard" && !card)) {
      cards.set(a.problemId, {
        problemId: a.problemId,
        step: 0,
        due: addDays(day, INTERVALS[0]!),
        lapses: card ? card.lapses + 1 : 0,
        passes: card?.passes ?? 0,
        since: card?.since ?? a.at,
      });
      events.push({ problemId: a.problemId, at: a.at, kind: card ? "lapse" : "start" });
      continue;
    }
    if (!card) continue;

    if (a.rating === "hard") {
      const step = Math.max(0, card.step - 1);
      cards.set(a.problemId, { ...card, step, due: addDays(day, INTERVALS[step]!), lapses: card.lapses + 1 });
      events.push({ problemId: a.problemId, at: a.at, kind: "lapse" });
      continue;
    }

    if (day < card.due) continue;
    const step = card.step + 1;
    if (step >= INTERVALS.length) {
      cards.delete(a.problemId);
      events.push({ problemId: a.problemId, at: a.at, kind: "graduate" });
    } else {
      cards.set(a.problemId, { ...card, step, due: addDays(day, INTERVALS[step]!), passes: card.passes + 1 });
      events.push({ problemId: a.problemId, at: a.at, kind: "pass" });
    }
  }
  return { cards, events };
}

/** Cards due today or earlier, most overdue first. */
export function dueCards(state: ReviewState, today = todayISO()): ReviewCard[] {
  return [...state.cards.values()]
    .filter((c) => c.due <= today)
    .sort((a, b) => a.due.localeCompare(b.due) || a.step - b.step);
}

export function intervalLabel(days: number): string {
  if (days === 1) return "1 day";
  if (days < 7) return `${days} days`;
  if (days === 7) return "1 week";
  if (days < 30) return `${Math.round(days / 7)} weeks`;
  if (days < 60) return "1 month";
  return `${Math.round(days / 30)} months`;
}

/* ------------------------------------------------------------------
   Notes
------------------------------------------------------------------ */

/** Newest first. */
export function mistakesFor(mistakes: MistakeEntry[], problemId: string): MistakeEntry[] {
  return mistakes.filter((m) => m.problemId === problemId).sort((a, b) => b.at.localeCompare(a.at));
}

/** The most recent thing you wrote about a problem, falling back to older entries for each field. */
export function latestNote(mistakes: MistakeEntry[], problemId: string) {
  const list = mistakesFor(mistakes, problemId);
  if (list.length === 0) return null;
  return {
    tags: list[0]!.tags,
    note: list.find((m) => m.note.trim())?.note ?? "",
    insight: list.find((m) => m.insight.trim())?.insight ?? "",
    at: list[0]!.at,
    count: list.length,
  };
}

/* ------------------------------------------------------------------
   Patterns
------------------------------------------------------------------ */

export interface TagCount {
  tag: MistakeTag;
  count: number;
}

export function countTags(mistakes: MistakeEntry[]): TagCount[] {
  const counts = new Map<MistakeTag, number>();
  for (const m of mistakes) for (const t of m.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
  return MISTAKE_TAGS.map((t) => ({ tag: t.id, count: counts.get(t.id) ?? 0 }))
    .filter((c) => c.count > 0)
    .sort((a, b) => b.count - a.count);
}

export interface TopicCluster {
  topic: TopicId;
  /** Log entries on problems in this topic. */
  entries: number;
  tags: TagCount[];
}

export function clusterByTopic(mistakes: MistakeEntry[], topicOf: (problemId: string) => TopicId | undefined): TopicCluster[] {
  const byTopic = new Map<TopicId, MistakeEntry[]>();
  for (const m of mistakes) {
    const topic = topicOf(m.problemId);
    if (!topic) continue;
    byTopic.set(topic, [...(byTopic.get(topic) ?? []), m]);
  }
  return [...byTopic.entries()]
    .map(([topic, list]) => ({ topic, entries: list.length, tags: countTags(list) }))
    .sort((a, b) => b.entries - a.entries);
}

export function inRange<T extends { at: string }>(items: T[], fromMs: number, toMs = Infinity): T[] {
  return items.filter((x) => {
    const t = new Date(x.at).getTime();
    return t >= fromMs && t < toMs;
  });
}

export type Trend = "fewer" | "more" | "steady" | "new" | "quiet";

export interface TagTrend {
  tag: MistakeTag;
  /** Count per week, oldest first. */
  weekly: number[];
  /** Per 10 attempts, last half of the window vs the first half. */
  before: number;
  after: number;
  trend: Trend;
}

/**
 * How often each mistake shows up, per attempt, in the recent half of the
 * window compared with the older half. Using a rate rather than a raw count
 * means practising more doesn’t look like getting worse.
 */
export function tagTrends(mistakes: MistakeEntry[], attempts: Attempt[], now = Date.now(), weeks = 8): TagTrend[] {
  const start = now - weeks * 7 * DAY;
  const mid = now - (weeks / 2) * 7 * DAY;
  const recent = inRange(mistakes, start, now + 1);
  const attemptsBefore = inRange(attempts, start, mid).length;
  const attemptsAfter = inRange(attempts, mid, now + 1).length;

  return MISTAKE_TAGS.map(({ id }) => {
    const weekly = Array.from({ length: weeks }, () => 0);
    let before = 0;
    let after = 0;
    for (const m of recent) {
      if (!m.tags.includes(id)) continue;
      const t = new Date(m.at).getTime();
      const w = Math.min(weeks - 1, Math.floor((t - start) / (7 * DAY)));
      weekly[w] = (weekly[w] ?? 0) + 1;
      if (t < mid) before += 1;
      else after += 1;
    }
    const rateBefore = attemptsBefore ? (before / attemptsBefore) * 10 : 0;
    const rateAfter = attemptsAfter ? (after / attemptsAfter) * 10 : 0;
    let trend: Trend;
    if (before === 0 && after === 0) trend = "quiet";
    else if (before === 0) trend = "new";
    else if (rateAfter < rateBefore * 0.75) trend = "fewer";
    else if (rateAfter > rateBefore * 1.25) trend = "more";
    else trend = "steady";
    return { tag: id, weekly, before: rateBefore, after: rateAfter, trend };
  }).filter((t) => t.trend !== "quiet");
}

/**
 * How much each topic shows up in your recent mistakes, from 0 to 1
 * (the topic with the most is 1). Older entries count for less.
 */
export function topicWeakness(
  mistakes: MistakeEntry[],
  topicOf: (problemId: string) => TopicId | undefined,
  now = Date.now(),
): Map<TopicId, number> {
  const score = new Map<TopicId, number>();
  for (const m of mistakes) {
    const topic = topicOf(m.problemId);
    if (!topic) continue;
    const ageDays = Math.max(0, (now - new Date(m.at).getTime()) / DAY);
    // Half-life of about a month, so what you struggle with now matters most.
    const w = Math.pow(0.5, ageDays / 30) * Math.max(1, m.tags.length);
    score.set(topic, (score.get(topic) ?? 0) + w);
  }
  const max = Math.max(0, ...score.values());
  if (max === 0) return new Map();
  return new Map([...score.entries()].map(([t, s]) => [t, s / max]));
}

/* ------------------------------------------------------------------
   Interleaved practice
------------------------------------------------------------------ */

export interface Suggestion {
  problem: Problem;
  reason: string;
}

/**
 * A short mixed set: one problem per topic, leaning toward topics where your
 * mistakes cluster, never two from the same topic in a row.
 */
export function interleavedSet(
  pool: Problem[],
  opts: {
    weakness: Map<TopicId, number>;
    clusters: TopicCluster[];
    reviewIds: Set<string>;
    lastRating: Map<string, Rating>;
    size?: number;
    random?: () => number;
  },
): Suggestion[] {
  const { weakness, clusters, reviewIds, lastRating, size = 3, random = Math.random } = opts;
  const byTopic = new Map<TopicId, Problem[]>();
  for (const p of pool) {
    // Problems already in review have their own queue; easy ones don’t need more practice yet.
    if (reviewIds.has(p.id) || lastRating.get(p.id) === "easy") continue;
    byTopic.set(p.topic, [...(byTopic.get(p.topic) ?? []), p]);
  }

  const topics = [...byTopic.keys()];
  const picked: Suggestion[] = [];
  const used = new Set<TopicId>();
  while (picked.length < size && used.size < topics.length) {
    const open = topics.filter((t) => !used.has(t));
    const weights = open.map((t) => 0.25 + (weakness.get(t) ?? 0) * 3);
    const total = weights.reduce((a, b) => a + b, 0);
    let r = random() * total;
    let topic = open[open.length - 1]!;
    for (let i = 0; i < open.length; i++) {
      r -= weights[i]!;
      if (r < 0) {
        topic = open[i]!;
        break;
      }
    }
    used.add(topic);
    const candidates = byTopic.get(topic)!;
    // Prefer ones you haven’t solved cleanly: unseen, or last rated good.
    const fresh = candidates.filter((p) => !lastRating.has(p.id));
    const list = fresh.length > 0 && random() < 0.6 ? fresh : candidates;
    const problem = list[Math.floor(random() * list.length)]!;
    const cluster = clusters.find((c) => c.topic === topic);
    const top = cluster?.tags[0];
    picked.push({
      problem,
      reason: cluster
        ? `${cluster.entries} logged mistake${cluster.entries === 1 ? "" : "s"} here${top ? `, mostly ${TAG_BY_ID[top.tag].short.toLowerCase()}` : ""}`
        : "Mixes in a different pattern",
    });
  }
  return picked;
}

/* ------------------------------------------------------------------
   Weekly reflection
------------------------------------------------------------------ */

/** Monday of the week containing `d`, as yyyy-mm-dd. */
export function weekStart(d = new Date()): string {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return todayISO(x);
}

export interface Reflection {
  attempts: number;
  logged: number;
  topThisWeek: TagCount[];
  improved: { tag: MistakeTag; before: number; after: number }[];
  passes: number;
  graduated: number;
  focus: { topic: TopicId | null; tag: MistakeTag | null } | null;
}

/** The last seven days, compared with the three weeks before. */
export function weeklyReflection(
  mistakes: MistakeEntry[],
  attempts: Attempt[],
  events: ReviewEvent[],
  topicOf: (problemId: string) => TopicId | undefined,
  now = Date.now(),
): Reflection {
  const weekAgo = now - 7 * DAY;
  const monthAgo = now - 28 * DAY;
  const thisWeek = inRange(mistakes, weekAgo, now + 1);
  const earlier = inRange(mistakes, monthAgo, weekAgo);
  const attemptsThis = inRange(attempts, weekAgo, now + 1).length;
  const attemptsEarlier = inRange(attempts, monthAgo, weekAgo).length;

  const rate = (list: MistakeEntry[], tag: MistakeTag, n: number) =>
    n ? (list.filter((m) => m.tags.includes(tag)).length / n) * 10 : 0;
  const improved = attemptsEarlier && attemptsThis
    ? countTags(earlier)
        .map(({ tag }) => ({ tag, before: rate(earlier, tag, attemptsEarlier), after: rate(thisWeek, tag, attemptsThis) }))
        .filter((x) => x.after < x.before * 0.75)
        .slice(0, 3)
    : [];

  const weekEvents = inRange(events, weekAgo, now + 1);

  // Focus: the biggest topic × mistake pairing over the last two weeks.
  const fortnight = inRange(mistakes, now - 14 * DAY, now + 1);
  const pairs = new Map<string, number>();
  for (const m of fortnight) {
    const topic = topicOf(m.problemId) ?? null;
    for (const tag of m.tags.length ? m.tags : [null]) {
      const key = `${topic ?? ""}|${tag ?? ""}`;
      pairs.set(key, (pairs.get(key) ?? 0) + 1);
    }
  }
  const best = [...pairs.entries()].sort((a, b) => b[1] - a[1])[0];
  const focus = best
    ? {
        topic: (best[0].split("|")[0] || null) as TopicId | null,
        tag: (best[0].split("|")[1] || null) as MistakeTag | null,
      }
    : null;

  return {
    attempts: attemptsThis,
    logged: thisWeek.length,
    topThisWeek: countTags(thisWeek).slice(0, 3),
    improved,
    passes: weekEvents.filter((e) => e.kind === "pass").length,
    graduated: weekEvents.filter((e) => e.kind === "graduate").length,
    focus,
  };
}
