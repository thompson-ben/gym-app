import { afterAll, describe, expect, it } from "vitest";
import { as, catalogueId, createSplit, createTemplate, createUser, deleteUsers, logWorkout, pool, startSession, sync, user, withSets } from "./helpers";

const users: string[] = [];

afterAll(async () => {
  await deleteUsers(users);
  await pool.end();
});

async function newUser(label: string) {
  const id = await createUser(label);
  users.push(id);
  return id;
}

const setsOf = async (sessionId: string) =>
  (await pool.query(
    "select ss.weight_kg, ss.reps from session_sets ss join session_exercises se on se.id = ss.session_exercise_id where se.session_id = $1 order by se.position, ss.position",
    [sessionId],
  )).rows.map((r) => ({ amount: r.weight_kg === null ? null : Number(r.weight_kg), seconds: r.reps }));

describe("cardio (migration 49)", () => {
  it("adds cardio machines to the catalogue", async () => {
    const { rows } = await pool.query("select slug, tracking_mode, equipment from exercises where slug in ('assault-bike', 'rowing-machine', 'treadmill', 'ski-erg') order by slug");
    expect(rows).toEqual([
      { slug: "assault-bike", tracking_mode: "cardio_calories", equipment: "machine" },
      { slug: "rowing-machine", tracking_mode: "cardio_distance", equipment: "machine" },
      { slug: "ski-erg", tracking_mode: "cardio_calories", equipment: "machine" },
      { slug: "treadmill", tracking_mode: "cardio_distance", equipment: "machine" },
    ]);
  });

  it("logs time in seconds with optional calories or km, and plans minutes", async () => {
    const amy = await newUser("cardio-amy");
    const split = await createSplit(amy, "Mixed");
    const { templateId } = await createTemplate(amy, split, "Finisher", [
      { exerciseId: await catalogueId("assault-bike"), sets: 2, repMin: 600, repMax: 1200 },
      { exerciseId: await catalogueId("treadmill"), sets: 1, repMin: 1800, repMax: 3600 },
    ]);
    const sessionId = await logWorkout(amy, templateId, [
      [{ weight: 142, reps: 600, done: true }, { weight: null, reps: 20, done: true }],
      [{ weight: 12.5, reps: 4500, done: true }],
    ]);
    expect(await setsOf(sessionId)).toEqual([
      { amount: 142, seconds: 600 },
      { amount: null, seconds: 20 },
      { amount: 12.5, seconds: 4500 },
    ]);
  });

  it("allows long sets and big calorie counts only for cardio", async () => {
    const jo = await newUser("cardio-jo");
    const split = await createSplit(jo, "S");
    const { templateId } = await createTemplate(jo, split, "W", [
      { exerciseId: await catalogueId("assault-bike"), sets: 1 },
      { exerciseId: await catalogueId("plank"), sets: 1 },
      { exerciseId: await catalogueId("barbell-bench-press"), sets: 1 },
    ]);
    const doc = await startSession(jo, templateId);
    const ok = await sync(jo, withSets(doc, [[{ weight: 1200, reps: 18000, done: true }], [], []]), doc.revision);
    expect(ok.revision).toBeGreaterThan(doc.revision);
    await expect(sync(jo, withSets(doc, [[{ weight: 10, reps: 18001, done: true }], [], []]), ok.revision)).rejects.toThrow();
    await expect(sync(jo, withSets(doc, [[], [{ weight: 0, reps: 3601, done: true }], []]), ok.revision)).rejects.toThrow(/reps_too_high/);
    await expect(sync(jo, withSets(doc, [[], [], [{ weight: 1200, reps: 5, done: true }]]), ok.revision)).rejects.toThrow(/weight_too_high/);
  });

  it("refuses an impossible distance", async () => {
    const kim = await newUser("cardio-kim");
    const split = await createSplit(kim, "S");
    const { templateId } = await createTemplate(kim, split, "W", [{ exerciseId: await catalogueId("treadmill"), sets: 1 }]);
    const doc = await startSession(kim, templateId);
    await expect(sync(kim, withSets(doc, [[{ weight: 1500, reps: 600, done: true }]]), doc.revision)).rejects.toThrow(/distance_too_far/);
  });

  it("won't switch an exercise with history to or from cardio, or between calories and distance", async () => {
    const ben = await newUser("cardio-ben");
    const make = (name: string, mode: string) =>
      as(user(ben), async (q) =>
        (await q("insert into exercises (owner_id, name, primary_muscle, equipment, tracking_mode) values ($1, $2, 'full_body', 'machine', $3) returning id", [ben, name, mode]))[0].id as string,
      );
    const bike = await make("Gym bike", "cardio_calories");
    const fresh = await make("New bike", "cardio_calories");
    const split = await createSplit(ben, "S");
    const { templateId } = await createTemplate(ben, split, "W", [{ exerciseId: bike, sets: 1 }]);
    await logWorkout(ben, templateId, [[{ weight: 100, reps: 600, done: true }]]);

    const setMode = (id: string, mode: string) => as(user(ben), (q) => q("update exercises set tracking_mode = $2 where id = $1", [id, mode]));
    await expect(setMode(bike, "cardio_distance")).rejects.toThrow(/tracking_mode_in_use/);
    await expect(setMode(bike, "duration")).rejects.toThrow(/tracking_mode_in_use/);
    await expect(setMode(bike, "weight_reps")).rejects.toThrow(/tracking_mode_in_use/);
    await setMode(fresh, "cardio_distance");
  });

  it("leaves cardio out of the trial reminder's volume", async () => {
    const { rows } = await pool.query("select public.is_timed_mode('cardio_calories') as a, public.is_timed_mode('cardio_distance') as b, public.is_timed_mode('weight_reps') as c");
    expect(rows[0]).toEqual({ a: true, b: true, c: false });
  });
});
