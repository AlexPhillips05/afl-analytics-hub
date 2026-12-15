# data_pipeline/fetch_squads.R
# Fetch every club's list from the AFL API (via fitzRoy) into raw_afl_squads. Default: the latest fixtured season.
# --all: every season from 2012 (run once, for history: ages and list populations; ~5 minutes).
# The fetched seasons' rows are replaced; other seasons are kept. A failed fetch stops (non-zero exit) before any write.
#
# The table is owned by Prisma (database/): this script only deletes and appends rows.
#
# Run from the repo root:  Rscript data_pipeline/fetch_squads.R [--all]

suppressPackageStartupMessages(library(fitzRoy))
source("data_pipeline/db_connection.R")

first_season <- 2012
# fitzRoy team arguments; stored as given (load_fantasy_lists.py maps "Western Bulldogs" to Footscray).
teams <- c("Adelaide", "Brisbane Lions", "Carlton", "Collingwood", "Essendon", "Fremantle", "Geelong", "Gold Coast",
           "GWS", "Hawthorn", "Melbourne", "North Melbourne", "Port Adelaide", "Richmond", "St Kilda", "Sydney",
           "West Coast", "Western Bulldogs")
raw_columns <- c(
  providerId = "provider_id", firstName = "given_name", surname = "surname", dateOfBirth = "date_of_birth",
  draftYear = "draft_year", debutYear = "debut_year", position = "afl_position", jumperNumber = "jumper_number"
)

fetch_club <- function(team, season) {
  x <- tryCatch(
    as.data.frame(suppressWarnings(suppressMessages(
      fetch_player_details(team = team, season = season, comp = "AFLM", source = "AFL")
    ))),
    error = function(e) stop(sprintf("List fetch failed for %s %d: %s", team, season, conditionMessage(e)))
  )
  if (nrow(x) == 0) stop(sprintf("No list returned for %s %d", team, season))
  for (col in setdiff(names(raw_columns), names(x))) x[[col]] <- NA
  x <- x[, names(raw_columns)]
  names(x) <- unname(raw_columns)
  x$team <- team
  x$season <- as.integer(season)
  x$date_of_birth <- as.Date(x$date_of_birth)
  for (col in c("draft_year", "debut_year", "jumper_number")) x[[col]] <- suppressWarnings(as.integer(x[[col]]))
  x
}

# nolint start: object_usage_linter.
main <- function() {
  con <- connect_db()
  on.exit(dbDisconnect(con))
  latest <- dbGetQuery(con, "SELECT max(season) AS s FROM fixtures")$s
  if (is.na(latest)) stop("No fixtures: run fetch_fixture.R and load_fixture.py first")
  seasons <- if ("--all" %in% commandArgs(trailingOnly = TRUE)) first_season:latest else latest
  rows <- do.call(rbind, lapply(seasons, function(s) {
    cat(sprintf("  %d...\n", s))
    do.call(rbind, lapply(teams, fetch_club, season = s))
  }))
  dbWithTransaction(con, {
    dbExecute(con, sprintf("DELETE FROM raw_afl_squads WHERE season IN (%s)", paste(seasons, collapse = ",")))
    dbAppendTable(con, "raw_afl_squads", rows)
  })
  cat(sprintf("Wrote %d list rows (%s) to raw_afl_squads\n", nrow(rows), paste(range(seasons), collapse = "-")))
}
# nolint end

main()
