# node:24.22.1-alpine3.24, pinned by digest
FROM node@sha256:06d7adf3e0ef61a13f1d28682726366f97a15aa1888c934d3ecec86c33918b53 AS builder

RUN apk add --no-cache \
    cmake \
    g++ \
    jq \
    make \
    python3

WORKDIR /app/builder
RUN chown -R node: /app
RUN corepack enable

USER node

COPY --chown=node:node . .

ENV YARN_ENABLE_SCRIPTS=false

RUN yarn install \
    --immutable \
    --inline-builds \
    --mode=skip-build && \
    yarn build && \
    yarn remove $(cat package.json | jq -r '.devDependencies | keys | join(" ")') && \
    rm -r /home/node/.cache/

# node:24.22.1-alpine3.24, pinned by digest
FROM node@sha256:06d7adf3e0ef61a13f1d28682726366f97a15aa1888c934d3ecec86c33918b53
WORKDIR /home/node
ENV NODE_ENV=production

COPY --from=builder --chown=node:node /app/builder/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/builder/dist/ ./dist

COPY --chown=node:node . /home/node

USER node
CMD [ "node", "dist/main.js" ]
