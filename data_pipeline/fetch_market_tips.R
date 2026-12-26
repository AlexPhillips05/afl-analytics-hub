# data_pipeline/fetch_market_tips.R
# Fetch the betting market's tips from the Squiggle API into raw_squiggle_tips: source 5 "Punters", Squiggle's
# consensus of bookmakers' head-to-head odds turned into a home win chance and margin per game. Display only: the
# market is never a model input (model independence).
#
# Squiggle's rules (https://api.squiggle.com.au/): a User-Agent naming the site and a contact, cache what you fetch,
# no polling. One request per season, run once a round by update_round.sh.
#
# Default: the seasons that can still change (the latest season with results through the latest fixtured season).
# --all: every season from 2022 (the first fixtured season). A season's rows are replaced only when Squiggle returns
# tips for it, so an empty answer (a season not started yet) or an error never wipes stored rows. An API or network
# error exits with status 1 and leaves the table untouched.
#
# The table is owned by Prisma (database/): this script only replaces rows.
#
# Run from the repo root:  Rscript data_pipeline/fetch_market_tips.R [--all]

suppressPackageStartupMessages({
  library(httr2)
  library(jsonlite)
})
source("data_pipeline/db_connection.R")

user_agent <- "Behind the Posts - contact@behindtheposts.au"
source_id <- 5L   # Squiggle "Punters"
first_season <- 2022L

# Squiggle field -> raw_squiggle_tips column (numbers arrive as strings)
raw_columns <- c(
  gameid = "game_id", sourceid = "source_id", source = "source", year = "year", round = "round", date = "date",
  hteam = "hteam", ateam = "ateam", tip = "tip", hconfidence = "hconfidence", hmargin = "hmargin",
  correct = "correct", bits = "bits", err = "err", updated = "updated"
)
numeric_columns <- c("hconfidence", "hmargin", "bits", "err")
integer_columns <- c("game_id", "source_id", "year", "round", "correct")

fetch_season <- function(season) {
  url <- sprintf("https://api.squiggle.com.au/?q=tips;year=%d;source=%d;format=json", season, source_id)
  body <- request(url) |>
    req_user_agent(user_agent) |>
    req_retry(max_tries = 3) |>
    req_perform() |>
    resp_body_string()
  tips <- fromJSON(body)$tips
  if (is.null(tips) || length(tips) == 0 || nrow(tips) == 0) return(NULL)
  missing <- setdiff(names(raw_columns), names(tips))
  if (length(missing) > 0) stop(sprintf("Squiggle tips are missing fields: %s", paste(missing, collapse = ", ")))
  tips <- tips[, names(raw_columns)]
  names(tips) <- unname(raw_columns)
  for (col in numeric_columns) tips[[col]] <- suppressWarnings(as.numeric(tips[[col]]))
  for (col in integer_columns) tips[[col]] <- suppressWarnings(as.integer(tips[[col]]))
  tips
}

# DBI and db_connection.R functions are attached at run time, which the object-usage linter cannot see.
# nolint start: object_usage_linter.
main <- function(args) {
  con <- connect_db()
  on.exit(dbDisconnect(con))
  latest_fixture <- dbGetQuery(con, "SELECT max(season) AS s FROM fixtures")$s[1]
  if (is.na(latest_fixture)) {
    cat("No fixtures loaded: run fetch_fixture.R and load_fixture.py first\n")
    quit(save = "no", status = 1)
  }
  latest_result <- dbGetQuery(con, "SELECT max(season) AS s FROM matches")$s[1]
  first <- if ("--all" %in% args) first_season else max(first_season, min(latest_result, latest_fixture, na.rm = TRUE))
  seasons <- seq(as.integer(first), as.integer(latest_fixture))

  fetched <- list()
  for (season in seasons) {
    tips <- tryCatch(fetch_season(season), error = function(e) {
      cat(sprintf("Squiggle tips failed for %d: %s\nraw_squiggle_tips left untouched\n", season, conditionMessage(e)))
      quit(save = "no", status = 1)
    })
    if (is.null(tips)) {
      cat(sprintf("%d: no market tips yet (stored rows kept)\n", season))
    } else {
      fetched[[as.character(season)]] <- tips
    }
  }
  if (length(fetched) == 0) return(invisible())

  dbWithTransaction(con, {
    for (season in names(fetched)) {
      dbExecute(con, "DELETE FROM raw_squiggle_tips WHERE year = $1 AND source_id = $2",
                params = list(as.integer(season), source_id))
      dbAppendTable(con, "raw_squiggle_tips", fetched[[season]])
    }
  })
  for (season in names(fetched)) {
    cat(sprintf("%s: wrote %d market tips\n", season, nrow(fetched[[season]])))
  }
}
# nolint end

main(commandArgs(trailingOnly = TRUE))
