#!/bin/bash

# Exit immediately if a command exits with a non-zero status.
set -e

# 1. Apply database migrations using your specific app path
echo "Applying database migrations..."
flask --app core/server.py db upgrade

# 2. Start the Gunicorn server
echo "Starting Gunicorn server..."
exec gunicorn --config gunicorn_config.py core.server:app