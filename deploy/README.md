# Server runbook (Behind the Posts)

The live server: AWS EC2 t4g.small (arm64, Ubuntu 24.04 LTS), Sydney `ap-southeast-2`, Elastic IP `3.105.63.128`.
Log in as `deploy@3.105.63.128` (SSH key only; port 22 open to the developer's IP only). Code lives in
`/srv/behindtheposts` (a clone, moved to each deployed commit by `deploy.sh`); secrets live only in
`/srv/behindtheposts/deploy/.env` (mode 600, owned by `deploy`; template `.env.example`). Design:
`docs/superpowers/specs/2026-12-26-hosting-design.md` (deploys: `2026-12-26-hosting-stage-3-design.md`).

Run everything below from `/srv/behindtheposts/deploy` on the server.

## Everyday

```bash
docker compose ps                         # postgres (healthy), api, caddy should be Up
grep IMAGE_TAG .env                       # the deployed commit (set by deploy.sh, never by hand)
docker compose logs --tail 50 api         # API errors
docker compose logs --tail 50 caddy       # HTTPS certificate problems
curl -s https://api.behindtheposts.au/health   # {"status":"ok","database":"ok"}
systemctl list-timers 'btp-*'             # next backup (03:00 AWST) and pipeline jobs
```

## Deploys

A merge to `main` deploys itself (`.github/workflows/deploy.yml`, GitHub -> Actions -> Deploy):

1. **build** (GitHub arm64 runner): `ghcr.io/alexphillips05/btp-api:<commit>` and `btp-pipeline:<commit>` (public
   images: no secrets, no models).
2. **deploy**: GitHub gets short-lived AWS credentials (role `btp-deploy`, OIDC) and runs `deploy.sh <commit>` here
   as root through AWS SSM (agent: `sudo snap services amazon-ssm-agent`). Under the pipeline lock (it waits up to
   2 h for a running job): code to the commit (`git reset --hard`, as `deploy`), images pulled, `IMAGE_TAG=<commit>`
   in `.env`, pre-migrate backup, `prisma migrate deploy`, API restart; `/health` must show `"database":"ok"` within
   60 s. Any failure puts the previous commit, image tag and API back and fails the job (GitHub emails).
3. **website**: Vercel's deploy hook builds `main` (Vercel no longer deploys `main` by itself; branch previews as
   before).

The server keeps the 3 newest tags of each image, plus the deployed one (`deploy.sh` tidies the rest after each
deploy: nothing to remove by hand).

The pipeline needs no restart: the next timer job runs the new image. New model files and recalculated data need a
release after the deploy (next section). Changed systemd units still need
`sudo cp systemd/<unit> /etc/systemd/system/ && sudo systemctl daemon-reload` by hand. So does a changed
`Caddyfile` or `caddy` service: `docker compose up -d --force-recreate caddy` (`deploy.sh` restarts only `api`).

- A merge while a deploy is running waits for it. Only one run waits: a newer merge replaces it (the latest `main`
  wins).
- A run whose commit is no longer the head of `main` skips the website build (the newer run starts it).
- Cancelling or timing out the GitHub run does **not** stop a deploy already running on the server: check AWS
  Systems Manager -> Run Command.

```bash
git -C /srv/behindtheposts log -1 --oneline    # the deployed commit
docker compose ps api                          # image ghcr.io/alexphillips05/btp-api:<commit>
```

### Releases: models and live data

A deploy moves code only. When a change also needs new model files or recalculated data on live, the site keeps its old
numbers until this is run on the PC, on `main` with the latest pulled (`eval "$(ssh-agent -s)" && ssh-add` first):

```bash
./prod.sh release                     # PROD_DRY_RUN=1 ./prod.sh release shows what live needs and stops
```

It waits for the deploy, shows what live still needs, asks for `live` once, uploads the models if they differ, runs the
steps, then compares live's projections, tips and ladder with the local database. It stops at the first failure; run it
again and it carries on from there.

- **What live needs** comes from two things in the code: `models.sha256` (checksums of the files the live jobs read) and
  `releases/*.steps` (how to write one: `releases/README.md`). Finished steps are kept in
  `/srv/behindtheposts/release-steps.done`.
- **After retraining:** `./prod.sh record-models`, and commit `deploy/models.sha256`. `release` refuses models that
  aren't on that list.
