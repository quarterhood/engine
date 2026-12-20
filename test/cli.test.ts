// The verifier as a person runs it: a separate process, its printed result and its exit code.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const BIN = fileURLToPath(new URL("../bin/verify.ts", import.meta.url));
const FILE = fileURLToPath(new URL("../fixtures/coin-stack.json", import.meta.url));
const fixture = JSON.parse(readFileSync(FILE, "utf8"));
const dir = mkdtempSync(join(tmpdir(), "quarterhood-"));
test.after(() => rmSync(dir, { recursive: true, force: true }));

const run = (args: string[], env: Record<string, string> = {}) =>
  new Promise<{ code: number; out: string }>((done) => {
    execFile(process.execPath, [BIN, ...args], { env: { ...process.env, ...env } }, (err, stdout, stderr) => done({ code: err ? Number(err.code) : 0, out: stdout + stderr }));
  });
let n = 0;
const file = (v: unknown) => {
  const p = join(dir, `${n++}.json`);
  writeFileSync(p, typeof v === "string" ? v : JSON.stringify(v));
  return p;
};

test("a matching file: MATCH, exit 0", async () => {
  const r = await run(["--file", FILE]);
  assert.equal(r.code, 0);
  assert.match(r.out, /score 110 · frames 728 · hash 94b79f1e/);
  assert.match(r.out, /^MATCH$/m);
});

test("a changed score, frame count, hash or input: MISMATCH, exit 1", async () => {
  const e = fixture.expect;
  const changed = [
    { ...fixture, expect: { ...e, score: e.score + 10 } },
    { ...fixture, expect: { ...e, frames: e.frames + 1 } },
    { ...fixture, expect: { ...e, hash: (e.hash + 1) >>> 0 } },
    { ...fixture, events: fixture.events.slice(0, -1) },
    { ...fixture, seed: (fixture.seed + 1) >>> 0 },
    { ...fixture, events: [...fixture.events, [35999, 1]] },
  ];
  for (const f of changed) {
    const r = await run(["--file", file(f)]);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /^MISMATCH$/m);
  }
});

test("no expected result: says so, exit 4, never MATCH", async () => {
  const { expect: _e, ...rest } = fixture;
  const r = await run(["--file", file(rest)]);
  assert.equal(r.code, 4);
  assert.match(r.out, /Replayed, no reference supplied/);
  assert.doesNotMatch(r.out, /MATCH/);
});

test("a malformed file or expectation: exit 2", async () => {
  const bad = [
    "{not json",
    { ...fixture, expect: null },
    { ...fixture, expect: { score: 110 } },
    { ...fixture, expect: { score: "110", frames: 728, hash: 2495061790 } },
    { ...fixture, expect: { ...fixture.expect, hash: -1 } },
    { ...fixture, seed: "abc" },
    { ...fixture, events: "none" },
    { ...fixture, game: "no-such-game" },
    { ...fixture, game: undefined },
    [],
  ];
  for (const f of bad) {
    const r = await run(["--file", file(f)]);
    assert.equal(r.code, 2, JSON.stringify(f)?.slice(0, 80) + r.out);
    assert.doesNotMatch(r.out, /^MATCH$/m);
  }
  assert.equal((await run([])).code, 2);
  assert.equal((await run(["--file"])).code, 2);
  assert.equal((await run(["--file", join(dir, "missing.json")])).code, 2);
});

test("rules this copy doesn't have: exit 5", async () => {
  const r = await run(["--file", file({ ...fixture, version: { engine: "1", rules: "99", track: null } })]);
  assert.equal(r.code, 5);
  assert.match(r.out, /rules 99/);
});

test("a run from a server: match, changed score, no inputs, unknown id, server error, no network", async () => {
  const id = "a".repeat(32);
  let mode = "ok";
  const server = createServer((req, res) => {
    const json = (status: number, body: unknown) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    if (mode === "unknown") return json(404, { error: "not_found" });
    if (mode === "down") return json(503, { error: "internal" });
    if (req.url!.endsWith("/inputs")) return mode === "no_inputs" ? json(404, { error: "no_inputs" }) : json(200, { seed: fixture.seed, events: fixture.events });
    const version = mode === "old" ? undefined : { engine: "1", rules: "1", track: null, recorded: true };
    json(200, { game: "coin-stack", mode: "ranked", week: "2026-11-23", ...fixture.expect, score: mode === "changed" ? 999 : fixture.expect.score, version });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const api = { QUARTERHOOD_API: `http://127.0.0.1:${(server.address() as { port: number }).port}` };
  const at = (m: string) => ((mode = m), run([id], api));
  const ok = await at("ok");
  assert.equal(ok.code, 0, ok.out);
  const old = await at("old");
  assert.equal(old.code, 0);
  assert.match(old.out, /first version assumed/);
  assert.equal((await at("changed")).code, 1);
  const none = await at("no_inputs");
  assert.equal(none.code, 3);
  assert.match(none.out, /score 110 is stored, but its inputs were never kept/);
  const unknown = await at("unknown");
  assert.equal(unknown.code, 3);
  assert.match(unknown.out, /no public run/);
  assert.match((await at("down")).out, /answered 503/);
  await new Promise((done) => server.close(done));
  const gone = await run([id], api);
  assert.equal(gone.code, 3);
  assert.match(gone.out, /couldn't reach/);
});
