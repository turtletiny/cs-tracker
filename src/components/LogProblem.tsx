import { useEffect, useRef, useState } from "react";
import { TOPIC_BY_ID, TOPICS } from "../data/neetcode";
import { leetcodeSlug, matchProblems, parseProblemInput, searchUrl } from "../lib/leetcode";
import { fetchProblemInfo, topicFromTags, type ProblemInfo } from "../lib/leetcodeLookup";
import { needsReflection } from "../lib/mistakes";
import { isSafeUrl } from "../lib/util";
import { useStore } from "../store";
import type { Difficulty, Problem, Rating, TopicId } from "../types";
import { MistakeCapture } from "./MistakeCapture";
import { RatingButtons } from "./RatingButtons";
import { useToast } from "./Toast";

const MAX_SUGGESTIONS = 6;

/**
 * Log any problem in one go: paste a link or type a title, then rate it.
 * Problems not on the list yet are added as they’re rated, with the title,
 * topic and difficulty looked up from the link.
 */
export function LogProblem({ problems }: { problems: Problem[] }) {
  const addCustom = useStore((s) => s.addCustomProblem);
  const removeCustom = useStore((s) => s.removeCustomProblem);
  const rateProblem = useStore((s) => s.rateProblem);
  const removeAttempt = useStore((s) => s.removeAttempt);
  const toast = useToast((s) => s.show);
  const inputRef = useRef<HTMLInputElement>(null);

  const [text, setText] = useState("");
  /** A problem picked from the suggestions, or "new" to add what was typed. */
  const [chosen, setChosen] = useState<string | null>(null);
  /** Overrides the title read from a link. */
  const [titleEdit, setTitleEdit] = useState<string | null>(null);
  /** Picked by hand; these win over what the lookup found. */
  const [topicEdit, setTopicEdit] = useState<TopicId | null>(null);
  const [difficultyEdit, setDifficultyEdit] = useState<Difficulty | null>(null);
  /** `info` is null when the lookup found nothing. */
  const [lookup, setLookup] = useState<{ slug: string; info: ProblemInfo | null } | null>(null);
  const captureRef = useRef<{ save: () => void }>(null);
  const [capture, setCapture] = useState<{ problemId: string; title: string; attemptId: string; rating: "hard" | "failed" } | null>(
    null,
  );

  const input = parseProblemInput(text);
  const { exact, similar } = matchProblems(problems, input);
  const existing = problems.find((p) => p.id === chosen) ?? exact;
  const isNew = !existing && (input.url !== "" || (input.title !== "" && (chosen === "new" || similar.length === 0)));
  const suggestions = existing || isNew ? [] : similar.slice(0, MAX_SUGGESTIONS);

  const lookupSlug = isNew ? leetcodeSlug(input.url) : null;
  const found = lookup && lookup.slug === lookupSlug ? lookup : null;
  const info = found?.info ?? null;
  const titleValue = titleEdit ?? info?.title ?? input.title;
  const title = titleValue.trim();
  const topic = topicEdit ?? (info && topicFromTags(info.tags, info.title));
  const difficulty = difficultyEdit ?? info?.difficulty ?? null;
  const validNew = title !== "" && topic !== null && difficulty !== null && (input.url === "" || isSafeUrl(input.url));
  const valid = Boolean(existing) || validNew;

  useEffect(() => {
    if (!lookupSlug) return;
    const controller = new AbortController();
    // Wait a moment in case the link is being typed rather than pasted.
    const timer = setTimeout(async () => {
      const result = await fetchProblemInfo(lookupSlug, controller.signal);
      if (!controller.signal.aborted) setLookup({ slug: lookupSlug, info: result });
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [lookupSlug]);

  function change(value: string) {
    setText(value);
    setChosen(null);
    setTitleEdit(null);
    // A different problem starts blank; fixing a typo in a title keeps your picks.
    if (value.trim() === "" || parseProblemInput(value).url !== input.url) {
      setTopicEdit(null);
      setDifficultyEdit(null);
    }
    // Moving on: keep anything written about the last problem, then clear its form away.
    if (value.trim() !== "" && capture) {
      captureRef.current?.save();
      setCapture(null);
    }
  }

  function addNew(): string | null {
    if (topic === null || difficulty === null) return null;
    return addCustom({ title, url: input.url || searchUrl(title), topic, difficulty });
  }

  function rate(rating: Rating, minutes: number | null) {
    if (!valid) return;
    const problemId = existing?.id ?? addNew();
    if (!problemId) return;
    const name = existing?.title ?? title;
    const attemptId = rateProblem(problemId, rating, minutes);
    setCapture(needsReflection(rating) ? { problemId, title: name, attemptId, rating } : null);
    toast(`${name}: ${rating}${minutes ? `, ${minutes} min` : ""}`, {
      label: "Undo",
      run: () => {
        if (existing) removeAttempt(attemptId);
        else removeCustom(problemId);
        setCapture((c) => (c?.attemptId === attemptId ? null : c));
      },
    });
    change("");
    if (!needsReflection(rating)) inputRef.current?.focus();
  }

  return (
    <section className="log-problem" aria-labelledby="log-problem-h">
      <div>
        <h2 id="log-problem-h">Log a problem</h2>
        <p className="small muted">Any problem, on the NeetCode 150 or not. New ones are added when you rate them.</p>
      </div>

      <input
        ref={inputRef}
        className="input"
        aria-label="Problem link or title"
        placeholder="Paste a LeetCode link or type a title…"
        value={text}
        onChange={(e) => change(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && suggestions[0]) setChosen(suggestions[0].id);
          else if (e.key === "Escape") change("");
        }}
      />

      {suggestions.length > 0 && (
        <div className="log-problem__matches" role="group" aria-label="Matching problems">
          {suggestions.map((p) => (
            <button key={p.id} type="button" className="chip chip--sm" onClick={() => setChosen(p.id)}>
              {p.title}
            </button>
          ))}
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setChosen("new")}>
            + Add “{input.title}” as new
          </button>
        </div>
      )}

      {existing && (
        <div className="draw__meta">
          <a className="link" href={existing.url} target="_blank" rel="noreferrer">
            {existing.title}
          </a>
          <span className="tag">{TOPIC_BY_ID[existing.topic].label}</span>
          <span className={`tag diff--${existing.difficulty}`}>{existing.difficulty}</span>
        </div>
      )}

      {isNew && (
        <div className="form-grid">
          {input.url !== "" && (
            <label className="field">
              Title
              <input className="input" value={titleValue} onChange={(e) => setTitleEdit(e.target.value)} />
            </label>
          )}
          <label className="field">
            Topic
            <select className="select" value={topic ?? ""} onChange={(e) => setTopicEdit(e.target.value as TopicId)}>
              <option value="" disabled>
                Choose…
              </option>
              {TOPICS.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Difficulty
            <select
              className="select"
              value={difficulty ?? ""}
              onChange={(e) => setDifficultyEdit(e.target.value as Difficulty)}
            >
              <option value="" disabled>
                Choose…
              </option>
              <option>Easy</option>
              <option>Medium</option>
              <option>Hard</option>
            </select>
          </label>
        </div>
      )}

      {lookupSlug && (
        <p className="small muted" role="status">
          {!found
            ? "Looking up the topic and difficulty…"
            : info
              ? `LeetCode tags: ${info.tags.join(", ") || "none"}. Change the topic if another fits better.`
              : "Couldn’t look this one up. Choose the topic and difficulty yourself."}
        </p>
      )}

      {(existing || isNew) && <RatingButtons key={existing?.id ?? input.url} onRate={rate} disabled={!valid} />}

      {isNew && (
        <button
          type="button"
          className="btn btn--ghost btn--sm"
          style={{ justifySelf: "start" }}
          disabled={!valid}
          onClick={() => {
            addNew();
            toast(`Added “${title}”`);
            change("");
          }}
        >
          Not solved yet? Add without rating
        </button>
      )}

      {capture && (
        <MistakeCapture
          key={capture.attemptId}
          ref={captureRef}
          problemId={capture.problemId}
          rating={capture.rating}
          attemptId={capture.attemptId}
          title={`${capture.title}: what tripped you up?`}
          onDone={(saved) => {
            setCapture(null);
            if (saved) toast("Saved. It’ll come back for review tomorrow.");
          }}
        />
      )}
    </section>
  );
}
