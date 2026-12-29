import type { TopicId } from "../types";
import { NEETCODE_TOPICS } from "./neetcode";

export interface Topic {
  id: TopicId;
  label: string;
}

/** Every topic a problem can be filed under. The first group is the NeetCode roadmap. */
export const TOPIC_GROUPS: { label: string; topics: Topic[] }[] = [
  { label: "Core DSA", topics: NEETCODE_TOPICS },
  {
    label: "Competitive programming",
    topics: [
      { id: "implementation", label: "Implementation & Brute Force" },
      { id: "constructive", label: "Constructive" },
      { id: "number-theory", label: "Number Theory" },
      { id: "combinatorics", label: "Combinatorics & Probability" },
      { id: "range-queries", label: "Range Queries & DSU" },
      { id: "strings", label: "String Algorithms" },
      { id: "game-theory", label: "Game Theory" },
    ],
  },
  {
    label: "Systems & practical",
    topics: [
      { id: "build-data-structures", label: "Building Data Structures" },
      { id: "object-design", label: "OOP & Design Patterns" },
      { id: "concurrency", label: "Concurrency" },
      { id: "memory-performance", label: "Memory & Performance" },
      { id: "operating-systems", label: "Operating Systems" },
      { id: "networking", label: "Networking" },
      { id: "distributed-systems", label: "Distributed Systems" },
      { id: "system-design", label: "System Design" },
      { id: "debugging", label: "Debugging" },
      { id: "machine-learning", label: "Machine Learning" },
    ],
  },
];

export const TOPICS: Topic[] = TOPIC_GROUPS.flatMap((g) => g.topics);

export const TOPIC_BY_ID = Object.fromEntries(TOPICS.map((t) => [t.id, t])) as Record<TopicId, Topic>;
