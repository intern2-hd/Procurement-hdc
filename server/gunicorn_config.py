# Number of CPU cores
workers = 3  # Using a small number of workers for minimal CPU usage

# Worker class for asynchronous, non-blocking behavior
worker_class = (
    "gevent"  # Gevent for better performance under concurrency (or use 'eventlet')
)

# Maximum number of simultaneous clients per worker
worker_connections = 750  # Set a high connection limit per worker

# Set timeout (to avoid workers being stuck in case of long-running requests)
timeout = 120  # 90 seconds timeout
keepalive = 5

# Set the bind address (default is 127.0.0.1:8000, can be customized)
bind = "0.0.0.0:8000"

# Limit the number of requests a worker will handle before being restarted (to prevent memory leaks)
max_requests = 1000
max_requests_jitter = (
    50  # Randomize max_requests slightly to avoid all workers being restarted at once
)

# Log configuration (you can redirect logs as needed)
accesslog = "-"
errorlog = "-"
loglevel = "info"

# Enable graceful worker restart on receipt of SIGQUIT signal
graceful_timeout = 90
