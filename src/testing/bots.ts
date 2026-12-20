// Noisy bots that play every game, and the batch that replays what they played. The site's checks and the public
// engine repository both run this file. Bot runs are engineering tests, never player activity.
import { Recorder, Rng, replay, type Game, type InputEvent } from "../engine.ts";
import { REGISTRY } from "../games/index.ts";
import { ACTION_DROP, FP as CFP, type CoinStackState } from "../games/coinstack.ts";
import { ACTION_JUMP, FP as HFP, RUNNER_W, type HoodDashState } from "../games/hooddash.ts";
import { ACTION_SHOOT, previewHit, type BullseyeState } from "../games/bullseye.ts";
import { ACT, TRACKS, type KartState } from "../games/kart.ts";
import { ACT as VACT, type VineSwingState } from "../games/vineswing.ts";
import { ACT as CACT, aimAt as cAim, powerAt as cPow, type CurlingState } from "../games/curling.ts";
import { ACT as XACT, FP as XFP, shotAction, type DronesState } from "../games/drones.ts";
import { ACT as BACT, type BrawlState } from "../games/brawl.ts";
import { ACT as DACT, FP as DFP, type DuneState } from "../games/dune.ts";
import { ACT as RACT, SURFACE_Y, jellyY, type ReefDiveState } from "../games/reefdive.ts";

import { ENGINE_VERSION, RULES_VERSION, TRACK_VERSION } from "../versions.ts";

type Bot<S> = (s: S, noise: Rng, skill: number) => number[];
// Cobble Kart: steer at a point a few segments ahead; low skill looks too near and wobbles.
const kartBot: Bot<KartState> = (s, n, skill) => {
  const t = TRACKS[s.track];
  const cnt = t.pts.length / 2;
  const i = (s.seg + 2 + (10 - skill) / 3 + n.int(0, 2)) % cnt | 0;
  const want = Math.atan2(t.pts[2 * i + 1] - s.y / 256, t.pts[2 * i] - s.x / 256);
  let d = want - (s.head / 1024) * Math.PI * 2;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  const dead = 0.04 + skill * 0.01;
  const wl = d < -dead, wr = d > dead;
  const acts: number[] = [];
  if (wl !== s.left) acts.push(wl ? ACT.leftDown : ACT.leftUp);
  if (wr !== s.right) acts.push(wr ? ACT.rightDown : ACT.rightUp);
  return acts;
};

