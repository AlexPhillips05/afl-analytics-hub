# data_pipeline/fetch_weather.R
# Daily rain and wind at each open-air AFL ground from Open-Meteo (by the ground's coordinates) into raw_venue_weather.
#   observed: the historical archive (reanalysis) for every day a ground hosted a game since 2012 that has no observed
#             row yet (the first run backfills; later runs fetch only new days). The archive lags about 5 days.
#   forecast: the forecast API for grounds with an unplayed fixture in the next 15 days (16 days ahead and 7 back, so a
#             just-played game still has a value until the archive catches up). A ground's forecast rows are replaced.
# Docklands has a roof and is skipped (no weather row, so no wet tag). A ground missing from GROUNDS is skipped with a
# warning: add it (coordinates, time zone, roof).
#
# Open-Meteo's free API is for non-commercial use, with a per-minute limit weighted by the data asked for, so the
# archive backfill pauses between grounds. An API or network error exits with status 1; rows already written stay.
#
# The table is owned by Prisma (database/): this script only deletes and inserts rows.
#
# Run from the repo root:  Rscript data_pipeline/fetch_weather.R

suppressPackageStartupMessages({
  library(httr2)
  library(jsonlite)
})
source("data_pipeline/db_connection.R")

user_agent <- "Behind the Posts - contact@behindtheposts.au"
first_season <- 2012L
archive_lag_days <- 6L
forecast_ahead_days <- 15L
backfill_pause <- 20   # seconds between archive requests (the per-minute limit)

# AFL Tables venue name -> coordinates, time zone and roof. Approximate centre of each ground.
grounds <- data.frame(
  venue = c("M.C.G.", "Docklands", "Adelaide Oval", "Perth Stadium", "Gabba", "Carrara", "S.C.G.", "Kardinia Park",
            "Sydney Showground", "Subiaco", "York Park", "Manuka Oval", "Bellerive Oval", "Football Park",
            "Marrara Oval", "Eureka Stadium", "Stadium Australia", "Norwood Oval", "Traeger Park", "Cazaly's Stadium",
            "Barossa Park", "Summit Sports Park", "Hands Oval", "Jiangwan Stadium", "Wellington", "Riverway Stadium",
            "Blacktown"),
  lat = c(-37.820, -37.816, -34.916, -31.951, -27.486, -28.006, -33.892, -38.158, -33.843, -31.944, -41.426, -35.318,
          -42.877, -34.880, -12.399, -37.540, -33.847, -34.921, -23.708, -16.936, -34.530, -35.080, -33.330, 31.300,
          -41.273, -19.316, -33.770),
  lon = c(144.983, 144.948, 138.596, 115.889, 153.038, 153.367, 151.225, 144.354, 151.068, 115.830, 147.139, 149.135,
          147.373, 138.497, 130.887, 143.848, 151.063, 138.633, 133.873, 145.749, 138.950, 138.860, 115.640, 121.510,
          174.786, 146.730, 150.860),
  tz = c("Australia/Melbourne", "Australia/Melbourne", "Australia/Adelaide", "Australia/Perth", "Australia/Brisbane",
         "Australia/Brisbane", "Australia/Sydney", "Australia/Melbourne", "Australia/Sydney", "Australia/Perth",
         "Australia/Hobart", "Australia/Sydney", "Australia/Hobart", "Australia/Adelaide", "Australia/Darwin",
         "Australia/Melbourne", "Australia/Sydney", "Australia/Adelaide", "Australia/Darwin", "Australia/Brisbane",
         "Australia/Adelaide", "Australia/Adelaide", "Australia/Perth", "Asia/Shanghai", "Pacific/Auckland",
         "Australia/Brisbane", "Australia/Sydney"),
  roof = c(FALSE, TRUE, rep(FALSE, 25)),
  stringsAsFactors = FALSE
)

daily <- function(base, ground, params) {
  query <- c(list(latitude = ground$lat, longitude = ground$lon, timezone = ground$tz,
                  daily = "precipitation_sum,wind_speed_10m_max"), params)
  body <- request(base) |>
    req_url_query(!!!query) |>
    req_user_agent(user_agent) |>
    req_retry(max_tries = 4, backoff = function(i) 65) |>   # a 429 clears within the minute
    req_perform() |>
    resp_body_string()
  d <- fromJSON(body)$daily
  data.frame(venue = ground$venue, date = as.Date(d$time), rain_mm = as.numeric(d$precipitation_sum),
             wind_kmh = as.numeric(d$wind_speed_10m_max), stringsAsFactors = FALSE)
}

