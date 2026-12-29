import { useEffect, useRef, useState } from "react";
import { canLookUp, lookupProblem, type Lookup } from "../lib/problemLookup";
import { matchProblems, parseProblemInput } from "../lib/problems";
import { difficultyFor, PLATFORM_BY_ID, platformOf, PLATFORMS, readProblemUrl, type PlatformId } from "../lib/platforms";
import { needsReflection } from "../lib/mistakes";
import { isSafeUrl } from "../lib/util";
import { useStore } from "../store";
import type { Difficulty, Problem, Rating, TopicId } from "../types";
import { MistakeCapture } from "./MistakeCapture";
import { ProblemLink, ProblemTags } from "./ProblemInfo";
import { RatingButtons } from "./RatingButtons";
import { useToast } from "./Toast";
import { TopicOptions } from "./TopicOptions";

const MAX_SUGGESTIONS = 6;

/**
 * Log any problem in one go: paste a link or type a title, then rate it.
 * Problems not on the list yet are added as they’re rated, with the title,
 * topic and difficulty looked up from the link where the platform allows it.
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
  /** The platform’s own level or rating. */
  const [levelEdit, setLevelEdit] = useState<string | null>(null);
  /** For problems added by title; a link already says where it’s from. */
  const [platformEdit, setPlatformEdit] = useState<PlatformId>("leetcode");
  /** `info` is null when the lookup found nothing. */
  const [lookup, setLookup] = useState<{ url: string; info: Lookup | null } | null>(null);
  const captureRef = useRef<{ save: () => void }>(null);
  const [capture, setCapture] = useState<{ problemId: string; title: string; attemptId: string; rating: "hard" | "failed" } | null>(
    null,
  );

  const input = parseProblemInput(text);
  const { exact, similar } = matchProblems(problems, input);
  const existing = chosen === "new" ? null : (problems.find((p) => p.id === chosen) ?? exact);
  const isNew = !existing && (input.url !== "" || (input.title !== "" && (chosen === "new" || similar.length === 0)));
  const suggestions = existing || isNew ? [] : similar.slice(0, MAX_SUGGESTIONS);

  const platform = input.url ? platformOf(input.url) : PLATFORM_BY_ID[platformEdit];
  const { scale } = platform;
  const lookupUrl = isNew && canLookUp(platform.id) && readProblemUrl(input.url) ? input.url : null;
  const found = lookup && lookup.url === lookupUrl ? lookup : null;
  const info = found?.info ?? null;
  const titleValue = titleEdit ?? info?.title ?? input.title;
  const title = titleValue.trim();
  const topic = topicEdit ?? info?.topic ?? null;
  const level = levelEdit ?? info?.level ?? "";
  const levelDifficulty = difficultyFor(platform, level);
  const difficulty = difficultyEdit ?? levelDifficulty ?? info?.difficulty ?? null;
  const validNew = title !== "" && topic !== null && difficulty !== null && (input.url === "" || isSafeUrl(input.url));
  const valid = Boolean(existing) || validNew;

  useEffect(() => {
    const key = lookupUrl && readProblemUrl(lookupUrl)?.key;
    if (!key) return;
    const controller = new AbortController();
    // Wait a moment in case the link is being typed rather than pasted.
    const timer = setTimeout(async () => {
      const result = await lookupProblem(platformOf(lookupUrl).id, key, controller.signal);
      if (!controller.signal.aborted) setLookup({ url: lookupUrl, info: result });
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [lookupUrl]);

  function change(value: string) {
    setText(value);
    setChosen(null);
    setTitleEdit(null);
    // A different problem starts blank; fixing a typo in a title keeps your picks.
    if (value.trim() === "" || parseProblemInput(value).url !== input.url) {
      setTopicEdit(null);
      setDifficultyEdit(null);
      setLevelEdit(null);
    }
    // Moving on: keep anything written about the last problem, then clear its form away.
    if (value.trim() !== "" && capture) {
      captureRef.current?.save();
      setCapture(null);
    }
  }

  function addNew(): string | null {
    if (topic === null || difficulty === null) return null;
    return addCustom({
      title,
      url: input.url || platform.browseUrl(title),
      topic,
      difficulty,
      ...(levelDifficulty ? { level: level.trim() } : {}),
    });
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
        <p className="small muted">From LeetCode, WhiteBox, Codeforces, AtCoder or anywhere else. New problems are added when you rate them.</p>
      </div>

      <input
        ref={inputRef}
        className="input"
        aria-label="Problem link or title"
        placeholder="Paste a problem link or type a title…"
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
              {p.custom && <span className="chip__count">{platformOf(p.url).label}</span>}
            </button>
          ))}
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setChosen("new")}>
            + Add “{input.title}” as new
          </button>
        </div>
      )}

      {existing && (
        <div className="draw__meta">
          <ProblemLink problem={existing} className="link" />
          <ProblemTags problem={existing} />
          {input.url === "" && (
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setChosen("new")}>
              Not this one? Add “{input.title}” as new
            </button>
          )}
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
          {input.url === "" && (
            <label className="field">
              Platform
              <select
                className="select"
                value={platformEdit}
                onChange={(e) => {
                  setPlatformEdit(e.target.value as PlatformId);
                  // Levels don’t carry over between platforms.
                  setLevelEdit(null);
                  setDifficultyEdit(null);
                }}
              >
                {PLATFORMS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="field">
            Topic
            <select className="select" value={topic ?? ""} onChange={(e) => setTopicEdit(e.target.value as TopicId)}>
              <option value="" disabled>
                Choose…
              </option>
              <TopicOptions />
            </select>
          </label>
          {scale?.kind === "rating" && (
            <label className="field">
              Rating (optional)
              <input
                className="input"
                type="number"
                inputMode="numeric"
                min={0}
                value={level}
                onChange={(e) => {
                  setLevelEdit(e.target.value);
                  setDifficultyEdit(null);
                }}
              />
            </label>
          )}
          <label className="field">
            Difficulty
            {scale?.kind === "levels" ? (
              <select className="select" value={level} onChange={(e) => setLevelEdit(e.target.value)}>
                <option value="" disabled>
                  Choose…
                </option>
                {scale.levels.map((l) => (
                  <option key={l.label} value={l.label}>
                    {l.label} ({l.hint})
                  </option>
                ))}
              </select>
            ) : (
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
            )}
          </label>
        </div>
      )}

      {isNew && input.url !== "" && (
        <p className="small muted" role="status">
          {!lookupUrl
            ? `${platform.id === "other" ? "This site" : platform.label} can’t be looked up from here. Check the title, then choose the topic and difficulty.`
            : !found
              ? `Looking it up on ${platform.label}…`
              : info
                ? info.tags.length > 0
                  ? `${platform.label} tags: ${info.tags.join(", ")}. Change the topic if another fits better.`
                  : `Found on ${platform.label}, which gives no topic tags. Choose the topic yourself.`
                : "Couldn’t look this one up. Fill in the details yourself."}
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
