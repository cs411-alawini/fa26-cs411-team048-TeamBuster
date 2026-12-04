// queries.js - all the SQL for the app goes here.
//
// Course rule: the SQL in this file has to be written by us, not AI.
//
// - Each entry is a SQL string that server.js runs.
// - If an entry only has a -- TODO comment, its feature shows "Not built yet"
//   instead of crashing. The checklist at the bottom of the site shows which are left.
// - Use the named params listed above each one (:userId etc). Don't put user
//   input into the string directly.
// - Return the column names listed. Use AS if your column is named differently.
//
// More details in doc/QUERIES_TODO.md

module.exports = {
  // ---------- search (done) ----------

  // GET /api/objects/search?q=...
  // params:  :keyword  (whatever was typed in the search box)
  // returns: JCAT, Name, Type, Status, Owner
  searchObjects: `
    SELECT DISTINCT JCAT, Name, Type, Status, Owner
    FROM SpaceObject
    WHERE name LIKE CONCAT('%', :keyword, '%')
    ORDER BY name
    LIMIT 50
  `,

  // ---------- account (done) ----------

  // sign in (also runs right after createUser to log the new user in)
  // params:  :username, :password
  // returns: UserID, Username
  //          1 row if the login is right, 0 rows if it's wrong
  findUser: `
    SELECT UserID, Username
    FROM User
    WHERE :username = Username AND :password = Password
  `,

  // create account form
  // params:  :username, :email, :password
  // returns: nothing
  // note: the server doesn't send a UserID, so the new user needs to get one some other way
  createUser: `
    INSERT INTO User(Username, Password, Email)
    VALUES (:username, :password, :email)
  `,

  // ---------- watchlist CRUD ----------

  // READ - the My Watchlist tab
  // params:  :userId
  // returns: JCAT, Name, Type, Status, AddedAt, Note
  watchlistList: `
    SELECT w.JCAT, s.Name, s.Type, s.Status, w.AddedAt, w.Note
    FROM Watchlist as w join SpaceObject as s on w.JCAT = s.JCAT
    WHERE w.UserID = :userId
  `,

  // CREATE - "+ Watchlist" button on the search results
  // params:  :userId, :jcat, :note  (note is null if left blank)
  // returns: nothing
  // note: AddedAt isn't sent by the server
  watchlistAdd: `
    INSERT INTO Watchlist(UserId, JCAT, AddedAt, Note)
    VALUES (:userId, :jcat, NOW(), :note)
  `,

  // UPDATE - Save button next to a note
  // params:  :userId, :jcat, :note
  // returns: nothing
  // should only change this user's row for this object
  watchlistUpdateNote: `
    UPDATE Watchlist
    SET Note = :note
    WHERE UserId = :userId and JCAT = :jcat
  `,

  // DELETE - Remove button
  // params:  :userId, :jcat
  // returns: nothing (if 0 rows are affected the page says it wasn't in the watchlist)
  // should only remove this user's row for this object
  watchlistRemove: `
    DELETE FROM Watchlist
    WHERE UserId = :userId and JCAT = :jcat
  `,

  // ---------- advanced stuff (Advanced tab) ----------
  // The CREATE PROCEDURE / CREATE TRIGGER / constraint code goes in
  // doc/advanced_programs.sql and gets run once on the database.
  // These slots are just what the buttons run.

  // stored procedure - "Organization debris report" panel (GET /api/stats)
  // (also opens when you click an Owner code on the Search tab)
  // params:  :orgCode  (always filled in)
  //          :startYear / :endYear are NOT sent anymore (the plan only needs the org);
  //          if they're still in here they just come through as NULL
  // returns: any columns. each result set shows up as its own table, captioned:
  //            1st result set -> "Query A: objects by type and status"
  //            2nd result set -> "Query B: debris share vs. the average organization"
  //          a column named Label (in any result set) is shown as a big badge at the
  //          top, e.g. "Heavy debris producer". columns named Type or Status get
  //          translated to readable text like on the Search tab.
  callStatsProcedure: `
    SELECT
      :orgCode AS org_code,
      :startYear AS start_year,
      :endYear AS end_year,
      'Procedure not implemented yet' AS status;
  `,

  // transaction - "Watch all debris from an organization" panel (POST /api/transaction)
  // params:  :userId     - the signed-in user
  //          :orgCode    - the organization code typed into the box (e.g. NASA)
  // TODO(team): the server now sends :orgCode instead of :launchTag, so the SQL
  //             below needs to be updated to use it
  // returns: any columns, one table per SELECT. the 1st one is captioned
  //          "Query B: your watchlist by owner and status".
  //          the page also says "added N objects" using the number of rows the
  //          INSERT changed (the server counts that, nothing extra to return)
  // this one can have multiple statements separated by ; (the whole transaction,
  // isolation level included). if anything fails the server rolls it back.
  // also copy the final version into doc/advanced_programs.sql
  runTransaction: `
    SET TRANSACTION ISOLATION LEVEL REPEATABLE READ;

    START TRANSACTION;

    INSERT INTO Watchlist
    SELECT :userId as UserID, s.JCAT, NOW(), NULL
    FROM SpaceObject s JOIN Launch l ON s.LaunchTag = l.LaunchTag
    WHERE l.LaunchTag = :launchtag AND s.JCAT NOT IN (
      SELECT JCAT
      FROM Watchlist
      WHERE UserID = :userId);

    SELECT w.JCAT, s.Owner
    FROM Watchlist as w JOIN SpaceObject as s ON w.JCAT = s.JCAT JOIN Organization as o ON s.Owner = o.Code
    WHERE userID = :userId;

    COMMIT;
  `,

  // ----- trigger demo ("Decay trigger" panel, PUT /api/objects/:jcat/decay-date) -----
  // the trigger itself (see doc/advanced_programs.sql): before an update on
  // SpaceObject, if the decay date went from empty to filled in, it sets the
  // status to "Decayed" and deletes that object's rows from Watchlist.
  // The panel runs: triggerEffect (before) -> setDecayDate -> triggerEffect (after)
  // and shows the two rows side by side with the changed values highlighted.

  // the UPDATE that fires the trigger
  // params:  :jcat       - the object picked on the page
  //          :decayDate  - a date string like '2026-12-04'
  // returns: nothing (if 0 rows are affected the page says no such object)
  setDecayDate: `
    -- TODO(team): write this
    UPDATE SpaceObject
    SET DDate = :decayDate
    WHERE JCAT = :jcat
  `,

  // (optional) a snapshot of one object, run before and after setDecayDate
  // params:  :jcat
  //          (:userId is NOT sent anymore; if it's still in here it comes through as NULL)
  // returns: one row for that object. suggested columns:
  //          JCAT, Name, Status, DDate, WatchlistCount
  //          (WatchlistCount = how many watchlists the object is on, across all users)
  //          any columns work - every column whose value changed gets highlighted
  triggerEffect: `
    SELECT s.JCAT, s.Name, s.Status, s.DDate, count(*) as WatchlistCount
    FROM SpaceObject as s join Watchlist as w on s.JCAT = w.JCAT
    WHERE s.JCAT = :jcat
    GROUP BY s.JCAT, s.NAME, s.STATUS, s.DDATE
  `,

  // ---------- 3D globe (creative component) ----------

  // GET /api/globe - the "3D Globe" tab loads this once, then the year slider,
  // altitude sliders and type checkboxes filter the rows in the browser (js/globe.js)
  // params:  none
  // returns: one row per object to draw on the globe:
  //   JCAT, Name, Type, Status, Owner
  //   LaunchYear  - year it was launched (a number like 1990 or a date, both work)
  //   DecayYear   - year it came down / re-entered (number or date), NULL if still up
  //   Perigee, Apogee  - km above the Earth
  //   Inc         - inclination in degrees
  // rows with no LaunchYear, or no Perigee and no Apogee, are skipped by the page
  globeObjects: `
    SELECT s.JCAT, s.Name, s.Type, s.Status, s.Owner, l.Launch_Date as LaunchYear, s.DDate as DecayYear, s.Perigee, s.Apogee, s.Inc
    FROM SpaceObject as s JOIN Launch as l ON s.LaunchTag = l.LaunchTag;
  `,
};
