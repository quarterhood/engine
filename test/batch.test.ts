// Noisy bots play every board, every run is replayed from its inputs, and two damaged copies of it must be refused.
// Same seeds every time, so the totals can be compared between machines. Writes results/replay-batch.json.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { runBatch } from "../src/testing/bots.ts";

const RUNS = Number(process.env.BATCH_RUNS ?? 100);

test(`${RUNS} bot runs per board replay to the same score, frames and hash`, () => {
  const b = runBatch(RUNS);
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  mkdirSync(new URL("../results/", import.meta.url), { recursive: true });
  const report = { kind: "engineering test with bots, not player activity", package: pkg.version, node: process.version, platform: `${process.platform}-${process.arch}`, utc: new Date().toISOString(), ...b };
  writeFileSync(new URL("../results/replay-batch.json", import.meta.url), JSON.stringify(report, null, 2) + "\n");
  for (const x of b.boards) console.log(`${x.board.padEnd(14)} ${x.matched}/${x.runs} matched  ${x.tamperedRefused}/${x.tamperedTried} damaged refused  flags ${JSON.stringify(x.flags)}`);
  console.log(`${b.matched} of ${b.runs} replays matched across ${b.boards.length} boards`);
  assert.deepEqual(b.boards.flatMap((x) => x.failures), []);
  assert.equal(b.boards.length, 12);
  assert.equal(b.matched, b.runs);
  assert.equal(b.tamperedRefused, b.tamperedTried);
});
