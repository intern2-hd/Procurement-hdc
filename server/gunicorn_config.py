# gunicorn.conf.py

# CPU cores: 0.5 on Render → 1 worker only
workers = 2

# Async worker for WebSocket support (Socket.IO)
worker_class = "gthread"

threads = 4

# Each worker can handle many concurrent socket clients
# worker_connections = 1000

# Timeout: keep slightly higher to tolerate DB or network lag
timeout = 120
graceful_timeout = 90
keepalive = 2

# Bind to all interfaces on port 8000 (Render default)
bind = "0.0.0.0:8000"

# Prevent memory leaks by recycling workers occasionally
max_requests = 400
max_requests_jitter = 30

# Logging
accesslog = "-"
errorlog = "-"
loglevel = "info"

# Preload app disabled — avoids large shared memory footprint
# preload_app = False
