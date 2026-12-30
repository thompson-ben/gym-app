import { describe, expect, it } from "vitest";
import { expandName, parseNotes, readDateLine, readSets } from "@/lib/notes-import";

const NOW = new Date(2026, 11, 30, 18, 0);
const PICKED = new Date(2026, 11, 29);
const read = (text: string, unit: "kg" | "lb" = "kg") => parseNotes(text, unit, PICKED, NOW);
/** "60×8" for each set, warm-ups marked "w". */
const sets = (text: string, bodyweight = false) =>
  readSets(text, "kg", bodyweight)?.sets.map((s) => `${s.warmup ? "w" : ""}${s.weight ?? "bw"}×${s.reps ?? `${s.seconds}s`}`) ?? null;
const summary = (text: string) =>
  read(text).file.workouts.map((w) => ({
    day: `${w.startedAt.getDate()}/${w.startedAt.getMonth() + 1}/${w.startedAt.getFullYear()}`,
    name: w.name,
    entries: w.entries.map((e) => `${e.name}: ${e.sets.map((s) => `${s.warmup ? "w" : ""}${s.weight === null ? "bw" : Math.round(s.weight * 100) / 100}×${s.reps ?? `${s.seconds}s`}`).join(" ")}`),
  }));

describe("Notes import: sets", () => {
  it("reads weight × reps in its many spellings", () => {
    expect(sets("60x8, 60x8, 62.5x6")).toEqual(["60×8", "60×8", "62.5×6"]);
    expect(sets("60 x 8")).toEqual(["60×8"]);
    expect(sets("60kg × 8")).toEqual(["60×8"]);
    expect(sets("60 kg x 8 62.5 kg x 6")).toEqual(["60×8", "62.5×6"]);
    expect(sets("62,5x6")).toEqual(["62.5×6"]);
    expect(sets("8 @ 60")).toEqual(["60×8"]);
  });

  it("reads sets × reps when the weight is given once", () => {
    expect(sets("3x10 @ 22.5")).toEqual(["22.5×10", "22.5×10", "22.5×10"]);
    expect(sets("22.5kg 3x10")).toEqual(["22.5×10", "22.5×10", "22.5×10"]);
    expect(sets("3 sets of 10 at 40kg")).toEqual(["40×10", "40×10", "40×10"]);
    expect(sets("100 5x5")).toEqual(Array(5).fill("100×5"));
    expect(sets("60x8x3")).toEqual(["60×8", "60×8", "60×8"]);
  });

  it("reads a weight with a list of reps", () => {
    expect(sets("60kg 8, 8, 6")).toEqual(["60×8", "60×8", "60×6"]);
    expect(sets("60: 8/8/6")).toEqual(["60×8", "60×8", "60×6"]);
    expect(sets("60kg 8, 62.5kg 6")).toEqual(["60×8", "62.5×6"]);
    expect(sets("60 - 8 8 6")).toEqual(["60×8", "60×8", "60×6"]);
  });

  it("reads bodyweight, added weight and holds", () => {
    expect(sets("BW 12, 10, 9", true)).toEqual(["bw×12", "bw×10", "bw×9"]);
    expect(sets("12, 10, 9", true)).toEqual(["bw×12", "bw×10", "bw×9"]);
    expect(sets("3x8", true)).toEqual(["bw×8", "bw×8", "bw×8"]);
    expect(sets("+10 x 8", true)).toEqual(["10×8"]);
    expect(sets("60s, 45s")).toEqual(["bw×60s", "bw×45s"]);
    expect(sets("1:30")).toEqual(["bw×90s"]);
    expect(sets("2 min")).toEqual(["bw×120s"]);
  });

  it("treats a bare a×b as weight × reps for loaded exercises", () => {
    expect(sets("12x10")).toEqual(["12×10"]);
    expect(sets("3x10")).toEqual(["3×10"]);
  });

  it("marks warm-ups and keeps the words as a note", () => {
    expect(sets("w 40x10, 50x5")).toEqual(["w40×10", "w50×5"]);
    expect(sets("40x10(w), 60x8")).toEqual(["w40×10", "60×8"]);
    expect(readSets("60x8 felt heavy", "kg", false)?.note).toBe("Felt heavy");
    expect(readSets("felt good", "kg", false)).toBeNull();
  });

  it("converts pounds", () => {
    expect(readSets("135lb x 5", "kg", false)?.sets[0].weight).toBeCloseTo(61.235, 2);
    expect(readSets("135 x 5", "lb", false)?.sets[0].weight).toBeCloseTo(61.235, 2);
    expect(readSets("135 x 5", "lb", false)?.unitSeen).toBe(false);
    expect(readSets("60kg x 5", "lb", false)?.unitSeen).toBe(true);
  });
});

describe("Notes import: dates and names", () => {
  it("reads UK dates, choosing the latest past year when none is given", () => {
    const d = (s: string) => {
      const r = readDateLine(s, NOW);
      return r ? `${r.date.getDate()}/${r.date.getMonth() + 1}/${r.date.getFullYear()} ${r.rest}`.trim() : null;
    };
    expect(d("Mon 2 Dec")).toBe("2/12/2026");
    expect(d("Monday 2nd December - Push")).toBe("2/12/2026 push");
    expect(d("2 Dec 2025")).toBe("2/12/2025");
    expect(d("Dec 2")).toBe("2/12/2026");
    expect(d("2/12")).toBe("2/12/2026");
    expect(d("02/12/26 – Legs")).toBe("2/12/2026 legs");
    expect(d("2026-12-02")).toBe("2/12/2026");
    expect(d("5 Jan")).toBe("5/1/2026");
    expect(d("31/12")).toBe("31/12/2025");
    expect(d("Decline bench 20x10")).toBeNull();
    expect(d("8/8/6")).toBeNull();
    expect(d("31/2")).toBeNull();
  });

  it("expands shorthand", () => {
    expect(expandName("Incline DB press")).toBe("Incline dumbbell press");
    expect(expandName("OHP")).toBe("Overhead press");
    expect(expandName("RDL")).toBe("Romanian deadlift");
    expect(expandName("bench")).toBe("Bench press");
    expect(expandName("Lat pd")).toBe("Lat pulldown");
  });
});

