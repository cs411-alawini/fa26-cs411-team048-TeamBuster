# Team048-TeamBuster: Space Junk Tracker

A web app for exploring the history of everything humanity has put in orbit: satellites,
spent rocket bodies and debris. Search the catalog, keep a personal watchlist with notes,
and watch space fill up on an interactive 3D globe from 1957 to today.

Team members and the project summary are in [TeamInfo.md](TeamInfo.md).

## Features

| Tab | What it does |
| --- | --- |
| **Search** | Keyword search over space objects by name. Add results to your watchlist, or click an owner code for that organization's debris report. |
| **My Watchlist** | Your saved objects with editable notes (create, read, update, delete), 20 per page. |
| **3D Globe** | Creative component: every object drawn on its orbit around a 3D Earth, with a year slider, altitude sliders and type filters. Click a dot for details. |
| **Advanced** | The stored procedure, transaction, trigger and constraints, each run from a button. |
| **Account** | Create an account and sign in. |

## Running it

Requirements: Node.js 20+ and access to the team's MySQL database. Full steps are in
[SETUP.md](SETUP.md).

```bash
cd app
npm install
cp .env.example .env   # then fill in the database password
npm run dev
```

Open http://localhost:3000. The header shows **Database connected** when it can reach MySQL.

## Where things are

| Path | Contents |
| --- | --- |
| `app/server.js` | Express server and the `/api` routes |
| `app/queries.js` | Every SQL query the app runs |
| `app/db.js` | The shared MySQL connection pool |
| `app/public/` | Front end: `index.html`, `style.css` and one script per tab in `js/` |
| `doc/advanced_programs.sql` | Source of the stored procedure, trigger and transaction |
| `doc/` | Proposal, database design, and stage write-ups |

## Data

Space object and launch data come from GCAT, Jonathan McDowell's General Catalog of
Artificial Space Objects (https://planet4589.org/space/gcat/).
