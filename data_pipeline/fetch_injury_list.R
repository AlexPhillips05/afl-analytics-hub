# data_pipeline/fetch_injury_list.R
# Fetch the AFL.com.au injury list (https://www.afl.com.au/matches/injury-list) into raw_afl_injury_list, as printed:
# one row per listed player (player, injury, estimated return) with the table's club hint (the alt text, title or logo
# file code of the nearest image before the table; Python confirms the club by matching names to club lists).
#
# A page's snapshot date (updated_date) is the latest "Updated: <Month D, YYYY>" it prints, else the capture date.
# Rows are replaced per snapshot date and source (a live re-fetch of the same date replaces the earlier one; two
# archive captures of one list are both kept, and load_injury_list.py takes the latest fetched).
#
# Default: the live page (AFL.com.au usually updates it Wednesday afternoon AWST; fetch from about 6pm).
# --backfill [from_year]: past pages from the Wayback Machine (2020 on by default), one capture per week (the one
# nearest Friday), slowly (it rate-limits: 10 s between requests, a minute's pause and up to 3 tries on a refusal).
# Captures already stored are skipped, so a stopped backfill resumes where it left off.
#
# Run from the repo root:  Rscript data_pipeline/fetch_injury_list.R [--backfill [2020]]

suppressPackageStartupMessages({
  library(rvest)
  library(jsonlite)
})
source("data_pipeline/db_connection.R")

live_url <- "https://www.afl.com.au/matches/injury-list"
user_agent <- "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36"
min_live_rows <- 1 # the off-season page lists only the Grand Final sides
pause_s <- 10

month_date <- function(text) {
  found <- regmatches(text, gregexpr("Updated:?\\s*[A-Z][a-z]+ \\d{1,2},? \\d{4}", text))[[1]]
  if (length(found) == 0) return(NA)
  dates <- as.Date(sub("Updated:?\\s*", "", sub(",", "", found)), format = "%B %d %Y")
  if (all(is.na(dates))) NA else max(dates, na.rm = TRUE)
}

# The page's tables in order, each with the club hint of the nearest image before it.
parse_page <- function(html, capture_date) {
  page <- read_html(html)
  nodes <- html_elements(page, xpath = "//table | //img")
  hint <- NA_character_
  out <- list()
  index <- 0L
  for (node in nodes) {
    if (html_name(node) == "img") {
      alt <- trimws(c(html_attr(node, "alt"), html_attr(node, "title")))
      alt <- alt[!is.na(alt) & nchar(alt) > 1]
      code <- regmatches(html_attr(node, "src"), regexpr("[/_]([A-Z]{2,5})[_-][^/]*\\.(png|jpg|jpeg|svg|webp)",
                                                          html_attr(node, "src")))
      # Both when there are both ("Branding image | BRIS"): Python uses whichever names a club.
      parts <- c(if (length(alt) > 0) alt[1], if (length(code) > 0) sub("^[/_]([A-Z]{2,5}).*$", "\\1", code))
      if (length(parts) > 0) hint <- paste(parts, collapse = " | ")
      next
    }
    index <- index + 1L
    rows <- lapply(html_elements(node, "tr"), function(tr) {
      cells <- trimws(gsub(" ", " ", html_text2(html_elements(tr, "td, th"))))
      if (length(cells) != 3 || toupper(cells[1]) == "PLAYER" || cells[1] == "") return(NULL)
      data.frame(table_index = index, club_hint = hint, player_name = cells[1], injury = cells[2],
                 estimated_return = cells[3], stringsAsFactors = FALSE)
    })
    out[[length(out) + 1]] <- do.call(rbind, rows)
  }
  rows <- do.call(rbind, out)
  if (is.null(rows)) return(NULL)
  updated <- month_date(html_text2(page))
  rows$updated_date <- if (is.na(updated)) capture_date else updated
  rows
}

