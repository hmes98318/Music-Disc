FROM node:24.24.0-slim AS node_build

WORKDIR /tmp

RUN apt-get update && \
    apt-get install --no-install-recommends -y g++ make python3

COPY . .

RUN npm ci && \
    npm --prefix ./dashboard ci && \
    npm run build && \
    npm prune --omit=dev


############################################################

FROM node:24.24.0-slim

WORKDIR /bot

RUN apt-get update && \
    apt-get install --no-install-recommends -y openjdk-17-jre-headless && \
    rm -rf /var/lib/apt/lists/*


COPY --from=node_build /tmp/dist ./dist
COPY --from=node_build /tmp/node_modules ./node_modules
# Settings of the local node, its working directory is `lavalink/`
COPY --from=node_build /tmp/deploy/lavalink/application.yml ./lavalink/application.yml
COPY --from=node_build /tmp/dashboard/.output/public ./dashboard/.output/public

COPY --from=node_build /tmp/package*.json ./
COPY --from=node_build /tmp/config.js ./


ENTRYPOINT ["node", "./dist/src/index.js"]
