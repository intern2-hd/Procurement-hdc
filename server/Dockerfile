# Use official Python base image
FROM python:3.13-slim-bookworm

# Set environment variables for Flask
ENV FLASK_APP=core/server.py
ENV FLASK_ENV=production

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
    poppler-utils && \
    apt-get clean && \
    rm -rf /var/lib/apt/lists/*

# Add PostgreSQL repository for version 17
RUN curl -fsSL https://www.postgresql.org/media/keys/ACCC4CF8.asc | gpg --dearmor -o /usr/share/keyrings/postgresql-archive-keyring.gpg && \
    echo "deb [arch=$(dpkg --print-architecture) signed-by=/usr/share/keyrings/postgresql-archive-keyring.gpg] https://apt.postgresql.org/pub/repos/apt bookworm-pgdg main" > /etc/apt/sources.list.d/postgresql.list && \
    apt-get update

# Install PostgreSQL client version 17
RUN apt-get install -y postgresql-client-17 && \
    apt-get clean && \
    rm -rf /var/lib/apt/lists/*

# Install Microsoft SQL Server ODBC driver 18 dependencies


# Set working directory
WORKDIR /app

# Copy and install Python dependencies
RUN pip install --no-cache-dir \
    --extra-index-url https://download.pytorch.org/whl/cpu \
    -r requirements.txt
    
# Copy project files
COPY . /app/

# Make sure the start script is copied and has execution permissions
RUN chmod +x /app/start.sh

# Expose port
EXPOSE 8000

# Use the shell script as the entry point
CMD ["/app/start.sh"]
