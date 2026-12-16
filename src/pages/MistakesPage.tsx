import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { MistakeCapture } from "../components/MistakeCapture";
import { Segmented } from "../components/Segmented";
import { useToast } from "../components/Toast";
import { TOPIC_BY_ID } from "../data/neetcode";
import { buildStats } from "../lib/leetcode";
import {
  clusterByTopic,
  countTags,
  dueCards,
  inRange,
  interleavedSet,
  OUTCOME_LABEL,
  TAG_BY_ID,
  tagTrends,
  weekStart,
  weeklyReflection,
  type Suggestion,
  type TagTrend,
} from "../lib/mistakes";
import { useAllProblems, useReviews, useTopicOf, useTopicWeakness } from "../lib/selectors";
import { relativeDay } from "../lib/util";
import { useStore } from "../store";
import type { Attempt, MistakeEntry, MistakeTag, Problem, TopicId } from "../types";
import { ProblemRow, REFLECTION_KEY } from "./LeetCodePage";

type Range = "30" | "90" | "all";
const RANGES: { id: Range; label: string }[] = [
  { id: "30", label: "30 days" },
  { id: "90", label: "90 days" },
  { id: "all", label: "All time" },
];

export function MistakesPage() {
  const mistakes = useStore((s) => s.mistakes);
  const attempts = useStore((s) => s.attempts);
  const problems = useAllProblems();
  const topicOf = useTopicOf();
  const reviews = useReviews();
  const [range, setRange] = useState<Range>("30");
  const [tagFilter, setTagFilter] = useState<MistakeTag | null>(null);
  const [topicFilter, setTopicFilter] = useState<TopicId | null>(null);

  // Visiting the page counts as having seen this week’s reflection.
  useEffect(() => {
    localStorage.setItem(REFLECTION_KEY, weekStart());
  }, []);

  const inWindow = useMemo(
    () => (range === "all" ? mistakes : inRange(mistakes, Date.now() - Number(range) * 86_400_000)),
    [mistakes, range],
  );
  const tagCounts = useMemo(() => countTags(inWindow), [inWindow]);
  const clusters = useMemo(() => clusterByTopic(inWindow, topicOf), [inWindow, topicOf]);
  const due = dueCards(reviews).length;
  const retired = reviews.events.filter((e) => e.kind === "graduate").length;

  return (
    <>
      <header className="page-head">
        <span className="eyebrow">
          <Link className="link" to="/leetcode">
            LeetCode
          </Link>{" "}
          / Practice
        </span>
        <div className="page-head__row">
          <h1>Mistake log</h1>
          <div className="mstats">
            <span>
              <strong className="num">{mistakes.length}</strong> notes
            </span>
            <span>
              <strong className="num">{reviews.cards.size}</strong> in review
            </span>
            <span>
              <strong className="num">{due}</strong> due today
            </span>
            <span>
              <strong className="num">{retired}</strong> retired
            </span>
          </div>
        </div>
        <p className="lede">
          Every hard or failed attempt is information about how you approach problems. What you write here shapes the
          review queue and the Smart draw.
        </p>
      </header>

      {mistakes.length === 0 ? (
        <div className="empty">
          <strong>No notes yet.</strong>
          <span>
            Rate a problem Hard or Failed and you’ll get a quick prompt: tap what tripped you up, add a line in your own
            words. A few of those and your patterns start to show here.
          </span>
          <Link className="btn btn--sm" to="/leetcode">
            Go to LeetCode
          </Link>
        </div>
      ) : (
        <>
          <Reflection />

          <section className="msec" aria-labelledby="patterns-h">
            <div className="section-head">
              <h2 id="patterns-h">Patterns</h2>
              <Segmented label="Time range" value={range} options={RANGES} onChange={setRange} />
            </div>
            {inWindow.length === 0 ? (
              <p className="small muted">Nothing logged in this range.</p>
            ) : (
              <div className="mgrid">
                <TagBars
                  counts={tagCounts}
                  entries={inWindow.length}
                  selected={tagFilter}
                  onSelect={(t) => setTagFilter((cur) => (cur === t ? null : t))}
                />
                <Clusters
                  clusters={clusters}
                  selected={topicFilter}
                  onSelect={(t) => setTopicFilter((cur) => (cur === t ? null : t))}
                />
              </div>
            )}
          </section>

          <Trends mistakes={mistakes} attempts={attempts} />

          <MixedSet problems={problems} />

          <Log
            mistakes={mistakes}
            problems={problems}
            tag={tagFilter}
            topic={topicFilter}
            onClear={() => {
              setTagFilter(null);
              setTopicFilter(null);
            }}
          />
        </>
      )}
    </>
  );
}

