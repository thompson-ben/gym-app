/**
 * Workouts pasted from the Notes app (or anywhere else they were typed): read forgivingly into
 * the same shape as a Strong or Hevy export, then planned and imported the same way (import.ts).
 *
 * Everyone writes their log differently, so the reader is generous about the format and careful
 * about the result. Anything it can't read is listed back to the member, line by line, and
 * nothing is saved until they've seen what was understood.
 *
 * Understood:
 * - A date line starts a workout: "Mon 2 Dec", "2 Dec 2026", "2nd December", "Dec 2", "2/12",
 *   "02/12/26", "2026-12-02" (day before month), optionally followed by a name ("2 Dec – Push").
 *   Without a year, the most recent such date that isn't in the future.
 * - A name line on its own ("Push", "Leg day", "Upper A") names the workout, or starts the next
 *   one when the current one already has exercises.
 * - An exercise is a name, with sets on the same line or on the lines below it:
 *   60x8 · 60 x 8, 62.5 x 6 · 60kg × 8 · 3x10 @ 22.5 · 22.5kg 3x10 · 3 sets of 10 at 40kg ·
 *   60x8x3 (3 sets) · 60kg 8, 8, 6 · 60: 8/8/6 · 8 @ 60 · BW 12, 10, 9 · 12, 10, 9 ·
 *   +10 x 8 (added weight) · 60s · 1:30 · 2 min · "w"/"warm-up" marks warm-up sets.
 * - Without a weight anywhere, "3x10" is 3 sets of 10 for bodyweight exercises (pull-ups,
 *   dips…) and weight × reps for everything else ("Curl 12x10" is 12 kg × 10).
 * - Words after the sets ("felt heavy", "PB!") become the exercise's note.
 * Pure and unit-tested.
 */

import { KG_PER_LB, type WeightUnit } from "./units";
import type { ParsedFile, RawEntry, RawWorkout } from "./import";

type RawSet = RawEntry["sets"][number];

