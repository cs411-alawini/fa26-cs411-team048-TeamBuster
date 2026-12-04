-- Space Junk Tracker - Stage 4 advanced database programs
-- Team048 TeamBuster
--
-- Our constraints, trigger, stored procedure, and transaction.
-- Each part gets run once on the Cloud SQL database. The web app calls them
-- through app/queries.js.


-- Constraints (anything added beyond the Stage 3 PKs/FKs)

-- TODO(team)


-- Trigger
-- needs: event + condition (IF) + action (INSERT/UPDATE/DELETE)

-- Event: before an update on SpaceObject.
-- Condition: IF the decay date went from empty to filled in.
-- Action 1: set the new status to "Decayed."
-- Action 2: delete that object's rows from Watchlist.

-- TODO(team)


-- Stored procedure
-- needs: 2+ advanced queries + control structures
-- called by the "Run procedure" button (callStatsProcedure in queries.js)
-- inputs: orgCode, startYear, endYear (any can be null)

-- TODO(team)


-- Transaction
-- needs: 2+ advanced queries + isolation level
-- called by the "Run transaction" button (runTransaction in queries.js)
-- input: userId
-- (copy of what's in queries.js)

-- What the user does: picks a launch or an organization and clicks "Watch all debris from this."
-- Query A: a subquery-driven insert. It adds every debris object tied to that launch (SpaceObject joined to Launch) that the user isn't already watching. The "not already watching" part is a NOT EXISTS subquery.
-- Query B: shows the user's updated watchlist grouped by owner and status (in orbit vs. decayed), with counts. This is a join across Watchlist, SpaceObject and Organization with GROUP BY.
-- Isolation: REPEATABLE READ. The insert and the summary see the same snapshot, so the counts match what was just added.

-- TODO(team)
