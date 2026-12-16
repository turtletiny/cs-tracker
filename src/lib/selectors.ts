import { useMemo } from "react";
import { NEETCODE_150 } from "../data/neetcode";
import { useStore } from "../store";
import type { Book, ChecklistItem, Problem, TopicId } from "../types";
import { buildReviews, topicWeakness, type ReviewState } from "./mistakes";

export const BOOK_STATUS = [
  { id: "want", label: "Up next" },
  { id: "reading", label: "Reading" },
  { id: "finished", label: "Finished" },
  { id: "abandoned", label: "Set aside" },
] as const;

export function bookProgress(book: Book | undefined | null): number | null {
  if (!book) return null;
  if (book.status === "finished") return 1;
  if (!book.totalChapters) return null;
  return Math.min(1, book.currentChapter / book.totalChapters);
}

export function progressLabel(book: Book): string {
  if (book.status === "finished") return "Finished";
  if (book.totalChapters) return `${book.currentChapter} of ${book.totalChapters} chapters`;
  return book.currentChapter ? `${book.currentChapter} chapter${book.currentChapter === 1 ? "" : "s"} done` : "Not started";
}

export function checklistProgress(items: ChecklistItem[]): number {
  if (items.length === 0) return 0;
  return items.filter((i) => i.doneAt).length / items.length;
}

export function useAllProblems(): Problem[] {
  const custom = useStore((s) => s.customProblems);
  return useMemo(() => [...NEETCODE_150, ...custom], [custom]);
}

export function useReviews(): ReviewState {
  const attempts = useStore((s) => s.attempts);
  return useMemo(() => buildReviews(attempts), [attempts]);
}

/** Looks up a problem's topic by id (NeetCode 150 and your own). */
export function useTopicOf(): (problemId: string) => TopicId | undefined {
  const problems = useAllProblems();
  return useMemo(() => {
    const map = new Map(problems.map((p) => [p.id, p.topic]));
    return (id: string) => map.get(id);
  }, [problems]);
}

/** 0–1 per topic, from the mistake log. */
export function useTopicWeakness(): Map<TopicId, number> {
  const mistakes = useStore((s) => s.mistakes);
  const topicOf = useTopicOf();
  return useMemo(() => topicWeakness(mistakes, topicOf), [mistakes, topicOf]);
}
