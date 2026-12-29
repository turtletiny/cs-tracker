import { create } from "zustand";
import { persist } from "zustand/middleware";
import { DSA_CHECKLIST } from "./data/dsaChecklist";
import { DEFAULT_LEARNT_TOPICS } from "./data/neetcode";
import { BOOK_CHAPTERS } from "./data/chapters";
import { EXTRA_BOOKS, PILLARS, seedFor, type BookSeed, type PillarSeed, type RungSeed } from "./data/pillars";
import { SAMPLE_SCHEDULE } from "./data/schedule";
import { DEFAULT_ICON } from "./components/PillarIcon";
import { clamp, todayISO, uid } from "./lib/util";
import type {
  Attempt,
  Book,
  ChecklistId,
  ChecklistItem,
  MistakeEntry,
  PillarId,
  PillarState,
  Problem,
  Rating,
  ReadingEntry,
  Resource,
  Rung,
  ScheduleBlock,
  TopicId,
} from "./types";

export interface AppData {
  pillars: Record<PillarId, PillarState>;
  /** Display order of the pillars. */
  pillarOrder: PillarId[];
  books: Book[];
  checklist: ChecklistItem[];
  customProblems: Problem[];
  attempts: Attempt[];
  /** Why attempts went wrong, in your words. Newest first. */
  mistakes: MistakeEntry[];
  learntTopics: TopicId[];
  schedule: ScheduleBlock[];
  /** yyyy-mm-dd → ids of blocks ticked off that day */
  scheduleDone: Record<string, string[]>;
}

export type RungInput = Pick<Rung, "label"> &
  Partial<Pick<Rung, "url" | "track" | "bookId" | "related" | "chapters" | "unit" | "chapterTitles">>;

export type PillarInfo = Pick<PillarState, "title" | "short" | "why" | "icon">;

interface Actions {
  /** Adds a pillar at the end and returns its id. */
  addPillar: (info: PillarInfo) => PillarId;
  updatePillar: (id: PillarId, patch: Partial<PillarInfo>) => void;
  setPillarFocus: (id: PillarId, focus: boolean) => void;
  /** Only pillars you added can be removed. */
  removePillar: (id: PillarId) => void;
  setPillarNotes: (id: PillarId, notes: string) => void;
  setPillarBook: (id: PillarId, bookId: string | null) => void;
  addResource: (id: PillarId, label: string, url: string) => void;
  updateResource: (id: PillarId, resourceId: string, patch: Partial<Omit<Resource, "id">>) => void;
  removeResource: (id: PillarId, resourceId: string) => void;
  moveResource: (id: PillarId, resourceId: string, delta: -1 | 1) => void;

  addRung: (id: PillarId, rung: RungInput) => void;
  updateRung: (id: PillarId, rungId: string, patch: Partial<Omit<Rung, "id">>) => void;
  removeRung: (id: PillarId, rungId: string) => void;
  moveRung: (id: PillarId, rungId: string, delta: -1 | 1) => void;
  /** Renames a parallel track; renaming onto another track joins the two. */
  renameTrack: (id: PillarId, from: string, to: string) => void;
  /** Folds a parallel track into the main sequence, after the resources already in it. */
  mergeTrack: (id: PillarId, track: string) => void;
  toggleRungDone: (id: PillarId, rungId: string) => void;
  /** Starting a book-linked step puts the book on the reading shelf; un-starting before reading any takes it off. */
  setRungStarted: (id: PillarId, rungId: string, started: boolean) => void;
  /** Mark the first `done` parts of a step complete (and the rest not). Updates a linked book too. */
  setRungProgress: (id: PillarId, rungId: string, done: number) => void;
  toggleRungStarted: (id: PillarId, rungId: string) => void;

  addBook: (book: Partial<Omit<Book, "id" | "entries" | "createdAt">> & { title: string }) => string;
  updateBook: (id: string, patch: Partial<Omit<Book, "id" | "entries">>) => void;
  removeBook: (id: string) => void;
  logReading: (bookId: string, entry: Omit<ReadingEntry, "id">) => void;
  removeReadingEntry: (bookId: string, entryId: string) => void;

  toggleChecklistItem: (id: string) => void;
  addChecklistItem: (list: ChecklistId, group: string, label: string) => void;
  removeChecklistItem: (id: string) => void;

