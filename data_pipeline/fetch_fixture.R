# data_pipeline/fetch_fixture.R
# Fetch the AFL fixture (AFL API, via fitzRoy) from 2022 to next season and land the raw rows in the
# raw_afl_fixture table. 2022+ covers the backtest seasons; next season's fixture is released in the
# off-season (a season that isn't published yet is skipped). Values are untouched apart from the start time,
# parsed to UTC; data_pipeline/load_fixture.py maps names and loads clean fixtures.
#
# The table is owned by Prisma (database/): this script only replaces rows (see db_connection.R).
#
# Run from the repo root:  Rscript data_pipeline/fetch_fixture.R

suppressPackageStartupMessages(library(fitzRoy))
source("data_pipeline/db_connection.R")

first_season <- 2022
last_season <- as.integer(format(Sys.Date(), "%Y")) + 1

# fitzRoy/AFL API column -> raw_afl_fixture column
raw_columns <- c(
  id = "id", providerId = "provider_id", compSeason.year = "season", round.roundNumber = "round_number",
  round.name = "round_name", round.abbreviation = "round_abbreviation", utcStartTime = "utc_start_time",
  status = "status", home.team.name = "home_team", away.team.name = "away_team", venue.name = "venue",
  venue.timezone = "venue_timezone"
)

fetch_season <- function(season) {
  fixture <- tryCatch(suppressMessages(fetch_fixture(season, comp = "AFLM")), error = function(e) NULL)
  if (is.null(fixture) || nrow(fixture) == 0) return(NULL)
  fixture <- as.data.frame(fixture)
  fixture <- fixture[fixture$compSeason.year == season, names(raw_columns)]  # never accept another season's rows
  if (nrow(fixture) == 0) return(NULL)
  names(fixture) <- unname(raw_columns)
  # "2027-03-17T08:30:00.000+0000" -> UTC timestamp
  fixture$utc_start_time <- as.POSIXct(substr(fixture$utc_start_time, 1, 19), format = "%Y-%m-%dT%H:%M:%S", tz = "UTC")
  fixture
}

cat(sprintf("Fetching AFL fixture %d-%d...\n", first_season, last_season))
seasons <- lapply(first_season:last_season, fetch_season)
fixture <- do.call(rbind, seasons[!vapply(seasons, is.null, logical(1))])
if (is.null(fixture) || any(is.na(fixture$utc_start_time))) stop("Fixture fetch failed or a start time didn't parse")

con <- connect_db()
on.exit(dbDisconnect(con))
replace_table_rows(con, "raw_afl_fixture", fixture)
counts <- table(fixture$season)
cat(sprintf("Wrote %d fixture rows to raw_afl_fixture: %s\n", nrow(fixture),
            paste(sprintf("%s (%d)", names(counts), as.integer(counts)), collapse = ", ")))