export const bots: Record<string, Bot<any>> = {
  "coin-stack": (s: CoinStackState, n, skill) => {
    const top = s.stack[s.stack.length - 1];
    const w = (s as any).__aim ?? ((s as any).__aim = n.int(-skill, skill) * CFP);
    if (!s.falling && Math.abs(s.carrierX - (top + w)) < s.speed) {
      (s as any).__aim = n.int(-skill, skill) * CFP;
      return [ACTION_DROP];
    }
    return n.int(0, 300) === 0 ? [ACTION_DROP] : [];
  },
  "hood-dash": (s: HoodDashState, n, skill) => {
    const x = Math.floor(s.x / HFP);
    const r = s.roofs.find((q) => x + RUNNER_W > q.x0 && x < q.x1);
    const speed = s.speed / HFP;
    const lead = 6 + n.int(-skill, skill) + Math.floor(speed * 2);
    const acts: number[] = [];
    if (s.grounded && r) {
      const next = s.roofs[s.roofs.indexOf(r) + 1];
      const edgeAhead = r.x1 - (x + RUNNER_W) < lead;
      const chimneyAhead = r.chimney >= 0 && r.chimney - (x + RUNNER_W) > 0 && r.chimney - (x + RUNNER_W) < lead + 10;
      if (edgeAhead || chimneyAhead || (next && next.y < r.y - 10 && r.x1 - x < lead + 20)) acts.push(ACTION_JUMP);
    } else if (!s.grounded && s.airJump && s.vy > 0 && Math.floor(s.y / HFP) > 196 - skill) acts.push(ACTION_JUMP);
    return acts;
  },
  "bullseye-wind": (s: BullseyeState, n, skill) => {
    if (s.phase !== "aim") return n.int(0, 200) === 0 ? [ACTION_SHOOT] : [];
    const hit = previewHit(s, s.aim);
    const want = (s as any).__off ?? ((s as any).__off = n.int(-skill, skill));
    if (hit !== null && Math.abs(hit - (s.target.y + want)) <= 2) {
      (s as any).__off = n.int(-skill, skill);
      return [ACTION_SHOOT];
    }
    return [];
  },
  "vine-swing": (s: VineSwingState, n, skill) => {
    // let go on the forward swing past a jittery angle; hold again straight away to catch the next vine
    const want = ((30 + skill * 3 + n.int(-12, 12)) * (1 << 20)) / 360;
    if (s.mode === "swing" && s.w > 0 && s.ang > want) return [VACT.release];
    if (s.mode === "fly" && !s.holding) return [VACT.hold];
    return [];
  },
  "reef-dive": (s: ReefDiveState, n, skill) => {
    // aim for a depth that clears the next obstacle, with jitter; head up when air runs low
    const hx = s.x / 256;
    const o = s.obstacles.find((o) => o.x + 12 > hx);
    let want = SURFACE_Y + 20;
    if (o?.kind === "hook") want = o.depth + 18;
    else if (o?.kind === "coral") want = o.top - 18;
    else if (o) want = jellyY(o, s.frame) > 128 ? jellyY(o, s.frame) - 30 : jellyY(o, s.frame) + 30;
    if (s.air < 200 && o && o.x - hx > 30) want = SURFACE_Y;
    want += n.int(-14 + skill, 14 - skill);
    const dive = s.y / 256 < want;
    return dive !== s.holding ? [dive ? RACT.dive : RACT.rise] : [];
  },
  "dune-skimmer": (s: DuneState, n, skill) => {
    // steer away from the nearest thing ahead in the lane, with a jittery reaction distance
    const px = s.x / DFP, pz = s.z / DFP;
    const near = s.things.find((t) => t.kind !== "crystal" && t.z > pz && t.z - pz < 40 + skill * 6 + n.int(-10, 10));
    let want = 0;
    if (near) {
      const cx = near.kind === "arch" ? near.x : near.x;
      if (near.kind === "arch") want = Math.abs(px - cx) > 6 ? (px < cx ? 1 : -1) : 0;
      else if (Math.abs(px - cx) < 18) want = px < cx ? -1 : 1;
    }
    const out: number[] = [];
    if ((want === -1) !== s.left) out.push(s.left ? DACT.leftUp : DACT.leftDown);
    if ((want === 1) !== s.right) out.push(s.right ? DACT.rightUp : DACT.rightDown);
    return out;
  },
  "harbor-brawl": (s: BrawlState, n, skill) => {
    // guard on the tell with a skill-based lag, jab openings, sometimes mash
    const left = s.fLen - s.ft;
    const g = (on: boolean) => (on === s.guard ? [] : [on ? BACT.guardDown : BACT.guardUp]);
    if (s.f === "windup" && left <= 4 + (10 - skill) + n.int(-3, 3)) return [...(s.hold >= 0 ? [BACT.punchUp] : []), ...g(true)];
    if (s.f === "windup" || s.f === "strike") return [];
    if (s.guard) return g(false);
    if (s.p !== "idle") return [];
    if (s.hold >= 0) return s.hold > (s.f === "guard" ? 23 : 2) ? [BACT.punchUp] : [];
    if ((s.f === "stun" || s.f === "recover" || s.f === "guard") && n.int(0, 9) < skill) return [BACT.punchDown];
    return [];
  },
  "drone-range": (s: DronesState, n, skill) => {
    if (s.reloading || s.frame % (44 - skill * 3) !== 0) return [];
    const t = s.drones.filter((d) => d.kind !== "green" || n.int(0, 99) < 4).sort((a, b) => b.r - a.r)[0];
    if (!t) return s.ammo < 3 ? [XACT.reload] : [];
    const err = 12 - skill;
    const u = Math.max(0, Math.min(255, Math.round(t.x / XFP) + n.int(-err, err)));
    const v = Math.max(0, Math.min(255, Math.round(t.y / XFP) + n.int(-err, err)));
    return [shotAction(u, v)];
  },
  "frost-curling": (s: CurlingState, n, skill) => {
    const tol = 40 + (10 - skill) * 30;
    if (s.phase === "aim" && s.t > 11 && Math.abs(cAim(s.t) + s.curl * 200) < tol) return [CACT.down, CACT.up];
    if (s.phase === "power" && s.t > 11 && Math.abs(cPow(s.t) - 400) < tol / 3) return [CACT.down];
    if (s.phase === "slide") {
      const want = n.int(0, 9) < 4;
      return want !== s.holding ? [want ? CACT.down : CACT.up] : [];
    }
    return s.holding ? [CACT.up] : [];
  },
  "kart-square": kartBot,
  "kart-canal": kartBot,
  "kart-clock": kartBot,
};

