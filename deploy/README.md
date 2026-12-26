# Server runbook (Behind the Posts)

The live server: AWS EC2 t4g.small (arm64, Ubuntu 24.04 LTS), Sydney `ap-southeast-2`, Elastic IP `3.105.63.128`.
Log in as `deploy@3.105.63.128` (SSH key only; port 22 open to the developer's IP only). Code lives in
`/srv/behindtheposts` (a clone of `main`); secrets live only in `/srv/behindtheposts/deploy/.env` (mode 600, owned by
`deploy`; template `.env.example`). Design: `docs/superpowers/specs/2026-12-26-hosting-design.md`.

Run everything below from `/srv/behindtheposts/deploy` on the server.

## Everyday

```bash
docker compose ps                         # postgres (healthy), api, caddy should be Up
docker compose logs --tail 50 api         # API errors
docker compose logs --tail 50 caddy       # HTTPS certificate problems
curl -s https://api.behindtheposts.au/health   # {"status":"ok","database":"ok"}
systemctl list-timers 'btp-*'             # next backup (03:00 AWST) and pipeline jobs
```

## Release (by hand until stage 3)

Order: migration, then pipeline/models, then API, then website.

```bash
git pull --ff-only
# only if the release adds a migration: under the pipeline lock, so it never lands in the middle of a job
flock /srv/behindtheposts/pipeline.lock sh -c './backup.sh --pre-migrate && docker compose --profile tools run --rm migrate'
docker compose --profile tools build pipeline   # only if the release changes data_pipeline/ or the update scripts
docker compose up -d --build                    # rebuild and restart the API
```

The next pipeline job uses the rebuilt image. New model files go from the PC: `./prod.sh upload-models` (repo root;
between seasons only). The website deploys itself when the branch is merged to `main` (Vercel).

## Pipeline jobs

The pipeline runs in the `pipeline` container (image `btp-pipeline`, `data_pipeline/Dockerfile`), one job at a time
(lock `/srv/behindtheposts/pipeline.lock`), each pinging its Healthchecks check (`HC_<JOB>_URL` in `.env`, pasted
unquoted; email + ntfy). Models are mounted read-only from `/srv/behindtheposts/models`.

| Timer | When (AWST) | Runs |
|---|---|---|
| `btp-update-round.timer` | Mon, Tue 20:00 | `./update_round.sh` |
| `btp-update-injuries.timer` | Wed 19:00 | `./update_injuries.sh` |
| `btp-update-lineups.timer` | Thu, Fri 17:00 | `./update_lineups.sh` |
| `btp-pregame-scheduler.timer` | daily 06:00 (and 2 min after boot) | refreshes the fixture, sets `btp-pregame-*` one-off timers 50 min before each first bounce, each running `./update_lineups.sh` |

```bash
systemctl list-timers 'btp-*'                              # what runs next (pre-game timers appear after 6am on game days)
sudo journalctl -u 'btp-job@*' -u 'btp-pregame-*' --since today --no-pager   # today's job output
sudo ./run_job.sh update-round                             # a job by hand (waits if another is running)
sudo ./run_job.sh update-round ./update_round.sh --full    # once each off-season: re-fetch every season
docker compose --profile tools build pipeline              # after a merge that changes data_pipeline/ or the update scripts
```

- A job waits up to 2 hours for the lock (a pre-game run 40 minutes), then fails and alerts.
- `./prod.sh run` from the PC is the fallback. It holds the same lock and refuses while a job runs.
- The `btp pregame` check matters only in season: pause it after the Grand Final (its first ping in March un-pauses it).
- The timer unit files live in `systemd/`. After changing one: `sudo cp systemd/<unit> /etc/systemd/system/ && sudo
  systemctl daemon-reload`.

Trouble:
- A start time moved after 6am, or the scheduler failed: `sudo ./pregame_scheduler.sh` (runs already set are
  skipped). If the 6am fixture refresh fails, the scheduler still schedules from the stored fixture and then alerts.
- A dropped `./prod.sh run` can hold the lock until sshd drops the session: `sudo fuser -v /srv/behindtheposts/pipeline.lock`.
- A job killed by its timeout can leave its container running: `docker ps --filter name=btp-pipeline-run`.
- The deploy user reads the journal only with `sudo`.

### Stage 2 rolled out

- 2026-12-26: image built on the server in 11 min 38 s (disk 56% used afterwards). `update_round.sh` 5 min 28 s,
  peak memory 908 MiB (t4g.small is enough; resize to t4g.medium if a peak passes 1.5 GiB); `--full` 11 min 27 s.
  A deliberate failure alerted (email + ntfy). The scheduler set two fake pre-game runs 50 minutes ahead; both waited
  on a held lock, then ran one after the other (about 50 s each). `./prod.sh run` was refused while the lock was held
  and released it after a normal finish and after Ctrl+C. Timers enabled; a week of unattended runs to 2027-01-02.

## Backups

`btp-backup.timer` runs `backup.sh` nightly at 03:00 AWST: `pg_dump` of `afl_analytics_live` to
`s3://btp-backups-xzrymn/daily/` (Sundays also `weekly/`; `--pre-migrate` writes `pre-migrate/`). Healthchecks
(check "btp backup", 1 day + 2 hours grace) emails and sends an ntfy push when a run fails or doesn't happen.

- The server's IAM role `btp-server` may list, read and write the bucket, never delete. Retention is the bucket's
  lifecycle rules: `daily/` 15 days, `weekly/` 57 days, `pre-migrate/` 31 days. The bucket is versioned; rule
  `old-versions-7d` removes replaced and expired versions after 7 days, so an overwritten dump survives a week.
- List: `set -a && . ./.env && set +a && rclone ls "s3:$S3_BUCKET/daily"`. (The rclone "config file not found"
  notice is harmless: rclone reads its settings from `.env`.)

### Restore

Into a scratch database first, then compare with `rowcounts.sql` (same shell, `.env` loaded as above):

```bash
F=$(rclone lsf "s3:$S3_BUCKET/daily" | sort | tail -1)
rclone copyto "s3:$S3_BUCKET/daily/$F" /tmp/restore.dump
docker compose exec -T postgres createdb -U afl_user afl_restore_test
docker compose exec -T postgres pg_restore --no-owner -U afl_user -d afl_restore_test < /tmp/restore.dump
docker compose exec -T postgres psql -U afl_user -d afl_restore_test -At < rowcounts.sql > /tmp/restored.txt
docker compose exec -T postgres psql -U afl_user -d afl_analytics_live -At < rowcounts.sql > /tmp/live.txt
diff /tmp/live.txt /tmp/restored.txt && echo "restore matches"
docker compose exec -T postgres dropdb -U afl_user afl_restore_test && rm /tmp/restore.dump
```

To replace live from a dump (a real recovery): stop the API (`docker compose stop api`), then
`docker compose exec -T postgres pg_restore --clean --if-exists --no-owner -U afl_user -d afl_analytics_live < dump`,
then `docker compose start api`.

### Restore tested

- 2026-12-26: `btp-2026-12-26.dump` (72 MB) restored into a scratch database; all 40 tables matched live. The role's
  delete was refused (AccessDenied); a wrong bucket name made `backup.sh` fail and Healthchecks alerted.
