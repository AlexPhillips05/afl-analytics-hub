# Release steps

A merge deploys the code. It doesn't upload model files or recalculate anything on live. When a change needs that, add
one file here in the same pull request, named by date: `2027-10-04-new-fantasy-model.steps`.

```
# why, in a line
pc python data_pipeline/replay_fantasy_season.py --rows
pc python data_pipeline/seed_ladder_backtest.py
server update-injuries
```

- `pc python data_pipeline/<script>.py [options]`: runs on the PC against the live database
- `server <job>`: runs `update-round`, `update-injuries` or `update-lineups` on the server
- Steps run top to bottom, files in name order. Words are split on spaces: no quotes, no shell
- No step for the model files: `release` uploads them first when they differ from `deploy/models.sha256`. After
  retraining, run `./prod.sh record-models` and commit that list
- A step must be safe to run again, and must not rewrite a model file (use the replay's `--rows`)

After the merge, on `main` with the latest pulled: `./prod.sh release`. The server remembers finished steps
(`/srv/behindtheposts/release-steps.done`), so a failed release carries on from the step that failed, and a skipped
release is picked up by the next one. To run a finished step again, list it in a new file. Don't edit an old file.
