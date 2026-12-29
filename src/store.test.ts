import { beforeEach, describe, expect, it } from "vitest";
import { createInitialData, migrateData, useStore, type AppData } from "./store";

describe("migrateData (pages → chapters)", () => {
  it("converts seeded books proportionally and drops page fields", () => {
    const data = createInitialData();
    const legacy = {
      ...data,
      books: data.books.map((b) => {
        const { totalChapters: _t, currentChapter: _c, ...rest } = b;
        return b.id === "book-os"
          ? { ...rest, totalPages: 714, currentPage: 357, entries: [{ id: "e1", date: "2026-01-01", page: 357, minutes: 30, note: "" }] }
          : { ...rest, totalPages: 100, currentPage: 0 };
      }),
    } as unknown as AppData;

    const os = migrateData(legacy).books.find((b) => b.id === "book-os")!;
    expect(os.totalChapters).toBe(50);
    expect(os.currentChapter).toBe(25);
    expect(os).not.toHaveProperty("totalPages");
    expect(os.entries[0]).toMatchObject({ chapter: null, minutes: 30 });
    expect(os.entries[0]).not.toHaveProperty("page");
  });

  it("leaves already-migrated data alone", () => {
    const data = createInitialData();
    expect(migrateData(data)).toEqual(data);
  });
});

/** Shape of a v2 save: manual pillar status, no checklist lists. */
function v2Data() {
  const data = createInitialData();
  return {
    pillars: Object.fromEntries(
      Object.entries(data.pillars).map(([id, p]) => {
        const { rungs: _r, ...rest } = p;
        return [id, { ...rest, status: id === "math" ? "done" : "not-started" }];
      }),
    ),
    books: data.books,
    checklist: data.checklist.map(({ list: _l, ...c }) => c),
    customProblems: [],
    attempts: [],
    learntTopics: [],
  } as unknown as AppData;
}

describe("migrateData (roadmap → skills)", () => {
  it("seeds ladders and keeps done pillars done", () => {
    const out = migrateData(v2Data());
    expect(out.pillars.math!.rungs.length).toBeGreaterThan(0);
    expect(out.pillars.math!.rungs.every((r) => r.doneAt)).toBe(true);
    expect(out.pillars.os!.rungs.some((r) => r.doneAt)).toBe(false);
    expect(out.pillars.os).not.toHaveProperty("status");
    expect(out.pillars.algorithms!.rungs.some((r) => r.track === "LeetCode")).toBe(true);
    expect(out.checklist.filter((c) => c.list === "dsa").length).toBeGreaterThan(0);
    expect(out.schedule).toEqual([]);
  });

  it("is idempotent", () => {
    const once = migrateData(v2Data());
    expect(migrateData(once)).toEqual(once);
  });
});

describe("book ↔ rung sync", () => {
  beforeEach(() => useStore.getState().resetAll());

  it("ticks rungs linked to a book when the book is finished", () => {
    const { logReading } = useStore.getState();
    const rung = () => useStore.getState().pillars.os!.rungs.find((r) => r.bookId === "book-os")!;
    expect(rung().doneAt).toBeNull();
    logReading("book-os", { date: "2026-10-01", chapter: 10, minutes: null, note: "" });
    expect(rung().doneAt).toBeNull();
    logReading("book-os", { date: "2026-10-02", chapter: 50, minutes: null, note: "" });
    expect(rung().doneAt).not.toBeNull();
  });

  it("unlinks rungs when their book is deleted", () => {
    useStore.getState().removeBook("book-os");
    expect(useStore.getState().pillars.os!.rungs.some((r) => r.bookId === "book-os")).toBe(false);
  });
});

describe("roadmap progress", () => {
  beforeEach(() => useStore.getState().resetAll());
  const rung = (label: string) => useStore.getState().pillars.programming!.rungs.find((r) => r.label === label)!;

  it("tracks parts on a step without a book", () => {
    const { setRungProgress, toggleRungDone } = useStore.getState();
    const id = rung("Boot.dev — Memory Management in C").id;
    setRungProgress("programming", id, 4);
    expect(rung("Boot.dev — Memory Management in C")).toMatchObject({ chaptersDone: 4, doneAt: null });
    toggleRungDone("programming", id);
    expect(rung("Boot.dev — Memory Management in C").chaptersDone).toBe(11);
    expect(rung("Boot.dev — Memory Management in C").doneAt).not.toBeNull();
    toggleRungDone("programming", id);
    expect(rung("Boot.dev — Memory Management in C")).toMatchObject({ chaptersDone: 10, doneAt: null });
  });

  it("moves a linked book along with the step", () => {
    const { setRungProgress } = useStore.getState();
    const book = () => useStore.getState().books.find((b) => b.id === "book-rust")!;
    setRungProgress("programming", rung("The Rust book").id, 3);
    expect(book()).toMatchObject({ currentChapter: 3, status: "reading" });
    setRungProgress("programming", rung("The Rust book").id, 21);
    expect(book().status).toBe("finished");
    expect(rung("The Rust book").doneAt).not.toBeNull();
    setRungProgress("programming", rung("The Rust book").id, 20);
    expect(book()).toMatchObject({ currentChapter: 20, status: "reading", finishedAt: null });
    expect(rung("The Rust book").doneAt).toBeNull();
  });
});

