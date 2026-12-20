# Security

Write to hello@quarterhood.com. Please don't open a public issue for something that lets a person fake a score,
read another player's data or change a stored result.

Useful in a report:

- the board, the seed and the inputs, as a file that `node bin/verify.ts --file` can read
- what you expected and what happened
- for the contract: the function, the arguments and the block

In scope: this repository, quarterhood.com and the QuarterhoodBoards contract. Please don't test against other
people's accounts, flood the site, or sign transactions with keys that aren't yours.

A run that looks scripted but replays correctly is not a break of the verifier. Those go to review; see
[docs/flags.md](docs/flags.md).

Only the newest version on `main` gets fixes. There is no paid bounty.
