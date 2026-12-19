import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createUser, deleteUsers, pool } from "./helpers";

const users: string[] = [];
const SECRET = "announcement-trial-secret-0123456789abcdef";
let previousHash: string | null = null;

beforeAll(async () => {
  previousHash = (await pool.query("select billing_secret_hash from app_settings where id")).rows[0].billing_secret_hash;
  await pool.query("update app_settings set billing_secret_hash = encode(extensions.digest($1::text, 'sha256'), 'hex') where id", [SECRET]);
});

afterAll(async () => {
  await pool.query("update app_settings set billing_secret_hash = $1 where id", [previousHash]);
  await deleteUsers(users);
  await pool.end();
});

describe("announcement trial extensions (migration 50)", () => {
  it("adds 14 days once to running and ended trials only, and reports the new end", async () => {
    const running = await createUser("at-running");
    const ended = await createUser("at-ended");
    const paid = await createUser("at-paid");
    const founder = await createUser("at-founder");
    const tester = await createUser("at-tester");
    users.push(running, ended, paid, founder, tester);
    const set = (uid: string, status: string, ends: string | null) =>
      pool.query(
        `insert into memberships (user_id, status, trial_ends_at, trial_reminder_sent_at) values ($1, $2, $3, now())
         on conflict (user_id) do update set status = excluded.status, trial_ends_at = excluded.trial_ends_at, trial_reminder_sent_at = now()`,
        [uid, status, ends],
      );
    await set(running, "trial", new Date(Date.now() + 5 * 864e5).toISOString());
    await set(ended, "trial", new Date(Date.now() - 30 * 864e5).toISOString());
    await set(paid, "paid", new Date(Date.now() - 30 * 864e5).toISOString());
    await set(founder, "founder", null);
    await set(tester, "trial", new Date(Date.now() - 3 * 864e5).toISOString());
    await pool.query("insert into analytics_excluded_users (user_id) values ($1) on conflict do nothing", [tester]);

    await pool.query("select announcement_extend_trials($1, 'test-trial-ann', 14)", [SECRET]);
    await pool.query("select announcement_extend_trials($1, 'test-trial-ann', 14)", [SECRET]); // runs again: no double extension

    const m = async (uid: string) => (await pool.query("select trial_ends_at, trial_reminder_sent_at from memberships where user_id = $1", [uid])).rows[0];
    const days = (d: Date) => (d.getTime() - Date.now()) / 864e5;
    expect(days((await m(running)).trial_ends_at)).toBeCloseTo(19, 1);
    expect(days((await m(ended)).trial_ends_at)).toBeCloseTo(14, 1);
    expect((await m(ended)).trial_reminder_sent_at).toBeNull();
    expect(days((await m(paid)).trial_ends_at)).toBeCloseTo(-30, 1);
    expect(days((await m(tester)).trial_ends_at)).toBeCloseTo(-3, 1);

    const rows = (await pool.query("select * from announcement_recipients_with_trial($1, 'test-trial-ann', 500)", [SECRET])).rows;
    const row = (uid: string) => rows.find((r) => r.user_id === uid);
    expect(row(running).trial_had_ended).toBe(false);
    expect(row(ended).trial_had_ended).toBe(true);
    expect(row(paid).trial_ends_at).toBeNull();
    expect(row(founder).trial_ends_at).toBeNull();
    expect(row(tester).trial_ends_at).toBeNull();

    await pool.query("select mark_announcement_sent($1, 'test-trial-ann', $2)", [SECRET, ended]);
    const after = (await pool.query("select user_id from announcement_recipients_with_trial($1, 'test-trial-ann', 500)", [SECRET])).rows.map((r) => r.user_id);
    expect(after).not.toContain(ended);

    await expect(pool.query("select announcement_extend_trials('wrong', 'test-trial-ann', 14)")).rejects.toThrow();
    await expect(pool.query("select announcement_extend_trials($1, 'x', 0)", [SECRET])).rejects.toThrow();
  });
});