  toggleTopic: (topic: TopicId) => void;
  /** Returns the new attempt’s id. */
  rateProblem: (problemId: string, rating: Rating, minutes?: number | null) => string;
  /** Your mistake notes stay; they’re just no longer tied to the attempt. */
  removeAttempt: (id: string) => void;
  addMistake: (entry: Omit<MistakeEntry, "id" | "at"> & { at?: string }) => string;
  updateMistake: (id: string, patch: Partial<Omit<MistakeEntry, "id" | "problemId">>) => void;
  removeMistake: (id: string) => void;
  /** Returns the new problem’s id. */
  addCustomProblem: (problem: Omit<Problem, "id" | "custom">) => string;
  removeCustomProblem: (id: string) => void;

  addBlock: (block: Omit<ScheduleBlock, "id">) => void;
  updateBlock: (id: string, patch: Partial<Omit<ScheduleBlock, "id">>) => void;
  removeBlock: (id: string) => void;
  toggleBlockDone: (date: string, blockId: string) => void;
  loadSampleSchedule: () => void;

  importData: (data: AppData) => void;
  resetAll: () => void;
}

export type AppState = AppData & Actions;

function seedBookId(pillarId: PillarId, r: RungSeed): string | null {
  return r.book === true ? `book-${pillarId}` : (r.book ?? null);
}

function partsFromSeed(r: RungSeed) {
  return {
    chapters: r.parts?.titles.length ?? null,
    unit: r.parts?.unit ?? "chapter",
    chapterTitles: r.parts?.titles ?? [],
  };
}

function seedRungs(seed: PillarSeed, now: string): Rung[] {
  return seed.rungs.map((r) => ({
    id: uid(),
    label: r.label,
    url: r.url ?? "",
    track: r.track ?? "",
    bookId: seedBookId(seed.id, r),
    ...partsFromSeed(r),
    chaptersDone: 0,
    related: r.related ?? [],
    startedAt: r.current ? now : null,
    doneAt: null,
  }));
}

const BOOK_SEEDS: BookSeed[] = [
  ...PILLARS.map((p) => ({ id: `book-${p.id}`, pillarId: p.id, ...p.book })),
  ...EXTRA_BOOKS,
];

function seedBook(seed: BookSeed, now: string): Book {
  const titles = BOOK_CHAPTERS[seed.id];
  return {
    id: seed.id,
    title: seed.title,
    author: seed.author,
    coverUrl: seed.cover,
    totalChapters: seed.chapters,
    currentChapter: 0,
    ...(titles ? { chapterTitles: titles } : {}),
    status: "want",
    pillarId: seed.pillarId,
    startedAt: null,
    finishedAt: null,
    rating: null,
    entries: [],
    createdAt: now,
  };
}

function seedPillar(seed: PillarSeed, now: string): PillarState {
  return {
    id: seed.id,
    title: seed.title,
    short: seed.short,
    why: seed.why,
    icon: seed.icon,
    bookId: `book-${seed.id}`,
    rungs: seedRungs(seed, now),
    resources: seed.resources.map((r) => ({ id: uid(), ...r })),
    notes: "",
  };
}

function seedChecklist(list: ChecklistId, source: Record<string, string[]>): ChecklistItem[] {
  return Object.entries(source).flatMap(([group, labels]) =>
    labels.map((label) => ({ id: uid(), list, group, label, doneAt: null })),
  );
}

export function createInitialData(): AppData {
  const now = new Date().toISOString();
  return {
    pillars: Object.fromEntries(PILLARS.map((p) => [p.id, seedPillar(p, now)])) as Record<PillarId, PillarState>,
    pillarOrder: PILLARS.map((p) => p.id),
    books: BOOK_SEEDS.map((b) => seedBook(b, now)),
    checklist: seedChecklist("dsa", DSA_CHECKLIST),
    customProblems: [],
    attempts: [],
    mistakes: [],
    learntTopics: [...DEFAULT_LEARNT_TOPICS],
    schedule: [],
    scheduleDone: {},
  };
}

export function pickData(state: AppState): AppData {
  const { pillars, pillarOrder, books, checklist, customProblems, attempts, mistakes, learntTopics, schedule, scheduleDone } = state;
  return { pillars, pillarOrder, books, checklist, customProblems, attempts, mistakes, learntTopics, schedule, scheduleDone };
}

