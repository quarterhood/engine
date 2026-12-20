// Which code a run was dealt under. A run keeps these three values, and a replay always uses the implementation they
// name, so a later rule change can't alter an old result.
//
// Changing a game on purpose: copy its current file to games/archive, raise its number here, add the archived copy to
// ARCHIVE, then run `npm run check:rules -- --write`.
import { REGISTRY, type Entry } from "./games/index.ts";

/** The replay loop and random generator in engine.ts. */
export const ENGINE_VERSION = "1";

export const RULES_VERSION: Record<string, string> = {
  "coin-stack": "1",
  "hood-dash": "1",
  "bullseye-wind": "1",
  "vine-swing": "1",
  "reef-dive": "1",
  "dune-skimmer": "1",
  "harbor-brawl": "1",
  "drone-range": "1",
  "frost-curling": "1",
  "kart-square": "1",
  "kart-canal": "1",
  "kart-clock": "1",
};

/** Cobble Kart circuits: the shape of the road, separate from how the kart drives. */
export const TRACK_VERSION: Record<string, string> = {
  "kart-square": "square-1",
  "kart-canal": "canal-1",
  "kart-clock": "clock-1",
};

export type RunVersion = { engine: string | null; rules: string | null; track: string | null };

export const currentVersion = (game: string): RunVersion => ({
  engine: ENGINE_VERSION,
  rules: RULES_VERSION[game] ?? null,
  track: TRACK_VERSION[game] ?? null,
});

const keyOf = (game: string, v: RunVersion) => `${game}|${v.engine}|${v.rules}|${v.track ?? "-"}`;

/** Reviewed copies of older rules, by key. Empty while every game is still on its first version. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ARCHIVE: Record<string, Entry<any>> = {};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const SUPPORTED: Record<string, Entry<any>> = {
  ...ARCHIVE,
  ...Object.fromEntries(Object.keys(REGISTRY).map((g) => [keyOf(g, currentVersion(g)), REGISTRY[g]])),
};

export type Resolved =
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  | { ok: true; entry: Entry<any>; version: RunVersion; recorded: boolean }
  | { ok: false; reason: "unknown_game" | "unsupported_version" };

/**
 * The implementation for a stored run. Runs from before versions were recorded are replayed with the first version
 * and come back with `recorded: false`, so a page can say the version is assumed.
 */
export function implementationFor(game: string, v: RunVersion): Resolved {
  if (!Object.hasOwn(REGISTRY, game)) return { ok: false, reason: "unknown_game" };
  const recorded = v.engine !== null && v.rules !== null;
  const version: RunVersion = recorded ? v : { engine: "1", rules: "1", track: TRACK_VERSION[game] ? `${game.replace("kart-", "")}-1` : null };
  const entry = SUPPORTED[keyOf(game, version)];
  return entry ? { ok: true, entry, version, recorded } : { ok: false, reason: "unsupported_version" };
}
