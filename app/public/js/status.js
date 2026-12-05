// status.js - the database connection status in the header

async function checkDatabase() {
  const statusEl = document.getElementById('db-status');
  try {
    await api('/api/health');
    statusEl.textContent = 'Database connected';
    statusEl.className = 'status status-ok';
  } catch (err) {
    statusEl.textContent = 'Database offline';
    statusEl.title = err.message;
    statusEl.className = 'status status-bad';
  }
}

checkDatabase();
