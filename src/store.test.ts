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

/** Shape of a v2 save: manual pillar status, no interview pillar, no checklist lists. */
function v2Data() {
  const data = createInitialData();
  const { interview: _i, ...pillars } = data.pillars;
  return {
    pillars: Object.fromEntries(
      Object.entries(pillars).map(([id, p]) => {
        const { rungs: _r, ...rest } = p;
        return [id, { ...rest, status: id === "math" ? "done" : "not-started" }];
      }),
    ),
    books: data.books.filter((b) => b.id !== "book-interview"),
    checklist: data.checklist.filter((c) => c.list === "dsa").map(({ list: _l, ...c }) => c),
    customProblems: [],
    attempts: [],
    learntTopics: [],
  } as unknown as AppData;
}

describe("migrateData (roadmap → skills)", () => {
  it("seeds ladders, keeps done pillars done and adds the interview pillar", () => {
    const out = migrateData(v2Data());
    expect(out.pillars.math!.rungs.length).toBeGreaterThan(0);
    expect(out.pillars.math!.rungs.every((r) => r.doneAt)).toBe(true);
    expect(out.pillars.os!.rungs.some((r) => r.doneAt)).toBe(false);
    expect(out.pillars.os).not.toHaveProperty("status");
    expect(out.pillars.interview!.rungs.some((r) => r.track === "Behavioural")).toBe(true);
    expect(out.books.some((b) => b.id === "book-interview")).toBe(true);
    expect(out.checklist.some((c) => c.list === "system-design")).toBe(true);
    expect(out.checklist.filter((c) => c.list === "dsa").length).toBeGreaterThan(0);
    expect(out.stories).toEqual([]);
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

  it("gives older saves and backups an empty log", () => {
    const { mistakes: _m, ...old } = createInitialData();
    expect(migrateData(old as AppData).mistakes).toEqual([]);
  });
});
