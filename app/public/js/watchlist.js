// watchlist.js - My Watchlist tab (the R, U, D in CRUD - create is in search.js)
// read: watchlistList   update: watchlistUpdateNote   delete: watchlistRemove
//
// Paging: the whole watchlist is loaded once with watchlistList, then shown
// PAGE_SIZE rows at a time. The page buttons only change which slice of the
// already-loaded rows is drawn, so flipping pages doesn't hit the database.

const PAGE_SIZE = 20;

const watchlistMessage = document.getElementById('watchlist-message');
const watchlistTable = document.getElementById('watchlist-table');
const watchlistBody = watchlistTable.querySelector('tbody');
const watchlistPager = document.getElementById('watchlist-pager');
const watchlistPageLabel = document.getElementById('watchlist-page-label');

let watchlistRows = []; // every row from the last load, newest first
let watchlistPage = 1;  // the page being shown, starting at 1

function pageCount() {
  return Math.max(1, Math.ceil(watchlistRows.length / PAGE_SIZE));
}

// loads the user's watchlist from the server, then draws the current page.
// keepPage = true stays on the same page (used after removing an object)
async function loadWatchlist(keepPage = false) {
  if (!keepPage) watchlistPage = 1;

  const user = getUser();
  if (!user) {
    watchlistRows = [];
    renderWatchlistPage();
    showMessage(watchlistMessage, 'Sign in on the Account tab to see your watchlist.');
    return;
  }

  showMessage(watchlistMessage, 'Loading…');
  try {
    const rows = await api(`/api/watchlist?userId=${encodeURIComponent(user.UserID)}`);
    // newest first, then by name (AddedAt is a "YYYY-MM-DD hh:mm:ss" string, so text order = time order)
    watchlistRows = rows.sort((a, b) =>
      String(b.AddedAt ?? '').localeCompare(String(a.AddedAt ?? '')) ||
      String(a.Name ?? '').localeCompare(String(b.Name ?? '')));
    renderWatchlistPage();
  } catch (err) {
    watchlistRows = [];
    renderWatchlistPage();
    showMessage(watchlistMessage, err.message, 'error');
  }
}

// draws the rows for watchlistPage, plus the page buttons and the count message
function renderWatchlistPage() {
  watchlistBody.replaceChildren();
  const total = watchlistRows.length;
  watchlistTable.hidden = total === 0;
  watchlistPager.hidden = total <= PAGE_SIZE; // no buttons needed for a single page

  if (total === 0) {
    if (getUser()) {
      showMessage(watchlistMessage, 'Your watchlist is empty. Use "+ Watchlist" on the Search or 3D Globe tab to add objects.');
    }
    return;
  }

  // stay inside 1..pageCount (the last page can disappear after a remove)
  watchlistPage = Math.min(Math.max(watchlistPage, 1), pageCount());
  const start = (watchlistPage - 1) * PAGE_SIZE;
  const pageRows = watchlistRows.slice(start, start + PAGE_SIZE);
  for (const row of pageRows) watchlistBody.append(makeRow(row));

  watchlistPageLabel.textContent = `Page ${watchlistPage} of ${pageCount()}`;
  for (const btn of watchlistPager.querySelectorAll('[data-page]')) {
    const back = btn.dataset.page === 'first' || btn.dataset.page === 'prev';
    btn.disabled = back ? watchlistPage === 1 : watchlistPage === pageCount();
  }

  const noun = total === 1 ? 'object' : 'objects';
  const range = total > PAGE_SIZE ? `Showing ${start + 1}–${start + pageRows.length} of ` : '';
  showMessage(watchlistMessage, `${range}${total.toLocaleString()} saved ${noun}.`);
}

// page buttons: First / Prev / Next / Last
watchlistPager.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-page]');
  if (!btn) return;
  const moves = { first: 1, prev: watchlistPage - 1, next: watchlistPage + 1, last: pageCount() };
  watchlistPage = moves[btn.dataset.page];
  renderWatchlistPage();
  watchlistPager.scrollIntoView({ block: 'nearest' });
});

function makeRow(row) {
  const tr = document.createElement('tr');
  tr.append(cell(row.JCAT), cell(row.Name), codeCell(describeType(row.Type), row.Type), codeCell(describeStatus(row.Status), row.Status), cell(row.AddedAt));

  // note is an editable text box (Enter also saves)
  const noteTd = document.createElement('td');
  const noteInput = document.createElement('input');
  noteInput.className = 'note-input';
  noteInput.value = row.Note ?? '';
  noteInput.placeholder = 'Add a note…';
  noteInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') saveNote(row, noteInput.value);
  });
  noteTd.append(noteInput);
  tr.append(noteTd);

  const actions = document.createElement('td');
  actions.className = 'actions';
  const saveBtn = document.createElement('button');
  saveBtn.className = 'small';
  saveBtn.textContent = 'Save';
  saveBtn.addEventListener('click', () => saveNote(row, noteInput.value));
  const removeBtn = document.createElement('button');
  removeBtn.className = 'small danger';
  removeBtn.textContent = 'Remove';
  removeBtn.addEventListener('click', () => removeItem(row));
  actions.append(saveBtn, removeBtn);
  tr.append(actions);

  return tr;
}

async function saveNote(row, note) {
  try {
    await api(`/api/watchlist/${encodeURIComponent(row.JCAT)}`, 'PUT', { userId: getUser().UserID, note });
    row.Note = note; // keep the loaded copy in step, so it survives flipping pages
    showMessage(watchlistMessage, `Saved note for "${row.Name}".`, 'ok');
  } catch (err) {
    showMessage(watchlistMessage, err.message, 'error');
  }
}

async function removeItem(row) {
  if (!confirm(`Remove "${row.Name}" from your watchlist?`)) return;
  try {
    await api(`/api/watchlist/${encodeURIComponent(row.JCAT)}`, 'DELETE', { userId: getUser().UserID });
    await loadWatchlist(true); // reload, but stay on this page
    showMessage(watchlistMessage, `Removed "${row.Name}".`, 'ok');
  } catch (err) {
    showMessage(watchlistMessage, err.message, 'error');
  }
}

// reload when the tab opens or the user signs in/out
document.addEventListener('tabshown', (e) => {
  if (e.detail === 'watchlist') loadWatchlist();
});
document.addEventListener('userchange', () => loadWatchlist());
