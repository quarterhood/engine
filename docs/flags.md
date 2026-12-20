# What the flags mean

`flags()` in `src/games/index.ts` marks runs worth a second look. A flag never rejects a run. A flagged ranked run
waits for a person, and the replay result stays the same either way.

In the bot batch (`test/batch.test.ts`, 1,200 runs) two flags come up. Both were checked against the runs behind them:

| Board | Flag | Runs | What caused it |
| --- | --- | --- | --- |
| Bullseye Wind | `perfect_rate` | 5 of 100 | The steadiest test bots (aim error 1 to 3 of 10). They put 25 to 28 of 30 arrows in the ten. The limit is more than 80% tens over at least 15 arrows; bots with an aim error of 4 or more stayed at 67% or less. |
| Cobble Kart, Clock Tower | `input_flood` | 16 of 100 | All 16 runs of the twitchiest bot (look-ahead setting 1 of 10). It changes the steering about 50 times a second and spends nearly half the race off the road. The next bot sends about half as many inputs. |

So the flags marked scripted play, which is their job, and the limits stayed as they are. Bots say nothing about how
often a real player is flagged. That needs real runs, and there aren't enough of them yet.
