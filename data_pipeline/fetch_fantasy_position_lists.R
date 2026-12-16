# data_pipeline/fetch_fantasy_position_lists.R
# Fetch AFL Fantasy's positions into raw_fantasy_position_lists:
# - pre-season (after_round -1): each season's "every player, every position" article. Every table row whose cells
#   include a position (DEF, MID, RUC/RUCK, FWD, or several joined by "/") is kept as printed: name (first cell), club
#   (second), positions. A failed or short fetch (under 500 rows) leaves that season's rows untouched.
# - in-season DPP/TPP updates (after_round = the round the update followed; it applies from the next): each update
#   article's tables "Player | Club | <old> | <new>", kept with the old and new positions as printed. A failed or
#   empty fetch leaves that update's rows untouched.
# Name matching and club codes are handled in Python (fantasy_projection/position_lists.py).
#
# Add next season's pre-season article to `articles` once AFL.com.au publishes it (usually December), and each
# in-season update to `updates` once published (usually after rounds 5, 11 and 17).
#
# Run from the repo root:  Rscript data_pipeline/fetch_fantasy_position_lists.R

suppressPackageStartupMessages(library(rvest))
source("data_pipeline/db_connection.R")

articles <- c(
  "2022" = "https://dreamteamtalk.com/2021/12/06/2022-afl-fantasy-positions/",
  "2023" = "https://dreamteamtalk.com/2022/12/10/all-the-2023-afl-fantasy-positions/",
  "2024" = "https://www.afl.com.au/news/1066775/fantasy-2024-every-player-every-position",
  "2025" = "https://www.afl.com.au/news/1259787/fantasy-2025-every-player-every-position-for-the-2025-season",
  "2026" = "https://www.afl.com.au/news/1456989/fantasy-2026-every-player-every-position",
  "2027" = "https://www.afl.com.au/news/1645224/fantasy-2027-every-player-every-position"
)
# Season, the round the update followed, URL (the developer's archive of AFL.com.au update articles; 2022 on, as the
# site shows positions from 2022).
updates <- data.frame(
  season = c(2022, 2022, 2022, 2023, 2023, 2023, 2024, 2024, 2024, 2025, 2025, 2025, 2026, 2026, 2026),
  after_round = c(5, 11, 17, 5, 11, 17, 6, 11, 17, 5, 11, 17, 5, 11, 17),
  url = c(
    "https://www.afl.com.au/news/744532/fantasy-dpps-revealed-check-out-all-the-position-updates",
    "https://www.afl.com.au/news/771541/new-fantasy-dpps-star-bulldogs-double-up-new-ruck-options",
    "https://www.afl.com.au/news/797154/new-fantasy-dpps-giant-harry-himmelberg-saint-rowan-marshall-add-flexibility",
    "https://www.afl.com.au/news/904483/fantasy-dpps-revealed-check-out-all-the-position-updates/",
    "https://www.afl.com.au/news/937385/fantasy-dpps-revealed-check-out-all-the-position-updates/",
    "https://www.afl.com.au/news/966851/fantasy-dpps-revealed-check-out-all-the-position-updates/",
    "https://www.afl.com.au/news/1110618/fantasy-dpps-revealed-check-out-all-the-position-updates",
    "https://www.afl.com.au/news/1137667/fantasy-dpps-revealed-check-out-all-the-position-updates",
    "https://www.afl.com.au/news/1163633/fantasy-dpps-revealed-check-out-all-the-position-updates",
    "https://www.afl.com.au/news/1295881/fantasy-dpps-revealed-check-out-all-the-position-updates",
    "https://www.afl.com.au/news/1327048/fantasy-dpps-revealed-check-out-all-the-position-updates",
    "https://www.afl.com.au/news/1355612/fantasy-dpps-revealed-check-out-the-final-position-updates",
    "https://www.afl.com.au/news/1491960/fantasy-dpps-first-tpp-revealed-check-out-all-the-position-updates",
    "https://www.afl.com.au/news/1526428",
    "https://www.afl.com.au/news/1550901/fantasy-tppsdpps-revealed-check-out-the-position-updates"
  ),
  stringsAsFactors = FALSE
)
min_rows <- 500
position_pattern <- "^(DEF|MID|RUCK?|FWD)(\\s*/\\s*(DEF|MID|RUCK?|FWD))*$"

