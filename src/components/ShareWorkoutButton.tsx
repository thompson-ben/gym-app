"use client";

import { useState } from "react";
import { inviteLink, inviteMessage } from "@/lib/referral";
import type { ShareCard } from "@/lib/share-card";
import { supabaseBrowser } from "@/lib/supabase/client";
import { isNativeApp } from "@/lib/native";
import { shareFileNatively } from "@/lib/native-files";
import { trackDetail } from "@/lib/track";
import { Button, ErrorNote } from "./ui";

const W = 1080, H = 1920, PAD = 90;
const C = { bg: "#131416", surface: "#1c2023", line: "#2e3337", text: "#eaebed", muted: "#a9aeb3", faint: "#7c8287", accent: "#c3ed89" };

/** Fits text to a width, ending with "…" when it doesn't. */
function fit(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

/** Up to `lines` lines of wrapped text (the last one shortened with "…"); returns the y after it. */
function wrap(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, max: number, lh: number, lines: number): number {
  const words = text.split(" ");
  for (let n = 1; words.length; n++) {
    let line = words.shift()!;
    while (words.length && ctx.measureText(`${line} ${words[0]}`).width <= max) line += ` ${words.shift()}`;
    if (n === lines && words.length) line = fit(ctx, `${line} ${words.splice(0).join(" ")}`, max);
    ctx.fillText(fit(ctx, line, max), x, y);
    y += lh;
  }
  return y;
}

/** Draws the 9:16 story image for a workout. */
export function drawShareCard(canvas: HTMLCanvasElement, full: ShareCard, font: string) {
  const card = { ...full, lines: [...full.lines], records: [...full.records] };
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W / 2, H * 0.62, 0, W / 2, H * 0.62, W * 0.8);
  glow.addColorStop(0, "rgba(195,237,137,0.14)");
  glow.addColorStop(1, "rgba(195,237,137,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = "alphabetic";
  const f = (weight: number, size: number) => `${weight} ${size}px ${font}`;

  ctx.font = f(700, 58);
  ctx.fillStyle = C.text;
  ctx.fillText("setmodo", PAD, 220);
  ctx.fillStyle = C.accent;
  ctx.fillText(".", PAD + ctx.measureText("setmodo").width, 220);

  // Centre the content between the wordmark and the footer, so short workouts don't leave a gap.
  // Taller rows when there's a "last time" line under today's best set.
  const rowH = card.lines.some((l) => l.previous) ? 128 : 104;
  ctx.font = f(700, 104);
  const titleLines = ctx.measureText(card.title).width > W - 2 * PAD ? 2 : 1;
  // Each list: its heading, its rows, then a gap.
  const list = (n: number) => (n ? 70 + n * 64 + 30 : 0);
  const height = () => 110 + titleLines * 108 + 90 + card.lines.length * rowH + (card.more ? 60 : 0) + 40 + 80 + list(card.records.length) + list(card.next.length);
  // Between the wordmark and the footer. Too tall: fewer exercises (counted in "+ N more"), then
  // fewer records; next session's targets are the point, so they stay.
  // (height() counts the gap after the last row, which may sit over the footer's margin.)
  const room = H - 420 - 330 + 100;
  while (height() > room && card.lines.length > 3) {
    card.lines.pop();
    card.more++;
  }
  while (height() > room && card.records.length) card.records.pop();
  while (height() > room && card.lines.length > 1) {
    card.lines.pop();
    card.more++;
  }
  const boxH = card.lines.length * rowH + (card.more ? 60 : 0) + 40;
  const contentH = height();
  const top = Math.max(330, Math.round((300 + (H - 360) - contentH) / 2));

  ctx.font = f(650, 32);
  ctx.fillStyle = C.accent;
  ctx.fillText(fit(ctx, card.eyebrow.toUpperCase(), W - 2 * PAD), PAD, top);
  ctx.font = f(700, 104);
  ctx.fillStyle = C.text;
  let y = wrap(ctx, card.title, PAD, top + 110, W - 2 * PAD, 108, 2);
  ctx.font = f(400, 40);
  ctx.fillStyle = C.muted;
  ctx.fillText(card.stats, PAD, y + 4);
  y += 90;

  // Best set per exercise.
  ctx.fillStyle = C.surface;
  ctx.strokeStyle = C.line;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(PAD - 30, y, W - 2 * PAD + 60, boxH, 48);
  ctx.fill();
  ctx.stroke();
  let ry = y + 20 + rowH / 2 + 14;
  for (const [i, l] of card.lines.entries()) {
    const lift = l.previous ? -14 : 0;
    ctx.font = f(700, 44);
    const bw = ctx.measureText(l.best).width;
    ctx.fillStyle = C.accent;
    ctx.fillText(l.best, W - PAD - bw, ry + lift);
    let pw = 0;
    if (l.previous) {
      ctx.font = f(400, 30);
      const prev = `last time ${l.previous}`;
      pw = ctx.measureText(prev).width;
      ctx.fillStyle = C.faint;
      ctx.fillText(prev, W - PAD - pw, ry + 30);
    }
    ctx.font = f(500, 42);
    ctx.fillStyle = C.text;
    ctx.fillText(fit(ctx, l.name, W - 2 * PAD - Math.max(bw, pw) - 40), PAD, ry + lift);
    if (i < card.lines.length - 1) {
      ctx.fillStyle = C.line;
      ctx.fillRect(PAD, ry + rowH / 2 - 10, W - 2 * PAD, 2);
    }
    ry += rowH;
  }
  if (card.more) {
    ctx.font = f(400, 36);
    ctx.fillStyle = C.faint;
    ctx.fillText(`+ ${card.more} more`, PAD, ry - 20);
  }
  y += boxH + 80;

  if (card.records.length) {
    ctx.font = f(650, 32);
    ctx.fillStyle = C.accent;
    ctx.fillText("NEW RECORDS", PAD, y);
    y += 70;
    ctx.font = f(500, 40);
    for (const r of card.records) {
      ctx.fillStyle = C.accent;
      ctx.fillText("★", PAD, y);
      ctx.fillStyle = C.text;
      ctx.fillText(fit(ctx, r, W - 2 * PAD - 60), PAD + 60, y);
      y += 64;
    }
    y += 30;
  }

  if (card.next.length) {
    ctx.font = f(650, 32);
    ctx.fillStyle = C.accent;
    ctx.fillText("NEXT SESSION", PAD, y);
    y += 70;
    for (const n of card.next) {
      ctx.font = f(700, 40);
      const tw = ctx.measureText(n.target).width;
      ctx.fillStyle = n.up ? C.accent : C.text;
      ctx.fillText(n.target, W - PAD - tw, y);
      ctx.fillText(n.up ? "↑" : "→", PAD, y);
      ctx.font = f(500, 40);
      ctx.fillStyle = C.text;
      ctx.fillText(fit(ctx, n.name, W - 2 * PAD - 60 - tw - 30), PAD + 60, y);
      y += 64;
    }
  }

  ctx.font = f(500, 38);
  ctx.fillStyle = C.muted;
  // Above the reply bar Instagram puts over the bottom of a story.
  ctx.fillText(card.invite ? "Tracked with Setmodo · try it free for 14 days" : "Tracked with Setmodo", PAD, H - 360);
  ctx.font = f(700, 44);
  ctx.fillStyle = C.text;
  ctx.fillText(fit(ctx, card.invite ?? "setmodo.com", W - 2 * PAD), PAD, H - 300);
}

/** "Share workout": a story-sized image of this workout, shared from the phone (or downloaded). */
export function ShareWorkoutButton({ card, fileName }: { card: ShareCard; fileName: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function share() {
    setBusy(true);
    setError(null);
    trackDetail("cta_click", "share_workout", "/sessions");
    try {
      // Their invite link on the image and in the message: a friend who joins and trains earns
      // them extra trial days (referral.ts). Without a code it's plain setmodo.com.
      const { data: code } = await supabaseBrowser().rpc("my_referral_code");
      const link = typeof code === "string" && code ? inviteLink(code) : null;
      const canvas = document.createElement("canvas");
      drawShareCard(canvas, { ...card, invite: link ? link.replace(/^https?:\/\/(www\.)?/, "") : null }, getComputedStyle(document.body).fontFamily || "sans-serif");
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
      if (!blob) throw new Error("no image");
      const file = new File([blob], `${fileName}.png`, { type: "image/png" });
      if (isNativeApp()) {
        // The iOS app's web view has no Web Share or downloads: iOS's own share sheet instead.
        await shareFileNatively(blob, file.name, "My workout");
      } else if (navigator.canShare?.({ files: [file] })) {
        await navigator.share(link ? { files: [file], text: inviteMessage(code as string) } : { files: [file] });
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = file.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
      }
    } catch (e) {
      // Closing the share sheet isn't an error.
      if (!(e instanceof DOMException && e.name === "AbortError")) setError("Couldn’t create the image. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mb-4">
      <Button variant="secondary" size="md" className="w-full" busy={busy} onClick={share}>Share workout</Button>
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}
