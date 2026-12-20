# Contributing

You need Node 23.6 or later. There is nothing to install.

```
node --test "test/*.test.ts"
```

Contract tests need Foundry: see the README.

## What helps most

- A run that replays to another result in your browser, engine or processor. Use the "Replay mismatch" issue.
- A device where a game can't be played properly. Use the "Device or browser problem" issue.
- Malformed inputs that `replay()` accepts. Follow [SECURITY.md](SECURITY.md) when it changes a score.

## Changing a game

The site and this repository run the same files, so a change here only counts once the site uses it too. Open an
issue first.

1. Integers only in the state. No `Math.sin`, `Math.random`, dates or anything that depends on the machine.
2. Copy the current file to `src/games/archive/` and raise the number in `src/versions.ts`. Old runs keep replaying
   with the old code.
3. Leave the existing fixtures as they are and add new ones for the new version.

Rendering, sound and the website are not in this repository.
