# data_pipeline/fetch_fantasy_players.R
# Fetch the AFL Fantasy player file (public, undocumented) into raw_afl_fantasy_players, replacing every row.
# Positions are stored as codes in the file's order (1 DEF, 2 MID, 3 RUC, 4 FWD), e.g. "MID,FWD".
# A failed fetch warns, leaves the table untouched and exits 0 (the pipeline goes on with stored positions).
#
# Run from the repo root:  Rscript data_pipeline/fetch_fantasy_players.R

suppressPackageStartupMessages(library(jsonlite))
source("data_pipeline/db_connection.R")

players_url <- "https://fantasy.afl.com.au/data/afl/players.json"
squads_url <- "https://fantasy.afl.com.au/data/afl/squads.json"
min_players <- 500
position_codes <- c("1" = "DEF", "2" = "MID", "3" = "RUC", "4" = "FWD")

num <- function(x) if (is.null(x)) NA_real_ else suppressWarnings(as.numeric(x))
int <- function(x) if (is.null(x)) NA_integer_ else suppressWarnings(as.integer(x))

# The server sends gzip, which fromJSON(url) does not decode: curl does.
read_json_gz <- function(url) fromJSON(rawToChar(curl::curl_fetch_memory(url)$content))

# nolint start: object_usage_linter.
main <- function() {
  rows <- tryCatch({
    p <- read_json_gz(players_url)
    squads <- read_json_gz(squads_url)
    stats <- p$stats
    squad_names <- setNames(squads$name, squads$id)
    data.frame(
      fantasy_id = as.integer(p$id), given_name = p$first_name, surname = p$last_name,
      squad = unname(squad_names[as.character(p$squad_id)]),
      positions = vapply(p$positions, function(v) paste(position_codes[as.character(v)], collapse = ","),
                         character(1)),
      status = p$status, cost = int(p$cost), proj_avg = num(stats$proj_avg), adp = num(stats$adp),
      owned_by = num(stats$owned_by), games_played = int(stats$games_played), avg_points = num(stats$avg_points),
      stringsAsFactors = FALSE
    )
  }, error = function(e) {
    cat(sprintf("AFL Fantasy fetch failed (%s): raw_afl_fantasy_players left untouched\n", conditionMessage(e)))
    NULL
  })
  if (is.null(rows)) return(invisible())
  if (nrow(rows) < min_players) {
    cat(sprintf("Only %d AFL Fantasy players parsed (need %d): raw_afl_fantasy_players left untouched\n",
                nrow(rows), min_players))
    return(invisible())
  }
  con <- connect_db()
  on.exit(dbDisconnect(con))
  replace_table_rows(con, "raw_afl_fantasy_players", rows)
  cat(sprintf("Wrote %d AFL Fantasy players (%d with 2+ positions)\n", nrow(rows), sum(grepl(",", rows$positions))))
}
# nolint end

main()
