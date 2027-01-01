# data_pipeline/fetch_wafl_stats.R
# Fetch a WAFL League season's player-match stats from the WAFL's own site (wafl.com.au's public API) into
# raw_other_competition_stats, by hand, for a season the AFL API has no stats for (2026). Completed games only, finals
# included, as the AFL API's WAFL seasons hold. One request a second; seasons of about 100 games take 2 minutes.
# Rows have competition WAFL, ids starting "WAFL-", the player's name and WAFL club (there are no AFL ids: matched
# when read, see fantasy_projection/wafl_names.py) and no time on ground.
# Refuses a season that holds AFL API rows. If the AFL API later gets the season, fetch_other_competitions.R replaces
# these rows, once it has stats for at least as many games.
#
# Run from the repo root:  Rscript data_pipeline/fetch_wafl_stats.R 2026

source("data_pipeline/fetch_other_competitions.R")  # api_request, store_rows, stat_columns

wafl_api <- "https://public.sportix.cloud/public/"
# The site's own id, printed in every wafl.com.au page: not a secret.
wafl_tenant <- "3b47430d-e8a4-4f13-bc22-1b622d4e9bda"
wafl_league <- "59d10030-4bd7-11e9-ac6b-6d7005a09517"

# The helpers come from the sourced script, which the linter can't see.
# nolint start: object_usage_linter.
get_wafl <- function(path, ...) {
  Sys.sleep(1)
  req <- req_headers(api_request(paste0(wafl_api, path)), `tenant-id` = wafl_tenant, Accept = "application/json")
  if (...length() > 0) req <- req_url_query(req, ...)
  resp_body_json(req_perform(req), simplifyVector = TRUE, flatten = TRUE)
}

# One side's players in one game.
wafl_side_rows <- function(side, club) {
  if (is.null(side) || NROW(side) == 0) return(NULL)
  out <- data.frame(player_id = paste0("WAFL-", side$player_id),
                    player_name = paste(trimws(side$first), trimws(side$last)),
                    club = club, time_on_ground = NA_real_, stringsAsFactors = FALSE)
  for (column in stat_columns) {  # the site names its stats as our columns are named
    value <- side[[column]]
    out[[column]] <- if (is.null(value)) NA_integer_ else as.integer(value)
  }
  out
}

wafl_game_rows <- function(match_id) {
  game <- get_wafl(paste0("matches/", match_id))
  rows <- rbind(wafl_side_rows(game$statistics$home, game$home$name),
                wafl_side_rows(game$statistics$away, game$away$name))
  if (is.null(rows)) NULL else cbind(provider_id = paste0("WAFL-", match_id), rows)
}

# The ids of a season's completed League matches.
wafl_match_ids <- function(year) {
  seasons <- get_wafl("seasons")
  season <- seasons$id[seasons$name == as.character(year)]
  if (length(season) != 1) stop("the WAFL site has no season ", year)
  listed <- get_wafl("matches", competition = wafl_league, season = season, round = "all")$competitions
  games <- listed$matches[[which(listed$id == wafl_league)]]
  games$id[games$completed & !games$bye]
}

main <- function(args) {
  year <- suppressWarnings(as.integer(args))
  if (length(year) != 1 || is.na(year)) stop("usage: Rscript data_pipeline/fetch_wafl_stats.R <season>")
  source("data_pipeline/db_connection.R")
  con <- connect_db()
  on.exit(dbDisconnect(con))
  from_afl <- dbGetQuery(con, paste("SELECT COUNT(*)::int AS n FROM raw_other_competition_stats",
                                    "WHERE competition = 'WAFL' AND season = $1 AND provider_id NOT LIKE 'WAFL-%'"),
                         params = list(year))$n
  if (from_afl > 0) stop(sprintf("WAFL %d already holds %d rows from the AFL API: nothing fetched", year, from_afl))
  done <- wafl_match_ids(year)
  rows <- do.call(rbind, lapply(done, wafl_game_rows))
  cat(sprintf("  WAFL %d: %d of %d games with stats, %d player rows\n", year,
              length(unique(rows$provider_id)), length(done), NROW(rows)))
  if (!is.null(rows)) rows <- cbind(competition = "WAFL", season = year, rows)
  store_rows(con, "WAFL", year, rows)
}
# nolint end

if (sys.nframe() == 0) main(commandArgs(trailingOnly = TRUE))