type LegacyBook = Book & { totalPages?: number | null; currentPage?: number };
type LegacyEntry = ReadingEntry & { page?: number | null };

type LegacyRung = Omit<Rung, "chapters" | "chaptersDone" | "unit" | "chapterTitles"> & Partial<Rung>;
type LegacyPillar = Omit<PillarState, "rungs" | "title" | "short" | "why"> &
  Partial<Pick<PillarState, "title" | "short" | "why">> & {
  rungs?: LegacyRung[];
  status?: "not-started" | "in-progress" | "done";
};
type LegacyChecklistItem = Omit<ChecklistItem, "list"> & { list?: string };
type LegacyData = Omit<AppData, "schedule" | "scheduleDone" | "pillarOrder" | "pillars" | "mistakes" | "checklist"> &
  Partial<Omit<AppData, "checklist">> & {
    pillars: Record<string, LegacyPillar | PillarState>;
    checklist: LegacyChecklistItem[];
    /** Behavioural stories, from the v3–v5 interview pillar. */
    stories?: unknown;
  };

/** The interview pillar (v3–v5). v6 folded its LeetCode track into Algorithms and dropped the rest. */
const OLD_INTERVIEW = "interview";

/**
 * v1 tracked progress in pages; v2 tracks chapters. Seeded books get their
 * chapter count and an estimated chapter from the page ratio. Other books
 * keep their sessions but need a chapter count entered by hand.
 */
function migrateBooks(books: Book[]): Book[] {
  const seedChapters = new Map(BOOK_SEEDS.map((b) => [b.id, b.chapters]));
  return books.map((raw) => {
    const b = raw as LegacyBook;
    if (!("totalPages" in b) && !("currentPage" in b)) return b;
    const { totalPages, currentPage, ...rest } = b;
    const totalChapters = b.totalChapters ?? seedChapters.get(b.id) ?? null;
    const currentChapter =
      b.status === "finished" && totalChapters
        ? totalChapters
        : totalChapters && totalPages && currentPage
          ? Math.min(totalChapters, Math.floor((currentPage / totalPages) * totalChapters))
          : 0;
    const entries = b.entries.map((e) => {
      const { page: _page, ...entry } = e as LegacyEntry;
      return { ...entry, chapter: entry.chapter ?? null };
    });
    return { ...rest, totalChapters, currentChapter, entries } as Book;
  });
}

/**
 * v4 split each roadmap step into chapters. Steps that match a seeded one
 * (by its current or an earlier label) pick up its parts and linked book.
 */
function upgradeRung(pillarId: PillarId, r: LegacyRung): Rung {
  if (r.chapters !== undefined) return r as Rung;
  const base: Rung = { ...r, chapters: null, chaptersDone: 0, unit: "chapter", chapterTitles: [] };
  const seed = seedFor(pillarId)?.rungs.find((x) => x.label === r.label || x.was?.includes(r.label));
  if (!seed) return base;
  const parts = partsFromSeed(seed);
  return {
    ...base,
    ...parts,
    label: seed.label,
    url: r.url || seed.url || "",
    bookId: r.bookId ?? seedBookId(pillarId, seed),
    chaptersDone: r.doneAt && parts.chapters ? parts.chapters : 0,
  };
}

/**
 * v3 replaced the roadmap’s manual pillar status with a list of steps per
 * pillar, and added the interview pillar, stories and the schedule.
 * A pillar marked done keeps that by having every step ticked.
 */
