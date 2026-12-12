# data_pipeline/fetch_coaches_votes.R
# Fetch the AFL Coaches Association votes for every home-and-away round already in `matches`, from 2012, and land
# them in raw_coaches_votes (a few minutes: one request per round).
#
# Not fitzRoy::fetch_coaches_votes(): it treats every round above 23 as a final, so since 2023 (24-25 home-and-away
# rounds) the last rounds come back as a stale page. This calls fitzRoy's per-round scraper with finals = FALSE for
# exactly the rounds played (a round not yet published returns the latest published round's page, not an error: a
# round with the same games as the one before is dropped and the season's fetching stops there). round_index
# is the round's position in its season (1 = the Opening Round from 2024); load_player_matches.py maps it to matches
# and skips any round whose games don't match. Finals aren't fetched: they carry no Brownlow votes.
#
# The table is owned by Prisma (database/): this script only replaces rows (see db_connection.R).
#
# Run from the repo root, after load_matches.py:  Rscript data_pipeline/fetch_coaches_votes.R

suppressPackageStartupMessages(library(fitzRoy))
source("data_pipeline/db_connection.R")

first_season <- 2012

con <- connect_db()
on.exit(dbDisconnect(con))
rounds <- dbGetQuery(con, sprintf(paste(
  "SELECT season, COUNT(DISTINCT round_number) AS rounds FROM matches",
  "WHERE NOT is_final AND season >= %d GROUP BY season ORDER BY season"), first_season))
if (nrow(rounds) == 0) stop("No matches: run load_matches.py first")

fetch_round <- function(season, round_index) {
  votes <- tryCatch(suppressMessages(fitzRoy:::scrape_coaches_votes(season, round_index, "AFLM", FALSE)),
                    error = function(e) NULL)
  if (is.null(votes) || nrow(votes) == 0) return(NULL)
  data.frame(season = as.integer(season), round_index = as.integer(round_index), home_team = votes$Home.Team,
             away_team = votes$Away.Team, player_name = votes$Player.Name,
             coaches_votes = as.numeric(votes$Coaches.Votes))
}

cat(sprintf("Fetching coaches votes %d-%d...\n", min(rounds$season), max(rounds$season)))
pieces <- list()
missing <- character(0)
game_set <- function(piece) sort(unique(paste(piece$home_team, piece$away_team)))
for (i in seq_len(nrow(rounds))) {
  previous <- NULL
  for (r in seq_len(as.integer(rounds$rounds[i]))) {
    piece <- fetch_round(rounds$season[i], r)
    # The site serves the latest published round's page for an unpublished one: a round with the same games as the
    # one before is stale. Record it (and the rest of the season) as not published.
    if (!is.null(piece) && identical(game_set(piece), previous)) piece <- NULL
    if (is.null(piece)) {
      stale <- seq(r, as.integer(rounds$rounds[i]))
      missing <- c(missing, sprintf("%d R%d", rounds$season[i], stale))
      break
    }
    previous <- game_set(piece)
    pieces[[length(pieces) + 1]] <- piece
  }
}
if (length(pieces) == 0) stop("No coaches votes fetched")
votes <- do.call(rbind, pieces)

replace_table_rows(con, "raw_coaches_votes", votes)
cat(sprintf("Wrote %d coaches-vote rows (%d rounds) to raw_coaches_votes\n", nrow(votes), length(pieces)))
if (length(missing) > 0) cat(sprintf("Not published (or failed): %s\n", paste(missing, collapse = ", ")))
