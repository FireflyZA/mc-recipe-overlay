const panel = document.getElementById('overlay-panel');
const searchInput = document.getElementById('search-input');
const statusPill = document.getElementById('status-pill');

window.overlayAPI.onHotkey((hotkey) => {
  statusPill.innerHTML = `MC Recipes • Press <strong>${hotkey}</strong>`;
});

window.overlayAPI.onToggle((isVisible) => {
  if (isVisible) {
    panel.classList.add('visible');
    searchInput.focus();
    searchInput.select();
  } else {
    panel.classList.remove('visible');
  }
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    window.overlayAPI.hideOverlay();
  }
});