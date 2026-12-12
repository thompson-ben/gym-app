import { afterAll, describe, expect, it } from "vitest";
import { catalogueId, createSplit, createTemplate, createUser, deleteUsers, logWorkout, pool, startSession, sync, withSets } from "./helpers";

const users: string[] = [];
const SECRET = "test-billing-secret-0123456789abcdef0123456789";

afterAll(async () => {
  await deleteUsers(users);
  await pool.end();
});

async function newUser(label: string) {
  const id = await createUser(label);
  users.push(id);
  await pool.query("update auth.users set created_at = now() - interval '40 days', email_confirmed_at = now() where id = $1", [id]);
  return id;
}

async function pushTemplate(uid: string) {
  const split = await createSplit(uid, "PPL");
  const { templateId } = await createTemplate(uid, split, "Push", [{ exerciseId: await catalogueId("barbell-bench-press") }, { exerciseId: await catalogueId("dip") }]);
  return templateId;
}

/**
 * Opens a workout, ticks `ticked` bench sets (plus one unticked), leaves it open, and moves it all
 * `hoursAgo` into the past (with triggers off, so updated_at stays where it's put).
 */
async function leftOpen(uid: string, ticked: number, hoursAgo: number) {
  const doc = await startSession(uid, await pushTemplate(uid));
  const bench = [...Array.from({ length: ticked }, () => ({ weight: 60, reps: 8, done: true })), { weight: 60, reps: 8, done: false }];
  await sync(uid, withSets(doc, [bench, []]), doc.revision);
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("set local session_replication_role = replica");
    await client.query(
      "update workout_sessions set started_at = now() - make_interval(hours => $2 + 1), updated_at = now() - make_interval(hours => $2) where id = $1",
      [doc.id, hoursAgo],
    );
    await client.query(
      "update session_sets ss set completed_at = now() - make_interval(hours => $2) from session_exercises se where se.id = ss.session_exercise_id and se.session_id = $1 and ss.completed_at is not null",
      [doc.id, hoursAgo],
    );
    await client.query("commit");
  } catch (e) {
    await client.query("rollback");
    throw e;
  } finally {
    client.release();
  }
  return doc.id;
}

const session = async (id: string) =>
  (await pool.query("select status, completed_at, auto_finished_at, revision, started_at from workout_sessions where id = $1", [id])).rows[0];

async function withSecret(fn: () => Promise<void>) {
  const prev = (await pool.query("select billing_secret_hash from app_settings where id")).rows[0].billing_secret_hash;
  await pool.query("update app_settings set billing_secret_hash = encode(extensions.digest($1::text, 'sha256'), 'hex') where id", [SECRET]);
  try {
    await fn();
  } finally {
    await pool.query("update app_settings set billing_secret_hash = $1 where id", [prev]);
  }
}

