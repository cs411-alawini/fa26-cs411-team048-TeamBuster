// server.js
// Serves the files in /public and has the /api routes the pages call with fetch().
// No SQL in here - every route just runs a query by name from queries.js.
//
// npm run dev  ->  http://localhost:3000

require('dotenv').config();
const path = require('path');
const express = require('express');
const { pool, multiPool, ping } = require('./db');
const queries = require('./queries');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// error with an http status attached so routes can just throw it
class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// a slot counts as written once it has something besides -- comments
function isWritten(sql) {
  if (!sql) return false;
  const code = sql
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('')
    .trim();
  return code.length > 0;
}

function notWritten(name) {
  return new HttpError(501, `Not built yet: "${name}" still needs to be written in app/queries.js`);
}

// mysql error codes that mean the input was rejected (duplicate key, foreign key,
// check constraint, NOT NULL, too long, SIGNAL from a trigger/procedure).
// we send these back as 400 so the user sees mysql's message instead of a server error
const BAD_INPUT_CODES = [1048, 1062, 1406, 1451, 1452, 1644, 3819];

function dbError(name, err) {
  if (BAD_INPUT_CODES.includes(err.errno)) return new HttpError(400, err.message);
  console.error(`[${name}]`, err.message);
  return new HttpError(500, `Database error in "${name}": ${err.message}`);
}

// run one query from queries.js
// SELECT gives back rows, INSERT/UPDATE/DELETE gives back { affectedRows, ... }
async function runQuery(name, params = {}) {
  const sql = queries[name];
  if (!isWritten(sql)) throw notWritten(name);
  try {
    const [result] = await pool.query(sql, params);
    return result;
  } catch (err) {
    throw dbError(name, err);
  }
}

// for the transaction + procedure slots, which can return more than one result set.
// returns { resultSets, affectedRows }
//   resultSets   - a list of row arrays (one per SELECT)
//   affectedRows - rows changed by all the INSERT/UPDATE/DELETE statements added up
//                  (the transaction page uses this to say "added N objects")
async function runMultiDetailed(name, params = {}) {
  const sql = queries[name];
  if (!isWritten(sql)) throw notWritten(name);
  let conn;
  try {
    conn = await multiPool.getConnection();
    const [result] = await conn.query(sql, params);
    // a single INSERT/UPDATE/DELETE gives back one ResultSetHeader, not an array
    if (!Array.isArray(result)) return { resultSets: [], affectedRows: result.affectedRows || 0 };

    const isMultiple = result.some((r) => Array.isArray(r) || r?.constructor?.name === 'ResultSetHeader');
    if (!isMultiple) return { resultSets: [result], affectedRows: 0 };

    // several statements: arrays are SELECT results, the rest are headers with counts
    const resultSets = result.filter(Array.isArray);
    const affectedRows = result
      .filter((r) => !Array.isArray(r))
      .reduce((sum, header) => sum + (header.affectedRows || 0), 0);
    return { resultSets, affectedRows };
  } catch (err) {
    // if something failed halfway through a transaction, roll it back so the
    // connection doesn't go back into the pool with it still open
    if (conn) await conn.rollback().catch(() => {});
    throw dbError(name, err);
  } finally {
    if (conn) conn.release();
  }
}

// same as above but only the list of result sets
async function runMulti(name, params = {}) {
  return (await runMultiDetailed(name, params)).resultSets;
}

// wraps a route so thrown errors turn into { error: "..." } json
function route(handler) {
  return async (req, res) => {
    try {
      await handler(req, res);
    } catch (err) {
      if (!(err instanceof HttpError)) console.error(err);
      res.status(err.status || 500).json({ error: err.message });
    }
  };
}

// --- input checking ---

function requireText(value, label, max = 255) {
  const text = String(value ?? '').trim();
  if (!text) throw new HttpError(400, `${label} is required.`);
  if (text.length > max) throw new HttpError(400, `${label} is too long (max ${max}).`);
  return text;
}

// empty string -> null
function optionalText(value) {
  const text = String(value ?? '').trim();
  return text || null;
}

function requireUserId(value) {
  const text = String(value ?? '').trim();
  if (!text) throw new HttpError(401, 'Sign in first (Account tab).');
  return /^\d+$/.test(text) ? Number(text) : text;
}

// "2026-12-04" style date (what an <input type="date"> sends)
function requireDate(value, label) {
  const text = String(value ?? '').trim();
  const ok = /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(Date.parse(text));
  if (!ok) throw new HttpError(400, `${label} should be a date like 2026-12-04.`);
  return text;
}

// ---------------- routes ----------------

app.get('/api/health', async (req, res) => {
  try {
    await ping();
    res.json({ server: 'ok', database: 'connected', name: process.env.DB_NAME });
  } catch (err) {
    res.status(503).json({ server: 'ok', database: 'unreachable', error: err.message });
  }
});

// which slots in queries.js are filled in (for the checklist at the bottom of the page)
app.get('/api/queries', (req, res) => {
  res.json(Object.keys(queries).map((name) => ({ name, written: isWritten(queries[name]) })));
});

// search - searchObjects
app.get('/api/objects/search', route(async (req, res) => {
  const keyword = String(req.query.q || '').trim();
  if (!keyword) return res.json([]);
  res.json(await runQuery('searchObjects', { keyword }));
}));

