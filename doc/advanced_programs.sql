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
-- fired by the "Set decay date" button (setDecayDate in queries.js)

-- Event: before an update on SpaceObject.
-- Condition: IF the decay date went from empty to filled in.
-- Action 1: set the new status to "Decayed."
-- Action 2: delete that object's rows from Watchlist.
DELIMITER $$

CREATE TRIGGER DecayTrigger
BEFORE UPDATE ON SpaceObject
FOR EACH ROW
BEGIN
    IF OLD.DDate IS NULL AND NEW.DDate IS NOT NULL THEN
        SET NEW.Status = 'DECAYED';
        DELETE FROM Watchlist
        WHERE JCAT = NEW.JCAT;
    END IF;
END$$

DELIMITER ;


-- Stored procedure
-- needs: 2+ advanced queries + control structures
-- called by the "Run report" button (callStatsProcedure in queries.js)
-- input: orgCode

-- What the user does: opens an org's page, and the procedure runs with that org's ID.
-- Query A: the org's objects counted by type (payload, rocket body, debris) and status. Uses a join and GROUP BY.
-- Query B: the org's share of debris compared with the average across all orgs. Uses a subquery with aggregation.
-- Control: IF/ELSE labels the org, for example "Heavy debris producer," "Average," or "Clean operator."

-- TODO(team)
DELIMITER //

CREATE PROCEDURE ourproc(IN orgcode VARCHAR(8))
BEGIN
    DECLARE dcount INT DEFAULT 0;
    DECLARE davg REAL DEFAULT 0.0;
    DECLARE d VARCHAR(100) DEFAULT NULL;

    SELECT COUNT(s.Type) INTO dcount
    FROM Organization o JOIN SpaceObject s ON s.Owner = o.Code
    WHERE o.Code = orgcode AND s.Type LIKE 'D%'; 

    SELECT AVG(cnt) INTO davg
    FROM (
        SELECT COUNT(*) AS cnt
        FROM Organization o
        JOIN SpaceObject s ON s.Owner = o.Code
        WHERE s.Type LIKE 'D%'
        GROUP BY o.Code
    ) AS t;

    IF davg IS NULL OR davg = 0 THEN
        SET d = 'd is NULL or 0';
    ELSEIF (dcount / davg) > 1.10 THEN
        SET d = 'Heavy debris producer';
    ELSEIF (dcount / davg) < 0.90 THEN
        SET d = 'Clean operator';
    ELSE
        SET d = 'Average debris producer';
    END IF;

    SELECT d AS DebrisStatus;
END //

DELIMITER ;


-- Transaction
-- needs: 2+ advanced queries + isolation level
-- called by the "Watch all debris from this launch" button (runTransaction in queries.js)
-- inputs: userId, launchTag
-- (copy of what's in queries.js)

-- What the user does: picks a launch or an organization and clicks "Watch all debris from this."
-- Query A: a subquery-driven insert. It adds every debris object tied to that launch (SpaceObject joined to Launch) that the user isn't already watching. The "not already watching" part is a NOT EXISTS subquery.
-- Query B: shows the user's updated watchlist grouped by owner and status (in orbit vs. decayed), with counts. This is a join across Watchlist, SpaceObject and Organization with GROUP BY.
-- Isolation: REPEATABLE READ. The insert and the summary see the same snapshot, so the counts match what was just added.

-- SET TRANSACTION ISOLATION LEVEL REPEATABLE READ;

--     START TRANSACTION;

--     INSERT INTO Watchlist
--     SELECT :userId as UserID, s.JCAT, NOW(), NULL
--     FROM SpaceObject s JOIN Organization o ON s.Owner = o.Code
--     WHERE o.Code = :orgCode AND s.JCAT NOT IN (
--       SELECT JCAT
--       FROM Watchlist
--       WHERE UserID = :userId);

--     SELECT w.JCAT, s.Name
--     FROM Watchlist w JOIN SpaceObject s ON w.JCAT = s.JCAT
--     WHERE userID = :userId
--     LIMIT 20;

--     COMMIT;
-- TODONE
