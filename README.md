# quarterhood-engine

The game code behind [Quarterhood](https://quarterhood.com), a skill arcade on Robinhood Chain, and a verifier
for any scored run.

Quarterhood never trusts a score from a browser. When a run starts, the server deals a random seed. The browser
records inputs only: the frame each press landed on and an action code. When the run ends, the server replays
those inputs from the seed with this exact code and stores the score it computes, with the frame count and a hash
of the final state. This repository is that code, so you can do the same replay yourself.

## Verify a run

Start with the recorded run in this repository. It needs no network and no install, only Node 23.6 or later:

```
git clone https://github.com/quarterhood/engine.git && cd engine
node bin/verify.ts --file fixtures/coin-stack.json
```

```
rules   engine 1 · rules 1 (not recorded with the run, first version assumed)
seed    9e6f529f · 7 inputs
replay  score 110 · frames 728 · hash 94b79f1e
file    score 110 · frames 728 · hash 94b79f1e
MATCH
```

`file` is the result stored next to the inputs in the fixture. Change one input and the last line says `MISMATCH`.

For a run on the site, take its id from a replay page or a board's "Watch" link:

```
node bin/verify.ts <run id or replay link>
```

| Exit code | Meaning |
| --- | --- |
| 0 | `MATCH`: score, frames and hash are the same |
| 1 | `MISMATCH`: the replay gave another result, or refused the inputs |
| 2 | Bad arguments, or a file that can't be read as a run |
| 3 | Not available: unknown id, run not public, inputs never kept, or no network |
| 4 | Replayed, but the file has no expected result to compare with |
| 5 | The run used rules this copy doesn't have |

The same data over HTTP:

- `GET https://quarterhood.com/api/run/<id>`: game, mode, week, seed, score, frames, hash, versions, player
- `GET https://quarterhood.com/api/run/<id>/inputs`: `{ "seed": n, "events": [[frame, action], …] }`

Or in a browser: `https://quarterhood.com/verify?r=<id>`.

## What is in here

- `src/engine.ts`: the deterministic core. `Rng` (xorshift32), the `Game` interface, `replay()` and the state hash.
- `src/games/*.ts`: one simulation per game (Coin Stack, Hood Dash, Bullseye Wind, Vine Swing, Reef Dive,
  Dune Skimmer, Harbor Brawl, Drone Range, Frost Curling, Cobble Kart). `index.ts` maps a game id to its code.
- `src/versions.ts`: the engine, rules and track versions, and which code replays each of them.
- `src/testing/bots.ts`: noisy test players and the replay batch.
- `bin/verify.ts`: the verifier.

Every simulation uses integers only: no `Math.sin`, no floating-point state. That is what lets V8, JavaScriptCore
and workerd reach the same state on the same frame.

## What is not in here

Rendering, sound, the website and the server's secrets. The `flags()` checks in `src/games/index.ts` are public:
they mark runs that look scripted, and those runs wait for a person to review them before they reach a board.
Ranked top-3 scores from players with fewer than 5 scored runs also wait for review.

## Weekly boards on Robinhood Chain

`contracts/src/QuarterhoodBoards.sol` locks each finished week. Deployed on Robinhood Chain (chain id 4663) at
[`0x5b557ae99c91ddA8cca6fBADB86AD5a195a9Ad02`](https://robinhoodchain.blockscout.com/address/0x5b557ae99c91ddA8cca6fBADB86AD5a195a9Ad02),
source verified on Sourcify (exact match), operator `0x29bD9C93996A9A3d5ECcCD2EdFFdad939525afE7`. Every Monday after the payout, the site hashes the
top 25 rows of every ranked board (game, mode, rank, player, score, run id, replay hash) into one Merkle root, and
the operator wallet writes it with `commit(week, root, boards, rows)`. A week can be committed once and never
changed. The contract holds no funds and has no upgrade path.

- Leaf: `keccak256(keccak256(abi.encode(week, game, mode, rank, player, score, runId, replayHash)))`, with `week`,
  `game` and `mode` as left-aligned bytes32 strings. Pairs are hashed sorted (OpenZeppelin style).
- `GET https://quarterhood.com/api/commits/<week>` returns the rows and root; `/proof?run=<id>` returns a row's leaf
  and proof for `verify(week, leaf, proof)` on the contract.
- `cd contracts && forge install foundry-rs/forge-std@v1.17.0 --no-git && forge test` (forge-std is the only
  dependency and is not vendored; the tests include a check that the site's TypeScript tree matches the contract).

## Tests

```
node --test "test/*.test.ts"
```

- `fixtures/golden.json` pins the score, frame count and state hash of fixed inputs for every game.
- `fixtures/coin-stack.json` is a run played on the site. `fixtures/kart-tracks.json` holds a full three-lap drive
  on each Cobble Kart circuit.
- `test/batch.test.ts` has bots play 100 runs on each of the 12 boards, replays every run, and checks that damaged
  copies are refused. The totals go to `results/replay-batch.json`, which CI keeps as an artifact. These are
  engineering tests with bots, not player activity.
- `test/cli.test.ts` runs the verifier against matching, changed, incomplete and malformed files.

A rule change that alters any result fails the tests. It can only land on purpose, with a new version number, so
runs from the old version keep the code they were played with. [docs/flags.md](docs/flags.md) explains what the
scripted-run flags mean. See [CONTRIBUTING.md](CONTRIBUTING.md) before changing a game, and
[SECURITY.md](SECURITY.md) to report a way to fake a score.

## License

MIT
