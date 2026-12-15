# data_pipeline/fetch_lineups.R
# Fetch the team sheets (lineups) of the next round from the AFL API (via fitzRoy) into raw_afl_lineups, replacing
# every row. The next round = the round of the earliest fixture still to start (fixtures table; AFL API numbering).
# Release times (AWST): Thursday 4:20pm extended squads; Friday ~2-4:20pm final teams (team_status FINAL_TEAM);
# late changes ~60 minutes before the bounce. Teams not named yet (fetch_lineup() returns NULL): the table is emptied and the script ends cleanly.
# An API or network error leaves the table untouched and exits with status 1.
#
# The table is owned by Prisma (database/): this script only replaces rows (see db_connection.R).
#
# Run from the repo root:  Rscript data_pipeline/fetch_lineups.R

suppressPackageStartupMessages(library(fitzRoy))
source("data_pipeline/db_connection.R")

# fitzRoy/AFL API column -> raw_afl_lineups column
raw_columns <- c(
  providerId = "provider_id", teamName = "team", player.playerId = "player_id",
  player.playerName.givenName = "given_name", player.playerName.surname = "surname",
  position = "position", teamStatus = "team_status"
)

# DBI and db_connection.R functions are attached at run time, which the object-usage linter cannot see.
# nolint start: object_usage_linter.
main <- function() {
  con <- connect_db()
  on.exit(dbDisconnect(con))
  nxt <- dbGetQuery(con, paste(
    "SELECT season, round_number FROM fixtures WHERE match_id IS NULL AND start_time > now()",
    "ORDER BY start_time, id LIMIT 1"
  ))
  if (nrow(nxt) == 0) {
    cat("No upcoming fixtures: nothing to fetch\n")
    return(invisible())
  }
  season <- as.integer(nxt$season[1])
  round_number <- as.integer(nxt$round_number[1])

  lineups <- tryCatch(
    suppressWarnings(suppressMessages(fetch_lineup(season = season, round_number = round_number, comp = "AFLM"))),
    error = function(e) {
      cat(sprintf("fetch_lineup() failed for %d round %d: %s\nraw_afl_lineups left untouched\n",
                  season, round_number, conditionMessage(e)))
      quit(save = "no", status = 1)
    }
  )
  # fitzRoy returns NULL (no error) for a round whose teams are not named yet; an error is a real failure.
  if (!is.null(lineups)) {
    lineups <- as.data.frame(lineups)
    lineups <- lineups[!is.na(lineups$player.playerId), , drop = FALSE]
  }
  if (is.null(lineups) || nrow(lineups) == 0) {
    dbExecute(con, "DELETE FROM raw_afl_lineups")
    cat(sprintf("No team sheets yet for %d round %d: raw_afl_lineups emptied\n", season, round_number))
    return(invisible())
  }
  missing <- setdiff(names(raw_columns), names(lineups))
  if (length(missing) > 0) stop(sprintf("fetch_lineup() is missing columns: %s", paste(missing, collapse = ", ")))
  lineups <- lineups[, names(raw_columns)]
  names(lineups) <- unname(raw_columns)
  lineups$season <- season
  lineups$round_number <- round_number

  replace_table_rows(con, "raw_afl_lineups", lineups)
  cat(sprintf("Wrote %d lineup rows (%d games; team status: %s) for %d round %d\n",
              nrow(lineups), length(unique(lineups$provider_id)),
              paste(unique(lineups$team_status), collapse = ", "), season, round_number))
}
# nolint end

main()