export function migrateData(input: LegacyData): AppData {
  const now = new Date().toISOString();
  const { [OLD_INTERVIEW]: interview, ...legacy } = input.pillars as Record<string, LegacyPillar | undefined>;
  const upgrade = (id: PillarId, raw: LegacyPillar, seed?: PillarSeed): PillarState => {
    const { status, rungs, ...rest } = raw;
    // v5 moved names onto each pillar so they can be renamed.
    const named = {
      ...rest,
      title: rest.title ?? seed?.title ?? id,
      short: rest.short ?? seed?.short ?? rest.title ?? id,
      why: rest.why ?? seed?.why ?? "",
      // v6 gave each pillar an icon.
      icon: rest.icon ?? seed?.icon ?? DEFAULT_ICON,
    };
    if (rungs) return { ...named, rungs: rungs.map((r) => upgradeRung(id, r)) };
    const seeded = seed ? seedRungs(seed, now) : [];
    return {
      ...named,
      rungs: seeded.map((r) => (status === "done" ? { ...r, doneAt: now, chaptersDone: r.chapters ?? 0 } : r)),
    };
  };

  const pillars: Record<PillarId, PillarState> = {};
  for (const seed of PILLARS) {
    const raw = legacy[seed.id];
    pillars[seed.id] = raw ? upgrade(seed.id, raw, seed) : seedPillar(seed, now);
  }
  // Pillars you added.
  for (const [id, raw] of Object.entries(legacy)) {
    if (raw && !pillars[id]) pillars[id] = upgrade(id, raw);
  }

  // The interview pillar’s LeetCode track, progress and all, becomes a track of its own in Algorithms.
  const algorithms = pillars.algorithms;
  if (interview?.rungs && algorithms) {
    const moved = interview.rungs
      .filter((r) => r.track === "LeetCode" && !algorithms.rungs.some((x) => x.label === r.label))
      .map((r) => upgradeRung("algorithms", r));
    pillars.algorithms = { ...algorithms, rungs: [...algorithms.rungs, ...moved] };
  }
  for (const [id, p] of Object.entries(pillars)) {
    if (p.rungs.some((r) => r.related.some((x) => x === id || !pillars[x]))) {
      pillars[id] = { ...p, rungs: p.rungs.map((r) => ({ ...r, related: r.related.filter((x) => x !== id && pillars[x]) })) };
    }
  }

  const pillarOrder = [
    ...(input.pillarOrder ?? PILLARS.map((p) => p.id)).filter((id) => pillars[id]),
    ...Object.keys(pillars).filter((id) => !(input.pillarOrder ?? PILLARS.map((p) => p.id)).includes(id)),
  ];

  // Add seeded books that pillars or their steps now point at, and chapter titles to seeded books.
  const referenced = new Set(
    Object.values(pillars).flatMap((p) => [p.bookId, ...p.rungs.map((r) => r.bookId)]).filter((id): id is string => !!id),
  );
  let books = migrateBooks(input.books)
    // The interview pillar’s book goes unless you’ve started it; otherwise it stays on your shelf, unfiled.
    .filter((b) => !(b.id === "book-interview" && b.status === "want" && b.currentChapter === 0 && b.entries.length === 0))
    .map((b) => (b.pillarId && !pillars[b.pillarId] ? { ...b, pillarId: null } : b))
    .map((b) => (b.chapterTitles === undefined && BOOK_CHAPTERS[b.id] ? { ...b, chapterTitles: BOOK_CHAPTERS[b.id] } : b));
  for (const seed of BOOK_SEEDS) {
    if (referenced.has(seed.id) && !books.some((b) => b.id === seed.id)) books = [...books, seedBook(seed, now)];
  }

  const checklist = input.checklist
    .filter((c) => (c.list ?? "dsa") === "dsa")
    .map((c) => ({ ...c, list: "dsa" as const }));

  const schedule = (input.schedule ?? []).map((b) =>
    b.pillarId === OLD_INTERVIEW
      ? { ...b, pillarId: /leetcode|neetcode/i.test(b.label) ? "algorithms" : null }
      : b.pillarId && !pillars[b.pillarId]
        ? { ...b, pillarId: null }
        : b,
  );

  const { stories: _stories, ...rest } = input;
  return {
    ...rest,
    books,
    pillars,
    pillarOrder,
    checklist,
    schedule,
    scheduleDone: input.scheduleDone ?? {},
    mistakes: input.mistakes ?? [],
  };
}

/** Loose structural check for imported backups. */
export function isAppData(value: unknown): value is AppData {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.pillars === "object" &&
    v.pillars !== null &&
    Array.isArray(v.books) &&
    Array.isArray(v.checklist) &&
    Array.isArray(v.customProblems) &&
    Array.isArray(v.attempts) &&
    Array.isArray(v.learntTopics)
  );
}

function patchPillar(state: AppState, id: PillarId, fn: (p: PillarState) => PillarState) {
  const pillar = state.pillars[id];
  return pillar ? { pillars: { ...state.pillars, [id]: fn(pillar) } } : {};
}

function patchRung(state: AppState, id: PillarId, rungId: string, fn: (r: Rung) => Rung) {
  return patchPillar(state, id, (p) => ({ ...p, rungs: p.rungs.map((r) => (r.id === rungId ? fn(r) : r)) }));
}

