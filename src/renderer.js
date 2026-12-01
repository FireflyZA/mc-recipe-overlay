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
let navigationHistory = [];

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

const STATION_LABELS = {
  shaped: 'Crafting Table (Shaped)',
  crafting_shaped: 'Crafting Table (Shaped)',
  shapeless: 'Crafting Table (Shapeless)',
  crafting_shapeless: 'Crafting Table (Shapeless)',
  smelting: 'Furnace (Smelting)',
  blasting: 'Blast Furnace',
  smoking: 'Smoker',
  campfire_cooking: 'Campfire',
  smithing_transform: 'Smithing Table',
};

function getIconHtml(item, className = '') {
  if (!item) return '';
  const baseName = item.iconName || item.name;
  const iconName = ICON_ALIASES[baseName] || baseName;

  return `<img class="${className}" src="../assets/icons/${iconName}.png" alt="${item.displayName}" onerror="this.style.display='none'; this.nextElementSibling.style.display='block';" /><span style="display:none;">${item.displayName}</span>`;
}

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

  await runSearch('', true);
}

async function runSearch(query, resetHistory = true) {
  if (resetHistory) {
    navigationHistory = [];
  }
  currentResults = await window.overlayAPI.searchRecipes(query, currentVersion);
  selectedItemIndex = 0;
  selectedVariantIndex = 0;
  renderResultsList();
  renderSelectedRecipe();
}

async function drillDownToItem(item) {
  if (!item) return;
  const currentEntry = currentResults[selectedItemIndex];
  const lookupName = item.iconName || item.name;

  // Check if that ingredient actually has a recipe before navigating
  const subResults = await window.overlayAPI.searchRecipes(lookupName, currentVersion);
  if (!subResults.length) return;

  if (currentEntry) {
    navigationHistory.push({
      query: searchInput.value,
      results: currentResults,
      itemIndex: selectedItemIndex,
      variantIndex: selectedVariantIndex,
    });
  }

  // Prefer exact match on internal item name
  const exactIdx = subResults.findIndex((r) => r.item.name === lookupName);
  currentResults = subResults;
  selectedItemIndex = exactIdx >= 0 ? exactIdx : 0;
  selectedVariantIndex = 0;
  renderResultsList();
  renderSelectedRecipe();
}

function goBack() {
  const prev = navigationHistory.pop();
  if (!prev) return;
  searchInput.value = prev.query;
  currentResults = prev.results;
  selectedItemIndex = prev.itemIndex;
  selectedVariantIndex = prev.variantIndex;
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
      ${getIconHtml(entry.item, 'result-icon')}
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

  const activeEl = resultsList.querySelector('.result-item.active');
  if (activeEl) {
    activeEl.scrollIntoView({ block: 'nearest' });
  }
}

function renderSlot(slot, index) {
  if (!slot) return `<div class="slot empty"></div>`;
  return `<div class="slot clickable" data-slot-idx="${index}" title="${slot.displayName} (Click to view recipe)">${getIconHtml(slot)}</div>`;
}

function renderSelectedRecipe() {
  const entry = currentResults[selectedItemIndex];
  if (!entry || !entry.recipes.length) {
    recipeView.innerHTML = '<span style="color:#71717a;font-size:13px;">No recipe available</span>';
    return;
  }

  const recipe = entry.recipes[selectedVariantIndex] || entry.recipes[0];
  const stationLabel = STATION_LABELS[recipe.type] || recipe.type;

  let gridHtml = '';
  if (['smelting', 'blasting', 'smoking', 'campfire_cooking'].includes(recipe.type)) {
    gridHtml = `<div class="grid-single">${renderSlot(recipe.grid[4], 4)}</div>`;
  } else if (recipe.type === 'smithing_transform') {
    gridHtml = `<div class="grid-row-3">${[3, 4, 5].map((i) => renderSlot(recipe.grid[i], i)).join('')}</div>`;
  } else {
    gridHtml = `<div class="grid-3x3">${recipe.grid.map((s, i) => renderSlot(s, i)).join('')}</div>`;
  }

  const backButtonHtml =
    navigationHistory.length > 0
      ? `<button id="back-btn">← Back</button>`
      : `<span></span>`;

  const variantsHtml =
    entry.recipes.length > 1
      ? `<div class="variant-bar">${entry.recipes
          .map(
            (r, idx) =>
              `<button class="variant-btn ${idx === selectedVariantIndex ? 'active' : ''}" data-idx="${idx}">${
                r.type === 'smelting'
                  ? 'Smelt'
                  : r.type === 'blasting'
                  ? 'Blast'
                  : r.type === 'smoking'
                  ? 'Smoke'
                  : r.type === 'smithing_transform'
                  ? 'Smith'
                  : `Recipe ${idx + 1}`
              }</button>`
          )
          .join('')}</div>`
      : '';

  recipeView.innerHTML = `
    <div class="recipe-nav">
      ${backButtonHtml}
      <span style="font-size:11px;color:#71717a;">Java ${currentVersion}</span>
    </div>
    <div class="recipe-title">${entry.item.displayName}</div>
    <div class="station-badge">${stationLabel}</div>
    <div class="crafting-station">
      ${gridHtml}
      <div class="arrow">→</div>
      <div class="output-slot" title="${recipe.result.displayName}">
        ${getIconHtml(recipe.result)}
        <span class="output-count">×${recipe.result.count}</span>
      </div>
    </div>
    ${variantsHtml}
  `;

  const backBtn = document.getElementById('back-btn');
  if (backBtn) {
    backBtn.addEventListener('click', goBack);
  }

  recipeView.querySelectorAll('.slot.clickable').forEach((slotEl) => {
    slotEl.addEventListener('click', () => {
      const idx = Number(slotEl.dataset.slotIdx);
      drillDownToItem(recipe.grid[idx]);
    });
  });

  recipeView.querySelectorAll('.variant-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedVariantIndex = Number(btn.dataset.idx);
      renderSelectedRecipe();
    });
  });
}

searchInput.addEventListener('input', (e) => {
  runSearch(e.target.value, true);
});

versionSelect.addEventListener('change', (e) => {
  currentVersion = e.target.value;
  runSearch(searchInput.value, true);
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
    return;
  }

  if (e.key === 'ArrowDown' && currentResults.length > 0) {
    e.preventDefault();
    selectedItemIndex = (selectedItemIndex + 1) % currentResults.length;
    selectedVariantIndex = 0;
    renderResultsList();
    renderSelectedRecipe();
  } else if (e.key === 'ArrowUp' && currentResults.length > 0) {
    e.preventDefault();
    selectedItemIndex = (selectedItemIndex - 1 + currentResults.length) % currentResults.length;
    selectedVariantIndex = 0;
    renderResultsList();
    renderSelectedRecipe();
  } else if (e.key === 'Tab') {
    const entry = currentResults[selectedItemIndex];
    if (entry && entry.recipes.length > 1) {
      e.preventDefault();
      selectedVariantIndex = (selectedVariantIndex + 1) % entry.recipes.length;
      renderSelectedRecipe();
    }
  } else if (e.altKey && e.key === 'ArrowLeft' && navigationHistory.length > 0) {
    e.preventDefault();
    goBack();
  }
});

init();