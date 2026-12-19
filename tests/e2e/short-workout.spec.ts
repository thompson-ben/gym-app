import { expect, test } from "@playwright/test";
import { newUser, seedSplit, signIn, type TestUser } from "./helpers";

/** A finished workout three days ago, so Train is past the first-workout state. */
async function finishedBefore(user: TestUser, templateId: string) {
  const { data: doc } = await user.client
    .rpc("start_session", { p_session_id: crypto.randomUUID(), p_template_id: templateId, p_performed_at: new Date(Date.now() - 3 * 86_400_000).toISOString() })
    .throwOnError();
  const payload = {
    notes: null,
    exercises: doc.exercises.map((ex: { id: string }, i: number) => ({
      ...ex,
      position: i,
      sets: [{ id: crypto.randomUUID(), position: 0, set_type: "working", weight_kg: 20, reps: 10, completed_at: new Date().toISOString() }],
    })),
  };
  const { data: synced } = await user.client.rpc("sync_session", { p_session_id: doc.id, p_base_revision: 0, p_write_id: crypto.randomUUID(), p_doc: payload }).throwOnError();
  await user.client.rpc("finish_session", { p_session_id: doc.id, p_expected_revision: synced.revision }).throwOnError();
}

test("short on time: pick 20 minutes, see what's kept and dropped, and start that version", async ({ page }) => {
  const user = await newUser("short");
  // Five exercises × 2 sets: about 32 minutes in full.
  const { templateId } = await seedSplit(user, "Push day", "Push", ["barbell-bench-press", "incline-dumbbell-press", "cable-fly", "dumbbell-lateral-raise", "triceps-pushdown"]);
  await finishedBefore(user, templateId);

  await signIn(page, user);
  await page.getByRole("button", { name: "Short on time?" }).click();
  const sheet = page.getByRole("dialog", { name: "Short on time?" });
  await expect(sheet.getByText("It still counts as Push.")).toBeVisible();
  await sheet.getByRole("radio", { name: "45 min" }).click();
  await expect(sheet.getByText(/the full workout takes about 32 minutes, so there’s nothing to cut/)).toBeVisible();

  await sheet.getByRole("radio", { name: "20 min" }).click();
  await expect(sheet.getByText("About 19 minutes (full workout about 32)")).toBeVisible();
  await expect(sheet.getByText("Dropped today: Dumbbell Lateral Raise, Triceps Pushdown.")).toBeVisible();
  await sheet.getByRole("button", { name: "Start 20-minute version" }).click();

  await page.waitForURL("**/workout/**");
  await expect(page.getByRole("region", { name: "Barbell Bench Press" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Cable Fly" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Dumbbell Lateral Raise" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Triceps Pushdown" })).toHaveCount(0);
});
