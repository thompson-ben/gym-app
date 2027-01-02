import Image from "next/image";
import { Compare } from "./Compare";
import { Founder } from "./Founder";
import Link from "next/link";
import type { ReactNode } from "react";
import { IconChart, IconCheck, IconCloudOff, IconDumbbell, IconHeart, IconHistory, IconLayers, IconShare, IconTimer, IconArrowUpRight } from "../icons";
import { buttonClass, cx } from "../styles";
import { Wordmark } from "../Wordmark";
import { PLANS, YEARLY_PER_MONTH, YEARLY_SAVING_PCT } from "@/lib/billing/plans";
import { COMPANY, COMPANY_LINE, CONTACT_EMAIL } from "@/lib/company";
import { APP_STORE_URL } from "@/lib/site";
import { PricingSeen } from "./PricingSeen";
import { StickyGetApp } from "./StickyGetApp";
import { ScrollDepth, TrackedLink } from "./Tracked";

/**
 * Public landing page (signed-out visitors to /). Every screenshot is the real app, captured
 * from a demo account with sample data (tests/marketing/screenshots.spec.ts). Claims here must
 * stay true of the product: no invented user counts, ratings or testimonials.
 */

const SIGN_UP = "/sign-in?mode=sign-up";

export function Phone({ src, alt, priority, className }: { src: string; alt: string; priority?: boolean; className?: string }) {
  return (
    <div className={cx("rounded-[2.75rem] border border-white/10 bg-[#0b0c0d] p-2.5 shadow-[0_30px_80px_-20px_rgb(0_0_0/0.65)]", className)}>
      <div className="overflow-hidden rounded-[2.2rem]">
        <Image src={src} alt={alt} width={1170} height={2532} priority={priority} sizes="(min-width: 1024px) 320px, 70vw" className="block h-auto w-full" />
      </div>
    </div>
  );
}

