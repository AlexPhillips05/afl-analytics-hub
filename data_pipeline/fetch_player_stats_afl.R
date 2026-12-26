# data_pipeline/fetch_player_stats_afl.R
# Fetch every AFL player-match stat line from the AFL API (via fitzRoy) from 2012 (the first season it has) to the
# current year and land the raw rows in raw_afl_player_stats. By default only the latest season is fetched and
# replaced (about 30 s; earlier seasons don't change); --all fetches and replaces every season (~140k rows, about
# 7 minutes). A database with no earlier season yet gets every season.
# Values are untouched (columns are only selected and renamed to snake_case; the start time is parsed to UTC);
# data_pipeline/load_player_matches.py links them to matches and Brownlow and coaches votes.
#
# The table is owned by Prisma (database/): this script only replaces rows (see db_connection.R).
#
# Run from the repo root:  Rscript data_pipeline/fetch_player_stats_afl.R [--all]

suppressPackageStartupMessages(library(fitzRoy))
source("data_pipeline/db_connection.R")

first_season <- 2012
last_season <- as.integer(format(Sys.Date(), "%Y"))

# fitzRoy/AFL API column -> raw_afl_player_stats column. A column missing from a season's data is stored as NA.
raw_columns <- c(
  providerId = "provider_id", round.roundNumber = "round_number", round.name = "round_name",
  utcStartTime = "utc_start_time", home.team.name = "home_team", away.team.name = "away_team",
  team.name = "team", player.player.player.playerId = "player_id",
  player.player.player.givenName = "given_name", player.player.player.surname = "surname",
  player.jumperNumber = "jumper_number", player.player.position = "position",
  player.player.player.captain = "captain", timeOnGroundPercentage = "time_on_ground",
  kicks = "kicks", handballs = "handballs", disposals = "disposals", marks = "marks",
  contestedMarks = "contested_marks", tackles = "tackles", goals = "goals", behinds = "behinds",
  goalAssists = "goal_assists", scoreInvolvements = "score_involvements",
  clearances.totalClearances = "clearances", clearances.centreClearances = "centre_clearances",
  clearances.stoppageClearances = "stoppage_clearances", contestedPossessions = "contested_possessions",
  uncontestedPossessions = "uncontested_possessions", hitouts = "hitouts", extendedStats.kickins = "kick_ins",
  extendedStats.kickinsPlayon = "kick_ins_play_on",
  extendedStats.interceptMarks = "intercept_marks", intercepts = "intercepts", extendedStats.spoils = "spoils",
  metresGained = "metres_gained", inside50s = "inside_50s",
  extendedStats.centreBounceAttendances = "centre_bounce_attendances",
  extendedStats.ruckContests = "ruck_contests", freesFor = "frees_for",
  freesAgainst = "frees_against", ratingPoints = "rating_points", dreamTeamPoints = "fantasy_points"
)
text_columns <- c("provider_id", "round_name", "utc_start_time", "home_team", "away_team", "team", "player_id",
                  "given_name", "surname", "position", "captain")

fetch_season <- function(season) {
  stats <- tryCatch(suppressWarnings(suppressMessages(fetch_player_stats_afl(season = season, comp = "AFLM"))),
                    error = function(e) NULL)
  if (is.null(stats) || nrow(stats) == 0) return(NULL)
  stats <- as.data.frame(stats)
  stats <- stats[stats$status == "CONCLUDED", , drop = FALSE]
  # A cancelled game (2015 R14 Adelaide v Geelong) is listed with one player-less placeholder row.
  stats <- stats[!is.na(stats$player.player.player.playerId), , drop = FALSE]
  if (nrow(stats) == 0) return(NULL)
  for (col in setdiff(names(raw_columns), names(stats))) stats[[col]] <- NA
  stats <- stats[, names(raw_columns)]
  names(stats) <- unname(raw_columns)
  stats$season <- as.integer(season)
  # "2024-03-07T08:30:00.000+0000" -> UTC timestamp
  stats$utc_start_time <- as.POSIXct(substr(stats$utc_start_time, 1, 19), format = "%Y-%m-%dT%H:%M:%S", tz = "UTC")
  stats$captain <- as.logical(stats$captain)
  for (col in setdiff(names(stats), c(text_columns, "rating_points"))) stats[[col]] <- as.integer(stats[[col]])
  stats$rating_points <- as.numeric(stats$rating_points)
  cat(sprintf("  %d: %d rows\n", season, nrow(stats)))
  stats
}

con <- connect_db()
on.exit(dbDisconnect(con))
wanted <- fetch_seasons(first_season, last_season, has_earlier_seasons(con, "raw_afl_player_stats", last_season))
label <- if (length(wanted) == 1) as.character(wanted) else sprintf("%d-%d", min(wanted), max(wanted))
cat(sprintf("Fetching AFL API player stats %s...\n", label))
seasons <- lapply(wanted, fetch_season)
empty <- wanted[vapply(seasons, is.null, logical(1))]
# Only the current season may be empty (before round 1); any earlier one is a failed fetch.
if (any(empty < last_season)) {
  stop(sprintf("No player stats returned for: %s", paste(empty[empty < last_season], collapse = ", ")))
}
if (last_season %in% empty) cat(sprintf("  %d: no games played yet\n", last_season))
stats <- do.call(rbind, seasons[!vapply(seasons, is.null, logical(1))])
if (!is.null(stats) && (any(is.na(stats$utc_start_time)) || any(is.na(stats$player_id)))) {
  stop("A start time or player id is missing")
}

replace_season_rows(con, "raw_afl_player_stats", stats, wanted)
cat(sprintf("Wrote %d player-match rows for %s to raw_afl_player_stats\n",
            if (is.null(stats)) 0L else nrow(stats), label))
