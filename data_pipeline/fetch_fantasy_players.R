# data_pipeline/fetch_fantasy_players.R
# Fetch the AFL Fantasy player file (public, undocumented) into raw_fantasy_classic_players, replacing every row: each
# player's price for every round priced so far, his positions and status. The season is the year of the file's Round 1.
# Ownership is the % of AFL Fantasy's teams with the player; the site shows it, credited.
# A failed or incomplete fetch warns, leaves the table untouched and exits 0 (the pipeline goes on with stored prices).
# The file moved from /data/afl/ to /json/fantasy/ in February 2026.
#
# Run from the repo root:  Rscript data_pipeline/fetch_fantasy_players.R

suppressPackageStartupMessages(library(jsonlite))
source("data_pipeline/db_connection.R")

base_url <- "https://fantasy.afl.com.au/json/fantasy/"
user_agent <- "Behind the Posts - contact@behindtheposts.au"
min_players <- 500

# The server sends gzip, which fromJSON(url) does not decode: curl does.
read_file <- function(name) {
  handle <- curl::new_handle(useragent = user_agent)
  reply <- curl::curl_fetch_memory(paste0(base_url, name, ".json"), handle = handle)
  if (reply$status_code != 200) stop(sprintf("%s.json returned %d", name, reply$status_code))
  fromJSON(rawToChar(reply$content), simplifyVector = FALSE)
}

or_na <- function(x, na) if (is.null(x)) na else x

# One row per round the player has a price for.
player_rows <- function(p, season, clubs) {
  rounds <- names(p$prices)
  data.frame(
    season = season, fantasy_id = as.integer(p$id), given_name = p$firstName, surname = p$lastName,
    club = or_na(clubs[[as.character(p$squadId)]], NA_character_),
    positions = paste(unlist(p$position), collapse = ","),
    status = or_na(p$status, NA_character_), round = as.integer(rounds),
    price = vapply(p$prices, as.integer, integer(1), USE.NAMES = FALSE),
    owned_by = vapply(rounds, function(r) as.numeric(or_na(p$ownership[[r]], NA_real_)), numeric(1), USE.NAMES = FALSE),
    stringsAsFactors = FALSE
  )
}

# Stops if anything the table or the loader needs is missing: the file's layout has changed.
check_rows <- function(rows) {
  needed <- c("season", "fantasy_id", "given_name", "surname", "round", "price")
  gaps <- needed[vapply(needed, function(column) is.null(rows[[column]]) || anyNA(rows[[column]]), logical(1))]
  if (length(gaps) > 0) stop(sprintf("missing or unreadable: %s", paste(gaps, collapse = ", ")))
  if (!all(nzchar(rows$positions))) stop("a player has no position")
  rows
}

# nolint start: object_usage_linter.
main <- function() {
  rows <- tryCatch({
    players <- read_file("players")
    squads <- read_file("squads")
    rounds <- read_file("rounds")
    # A new signing can be listed before he is priced: leave him out rather than hold up everyone else's prices.
    priced <- vapply(players, function(p) length(p$prices) > 0, logical(1))
    if (sum(priced) < min_players) stop(sprintf("only %d priced players (need %d)", sum(priced), min_players))
    if (any(!priced)) {
      cat(sprintf("No price yet: %s\n", paste(vapply(players[!priced], function(p) paste(p$firstName, p$lastName), ""),
                                              collapse = ", ")))
    }
    first <- Filter(function(r) identical(as.integer(r$roundNumber), 1L), rounds)
    season <- as.integer(substr(first[[1]]$startDate, 1, 4))
    clubs <- setNames(lapply(squads, function(s) s$name), vapply(squads, function(s) as.character(s$id), ""))
    check_rows(do.call(rbind, lapply(players[priced], player_rows, season = season, clubs = clubs)))
  }, error = function(e) {
    cat(sprintf("AFL Fantasy fetch failed (%s): raw_fantasy_classic_players left untouched\n", conditionMessage(e)))
    NULL
  })
  if (is.null(rows)) return(invisible())
  con <- connect_db()
  on.exit(dbDisconnect(con))
  replace_table_rows(con, "raw_fantasy_classic_players", rows)
  cat(sprintf("Wrote %d AFL Fantasy players for %d, prices up to round %d\n",
              length(unique(rows$fantasy_id)), rows$season[1], max(rows$round)))
}
# nolint end

main()
