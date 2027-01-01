# data_pipeline/fetch_other_competitions.R
# Fetch player-match stats below AFL level from the AFL API into raw_other_competition_stats, for the new-player
# model: AFL practice matches (AFLP), VFL, WAFL, SANFL, Talent League boys (U18B) and the under-18 championships
# (U18C). Players have the same ids as in our AFL data. By default one year for every competition, that of 180 days ago
# (so after the season, or the next January, the season just finished); --all: every year (~3,300 games, about
# 15 minutes, once); --practice: only this calendar year's practice matches (seconds; run before Round 1).
# A competition-year's rows are replaced only when at least as many games come back with stats as are already stored.
# Gaps in the source: no stats for WAFL 2026 or 2021, and only 9 games of the 2014 practice matches.
# A WAFL season missing here can come from the WAFL's own site (fetch_wafl_stats.R); if this API later gets it, its
# rows replace those, once it has stats for at least as many games.
#
# The table is owned by Prisma (database/): this script only replaces rows (see db_connection.R).
#
# Run from the repo root, by hand:  Rscript data_pipeline/fetch_other_competitions.R [--all | --practice]

suppressPackageStartupMessages(library(httr2))

# AFL API competition id -> our code (Talent League boys changed id in 2023).
competitions <- c("2" = "AFLP", "7" = "VFL", "12" = "WAFL", "14" = "SANFL", "4" = "U18B", "13" = "U18B", "16" = "U18C")
first_year <- 2013
stat_columns <- c(kicks = "kicks", handballs = "handballs", marks = "marks", tackles = "tackles",
                  freesFor = "frees_for", freesAgainst = "frees_against", hitouts = "hitouts", goals = "goals",
                  behinds = "behinds")
api <- "https://aflapi.afl.com.au/afl/v2"

# Every request says who we are, and is tried up to 3 times on a dropped connection, a timeout, a 429 or a 5xx.
api_request <- function(url) {
  req <- req_user_agent(request(url), "Behind the Posts - contact@behindtheposts.au")
  req_retry(req_timeout(req, 30), max_tries = 3, retry_on_failure = TRUE,
            is_transient = function(resp) resp_status(resp) == 429 || resp_status(resp) >= 500)
}

get_json <- function(url, token = NULL) {
  req <- api_request(url)
  if (!is.null(token)) req <- req_headers(req, `x-media-mis-token` = token)
  resp_body_json(req_perform(req), simplifyVector = TRUE, flatten = TRUE)
}

new_token <- function() {
  req <- req_body_raw(req_method(api_request("https://api.afl.com.au/cfs/afl/WMCTok"), "POST"), "")
  resp_body_json(req_perform(req))$token
}

# One side's players in one game.
side_rows <- function(side) {
  if (is.null(side) || NROW(side) == 0) return(NULL)
  out <- data.frame(player_id = side[["player.player.player.playerId"]], stringsAsFactors = FALSE)
  tog <- side[["playerStats.timeOnGroundPercentage"]]
  out$time_on_ground <- if (is.null(tog)) NA_real_ else as.numeric(tog)
  for (name in names(stat_columns)) {
    value <- side[[paste0("playerStats.stats.", name)]]
    out[[stat_columns[[name]]]] <- if (is.null(value)) NA_integer_ else as.integer(value)
  }
  out
}

game_rows <- function(game_id, token) {
  s <- tryCatch(get_json(sprintf("https://api.afl.com.au/cfs/afl/playerStats/match/%s", game_id), token),
                httr2_http_404 = function(e) NULL)
  rows <- rbind(side_rows(s$homeTeamPlayerStats), side_rows(s$awayTeamPlayerStats))
  if (is.null(rows)) NULL else cbind(provider_id = game_id, rows)
}

season_rows <- function(comp_season_id, code, year, token) {
  games <- get_json(sprintf("%s/matches?compSeasonId=%s&pageSize=1000", api, comp_season_id))$matches
  done <- if (NROW(games) == 0) character(0) else games$providerId[games$status == "CONCLUDED"]
  rows <- do.call(rbind, lapply(done, game_rows, token = token))
  cat(sprintf("  %s %d: %d of %d games with stats, %d player rows\n", code, year,
              length(unique(rows$provider_id)), length(done), NROW(rows)))
  if (is.null(rows)) NULL else cbind(competition = code, season = as.integer(year), rows)
}

# The years to fetch. With no flag, the year of 180 days before `today`.
fetch_years <- function(args, today = Sys.Date()) {
  this_year <- as.integer(format(today, "%Y"))
  if ("--all" %in% args) return(first_year:this_year)
  if ("--practice" %in% args) return(this_year)
  as.integer(format(today - 180, "%Y"))
}

# The year in each season name; NA (never fetched) for a name without one.
season_years <- function(names) {
  found <- regexpr("20[0-9]{2}", names)
  years <- rep(NA_integer_, length(names))
  years[found > 0] <- as.integer(regmatches(names, found))
  years
}

# nolint start: object_usage_linter.
# Replace a competition-year's rows, unless fewer games came back with stats than are stored: a partial fetch.
store_rows <- function(con, code, year, rows) {
  stored <- dbGetQuery(con, paste("SELECT COUNT(DISTINCT provider_id)::int AS n FROM raw_other_competition_stats",
                                  "WHERE competition = $1 AND season = $2"), params = list(code, year))$n
  fetched <- length(unique(rows$provider_id))
  if (fetched < stored) {
    cat(sprintf("  %s %d: NOT replaced: %d games with stats came back, %d are stored\n", code, year, fetched, stored))
    return(invisible(FALSE))
  }
  if (fetched == 0) return(invisible(FALSE))
  dbWithTransaction(con, {
    dbExecute(con, "DELETE FROM raw_other_competition_stats WHERE competition = $1 AND season = $2",
              params = list(code, year))
    dbAppendTable(con, "raw_other_competition_stats", rows)
  })
  invisible(TRUE)
}

main <- function(args) {
  years <- fetch_years(args)
  ids <- if ("--practice" %in% args) "2" else names(competitions)
  source("data_pipeline/db_connection.R")
  con <- connect_db()
  on.exit(dbDisconnect(con))
  for (id in ids) {
    listed <- get_json(sprintf("%s/competitions/%s/compseasons?pageSize=100", api, id))$compSeasons
    listed$year <- season_years(listed$name)
    for (i in which(listed$year %in% years)) {
      rows <- season_rows(listed$id[i], competitions[[id]], listed$year[i], new_token())
      store_rows(con, competitions[[id]], listed$year[i], rows)
    }
  }
}
# nolint end

if (sys.nframe() == 0) main(commandArgs(trailingOnly = TRUE))
