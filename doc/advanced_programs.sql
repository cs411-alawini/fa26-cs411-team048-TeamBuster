-- Space Junk Tracker - Stage 4 advanced database programs
-- Team048 TeamBuster
--
-- Our constraints, trigger, stored procedure, and transaction.
-- The constraints, trigger, and procedure are created once on the Cloud SQL
-- database. The web app runs them from the Advanced tab through app/queries.js.


-- Constraints
-- Our tables were created in Stage 3 with these primary key, foreign key, and
-- NOT NULL constraints (copied from the DDL in doc/Database Design.pdf). They
-- are already in the database; they are repeated here so all of our constraints
-- are in one place.
--
-- The "Constraints" box on the Advanced tab tests two of them on Watchlist:
--   PRIMARY KEY (UserID, JCAT)                   - the same object can't be added twice
--   FOREIGN KEY (JCAT) REFERENCES SpaceObject    - an object that doesn't exist is refused

CREATE TABLE Organization (
    Code    VARCHAR(8) NOT NULL,
    UCode   VARCHAR(8),
    Name    VARCHAR(80),
    ShortName VARCHAR(20),
    Class   CHAR(1),
    Parent  VARCHAR(8),
    StateCode VARCHAR(8),
    Latitude DECIMAL(9,4),
    Longitude DECIMAL(9,4),
    PRIMARY KEY (Code),
    FOREIGN KEY (Parent) REFERENCES Organization(Code),
    FOREIGN KEY (StateCode) REFERENCES Organization(Code)
);

CREATE TABLE LaunchSite (
    SiteCode VARCHAR(8) NOT NULL,
    Type        CHAR(2),
    Name        VARCHAR(80),
    StateCode VARCHAR(8),
    Parent      VARCHAR(8),
    Latitude DECIMAL(9,4),
    Longitude DECIMAL(9,4),
    PRIMARY KEY (SiteCode),
    FOREIGN KEY (StateCode) REFERENCES Organization(Code),
    FOREIGN KEY (Parent) REFERENCES Organization(Code)
);

CREATE TABLE Launch (
    LaunchTag   VARCHAR(12) NOT NULL,
    Launch_Date DATETIME,
    LV_Type     VARCHAR(30),
    Launch_Site VARCHAR(8),
    Launch_Agency VARCHAR(8),
    LaunchCode  VARCHAR(4),
    PRIMARY KEY (LaunchTag),
    FOREIGN KEY (Launch_Site) REFERENCES LaunchSite(SiteCode),
    FOREIGN KEY (Launch_Agency) REFERENCES Organization(Code)
);

CREATE TABLE SpaceObject (
    JCAT        VARCHAR(12) NOT NULL,
    Name        VARCHAR(30),
    Satcat      VARCHAR(8),
    LaunchTag   VARCHAR(12),
    Type        VARCHAR(12),
    Parent      VARCHAR(12),
    Owner       VARCHAR(8),
    State       VARCHAR(8),
    Manufacturer VARCHAR(8),
    DryMass     DECIMAL(10,1),
    Status      VARCHAR(8),
    DDate       DATETIME,
    Perigee     INT,
    Apogee      INT,
    Inc         DECIMAL(5,2),
    OpOrbit     VARCHAR(8),
    PRIMARY KEY (JCAT),
    FOREIGN KEY (LaunchTag) REFERENCES Launch(LaunchTag),
    FOREIGN KEY (Parent)     REFERENCES SpaceObject(JCAT),
    FOREIGN KEY (Owner)      REFERENCES Organization(Code),
    FOREIGN KEY (State)      REFERENCES Organization(Code),
    FOREIGN KEY (Manufacturer) REFERENCES Organization(Code)
);

CREATE TABLE User (
    UserID INT              NOT NULL,
    Username VARCHAR(30),
    Email    VARCHAR(100),
    Password VARCHAR(255),
    PRIMARY KEY (UserID)
);

CREATE TABLE Watchlist (
    UserID INT              NOT NULL,
    JCAT     VARCHAR(12) NOT NULL,
    AddedAt DATETIME,
    Note     VARCHAR(255),
    PRIMARY KEY (UserID, JCAT),
    FOREIGN KEY (UserID) REFERENCES `User`(UserID),
    FOREIGN KEY (JCAT) REFERENCES SpaceObject(JCAT)
);


-- Trigger: DecayTrigger
-- Fired when the catalog records that an object has re-entered the atmosphere
-- (its decay date gets filled in). On the Advanced tab, the "Record re-entry"
-- button stands in for that catalog update (setDecayDate in queries.js).
--
-- Event:    before an update on SpaceObject.
-- Condition: the decay date goes from empty to filled in.
-- Actions:   sets the object's status to DECAYED, and deletes the object
--            from every user's watchlist.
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


-- Stored procedure: ourproc(orgcode)
-- Called by the "Run report" button on the Advanced tab, or by clicking an
-- owner code on the Search tab (callStatsProcedure in queries.js).
--
-- Query A: counts the organization's debris objects (Organization joined with
--          SpaceObject, types starting with D).
-- Query B: the average debris count across all organizations (debris counted
--          per organization with GROUP BY in a subquery, then averaged).
-- Control: IF/ELSEIF compares the two. More than 10% above average is a
--          "Heavy debris producer", more than 10% below is a "Clean operator",
--          and anything in between is an "Average debris producer". If the
--          average is missing or zero it returns a fallback message instead.
-- Returns: one row with the label in the DebrisStatus column.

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
-- Run by the "Watch everything from this organization" button on the Advanced tab.
-- Unlike the parts above, it isn't stored in the database: the web app sends it
-- each time (runTransaction in app/queries.js). This is a copy for reference,
-- commented out because :userId and :orgCode are filled in by the app.
--
-- Query A: INSERT ... SELECT adds every object owned by the organization
--          (SpaceObject joined with Organization) to the user's watchlist,
--          skipping objects already on it (NOT IN subquery).
-- Query B: reads back the user's watchlist (Watchlist joined with SpaceObject
--          for the names), first 20 rows.
-- Isolation: REPEATABLE READ, so both queries work from the same consistent
--            view of the data. If any statement fails, the app rolls it back.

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
