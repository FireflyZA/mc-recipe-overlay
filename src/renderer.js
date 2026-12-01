const panel = document.getElementById('overlay-panel');
const searchInput = document.getElementById('search-input');
const versionSelect = document.getElementById('version-select');
const resultsList = document.getElementById('results-list');
const recipeView = document.getElementById('recipe-view');
const statusPill = document.getElementById('status-pill');

let currentVersion = '26.3';
let currentResults = [];
let selectedItemIndex = 0;
let selectedVariantIndex = 0;

async function init() {
  const { detectedVersion, versions } = await window.overlayAPI.initRecipes();
  currentVersion = detectedVersion;

  versions.forEach((v) => {
    const opt = document.createElement('option');
    opt.value = v;
    opt.textContent = `Java ${v}`;
    if (v === detectedVersion) opt.selected = true;
    versionSelect.appendChild(opt);
  });

  await runSearch('');
}

async function runSearch(query) {
  currentResults = await window.overlayAPI.searchRecipes(query, currentVersion);
  selectedItemIndex = 0;
  selectedVariantIndex = 0;
  renderResultsList();
  renderSelectedRecipe();
}

function renderResultsList() {
    resultsList.innerHTML = '';
    if (currentResults.length === 0) {
        resultsList.innerHTML = '<div style="color:#71717a;font-size:12px;padding:6px;">No craftable items found.</div>';
        return;
    }

    currentResults.forEach((entry, idx) => {
        const div = document.createElement('div');
        div.className = `result-item ${idx === selectedItemIndex ? 'active' : ''}`;
        div.innerHTML = `
        <img class="result-icon" src="../assets/icons/${entry.item.name}.png" onerror="this.style.visibility='hidden'" />
        <span>${entry.item.displayName}</span>
        `;
        div.addEventListener('click', () => {
        selectedItemIndex = idx;
        selectedVariantIndex = 0;
        renderResultsList();
        renderSelectedRecipe();
        });
        resultsList.appendChild(div);
    });
}

const ICON_ALIASES = {
  planks: 'oak_planks',
  logs: 'oak_log',
  logs_that_burn: 'oak_log',
  wooden_slabs: 'oak_slab',
  wooden_tool_materials: 'oak_planks',
  stone_crafting_materials: 'cobblestone',
  stone_tool_materials: 'cobblestone',
  coals: 'coal',
  wool: 'white_wool',
  smelts_to_glass: 'sand',
  soul_fire_base_blocks: 'soul_sand',
  crossbow: 'crossbow_standby',
  bow: 'bow_standby',
  fishing_rod: 'fishing_rod_uncast',
  clock: 'clock_00',
  compass: 'compass_00',
  recovery_compass: 'recovery_compass_00',
};

function getIconHtml(item, className = '') {
  if (!item) return '';
  const baseName = item.iconName || item.name;
  const iconName = ICON_ALIASES[baseName] || baseName;

  return `<img class="${className}" src="../assets/icons/${iconName}.png" alt="${item.displayName}" onerror="this.style.display='none'; this.nextElementSibling.style.display='block';" /><span style="display:none;">${item.displayName}</span>`;
}

function renderSelectedRecipe() {
  const entry = currentResults[selectedItemIndex];
  if (!entry || !entry.recipes.length) {
    recipeView.innerHTML = '<span style="color:#71717a;font-size:13px;">No recipe available</span>';
    return;
  }

  const recipe = entry.recipes[selectedVariantIndex] || entry.recipes[0];
  const slotsHtml = recipe.grid
  .map((slot) =>
        slot
        ? `<div class="slot" title="${slot.displayName}">${getIconHtml(slot)}</div>`
        : `<div class="slot empty"></div>`
  )
  .join('');

  const variantsHtml =
    entry.recipes.length > 1
      ? `<div class="variant-bar">${entry.recipes
          .map(
            (_, idx) =>
              `<button class="variant-btn ${idx === selectedVariantIndex ? 'active' : ''}" data-idx="${idx}">Recipe ${idx + 1}</button>`
          )
          .join('')}</div>`
      : '';

  recipeView.innerHTML = `
    <div class="recipe-title">${entry.item.displayName}</div>
    <div class="recipe-meta">${recipe.type === 'shaped' ? 'Shaped Crafting' : 'Shapeless Crafting'} • Java ${currentVersion}</div>
    <div class="crafting-station">
      <div class="grid-3x3">${slotsHtml}</div>
      <div class="arrow">→</div>
      <div class="output-slot" title="${recipe.result.displayName}">
        ${getIconHtml(recipe.result)}
        <span class="output-count">×${recipe.result.count}</span>
      </div>
    </div>
    ${variantsHtml}
  `;

  recipeView.querySelectorAll('.variant-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedVariantIndex = Number(btn.dataset.idx);
      renderSelectedRecipe();
    });
  });
}

searchInput.addEventListener('input', (e) => {
  runSearch(e.target.value);
});

versionSelect.addEventListener('change', (e) => {
  currentVersion = e.target.value;
  runSearch(searchInput.value);
});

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

init();