import { useId, useImperativeHandle, useState, type Ref } from "react";
import { MISTAKE_TAGS, OUTCOMES } from "../lib/mistakes";
import { useStore } from "../store";
import type { MistakeEntry, MistakeOutcome, MistakeTag } from "../types";

interface Props {
  problemId: string;
  /** The rating that opened it; picks which outcome chips to offer. */
  rating?: "hard" | "failed" | null;
  attemptId?: string | null;
  /** Edit this entry instead of adding a new one. */
  entry?: MistakeEntry;
  /** Start from these (e.g. your previous note, when a review goes wrong again). */
  initial?: Partial<Pick<MistakeEntry, "tags" | "note" | "insight">>;
  title?: string;
  onDone: (saved: boolean) => void;
  /** Lets the parent save what’s been written before moving on. Does nothing if it’s empty. */
  ref?: Ref<{ save: () => void }>;
}

/**
 * A few taps and a line of your own. Everything is optional; Skip is always
 * one click away so logging never gets in the way of the next problem.
 */
export function MistakeCapture({ problemId, rating = null, attemptId = null, entry, initial, title, onDone, ref }: Props) {
  const addMistake = useStore((s) => s.addMistake);
  const updateMistake = useStore((s) => s.updateMistake);
  const [outcome, setOutcome] = useState<MistakeOutcome | null>(entry?.outcome ?? null);
  const [tags, setTags] = useState<MistakeTag[]>(entry?.tags ?? initial?.tags ?? []);
  const [insight, setInsight] = useState(entry?.insight ?? initial?.insight ?? "");
  const [note, setNote] = useState(entry?.note ?? initial?.note ?? "");
  const [showNote, setShowNote] = useState(Boolean(entry?.note || initial?.note));
  const ids = useId();

  const empty = tags.length === 0 && !outcome && !insight.trim() && !note.trim();
  const outcomes = rating ? OUTCOMES[rating] : [];

  function save() {
    if (empty) return;
    const data = { outcome, tags, insight: insight.trim(), note: note.trim() };
    if (entry) updateMistake(entry.id, data);
    else addMistake({ problemId, attemptId, ...data });
    onDone(true);
  }

  useImperativeHandle(ref, () => ({ save }));

  function toggle(tag: MistakeTag) {
    setTags((t) => (t.includes(tag) ? t.filter((x) => x !== tag) : [...t, tag]));
  }

  return (
    <form
      className="capture"
      aria-label={title ?? "Log what went wrong"}
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
          e.preventDefault();
          save();
        } else if (e.key === "Escape") {
          onDone(false);
        }
      }}
    >
      <div className="capture__head">
        <span className="eyebrow">{title ?? "What tripped you up?"}</span>
        <span className="small muted">All optional. Useful data, not a verdict.</span>
      </div>

      {outcomes.length > 0 && (
        <div className="capture__chips" role="group" aria-label="How it ended">
          {outcomes.map((o) => (
            <button
              key={o.id}
              type="button"
              className="chip chip--sm"
              aria-pressed={outcome === o.id}
              onClick={() => setOutcome((cur) => (cur === o.id ? null : o.id))}
            >
              {o.label}
            </button>
          ))}
        </div>
      )}

      <div className="capture__chips" role="group" aria-label="Mistake categories">
        {MISTAKE_TAGS.map((t) => (
          <button
            key={t.id}
            type="button"
            className="chip chip--sm"
            aria-pressed={tags.includes(t.id)}
            onClick={() => toggle(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      <label className="field" htmlFor={`${ids}-insight`}>
        Key insight I missed / what I’d do differently
        <input
          id={`${ids}-insight`}
          className="input"
          value={insight}
          onChange={(e) => setInsight(e.target.value)}
          placeholder="e.g. sorted input + pair sum → two pointers from both ends"
          maxLength={240}
          autoFocus
        />
      </label>

      {showNote ? (
        <label className="field" htmlFor={`${ids}-note`}>
          What happened
          <textarea
            id={`${ids}-note`}
            className="textarea"
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="In your own words"
          />
        </label>
      ) : (
        <button type="button" className="btn btn--ghost btn--sm capture__more" onClick={() => setShowNote(true)}>
          + Add a longer note
        </button>
      )}

      <div className="form-actions">
        <button type="submit" className="btn btn--primary btn--sm" disabled={empty}>
          {entry ? "Save changes" : "Save to log"}
        </button>
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => onDone(false)}>
          {entry ? "Cancel" : "Skip"}
        </button>
        <span className="small muted capture__hint">Ctrl/⌘ + Enter saves · Esc skips</span>
      </div>
    </form>
  );
}
