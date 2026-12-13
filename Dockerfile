# Dawai Dost server in a container (for Render, Railway, Fly.io, a home server or a Raspberry Pi).
# The server has no npm dependencies, so this image is tiny.
FROM node:22-alpine
WORKDIR /app
COPY server ./server
COPY www ./www
ENV PORT=8787 HOST=0.0.0.0 NODE_ENV=production
EXPOSE 8787
USER node
CMD ["node", "server/server.js"]
