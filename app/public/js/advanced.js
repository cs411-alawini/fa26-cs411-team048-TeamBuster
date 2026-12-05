// advanced.js - Advanced tab (one section per Stage 4 feature)
//   1. stored procedure  - callStatsProcedure  (GET /api/stats)
//   2. transaction       - runTransaction      (POST /api/transaction)
//   3. trigger           - setDecayDate + triggerEffect (PUT /api/objects/:jcat/decay-date)
//   4. constraints       - reuses the watchlist routes with bad input on purpose
// the SQL for all of these is in app/queries.js and doc/advanced_programs.sql

// ---------- 1. stored procedure: organization debris report ----------

const statsForm = document.getElementById('stats-form');
const statsOrg = document.getElementById('stats-org');
const statsMessage = document.getElementById('stats-message');
const statsResults = document.getElementById('stats-results');

// the column the procedure returns its IF/ELSE label in
const LABEL_COLUMN = 'debrisstatus';

async function runOrgReport(orgCode) {
  statsResults.replaceChildren();
  showMessage(statsMessage, `Running the report for ${orgCode}…`);
  try {
    const resultSets = await api(`/api/stats?orgCode=${encodeURIComponent(orgCode)}`);

    // the label (e.g. "Heavy debris producer") is shown as a big badge.
    // a result set that holds nothing but the label isn't drawn again as a table
    const label = findColumnValue(resultSets, LABEL_COLUMN);
    const tables = resultSets.filter((rows) => !isOnlyColumn(rows, LABEL_COLUMN));
    renderResultSets(statsResults, tables);
    if (label !== null) {
      const badge = document.createElement('p');
      badge.className = 'badge';
      badge.textContent = `${orgCode}: ${label}`;
      statsResults.prepend(badge);
    }
    showMessage(statsMessage, 'Report finished.', 'ok');
  } catch (err) {
    showMessage(statsMessage, err.message, 'error');
  }
}

// true if every row has just the one column (name compared ignoring case)
function isOnlyColumn(rows, columnName) {
  return rows.length > 0 && rows.every((row) => {
    const keys = Object.keys(row);
    return keys.length === 1 && keys[0].toLowerCase() === columnName;
  });
}

statsForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const orgCode = statsOrg.value.trim();
  if (!orgCode) {
    showMessage(statsMessage, 'Type an organization code first.', 'error');
    return;
  }
  runOrgReport(orgCode);
});

// called when an Owner code is clicked on the Search tab (search.js):
// jumps here, fills in the box and runs the report
function openOrgReport(orgCode) {
  showTab('advanced');
  statsOrg.value = orgCode;
  document.getElementById('panel-procedure').scrollIntoView({ behavior: 'smooth' });
  runOrgReport(orgCode);
}

// first value of a column (name compared ignoring case) across all result sets, or null
function findColumnValue(resultSets, columnName) {
  for (const rows of resultSets) {
    for (const row of rows) {
      const key = Object.keys(row).find((k) => k.toLowerCase() === columnName);
      if (key && row[key] !== null && row[key] !== undefined) return row[key];
    }
  }
  return null;
}

// ---------- 2. transaction: watch everything from an organization ----------

const transactionForm = document.getElementById('transaction-form');
const transactionOrg = document.getElementById('transaction-org');
const transactionMessage = document.getElementById('transaction-message');
const transactionResults = document.getElementById('transaction-results');

transactionForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const user = getUser();
  if (!user) {
    showMessage(transactionMessage, 'Sign in on the Account tab first.', 'error');
    return;
  }
  // the organization code the user typed (e.g. NASA), sent to the server as orgCode
  const orgCode = transactionOrg.value.trim();
  if (!orgCode) {
    showMessage(transactionMessage, 'Type an organization code first.', 'error');
    return;
  }

  transactionResults.replaceChildren();
  showMessage(transactionMessage, 'Running the transaction…');
  try {
    const data = await api('/api/transaction', 'POST', { userId: user.UserID, orgCode });
    renderResultSets(transactionResults, data.resultSets, ['Your watchlist after the commit']);
    const added = data.rowsAdded;
    showMessage(
      transactionMessage,
      added === 0
        ? `Committed. Nothing new to add: you already watch everything owned by ${orgCode} (or it owns no objects).`
        : `Committed. Added ${added.toLocaleString()} object${added === 1 ? '' : 's'} owned by ${orgCode} to your watchlist.`,
      'ok',
    );
    refreshTriggerOptions(); // the trigger box lists watchlist objects
  } catch (err) {
    showMessage(transactionMessage, `${err.message} (rolled back, nothing was added)`, 'error');
  }
});

// ---------- 3. trigger: record a re-entry and show before/after ----------
// shown as a catalog update: recording a re-entry = setting the object's decay
// date (setDecayDate). the trigger then marks it decayed and removes it from
// every watchlist

const triggerForm = document.getElementById('trigger-form');
const triggerJcat = document.getElementById('trigger-jcat');
const triggerDate = document.getElementById('trigger-date');
const triggerOptions = document.getElementById('trigger-jcat-options');
const triggerMessage = document.getElementById('trigger-message');
const triggerResults = document.getElementById('trigger-results');

// date box starts on today's date (local time, as YYYY-MM-DD)
const today = new Date();
triggerDate.value = [
  today.getFullYear(),
  String(today.getMonth() + 1).padStart(2, '0'),
  String(today.getDate()).padStart(2, '0'),
].join('-');

// fill the JCAT box's suggestions with the signed-in user's watchlist (watchlistList)
async function refreshTriggerOptions() {
  triggerOptions.replaceChildren();
  const user = getUser();
  if (!user) return;
  try {
    const rows = await api(`/api/watchlist?userId=${encodeURIComponent(user.UserID)}`);
    for (const row of rows) {
      const option = document.createElement('option');
      option.value = row.JCAT;
      option.label = `${row.Name ?? ''} (${describeStatus(row.Status)})`;
      triggerOptions.append(option);
    }
  } catch {
    // no suggestions is fine, you can still type a JCAT
  }
}

triggerForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const jcat = triggerJcat.value.trim();
  const decayDate = triggerDate.value;
  if (!jcat || !decayDate) {
    showMessage(triggerMessage, 'Pick the object and its re-entry date first.', 'error');
    return;
  }
  // this really changes the object in the database, so double-check
  if (!confirm(`Record that ${jcat} re-entered on ${decayDate}?\nThis changes the real SpaceObject row and removes it from every watchlist.`)) return;

  triggerResults.replaceChildren();
  showMessage(triggerMessage, 'Recording the re-entry…');
  try {
    const { before, after } = await api(`/api/objects/${encodeURIComponent(jcat)}/decay-date`, 'PUT', { decayDate });
    // the snapshot only finds objects that are on at least one watchlist, so once the
    // trigger has removed the object from every watchlist, "after" comes back empty
    if (before && after) {
      triggerResults.append(buildBeforeAfter(before, after));
      showMessage(triggerMessage, 'Re-entry recorded. Highlighted values were changed by the UPDATE and the trigger.', 'ok');
    } else if (before) {
      triggerResults.append(buildBeforeAfter(before, null));
      showMessage(triggerMessage, 'Re-entry recorded. The trigger marked the object decayed and removed it from every watchlist. Open My Watchlist to see it gone.', 'ok');
    } else {
      showMessage(triggerMessage, 'Re-entry recorded. This object was not on any watchlist, so the trigger had nothing to remove.', 'ok');
    }
    refreshTriggerOptions();
  } catch (err) {
    showMessage(triggerMessage, err.message, 'error');
  }
});

