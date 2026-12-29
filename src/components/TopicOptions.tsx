import { TOPIC_GROUPS } from "../data/topics";

/** Every topic as grouped options, for use inside a select. */
export function TopicOptions() {
  return TOPIC_GROUPS.map((g) => (
    <optgroup key={g.label} label={g.label}>
      {g.topics.map((t) => (
        <option key={t.id} value={t.id}>
          {t.label}
        </option>
      ))}
    </optgroup>
  ));
}