article_rows <- function(url) {
  page <- read_html(url)
  rows <- lapply(html_elements(page, "tr"), function(tr) {
    cells <- trimws(gsub(" ", " ", html_text2(html_elements(tr, "td, th"))))
    at <- which(grepl(position_pattern, cells, ignore.case = TRUE))
    if (length(at) == 0 || at[1] < 3) return(NULL)
    data.frame(player_name = cells[1], club = cells[2], positions = cells[at[1]], stringsAsFactors = FALSE)
  })
  do.call(rbind, rows)
}

# An update article's rows: name, club, then the old and new positions (the last two position cells).
update_rows <- function(url) {
  page <- read_html(url)
  rows <- lapply(html_elements(page, "tr"), function(tr) {
    cells <- trimws(gsub(" ", " ", html_text2(html_elements(tr, "td"))))
    at <- which(grepl(position_pattern, cells, ignore.case = TRUE))
    if (length(at) < 2 || at[1] < 3) return(NULL)
    data.frame(player_name = cells[1], club = cells[2], old_positions = cells[at[length(at) - 1]],
               positions = cells[at[length(at)]], stringsAsFactors = FALSE)
  })
  do.call(rbind, rows)
}

fetch_updates <- function(con) {
  for (i in seq_len(nrow(updates))) {
    u <- updates[i, ]
    rows <- tryCatch(update_rows(u$url), error = function(e) {
      cat(sprintf("%d after round %d: fetch failed (%s): rows left untouched\n", u$season, u$after_round,
                  conditionMessage(e)))
      NULL
    })
    if (is.null(rows) || nrow(rows) == 0) {
      if (!is.null(rows)) cat(sprintf("%d after round %d: no rows parsed: rows left untouched\n", u$season,
                                      u$after_round))
      next
    }
    rows$season <- as.integer(u$season)
    rows$after_round <- as.integer(u$after_round)
    rows$source_url <- u$url
    dbWithTransaction(con, {
      dbExecute(con, "DELETE FROM raw_fantasy_position_lists WHERE season = $1 AND after_round = $2",
                params = list(as.integer(u$season), as.integer(u$after_round)))
      dbAppendTable(con, "raw_fantasy_position_lists", rows)
    })
    cat(sprintf("%d after round %d: %d players\n", u$season, u$after_round, nrow(rows)))
    Sys.sleep(1)
  }
}

# nolint start: object_usage_linter.
main <- function() {
  con <- connect_db()
  on.exit(dbDisconnect(con))
  for (season in names(articles)) {
    url <- articles[[season]]
    rows <- tryCatch(article_rows(url), error = function(e) {
      cat(sprintf("%s: fetch failed (%s): rows left untouched\n", season, conditionMessage(e)))
      NULL
    })
    if (is.null(rows)) next
    if (nrow(rows) < min_rows) {
      cat(sprintf("%s: only %d rows parsed (need %d): rows left untouched\n", season, nrow(rows), min_rows))
      next
    }
    rows$season <- as.integer(season)
    rows$after_round <- -1L
    rows$source_url <- url
    dbWithTransaction(con, {
      dbExecute(con, "DELETE FROM raw_fantasy_position_lists WHERE season = $1 AND after_round = -1",
                params = list(as.integer(season)))
      dbAppendTable(con, "raw_fantasy_position_lists", rows)
    })
    cat(sprintf("%s: %d rows (%d players)\n", season, nrow(rows), nrow(unique(rows[c("player_name", "club")]))))
  }
  fetch_updates(con)
}
# nolint end

main()
