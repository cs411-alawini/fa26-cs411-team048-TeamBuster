// queries.js - every SQL statement the app runs, written by the team.
//
// server.js looks each one up by name and runs it through mysql2 with named
// parameters (:userId, :jcat, ...), so user input is never pasted into the SQL.
// The comment above each entry says which page uses it, what it does, the
// parameters it takes and the columns it returns.
//
// The stored procedure and trigger themselves are created once in the
// database; their source is in doc/advanced_programs.sql.

module.exports = {
  // ---------- search ----------

  // Search tab (GET /api/objects/search?q=...)
  // Finds up to 50 space objects whose name contains the keyword, sorted by name.
  // params:  :keyword  - the text typed in the search box
  // returns: JCAT, Name, Type, Status, Owner
  searchObjects: `
    SELECT DISTINCT JCAT, Name, Type, Status, Owner
    FROM SpaceObject
    WHERE name LIKE CONCAT('%', :keyword, '%')
    ORDER BY name
    LIMIT 50
  `,

  // ---------- account ----------

  // Sign in (POST /api/login). Also runs right after createUser to sign the new user in.
  // Looks up the user with this username and password.
  // params:  :username, :password
  // returns: UserID, Username  (1 row if the login is correct, 0 rows if not)
  findUser: `
    SELECT UserID, Username
    FROM User
    WHERE :username = Username AND :password = Password
  `,

  // Create account (POST /api/users)
  // Inserts a new user. UserID is assigned by the database.
  // params:  :username, :email, :password
  // returns: nothing
  createUser: `
    INSERT INTO User(Username, Password, Email)
    VALUES (:username, :password, :email)
  `,

  // ---------- watchlist CRUD ----------

  // READ: My Watchlist tab (GET /api/watchlist)
  // Lists every object on the user's watchlist, joined with SpaceObject for its details.
  // params:  :userId
  // returns: JCAT, Name, Type, Status, AddedAt, Note
  watchlistList: `
    SELECT w.JCAT, s.Name, s.Type, s.Status, w.AddedAt, w.Note
    FROM Watchlist as w join SpaceObject as s on w.JCAT = s.JCAT
    WHERE w.UserID = :userId
  `,

  // CREATE: "+ Watchlist" buttons on the Search and 3D Globe tabs (POST /api/watchlist)
  // Adds one object to the user's watchlist, stamped with the current time.
  // params:  :userId, :jcat, :note  (note is null if left blank)
  // returns: nothing
  watchlistAdd: `
    INSERT INTO Watchlist(UserId, JCAT, AddedAt, Note)
    VALUES (:userId, :jcat, NOW(), :note)
  `,

  // UPDATE: Save button next to a note (PUT /api/watchlist/:jcat)
  // Changes the note on this user's row for this object.
  // params:  :userId, :jcat, :note
  // returns: nothing
  watchlistUpdateNote: `
    UPDATE Watchlist
    SET Note = :note
    WHERE UserId = :userId and JCAT = :jcat
  `,

  // DELETE: Remove button (DELETE /api/watchlist/:jcat)
  // Removes this object from this user's watchlist.
  // params:  :userId, :jcat
  // returns: nothing (0 affected rows means it wasn't on the watchlist)
  watchlistRemove: `
    DELETE FROM Watchlist
    WHERE UserId = :userId and JCAT = :jcat
  `,

  // ---------- advanced database programs (Advanced tab) ----------

  // STORED PROCEDURE: "Organization debris report" (GET /api/stats)
  // Also runs when an Owner code is clicked on the Search tab.
  // Calls ourproc (doc/advanced_programs.sql), which compares the organization's
  // debris count with the average debris count across all organizations and
  // labels it "Heavy debris producer", "Average debris producer" or "Clean operator".
  // params:  :orgCode  - the organization code, e.g. NASA
  // returns: DebrisStatus  (the label, shown as a badge on the page)
  callStatsProcedure: `
    CALL ourproc(:orgCode);
  `,

  // TRANSACTION: "Watch everything from an organization" (POST /api/transaction)
  // Runs at REPEATABLE READ. Inside one transaction it:
  //   1. adds every object owned by the organization to the user's watchlist,
  //      skipping objects the user is already watching
  //   2. reads back the user's watchlist (JCAT and name, first 20 rows)
  // then commits. If any statement fails, the server rolls the whole thing back.
  // The page reports how many rows the INSERT added.
  // params:  :userId   - the signed-in user
  //          :orgCode  - the organization code typed into the box, e.g. NASA
  // returns: JCAT, Name
  runTransaction: `
    SET TRANSACTION ISOLATION LEVEL REPEATABLE READ;

    START TRANSACTION;

    INSERT INTO Watchlist
    SELECT :userId as UserID, s.JCAT, NOW(), NULL
    FROM SpaceObject s JOIN Organization o ON s.Owner = o.Code
    WHERE o.Code = :orgCode AND s.JCAT NOT IN (
      SELECT JCAT
      FROM Watchlist
      WHERE UserID = :userId);

    SELECT w.JCAT, s.Name
    FROM Watchlist w JOIN SpaceObject s ON w.JCAT = s.JCAT
    WHERE userID = :userId
    LIMIT 20;

    COMMIT;
  `,

  // ----- TRIGGER: "Catalog update: record a re-entry" (PUT /api/objects/:jcat/decay-date) -----
  // DecayTrigger (doc/advanced_programs.sql) runs before an update on SpaceObject.
  // If the decay date goes from empty to filled in, it sets the status to
  // DECAYED and deletes that object from every watchlist.
  // The page runs triggerEffect, then setDecayDate, then triggerEffect again,
  // and shows the before and after rows.

  // The UPDATE that fires the trigger: sets one object's decay date.
  // params:  :jcat       - the object picked on the page
  //          :decayDate  - a date string like '2026-12-04'
  // returns: nothing (0 affected rows means there is no object with that JCAT)
  setDecayDate: `
    UPDATE SpaceObject
    SET DDate = :decayDate
    WHERE JCAT = :jcat
  `,

  // Snapshot of one object, run before and after setDecayDate.
  // Shows its status and decay date, and how many watchlists (across all users)
  // it is on. Only objects that are on at least one watchlist return a row.
  // params:  :jcat
  // returns: JCAT, Name, Status, DDate, WatchlistCount  (one row, or none)
  triggerEffect: `
    SELECT s.JCAT, s.Name, s.Status, s.DDate, count(*) as WatchlistCount
    FROM SpaceObject as s join Watchlist as w on s.JCAT = w.JCAT
    WHERE s.JCAT = :jcat
    GROUP BY s.JCAT, s.NAME, s.STATUS, s.DDATE
  `,

  // ---------- 3D globe (creative component) ----------

  // 3D Globe tab (GET /api/globe)
  // Every space object joined with its launch, so the globe knows when each one
  // went up and came down. Loaded once; the sliders and checkboxes filter the
  // rows in the browser (js/globe.js).
  // params:  none
  // returns: JCAT, Name, Type, Status, Owner,
  //          LaunchYear  - the launch date (the page uses the year)
  //          DecayYear   - the decay date, NULL if still in orbit
  //          Perigee, Apogee  - km above the Earth
  //          Inc         - inclination in degrees
  globeObjects: `
    SELECT s.JCAT, s.Name, s.Type, s.Status, s.Owner, l.Launch_Date as LaunchYear, s.DDate as DecayYear, s.Perigee, s.Apogee, s.Inc
    FROM SpaceObject as s JOIN Launch as l ON s.LaunchTag = l.LaunchTag;
  `,
};
