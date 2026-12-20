// Inputs come from strangers: every malformed list must be refused, on every board, without running for long.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { replay } from "../src/engine.ts";
import { REGISTRY } from "../src/games/index.ts";
import { implementationFor } from "../src/versions.ts";

const bad = (max: number, action: number): [string, unknown[]][] => [
  ["unknown action", [[5, 99999]]],
  ["action as text", [[5, "1"]]],
  ["negative frame", [[-1, action]]],
  ["half frame", [[1.5, action]]],
  ["frame not a number", [[NaN, action]]],
  ["infinite frame", [[Infinity, action]]],
  ["frame past the limit", [[max, action]]],
  ["unsorted", [[20, action], [10, action]]],
  ["empty pair", [[]]],
  ["three values", [[5, action, 1]]],
  ["null", [null]],
  ["object", [{ 0: 5, 1: action, length: 2 }]],
  ["text", ["5,1"]],
  ["too many inputs", Array.from({ length: max + 1 }, () => [0, action])],
];

for (const [id, e] of Object.entries(REGISTRY)) {
  test(`malformed inputs are refused: ${id}`, () => {
    const g = e.game as { maxFrames: number; actions: readonly number[] };
    for (const [name, events] of bad(g.maxFrames, g.actions[0])) assert.equal(replay(e.game, 1, events as never, e.hash).ok, false, name);
  });
}

type Vector = { game: string; seed: number; version: { engine: string; rules: string; track: string }; events: [number, number][]; expect: { score: number; frames: number; hash: number } };
const vectors: Vector[] = JSON.parse(readFileSync(new URL("../fixtures/kart-tracks.json", import.meta.url), "utf8"));
for (const v of vectors) {
  test(`Cobble Kart vector, three laps: ${v.version.track}`, () => {
    const impl = implementationFor(v.game, v.version);
    assert.ok(impl.ok);
    const r = replay(impl.entry.game, v.seed, v.events, impl.entry.hash);
    assert.ok(r.ok);
    assert.deepEqual({ score: r.score, frames: r.frames, hash: r.hash >>> 0 }, v.expect);
    const late = replay(impl.entry.game, v.seed, v.events.map(([f, a]) => [f + 1, a] as const), impl.entry.hash);
    assert.ok(!late.ok || late.hash !== r.hash, "one frame later must not give the same result");
  });
}

test("versions: unknown game and unavailable rules are told apart", () => {
  assert.deepEqual(implementationFor("toString", { engine: null, rules: null, track: null }), { ok: false, reason: "unknown_game" });
  assert.deepEqual(implementationFor("coin-stack", { engine: "1", rules: "2", track: null }), { ok: false, reason: "unsupported_version" });
  const old = implementationFor("kart-square", { engine: null, rules: null, track: null });
  assert.ok(old.ok && !old.recorded && old.version.track === "square-1");
});
