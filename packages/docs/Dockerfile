# MemMesh docs site — amd64 container, built in GitHub Actions.
# Nextra (Next.js standalone output), run as `node server.js` behind the shared ALB.
FROM node:22.23.4-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install --no-audit --no-fund

FROM node:22.23.4-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:22.23.4-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3011
ENV HOSTNAME=0.0.0.0
# Standalone output: a minimal server.js + traced node_modules, plus static assets.
COPY --from=builder /app/public ./public
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
EXPOSE 3011
# Run as the unprivileged `node` user (uid 1000) — matches the pod's
# runAsNonRoot/runAsUser. Files above are root-owned and read-only to it;
# .next/cache and /tmp are emptyDir mounts in the Deployment.
USER node
CMD ["node", "server.js"]
