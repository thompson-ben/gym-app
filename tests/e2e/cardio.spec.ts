import { expect, test } from "@playwright/test";
import { db, expectNoHorizontalScroll, newUser, seedSplit, signIn } from "./helpers";

const BIKE = "Assault Bike";

test.afterAll(async () => {
  await db.end();
});

test("plan cardio in minutes, log time and calories, and see them next time", async ({ page }) => {
  const user = await newUser("cardio");
  const { splitId, templateId } = await seedSplit(user, "Cardio split", "Conditioning", ["assault-bike"]);
  await user.client.from("template_exercises").update({ target_sets: 2, rep_min: 600, rep_max: 1200 }).eq("template_id", templateId).throwOnError();
  await signIn(page, user);

  // The plan shows minutes, and is edited in minutes.
  await page.goto(`/splits/${splitId}/workouts/${templateId}`);
  await page.getByRole("button", { name: "10–20 min" }).click();
  await page.getByLabel("Maximum minutes").fill("15");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("button", { name: "10–15 min" })).toBeVisible();

  await page.goto(`/train/workout/${templateId}`);
  await page.getByRole("button", { name: "Start workout" }).click();
  await page.waitForURL("**/workout/**");

  const card = page.getByRole("region", { name: BIKE });
  await expect(card.getByText("Time", { exact: true })).toBeVisible();
  await expect(card.getByText("cal", { exact: true })).toBeVisible();
  await expectNoHorizontalScroll(page);

  // Time is required, calories optional. "12" means 12 minutes.
  await card.getByLabel(`${BIKE}, set 1 calories`).fill("142");
  await card.getByRole("button", { name: `Confirm ${BIKE}, set 1` }).click();
  await expect(card.getByText(/Enter your time to confirm this set/)).toBeVisible();
  await card.getByLabel(`${BIKE}, set 1 time, minutes and seconds`).fill("12");
  // The tick ignores a second tap within 400 ms (no confirm-then-undo), so wait as a person would.
  await page.waitForTimeout(500);
  await card.getByRole("button", { name: `Confirm ${BIKE}, set 1` }).click();
  await expect(card.getByRole("group", { name: `${BIKE}, set 1, completed` })).toBeVisible();
  await expect(card.getByLabel(`${BIKE}, set 1 time, minutes and seconds`)).toHaveValue("12:00");
  // Calories never copy down to the next set.
  await expect(card.getByLabel(`${BIKE}, set 2 calories`)).toHaveValue("");
  await card.getByLabel(`${BIKE}, set 2 time, minutes and seconds`).fill("0:30");
  await card.getByRole("button", { name: `Confirm ${BIKE}, set 2` }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible({ timeout: 10_000 });

  await page.getByRole("button", { name: "Finish workout" }).click();
  await page.getByRole("button", { name: "Finish & save" }).click();
  await page.waitForURL("**/sessions/**");
  const summary = page.getByRole("region", { name: BIKE });
  await expect(summary.getByText("2 × 10–15 min")).toBeVisible();
  await expect(summary.getByRole("listitem")).toHaveText([/12:00 · 142 cal$/, /0:30$/]);

  const rows = await db.query(
    "select ss.reps, ss.weight_kg from session_sets ss join session_exercises se on se.id = ss.session_exercise_id where se.user_id = $1 order by ss.position",
    [user.id],
  );
  expect(rows.rows).toEqual([{ reps: 720, weight_kg: "142.0000" }, { reps: 30, weight_kg: null }]);

  // Next time, last time's numbers show in the Previous column.
  await page.goto(`/train/workout/${templateId}`);
  await page.getByRole("button", { name: "Start workout" }).click();
  await page.waitForURL("**/workout/**");
  await expect(page.getByRole("region", { name: BIKE }).getByLabel("Previous: 12:00 · 142 cal")).toBeVisible();
});