describe("starting resources", () => {
  beforeEach(() => useStore.getState().resetAll());

  it("lets several resources in a pillar run at once", () => {
    const { setRungStarted } = useStore.getState();
    const rungs = () => useStore.getState().pillars.programming!.rungs;
    setRungStarted("programming", rungs()[1]!.id, true);
    setRungStarted("programming", rungs()[2]!.id, true);
    expect(rungs().filter((r) => r.startedAt).length).toBe(3);
  });

  it("moves a linked book onto and off the reading shelf", () => {
    const { setRungStarted } = useStore.getState();
    const knr = () => useStore.getState().pillars.programming!.rungs.find((r) => r.bookId === "book-knr")!;
    const book = () => useStore.getState().books.find((b) => b.id === "book-knr")!;
    setRungStarted("programming", knr().id, true);
    expect(book().status).toBe("reading");
    setRungStarted("programming", knr().id, false);
    expect(book().status).toBe("want");
    expect(knr().startedAt).toBeNull();
  });
});

describe("migrateData (steps → chapters)", () => {
  it("matches v3 steps to their seeds by old label and adds books they now need", () => {
    const data = createInitialData();
    const v3 = {
      ...data,
      books: data.books.filter((b) => b.id !== "book-rust" && b.id !== "book-knr"),
      pillars: {
        ...data.pillars,
        programming: {
          ...data.pillars.programming,
          rungs: [
            { id: "a", label: "Finish the Rust book", url: "https://doc.rust-lang.org/book/", track: "", bookId: null, related: [], startedAt: "x", doneAt: null },
            { id: "b", label: "Boot.dev — Learn Memory Management in C", url: "", track: "", bookId: null, related: [], startedAt: null, doneAt: "y" },
            { id: "c", label: "My own thing", url: "", track: "", bookId: null, related: [], startedAt: null, doneAt: null },
          ],
        },
      },
    } as unknown as AppData;

    const out = migrateData(v3);
    const [rust, bootdev, own] = out.pillars.programming!.rungs;
    expect(rust).toMatchObject({ id: "a", label: "The Rust book", bookId: "book-rust", startedAt: "x" });
    expect(bootdev).toMatchObject({ chapters: 11, chaptersDone: 11, unit: "chapter" });
    expect(own).toMatchObject({ label: "My own thing", chapters: null, chaptersDone: 0 });
    expect(out.books.find((b) => b.id === "book-rust")?.chapterTitles?.[3]).toBe("Understanding Ownership");
    expect(migrateData(out)).toEqual(out);
  });
});

describe("pillars", () => {
  beforeEach(() => useStore.getState().resetAll());

  it("adds a pillar at the end and renames it", () => {
    const { addPillar, updatePillar } = useStore.getState();
    const id = addPillar({ title: "Computer Graphics", short: "Graphics", why: "" });
    let s = useStore.getState();
    expect(s.pillarOrder.at(-1)).toBe(id);
    expect(s.pillars[id]).toMatchObject({ title: "Computer Graphics", short: "Graphics", custom: true, rungs: [] });
    updatePillar(id, { title: "Graphics Programming" });
    s = useStore.getState();
    expect(s.pillars[id]!.title).toBe("Graphics Programming");
  });

  it("renames a seeded pillar", () => {
    useStore.getState().updatePillar("os", { title: "Operating Systems & Kernels", short: "Kernels" });
    expect(useStore.getState().pillars.os).toMatchObject({ title: "Operating Systems & Kernels", short: "Kernels" });
  });

  it("marks pillars as in progress without touching their order", () => {
    const before = useStore.getState().pillarOrder;
    useStore.getState().setPillarFocus("os", true);
    expect(useStore.getState().pillars.os!.focus).toBe(true);
    expect(useStore.getState().pillarOrder).toEqual(before);
    useStore.getState().setPillarFocus("nope", true);
    expect(useStore.getState().pillars.nope).toBeUndefined();
    useStore.getState().setPillarFocus("os", false);
    expect(useStore.getState().pillars.os!.focus).toBe(false);
  });

  it("deletes only pillars you added, and cleans up references to them", () => {
    const { addPillar, removePillar, updateRung, addBlock, updateBook } = useStore.getState();
    removePillar("os");
    expect(useStore.getState().pillars.os).toBeDefined();

    const id = addPillar({ title: "Graphics", short: "Graphics", why: "" });
    const rung = useStore.getState().pillars.programming!.rungs[0]!;
    updateRung("programming", rung.id, { related: [id, "architecture"] });
    addBlock({ start: "09:00", end: "10:00", label: "Shaders", pillarId: id, days: [1] });
    updateBook("book-rust", { pillarId: id });

    removePillar(id);
    const s = useStore.getState();
    expect(s.pillars[id]).toBeUndefined();
    expect(s.pillarOrder).not.toContain(id);
    expect(s.pillars.programming!.rungs[0]!.related).toEqual(["architecture"]);
    expect(s.schedule[0]!.pillarId).toBeNull();
    expect(s.books.find((b) => b.id === "book-rust")!.pillarId).toBeNull();
  });
});

