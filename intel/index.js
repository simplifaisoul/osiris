/**
 * Vercel entrypoint for the intel service.
 *
 * server.js loads the sanctions list and starts listening only inside boot(),
 * which runs when the file is executed directly (Docker). On Vercel the file is
 * imported instead, so nothing would ever load the list. This wrapper loads it
 * lazily on the first request, reloads it once a day, and exports the Express
 * app that Vercel expects. server.js itself is unchanged.
 */
const express = require('express');
const { app: intel, loadSanctions } = require('./server');

const REFRESH_MS = 24 * 60 * 60 * 1000;
let ready = null;
let loadedAt = 0;

// loadSanctions never throws and keeps the previous index when a refresh fails.
function ensureSanctions() {
  if (!ready || Date.now() - loadedAt > REFRESH_MS) {
    loadedAt = Date.now();
    ready = loadSanctions();
  }
  return ready;
}

const app = express();
app.use((_req, _res, next) => {
  ensureSanctions().then(() => next(), next);
});
app.use(intel);

module.exports = app;
