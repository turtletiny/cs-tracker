import { useState } from "react";
import { TOPIC_BY_ID } from "../data/neetcode";
import {
  daysBetween,
  dueCards,
  INTERVALS,
  intervalLabel,
  latestNote,
  needsReflection,
  TAG_BY_ID,
} from "../lib/mistakes";
import { RATINGS } from "../lib/leetcode";
import { useReviews } from "../lib/selectors";
import { formatDate, relativeDay, todayISO } from "../lib/util";
import { useStore } from "../store";
import type { Problem, Rating } from "../types";
import { MistakeCapture } from "./MistakeCapture";
import { RatingButtons } from "./RatingButtons";
import { useToast } from "./Toast";

/**
 * Problems that went wrong come back after 1 day, 3 days, a week, two weeks,
 * a month and two months. Re-solve first; your note stays folded away until
 * you’ve rated the attempt (or chosen to peek).
 */
export function ReviewQueue({ problems }: { problems: Problem[] }) {
  const reviews = useReviews();
  const mistakes = useStore((s) => s.mistakes);
  const rateProblem = useStore((s) => s.rateProblem);
  const removeAttempt = useStore((s) => s.removeAttempt);
  const toast = useToast((s) => s.show);

  const [skipped, setSkipped] = useState<Set<string>>(() => new Set());
  const [activeId, setActiveId] = useState<string | null>(null);
  const [rated, setRated] = useState<{ rating: Rating; attemptId: string } | null>(null);
  const [peek, setPeek] = useState(false);
  const [capturing, setCapturing] = useState(false);

  const today = todayISO();
  const byId = new Map(problems.map((p) => [p.id, p]));
  const due = dueCards(reviews, today).filter((c) => byId.has(c.problemId));
  const queue = due.filter((c) => !skipped.has(c.problemId));
  const currentId = rated ? activeId : (queue[0]?.problemId ?? null);
  const problem = currentId ? byId.get(currentId) : undefined;
  const card = currentId ? reviews.cards.get(currentId) : undefined;
  const note = currentId ? latestNote(mistakes, currentId) : null;

  if (reviews.cards.size === 0 && !rated) return null;

  function reset() {
    setActiveId(null);
    setRated(null);
    setPeek(false);
    setCapturing(false);
  }

  function rate(r: Rating, minutes: number | null) {
    if (!problem) return;
    const attemptId = rateProblem(problem.id, r, minutes);
    setActiveId(problem.id);
    setRated({ rating: r, attemptId });
    setCapturing(needsReflection(r));
  }

  function undo() {
    if (!rated) return;
    removeAttempt(rated.attemptId);
    setRated(null);
    setCapturing(false);
  }

  const upcoming = [...reviews.cards.values()].filter((c) => c.due > today).sort((a, b) => a.due.localeCompare(b.due));
  const remaining = queue.filter((c) => c.problemId !== currentId).length;

  return (
    <section className="review" aria-labelledby="review-h">
      <div className="review__header">
        <div>
          <h2 id="review-h" className="hand" style={{ fontSize: "1.7rem", color: "var(--hard)" }}>
            review first
          </h2>
          <p className="small muted">
            {due.length > 0
              ? `${due.length} due today · ${reviews.cards.size} in review`
              : `${reviews.cards.size} in review${upcoming[0] ? ` · next due ${formatDate(upcoming[0].due)}` : ""}`}
          </p>
        </div>
      </div>

      {!problem ? (
        <p className="small muted">
          {due.length > 0
            ? "You’ve skipped the rest for now. They’ll still be here."
            : "Nothing due today. Problems you rate Hard or Failed come back here on a spaced schedule."}
          {skipped.size > 0 && due.length > 0 && (
            <>
              {" "}
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setSkipped(new Set())}>
                Bring them back
              </button>
            </>
          )}
        </p>
      ) : (
        <div className="review__card" key={problem.id}>
          <div className="draw__meta">
            <span className="tag">{TOPIC_BY_ID[problem.topic].label}</span>
            <span className={`tag diff--${problem.difficulty}`}>{problem.difficulty}</span>
            {card && (
              <span className="tag">
                {card.passes === 0 ? "first review" : `review ${card.passes + 1}`} · in since {relativeDay(card.since)}
              </span>
            )}
          </div>
          <a className="review__title" href={problem.url} target="_blank" rel="noreferrer">
            {problem.title} <span aria-hidden="true" style={{ fontSize: "0.6em" }}>↗</span>
          </a>

          {note && note.tags.length > 0 && (
            <p className="small">
              <span className="muted">Last time: </span>
              {note.tags.map((t) => TAG_BY_ID[t].short.toLowerCase()).join(", ")}
            </p>
          )}

          {!rated && (
            <>
              <p className="small muted">Re-solve it from scratch before looking at anything, then rate how it went.</p>
              <RatingButtons label="How did the re-solve go?" onRate={rate} />
            </>
          )}

          {rated && (
            <ReviewResult
              rating={rated.rating}
              nextDue={reviews.cards.get(problem.id)?.due ?? null}
              today={today}
              onUndo={undo}
            />
          )}

          {(rated || peek) && note && !capturing && <NoteReveal note={note} />}
          {!rated && note && (
            <button type="button" className="btn btn--ghost btn--sm review__peek" onClick={() => setPeek((p) => !p)}>
              {peek ? "Hide my note" : "Stuck? Peek at my note"}
            </button>
          )}

          {rated && capturing && (
            <MistakeCapture
              problemId={problem.id}
              rating={needsReflection(rated.rating) ? rated.rating : null}
              attemptId={rated.attemptId}
              initial={note ? { tags: note.tags, insight: note.insight } : undefined}
              title={note ? "Update your note: what tripped you up this time?" : "What tripped you up?"}
              onDone={(saved) => {
                setCapturing(false);
                if (saved) toast("Saved to your mistake log");
              }}
            />
          )}
          {rated && !capturing && !note && (
            <button type="button" className="btn btn--sm" style={{ justifySelf: "start" }} onClick={() => setCapturing(true)}>
              + Write a note for next time
            </button>
          )}

          <div className="draw__footer">
            <span className="small muted">
              {remaining > 0 ? `${remaining} more due after this` : rated ? "That’s the last one due today." : ""}
            </span>
            <span className="row">
              {!rated && (
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={() => setSkipped((s) => new Set(s).add(problem.id))}
                >
                  Skip for now
                </button>
              )}
              {rated && (
                <button type="button" className="btn btn--primary btn--sm" onClick={reset}>
                  {remaining > 0 ? "Next review →" : "Done"}
                </button>
              )}
            </span>
          </div>
        </div>
      )}
    </section>
  );
}