export type NotesResult = {
  file: ParsedFile;
  /** Lines with text that couldn't be read as a date, a name or sets. */
  unread: string[];
  /** Workouts with no date line above them: they're given the date the member picks. */
  undated: number;
};

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = "(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?";
const WEEKDAY = "(?:mon|tue|tues|wed|weds|thu|thur|thurs|fri|sat|sun)[a-z]*\\.?,?";
const SEP = /^[\s\-–—:|,.()[\]]+|[\s\-–—:|,([\]]+$/g;

/** Exercises usually done without a weight: "3x10" means sets × reps for these. */
const BODYWEIGHT = /pull.?ups?|chin.?ups?|push.?ups?|press.?ups?|\bdips?\b|sit.?ups?|crunch|plank|burpee|\blunges?\b|leg raise|knee raise|hanging|muscle.?ups?|inverted row|air squat|bodyweight|\bbw\b/;

/** "Mon", "Push", "Leg day", "Upper A", "Day 2", "Chest & back": names of a workout, not an exercise. */
const TITLE =
  /^(?:(?:push|pull|legs?|upper|lower|full ?body|arms|chest|back|shoulders|glutes|core|abs|cardio)(?:\s*(?:&|and|\/|\+)\s*(?:push|pull|legs?|upper|lower|arms|chest|back|shoulders|bis|tris|biceps|triceps|glutes|core|abs))*(?:\s+(?:day|session|workout|[a-d1-9]))?|(?:(?:day|workout|session|week)\s*[a-z0-9]{1,3}\s*)+|gym|workout|session|training|(?:mon|tues|wednes|thurs|fri|satur|sun)day)$/i;

/** Common shorthand, expanded so it matches the catalogue (and reads well if it's new). */
const SHORTHAND: [RegExp, string][] = [
  [/\bdb\b/g, "dumbbell"],
  [/\bdbs\b/g, "dumbbell"],
  [/\bbb\b/g, "barbell"],
  [/\bkb\b/g, "kettlebell"],
  [/\bohp\b/g, "overhead press"],
  [/\brdls?\b/g, "romanian deadlift"],
  [/\bsldl\b/g, "stiff-leg deadlift"],
  [/\bincl?\b\.?/g, "incline"],
  [/\bdecl?\b\.?/g, "decline"],
  [/\blat pd\b|\blat pull ?down\b|\bpulldowns?\b/g, "lat pulldown"],
  [/\bbss\b/g, "bulgarian split squat"],
  [/\bezb?\b/g, "ez bar"],
];

const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "Incline DB" → "Incline dumbbell"; "Bench" → "Bench press". */
export function expandName(raw: string): string {
  let n = raw.trim().replace(/\s+/g, " ").toLowerCase();
  for (const [re, to] of SHORTHAND) n = n.replace(re, to);
  if (n === "bench" || n === "flat bench") n = "bench press";
  if (n === "squats") n = "squat";
  return titleCase(n.trim());
}

/** The date a line starts with, and the rest of the line (the workout's name, if any). */
export function readDateLine(line: string, now: Date): { date: Date; rest: string; loose?: boolean } | null {
  const l = line.trim().toLowerCase();
  const done = (y: number | null, m: number, d: number, rest: string) => {
    if (m < 0 || m > 11 || d < 1 || d > 31) return null;
    let year = y === null ? now.getFullYear() : y < 100 ? 2000 + y : y;
    let date = new Date(year, m, d, 12);
    if (date.getMonth() !== m) return null;
    // No year: the most recent such date that isn't in the future.
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
    if (y === null && date.getTime() > endOfToday.getTime()) date = new Date(--year, m, d, 12);
    const cleaned = rest.replace(SEP, "").trim();
    // Digits left over mean this is a set line that happens to start like a date ("2/12 8 reps").
    if (/\d/.test(cleaned) && !/^(?:day|week|workout|session)\s*\d{1,2}$/i.test(cleaned) && !TITLE.test(cleaned)) return null;
    return { date, rest: cleaned };
  };
  let m = l.match(/^(\d{4})-(\d{1,2})-(\d{1,2})\b(.*)$/);
  if (m) return done(+m[1], +m[2] - 1, +m[3], m[4]);
  m = l.match(new RegExp(`^(?:${WEEKDAY}\\s*)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}(?:,?\\s+(\\d{4}|\\d{2})(?!\\d))?(.*)$`));
  if (m) return done(m[3] ? +m[3] : null, MONTHS.indexOf(m[2].slice(0, 3)), +m[1], m[4]);
  m = l.match(new RegExp(`^(?:${WEEKDAY}\\s*)?${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?(?!\\d)(.*)$`));
  if (m) return done(m[3] ? +m[3] : null, MONTHS.indexOf(m[1].slice(0, 3)), +m[2], m[4]);
  m = l.match(new RegExp(`^(${WEEKDAY}\\s*)?(\\d{1,2})[/.](\\d{1,2})(?:[/.](\\d{4}|\\d{2}))?(?![\\d.x×])(.*)$`));
  if (m) {
    const r = done(m[4] ? +m[4] : null, +m[3] - 1, +m[2], m[5]);
    // "10/8" alone could be reps: the caller decides from context.
    return r && !m[1] && !m[4] ? { ...r, loose: true } : r;
  }
  return null;
}

const NUM = "(\\d+(?:[.,]\\d+)?)";
const toNum = (s: string) => Number(s.replace(",", "."));

/**
 * The sets in the part of a line after the exercise name, or null if it holds none. `bodyweight`:
 * the exercise is usually unloaded, so "3x10" means 3 sets of 10.
 */
export function readSets(text: string, unit: WeightUnit, bodyweight: boolean): { sets: RawSet[]; note: string | null; unitSeen: boolean } | null {
  let s = ` ${text.toLowerCase()} `
    .replace(/[×*]/g, "x")
    .replace(/(\d)\s*(?:kgs?|kilos?)\b/g, "$1kg")
    .replace(/(\d)\s*(?:lbs?|pounds?)\b/g, "$1lb")
    .replace(/(\d)\s*reps?\b/g, "$1")
    .replace(/(\d+)\s+sets?\s+(?:of\s+)?(\d+)/g, "$1x$2")
    .replace(/\s+(?:at|@)\s+/g, " @")
    .replace(/@\s+/g, "@");
  const unitSeen = /\d(kg|lb)\b/.test(s);
  const kg = (n: number, u?: string) => ((u ?? unit) === "lb" ? n * KG_PER_LB : n);
  const warmLine = /^\s*(?:w|wu|warm.?ups?)\b[\s:]*/.test(s);
  if (warmLine) s = s.replace(/^\s*(?:w|wu|warm.?ups?)\b[\s:]*/, " ");

  // A weight given once for the line: "22.5kg 3x10", "3x10 @22.5", "60: 8/8/6", "BW 12, 10".
  let lineWeight: number | null = null;
  let bw = /\bbw\b|bodyweight|body weight/.test(s);
  const at = s.match(new RegExp(`@\\+?${NUM}(kg|lb)?`));
  const unitWeight = s.match(new RegExp(`(?<![\\dx.])\\+?${NUM}(kg|lb)(?!\\s*x)`));
  if (at) lineWeight = kg(toNum(at[1]), at[2]);
  else if (unitWeight) lineWeight = kg(toNum(unitWeight[1]), unitWeight[2]);
  else {
    // "60: 8/8/6" or "100 5x5": a number before a colon or before sets × reps is the weight.
    const lead = s.match(new RegExp(`^\\s*\\+?${NUM}\\s*(?::(?!\\d{2}\\b)|-|–|\\s(?=\\s*\\d+\\s*x\\s*\\d))\\s*(?=\\d)`));
    if (lead) lineWeight = kg(toNum(lead[1]));
  }
  const used = at ?? unitWeight;
  let rest = used ? s.replace(used[0], " ") : s;
  if (!used && lineWeight !== null) rest = rest.replace(/^\s*\+?\d+(?:[.,]\d+)?\s*(?::|-|–)?/, " ");
  if (bw) rest = rest.replace(/\bbw\b|bodyweight|body weight/g, " ");

  const sets: RawSet[] = [];
  // Only bare numbers and words ("Slept badly, 5 hours") isn't a set line.
  let clear = lineWeight !== null || bw;
  // "15 x 12/12/10": reps after a weight × reps set are at that weight.
  let carry: number | null = null;
  const add = (weight: number | null, reps: number, warmup = warmLine) => {
    if (!Number.isFinite(reps) || reps <= 0) return;
    sets.push({ warmup, weight, reps, seconds: null });
    carry = weight;
  };
  const time = (seconds: number) => sets.push({ warmup: warmLine, weight: lineWeight, reps: null, seconds });

  // Comma decimals only before a unit or "x" ("62,5x6"); otherwise commas separate sets.
  rest = rest.replace(/(\d+),(\d)(?=\s*(?:kg|lb|x))/g, "$1.$2");
  const consumed: string[] = [];
  // Glue each set together ("60 x 8", "60kg x 8", "90 s"), then split on spaces and separators.
  rest = rest
    .replace(/(\d(?:kg|lb)?)\s*x\s*(?=\d)/g, "$1x")
    .replace(/(\d)\s+(s|secs?|seconds|m|mins?|minutes)\b/g, "$1$2")
    .replace(/\((w|wu|warm.?up)\)/g, "($1)")
    .replace(/(\S)\s+\((w|wu|warm.?up)\)/g, "$1($2)");
  const parts = rest.split(/[,;|/\s]+|\band\b/);
  for (const raw of parts) {
    const p = raw.trim();
    if (!p) continue;
    const warm = warmLine || /\((?:w|wu|warm.?up)\)$|\dw$/.test(p);
    const q = p.replace(/\((?:w|wu|warm.?up)\)$|(?<=\d)w$/, "").trim();
    let m: RegExpMatchArray | null;
    // a x b x c: weight × reps × sets (or sets × reps with the line's weight).
    if ((m = q.match(new RegExp(`^\\+?${NUM}(kg|lb)?\\s*x\\s*(\\d+)\\s*x\\s*(\\d+)\\b(.*)$`)))) {
      const n = Math.min(+m[4], 20);
      for (let i = 0; i < n; i++) add(kg(toNum(m[1]), m[2]), +m[3], warm);
      clear = true;
      consumed.push(m[5]);
    } else if ((m = q.match(new RegExp(`^\\+?${NUM}(kg|lb)?\\s*x\\s*(\\d+)\\b(.*)$`)))) {
      const a = toNum(m[1]);
      const b = +m[3];
      if (!m[2] && !q.startsWith("+") && (lineWeight !== null || bw || (bodyweight && Number.isInteger(a) && a <= 10))) {
        // "3x10" with the weight elsewhere, or a bodyweight exercise: sets × reps.
        for (let i = 0; i < Math.min(a, 20); i++) add(bw ? null : lineWeight, b, warm);
      } else add(kg(a, m[2]), b, warm);
      clear = true;
      consumed.push(m[4]);
    } else if ((m = q.match(/^x(\d{1,2})$/)) && sets.length) {
      // "60s x3", "100x5 x3": the set before, that many times in all.
      const last = sets[sets.length - 1];
      for (let i = 1; i < Math.min(+m[1], 20); i++) sets.push({ ...last });
    } else if ((m = q.match(/^(\d+):(\d{2})\b(.*)$/))) {
      time(+m[1] * 60 + +m[2]);
      clear = true;
      consumed.push(m[3]);
    } else if ((m = q.match(/^(\d+)\s*(?:s|sec|secs|seconds)\b(.*)$/))) {
      time(+m[1]);
      clear = true;
      consumed.push(m[2]);
    } else if ((m = q.match(/^(\d+(?:\.\d+)?)\s*(?:m|min|mins|minutes)\b(.*)$/))) {
      time(Math.round(toNum(m[1]) * 60));
      clear = true;
      consumed.push(m[2]);
    } else if ((m = q.match(new RegExp(`^\\+?${NUM}(kg|lb)$`))) || (m = q.match(/^\+?(\d+[.,]\d+)()$/))) {
      // A new weight part-way through the line ("60kg 8, 62.5kg 6"): for the reps after it.
      lineWeight = kg(toNum(m[1]), m[2] || undefined);
      bw = false;
      clear = true;
    } else if ((m = q.match(/^(\d+)\b(.*)$/))) {
      // A bare number: reps at the line's weight, the last set's weight, or bodyweight.
      add(bw ? null : (lineWeight ?? carry), +m[1], warm);
      consumed.push(m[2]);
    } else consumed.push(q);
  }
  if (!sets.length) return null;
  const note = consumed.join(" ").replace(/[\s\-–—:,.()✅✔✓]+/g, " ").trim();
  if (!clear && /[a-z]/.test(note)) return null;
  return { sets, note: note && /[a-z]/.test(note) ? titleCase(note) : null, unitSeen };
}

/** "Upper A 14/12", "Legs - 22/12": a workout's name, then its date. */
function trailingDate(line: string, now: Date): { date: Date; rest: string; loose?: boolean } | null {
  const words = line.split(" ");
  for (let i = 1; i < words.length; i++) {
    const name = words.slice(0, i).join(" ").replace(SEP, "");
    if (!name || /\d/.test(name)) return null;
    const r = readDateLine(words.slice(i).join(" "), now);
    if (r && !r.rest) return { date: r.date, rest: name };
  }
  return null;
}

/** Where a line's sets start: the first number that isn't part of the name ("T-bar row", "21s"). */
function splitNameAndSets(line: string): { name: string; sets: string } {
  const m = line.match(/(?:^|[\s:\-–—])(?=[+@]?\d|bw\b|bodyweight)/i);
  if (!m || m.index === undefined) return { name: line, sets: "" };
  return { name: line.slice(0, m.index).replace(SEP, "").trim(), sets: line.slice(m.index) };
}

const clean = (line: string) =>
  line
    .replace(/^\s*(?:[-•*·▪◦‣]|\d{1,2}[.)](?!\d)|\[[ x]?\]|[☐☑✓✔✅])\s*/i, "")
    .replace(/^[^\p{L}\p{N}+@]+/u, "")
    .replace(/\s+/g, " ")
    .trim();

