import { useState } from "react";
import { parseMinutes, RATINGS } from "../lib/problems";
import type { Rating } from "../types";

interface Props {
  /** `minutes` is null when no time was entered. */
  onRate: (rating: Rating, minutes: number | null) => void;
  compact?: boolean;
  label?: string;
  disabled?: boolean;
}

/** Optional time first, then one click on a rating logs the attempt. */
export function RatingButtons({ onRate, compact = false, label = "How did it go?", disabled = false }: Props) {
  const [minutes, setMinutes] = useState("");

  return (
    <div className={`rate ${compact ? "rate--compact" : ""}`} role="group" aria-label={label}>
      <div className="rate__head">
        {!compact && <span className="eyebrow">{label}</span>}
        <label className="rate__time">
          Took
          <input
            className="input"
            type="number"
            inputMode="numeric"
            min={1}
            max={1440}
            placeholder="–"
            aria-label="Minutes taken (optional)"
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
          />
          min
        </label>
      </div>
      <div className="rate__buttons">
        {RATINGS.map((r) => (
          <button
            key={r.id}
            type="button"
            className="rate-btn"
            data-rating={r.id}
            title={r.hint}
            disabled={disabled}
            onClick={() => {
              onRate(r.id, parseMinutes(minutes));
              setMinutes("");
            }}
          >
            <strong>{r.label}</strong>
            {!compact && <span>{r.hint}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}
