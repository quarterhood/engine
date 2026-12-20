# Changelog

## 1.1.0 (2026-12-20)

- The verifier compares a saved file with the result stored in it, and has a separate exit code for a mismatch, a
  bad file, a missing run, a file without an expected result, and rules this copy doesn't have.
- Runs carry engine, rules and track versions (`src/versions.ts`).
- Replay batch with bots on all 12 boards, with the totals kept as a CI artifact.
- Vectors for the three Cobble Kart circuits, malformed input tests on every board, and tests of the verifier.
- The README example runs offline with the recorded run in this repository.

No game rule changed: every earlier fixture still gives the same score, frame count and hash.

## 1.0.0

- The game code of 12 boards, the verifier, golden replays and the QuarterhoodBoards contract.