function ReviewResult({
  rating,
  nextDue,
  today,
  onUndo,
}: {
  rating: Rating;
  nextDue: string | null;
  today: string;
  onUndo: () => void;
}) {
  const label = RATINGS.find((r) => r.id === rating)!.label;
  const days = nextDue ? daysBetween(today, nextDue) : null;
  let message: string;
  if (days == null) message = `That’s ${INTERVALS.length} spaced re-solves. It’s off the review list.`;
  else if (needsReflection(rating)) message = `Good to catch it now. It’ll come back in ${intervalLabel(days)}.`;
  else message = `Next review in ${intervalLabel(days)}.`;

  return (
    <div className="row" style={{ gap: "var(--space-m)" }}>
      <span className="stamp rating-text" data-rating={rating}>
        {label}
      </span>
      <span className="small">{message}</span>
      <button type="button" className="btn btn--ghost btn--sm" onClick={onUndo}>
        Undo
      </button>
    </div>
  );
}

export function NoteReveal({ note }: { note: NonNullable<ReturnType<typeof latestNote>> }) {
  if (!note.insight && !note.note) return null;
  return (
    <div className="note-reveal">
      {note.insight && (
        <p>
          <span className="eyebrow">Key insight · your words</span>
          <br />
          {note.insight}
        </p>
      )}
      {note.note && <p className="small note-reveal__body">{note.note}</p>}
    </div>
  );
}
