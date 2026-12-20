#!/usr/bin/env node
// Verify a Quarterhood run without trusting the website: replay its inputs with this repository's game code and
// compare the score, frames and hash with the stored result.
//
//   node bin/verify.ts --file fixtures/coin-stack.json [--game coin-stack]     offline
//   node bin/verify.ts <run id | replay link>                                  fetches the public run
//
// Node 23.6 or later runs TypeScript directly.
import { readFileSync } from "node:fs";
import { replay } from "../src/engine.ts";
import { type RunVersion, implementationFor } from "../src/versions.ts";

export const EXIT = { match: 0, mismatch: 1, badInput: 2, unavailable: 3, noReference: 4, unsupported: 5 } as const;
const USAGE = "usage: node bin/verify.ts <run id | replay link>\n       node bin/verify.ts --file <inputs.json> [--game <game id>]";

const API = process.env.QUARTERHOOD_API ?? "https://quarterhood.com/api";
const hex = (n: number) => (n >>> 0).toString(16).padStart(8, "0");

class Stop extends Error {
  code: number;
  constructor(code: number, message: string) {
    super(message);
    this.code = code;
  }
}

type Result = { score: number; frames: number; hash: number };
type Job = { game: string; seed: number; events: [number, number][]; version: RunVersion; stored: Result | null; from: "file" | "server" };

const isUint32 = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= 0xffffffff;

/** A reference is all three numbers or nothing: a partial one can't prove a match. */
function readExpect(v: unknown): Result | null {
  if (v === undefined) return null;
  const e = v as Partial<Result> | null;
  if (!e || typeof e !== "object" || !isUint32(e.score) || !isUint32(e.frames) || !isUint32(e.hash))
    throw new Stop(EXIT.badInput, 'bad "expect": it needs whole numbers for score, frames and hash');
  return { score: e.score, frames: e.frames, hash: e.hash };
}

function fromFile(args: string[]): Job {
  const path = args[args.indexOf("--file") + 1];
  if (!path || path.startsWith("--")) throw new Stop(EXIT.badInput, USAGE);
  let f: any;
  try {
    f = JSON.parse(readFileSync(path, "utf8"));
  } catch (err) {
    throw new Stop(EXIT.badInput, `can't read ${path}: ${(err as Error).message}`);
  }
  const g = args.indexOf("--game");
  const game = g >= 0 ? args[g + 1] : f?.game;
  if (typeof game !== "string") throw new Stop(EXIT.badInput, "which game? Add --game <game id>");
  if (!isUint32(f?.seed)) throw new Stop(EXIT.badInput, 'bad "seed": a whole number from 0 to 4294967295');
  if (!Array.isArray(f.events)) throw new Stop(EXIT.badInput, 'bad "events": a list of [frame, action] pairs');
  const v = f.version ?? {};
  return { game, seed: f.seed, events: f.events, version: { engine: v.engine ?? null, rules: v.rules ?? null, track: v.track ?? null }, stored: readExpect(f.expect), from: "file" };
}

async function getJson(path: string): Promise<{ status: number; body: any }> {
  try {
    const r = await fetch(`${API}${path}`, { headers: { "user-agent": "quarterhood-verify" }, signal: AbortSignal.timeout(20_000) });
    return { status: r.status, body: await r.json().catch(() => null) };
  } catch (err) {
    throw new Stop(EXIT.unavailable, `couldn't reach ${API}: ${(err as Error).message}. Try again, or verify a saved file with --file.`);
  }
}

async function fromServer(arg: string | undefined): Promise<Job> {
  const id = (arg ?? "").match(/[0-9a-f]{32}/i)?.[0]?.toLowerCase();
  if (!id) throw new Stop(EXIT.badInput, USAGE);
  const run = await getJson(`/run/${id}`);
  if (run.status === 404) throw new Stop(EXIT.unavailable, `no public run ${id}: the id is wrong, or the run is still in review or was not accepted`);
  if (run.status !== 200 || !run.body) throw new Stop(EXIT.unavailable, `the server answered ${run.status}; try again later`);
  const r = run.body;
  console.log(`run     ${id} · ${r.game} · ${r.mode} · week of ${r.week}`);
  const inp = await getJson(`/run/${id}/inputs`);
  if (inp.body?.error === "no_inputs") throw new Stop(EXIT.unavailable, `score ${r.score} is stored, but its inputs were never kept, so it can't be replayed`);
  if (inp.status !== 200 || !Array.isArray(inp.body?.events)) throw new Stop(EXIT.unavailable, `the server answered ${inp.status} for the inputs; try again later`);
  const v = r.version ?? {};
  return { game: r.game, seed: inp.body.seed, events: inp.body.events, version: { engine: v.engine ?? null, rules: v.rules ?? null, track: v.track ?? null }, stored: readExpect({ score: r.score, frames: r.frames, hash: r.hash }), from: "server" };
}

async function main(args: string[]): Promise<number> {
  const job = args.includes("--file") ? fromFile(args) : await fromServer(args[0]);
  const impl = implementationFor(job.game, job.version);
  if (!impl.ok) {
    if (impl.reason === "unknown_game") throw new Stop(EXIT.badInput, `unknown game "${job.game}"`);
    throw new Stop(EXIT.unsupported, `this copy doesn't have the rules the run used (engine ${job.version.engine}, rules ${job.version.rules}, track ${job.version.track ?? "-"}). Update the repository and try again.`);
  }
  console.log(`rules   engine ${impl.version.engine} · rules ${impl.version.rules}${impl.version.track ? ` · track ${impl.version.track}` : ""}${impl.recorded ? "" : " (not recorded with the run, first version assumed)"}`);
  const r = replay(impl.entry.game, job.seed >>> 0, job.events, impl.entry.hash);
  if (!r.ok) {
    console.log(`replay  refused: ${r.reason}`);
    if (!job.stored) return EXIT.badInput;
    console.log("MISMATCH");
    return EXIT.mismatch;
  }
  console.log(`seed    ${hex(job.seed)} · ${job.events.length} inputs`);
  console.log(`replay  score ${r.score} · frames ${r.frames} · hash ${hex(r.hash)}`);
  if (!job.stored) {
    console.log("Replayed, no reference supplied");
    return EXIT.noReference;
  }
  const s = job.stored;
  console.log(`${job.from.padEnd(7)} score ${s.score} · frames ${s.frames} · hash ${hex(s.hash)}`);
  const ok = r.score === s.score && r.frames === s.frames && r.hash >>> 0 === s.hash >>> 0;
  console.log(ok ? "MATCH" : "MISMATCH");
  return ok ? EXIT.match : EXIT.mismatch;
}

main(process.argv.slice(2)).then(
  (code) => (process.exitCode = code),
  (err) => {
    console.error(String(err?.message ?? err));
    process.exitCode = err instanceof Stop ? err.code : EXIT.badInput;
  },
);
