import { useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { LogProblem } from "../components/LogProblem";
import { MistakeCapture } from "../components/MistakeCapture";
import { TopicOptions } from "../components/TopicOptions";
import { DifficultyTag, PlatformSelect, ProblemLink, ProblemTags } from "../components/ProblemInfo";
import { RatingButtons } from "../components/RatingButtons";
import { ReviewQueue } from "../components/ReviewQueue";
import { Segmented } from "../components/Segmented";
import { useToast } from "../components/Toast";
import { NEETCODE_TOPICS } from "../data/neetcode";
import { TOPIC_GROUPS, TOPICS } from "../data/topics";
import { platformOf, type PlatformId } from "../lib/platforms";
import { buildStats, candidatesFor, PICK_MODES, pickProblem, RATINGS, type PickMode, type ProblemStat } from "../lib/problems";
import { dueCards, needsReflection, weekStart } from "../lib/mistakes";
import { useAllProblems, useReviews, useTopicWeakness } from "../lib/selectors";
import { relativeDay } from "../lib/util";
import { useStore } from "../store";
import type { Problem, Rating, TopicId } from "../types";

const PICK_KEY = "cs-tracker:pick";

function readSession<T>(key: string, fallback: T): T {
  try {
    const raw = sessionStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function ProblemsPage() {
  const problems = useAllProblems();
  const attempts = useStore((s) => s.attempts);
  const learnt = useStore((s) => s.learntTopics);
  const stats = useMemo(() => buildStats(attempts), [attempts]);

  const solved = new Set(attempts.filter((a) => a.rating !== "failed").map((a) => a.problemId)).size;
  const attempted = stats.size;

  return (
    <>
      <header className="page-head">
        <span className="eyebrow">Practice</span>
        <div className="page-head__row">
          <h1>Problems</h1>
          <Link className="btn btn--sm" to="/problems/mistakes">
            Mistake log →
          </Link>
        </div>
        <p className="lede">
          {attempts.length === 0
            ? "Mark the topics you’ve covered, draw a problem, then rate how it went."
            : `${solved} solved, ${attempted} attempted, ${attempts.length} attempts logged. Rate every attempt — the draw leans toward what you struggled with.`}
        </p>
      </header>

      <ReflectionBanner />
      <ReviewQueue problems={problems} />
      <LogProblem problems={problems} />

      <div className="lc-top">
        <Draw problems={problems} stats={stats} learnt={learnt} />
        <Topics problems={problems} stats={stats} learnt={learnt} />
      </div>

      <div className="lc-body">
        <ProblemList problems={problems} stats={stats} learnt={learnt} />
        <aside className="lc-body__aside stack" style={{ gap: "var(--space-l)" }}>
          <RecentAttempts problems={problems} />
        </aside>
      </div>
    </>
  );
}

export const REFLECTION_KEY = "cs-tracker:reflection-seen";

/** Once a week, a nudge toward the weekly reflection on the mistake log. */
function ReflectionBanner() {
  const mistakes = useStore((s) => s.mistakes);
  const [seen, setSeen] = useState(() => localStorage.getItem(REFLECTION_KEY));
  const week = weekStart();
  const weekAgo = Date.now() - 7 * 86_400_000;
  const recent = mistakes.some((m) => new Date(m.at).getTime() >= weekAgo);
  if (seen === week || !recent) return null;

  function dismiss() {
    localStorage.setItem(REFLECTION_KEY, week);
    setSeen(week);
  }

  return (
    <div className="banner row between" role="status">
      <span className="small">Your weekly reflection is ready: what came up, what improved, one thing to focus on.</span>
      <span className="row">
        <Link className="btn btn--sm" to="/problems/mistakes#reflection" onClick={dismiss}>
          Read it
        </Link>
        <button type="button" className="btn btn--ghost btn--sm" onClick={dismiss}>
          Dismiss
        </button>
      </span>
    </div>
  );
}

function Draw({ problems, stats, learnt }: { problems: Problem[]; stats: Map<string, ProblemStat>; learnt: TopicId[] }) {
  const rateProblem = useStore((s) => s.rateProblem);
  const removeAttempt = useStore((s) => s.removeAttempt);
  const toast = useToast((s) => s.show);
  const weakness = useTopicWeakness();
  const reviews = useReviews();
  const dueCount = dueCards(reviews).length;
  const [captureFor, setCaptureFor] = useState<string | null>(null);
  const [mode, setMode] = useState<PickMode>(() => readSession<PickMode>(`${PICK_KEY}:mode`, "smart"));
  const [pickId, setPickId] = useState<string | null>(() => readSession<string | null>(PICK_KEY, null));
  const [rated, setRated] = useState<Rating | null>(null);
  const [drawCount, setDrawCount] = useState(0);
  const [platformPref, setPlatform] = useState<PlatformId | "all">(() => readSession(`${PICK_KEY}:platform`, "all"));
  // The last problem from a platform may have been deleted since it was chosen.
  const platform = problems.some((p) => platformOf(p.url).id === platformPref) ? platformPref : "all";

  const pool = useMemo(
    () => problems.filter((p) => learnt.includes(p.topic) && (platform === "all" || platformOf(p.url).id === platform)),
    [problems, learnt, platform],
  );
  const candidates = candidatesFor(pool, stats, mode);
  const pick = problems.find((p) => p.id === pickId) ?? null;

  function draw(nextMode = mode) {
    const avoidTopic = problems.find((p) => p.id === pickId)?.topic ?? null;
    const next = pickProblem(pool, stats, nextMode, { excludeId: pickId, weakness, avoidTopic });
    setPickId(next?.id ?? null);
    setRated(null);
    setCaptureFor(null);
    setDrawCount((n) => n + 1);
    sessionStorage.setItem(PICK_KEY, JSON.stringify(next?.id ?? null));
  }

  function rate(r: Rating, minutes: number | null) {
    if (!pick) return;
    const attemptId = rateProblem(pick.id, r, minutes);
    setRated(r);
    setCaptureFor(needsReflection(r) ? attemptId : null);
  }

  function undo() {
    if (!pick || !rated) return;
    const latest = useStore.getState().attempts.find((a) => a.problemId === pick.id);
    if (latest) removeAttempt(latest.id);
    setRated(null);
    setCaptureFor(null);
  }

  const stat = pick ? stats.get(pick.id) : undefined;
  const ratingLabel = rated ? RATINGS.find((r) => r.id === rated)!.label : "";

  return (
    <section className="draw" aria-labelledby="draw-h">
      <div className="draw__header">
        <h2 id="draw-h" className="hand" style={{ fontSize: "1.7rem", color: "var(--pencil-red)" }}>
          today’s draw
        </h2>
        <Segmented
          label="Draw mode"
          value={mode}
          options={PICK_MODES}
          onChange={(m) => {
            setMode(m);
            sessionStorage.setItem(`${PICK_KEY}:mode`, JSON.stringify(m));
          }}
        />
        <PlatformSelect
          label="Draw from platform"
          problems={problems}
          value={platform}
          onChange={(p) => {
            setPlatform(p);
            sessionStorage.setItem(`${PICK_KEY}:platform`, JSON.stringify(p));
          }}
        />
      </div>

      {learnt.length === 0 ? (
        <div className="draw__card">
          <p className="lede">Mark at least one topic as learnt and problems from it will show up here.</p>
        </div>
      ) : pick ? (
        <div className="draw__card" data-anim={drawCount > 0} key={`${pick.id}-${drawCount}`}>
          <div className="draw__meta">
            <ProblemTags problem={pick} />
            {stat?.last ? (
              <span className="tag">
                <i className="rating-dot" data-rating={stat.last.rating} /> {stat.count}× · last {relativeDay(stat.last.at)}
                {stat.last.minutes ? ` · ${stat.last.minutes} min` : ""}
              </span>
            ) : (
              <span className="tag">Unseen</span>
            )}
          </div>
          <ProblemLink problem={pick} className="draw__title">
            {" "}
            <span aria-hidden="true" style={{ fontSize: "0.5em" }}>↗</span>
          </ProblemLink>
        </div>
      ) : (
        <div className="draw__card">
          <p className="lede">
            {pool.length === 0
              ? "No problems here from your learnt topics. Mark more topics as learnt, or add a problem."
              : candidates.length === 0
                ? mode === "new"
                  ? "You’ve attempted every problem in your learnt topics. Try another mode or mark a new topic."
                  : "Nothing to review — no problem in your learnt topics was last rated hard or failed."
                : `${candidates.length} problem${candidates.length === 1 ? "" : "s"} in the hat.`}
          </p>
        </div>
      )}

      {pick && !rated && <RatingButtons key={pick.id} onRate={rate} />}

      {pick && rated && (
        <div className="row" style={{ gap: "var(--space-m)" }}>
          <span className="stamp rating-text" data-rating={rated}>
            {ratingLabel}
          </span>
          <button type="button" className="btn btn--ghost btn--sm" onClick={undo}>
            Undo
          </button>
        </div>
      )}

      {pick && rated && captureFor && needsReflection(rated) && (
        <MistakeCapture
          problemId={pick.id}
          rating={rated}
          attemptId={captureFor}
          onDone={(saved) => {
            setCaptureFor(null);
            if (saved) toast("Saved. It’ll come back for review tomorrow.");
          }}
        />
      )}

      <div className="draw__footer">
        <span className="small muted">
          {learnt.length > 0 && (
            <>
              {PICK_MODES.find((m) => m.id === mode)!.hint}.
              <br />
              {dueCount > 0 && (
                <>
                  {dueCount} review{dueCount === 1 ? "" : "s"} due above: they come first.
                  <br />
                </>
              )}
              {`${candidates.length} of ${pool.length} problems across ${learnt.length} topic${learnt.length === 1 ? "" : "s"}`}
            </>
          )}
        </span>
        <button
          type="button"
          className={`btn ${!pick || rated ? "btn--primary" : ""}`}
          onClick={() => draw()}
          disabled={candidates.length === 0}
        >
          {pick ? "Draw another" : "Draw a problem"}
        </button>
      </div>
    </section>
  );
}

const onRoadmap = new Set<TopicId>(NEETCODE_TOPICS.map((t) => t.id));

function Topics({ problems, stats, learnt }: { problems: Problem[]; stats: Map<string, ProblemStat>; learnt: TopicId[] }) {
  const toggle = useStore((s) => s.toggleTopic);
  const attempts = useStore((s) => s.attempts);

  const tally = useMemo(() => {
    const t: Record<Rating, number> = { easy: 0, good: 0, hard: 0, failed: 0 };
    for (const a of attempts) t[a.rating] += 1;
    return t;
  }, [attempts]);

  return (
    <section className="topics" aria-labelledby="topics-h">
      <div>
        <h2 id="topics-h">Topics learnt</h2>
        <p className="small muted">Only these feed the draw. Count shows attempted / total. Competitive and systems topics appear when you add a problem to them.</p>
      </div>
      {TOPIC_GROUPS.map((group) => {
        // Topics off the NeetCode roadmap show up once you have a problem in them.
        const shown = group.topics.filter(
          (t) => onRoadmap.has(t.id) || learnt.includes(t.id) || problems.some((p) => p.topic === t.id),
        );
        if (shown.length === 0) return null;
        return (
          <div key={group.label} className="stack-s">
            <span className="eyebrow">{group.label}</span>
            <div className="topics__chips">
              {shown.map((t) => {
                const inTopic = problems.filter((p) => p.topic === t.id);
                const done = inTopic.filter((p) => stats.has(p.id)).length;
                return (
                  <button
                    key={t.id}
                    type="button"
                    className="chip"
                    aria-pressed={learnt.includes(t.id)}
                    onClick={() => toggle(t.id)}
                  >
                    {t.label}
                    <span className="chip__count">
                      {done}/{inTopic.length}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
      <div className="tally" aria-label="All attempts by rating">
        {RATINGS.map((r) => (
          <div key={r.id}>
            <strong className="num">{tally[r.id]}</strong>
            <span className="rating-text" data-rating={r.id}>
              {r.label}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

type ShowFilter = "all" | "learnt" | "unseen" | "review" | "added";

function ProblemList({ problems, stats, learnt }: { problems: Problem[]; stats: Map<string, ProblemStat>; learnt: TopicId[] }) {
  const [query, setQuery] = useState("");
  const [topic, setTopic] = useState<TopicId | "all">("all");
  const [platformPref, setPlatform] = useState<PlatformId | "all">("all");
  const platform = problems.some((p) => platformOf(p.url).id === platformPref) ? platformPref : "all";
  const [show, setShow] = useState<ShowFilter>("all");
  const [open, setOpen] = useState<Set<TopicId>>(() => new Set(learnt));

  const q = query.trim().toLowerCase();
  const filtered = problems.filter((p) => {
    if (topic !== "all" && p.topic !== topic) return false;
    if (platform !== "all" && platformOf(p.url).id !== platform) return false;
    if (q && !p.title.toLowerCase().includes(q)) return false;
    const last = stats.get(p.id)?.last?.rating;
    if (show === "learnt" && !learnt.includes(p.topic)) return false;
    if (show === "added" && !p.custom) return false;
    if (show === "unseen" && last) return false;
    if (show === "review" && last !== "hard" && last !== "failed") return false;
    return true;
  });

  const forceOpen = q !== "" || topic !== "all" || platform !== "all" || show !== "all";
  const groups = TOPICS.map((t) => ({ topic: t, items: filtered.filter((p) => p.topic === t.id) })).filter(
    (g) => g.items.length > 0,
  );

  return (
    <section aria-labelledby="list-h">
      <div className="section-head">
        <h2 id="list-h">All problems</h2>
        <span className="small muted num">{filtered.length} shown</span>
      </div>
      <div className="filters">
        <label className="visually-hidden" htmlFor="lc-search">
          Search problems
        </label>
        <input
          id="lc-search"
          className="input"
          type="search"
          placeholder="Search problems…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <label className="visually-hidden" htmlFor="lc-topic">
          Topic
        </label>
        <select
          id="lc-topic"
          className="select"
          value={topic}
          onChange={(e) => setTopic(e.target.value as TopicId | "all")}
        >
          <option value="all">All topics</option>
          <TopicOptions />
        </select>
        <PlatformSelect label="Platform" problems={problems} value={platform} onChange={setPlatform} />
        <Segmented
          label="Show"
          value={show}
          onChange={setShow}
          options={[
            { id: "all", label: "All" },
            { id: "learnt", label: "Learnt" },
            { id: "unseen", label: "Unseen" },
            { id: "review", label: "Review" },
            { id: "added", label: "Added" },
          ]}
        />
      </div>

      {groups.length === 0 && (
        <div className="empty">
          <strong>No problems match.</strong>
          <button
            type="button"
            className="btn btn--sm"
            onClick={() => {
              setQuery("");
              setTopic("all");
              setPlatform("all");
              setShow("all");
            }}
          >
            Clear filters
          </button>
        </div>
      )}

      {groups.map(({ topic: t, items }) => {
        const isOpen = forceOpen || open.has(t.id);
        return (
          <details
            key={t.id}
            className="topic-block"
            open={isOpen}
            onToggle={(e) => {
              if (forceOpen) return;
              const nowOpen = (e.currentTarget as HTMLDetailsElement).open;
              setOpen((prev) => {
                if (prev.has(t.id) === nowOpen) return prev;
                const next = new Set(prev);
                if (nowOpen) next.add(t.id);
                else next.delete(t.id);
                return next;
              });
            }}
          >
            <summary>
              <h3>
                {t.label}
                {learnt.includes(t.id) && <span className="learnt-mark">learnt</span>}
              </h3>
              <span className="small muted num">
                {items.filter((p) => stats.has(p.id)).length}/{items.length}
              </span>
            </summary>
            <div>
              {items.map((p) => (
                <ProblemRow key={p.id} problem={p} stat={stats.get(p.id)} />
              ))}
            </div>
          </details>
        );
      })}
    </section>
  );
}

export function ProblemRow({ problem, stat, note }: { problem: Problem; stat: ProblemStat | undefined; note?: ReactNode }) {
  const rateProblem = useStore((s) => s.rateProblem);
  const removeCustom = useStore((s) => s.removeCustomProblem);
  const toast = useToast((s) => s.show);
  const [rating, setRating] = useState(false);
  const [capture, setCapture] = useState<{ attemptId: string; rating: "hard" | "failed" } | null>(null);
  const last = stat?.last;

  return (
    <div className="problem">
      <i className="rating-dot" data-rating={last?.rating} title={last ? `Last: ${last.rating}` : "Unseen"} />
      <span className="stack-s" style={{ gap: 0 }}>
        <ProblemLink problem={problem} className="problem__title" />
        <span className="problem__tags">
          <DifficultyTag problem={problem} />
          {problem.custom && <span className="tag">{platformOf(problem.url).label} · added</span>}
        </span>
        {note && <span className="small muted">{note}</span>}
      </span>
      <span className="problem__history">
        {last ? (
          <>
            {stat.count}× · <span className="rating-text" data-rating={last.rating}>{last.rating}</span>{" "}
            {relativeDay(last.at)}
            {last.minutes ? ` · ${last.minutes} min` : ""}
          </>
        ) : (
          "—"
        )}
      </span>
      <span className="row" style={{ gap: 2 }}>
        <button
          type="button"
          className={`btn btn--sm ${rating ? "" : "btn--ghost"}`}
          aria-expanded={rating || capture !== null}
          onClick={() => {
            setRating((r) => !r);
            setCapture(null);
          }}
        >
          Rate
        </button>
        {problem.custom && (
          <button
            type="button"
            className="icon-btn"
            aria-label={`Delete ${problem.title}`}
            onClick={() => {
              removeCustom(problem.id);
              toast(`Deleted “${problem.title}”`);
            }}
          >
            ✕
          </button>
        )}
      </span>
      {rating && (
        <div className="problem__rate">
          <RatingButtons
            compact
            label={`Rate ${problem.title}`}
            onRate={(r, minutes) => {
              const attemptId = rateProblem(problem.id, r, minutes);
              setRating(false);
              if (needsReflection(r)) setCapture({ attemptId, rating: r });
              else toast(`${problem.title}: ${r}`);
            }}
          />
        </div>
      )}
      {capture && (
        <div className="problem__rate">
          <MistakeCapture
            problemId={problem.id}
            rating={capture.rating}
            attemptId={capture.attemptId}
            onDone={(saved) => {
              setCapture(null);
              toast(saved ? `${problem.title}: ${capture.rating}, note saved` : `${problem.title}: ${capture.rating}`);
            }}
          />
        </div>
      )}
    </div>
  );
}

function RecentAttempts({ problems }: { problems: Problem[] }) {
  const attempts = useStore((s) => s.attempts);
  const mistakes = useStore((s) => s.mistakes);
  const removeAttempt = useStore((s) => s.removeAttempt);
  const toast = useToast((s) => s.show);
  const [noting, setNoting] = useState<string | null>(null);
  const byId = useMemo(() => new Map(problems.map((p) => [p.id, p])), [problems]);
  const noted = useMemo(() => new Set(mistakes.map((m) => m.attemptId)), [mistakes]);
  const recent = attempts.slice(0, 12);

  return (
    <section aria-labelledby="recent-h">
      <div className="section-head">
        <h2 id="recent-h">Recent attempts</h2>
      </div>
      {recent.length === 0 ? (
        <p className="small muted">Every rating you give lands here, newest first.</p>
      ) : (
        <ul className="log">
          {recent.map((a) => (
            <li key={a.id}>
              <i className="rating-dot" data-rating={a.rating} />
              <span style={{ minWidth: 0 }}>
                {byId.get(a.problemId)?.title ?? a.problemId}
                <span className="muted">
                  {" "}
                  · {relativeDay(a.at)}
                  {a.minutes ? ` · ${a.minutes} min` : ""}
                </span>
              </span>
              <span className="row" style={{ gap: 0, flexWrap: "nowrap" }}>
                {needsReflection(a.rating) &&
                  (noted.has(a.id) ? (
                    <span className="log__noted" title="Note in your mistake log">
                      ✎
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="icon-btn log__add-note"
                      aria-label="Note what went wrong"
                      title="Note what went wrong"
                      aria-expanded={noting === a.id}
                      onClick={() => setNoting((n) => (n === a.id ? null : a.id))}
                    >
                      +✎
                    </button>
                  ))}
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Delete this attempt"
                  title="Delete this attempt"
                  onClick={() => removeAttempt(a.id)}
                >
                  ✕
                </button>
              </span>
              {noting === a.id && needsReflection(a.rating) && (
                <div className="log__capture">
                  <MistakeCapture
                    problemId={a.problemId}
                    rating={a.rating}
                    attemptId={a.id}
                    onDone={(saved) => {
                      setNoting(null);
                      if (saved) toast("Saved to your mistake log");
                    }}
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
