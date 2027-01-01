# data_pipeline/fetch_drafts.R
# Fetch every AFL draft entry from Wikipedia's "<year> AFL draft" pages (2011 on) into raw_draft_picks: national,
# pre-season, rookie and mid-season drafts, category B rookies and supplemental signings. Names, clubs and picks are
# kept as printed (load_drafts.py cleans and matches them). Passed selections, rookie elevations and page footer rows
# are not entries.
# Every row is replaced, and only if every year's national draft was found.
#
# The table is owned by Prisma (database/): this script only replaces rows (see db_connection.R).
#
# Run from the repo root, by hand each December:  Rscript data_pipeline/fetch_drafts.R

suppressPackageStartupMessages({
  library(rvest)
  library(httr2)
})

first_year <- 2011
min_national <- 40
wanted <- "national draft|rookie draft|pre-season draft|mini-draft|category b|supplemental"
# How the pages mark a player moved up from the club's own rookie or scholarship list, in whichever column.
elevation <- "(rookie|scholarship) (elevation|promotion|upgrade)"

draft_page <- function(year) {
  request(sprintf("https://en.wikipedia.org/wiki/%d_AFL_draft", year)) |>
    req_user_agent("Behind the Posts - contact@behindtheposts.au") |>
    req_timeout(30) |>
    req_retry(max_tries = 3) |>
    req_perform() |>
    resp_body_html()
}

# One table's entries under its section heading, or NULL when it isn't a list of players drafted.
table_entries <- function(node, year) {
  section <- html_text2(html_element(node, xpath = "preceding::*[self::h2 or self::h3][1]"))
  if (is.na(section) || !grepl(wanted, section, ignore.case = TRUE)) return(NULL)
  d <- html_table(node, convert = FALSE)
  column <- function(names) which(tolower(names(d)) %in% names)[1]
  player <- column(c("player", "name"))
  club <- column(c("club", "drafted to", "afl club"))
  if (is.na(player) || is.na(club) || nrow(d) == 0) return(NULL)
  pick <- column("pick")
  picks <- if (is.na(pick)) rep(NA_integer_, nrow(d)) else suppressWarnings(as.integer(gsub("\\D", "", d[[pick]])))
  out <- data.frame(year = as.integer(year), section = section, pick = picks, player_name = d[[player]],
                    club = d[[club]], stringsAsFactors = FALSE)
  elevated <- apply(as.matrix(d), 1, function(cells) any(grepl(elevation, cells, ignore.case = TRUE)))
  # Not passes, relinquished picks, a repeated heading row or the table's "Source" footer.
  out[!elevated & !is.na(out$player_name) & nzchar(out$player_name) &
        !grepl("^(pass|relinquished|player$|source(\\[|:|$))", out$player_name, ignore.case = TRUE), ]
}

year_entries <- function(year) {
  rows <- do.call(rbind, lapply(html_elements(draft_page(year), "table.wikitable"), table_entries, year = year))
  national <- sum(grepl("national", rows$section, ignore.case = TRUE))
  cat(sprintf("  %d: %d entries, %d in the national draft\n", year, NROW(rows), national))
  if (national < min_national) stop(sprintf("Only %d national picks read for %d: nothing written", national, year))
  rows
}

# nolint start: object_usage_linter.
main <- function() {
  # The national draft is in late November: this year's page counts once it has been held.
  last <- as.integer(format(Sys.Date() - 335, "%Y"))
  rows <- do.call(rbind, lapply(first_year:last, year_entries))
  source("data_pipeline/db_connection.R")
  con <- connect_db()
  on.exit(dbDisconnect(con))
  replace_table_rows(con, "raw_draft_picks", rows)
  cat(sprintf("Wrote %d draft entries to raw_draft_picks\n", nrow(rows)))
}
# nolint end

if (sys.nframe() == 0) main()