function Reflection() {
  const mistakes = useStore((s) => s.mistakes);
  const attempts = useStore((s) => s.attempts);
  const topicOf = useTopicOf();
  const reviews = useReviews();
  const r = useMemo(
    () => weeklyReflection(mistakes, attempts, reviews.events, topicOf),
    [mistakes, attempts, reviews, topicOf],
  );

  const focusText = r.focus
    ? [r.focus.tag ? TAG_BY_ID[r.focus.tag].label.toLowerCase() : null, r.focus.topic ? `in ${TOPIC_BY_ID[r.focus.topic].label}` : null]
        .filter(Boolean)
        .join(" ")
    : null;

  return (
    <section className="reflection" id="reflection" aria-labelledby="reflection-h">
      <div className="reflection__head">
        <h2 id="reflection-h" className="hand" style={{ fontSize: "1.6rem", color: "var(--ctp-mauve)" }}>
          this week
        </h2>
        <span className="small muted">
          Last 7 days · {r.attempts} attempt{r.attempts === 1 ? "" : "s"}, {r.logged} note{r.logged === 1 ? "" : "s"}
        </span>
      </div>
      <div className="reflection__grid">
        <div>
          <span className="eyebrow">Came up most</span>
          {r.topThisWeek.length === 0 ? (
            <p className="small muted">No categorised mistakes this week.</p>
          ) : (
            <ul className="plain">
              {r.topThisWeek.map((t) => (
                <li key={t.tag}>
                  {TAG_BY_ID[t.tag].label} <span className="muted num">×{t.count}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <span className="eyebrow">Improved</span>
          {r.improved.length === 0 && r.passes === 0 && r.graduated === 0 ? (
            <p className="small muted">Not enough to compare yet. A few more weeks of notes and changes will show here.</p>
          ) : (
            <ul className="plain">
              {r.improved.map((x) => (
                <li key={x.tag}>
                  {TAG_BY_ID[x.tag].short}: {x.before.toFixed(1)} → {x.after.toFixed(1)}{" "}
                  <span className="muted">per 10 attempts</span>
                </li>
              ))}
              {r.passes > 0 && (
                <li>
                  {r.passes} review{r.passes === 1 ? "" : "s"} re-solved cleanly
                </li>
              )}
              {r.graduated > 0 && (
                <li>
                  {r.graduated} problem{r.graduated === 1 ? "" : "s"} retired from review
                </li>
              )}
            </ul>
          )}
        </div>
        <div>
          <span className="eyebrow">Suggested focus</span>
          {focusText ? (
            <p>
              {focusText.charAt(0).toUpperCase() + focusText.slice(1)}.{" "}
              <span className="small muted">From your last two weeks of notes; your call if something else matters more.</span>
            </p>
          ) : (
            <p className="small muted">Nothing stands out from the last two weeks.</p>
          )}
        </div>
      </div>
    </section>
  );
}

function TagBars({
  counts,
  entries,
  selected,
  onSelect,
}: {
  counts: { tag: MistakeTag; count: number }[];
  entries: number;
  selected: MistakeTag | null;
  onSelect: (t: MistakeTag) => void;
}) {
  const max = Math.max(1, ...counts.map((c) => c.count));
  return (
    <div>
      <h3 className="msub">Most frequent</h3>
      <p className="small muted">
        Across {entries} note{entries === 1 ? "" : "s"}. Click one to filter the log.
      </p>
      {counts.length === 0 ? (
        <p className="small muted">No categories picked in this range.</p>
      ) : (
        <ul className="bars">
          {counts.map((c) => (
            <li key={c.tag}>
              <button
                type="button"
                className="bars__row"
                aria-pressed={selected === c.tag}
                title={`${TAG_BY_ID[c.tag].label}: ${c.count}`}
                onClick={() => onSelect(c.tag)}
              >
                <span className="bars__label">{TAG_BY_ID[c.tag].short}</span>
                <span className="bars__track">
                  <span className="bars__fill" style={{ width: `${(c.count / max) * 100}%` }} />
                </span>
                <span className="bars__value num">{c.count}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Clusters({
  clusters,
  selected,
  onSelect,
}: {
  clusters: ReturnType<typeof clusterByTopic>;
  selected: TopicId | null;
  onSelect: (t: TopicId) => void;
}) {
  const max = Math.max(1, ...clusters.map((c) => c.entries));
  return (
    <div>
      <h3 className="msub">Where they cluster</h3>
      <p className="small muted">Notes per topic and the mistakes that show up there.</p>
      <ul className="bars">
        {clusters.map((c) => (
          <li key={c.topic}>
            <button
              type="button"
              className="bars__row"
              aria-pressed={selected === c.topic}
              title={`${TOPIC_BY_ID[c.topic].label}: ${c.entries} notes`}
              onClick={() => onSelect(c.topic)}
            >
              <span className="bars__label">{TOPIC_BY_ID[c.topic].label}</span>
              <span className="bars__track">
                <span className="bars__fill" style={{ width: `${(c.entries / max) * 100}%` }} />
              </span>
              <span className="bars__value num">{c.entries}</span>
            </button>
            {c.tags.length > 0 && (
              <span className="bars__sub small muted">
                {c.tags
                  .slice(0, 3)
                  .map((t) => `${TAG_BY_ID[t.tag].short.toLowerCase()} ×${t.count}`)
                  .join(" · ")}
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

const TREND_TEXT: Record<TagTrend["trend"], string> = {
  fewer: "↓ fewer",
  more: "↑ more",
  steady: "→ steady",
  new: "new",
  quiet: "",
};

function Trends({ mistakes, attempts }: { mistakes: MistakeEntry[]; attempts: Attempt[] }) {
  const trends = useMemo(() => tagTrends(mistakes, attempts), [mistakes, attempts]);
  return (
    <section className="msec" aria-labelledby="trends-h">
      <div className="section-head">
        <h2 id="trends-h">Over time</h2>
        <span className="small muted">Last 8 weeks · rate per 10 attempts, recent 4 weeks vs the 4 before</span>
      </div>
      {trends.length === 0 ? (
        <p className="small muted">Nothing in the last 8 weeks.</p>
      ) : (
        <table className="trends">
          <thead>
            <tr>
              <th scope="col">Mistake</th>
              <th scope="col">Weekly notes</th>
              <th scope="col" className="num">
                Before
              </th>
              <th scope="col" className="num">
                Recent
              </th>
              <th scope="col">Trend</th>
            </tr>
          </thead>
          <tbody>
            {trends.map((t) => (
              <tr key={t.tag}>
                <th scope="row">{TAG_BY_ID[t.tag].label}</th>
                <td>
                  <Sparkline values={t.weekly} label={`${TAG_BY_ID[t.tag].short}, weekly: ${t.weekly.join(", ")}`} />
                </td>
                <td className="num">{t.before.toFixed(1)}</td>
                <td className="num">{t.after.toFixed(1)}</td>
                <td>
                  <span className="trend" data-trend={t.trend}>
                    {TREND_TEXT[t.trend]}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function Sparkline({ values, label }: { values: number[]; label: string }) {
  const w = 104;
  const h = 26;
  const pad = 4;
  const max = Math.max(1, ...values);
  const x = (i: number) => pad + (i * (w - pad * 2)) / Math.max(1, values.length - 1);
  const y = (v: number) => h - pad - (v / max) * (h - pad * 2);
  const points = values.map((v, i) => `${x(i)},${y(v)}`).join(" ");
  const last = values.length - 1;
  return (
    <svg className="spark" width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label}>
      <title>{label}</title>
      <line x1={pad} x2={w - pad} y1={h - pad} y2={h - pad} className="spark__base" />
      <polyline points={points} className="spark__line" />
      <circle cx={x(last)} cy={y(values[last] ?? 0)} r={3} className="spark__dot" />
    </svg>
  );
}

function MixedSet({ problems }: { problems: Problem[] }) {
  const learnt = useStore((s) => s.learntTopics);
  const attempts = useStore((s) => s.attempts);
  const mistakes = useStore((s) => s.mistakes);
  const topicOf = useTopicOf();
  const weakness = useTopicWeakness();
  const reviews = useReviews();
  const stats = useMemo(() => buildStats(attempts), [attempts]);
  const [seed, setSeed] = useState(0);
  const [set, setSet] = useState<Suggestion[]>([]);

  const pool = useMemo(() => {
    const inLearnt = problems.filter((p) => learnt.includes(p.topic));
    return inLearnt.length > 0 ? inLearnt : problems;
  }, [problems, learnt]);

  // Reshuffle only when asked, so rating one doesn’t swap the others out from under you.
  useEffect(() => {
    const clusters = clusterByTopic(inRange(mistakes, Date.now() - 30 * 86_400_000), topicOf);
    const lastRating = new Map([...stats.entries()].flatMap(([id, s]) => (s.last ? [[id, s.last.rating] as const] : [])));
    setSet(
      interleavedSet(pool, {
        weakness,
        clusters,
        reviewIds: new Set(reviews.cards.keys()),
        lastRating,
      }),
    );
  }, [seed, pool]);

  return (
    <section className="msec" aria-labelledby="mix-h">
      <div className="section-head">
        <h2 id="mix-h">Mixed practice</h2>
        <button type="button" className="btn btn--sm" onClick={() => setSeed((n) => n + 1)}>
          Shuffle
        </button>
      </div>
      <p className="small muted" style={{ marginBottom: "var(--space-s)" }}>
        One problem from each of a few different topics, leaning toward where your mistakes cluster. Mixing them is
        harder than a block of one topic, and that’s the point: you practise picking the approach, not just applying it.
      </p>
      {set.length === 0 ? (
        <p className="small muted">No problems to suggest. Mark more topics as learnt on the LeetCode page.</p>
      ) : (
        <div>
          {set.map((s) => (
            <ProblemRow
              key={s.problem.id}
              problem={s.problem}
              stat={stats.get(s.problem.id)}
              note={`${TOPIC_BY_ID[s.problem.topic].label} · ${s.reason}`}
            />
          ))}
        </div>
      )}
    </section>
  );
}

function Log({
  mistakes,
  problems,
  tag,
  topic,
  onClear,
}: {
  mistakes: MistakeEntry[];
  problems: Problem[];
  tag: MistakeTag | null;
  topic: TopicId | null;
  onClear: () => void;
}) {
  const removeMistake = useStore((s) => s.removeMistake);
  const addMistake = useStore((s) => s.addMistake);
  const toast = useToast((s) => s.show);
  const [editing, setEditing] = useState<string | null>(null);
  const [limit, setLimit] = useState(30);
  const byId = useMemo(() => new Map(problems.map((p) => [p.id, p])), [problems]);

  const filtered = [...mistakes]
    .sort((a, b) => b.at.localeCompare(a.at))
    .filter((m) => (!tag || m.tags.includes(tag)) && (!topic || byId.get(m.problemId)?.topic === topic));

  return (
    <section className="msec" aria-labelledby="log-h">
      <div className="section-head">
        <h2 id="log-h">Log</h2>
        <span className="row small muted">
          {tag && <span className="chip chip--sm" aria-pressed="true">{TAG_BY_ID[tag].short}</span>}
          {topic && <span className="chip chip--sm" aria-pressed="true">{TOPIC_BY_ID[topic].label}</span>}
          {(tag || topic) && (
            <button type="button" className="btn btn--ghost btn--sm" onClick={onClear}>
              Clear filter
            </button>
          )}
          <span className="num">{filtered.length} shown</span>
        </span>
      </div>
      {filtered.length === 0 ? (
        <p className="small muted">No notes match.</p>
      ) : (
        <ul className="mlog">
          {filtered.slice(0, limit).map((m) => {
            const p = byId.get(m.problemId);
            return (
              <li key={m.id}>
                <div className="mlog__head">
                  {p ? (
                    <a className="problem__title" href={p.url} target="_blank" rel="noreferrer">
                      {p.title}
                    </a>
                  ) : (
                    <span>{m.problemId}</span>
                  )}
                  <span className="small muted">
                    {p && `${TOPIC_BY_ID[p.topic].label} · `}
                    {m.outcome && `${OUTCOME_LABEL[m.outcome]} · `}
                    {relativeDay(m.at)}
                  </span>
                  <span className="row" style={{ gap: 0, marginLeft: "auto" }}>
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      onClick={() => setEditing((e) => (e === m.id ? null : m.id))}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label="Delete this note"
                      title="Delete this note"
                      onClick={() => {
                        removeMistake(m.id);
                        const { id: _id, ...rest } = m;
                        toast("Note deleted", { label: "Undo", run: () => addMistake(rest) });
                      }}
                    >
                      ✕
                    </button>
                  </span>
                </div>
                {editing === m.id ? (
                  <MistakeCapture
                    problemId={m.problemId}
                    entry={m}
                    rating={m.outcome === "hints" || m.outcome === "struggled" ? "hard" : m.outcome ? "failed" : null}
                    title="Edit note"
                    onDone={() => setEditing(null)}
                  />
                ) : (
                  <>
                    {m.tags.length > 0 && (
                      <div className="mlog__tags">
                        {m.tags.map((t) => (
                          <span key={t} className="mtag">
                            {TAG_BY_ID[t].short}
                          </span>
                        ))}
                      </div>
                    )}
                    {m.insight && <p className="mlog__insight">{m.insight}</p>}
                    {m.note && <p className="small mlog__note">{m.note}</p>}
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {filtered.length > limit && (
        <button type="button" className="btn btn--sm" onClick={() => setLimit((l) => l + 30)}>
          Show more
        </button>
      )}
    </section>
  );
}
