import type { ReactNode } from "react";
import { TOPIC_BY_ID } from "../data/topics";
import { platformCounts, platformOf, type PlatformId } from "../lib/platforms";
import type { Problem } from "../types";

/** The problem's title as a link, or plain text if it was added without one. */
export function ProblemLink({ problem, className, children }: { problem: Problem; className: string; children?: ReactNode }) {
  if (!problem.url) return <span className={className}>{problem.title}</span>;
  return (
    <a className={className} href={problem.url} target="_blank" rel="noreferrer">
      {problem.title}
      {children}
    </a>
  );
}

/** The platform's own level where it has one, coloured by Easy / Medium / Hard. */
export function DifficultyTag({ problem }: { problem: Problem }) {
  return (
    <span className={`tag diff--${problem.difficulty}`} title={problem.level ? problem.difficulty : undefined}>
      {problem.level ?? problem.difficulty}
    </span>
  );
}

export function ProblemTags({ problem }: { problem: Problem }) {
  return (
    <>
      <span className="tag">{platformOf(problem.url).label}</span>
      <span className="tag">{TOPIC_BY_ID[problem.topic].label}</span>
      <DifficultyTag problem={problem} />
    </>
  );
}

/** Hidden until there are problems from more than one platform. */
export function PlatformSelect({
  problems,
  value,
  onChange,
  label,
}: {
  problems: Problem[];
  value: PlatformId | "all";
  onChange: (value: PlatformId | "all") => void;
  label: string;
}) {
  const counts = platformCounts(problems);
  if (counts.length < 2) return null;
  return (
    <select className="select" aria-label={label} value={value} onChange={(e) => onChange(e.target.value as PlatformId | "all")}>
      <option value="all">All platforms</option>
      {counts.map(({ platform, count }) => (
        <option key={platform.id} value={platform.id}>
          {platform.label} ({count})
        </option>
      ))}
    </select>
  );
}
