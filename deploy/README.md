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
systemctl list-timers btp-backup.timer    # next backup, 03:00 AWST
```

## Release (stage 1, by hand)

Order: migration, then pipeline/models, then API, then website.

```bash
git pull --ff-only
./backup.sh --pre-migrate && docker compose --profile tools run --rm migrate   # only if the release adds a migration
docker compose up -d --build                                                   # rebuild and restart the API
```

Pipeline steps and model files go from the PC: `./prod.sh run <command>` and `./prod.sh upload-models` (repo root).
The website deploys itself when the branch is merged to `main` (Vercel).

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
