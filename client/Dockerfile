# --- Builder Stage ---
FROM node:20-alpine AS builder

WORKDIR /app

# Copy dependency manifests
COPY package.json package-lock.json* pnpm-lock.yaml* yarn.lock* ./

# Install dependencies
RUN npm install

# Copy the rest of the app
COPY . .

# Next.js embeds public configuration into the browser bundle during build.
ARG NEXT_PUBLIC_API_BASE_URL
ENV NEXT_PUBLIC_API_BASE_URL=$NEXT_PUBLIC_API_BASE_URL
ARG CANONICAL_FRONTEND_URL
ARG AZURE_FRONTEND_HOSTNAME
ENV CANONICAL_FRONTEND_URL=$CANONICAL_FRONTEND_URL
ENV AZURE_FRONTEND_HOSTNAME=$AZURE_FRONTEND_HOSTNAME
RUN test -n "$NEXT_PUBLIC_API_BASE_URL" || (echo "NEXT_PUBLIC_API_BASE_URL must be supplied as a build argument" >&2; exit 1)

# Build the app with standalone output
RUN npm run build

# --- Runtime Stage ---
FROM node:20-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production

# Copy standalone build output
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/public ./public

COPY --from=builder /app/next.config.js ./next.config.js
# COPY --from=builder /app/.env ./

# Start the server
CMD ["node", "server.js"]
