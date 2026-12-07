Project Reflection  
CS411 \- Team048 \- TeamBuster  
Josh Loftus, Yichang Zou, August Steffen, Boston Cox

**Project Video Link**  
[https\://mediaspace.illinois.edu/media/t/1\_ls0wmord](https://mediaspace.illinois.edu/media/t/1_ls0wmord)

**Direction Changes**

**Data**: We built the database from GCAT's object, launch, launch-site and organization catalogs. For each object, the SATCAT number was retained as an attribute but we didn’t end up using CelesTrak CSV or the GCAT Event Catalog. The history of each object comprises its launch date and launch site, owner, status and decay date. 

**Watchlists**: We planned to let users create several named watchlists. In Stage 2 we changed the Watchlist feature into a many-to-many link between User and SpaceObject; this means that a User can be watching many different objects, and an object can be associated with many different users' watchlists. There is now only one text field for the user to include a description or note titled “Note.”

**Removed features**:

* Favorites, reviews, ratings, and popular and best-rated lists  
* Separate pages for launches and objects, and statistics pages grouped by operator, country, orbit or decade  
* Search by operator, country or designator, and filters on the Search page  
* Mouse-following rocket, which we considered as an option in the original proposal  
* Interface. The single page in the mockup became different five tabs: Search, My Watchlist, 3D Globe, Advanced and Account.   
* We planned to have a “More History” feature, in which one could peruse different information 

**3D globe**:

* The year range became one slider from 1957 to today, with a Play button that animates the accumulation of space junk over the years.  
* The single altitude slider became two sliders (lowest and highest altitude), and we added preset buttons for common orbit ranges.  
* The "Operators" filter in the mockup now filters by object type instead.  
* We added a box to search for objects by name.  
* Clicking an object opens its details in a side panel, where it can then be added to the watchlist.

**Added features**: An “Advanced” tab which runs our advanced database features from the web page:

* A stored procedure that reports on the debris produced by the given organization  
* A transaction that adds all the debris from one launch to the user's watchlist  
* A trigger that marks an object "Decayed" when it gets a decay date and removes it from every watchlist  
* Buttons that show the database's constraints rejecting invalid input  
* Creating an account now also requires a username  
* The app also shows GCAT's short type and status codes as plain words.

**Usefulness**  
**What we achieved**: Our primary goal was to help people understand the history of the satellites flying around our home planet instead of merely tracking their positions, and we believe that we achieved that goal with the 3D globe visualization. Users can utilize the sliders and type-filter options to customize their display to fit their specific interests. They can also sit back and watch the “Play” feature that automatically starts in 1957 and moved forward in time to today (2026), showing the progression of satellite numbers. Users can also search through the full catalog for specific objects or just browse. They can also utilize the stored procedure to see if a specific organization contributed more or less than average to the amount of debris that is currently floating around up there.

**What we didn't achieve**: There is no mission or launch information, which means that users cannot see *why* a specific object/satellite was launched or why it was launched in the spot it was set at. We scrapped the ideas for adding “favorites”, public reviews, and a “popular satellite” list. This makes it a little less user-friendly because you kind of need to know what to look for going in. The dataset was a one-time pull, so it does not auto-update. The globe visualization also is just a trivial display of dots flying around a sphere; they do not actually represent the real position of each satellite/object.

**Overall**: The application serves its primary purpose as a tool for people to use to help them understand the evolution of satellites over time. Though it is not quite as useful for deep-dives on specific objects/satellites.

**Schema Changes**  
The design has the same six tables as the proposal and Stage 2, which are SpaceObject, Launch, LaunchSite, Organization, User and Watchlist. The main structure, the relationships and BCNF are also still the same. Organization, LaunchSite and User are unchanged. Type and status codes are still stored in the database as GCAT’s short codes. The web app translates them into readable text for display.

There are multiple changes. The first change is about **JCAT**. It is now SpaceObject’s primary key. In Stage 2, SpaceObject had a separate numeric ID as its primary key and JCAT as a unique column. Every GCAT object already has a unique JCAT, and Watchlist and SpaceObject.Parent already referred to JCAT, so we removed ID and made JCAT the primary key.

**SpaceObject** has a new State column. It is a foreign key to Organization and records the country the object is registered to, separate from its Owner. Countries are stored as Organization rows, so this uses the same pattern as Organization.StateCode and LaunchSite.StateCode.

**Launch tag** renamed. Launch\_Tag became LaunchTag in both Launch and SpaceObject.

We also added CHECK constraints beyond the primary and foreign keys, an index on SpaceObject(Owner) from our Stage 3 indexing analysis, a trigger on SpaceObject, and a stored procedure. These add rules and speed without creating new tables or columns.

**ER Diagram Changes**  
We kept the overall design. There are still six main things (SpaceObject, Launch, LaunchSite, Organization, User and Watchlist). We made four small changes:

* **Watchlist** became a relationship. Our first diagram drew Watchlist as a separate entity, but we redrew it as a many-to-many relationship between User and SpaceObject, with AddedAt and Note as its attributes. We also removed foreign keys from the diagram.  
* **JCAT** replaced ID as SpaceObject's primary key. Every object in GCAT already has a unique JCAT, and other tables already referred to it, so a separate numeric ID was unnecessary.  
* **SpaceObject** got a “State” column. It references Organization and records the country an object is registered to, which is not necessarily the same as its “Owner”.  
* **Launch\_Tag** was renamed LaunchTag.

We think the final design is more suitable because it uses the data's own identifiers, doesn't store redundant data, and still satisfies BCNF.

**Functionalities**  
**Added:**

* **Advanced database features**: The Advanced tab runs a stored procedure (an organization debris report), a transaction (add all the debris from one organization to the user's watchlist), and a trigger (an object that decays is marked "Decayed" and removed from every watchlist). We picked features that also help users: the debris report shows who causes the most debris, and the trigger keeps watchlists accurate.  
* **Globe controls**: We added a Play button that animates the years, buttons for common orbit ranges, a filter by object type and a box to find an object by name. Once the globe worked, these made it easier to explore than the two sliders in the proposal.  
* **Readable codes**: GCAT stores object types and statuses as short codes, so the app converts them to plain words.

**Removed:**

* **Multiple named watchlists**: In Stage 2 we redesigned Watchlist as a simple link between users and objects, so each user has one list. “Multiple named watchlists” would have functioned similarly to a playlist on a music app.  
* **Favorites, reviews, ratings and the "popular" lists:** The watchlist already covers saving objects, and reviews would have needed new tables that wouldn’t have added much to a history-focused app.  
* **Launch pages, statistics pages, search across several fields and search filters**: We focused our time on the globe, which was our creative component, which already lets users filter and view the total satellite/object population.  
* **The mouse-following rocket**: The proposal listed it only as an option, and it was mainly just a fun little thing.

**Advanced Database Programs**  
**Stored Procedure:** The stored procedure adds to the functionality of our application because it allows users to get an idea of how much debris a specific organization contributed to the overall satellite total.   
**Transaction:** The transaction adds functionality because it serves as a sort of “mass import” for adding objects to your watchlist. It allows users to add all objects owned by a specific organization to their watchlist.   
**Trigger:** The trigger basically updates the space object’s status as “Decayed” and removes rows containing the object from the watchlist when the admin user updates its decay date in the database. It adds to the functionality because it automatically removes the object in the watchlist when it is no longer a space object. It saves time of removing things in the watchlist and is user friendly. 

**Technical Challenges**

**Technical Challenge \- August**: When working on the SQL for a stored procedure, we were using GeeksforGeeks website to refresh our memory on the syntax. We also were using a problem from the first homework assignment for reference. We were encountering syntax error after syntax error. Scouring the procedure we wrote and adjusting it according to the reference website was not resolving an issue. Eventually we discovered that the SQL syntax the Geeksforgeeks website was using was not MySQL syntax, but a different version. Getting onto the right MySQL documentation quickly resolved the issue. This was an important lesson to check the simple things and avoid a massive headache lest you make a small but detrimental blunder.

**Technical Challenge \- Josh**: When writing the SQL statement to add a new user to the User table, we came across an issue where we were unable to come up with a unique UserID (the primary key for User) to insert with the new user tuple. To solve this, we had the idea to modify the UserID column to change it from INT to INT AUTO\_INCREMENT, and that way the database would handle assigning the new user a UserID automatically. Upon attempting to make this change, we ran into another issue where the column could not be modified because it was referenced by a column of another table (UserID in Watchlist). Our solution to this required finding out what the name of the constraint was for the foreign key in Watchlist, dropping the foreign key constraint, modifying the UserID column in User, and then re-adding the foreign key to Watchlist.

**Technical Challenge \- Yichang**: I was in charge of the trigger. After finishing the code in advanced\_programs.sql as requested, the website still didn’t have this feature. On the other hand, the new setDecayDate query that activated the trigger did work. We found out that things like triggers and procedures should not be treated the same as queries. We should put the trigger directly in the database. As we typed in the trigger code in the GCP terminal, the trigger feature worked.  

**Technical Challenge \- Boston:** I was tasked with developing the front end of our application, and our team does not have much experience with web development and neither do I. I mainly used AI to help design it, which took me learning how to make a clean design that isn’t generically AI. The harder part was connecting the front end to the back end so my teammates could work without knowing how the front end worked. I put every query in one file and listed the inputs and output columns for each. I also wired up all of the pages ahead of time, so as the queries were written, the results were automatically shown. 

**Other Changes**  
 There are no other changes that we made that were not already mentioned above.

**Future Things to Work On**  
We had a few ideas to extend the website to make it better. Currently, the website is using a stale database, so no new launches or objects are added to the database. We would add real live tracking data, so things do not have to be manually updated. The globe currently displays a circular orbit at the average altitude of the object’s Perigee and Apogee. We calculate the actual orbit shape of each object and display that along with the accurate live positions of each object. Currently, we only display a limited amount of information on each object, so in the future we could add more information and pull in other databases to achieve this. 

**Division of Labor**  
We did most of the work on this project together instead of splitting it into separate pieces. Each stage was planned as a group, and the database work in particular was shared.

**Backend**: We worked on the queries, trigger, stored procedure, transaction and constraints together. One person would usually start a query or program, and others would help debug it, extend it or fix problems as they came up. Because the database work wasn't split up, we all understand how the back end works and how the pieces fit together.

**Frontend**: Boston handled most of the web app, the server, the search, watchlist, account and advanced pages, and the interactive 3D globe. As we as a team finished each back-end feature, Boston connected it to a page or button on the webpage. Other members added smaller pieces, such as the readable labels for status and type codes. We used Claude to help us with the frontend.

**Design and Documentation**: We split up the proposal, the conceptual and logical design, the UML diagrams and the database design documents across stages. Everyone reviewed and revised each other's work**.**

**How Teamwork Went**: Teamwork went very well overall. We coordinated through Discord, and we helped each other whenever someone got stuck. Sharing the back end kept the workload balanced, and having one main front-end owner kept the app consistent.

