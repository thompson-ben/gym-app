import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { as, catalogueId, createSplit, createTemplate, createUser, deleteUsers, pool, user } from "./helpers";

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

async function pushDay(uid: string) {
  const split = await createSplit(uid, "PPL");
  return createTemplate(uid, split, "Push", [
    { exerciseId: await catalogueId("barbell-bench-press"), sets: 4 },
    { exerciseId: await catalogueId("lat-pulldown"), sets: 3 },
    { exerciseId: await catalogueId("dip"), sets: 3 },
  ]);
}

const startShort = (uid: string, sessionId: string, templateId: string, keep: unknown, minutes = 30) =>
  as(user(uid), async (q) => (await q("select start_short_session($1, $2, $3, $4::jsonb) as d", [sessionId, templateId, minutes, JSON.stringify(keep)]))[0].d);

describe("short workouts (migration 48)", () => {
  it("starts the same workout with only the chosen exercises and sets", async () => {
    const me = await newUser("short");
    const { templateId, entryIds } = await pushDay(me);
    const id = randomUUID();
    const doc = await startShort(me, id, templateId, [{ id: entryIds[0], sets: 4 }, { id: entryIds[1], sets: 2 }]);
    expect(doc.exercises.map((e: { template_exercise_id: string; target_sets: number }) => [e.template_exercise_id, e.target_sets])).toEqual([
      [entryIds[0], 4],
      [entryIds[1], 2],
    ]);
    const [s] = await pool.query("select template_id, template_name, short_minutes, status from workout_sessions where id = $1", [id]).then((r) => r.rows);
    expect(s).toEqual({ template_id: templateId, template_name: "Push", short_minutes: 30, status: "in_progress" });
    // A retry returns the same session unchanged; sets are never raised above the plan.
    const again = await startShort(me, id, templateId, [{ id: entryIds[2], sets: 9 }]);
    expect(again.exercises).toHaveLength(2);
    // The template itself is untouched.
    const [{ n }] = await pool.query("select count(*)::int as n from template_exercises where template_id = $1", [templateId]).then((r) => r.rows);
    expect(n).toBe(3);
  });

  it("never raises sets above the plan", async () => {
    const me = await newUser("short-cap");
    const { templateId, entryIds } = await pushDay(me);
    const doc = await startShort(me, randomUUID(), templateId, [{ id: entryIds[1], sets: 9 }]);
    expect(doc.exercises.map((e: { target_sets: number }) => e.target_sets)).toEqual([3]);
  });

  it("refuses an empty plan, another person's workout, and a second workout in progress", async () => {
    const me = await newUser("short-bad");
    const other = await newUser("short-other");
    const { templateId, entryIds } = await pushDay(me);
    const theirs = await pushDay(other);
    await expect(startShort(me, randomUUID(), templateId, [])).rejects.toThrow(/invalid_short_plan/);
    await expect(startShort(me, randomUUID(), templateId, [{ id: randomUUID(), sets: 2 }])).rejects.toThrow(/invalid_short_plan/);
    await expect(startShort(me, randomUUID(), theirs.templateId, [{ id: theirs.entryIds[0], sets: 2 }])).rejects.toThrow(/template_not_found/);
    // Nothing was left behind by the refused starts.
    const [{ n }] = await pool.query("select count(*)::int as n from workout_sessions where user_id = $1", [me]).then((r) => r.rows);
    expect(n).toBe(0);
    await startShort(me, randomUUID(), templateId, [{ id: entryIds[0], sets: 2 }]);
    await expect(startShort(me, randomUUID(), templateId, [{ id: entryIds[0], sets: 2 }])).rejects.toThrow(/session_in_progress/);
  });

  it("is not available to signed-out visitors", async () => {
    await expect(as({ kind: "anon" }, (q) => q("select start_short_session(gen_random_uuid(), gen_random_uuid(), 30, '[]'::jsonb)"))).rejects.toThrow(/permission denied/);
  });
});
