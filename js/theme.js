// Runs before first paint so a chosen theme does not flash.
try { const t = localStorage.getItem('phddesk.theme'); if (t) document.documentElement.dataset.theme = t; } catch {}