/** Plays one whole run and returns what a browser would have submitted, with the result it showed. */
export function playBot(id: string, seed: number, skill: number) {
  const { game, hash } = REGISTRY[id];
  const bot = bots[id];
  const noise = new Rng(seed ^ 0xabcdef);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const s: any = (game as Game<any>).init(seed);
  const rec = new Recorder();
  while (!game.over(s)) {
    const acts = bot(s, noise, skill);
    for (const a of acts) rec.push(s.frame, a);
    game.step(s, acts);
  }
  return { state: s, events: rec.events as InputEvent[], score: game.score(s) as number, frames: s.frame as number, hash: hash(s) >>> 0 };
}

export type BatchBoard = {
  board: string; rules: string; track: string | null; runs: number; matched: number; tamperedRefused: number; tamperedTried: number;
  flags: Record<string, number>; score: { min: number; median: number; max: number }; seconds: { median: number; max: number }; failures: string[];
};
/** First seed source of the batch; the same number always plays the same runs. */
export const BATCH_SEED = 20261122;

/** Plays `runs` runs on every board, replays each from its inputs, and tries two tampered copies of every run. */
export function runBatch(runs: number) {
  const boards: BatchBoard[] = [];
  for (const [id, entry] of Object.entries(REGISTRY)) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const game = entry.game as Game<any>;
    const pick = new Rng(BATCH_SEED ^ id.length);
    const b: BatchBoard = { board: id, rules: RULES_VERSION[id], track: TRACK_VERSION[id] ?? null, runs, matched: 0, tamperedRefused: 0, tamperedTried: 0, flags: {}, score: { min: 0, median: 0, max: 0 }, seconds: { median: 0, max: 0 }, failures: [] };
    const scores: number[] = [];
    const secs: number[] = [];
    for (let r = 0; r < runs; r++) {
      const seed = pick.next();
      const skill = pick.int(1, 10);
      const live = playBot(id, seed, skill);
      const rep = replay(game, seed, live.events, entry.hash);
      if (rep.ok && rep.score === live.score && rep.frames === live.frames && rep.hash >>> 0 === live.hash) b.matched++;
      else b.failures.push(`seed ${seed} skill ${skill}: ${rep.ok ? `${rep.score}/${rep.frames}/${rep.hash >>> 0}` : rep.reason} instead of ${live.score}/${live.frames}/${live.hash}`);
      for (const f of entry.flags(live.state, live.events)) b.flags[f] = (b.flags[f] ?? 0) + 1;
      scores.push(live.score);
      secs.push(live.frames / 60);
      for (const bad of [[...live.events, [live.frames + 5, game.actions[0]] as const], [[5, 9] as const]]) {
        b.tamperedTried++;
        if (!replay(game, seed, bad, entry.hash).ok) b.tamperedRefused++;
        else b.failures.push(`seed ${seed} skill ${skill}: tampered inputs accepted`);
      }
    }
    const sort = (a: number[]) => [...a].sort((x, y) => x - y);
    const at = (a: number[]) => sort(a)[a.length >> 1];
    b.score = { min: sort(scores)[0], median: at(scores), max: sort(scores)[runs - 1] };
    b.seconds = { median: Math.round(at(secs)), max: Math.round(sort(secs)[runs - 1]) };
    boards.push(b);
  }
  const sum = (f: (b: BatchBoard) => number) => boards.reduce((n, b) => n + f(b), 0);
  return {
    engine: ENGINE_VERSION, seed: BATCH_SEED, boards, runs: sum((b) => b.runs), matched: sum((b) => b.matched),
    tamperedTried: sum((b) => b.tamperedTried), tamperedRefused: sum((b) => b.tamperedRefused),
    ok: boards.every((b) => !b.failures.length),
  };
}