/** Swap with the nearest neighbour in that direction that `sameGroup` accepts. */
function moveItem<T extends { id: string }>(
  items: T[],
  id: string,
  delta: -1 | 1,
  sameGroup: (a: T, b: T) => boolean = () => true,
): T[] {
  const i = items.findIndex((x) => x.id === id);
  if (i < 0) return items;
  let j = i + delta;
  while (j >= 0 && j < items.length && !sameGroup(items[i]!, items[j]!)) j += delta;
  if (j < 0 || j >= items.length) return items;
  const next = [...items];
  [next[i], next[j]] = [next[j]!, next[i]!];
  return next;
}

function mapPillars(pillars: Record<PillarId, PillarState>, fn: (p: PillarState) => PillarState) {
  return Object.fromEntries(Object.entries(pillars).map(([pid, p]) => [pid, fn(p)])) as Record<PillarId, PillarState>;
}

/** Finishing a book ticks off any rung linked to it. */
function withBookSync(state: AppState, books: Book[]): Pick<AppData, "books" | "pillars"> {
  const finished = new Set(
    books
      .filter((b) => b.status === "finished" && state.books.find((x) => x.id === b.id)?.status !== "finished")
      .map((b) => b.id),
  );
  if (finished.size === 0) return { books, pillars: state.pillars };
  const now = new Date().toISOString();
  const pillars = mapPillars(state.pillars, (p) =>
    p.rungs.some((r) => !r.doneAt && r.bookId && finished.has(r.bookId))
      ? { ...p, rungs: p.rungs.map((r) => (!r.doneAt && r.bookId && finished.has(r.bookId) ? { ...r, doneAt: now } : r)) }
      : p,
  );
  return { books, pillars };
}

function applyReading(book: Book, entry: ReadingEntry): Book {
  const next: Book = { ...book, entries: [entry, ...book.entries].sort((a, b) => b.date.localeCompare(a.date)) };
  if (entry.chapter != null) {
    next.currentChapter = Math.max(0, entry.chapter);
  }
  if (next.status === "want") next.status = "reading";
  if (!next.startedAt) next.startedAt = entry.date;
  if (next.totalChapters && next.currentChapter >= next.totalChapters && next.status !== "finished") {
    next.currentChapter = next.totalChapters;
    next.status = "finished";
    next.finishedAt = entry.date;
  }
  return next;
}

function partsTotal(state: AppState, rung: Rung): number | null {
  if (rung.bookId) return state.books.find((b) => b.id === rung.bookId)?.totalChapters ?? null;
  return rung.chapters;
}

function progressPatch(state: AppState, id: PillarId, rungId: string, done: number): Partial<AppData> {
  const rung = state.pillars[id]?.rungs.find((r) => r.id === rungId);
  const total = rung ? partsTotal(state, rung) : null;
  if (!rung || !total) return {};
  const n = clamp(Math.round(done), 0, total);
  const complete = n === total;
  const now = new Date().toISOString();
  const today = todayISO();
  const book = rung.bookId ? state.books.find((b) => b.id === rung.bookId) : undefined;

  const books = book
    ? state.books.map((b) =>
        b.id !== book.id
          ? b
          : {
              ...b,
              currentChapter: n,
              status: complete
                ? ("finished" as const)
                : b.status === "finished" || (b.status === "want" && n > 0)
                  ? ("reading" as const)
                  : b.status,
              startedAt: b.startedAt ?? (n > 0 ? today : null),
              finishedAt: complete ? (b.finishedAt ?? today) : null,
            },
      )
    : state.books;

  // Every step reading the same book moves with it.
  const affects = (r: Rung) => r.id === rungId || (book != null && r.bookId === book.id);
  const pillars = mapPillars(state.pillars, (p) =>
    p.rungs.some(affects)
      ? {
          ...p,
          rungs: p.rungs.map((r) =>
            affects(r)
              ? {
                  ...r,
                  chaptersDone: book ? r.chaptersDone : n,
                  startedAt: r.startedAt ?? (n > 0 ? now : null),
                  doneAt: complete ? (r.doneAt ?? now) : null,
                }
              : r,
          ),
        }
      : p,
  );
  return { books, pillars };
}