describe("migrateData (names on pillars)", () => {
  it("fills in names from the seeds, keeps added pillars and builds the order", () => {
    const data = createInitialData();
    const v4 = {
      ...data,
      pillars: {
        ...Object.fromEntries(
          Object.entries(data.pillars).map(([id, p]) => {
            const { title: _t, short: _s, why: _w, ...rest } = p;
            return [id, rest];
          }),
        ),
        "p-1234": { id: "p-1234", title: "Graphics", short: "Graphics", why: "", custom: true, bookId: null, rungs: [], resources: [], notes: "" },
      },
    } as unknown as AppData;
    delete (v4 as Partial<AppData>).pillarOrder;

    const out = migrateData(v4);
    expect(out.pillars.os).toMatchObject({ title: "Operating Systems", short: "Operating Systems" });
    expect(out.pillars["p-1234"]!.title).toBe("Graphics");
    expect(out.pillarOrder[0]).toBe("programming");
    expect(out.pillarOrder.at(-1)).toBe("p-1234");
    expect(migrateData(out)).toEqual(out);
  });
});

describe("mistake log", () => {
  beforeEach(() => useStore.getState().resetAll());

  it("keeps your note when its attempt is deleted, and drops notes with a deleted problem", () => {
    const s = useStore.getState();
    s.addCustomProblem({ title: "Mine", url: "https://leetcode.com/problems/mine/", topic: "graphs", difficulty: "Medium" });
    const custom = useStore.getState().customProblems[0]!.id;
    const attemptId = s.rateProblem("two-sum", "failed");
    s.addMistake({ problemId: "two-sum", attemptId, outcome: "solution", tags: ["pattern"], note: "", insight: "hash map of complements" });
    s.addMistake({ problemId: custom, attemptId: null, outcome: null, tags: ["edge-case"], note: "", insight: "" });

    s.removeAttempt(attemptId);
    expect(useStore.getState().mistakes.find((m) => m.problemId === "two-sum")).toMatchObject({
      attemptId: null,
      insight: "hash map of complements",
    });

    s.removeCustomProblem(custom);
    expect(useStore.getState().mistakes.map((m) => m.problemId)).toEqual(["two-sum"]);
  });

  it("stores the time taken only when given", () => {
    const s = useStore.getState();
    const id = s.addCustomProblem({ title: "Timed", url: "https://leetcode.com/problems/timed/", topic: "graphs", difficulty: "Medium" });
    s.rateProblem(id, "good", 25);
    s.rateProblem(id, "easy", null);
    const [untimed, timed] = useStore.getState().attempts;
    expect(timed).toMatchObject({ problemId: id, minutes: 25 });
    expect(untimed).not.toHaveProperty("minutes");
  });

  it("gives older saves and backups an empty log", () => {
    const { mistakes: _m, ...old } = createInitialData();
    expect(migrateData(old as AppData).mistakes).toEqual([]);
  });
});

