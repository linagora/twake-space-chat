# The public web pages of the Broadcasts (DECISION.md D90): no dependency
FROM node:22-alpine
WORKDIR /app
COPY package.json pages.mjs server.mjs ./
USER node
EXPOSE 8090
CMD ["node", "server.mjs"]
