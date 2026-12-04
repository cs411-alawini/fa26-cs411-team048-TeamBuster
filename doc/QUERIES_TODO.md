# Stage 4 SQL to-do

The pages and server routes are set up. Each feature starts working once its query is filled in
`app/queries.js`. Remember: all SQL has to be written by us, not AI.

## How to fill one in

1. Find the slot in `app/queries.js` and replace the `-- TODO(team)` line with your SQL (keep the backticks).
2. Use the params listed above the slot (`:userId`, `:jcat`, etc).
3. Return the column names listed (use `AS` if yours are named differently).
4. Save. `npm run dev` restarts on its own, then refresh the page.
5. The SQL checklist at the bottom of the site marks it as done.

If a query isn't written yet, its button says "Not built yet". If the SQL has an error, the MySQL error
shows up in red on the page and in the terminal.

## Queries

| # | Slot | Used for | Params | Should return | Who |
|---|---|---|---|---|---|
| 1 | `searchObjects` | search (done) | `:keyword` | `JCAT, Name, Type, Status, Owner` | done |
| 2 | `findUser` | sign in (done) | `:username, :password` | `UserID, Username` (0 rows if wrong login) | Josh |
| 3 | `createUser` | create account (done) | `:username, :email, :password` | nothing | Josh |
| 4 | `watchlistList` | READ - My Watchlist tab | `:userId` | `JCAT, Name, Type, Status, AddedAt, Note` | |
| 5 | `watchlistAdd` | CREATE - "+ Watchlist" button | `:userId, :jcat, :note` | nothing | |
| 6 | `watchlistUpdateNote` | UPDATE - Save note | `:userId, :jcat, :note` | nothing | |
| 7 | `watchlistRemove` | DELETE - Remove button | `:userId, :jcat` | nothing | |
| 8 | `callStatsProcedure` | stored procedure: "Organization debris report" | `:orgCode` | anything (see notes) | |
| 9 | `runTransaction` | transaction: "Watch all debris from a launch" | `:userId, :launchTag` | anything (see notes) | |
| 10 | `triggerEffect` | (optional) before/after snapshot for the trigger demo | `:jcat` | one row, e.g. `JCAT, Name, Status, DDate, WatchlistCount` | |
| 11 | `globeObjects` | 3D Globe tab (creative component) | none | `JCAT, Name, Type, Status, Owner, LaunchYear, DecayYear, Perigee, Apogee, Inc` | |
| 12 | `setDecayDate` | trigger demo: the UPDATE that fires the trigger | `:jcat, :decayDate` | nothing | |

Things to watch out for:

- `watchlistAdd`: the server doesn't send `AddedAt`. `:note` is null if left blank.
- `watchlistUpdateNote` / `watchlistRemove`: make sure they only touch that user's row for that object.
- `createUser`: the server doesn't send a `UserID`. After it runs, the server calls `findUser` to log them in.
- `runTransaction`: can be multiple statements separated by `;` (the whole transaction, isolation level
  included). If something fails the server rolls back.
- `callStatsProcedure`: just the part that runs the procedure. The procedure itself goes in the file below.
  The page captions the 1st result set "Query A" and the 2nd "Query B". A column named `Label` (the
  IF/ELSE result) is shown as a big badge. `Type` and `Status` columns get translated to readable text.
  Clicking an Owner code on the Search tab runs it for that organization.
- `runTransaction`: the page says "Added N objects" using the rows the INSERT changed (the server counts
  them). The 1st SELECT is captioned "Query B".
- `setDecayDate` / `triggerEffect`: the trigger panel runs `triggerEffect`, then `setDecayDate`, then
  `triggerEffect` again, and highlights every value that changed. `:decayDate` is a string like
  `'2026-12-04'`. If `setDecayDate` changes 0 rows the page says there's no object with that JCAT.
- `globeObjects`: runs once when the 3D Globe tab opens. The sliders filter the rows in the browser,
  so there are no params. `LaunchYear`/`DecayYear` can be a plain year or a date (the page pulls the
  year out). `DecayYear` is NULL for things still in orbit. `Perigee`/`Apogee` in km, `Inc` in degrees.
  Rows without a launch year or orbit get skipped. Until it's written, the globe shows the Earth with
  a "Not built yet" message.
- If you need different params than what's listed, let whoever's doing the front end know so the
  form/route can be changed.

## Stuff that gets created once in the database

These go in `doc/advanced_programs.sql` (the rubric wants this file in `doc/`), then get run once on
Cloud SQL (Cloud SQL Studio or Workbench). They're not in `queries.js`.

| What | Rubric needs | Where it shows up in the app |
|---|---|---|
| Stored procedure | 2+ advanced queries, control structures (IF/loop/cursor) | Advanced tab, box 1 "Organization debris report" (#8) |
| Transaction | 2+ advanced queries, isolation level | Advanced tab, box 2 "Watch all debris from a launch" (#9) |
| Trigger | event + IF condition + action (insert/update/delete) | Advanced tab, box 3 "Decay trigger": fires before an update on SpaceObject when the decay date gets filled in, sets status to "Decayed" and removes the object from every watchlist (#12 fires it, #10 shows before/after) |
| Constraints | PKs/FKs at least, CHECKs are encouraged | Advanced tab, box 4 has buttons that send bad input on purpose. Any other rejection shows in red too |

Advanced query = at least two of: joining multiple tables, set operators, GROUP BY, or a subquery that
can't easily be a join. The Stage 3 queries count.

The descriptions on the Advanced tab (`app/public/index.html`) match the plans in
`doc/advanced_programs.sql`. If a plan changes, update the text in that tab's box too.
