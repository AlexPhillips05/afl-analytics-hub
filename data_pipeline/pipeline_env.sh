# shellcheck shell=bash
# Sourced by update_round.sh, update_lineups.sh and update_injuries.sh (from the repo root). Makes sure the database
# answers and Python is ready, wherever the scripts run:
#   - the PC against the local database: DATABASE_URL isn't set in the shell (Python and R read data_pipeline/.env),
#     so start the local PostgreSQL if it's down (may ask for your sudo password);
#   - ./prod.sh run and the server's pipeline container: DATABASE_URL is set; it must answer, nothing is started.
# The PC's venv is activated when it exists; the container has its Python on PATH already.
if [[ -n "${DATABASE_URL:-}" ]]; then
  if ! pg_isready -q -d "$DATABASE_URL"; then
    echo "The database in DATABASE_URL isn't answering: stopping." >&2
    exit 1
  fi
elif ! pg_isready -q; then
  echo "Starting PostgreSQL (may ask for your sudo password)..."
  sudo service postgresql start
fi
if [[ -f data_pipeline/venv/bin/activate ]]; then
  # shellcheck disable=SC1091
  source data_pipeline/venv/bin/activate
fi