- **The warning:** each deploy checks the same two things and puts "Live needs a release" on the GitHub run's page. The
  deploy still succeeds. It is expected between a merge and its release; otherwise it means one was missed.

### Stage 3 proven

- 2026-12-27: first automated deploy (merge of PR #40): build 6 min 31 s with a cold cache (later builds about
  20 s from the cache), deploy 2 min 4 s (code, images, pre-migrate backup, migrations, API healthy in 5 s), then
  the Vercel hook. The ghcr packages were public from the first push (public repo): nothing to change. A timer job
  (`update-lineups`) ran on the ghcr pipeline image. The old local `btp-api`/`btp-pipeline` images were removed.
- 2026-12-27: a deliberately broken migration (`SELECT 1/0;`, dispatched from a test branch) stopped the deploy
  at `prisma migrate deploy` (P3018); `deploy.sh` put back the previous commit and image tag, the API was never
  restarted and `/health` stayed ok; the failed migration was then marked rolled back (`UPDATE 1`, as in "A failed
  migration" below).
- 2026-12-27: second deploy (PR #41) 1 min 38 s end to end; its migrate step passed (the cleared failed migration
  no longer blocks). Rollback rehearsal: Run workflow on `main` with `rollback_to` = the PR #40 merge commit: no
  build, no migration, deploy 23 s, API healthy; then Run workflow with `rollback_to` empty moved forward again
  (build 34 s from the cache, deploy 1 min 7 s, Vercel hook). `production` environment then limited to `main`.

### Rollback

GitHub -> Actions -> Deploy -> Run workflow (branch `main`), `rollback_to` = an earlier deployed commit (full SHA,
from the Deploy history): no build, no migration (migrations are additive), code, images and API back to that
commit. Website: Vercel -> Deployments -> Instant Rollback (Hobby: only to the deployment just before the current
one). To go back further, revert the merge(s) in a pull request and merge it: that deploys server and website
together. After an Instant Rollback, Vercel stops putting new production builds live (deploy hook builds included)
until you promote one or undo the rollback: do that once the fix is merged. The next normal deploy moves the server
forward again.

- A rollback restores code, not models. Code from before `backlog-implementation-2` (merged after PR #51) can't read the
  fantasy models uploaded with it (`Can't get attribute 'RuckModels'`): the fantasy jobs fail until the old files are
  back. Copy the `*.joblib` and `fantasy_wet.json` files in the PC's `data_pipeline/data/before_absences/` over those in
  `data_pipeline/data/` (keep the new ones somewhere first), then `./prod.sh upload-models`.
- The same for code from before `fantasy-new-players`: once its `./prod.sh release` has uploaded
  `fantasy_projection_live.joblib`, older code can't read it (`No module named 'fantasy_projection.new_players'`) and
  the fantasy steps of every update job fail. Copy that file from the PC's `data_pipeline/data/before_new_players/` over
  the one in `data_pipeline/data/` (keep the new one somewhere first), then `./prod.sh upload-models`.
- Rolling back to a commit from before stage 3 fails safely (it has no `deploy/deploy.sh` or ghcr images): nothing
  changes.
- A successful dispatch from a branch leaves the server (and its local `main`) on that branch's commit: the next
  normal deploy from `main` is the way back (the by-hand `git pull --ff-only` would refuse).

### A failed migration

The deploy stops before the API restarts and puts the previous release back. Prisma records the failed migration
and refuses later deploys (P3009) until it is marked rolled back. First check whether any of its statements took
effect and undo them by hand if so, then:

```bash
docker compose exec -T postgres psql -U afl_user -d afl_analytics_live -c "UPDATE _prisma_migrations SET rolled_back_at = now() WHERE migration_name = '<migration folder name>' AND finished_at IS NULL AND rolled_back_at IS NULL;"
```
(This is what `prisma migrate resolve --rolled-back` does; `resolve` needs the migration's folder, which the
restore removed from the checkout.) Fix the migration on a branch and merge again.

### By hand (GitHub Actions or SSM unavailable)

Images already in ghcr (SSM down): run the target commit's own `deploy.sh`, as the workflow does:

```bash
git -C /srv/behindtheposts fetch origin
git -C /srv/behindtheposts show <full 40-character sha>:deploy/deploy.sh > /tmp/deploy.sh
sudo bash /tmp/deploy.sh <full 40-character sha>
```

No images (Actions down), as `deploy`: build them here as `:local`, holding the pipeline lock throughout:

```bash
cd /srv/behindtheposts/deploy
flock /srv/behindtheposts/pipeline.lock sh -ec '
  git -C /srv/behindtheposts pull --ff-only
  IMAGE_TAG=local docker compose --profile tools build api pipeline
  ./backup.sh --pre-migrate
  docker compose --profile tools run --rm migrate
  sed -i "/^IMAGE_TAG=/d" .env
  docker compose up -d api'
curl -s https://api.behindtheposts.au/health
```
If it stops partway, the checkout is already on the new code but the old images stay in use (re-run it after fixing,
or run a normal deploy).

Neither way rebuilds the website (Vercel doesn't deploy `main` by itself): afterwards call its deploy hook
(`curl -X POST <hook URL>`; Vercel -> the project -> Settings -> Git -> Deploy Hooks).

The next normal deploy sets `IMAGE_TAG` again. New model files: `./prod.sh release` from the PC (between seasons
only).

## Website standby (Vercel down)

The website can run here if Vercel pauses or loses it. It is **off**: each deploy only pulls its image
(`ghcr.io/alexphillips05/btp-web:<commit>`; a failure there never stops a deploy). `standby.sh` runs two containers: `web`
(the site, at most 600 MB) and `web-cache` (nginx, `standby/nginx.conf`: keeps each built page for 5 minutes as Vercel
does, and turns AI crawlers away). Caddy serves them only while it is on (`standby/www.caddy`, copied to `sites/`).

**Rehearse** (any time outside a pipeline job; the live site and API aren't touched):

```bash
/srv/behindtheposts/deploy/standby.sh test    # starts it privately, checks 10 pages, prints memory and disk, stops it
```

The checks should all say `ok`, and "available" memory should stay above about 300 MB while it runs.

**Beforehand:** in Porkbun, note the two Vercel records and set their TTL to 600 (the switch then takes about 10 minutes):

| Host | Vercel (normal) | Standby |
|---|---|---|
| `behindtheposts.au` | A `216.198.79.1` | A `3.105.63.128` |
| `www` | CNAME (Vercel's value: write it down) | A `3.105.63.128` (delete the CNAME first) |

Leave `api`, MX and SPF alone.

**Turn it on**

1. Change both records in Porkbun to the standby column.
2. On the server: `/srv/behindtheposts/deploy/standby.sh on`. It starts the site, checks it, waits up to 30 minutes for DNS,
   then turns on the public address and gets the certificate. The API drops for a few seconds as Caddy restarts. If it stops
   partway, fix what it says and run it again.
3. Open https://www.behindtheposts.au on a phone (mobile data, so no old DNS answer).

While it is on, a merge deploys here too (`deploy.sh` moves the website to the new commit).

**Turn it off**

1. Resume the project in Vercel (Settings -> General; Hobby projects don't resume by themselves), check its
   `.vercel.app` address, and run a deploy if commits were merged meanwhile.
2. Put the Vercel records back in Porkbun and wait an hour.
3. `/srv/behindtheposts/deploy/standby.sh off`

Tested on the PC 2026-12-27 (site limited to 1 core): 200 visitors at once on cached pages, about 4,500 pages a second, no
errors; nothing cached, about 10 Brownlow pages a second; the site peaked at about 240 MB.

Rehearsed on the server 2026-12-27 (`standby.sh test`): all 10 pages ok; `web` 140 MB, `web-cache` 6 MB; 974 MB memory
available with it running; disk 67% used (6.1 GB free). `update_round.sh` has peaked at 908 MB, so a round update with the
standby on would lean on the 2 GB swap: fine for a short outage, but for weeks in season resize to t4g.medium. Not
tested until a real switch: DNS and the certificate.

## Uptime

UptimeRobot (free plan) checks `https://www.behindtheposts.au` (HTTP 200) and `https://api.behindtheposts.au/health`
(keyword `"database":"ok"`) every 5 minutes, and alerts by email and the UptimeRobot phone app (webhooks, e.g. to
ntfy, need a paid plan).

## Pipeline jobs

The pipeline runs in the `pipeline` container (image `ghcr.io/alexphillips05/btp-pipeline:<IMAGE_TAG>`, pulled by
`deploy.sh`; `:local` = built on the server; `data_pipeline/Dockerfile`), one job at a time (lock
`/srv/behindtheposts/pipeline.lock`), each pinging its Healthchecks check (`HC_<JOB>_URL` in `.env`, pasted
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