/**
 * Reads pasted text into workouts. `undatedAt`: the date given to workouts with no date line
 * above them (the member picks it); weights without a unit are in `unit`.
 */
export function parseNotes(text: string, unit: WeightUnit, undatedAt: Date, now = new Date()): NotesResult {
  const workouts: RawWorkout[] = [];
  const unread: string[] = [];
  let unitSeen = false;
  let current: (RawWorkout & { dated: boolean }) | null = null;
  let entry: RawEntry | null = null;
  /** The line each exercise came from, to list back any that ended up with no sets. */
  const named = new Map<RawEntry, string>();

  const start = (date: Date | null, name: string | null) => {
    const at = date ?? new Date(undatedAt.getFullYear(), undatedAt.getMonth(), undatedAt.getDate(), 12);
    current = { key: "", name: name ? titleCase(name) : "Workout", startedAt: at, notes: null, entries: [], dated: date !== null };
    workouts.push(current);
    entry = null;
  };

  for (const rawLine of text.split(/\r?\n/)) {
    const line = clean(rawLine);
    if (!line || !/[a-z0-9]/i.test(line)) continue;

    const dated = readDateLine(line, now) ?? trailingDate(line, now);
    const waiting = entry !== null && (entry as RawEntry).sets.length === 0;
    if (dated && !(dated.loose && waiting)) {
      // A date under a name line that hasn't any exercises yet: the name belongs to this date.
      const w = current as (RawWorkout & { dated: boolean }) | null;
      if (w && !w.entries.length && !w.dated) {
        w.startedAt = dated.date;
        w.dated = true;
        if (dated.rest) w.name = titleCase(dated.rest);
      } else start(dated.date, dated.rest || null);
      continue;
    }
    if (TITLE.test(line.replace(SEP, ""))) {
      const w = current as (RawWorkout & { dated: boolean }) | null;
      if (w && !w.entries.length) w.name = titleCase(line.replace(SEP, ""));
      else start(null, line.replace(SEP, ""));
      continue;
    }

    const { name, sets: setText } = splitNameAndSets(line);
    if (name && /[a-z]/i.test(name) && !/^(?:w|wu|warm.?ups?)$/i.test(name)) {
      const fullName = expandName(name);
      const parsed = setText ? readSets(setText, unit, BODYWEIGHT.test(fullName.toLowerCase())) : null;
      if (setText && !parsed) {
        // Text and numbers we can't read as sets ("Felt good, slept 8 hours").
        unread.push(line);
        continue;
      }
      if (!current) start(null, null);
      entry = { name: fullName, notes: null, supersetId: null, sets: [] };
      named.set(entry, line);
      current!.entries.push(entry);
      if (parsed) {
        entry.sets.push(...parsed.sets);
        entry.notes = parsed.note;
        unitSeen ||= parsed.unitSeen;
      }
      continue;
    }
    // A line of sets only: they belong to the exercise above.
    const e = entry as RawEntry | null;
    const parsed = e ? readSets(line, unit, BODYWEIGHT.test(e.name.toLowerCase())) : null;
    if (e && parsed) {
      e.sets.push(...parsed.sets);
      if (parsed.note) e.notes = e.notes ? `${e.notes} ${parsed.note}` : parsed.note;
      unitSeen ||= parsed.unitSeen;
    } else unread.push(line);
  }

  // Exercises named but with no sets aren't imported (they're listed back); empty workouts are dropped.
  for (const w of workouts) for (const e of w.entries) if (!e.sets.length) unread.push(named.get(e) ?? e.name);
  const kept = workouts
    .map((w) => ({ ...w, entries: w.entries.filter((e) => e.sets.length) }))
    .filter((w) => w.entries.length);
  // Same date: in the order written, a minute apart, so "last time" is the later one.
  const perDay = new Map<string, number>();
  for (const w of kept) {
    const day = `${w.startedAt.getFullYear()}-${w.startedAt.getMonth() + 1}-${w.startedAt.getDate()}`;
    const n = perDay.get(day) ?? 0;
    perDay.set(day, n + 1);
    w.startedAt = new Date(w.startedAt.getTime() + n * 60_000);
    w.key = `${day}|${w.name}|${n}`.slice(0, 180);
  }
  const undated = kept.filter((w) => !(w as { dated?: boolean }).dated).length;
  return {
    file: {
      source: "notes",
      workouts: kept
        .map(({ key, name, startedAt, notes, entries }) => ({ key, name, startedAt, notes, entries }))
        .sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime()),
      unitInFile: unitSeen,
    },
    unread,
    undated,
  };
}