describe("Notes import: whole logs", () => {
  it("reads a typical dated log, one line per exercise", () => {
    expect(
      summary(`Mon 2 Dec – Push
Bench 60x8, 60x8, 62.5x6
Incline DB 22.5kg 3x10
Dips BW 12, 10, 9

Thu 5 Dec - Pull
Deadlift: 140 x 5
Pull ups 3x8
Barbell row 60kg 10, 10, 8 felt strong`),
    ).toEqual([
      { day: "2/12/2026", name: "Push", entries: ["Bench press: 60×8 60×8 62.5×6", "Incline dumbbell: 22.5×10 22.5×10 22.5×10", "Dips: bw×12 bw×10 bw×9"] },
      { day: "5/12/2026", name: "Pull", entries: ["Deadlift: 140×5", "Pull ups: bw×8 bw×8 bw×8", "Barbell row: 60×10 60×10 60×8"] },
    ]);
  });

  it("reads exercises with their sets on the lines below", () => {
    expect(
      summary(`Leg day
28/11
Squat
- 60kg x 10 (w)
- 100 x 5
- 100 x 5
Leg press
1. 140x12
2. 160x10`),
    ).toEqual([{ day: "28/11/2026", name: "Leg day", entries: ["Squat: w60×10 100×5 100×5", "Leg press: 140×12 160×10"] }]);
  });

  it("gives undated workouts the picked date and keeps their order", () => {
    const r = read(`Push
Bench 60x8
Pull
Row 50x10`);
    expect(r.undated).toBe(2);
    expect(r.file.workouts.map((w) => [w.name, w.startedAt.getDate(), w.startedAt.getMinutes()])).toEqual([["Push", 29, 0], ["Pull", 29, 1]]);
    expect(new Set(r.file.workouts.map((w) => w.key)).size).toBe(2);
  });

  it("lists what it couldn't read and drops exercises without sets", () => {
    const r = read(`2 Dec
Slept badly, 5 hours
Bench 60x8
Stretching
PB next week!`);
    expect(r.unread).toEqual(["Slept badly, 5 hours", "Stretching", "PB next week!"]);
    expect(r.file.workouts[0].entries.map((e) => e.name)).toEqual(["Bench press"]);
  });

  it("is stable: the same paste gives the same workout keys", () => {
    const text = "2 Dec - Push\nBench 60x8\n2 Dec - Pull\nRow 50x10";
    expect(read(text).file.workouts.map((w) => w.key)).toEqual(read(text).file.workouts.map((w) => w.key));
    expect(read(text).file.workouts.map((w) => w.key)).toEqual(["2026-12-2|Push|0", "2026-12-2|Pull|1"]);
  });

  it("notices when no weights carry a unit", () => {
    expect(read("Bench 60x8").file.unitInFile).toBe(false);
    expect(read("Bench 60kg x 8").file.unitInFile).toBe(true);
  });

  it("reads a mix of real-world styles", () => {
    expect(summary(`🏋️ Upper A 14/12
• Bench press 3x5 80kg
• OHP 40 x 8, 40 x 7, 37.5 x 8
• Chin ups 8,7,6
• Plank 60s x3`)).toEqual([
      { day: "14/12/2026", name: "Upper A", entries: ["Bench press: 80×5 80×5 80×5", "Overhead press: 40×8 40×7 37.5×8", "Chin ups: bw×8 bw×7 bw×6", "Plank: bw×60s bw×60s bw×60s"] },
    ]);
    expect(summary(`Tuesday 17th Dec
Bench
w 40x10
60x8
62.5x6 (failed last rep)
Cable fly 15 x 12/12/10
Tricep pushdown 25kg - 12, 12, 11`)).toEqual([
      { day: "17/12/2026", name: "Workout", entries: ["Bench press: w40×10 60×8 62.5×6", "Cable fly: 15×12 15×12 15×10", "Tricep pushdown: 25×12 25×12 25×11"] },
    ]);
    expect(summary(`Week 3 Day 1
Squats 100kg 5x5 ✅
RDLs 80 x 10 x 3
Calf raises 3x15 @ 60`)[0]).toEqual({ day: "29/12/2026", name: "Week 3 Day 1", entries: ["Squat: 100×5 100×5 100×5 100×5 100×5", "Romanian deadlift: 80×10 80×10 80×10", "Calf raises: 60×15 60×15 60×15"] });
    expect(summary(`18/12/2026 Pull
Seated row: 50kg x 12, 55kg x 10
DB curl 12.5 x 10, 10, 8`)[0].entries).toEqual(["Seated row: 50×12 55×10", "Dumbbell curl: 12.5×10 12.5×10 12.5×8"]);
    const r = read("Legs - 22/12\nsquat 225 x 5\nleg press 4 plates x 10");
    expect(r.unread).toEqual(["leg press 4 plates x 10"]);
    expect(r.file.unitInFile).toBe(false);
  });
});