describe("auto-finish and lapsed email (migration 44)", () => {
  it("finishes stale workouts with ticked sets, clears stale empty ones, and leaves recent ones", async () => {
    await withSecret(async () => {
      const stale = await newUser("auto-stale");
      const recent = await newUser("auto-recent");
      const empty = await newUser("auto-empty");
      const emptyRecent = await newUser("auto-empty-recent");
      const staleId = await leftOpen(stale, 2, 30);
      const recentId = await leftOpen(recent, 2, 3);
      const emptyId = await leftOpen(empty, 0, 30);
      const emptyRecentId = await leftOpen(emptyRecent, 0, 8);
      const before = await session(staleId);

      await expect(pool.query("select auto_finish_stale_sessions('nope')")).rejects.toThrow(/billing_forbidden/);
      const res = (await pool.query("select auto_finish_stale_sessions($1) as r", [SECRET])).rows[0].r;
      expect(res.finished).toBeGreaterThanOrEqual(1);
      expect(res.discarded).toBeGreaterThanOrEqual(1);

      // Finished as Finish would: timed to the last ticked set, unticked sets gone, dips skipped.
      const done = await session(staleId);
      expect(done.status).toBe("completed");
      expect(done.auto_finished_at).not.toBeNull();
      expect(done.revision).toBe(before.revision + 1);
      expect(new Date(done.completed_at).getTime()).toBeLessThan(Date.now() - 29 * 3600_000);
      const sets = (await pool.query("select ss.completed_at from session_sets ss join session_exercises se on se.id = ss.session_exercise_id where se.session_id = $1", [staleId])).rows;
      expect(sets).toHaveLength(2);
      expect(sets.every((s) => s.completed_at !== null)).toBe(true);
      const skipped = (await pool.query("select skipped from session_exercises where session_id = $1 order by position", [staleId])).rows.map((r) => r.skipped);
      expect(skipped).toEqual([false, true]);

      expect((await session(recentId)).status).toBe("in_progress");
      expect((await session(emptyId)).status).toBe("discarded");
      expect((await pool.query("select count(*)::int as n from session_exercises where session_id = $1", [emptyId])).rows[0].n).toBe(0);
      // Nothing ticked but opened only 9 hours ago: kept for now.
      expect((await session(emptyRecentId)).status).toBe("in_progress");

      // The auto-saved first workout is emailed this morning, even though it was 30 hours ago, and says so.
      await pool.query("update memberships set first_session_emailed_at = now() where first_session_emailed_at is null and user_id <> all($1::uuid[])", [users]);
      const firsts = (await pool.query("select user_id, auto_saved, working_sets from first_session_emails_due($1)", [SECRET])).rows;
      expect(firsts.find((r) => r.user_id === stale)).toMatchObject({ auto_saved: true, working_sets: 2 });

      // Running again changes nothing.
      await pool.query("select auto_finish_stale_sessions($1)", [SECRET]);
      expect((await session(staleId)).revision).toBe(done.revision);
    });
  });

  it("emails people who trained and stopped, once", async () => {
    await withSecret(async () => {
      const lapsed = await newUser("lapsed-due");
      const active = await newUser("lapsed-active");
      const gone = await newUser("lapsed-gone");
      const justEmailed = await newUser("lapsed-first-email");
      const sets = [[{ weight: 60, reps: 8, done: true }], []];
      const back = async (uid: string, days: number) => {
        const id = await logWorkout(uid, await pushTemplate(uid), sets);
        await pool.query("update workout_sessions set started_at = now() - make_interval(days => $2), completed_at = now() - make_interval(days => $2) + interval '1 hour' where id = $1", [id, days]);
      };
      await back(lapsed, 20);
      await back(lapsed, 14);
      await back(active, 3);
      await back(gone, 90);
      await back(justEmailed, 14);
      await pool.query("update memberships set first_session_emailed_at = now() - interval '2 days' where user_id = $1", [justEmailed]);
      await pool.query("update memberships set status = 'trial', trial_ends_at = now() - interval '1 day' where user_id = $1", [lapsed]);

      await pool.query("update memberships set lapsed_emailed_at = now() where lapsed_emailed_at is null and user_id <> all($1::uuid[])", [users]);
      const rows = async () => (await pool.query("select * from lapsed_emails_due($1)", [SECRET])).rows as { user_id: string; workouts: number; has_access: boolean }[];
      const got = await rows();
      const ids = got.map((r) => r.user_id);
      expect(ids).toContain(lapsed);
      for (const id of [active, gone, justEmailed]) expect(ids).not.toContain(id);
      expect(got.find((r) => r.user_id === lapsed)).toMatchObject({ workouts: 2, has_access: false });

      await expect(pool.query("select * from lapsed_emails_due('nope')")).rejects.toThrow(/billing_forbidden/);
      await pool.query("select mark_lapsed_emailed($1, $2)", [SECRET, lapsed]);
      expect((await rows()).map((r) => r.user_id)).not.toContain(lapsed);
    });
  });
});