/** Apple's official "Download on the App Store" badge (public/badges), unaltered as Apple requires. */
function AppStoreBadge({ track, className, large }: { track: string; className?: string; large?: boolean }) {
  return (
    <TrackedLink track={track} href={APP_STORE_URL} target="_blank" rel="noopener" className={cx("shrink-0", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/badges/app-store-black.svg" alt="Download on the App Store" width={large ? 168 : 150} height={large ? 56 : 50} className={cx("block w-auto", large ? "h-[56px]" : "h-[50px]")} />
    </TrackedLink>
  );
}

/** A realistic iPhone around a real app screenshot: titanium edge, Dynamic Island, status bar. */
function IPhone({ src, alt, className, priority }: { src: string; alt: string; className?: string; priority?: boolean }) {
  return (
    <div className={cx("relative aspect-[1170/2620]", className)}>
      <span aria-hidden="true" className="absolute top-[16%] -left-[3px] h-[5%] w-1 rounded-sm bg-[#5b6066]" />
      <span aria-hidden="true" className="absolute top-[23%] -left-[3px] h-[9%] w-1 rounded-sm bg-[#5b6066]" />
      <span aria-hidden="true" className="absolute top-[34%] -left-[3px] h-[9%] w-1 rounded-sm bg-[#5b6066]" />
      <span aria-hidden="true" className="absolute top-[26%] -right-[3px] h-[14%] w-1 rounded-sm bg-[#5b6066]" />
      <div className="absolute inset-0 rounded-[18%/8.3%] bg-[linear-gradient(140deg,#8d939a_0%,#3c4045_18%,#26292d_50%,#4a4f55_82%,#9aa0a6_100%)] shadow-[0_50px_90px_-20px_rgb(0_0_0/0.9),0_0_0_1px_rgb(255_255_255/0.08)]" />
      <div className="absolute inset-[3px] rounded-[17.2%/7.9%] bg-[#050505]" />
      <div className="absolute inset-[3.2%] overflow-hidden rounded-[15%/7%] bg-[#131416]">
        <div aria-hidden="true" className="flex h-[4.4%] items-center justify-between px-[9%] pt-[1.5%] text-[clamp(9px,3.3cqw,13px)] font-semibold text-white [container-type:inline-size]">
          <span>5:41</span>
          <span className="flex items-center gap-1">
            <svg width="17" height="11" viewBox="0 0 17 11"><rect x="0" y="7" width="3" height="4" rx="1" fill="#fff"/><rect x="4.5" y="5" width="3" height="6" rx="1" fill="#fff"/><rect x="9" y="2.5" width="3" height="8.5" rx="1" fill="#fff"/><rect x="13.5" y="0" width="3" height="11" rx="1" fill="#fff"/></svg>
            <svg width="25" height="12" viewBox="0 0 25 12"><rect x=".5" y=".5" width="21" height="11" rx="3.5" stroke="#fff" strokeOpacity=".5" fill="none"/><rect x="2" y="2" width="16" height="8" rx="2" fill="#fff"/></svg>
          </span>
        </div>
        <Image src={src} alt={alt} width={1170} height={2532} priority={priority} sizes="(min-width: 1024px) 340px, 75vw" className="block h-auto w-full" />
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[linear-gradient(125deg,rgb(255_255_255/0.10)_0%,transparent_28%)]" />
      </div>
      <span aria-hidden="true" className="absolute top-[2.6%] left-1/2 h-[3.2%] w-[29%] -translate-x-1/2 rounded-full bg-black" />
    </div>
  );
}

function Eyebrow({ children }: { children: ReactNode }) {
  return <p className="text-xs font-semibold tracking-[0.18em] text-accent-text uppercase">{children}</p>;
}

function Cta({ className, label = "Start free", track }: { className?: string; label?: string; track: string }) {
  return (
    <TrackedLink track={track} href={SIGN_UP} className={buttonClass("primary", "lg", cx("px-7 text-[17px]", className))}>
      {label}
    </TrackedLink>
  );
}

const FACTS = [
  { icon: IconCloudOff, label: "Works with no signal" },
  { icon: IconDumbbell, label: "Kilograms or pounds" },
  { icon: IconHeart, label: "Saves to Apple Health" },
  { icon: IconCheck, label: "No ads, no social feed" },
];

export const STEPS = [
  { title: "Pick your split", body: "Start from Push / Pull / Legs, Upper / Lower or Full Body, or build your own workouts with sets, rep ranges and rest times." },
  { title: "Log every set", body: "Last session sits beside every set, weights are filled in, and one tap records it. The rest timer starts itself if you want it to." },
  { title: "Get told when to go up", body: "Hit the top of your rep range on every set and Setmodo gives you your next weight. Miss it, and it tells you how many reps to chase." },
];

/** The first three are the core benefits (BENEFITS links to them); the rest support them. */
const FEATURES: { id?: string; eyebrow: string; title: string; body: string; points: string[]; src: string; alt: string }[] = [
  {
    id: "never-forget",
    eyebrow: "Logging",
    title: "Never forget a lift.",
    body: "No scrolling back through notes or guessing what you did last week. Every set shows what you lifted last time, so you always know the number to beat.",
    points: ["Weights carried over from last time", "One tap to confirm a set, one tap to undo", "Warm-ups kept separate from working sets"],
    src: "/landing/logger.png",
    alt: "The Setmodo workout logger: barbell bench press with last session's sets beside today's and a target of 70 kg for 6 reps",
  },
  {
    id: "go-heavier",
    eyebrow: "Progressive overload",
    title: "Know when to go heavier.",
    body: "Switch on targets for an exercise and Setmodo applies double progression for you: more reps until you own the range, then more weight. When you hit it, you’ll know.",
    points: ["Your increment: 2.5 kg plates, 2 kg dumbbells or 5 lb jumps", "Only compares like with like, so targets stay honest", "Suggestions only; nothing is logged until you confirm it"],
    src: "/landing/target-hit.png",
    alt: "A completed bench press with the message Target hit, every set at 70 kg for 6 or better",
  },
  {
    id: "get-stronger",
    eyebrow: "Progress",
    title: "See yourself getting stronger.",
    body: "Charts for estimated 1RM, volume and heaviest set on every exercise, plus your records. History follows the exercise, so changing your split never resets your progress.",
    points: ["Estimated 1RM, volume and heaviest set", "Records recalculated whenever you edit a workout", "Filter by split or training block"],
    src: "/landing/progress.png",
    alt: "A Setmodo progress chart showing the heaviest bench press set rising from 60 kg to 67.5 kg over twelve weeks",
  },
  {
    id: "supersets",
    eyebrow: "Supersets",
    title: "Supersets, logged properly.",
    body: "Link two or three exercises and Setmodo runs them as rounds: a set of each, back to back, then rest. Each lift still keeps its own history, last time and targets.",
    points: ["Pair any exercises in your split in one tap", "The rest timer waits until the round is done", "A1 and A2 labels so you always know what’s next"],
    src: "/landing/superset.png",
    alt: "A Setmodo superset mid-workout: bench press A1 and barbell row A2 grouped together, with last session's sets beside today's",
  },
  {
    eyebrow: "Your plan",
    title: "Always know what’s next.",
    body: "Open the app and your next workout is waiting: whichever one in your split you did longest ago. Start it in one tap, or log a quick one-off session.",
    points: ["Next workout suggested from your active split", "Log workouts afterwards with the right date", "Share a split with a friend; your numbers stay private"],
    src: "/landing/train.png",
    alt: "The Setmodo home screen suggesting Push as the next workout in a Push / Pull / Legs split",
  },
  {
    eyebrow: "Train together",
    title: "Bring your training partner.",
    body: "Plan a group workout, send the link, and everyone trains from the same plan on their own phone. Each person logs their own sets and keeps their own history and targets.",
    points: ["Share a link on WhatsApp; friends join in a tap", "See who’s training and who’s finished", "Your weights and reps stay private to you"],
    src: "/landing/together.png",
    alt: "A Setmodo group workout: an invite link, and three people training together with Sam finished and Jordan training",
  },
];

const BENEFITS = [
  { href: "#never-forget", icon: IconHistory, title: "Never forget a lift", body: "Last session’s weights and reps are beside every set, ready when you train." },
  { href: "#go-heavier", icon: IconDumbbell, title: "Know when to go heavier", body: "Clear targets tell you when to add reps and when to add weight." },
  { href: "#get-stronger", icon: IconChart, title: "See yourself getting stronger", body: "Records and charts for every lift, across every training block." },
];

const GRID = [
  { icon: IconHeart, title: "Works with Apple Health", body: "On iPhone, every finished workout saves to Health as strength training, with estimated calories, so it counts towards your Activity rings." },
  { icon: IconCloudOff, title: "Built for basement gyms", body: "Everything saves on your phone first and syncs when you’re back online. No signal, no problem." },
  { icon: IconTimer, title: "Rest timer on your lock screen", body: "In the iPhone app, the countdown and your next set stay on your lock screen, and in the Dynamic Island on iPhone 14 Pro and newer. On any phone, it counts from the clock, so it’s always right." },
  { icon: IconLayers, title: "Splits that evolve", body: "Change programmes as often as you like. Every exercise keeps its full history." },
  { icon: IconShare, title: "Share a split", body: "Send your programme to a training partner. They get the plan, never your weights." },
  { icon: IconDumbbell, title: "Kilograms or pounds", body: "Train in kg or lb. Switch any time and everything converts exactly." },
];

/** Anchors for the hero's "NEW" badge (and older links to #apple-health). */
const GRID_IDS: Record<string, string> = { "Works with Apple Health": "apple-health", "Rest timer on your lock screen": "rest-timer" };

const FAQ: { q: string; a: ReactNode }[] = [
  {
    q: "Is there an app to download?",
    a: "Yes, on iPhone: search for Setmodo on the App Store. On Android or a computer, Setmodo runs in your browser: add it to your home screen and it opens full screen with its own icon. Your account and history are the same everywhere, so you can switch between them any time.",
  },
  {
    q: "Does it work with Apple Health?",
    a: "Yes, in the iPhone app. Turn it on in Profile and every finished workout saves to Apple Health as strength training, with estimated calories, so it counts towards your Activity rings. Setmodo only saves your workouts; it never reads your Health data. Wear an Apple Watch? You can turn the calorie estimate off so nothing is counted twice.",
  },
  {
    q: "What happens when my trial ends?",
    a: "After 14 days, choose a plan to keep logging new workouts. If you don’t, nothing is deleted: your history, progress and records stay viewable, and you can export everything at any time.",
  },
  {
    q: "Can I bring my history from another app?",
    a: "Yes, from Strong or Hevy. Export your workouts as a CSV file in that app, then choose it in Setmodo under Profile → Your data. Each exercise is matched to Setmodo’s list, so your last sets, records and charts carry straight on. Importing the same file twice never duplicates anything.",
  },
  {
    q: "Does it work without signal?",
    a: "Yes. Every set is saved on your phone the moment you log it and syncs to your account when you’re back online. You can start and finish a whole workout underground.",
  },
  {
    q: "I don’t have a programme. Can I still use it?",
    a: "Pick a ready-made split (Push / Pull / Legs, Upper / Lower or Full Body) when you sign up. Every exercise, set count and rep range can be changed later, and your history comes with you.",
  },
  {
    q: "How do targets work?",
    a: "Targets use double progression. If every working set reached the top of your rep range last time, your target adds your chosen increment. If not, it keeps the weight and aims for more reps. They’re suggestions: nothing counts until you confirm a set.",
  },
  {
    q: "Can I log supersets?",
    a: "Yes. In the workout editor, tap “Superset with next” to pair an exercise with the one after it (link a third for a tri-set). During the workout they’re grouped as A1, A2, and the rest timer only starts once you’ve done a set of each. History, records and targets stay per exercise.",
  },
  {
    q: "Can I train with a friend?",
    a: "Yes. Plan a group workout from one of your workouts, or build one on the spot, and share the link. Friends join (signing up first if they’re new), and at the gym everyone starts the same plan on their own phone. You’ll see who’s training and who’s finished. Nobody sees anyone else’s weights or reps.",
  },
  {
    q: "Who can see my workouts?",
    a: (
      <>
        Only you. There are no public profiles and no feed. Sharing a split or a group workout shares the plan, never your numbers. You can export everything as a spreadsheet or JSON, or delete your account, at any time.{" "}
        <Link href="/privacy" className="text-accent-text underline underline-offset-4">Privacy notice</Link>
      </>
    ),
  },
];

const COST_FREE = "Setmodo is free during early access, with no card needed. If pricing ever changes, you’ll hear from us first, and nothing is ever charged automatically.";
const COST_PAID = `Every account starts with a 14-day free trial, no card needed. After that it’s ${PLANS.monthly.price} a month or ${PLANS.yearly.price} a year (${YEARLY_PER_MONTH} a month). Prices include VAT. Cancel any time. Nothing you’ve logged is ever deleted for not paying, and you can always export it.`;

/** paidPlans: new sign-ups get a 14-day trial then a paid plan (otherwise: free early access). */
export function Landing({ paidPlans = false, ios = false }: { paidPlans?: boolean; ios?: boolean }) {
  const faq = [...FAQ, { q: "What does it cost?", a: paidPlans ? COST_PAID : COST_FREE }];
  return (
    <div className="min-h-dvh overflow-x-clip bg-bg pb-20 text-fg lg:pb-0">
      {/* Navigation */}
      <header className="sticky top-0 z-30 border-b border-line/60 bg-bg/80 pt-safe backdrop-blur-xl">
        <nav aria-label="Main" className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5">
          <Link href="/" aria-label="Setmodo home"><Wordmark size="md" /></Link>
          <div className="hidden items-center gap-8 text-sm text-muted md:flex">
            <a href="#features" className="hover:text-fg">Features</a>
            <a href="#how-it-works" className="hover:text-fg">How it works</a>
            <a href="#pricing" className="hover:text-fg">Pricing</a>
            <a href="#faq" className="hover:text-fg">FAQ</a>
          </div>
          <div className="flex items-center gap-2">
            <TrackedLink track="nav_signin" href="/sign-in" className={buttonClass("ghost", "md", "px-4")}>Sign in</TrackedLink>
            {ios ? (
              <TrackedLink track="nav_app_store" href={APP_STORE_URL} target="_blank" rel="noopener" className={buttonClass("primary", "md", "px-4")}>Get the app</TrackedLink>
            ) : (
              <TrackedLink track="nav_start" href={SIGN_UP} className={buttonClass("primary", "md", "px-4")}>Start free</TrackedLink>
            )}
          </div>
        </nav>
      </header>

      <main>
        {/* Hero: everything that matters fits on the first screen of a phone, including inside
            Instagram's browser (no Safari app banner there). iPhone visitors get the App Store badge
            first; everyone else gets Start free first. */}
        <section className="relative">
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 -top-40 h-[56rem] bg-[radial-gradient(45%_40%_at_50%_70%,rgb(195_237_137/0.20),transparent),radial-gradient(40%_25%_at_50%_15%,rgb(195_237_137/0.10),transparent)] lg:bg-[radial-gradient(45%_50%_at_75%_50%,rgb(195_237_137/0.18),transparent)]" />
          <div className="relative mx-auto grid max-w-6xl items-center gap-8 px-5 pt-6 pb-14 md:pt-16 lg:grid-cols-[1.1fr_1fr] lg:gap-8 lg:pt-20 lg:pb-16">
            <div className="text-center lg:text-left">
              <a href="#rest-timer" className="inline-flex items-center gap-2 rounded-full border border-line bg-surface py-1.5 pr-3.5 pl-1.5 text-[13px] font-semibold">
                <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] tracking-[0.06em] text-accent-ink">NEW</span>
                Rest timer on your iPhone lock screen <span aria-hidden="true">⏱️</span>
              </a>
              <h1 className="mt-5 text-[2.75rem] leading-[0.98] font-extrabold tracking-[-0.055em] text-balance sm:text-6xl lg:text-[4.5rem]">
                Know exactly what to lift <span className="text-accent-text">next.</span>
              </h1>
              <p className="mx-auto mt-4 max-w-md text-[17px] leading-snug text-muted lg:mx-0 lg:max-w-xl lg:text-xl">
                Last time’s numbers beside every set. It tells you when to add weight.
              </p>
              <div id="hero-cta" className="mt-6 flex flex-col items-center gap-3 lg:items-start">
                {ios ? (
                  <>
                    <AppStoreBadge track="hero_app_store" large />
                    {/* Not everyone will install an app from an ad: two ways in without the App Store. */}
                    <p className="text-sm text-fg/80">
                      or <TrackedLink track="hero_try" href="/try" className="underline underline-offset-4">try a workout, no sign-up</TrackedLink>
                      {" · "}
                      <TrackedLink track="hero_start_web" href={SIGN_UP} className="underline underline-offset-4">start on the web</TrackedLink>
                    </p>
                  </>
                ) : (
                  <>
                    <div className="flex w-full flex-col items-center gap-3 sm:w-auto sm:flex-row">
                      <Cta track="hero_start" className="w-full sm:w-auto" label="Start training free" />
                      <AppStoreBadge track="hero_app_store" />
                    </div>
                    <p className="text-sm text-fg/80">
                      or <TrackedLink track="hero_try" href="/try" className="underline underline-offset-4">try a workout, no sign-up</TrackedLink>
                    </p>
                  </>
                )}
              </div>
              <p className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1 text-[13px] text-faint lg:justify-start">
                {[paidPlans ? "14 days free" : "Free during early access", "No card", "Works offline"].map((t) => (
                  <span key={t}><span className="text-accent-text">✓</span> {t}</span>
                ))}
              </p>
            </div>
            <div className="relative mx-auto w-full max-w-[19rem] sm:max-w-[21rem]">
              <IPhone src="/landing/logger.png" alt="The Setmodo workout logger: bench press with last time’s numbers beside every set" priority />
              <span aria-hidden="true" className="absolute top-[9%] -right-6 rotate-[4deg] rounded-2xl bg-white px-4 py-2.5 text-[20px] font-extrabold text-[#131416] shadow-[0_18px_40px_rgb(0_0_0/0.55)] sm:-right-10">+2.5 kg 🎯</span>
              <span aria-hidden="true" className="absolute top-[25.5%] -left-6 -rotate-[4deg] rounded-2xl bg-accent px-3.5 py-2.5 text-[18px] font-extrabold text-accent-ink shadow-[0_18px_40px_rgb(0_0_0/0.55)] sm:-left-12">Last time: 67.5 × 10</span>
            </div>
          </div>
        </section>
        <StickyGetApp watchId="hero-cta">
          {ios ? (
            <div className="flex items-center gap-3">
              <AppStoreBadge track="sticky_app_store" />
              <p className="min-w-0 flex-1 text-[13px] leading-tight"><span className="font-semibold">{paidPlans ? "Free for 14 days" : "Free during early access"}</span><br /><span className="text-muted">No card needed</span></p>
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <p className="min-w-0 flex-1 text-[13px] leading-tight"><span className="font-semibold">{paidPlans ? "Free for 14 days" : "Free during early access"}</span><br /><span className="text-muted">No card needed</span></p>
              <Cta track="sticky_start" className="px-5" label="Start free" />
            </div>
          )}
        </StickyGetApp>

        {/* Core benefits */}
        <section aria-label="Why Setmodo" className="mx-auto max-w-6xl px-5 pb-16">
          <ul className="grid gap-4 md:grid-cols-3">
            {BENEFITS.map(({ icon: Icon, ...b }) => (
              <li key={b.href}>
                <a href={b.href} className="block h-full rounded-3xl border border-line bg-surface p-6 transition hover:border-accent-text/40">
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent-soft text-accent-text"><Icon size={22} /></span>
                  <h2 className="mt-4 text-xl font-semibold tracking-tight">{b.title}</h2>
                  <p className="mt-2 leading-relaxed text-muted">{b.body}</p>
                </a>
              </li>
            ))}
          </ul>
        </section>

        {/* Facts */}
        <section aria-label="At a glance" className="border-y border-line bg-surface/50">
          <ul className="mx-auto grid max-w-6xl grid-cols-2 gap-x-6 gap-y-5 px-5 py-7 md:grid-cols-4">
            {FACTS.map(({ icon: Icon, label }) => (
              <li key={label} className="flex items-center justify-center gap-2.5 text-sm font-medium text-fg/90 md:text-[15px]">
                <Icon size={18} className="shrink-0 text-accent-text" /> {label}
              </li>
            ))}
          </ul>
        </section>

        {/* How it works */}
        <section id="how-it-works" className="scroll-mt-20 mx-auto max-w-6xl px-5 py-24">
          <div className="mx-auto max-w-2xl text-center">
            <Eyebrow>How it works</Eyebrow>
            <h2 className="mt-4 text-3xl font-bold tracking-[-0.03em] text-balance sm:text-5xl">Plan it. Log it. Beat it.</h2>
            <p className="mt-4 text-lg text-muted">Three steps, every session, and the app does the remembering.</p>
          </div>
          <ol className="mt-14 grid gap-5 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title} className="rounded-3xl border border-line bg-surface p-7">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-accent font-bold text-accent-ink tabular">{i + 1}</span>
                <h3 className="mt-5 text-xl font-semibold tracking-tight">{s.title}</h3>
                <p className="mt-2 leading-relaxed text-muted">{s.body}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Feature sections */}
        <div id="features" className="scroll-mt-20">
          {FEATURES.map((f, i) => (
            <section key={f.title} id={f.id} className={cx("scroll-mt-20 border-t border-line", i % 2 === 1 && "bg-surface/40")}>
              <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 py-20 md:grid-cols-2 md:gap-16 md:py-28">
                <div className={cx(i % 2 === 1 && "md:order-2")}>
                  <Eyebrow>{f.eyebrow}</Eyebrow>
                  <h2 className="mt-4 text-3xl font-bold tracking-[-0.03em] text-balance sm:text-[2.75rem] sm:leading-[1.08]">{f.title}</h2>
                  <p className="mt-5 text-lg leading-relaxed text-muted">{f.body}</p>
                  <ul className="mt-7 space-y-3">
                    {f.points.map((p) => (
                      <li key={p} className="flex gap-3">
                        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-text"><IconCheck size={14} /></span>
                        <span className="text-fg/90">{p}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="relative mx-auto w-full max-w-[19rem]">
                  <div aria-hidden="true" className="absolute inset-0 -z-0 scale-110 rounded-full bg-[radial-gradient(closest-side,rgb(195_237_137/0.14),transparent)]" />
                  <Phone src={f.src} alt={f.alt} className="relative" />
                </div>
              </div>
            </section>
          ))}
        </div>

        {/* Feature grid */}
        <section className="border-t border-line">
          <div className="mx-auto max-w-6xl px-5 py-24">
            <div className="mx-auto max-w-2xl text-center">
              <Eyebrow>And the details</Eyebrow>
              <h2 className="mt-4 text-3xl font-bold tracking-[-0.03em] text-balance sm:text-5xl">Made for real gym sessions.</h2>
            </div>
            <ul className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {GRID.map(({ icon: Icon, title, body }) => (
                <li key={title} id={GRID_IDS[title]} className="scroll-mt-24 rounded-3xl border border-line bg-surface p-7">
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent-soft text-accent-text"><Icon size={22} /></span>
                  <h3 className="mt-5 text-lg font-semibold tracking-tight">{title}</h3>
                  <p className="mt-2 leading-relaxed text-muted">{body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <Compare className="border-t border-line bg-surface/40" />

        <Founder className="border-t border-line" />

        {/* Pricing */}
        <section id="pricing" className="scroll-mt-20 border-t border-line bg-surface/40">
          <PricingSeen />
          <div className="mx-auto max-w-6xl px-5 py-24">
            <div className="mx-auto max-w-2xl text-center">
              <Eyebrow>Pricing</Eyebrow>
              <h2 className="mt-4 text-3xl font-bold tracking-[-0.03em] text-balance sm:text-5xl">{paidPlans ? "Try it free for 14 days." : "Free during early access."}</h2>
              <p className="mt-4 text-lg text-muted">{paidPlans ? "Every feature from day one. No card needed to start." : "Every feature, no card, no catch."}</p>
            </div>
            {paidPlans ? (
              <div className="mx-auto mt-12 grid max-w-3xl gap-5 md:grid-cols-2">
                <PriceCard
                  highlight
                  title="Yearly"
                  badge={`Save ${YEARLY_SAVING_PCT}%`}
                  price={PLANS.yearly.price}
                  per="/ year"
                  note={`Just ${YEARLY_PER_MONTH} a month`}
                />
                <PriceCard title="Monthly" price={PLANS.monthly.price} per="/ month" note="Cancel any time" />
              </div>
            ) : (
              <div className="mx-auto mt-12 max-w-md rounded-[2rem] border border-accent-text/40 bg-surface p-8 shadow-[0_0_0_6px_rgb(195_237_137/0.06)]">
                <div className="flex items-baseline justify-between gap-4">
                  <h3 className="text-xl font-semibold">Setmodo</h3>
                  <span className="rounded-full bg-accent-soft px-3 py-1 text-xs font-semibold text-accent-text">Early access</span>
                </div>
                <p className="mt-4"><span className="text-5xl font-bold tracking-tight">Free</span></p>
                <Included />
                <Cta track="pricing_start" className="mt-8 w-full" label="Start training free" />
                <p className="mt-4 text-center text-sm text-faint">If pricing ever changes, you’ll hear from us first.</p>
              </div>
            )}
            {paidPlans ? (
              <div className="mx-auto mt-8 max-w-3xl text-center">
                <Cta track="pricing_start" label="Start your free trial" />
                <p className="mt-4 text-sm text-faint">After 14 days, choose a plan to keep logging new workouts. Your history stays viewable and exportable either way. Prices include VAT, with a 14-day money-back guarantee.</p>
              </div>
            ) : null}
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="scroll-mt-20 border-t border-line">
          <div className="mx-auto max-w-3xl px-5 py-24">
            <div className="text-center">
              <Eyebrow>FAQ</Eyebrow>
              <h2 className="mt-4 text-3xl font-bold tracking-[-0.03em] sm:text-5xl">Questions, answered.</h2>
            </div>
            <div className="mt-12 divide-y divide-line rounded-3xl border border-line bg-surface">
              {faq.map(({ q, a }) => (
                <details key={q} className="group px-6 py-5 [&_summary::-webkit-details-marker]:hidden">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-lg font-medium">
                    {q}
                    <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-2 text-muted transition group-open:rotate-45">+</span>
                  </summary>
                  <p className="mt-3 leading-relaxed text-muted">{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Final call to action */}
        <section className="border-t border-line">
          <div className="relative mx-auto max-w-6xl px-5 py-24">
            <div className="relative overflow-hidden rounded-[2.5rem] bg-accent px-6 py-16 text-center text-accent-ink sm:px-12">
              <h2 className="text-3xl font-bold tracking-[-0.03em] text-balance sm:text-5xl">Your next PR starts with your next set.</h2>
              <p className="mx-auto mt-4 max-w-xl text-lg text-accent-ink/80">Set up your split in under a minute. {paidPlans ? "14 days free, no card needed." : "Free during early access."}</p>
              <TrackedLink track="final_start" href={SIGN_UP} className="mt-8 inline-flex h-14 items-center justify-center gap-2 rounded-2xl bg-[#131416] px-8 text-[17px] font-semibold text-[#eaebed] transition hover:bg-black">
                Start training free <IconArrowUpRight size={18} />
              </TrackedLink>
            </div>
          </div>
        </section>
      </main>

      <ScrollDepth />
      <footer className="border-t border-line pb-safe">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 pt-10 pb-6 text-sm text-muted sm:flex-row sm:items-center sm:justify-between">
          <div>
            <Wordmark size="sm" className="text-fg" />
            <p className="mt-1 text-faint">Workout planner &amp; tracker</p>
          </div>
          <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2">
            <Link href="/sign-in" className="hover:text-fg">Sign in</Link>
            <Link href="/privacy" className="hover:text-fg">Privacy</Link>
            <Link href="/terms" className="hover:text-fg">Terms</Link>
            <a href={`mailto:${CONTACT_EMAIL}`} className="hover:text-fg">Contact</a>
          </nav>
          <p className="text-faint">© {new Date().getFullYear()} {COMPANY.name}</p>
        </div>
        <p className="mx-auto max-w-6xl px-5 pb-10 text-xs leading-relaxed text-faint">Contact: <a href={`mailto:${CONTACT_EMAIL}`} className="underline underline-offset-2">{CONTACT_EMAIL}</a>. {COMPANY_LINE}</p>
      </footer>
    </div>
  );
}

const INCLUDED = ["Unlimited splits, workouts and history", "Targets, records and progress charts", "Group workouts with friends", "Offline logging and rest timer", "Kilograms or pounds, export any time"];

function Included() {
  return (
    <ul className="mt-7 space-y-3">
      {INCLUDED.map((p) => (
        <li key={p} className="flex gap-3">
          <IconCheck size={18} className="mt-0.5 shrink-0 text-accent-text" />
          <span className="text-fg/90">{p}</span>
        </li>
      ))}
    </ul>
  );
}

function PriceCard({ title, price, per, note, badge, highlight }: { title: string; price: string; per: string; note: string; badge?: string; highlight?: boolean }) {
  return (
    <div className={cx("rounded-[2rem] border bg-surface p-8", highlight ? "border-accent-text/50 shadow-[0_0_0_6px_rgb(195_237_137/0.06)]" : "border-line")}>
      <div className="flex items-baseline justify-between gap-4">
        <h3 className="text-xl font-semibold">{title}</h3>
        {badge ? <span className="rounded-full bg-accent px-3 py-1 text-xs font-semibold text-accent-ink">{badge}</span> : null}
      </div>
      <p className="mt-4"><span className="text-5xl font-bold tracking-tight">{price}</span> <span className="text-muted">{per}</span></p>
      <p className="mt-1 text-sm text-muted">{note}</p>
      <Included />
    </div>
  );
}