fetch <- function(url) {
  for (attempt in 1:3) {
    res <- tryCatch(httr::GET(url, httr::user_agent(user_agent), httr::timeout(60)), error = function(e) NULL)
    if (!is.null(res) && httr::status_code(res) == 200) return(httr::content(res, as = "text", encoding = "UTF-8"))
    status <- if (is.null(res)) "no response" else httr::status_code(res)
    cat(sprintf("  %s: %s (try %d)\n", url, status, attempt))
    Sys.sleep(60)
  }
  NULL
}

store <- function(con, rows, source) {
  rows$source <- source
  dbWithTransaction(con, {
    for (d in unique(as.character(rows$updated_date))) {
      dbExecute(con, "DELETE FROM raw_afl_injury_list WHERE updated_date = $1 AND source = $2",
                params = list(d, source))
    }
    dbAppendTable(con, "raw_afl_injury_list", rows)
  })
}

live <- function(con) {
  html <- fetch(live_url)
  if (is.null(html)) stop("the injury list page did not load")
  rows <- parse_page(html, Sys.Date())
  if (is.null(rows) || nrow(rows) < min_live_rows) {
    cat("No injury rows parsed: nothing stored\n")
    return(invisible())
  }
  store(con, rows, "live")
  cat(sprintf("Injury list updated %s: %d players in %d tables\n", format(max(rows$updated_date)), nrow(rows),
              length(unique(rows$table_index))))
}

# One capture per week (Monday to Sunday), the one nearest that week's Friday.
weekly_captures <- function(from_year) {
  cdx <- paste0("https://web.archive.org/cdx/search/cdx?url=afl.com.au/matches/injury-list&output=json",
                "&fl=timestamp&filter=statuscode:200&collapse=timestamp:8&from=", from_year)
  stamps <- fromJSON(fetch(cdx))[-1, 1]
  days <- as.Date(substr(stamps, 1, 8), format = "%Y%m%d")
  week <- format(days, "%G-%V")
  friday <- as.Date(paste(week, 5), format = "%G-%V %u")
  pick <- tapply(seq_along(stamps), week, function(i) i[which.min(abs(as.numeric(days[i] - friday[i])))])
  data.frame(stamp = stamps[unlist(pick)], day = days[unlist(pick)], stringsAsFactors = FALSE)
}

backfill <- function(con, from_year) {
  captures <- weekly_captures(from_year)
  done <- dbGetQuery(con, "SELECT DISTINCT source FROM raw_afl_injury_list WHERE source LIKE 'wayback:%'")$source
  todo <- captures[!paste0("wayback:", captures$stamp) %in% done, ]
  cat(sprintf("%d weekly captures since %d; %d to fetch\n", nrow(captures), from_year, nrow(todo)))
  for (i in seq_len(nrow(todo))) {
    stamp <- todo$stamp[i]
    html <- fetch(sprintf("https://web.archive.org/web/%sid_/https://www.afl.com.au/matches/injury-list", stamp))
    rows <- if (is.null(html)) NULL else tryCatch(parse_page(html, todo$day[i]), error = function(e) NULL)
    if (is.null(rows) || nrow(rows) == 0) {
      cat(sprintf("  %s: no rows\n", stamp))
    } else {
      store(con, rows, paste0("wayback:", stamp))
      cat(sprintf("  %s: updated %s, %d players\n", stamp, format(max(rows$updated_date)), nrow(rows)))
    }
    Sys.sleep(pause_s)
  }
}

# nolint start: object_usage_linter.
main <- function() {
  args <- commandArgs(trailingOnly = TRUE)
  con <- connect_db()
  on.exit(dbDisconnect(con))
  if ("--backfill" %in% args) {
    at <- match("--backfill", args)
    from_year <- if (length(args) > at && grepl("^\\d{4}$", args[at + 1])) as.integer(args[at + 1]) else 2020L
    backfill(con, from_year)
  } else {
    live(con)
  }
}
# nolint end

main()