function startedPatch(state: AppState, id: PillarId, rungId: string, started: boolean): Partial<AppData> {
  const rung = state.pillars[id]?.rungs.find((r) => r.id === rungId);
  if (!rung) return {};
  const book = rung.bookId ? state.books.find((b) => b.id === rung.bookId) : undefined;
  const books = !book
    ? state.books
    : state.books.map((b) => {
        if (b.id !== book.id) return b;
        if (started && b.status === "want") return { ...b, status: "reading" as const, startedAt: b.startedAt ?? todayISO() };
        if (!started && b.status === "reading" && b.currentChapter === 0 && b.entries.length === 0) {
          return { ...b, status: "want" as const, startedAt: null };
        }
        return b;
      });
  const pillars =
    patchRung(state, id, rungId, (r) => ({
      ...r,
      startedAt: started ? (r.startedAt ?? new Date().toISOString()) : null,
    })).pillars ?? state.pillars;
  return { books, pillars };
}

/** Only the last few months of schedule ticks are worth keeping. */
function pruneDone(done: Record<string, string[]>, keepDays = 90): Record<string, string[]> {
  const cutoff = todayISO(new Date(Date.now() - keepDays * 86_400_000));
  return Object.fromEntries(Object.entries(done).filter(([date, ids]) => date >= cutoff && ids.length > 0));
}