// a small table with a Before row and an After row; changed cells get highlighted.
// after = null means the object is no longer on any watchlist: that row says so
function buildBeforeAfter(before, after) {
  const columns = [...new Set([...Object.keys(before), ...Object.keys(after ?? {})])];
  const table = document.createElement('table');

  const headRow = document.createElement('tr');
  for (const name of ['', ...columns]) {
    const th = document.createElement('th');
    th.textContent = name;
    headRow.append(th);
  }
  table.createTHead().append(headRow);

  const tbody = table.createTBody();
  const rows = after ? [['Before', before], ['After', after]] : [['Before', before]];
  for (const [label, row] of rows) {
    const tr = document.createElement('tr');
    const th = document.createElement('th');
    th.textContent = label;
    tr.append(th);
    for (const col of columns) {
      const td = smartCell(col, row[col]);
      if (label === 'After' && String(before[col]) !== String(after[col])) td.classList.add('changed');
      tr.append(td);
    }
    tbody.append(tr);
  }
  if (!after) {
    const tr = document.createElement('tr');
    const th = document.createElement('th');
    th.textContent = 'After';
    const td = document.createElement('td');
    td.colSpan = columns.length;
    td.className = 'changed';
    td.textContent = 'Removed from every watchlist by the trigger';
    tr.append(th, td);
    tbody.append(tr);
  }

  const wrap = document.createElement('div');
  wrap.className = 'table-wrap';
  wrap.append(table);
  return wrap;
}

// ---------- 4. constraints: send bad input on purpose ----------
// each button has data-constraint="name" in index.html, matching an entry in CONSTRAINT_TESTS

const constraintMessage = document.getElementById('constraint-message');

// a JCAT that can't be in SpaceObject, for the foreign key test
const FAKE_JCAT = 'NOT-A-REAL-OBJECT';

const CONSTRAINT_TESTS = {
  // Watchlist's primary key is (UserID, JCAT), so the same object can't be added twice
  duplicate: async (user) => {
    const rows = await api(`/api/watchlist?userId=${encodeURIComponent(user.UserID)}`);
    if (rows.length === 0) throw new Error('Add something to your watchlist first.');
    const jcat = rows[0].JCAT;
    await expectRejected(
      () => api('/api/watchlist', 'POST', { userId: user.UserID, jcat, note: null }),
      `Adding ${jcat} again`,
    );
  },

  // Watchlist.JCAT points at SpaceObject, so an unknown object should be refused
  'unknown-object': async (user) => {
    const accepted = await expectRejected(
      () => api('/api/watchlist', 'POST', { userId: user.UserID, jcat: FAKE_JCAT, note: null }),
      `Watching "${FAKE_JCAT}"`,
    );
    // if it got in anyway, take it back out so the watchlist stays clean
    if (accepted) await api(`/api/watchlist/${encodeURIComponent(FAKE_JCAT)}`, 'DELETE', { userId: user.UserID });
  },
};

// runs a request that should fail. shows green if MySQL refused it (status 400),
// red if it went through. returns true if it was accepted.
async function expectRejected(request, what) {
  try {
    await request();
  } catch (err) {
    if (err.status === 400) {
      showMessage(constraintMessage, `${what} was refused by MySQL, as expected: ${err.message}`, 'ok');
      return false;
    }
    throw err; // some other problem (not signed in, server error)
  }
  showMessage(constraintMessage, `${what} was accepted. No constraint stopped it.`, 'error');
  return true;
}

for (const btn of document.querySelectorAll('[data-constraint]')) {
  btn.addEventListener('click', async () => {
    const user = getUser();
    if (!user) {
      showMessage(constraintMessage, 'Sign in on the Account tab first.', 'error');
      return;
    }
    showMessage(constraintMessage, 'Trying it…');
    try {
      await CONSTRAINT_TESTS[btn.dataset.constraint](user);
    } catch (err) {
      showMessage(constraintMessage, err.message, 'error');
    }
  });
}

// ---------- keep the trigger suggestions up to date ----------
document.addEventListener('tabshown', (e) => {
  if (e.detail === 'advanced') refreshTriggerOptions();
});
document.addEventListener('userchange', refreshTriggerOptions);