# DBI and db_connection.R functions are attached at run time, which the object-usage linter cannot see.
# nolint start: object_usage_linter.
write_rows <- function(con, rows, kind, replace_venue = NULL) {
  rows <- rows[!is.na(rows$rain_mm) | !is.na(rows$wind_kmh), , drop = FALSE]
  rows$kind <- kind
  dbWithTransaction(con, {
    if (!is.null(replace_venue)) {
      dbExecute(con, "DELETE FROM raw_venue_weather WHERE venue = $1 AND kind = $2", params = list(replace_venue, kind))
    } else if (nrow(rows) > 0) {
      dbExecute(con, "CREATE TEMP TABLE new_weather (venue text, date date) ON COMMIT DROP")
      dbAppendTable(con, "new_weather", rows[, c("venue", "date")])
      dbExecute(con, paste("DELETE FROM raw_venue_weather w USING new_weather n",
                           "WHERE w.venue = n.venue AND w.date = n.date AND w.kind = $1"), params = list(kind))
    }
    if (nrow(rows) > 0) dbAppendTable(con, "raw_venue_weather", rows[, c("venue", "date", "kind", "rain_mm", "wind_kmh")])
  })
  nrow(rows)
}

main <- function() {
  con <- connect_db()
  on.exit(dbDisconnect(con))
  today <- Sys.Date()
  game_days <- dbGetQuery(con, paste(
    "SELECT v.name AS venue, m.date FROM matches m JOIN venues v ON v.id = m.venue_id WHERE m.season >= $1",
    "UNION SELECT v.name, f.local_date FROM fixtures f JOIN venues v ON v.id = f.venue_id WHERE f.season >= $1"
  ), params = list(first_season))
  unknown <- setdiff(unique(game_days$venue), grounds$venue)
  if (length(unknown) > 0) cat(sprintf("WARNING: no coordinates for %s (skipped)\n", paste(unknown, collapse = ", ")))
  open_air <- grounds[!grounds$roof, ]

  # Observed: game days the archive can have, without an observed row yet.
  have <- dbGetQuery(con, "SELECT venue, date FROM raw_venue_weather WHERE kind = 'observed'")
  wanted <- game_days[game_days$venue %in% open_air$venue & game_days$date <= today - archive_lag_days, ]
  missing <- wanted[!paste(wanted$venue, wanted$date) %in% paste(have$venue, have$date), ]
  observed <- 0L
  for (venue in sort(unique(missing$venue))) {
    days <- missing$date[missing$venue == venue]
    ground <- open_air[open_air$venue == venue, ]
    rows <- tryCatch(daily("https://archive-api.open-meteo.com/v1/archive", ground,
                           list(start_date = format(min(days)), end_date = format(max(days)))),
                     error = function(e) {
                       cat(sprintf("Archive failed for %s: %s\n", venue, conditionMessage(e)))
                       quit(save = "no", status = 1)
                     })
    observed <- observed + write_rows(con, rows[rows$date %in% days, ], "observed")
    if (length(days) > 30) Sys.sleep(backfill_pause)   # big ranges weigh heavily against the per-minute limit
  }

  # Forecast: grounds with an unplayed fixture in the next fortnight.
  upcoming <- dbGetQuery(con, paste(
    "SELECT DISTINCT v.name AS venue FROM fixtures f JOIN venues v ON v.id = f.venue_id",
    "WHERE f.match_id IS NULL AND f.local_date BETWEEN $1 AND $2"
  ), params = list(today, today + forecast_ahead_days))
  forecast <- 0L
  for (venue in intersect(upcoming$venue, open_air$venue)) {
    ground <- open_air[open_air$venue == venue, ]
    rows <- tryCatch(daily("https://api.open-meteo.com/v1/forecast", ground, list(forecast_days = 16, past_days = 7)),
                     error = function(e) {
                       cat(sprintf("Forecast failed for %s: %s\n", venue, conditionMessage(e)))
                       quit(save = "no", status = 1)
                     })
    forecast <- forecast + write_rows(con, rows, "forecast", replace_venue = venue)
  }
  cat(sprintf("Weather: %d observed days written (%d grounds); forecasts for %d grounds (%d days)\n",
              observed, length(unique(missing$venue)), length(intersect(upcoming$venue, open_air$venue)), forecast))
}
# nolint end

main()
