# Use official Python base image
FROM python:3.12-slim-bookworm

# Environment variables
ENV FLASK_APP=core/server.py
ENV FLASK_ENV=production
ENV PYTHONUNBUFFERED=1

# ------------------------------
# System dependencies
# ------------------------------
RUN apt-get update && apt-get install -y --no-install-recommends \
    gcc \
    curl \
    gnupg \
    apt-transport-https \
    unixodbc \
    unixodbc-dev \
    libpq-dev \
    libssl-dev \
    wget \
    ca-certificates \
    tesseract-ocr \
    poppler-utils \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/*

# ------------------------------
# PostgreSQL client 17
# ------------------------------
RUN curl -fsSL https://www.postgresql.org/media/keys/ACCC4CF8.asc | \
    gpg --dearmor -o /usr/share/keyrings/postgresql-archive-keyring.gpg && \
    echo "deb [arch=$(dpkg --print-architecture) signed-by=/usr/share/keyrings/postgresql-archive-keyring.gpg] \
    https://apt.postgresql.org/pub/repos/apt bookworm-pgdg main" \
    > /etc/apt/sources.list.d/postgresql.list && \
    apt-get update && \
    apt-get install -y postgresql-client-17 && \
    apt-get clean && \
    rm -rf /var/lib/apt/lists/*

# ------------------------------
# App directory
# ------------------------------
WORKDIR /app

# ✅ COPY requirements FIRST
COPY requirements.txt /app/requirements.txt

# ✅ Install Python deps (Torch CPU for EasyOCR)
RUN pip install --no-cache-dir \
    --extra-index-url https://download.pytorch.org/whl/cpu \
    -r requirements.txt

# ✅ Copy rest of project
COPY . /app/

# Ensure start script is executable
RUN chmod +x /app/start.sh

# Expose Flask port
EXPOSE 8000

# Start app
CMD ["/app/start.sh"]
