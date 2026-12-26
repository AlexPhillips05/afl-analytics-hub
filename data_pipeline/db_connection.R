# data_pipeline/db_connection.R
# Shared PostgreSQL connection for the R fetch scripts (source it from the repo root).
# Reads DATABASE_URL from data_pipeline/.env; an already-set DATABASE_URL takes precedence.

suppressPackageStartupMessages(library(DBI))

connect_db <- function() {
  if (Sys.getenv("DATABASE_URL") == "") readRenviron("data_pipeline/.env")
  url <- Sys.getenv("DATABASE_URL")
  if (url == "") stop("DATABASE_URL is not set: add it to data_pipeline/.env (see .env.example)")

  # RPostgres doesn't accept a URL, so split postgresql://user:password@host:port/dbname into parts.
  parts <- regmatches(url, regexec("^postgres(?:ql)?://([^:@/]+):([^@]*)@([^:/]+)(?::([0-9]+))?/([^?]+)", url, perl = TRUE))[[1]]
  if (length(parts) == 0) stop("DATABASE_URL must look like postgresql://user:password@host:port/dbname")
  con <- dbConnect(
    RPostgres::Postgres(),
    user = URLdecode(parts[2]), password = URLdecode(parts[3]), host = parts[4],
    port = if (parts[5] == "") 5432L else as.integer(parts[5]), dbname = parts[6]
  )
  # The same guard as db/connection.py: afl_analytics on the PC, afl_analytics_live on the server and via ./prod.sh.
  expected <- Sys.getenv("EXPECTED_DATABASE", "afl_analytics")
  actual <- dbGetQuery(con, "SELECT current_database() AS name")$name[1]
  if (actual != expected) {
    dbDisconnect(con)
    stop(sprintf("connected to database '%s' but EXPECTED_DATABASE is '%s': refusing to continue (live is reached only through ./prod.sh)",
                 actual, expected))
  }
  con
}

# Replace every row of a Prisma-managed table, in one transaction. Never drops or recreates the table
# (dbWriteTable(overwrite = TRUE) would), so the schema stays owned by Prisma.
replace_table_rows <- function(con, table, rows) {
  invisible(dbWithTransaction(con, {
    dbExecute(con, paste("DELETE FROM", dbQuoteIdentifier(con, table)))
    dbAppendTable(con, table, rows)
  }))
}

# Seasons a per-season fetch replaces: the latest only (the season in play; earlier seasons don't change), or every
# season from first_season with --all on the command line. A table with no earlier season yet (a new database) gets
# every season.
fetch_seasons <- function(first_season, latest_season, has_earlier, args = commandArgs(trailingOnly = TRUE)) {
  if ("--all" %in% args || !has_earlier) first_season:latest_season else latest_season
}

# TRUE if `table` holds a row for any season before `season`.
has_earlier_seasons <- function(con, table, season) {
  isTRUE(dbGetQuery(con, sprintf("SELECT EXISTS (SELECT 1 FROM %s WHERE season < %d) AS x",
                                 dbQuoteIdentifier(con, table), as.integer(season)))$x[1])
}

# Replace the rows of the given seasons only, in one transaction; `rows` may be NULL or empty. Stops, writing
# nothing, if a season the table already holds came back with no rows (a failed fetch must not wipe stored data).
# Like replace_table_rows, never drops or recreates the table.
replace_season_rows <- function(con, table, rows, seasons) {
  in_list <- paste(as.integer(seasons), collapse = ", ")
  stored <- dbGetQuery(con, sprintf("SELECT DISTINCT season FROM %s WHERE season IN (%s)",
                                    dbQuoteIdentifier(con, table), in_list))$season
  fetched <- if (is.null(rows) || nrow(rows) == 0) integer(0) else unique(rows$season)
  outside <- setdiff(fetched, as.integer(seasons))
  if (length(outside) > 0) {
    stop(sprintf("%s: rows hold season(s) %s outside the seasons being replaced: nothing written",
                 table, paste(sort(outside), collapse = ", ")))
  }
  lost <- setdiff(stored, fetched)
  if (length(lost) > 0) {
    stop(sprintf("%s: the fetch returned nothing for season(s) %s, which the table holds: nothing written",
                 table, paste(sort(lost), collapse = ", ")))
  }
  invisible(dbWithTransaction(con, {
    dbExecute(con, sprintf("DELETE FROM %s WHERE season IN (%s)", dbQuoteIdentifier(con, table), in_list))
    if (length(fetched) > 0) dbAppendTable(con, table, rows)
  }))
}
