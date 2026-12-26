# Behind the Posts pipeline image: R (the fetch scripts), Python (loads and models) and the update scripts. Run on the
# server by deploy/run_job.sh (docker compose run --rm pipeline <command>). Build context is the repo root:
#   docker compose -f deploy/compose.yml --profile tools build pipeline
# Model files are not in the image: deploy/compose.yml mounts /srv/behindtheposts/models at data_pipeline/data.
FROM ubuntu:24.04

ENV DEBIAN_FRONTEND=noninteractive TZ=Australia/Perth LANG=C.UTF-8
# R 4.3.3 and Python 3.12 are Ubuntu 24.04's own (the versions the PC runs). The -dev libraries are for the R
# packages CRAN builds from source (it has no arm64 binaries); postgresql-client gives pg_isready.
RUN apt-get update && apt-get install -y --no-install-recommends \
      r-base-core r-base-dev python3 python3-venv postgresql-client ca-certificates tzdata curl \
      libcurl4-openssl-dev libssl-dev libxml2-dev libpq-dev \
    && rm -rf /var/lib/apt/lists/*

# The packages the fetch scripts load (data_pipeline/fetch_*.R, db_connection.R). fitzRoy is pinned to the PC's
# version: fetch_coaches_votes.R calls its internal scrape_coaches_votes(), which a new release could change.
RUN Rscript -e 'options(repos = c(CRAN = "https://cloud.r-project.org"), Ncpus = 2L); \
      pkgs <- c("DBI", "RPostgres", "httr", "httr2", "jsonlite", "rvest", "curl"); \
      install.packages(c("remotes", pkgs)); \
      remotes::install_version("fitzRoy", version = "1.7.0", upgrade = "never"); \
      for (p in c("fitzRoy", pkgs)) { \
        if (!requireNamespace(p, quietly = TRUE)) stop("R package missing: ", p); \
        cat(p, as.character(packageVersion(p)), "\n") }'

COPY data_pipeline/requirements.txt /tmp/requirements.txt
RUN python3 -m venv /opt/venv && /opt/venv/bin/pip install --no-cache-dir -r /tmp/requirements.txt
ENV PATH=/opt/venv/bin:$PATH PYTHONDONTWRITEBYTECODE=1

WORKDIR /app
COPY update_round.sh update_lineups.sh update_injuries.sh ./
COPY data_pipeline ./data_pipeline
RUN useradd --create-home --uid 10002 pipeline
USER pipeline