/** Shape of a v5 save: an interview pillar with a LeetCode track, stories and a system design checklist. */
function v5Data() {
  const data = createInitialData();
  const { rungs: algoRungs, icon: _icon, ...algorithms } = data.pillars.algorithms!;
  const neetcode = algoRungs.find((r) => r.track === "LeetCode")!;
  const rung = (label: string, track: string, extra = {}) => ({
    ...neetcode,
    id: label,
    label,
    track,
    url: "",
    chapters: null,
    chaptersDone: 0,
    unit: "chapter",
    chapterTitles: [],
    startedAt: null,
    ...extra,
  });
  return {
    ...data,
    pillars: {
      ...data.pillars,
      algorithms: { ...algorithms, rungs: algoRungs.filter((r) => r.track !== "LeetCode") },
      interview: {
        id: "interview",
        title: "Interviewing",
        short: "Interviewing",
        why: "",
        bookId: "book-interview",
        notes: "",
        resources: [],
        rungs: [
          { ...neetcode, chaptersDone: 4, startedAt: "2026-11-01T00:00:00.000Z", related: ["algorithms"] },
          rung("Timed mock coding interview", "LeetCode"),
          rung("Mock behavioural interview", "Behavioural"),
        ],
      },
      distributed: {
        ...data.pillars.distributed!,
        rungs: data.pillars.distributed!.rungs.map((r) => ({ ...r, related: [...r.related, "interview"] })),
      },
    },
    pillarOrder: [...data.pillarOrder, "interview"],
    books: [
      ...data.books,
      { ...data.books[0]!, id: "book-interview", title: "System Design Interview", pillarId: "interview" },
    ],
    checklist: [...data.checklist, { id: "sd1", list: "system-design", group: "Classic designs", label: "URL shortener", doneAt: null }],
    stories: [{ id: "s1", title: "A story", themes: [], notes: "", practisedAt: null, createdAt: "" }],
    schedule: [
      { id: "b1", start: "12:30", end: "13:00", label: "One LeetCode problem", pillarId: "interview", days: [1] },
      { id: "b2", start: "09:00", end: "11:00", label: "System design practice", pillarId: "interview", days: [6] },
    ],
  } as unknown as AppData;
}

describe("migrateData (interview pillar → LeetCode track)", () => {
  it("moves the LeetCode track into Algorithms with its progress and drops the rest", () => {
    const out = migrateData(v5Data());
    expect(out.pillars).not.toHaveProperty("interview");
    expect(out.pillarOrder).not.toContain("interview");

    const leetcode = out.pillars.algorithms!.rungs.filter((r) => r.track === "LeetCode");
    expect(leetcode.map((r) => r.label)).toEqual(["NeetCode 150", "Timed mock coding interview"]);
    expect(leetcode[0]).toMatchObject({ chaptersDone: 4, startedAt: "2026-11-01T00:00:00.000Z", related: [] });
    expect(out.pillars.distributed!.rungs.every((r) => !r.related.includes("interview"))).toBe(true);

    expect(out.books.some((b) => b.id === "book-interview")).toBe(false);
    expect(out.checklist.every((c) => c.list === "dsa")).toBe(true);
    expect(out).not.toHaveProperty("stories");
    expect(out.schedule.map((b) => b.pillarId)).toEqual(["algorithms", null]);
    expect(out.pillars.algorithms!.icon).toBe("tree");
  });

  it("keeps the interview book if you’ve started it, unfiled", () => {
    const data = v5Data();
    data.books = data.books.map((b) => (b.id === "book-interview" ? { ...b, status: "reading", currentChapter: 3 } : b));
    const book = migrateData(data).books.find((b) => b.id === "book-interview");
    expect(book).toMatchObject({ pillarId: null, currentChapter: 3 });
  });

  it("is idempotent", () => {
    const once = migrateData(v5Data());
    expect(migrateData(once)).toEqual(once);
  });
});

describe("tracks", () => {
  beforeEach(() => useStore.setState(createInitialData()));
  const rungs = () => useStore.getState().pillars.algorithms!.rungs;

  it("renames a track across all its resources", () => {
    useStore.getState().renameTrack("algorithms", "LeetCode", "Practice");
    expect(rungs().some((r) => r.track === "LeetCode")).toBe(false);
    expect(rungs().filter((r) => r.track === "Practice").map((r) => r.label)).toEqual(["NeetCode 150"]);
  });

  it("ignores blank names", () => {
    const before = rungs();
    useStore.getState().renameTrack("algorithms", "LeetCode", "  ");
    expect(rungs()).toBe(before);
  });

  it("makes a track sequential, after the main resources", () => {
    const { addRung, mergeTrack } = useStore.getState();
    addRung("algorithms", { label: "Grind 75", track: "LeetCode" });
    addRung("algorithms", { label: "CLRS" });
    mergeTrack("algorithms", "LeetCode");
    const labels = rungs().map((r) => r.label);
    expect(rungs().every((r) => r.track === "")).toBe(true);
    expect(labels.slice(-3)).toEqual(["CLRS", "NeetCode 150", "Grind 75"]);
  });
});