export const useStore = create<AppState>()(
  persist(
    (set) => ({
      ...createInitialData(),

      addPillar: (info) => {
        const id = `p-${uid().slice(0, 8)}`;
        set((s) => ({
          pillars: {
            ...s.pillars,
            [id]: { id, icon: DEFAULT_ICON, ...info, custom: true, bookId: null, rungs: [], resources: [], notes: "" },
          },
          pillarOrder: [...s.pillarOrder, id],
        }));
        return id;
      },
      updatePillar: (id, patch) => set((s) => patchPillar(s, id, (p) => ({ ...p, ...patch }))),
      setPillarFocus: (id, focus) => set((s) => patchPillar(s, id, (p) => ({ ...p, focus }))),
      removePillar: (id) =>
        set((s) => {
          if (!s.pillars[id]?.custom) return {};
          const { [id]: _removed, ...rest } = s.pillars;
          return {
            pillars: mapPillars(rest, (p) =>
              p.rungs.some((r) => r.related.includes(id))
                ? { ...p, rungs: p.rungs.map((r) => ({ ...r, related: r.related.filter((x) => x !== id) })) }
                : p,
            ),
            pillarOrder: s.pillarOrder.filter((x) => x !== id),
            books: s.books.map((b) => (b.pillarId === id ? { ...b, pillarId: null } : b)),
            schedule: s.schedule.map((b) => (b.pillarId === id ? { ...b, pillarId: null } : b)),
          };
        }),

      setPillarNotes: (id, notes) => set((s) => patchPillar(s, id, (p) => ({ ...p, notes }))),
      setPillarBook: (id, bookId) => set((s) => patchPillar(s, id, (p) => ({ ...p, bookId }))),
      addResource: (id, label, url) =>
        set((s) => patchPillar(s, id, (p) => ({ ...p, resources: [...p.resources, { id: uid(), label, url }] }))),
      updateResource: (id, resourceId, patch) =>
        set((s) =>
          patchPillar(s, id, (p) => ({
            ...p,
            resources: p.resources.map((r) => (r.id === resourceId ? { ...r, ...patch } : r)),
          })),
        ),
      removeResource: (id, resourceId) =>
        set((s) => patchPillar(s, id, (p) => ({ ...p, resources: p.resources.filter((r) => r.id !== resourceId) }))),
      moveResource: (id, resourceId, delta) =>
        set((s) => patchPillar(s, id, (p) => ({ ...p, resources: moveItem(p.resources, resourceId, delta) }))),

      addRung: (id, rung) =>
        set((s) =>
          patchPillar(s, id, (p) => ({
            ...p,
            rungs: [
              ...p.rungs,
              {
                url: "",
                track: "",
                bookId: null,
                related: [],
                chapters: null,
                unit: "chapter",
                chapterTitles: [],
                ...rung,
                chaptersDone: 0,
                id: uid(),
                startedAt: null,
                doneAt: null,
              },
            ],
          })),
        ),
      updateRung: (id, rungId, patch) =>
        set((s) =>
          patchRung(s, id, rungId, (r) => {
            const next = { ...r, ...patch };
            if (next.chapters != null) next.chaptersDone = Math.min(next.chaptersDone, next.chapters);
            return next;
          }),
        ),
      removeRung: (id, rungId) =>
        set((s) => patchPillar(s, id, (p) => ({ ...p, rungs: p.rungs.filter((r) => r.id !== rungId) }))),
      moveRung: (id, rungId, delta) =>
        set((s) => patchPillar(s, id, (p) => ({ ...p, rungs: moveItem(p.rungs, rungId, delta, (a, b) => a.track === b.track) }))),
      renameTrack: (id, from, to) =>
        set((s) => {
          const name = to.trim();
          if (!from || !name || name === from) return {};
          return patchPillar(s, id, (p) => ({ ...p, rungs: p.rungs.map((r) => (r.track === from ? { ...r, track: name } : r)) }));
        }),
      mergeTrack: (id, track) =>
        set((s) =>
          track
            ? patchPillar(s, id, (p) => {
                const moved = p.rungs.filter((r) => r.track === track).map((r) => ({ ...r, track: "" }));
                const rest = p.rungs.filter((r) => r.track !== track);
                const at = rest.findLastIndex((r) => r.track === "") + 1;
                return { ...p, rungs: [...rest.slice(0, at), ...moved, ...rest.slice(at)] };
              })
            : {},
        ),
      toggleRungDone: (id, rungId) =>
        set((s) => {
          const rung = s.pillars[id]?.rungs.find((r) => r.id === rungId);
          if (!rung) return {};
          // A step with parts is complete exactly when all its parts are.
          const total = partsTotal(s, rung);
          if (total) return progressPatch(s, id, rungId, rung.doneAt ? total - 1 : total);
          const now = new Date().toISOString();
          return patchRung(s, id, rungId, (r) =>
            r.doneAt ? { ...r, doneAt: null } : { ...r, doneAt: now, startedAt: r.startedAt ?? now },
          );
        }),
      setRungProgress: (id, rungId, done) => set((s) => progressPatch(s, id, rungId, done)),
      toggleRungStarted: (id, rungId) =>
        set((s) => {
          const rung = s.pillars[id]?.rungs.find((r) => r.id === rungId);
          return rung ? startedPatch(s, id, rungId, !rung.startedAt) : {};
        }),
      setRungStarted: (id, rungId, started) => set((s) => startedPatch(s, id, rungId, started)),

      addBook: (book) => {
        const id = uid();
        set((s) => ({
          books: [
            {
              author: "",
              coverUrl: "",
              totalChapters: null,
              currentChapter: 0,
              status: "want",
              pillarId: null,
              startedAt: null,
              finishedAt: null,
              rating: null,
              ...book,
              id,
              entries: [],
              createdAt: new Date().toISOString(),
            },
            ...s.books,
          ],
        }));
        return id;
      },
      updateBook: (id, patch) =>
        set((s) =>
          withBookSync(
            s,
            s.books.map((b) => {
              if (b.id !== id) return b;
              const next = { ...b, ...patch };
              if (patch.status === "reading" && !next.startedAt) next.startedAt = todayISO();
              if (patch.status === "finished") {
                next.finishedAt = next.finishedAt ?? todayISO();
                if (next.totalChapters) next.currentChapter = next.totalChapters;
              }
              return next;
            }),
          ),
        ),
      removeBook: (id) =>
        set((s) => ({
          books: s.books.filter((b) => b.id !== id),
          pillars: mapPillars(s.pillars, (p) => ({
            ...p,
            bookId: p.bookId === id ? null : p.bookId,
            rungs: p.rungs.some((r) => r.bookId === id)
              ? p.rungs.map((r) => (r.bookId === id ? { ...r, bookId: null } : r))
              : p.rungs,
          })),
        })),
      logReading: (bookId, entry) =>
        set((s) =>
          withBookSync(
            s,
            s.books.map((b) => (b.id === bookId ? applyReading(b, { ...entry, id: uid() }) : b)),
          ),
        ),
      removeReadingEntry: (bookId, entryId) =>
        set((s) => ({
          books: s.books.map((b) => {
            if (b.id !== bookId) return b;
            const entries = b.entries.filter((e) => e.id !== entryId);
            const latest = entries.find((e) => e.chapter != null)?.chapter ?? 0;
            return { ...b, entries, currentChapter: latest };
          }),
        })),

      toggleChecklistItem: (id) =>
        set((s) => ({
          checklist: s.checklist.map((c) =>
            c.id === id ? { ...c, doneAt: c.doneAt ? null : new Date().toISOString() } : c,
          ),
        })),
      addChecklistItem: (list, group, label) =>
        set((s) => {
          const item = { id: uid(), list, group, label, doneAt: null };
          let lastIdx = -1;
          s.checklist.forEach((c, i) => {
            if (c.list === list && c.group === group) lastIdx = i;
          });
          const checklist = [...s.checklist];
          checklist.splice(lastIdx < 0 ? checklist.length : lastIdx + 1, 0, item);
          return { checklist };
        }),
      removeChecklistItem: (id) => set((s) => ({ checklist: s.checklist.filter((c) => c.id !== id) })),

      toggleTopic: (topic) =>
        set((s) => ({
          learntTopics: s.learntTopics.includes(topic)
            ? s.learntTopics.filter((t) => t !== topic)
            : [...s.learntTopics, topic],
        })),
      rateProblem: (problemId, rating, minutes) => {
        const id = uid();
        set((s) => ({
          attempts: [{ id, problemId, rating, at: new Date().toISOString(), ...(minutes ? { minutes } : {}) }, ...s.attempts],
        }));
        return id;
      },
      removeAttempt: (id) =>
        set((s) => ({
          attempts: s.attempts.filter((a) => a.id !== id),
          mistakes: s.mistakes.some((m) => m.attemptId === id)
            ? s.mistakes.map((m) => (m.attemptId === id ? { ...m, attemptId: null } : m))
            : s.mistakes,
        })),
      addMistake: (entry) => {
        const id = uid();
        set((s) => ({ mistakes: [{ ...entry, id, at: entry.at ?? new Date().toISOString() }, ...s.mistakes] }));
        return id;
      },
      updateMistake: (id, patch) =>
        set((s) => ({ mistakes: s.mistakes.map((m) => (m.id === id ? { ...m, ...patch } : m)) })),
      removeMistake: (id) => set((s) => ({ mistakes: s.mistakes.filter((m) => m.id !== id) })),
      addCustomProblem: (problem) => {
        const id = `custom-${uid()}`;
        set((s) => ({ customProblems: [...s.customProblems, { ...problem, id, custom: true }] }));
        return id;
      },
      removeCustomProblem: (id) =>
        set((s) => ({
          customProblems: s.customProblems.filter((p) => p.id !== id),
          attempts: s.attempts.filter((a) => a.problemId !== id),
          mistakes: s.mistakes.filter((m) => m.problemId !== id),
        })),

      addBlock: (block) => set((s) => ({ schedule: [...s.schedule, { ...block, id: uid() }] })),
      updateBlock: (id, patch) =>
        set((s) => ({ schedule: s.schedule.map((b) => (b.id === id ? { ...b, ...patch } : b)) })),
      removeBlock: (id) => set((s) => ({ schedule: s.schedule.filter((b) => b.id !== id) })),
      toggleBlockDone: (date, blockId) =>
        set((s) => {
          const ids = s.scheduleDone[date] ?? [];
          const next = ids.includes(blockId) ? ids.filter((x) => x !== blockId) : [...ids, blockId];
          return { scheduleDone: pruneDone({ ...s.scheduleDone, [date]: next }) };
        }),
      loadSampleSchedule: () =>
        set((s) => ({ schedule: [...s.schedule, ...SAMPLE_SCHEDULE.map((b) => ({ ...b, id: uid() }))] })),

      importData: (data) => set(() => ({ ...createInitialData(), ...migrateData(data) })),
      resetAll: () => set(() => createInitialData()),
    }),
    {
      name: "cs-tracker",
      version: 6,
      partialize: (s) => pickData(s),
      migrate: (persisted) => migrateData(persisted as LegacyData),
      merge: (persisted, current) => {
        if (!persisted || typeof persisted !== "object") return current;
        const p = persisted as Partial<AppData>;
        // Saved pillars win; the order lists only pillars that exist.
        const pillars = p.pillars ?? current.pillars;
        const order = (p.pillarOrder ?? current.pillarOrder).filter((id) => pillars[id]);
        return { ...current, ...p, pillars, pillarOrder: [...order, ...Object.keys(pillars).filter((id) => !order.includes(id))] };
      },
    },
  ),
);
