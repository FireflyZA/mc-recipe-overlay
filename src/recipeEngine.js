const fs = require('fs');
const path = require('path');
const mcDataLoader = require('minecraft-data');

const versionCache = new Map();

// Build the list of versions that actually have recipe data populated
const SUPPORTED_VERSIONS = mcDataLoader.versions.pc
  .filter(
    (v) =>
      !v.minecraftVersion.includes('w') &&
      !v.minecraftVersion.includes('pre') &&
      !v.minecraftVersion.includes('rc') &&
      !v.minecraftVersion.includes('snapshot')
  )
  .map((v) => v.minecraftVersion)
  .filter((ver) => {
    try {
      const d = mcDataLoader(ver);
      return Boolean(d && d.recipes && Object.keys(d.recipes).length > 0);
    } catch {
      return false;
    }
  });

const DEFAULT_VERSION = SUPPORTED_VERSIONS[0] || '1.21.4';

function getSupportedVersions() {
  return SUPPORTED_VERSIONS;
}

function detectRunningMinecraftVersion() {
  try {
    const appData = process.env.APPDATA;
    if (!appData) return DEFAULT_VERSION;

    const logPath = path.join(appData, '.minecraft', 'logs', 'latest.log');
    if (!fs.existsSync(logPath)) return DEFAULT_VERSION;

    const fd = fs.openSync(logPath, 'r');
    const buffer = Buffer.alloc(4096);
    const bytesRead = fs.readSync(fd, buffer, 0, 4096, 0);
    fs.closeSync(fd);

    const header = buffer.toString('utf8', 0, bytesRead);
    const match = header.match(/Minecraft\s+([0-9]+\.[0-9]+(?:\.[0-9]+)?)/i);
    if (match && SUPPORTED_VERSIONS.includes(match[1])) {
      return match[1];
    }
  } catch (err) {
    console.warn('Could not auto-detect Minecraft version from logs:', err.message);
  }
  return DEFAULT_VERSION;
}

function getDataset(version) {
  if (!versionCache.has(version)) {
    const data = mcDataLoader(version);
    if (!data) throw new Error(`Unsupported Minecraft version: ${version}`);
    versionCache.set(version, data);
  }
  return versionCache.get(version);
}

function resolveItem(mcData, rawEntry) {
  if (rawEntry === null || rawEntry === undefined) return null;
  // In some versions/recipes an ingredient can be an array of alternative IDs or { id, metadata }
  const id = Array.isArray(rawEntry)
    ? rawEntry[0]
    : typeof rawEntry === 'object'
    ? rawEntry.id
    : rawEntry;

  const item = mcData.items[id];
  if (!item) return null;
  return {
    id: item.id,
    name: item.name,
    displayName: item.displayName,
  };
}

function normalizeRecipe(mcData, rawRecipe, outputItem) {
  // Always normalize into a 3x3 array (9 slots) so the UI renders one consistent grid
  const grid = Array(9).fill(null);
  let type = 'shaped';

  if (rawRecipe.inShape) {
    type = 'shaped';
    rawRecipe.inShape.forEach((row, rIdx) => {
      if (rIdx >= 3) return;
      row.forEach((cell, cIdx) => {
        if (cIdx >= 3) return;
        grid[rIdx * 3 + cIdx] = resolveItem(mcData, cell);
      });
    });
  } else if (rawRecipe.ingredients) {
    type = 'shapeless';
    rawRecipe.ingredients.forEach((ing, idx) => {
      if (idx < 9) {
        grid[idx] = resolveItem(mcData, ing);
      }
    });
  }

  return {
    type,
    grid,
    result: {
      id: outputItem.id,
      name: outputItem.name,
      displayName: outputItem.displayName,
      count: rawRecipe.result?.count || 1,
    },
  };
}

function searchRecipes(query, version = DEFAULT_VERSION, limit = 25) {
  const mcData = getDataset(version);
  const cleanQuery = query.trim().toLowerCase();

  // Filter items that actually have at least one crafting recipe in this version
  const craftableItems = mcData.itemsArray.filter((item) => {
    const hasRecipe = Boolean(mcData.recipes[item.id]?.length);
    if (!hasRecipe) return false;
    if (!cleanQuery) return true;
    return (
      item.displayName.toLowerCase().includes(cleanQuery) ||
      item.name.toLowerCase().includes(cleanQuery)
    );
  });

  // Sort exact & prefix matches first so typing "stick" puts Stick before Sticky Piston
  craftableItems.sort((a, b) => {
    const aName = a.displayName.toLowerCase();
    const bName = b.displayName.toLowerCase();
    if (aName === cleanQuery) return -1;
    if (bName === cleanQuery) return 1;
    if (aName.startsWith(cleanQuery) && !bName.startsWith(cleanQuery)) return -1;
    if (bName.startsWith(cleanQuery) && !aName.startsWith(cleanQuery)) return 1;
    return aName.localeCompare(bName);
  });

  return craftableItems.slice(0, limit).map((item) => {
    const rawRecipes = mcData.recipes[item.id] || [];
    return {
      item: {
        id: item.id,
        name: item.name,
        displayName: item.displayName,
      },
      recipes: rawRecipes.map((r) => normalizeRecipe(mcData, r, item)),
    };
  });
}

module.exports = {
  getSupportedVersions,
  detectRunningMinecraftVersion,
  searchRecipes,
};