// sign in - findUser
// (basic sign in for the demo, not real security)
app.post('/api/login', route(async (req, res) => {
  const username = requireText(req.body.username, 'Username');
  const password = requireText(req.body.password, 'Password');
  const rows = await runQuery('findUser', { username, password });
  if (rows.length === 0) throw new HttpError(401, 'Wrong username or password.');
  res.json({ UserID: rows[0].UserID, Username: rows[0].Username });
}));

// create account - createUser, then findUser to log them in
app.post('/api/users', route(async (req, res) => {
  const username = requireText(req.body.username, 'Username');
  const email = requireText(req.body.email, 'Email');
  const password = requireText(req.body.password, 'Password');
  if (!email.includes('@')) throw new HttpError(400, 'Email must contain @.');

  await runQuery('createUser', { username, email, password });
  const rows = await runQuery('findUser', { username, password });
  if (rows.length === 0) throw new HttpError(500, 'Account was created but findUser could not find it.');
  res.status(201).json({ UserID: rows[0].UserID, Username: rows[0].Username });
}));

// watchlist read - watchlistList
app.get('/api/watchlist', route(async (req, res) => {
  const userId = requireUserId(req.query.userId);
  res.json(await runQuery('watchlistList', { userId }));
}));

// watchlist create - watchlistAdd
app.post('/api/watchlist', route(async (req, res) => {
  const userId = requireUserId(req.body.userId);
  const jcat = requireText(req.body.jcat, 'JCAT', 50);
  const note = optionalText(req.body.note);
  await runQuery('watchlistAdd', { userId, jcat, note });
  res.status(201).json({ ok: true });
}));

// watchlist update - watchlistUpdateNote
app.put('/api/watchlist/:jcat', route(async (req, res) => {
  const userId = requireUserId(req.body.userId);
  const jcat = requireText(req.params.jcat, 'JCAT', 50);
  const note = optionalText(req.body.note);
  await runQuery('watchlistUpdateNote', { userId, jcat, note });
  res.json({ ok: true });
}));

// watchlist delete - watchlistRemove
app.delete('/api/watchlist/:jcat', route(async (req, res) => {
  const userId = requireUserId(req.body.userId);
  const jcat = requireText(req.params.jcat, 'JCAT', 50);
  const result = await runQuery('watchlistRemove', { userId, jcat });
  if (result.affectedRows === 0) throw new HttpError(404, 'That object is not in your watchlist.');
  res.json({ ok: true });
}));

// stored procedure - callStatsProcedure
// "Organization debris report": runs the procedure for one organization
// sends back a list of result sets (one table each)
app.get('/api/stats', route(async (req, res) => {
  const orgCode = requireText(req.query.orgCode, 'Organization code', 50);
  res.json(await runMulti('callStatsProcedure', { orgCode }));
}));

// transaction - runTransaction
// "Watch all debris from an organization": adds that organization's debris to this user's watchlist
// sends back { resultSets, rowsAdded }
app.post('/api/transaction', route(async (req, res) => {
  const userId = requireUserId(req.body.userId);
  const orgCode = requireText(req.body.orgCode, 'Organization code', 50);
  const { resultSets, affectedRows } = await runMultiDetailed('runTransaction', { userId, orgCode });
  res.json({ resultSets, rowsAdded: affectedRows });
}));

// trigger demo - setDecayDate (the UPDATE that fires the trigger)
// also runs triggerEffect before and after, so the page can show what changed.
// sends back { before, after } - each is one row, or null if triggerEffect isn't written
app.put('/api/objects/:jcat/decay-date', route(async (req, res) => {
  const jcat = requireText(req.params.jcat, 'JCAT', 50);
  const decayDate = requireDate(req.body.decayDate, 'Decay date');

  const before = await objectSnapshot(jcat);
  const result = await runQuery('setDecayDate', { jcat, decayDate });
  if (result.affectedRows === 0) throw new HttpError(404, `No space object with JCAT "${jcat}".`);
  const after = await objectSnapshot(jcat);

  res.json({ before, after });
}));

// one row from triggerEffect for this object, or null if that slot is still empty
async function objectSnapshot(jcat) {
  if (!isWritten(queries.triggerEffect)) return null;
  const [rows = []] = await runMulti('triggerEffect', { jcat });
  return rows[0] ?? null;
}

// 3D Globe tab - globeObjects
// the page loads this once, then the year/altitude sliders and type checkboxes
// filter it in the browser (js/globe.js), so moving a slider doesn't re-run the query
app.get('/api/globe', route(async (req, res) => {
  res.json(await runQuery('globeObjects'));
}));

const PORT = Number(process.env.PORT || 3000);
app.listen(PORT, async () => {
  console.log(`Space Junk Tracker running at http://localhost:${PORT}`);
  try {
    await ping();
    console.log(`Connected to MySQL database "${process.env.DB_NAME}" at ${process.env.DB_HOST}`);
  } catch (err) {
    console.log(`Could NOT connect to MySQL: ${err.message}`);
    console.log('Check app/.env and that your IP is allowed in GCP (see SETUP.md).');
  }
  const todo = Object.keys(queries).filter((name) => !isWritten(queries[name]));
  if (todo.length) console.log(`Still empty in queries.js: ${todo.join(', ')}`);
});
