#!/bin/bash

# Exit immediately if a command exits with a non-zero status.
set -e

# Database migrations run separately as a one-off release job.
# Do not run them here: every Container Apps replica executes this script.
echo "Starting RQ worker..."
rq worker default --url "${REDISURL:-redis://localhost:6379/0}" &

echo "Starting Gunicorn server..."
exec gunicorn --config gunicorn_config.py core.server:app
