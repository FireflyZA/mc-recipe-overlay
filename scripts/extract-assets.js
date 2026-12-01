const fs = require('fs');
const path = require('path');
const AdmZip = require('adm-zip');

const appData = process.env.APPDATA;
const jarPath = path.join(appData, '.minecraft', 'versions', '26.3', '26.3.jar');

if (!fs.existsSync(jarPath)) {
  console.error('Could not find 26.3.jar at:', jarPath);
  process.exit(1);
}

console.log('Opening:', jarPath);
const zip = new AdmZip(jarPath);
const entries = zip.getEntries();

// 1. Load official English display names (en_us.json)
const langEntry = zip.getEntry('assets/minecraft/lang/en_us.json');
const langMap = langEntry ? JSON.parse(langEntry.getData().toString('utf8')) : {};

function stripNamespace(id) {
  if (!id) return null;
  return id.replace(/^#?minecraft:/, '');
}

function getDisplayName(itemName) {
  return (
    langMap[`item.minecraft.${itemName}`] ||
    langMap[`block.minecraft.${itemName}`] ||
    itemName
      .split('_')
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ')
  );
}

// 2. Extract item & block textures into assets/icons/
const iconsDir = path.join(__dirname, '..', 'assets', 'icons');
fs.mkdirSync(iconsDir, { recursive: true });

let iconCount = 0;
// Extract block textures first, then item textures so item icons take priority when both exist
const blockTextures = entries.filter((e) => /^assets\/minecraft\/textures\/block\/[^/]+\.png$/.test(e.entryName));
const itemTextures = entries.filter((e) => /^assets\/minecraft\/textures\/item\/[^/]+\.png$/.test(e.entryName));

for (const entry of [...blockTextures, ...itemTextures]) {
  const fileName = path.basename(entry.entryName);
  fs.writeFileSync(path.join(iconsDir, fileName), entry.getData());
  iconCount++;
}
console.log(`Extracted ${iconCount} textures to assets/icons/`);

// 3. Parse all 26.3 crafting recipes from data/minecraft/recipe/*.json
function resolveIngredient(raw) {
  if (!raw) return null;
  // Mojang 1.21.2+ / 26.x recipes store ingredients as strings ("minecraft:oak_planks"),
  // arrays of strings, or tag strings ("#minecraft:planks")
  const first = Array.isArray(raw) ? raw[0] : typeof raw === 'object' ? raw.item || raw.tag : raw;
  if (!first) return null;

  const isTag = first.startsWith('#');
  const cleanName = stripNamespace(first);
  return {
    name: cleanName,
    displayName: isTag ? `Any ${getDisplayName(cleanName)}` : getDisplayName(cleanName),
    isTag,
  };
}

const recipeEntries = entries.filter((e) => /^data\/minecraft\/recipe\/[^/]+\.json$/.test(e.entryName));
const itemsMap = new Map();

for (const entry of recipeEntries) {
  try {
    const raw = JSON.parse(entry.getData().toString('utf8'));
    const type = stripNamespace(raw.type);

    // Support shaped and shapeless crafting recipes
    if (type !== 'crafting_shaped' && type !== 'crafting_shapeless') continue;

    const resultId = stripNamespace(typeof raw.result === 'string' ? raw.result : raw.result?.id);
    if (!resultId) continue;

    const resultCount = typeof raw.result === 'object' ? raw.result.count || 1 : 1;
    const resultDisplay = getDisplayName(resultId);

    const grid = Array(9).fill(null);

    if (type === 'crafting_shaped' && Array.isArray(raw.pattern) && raw.key) {
      raw.pattern.forEach((rowStr, rIdx) => {
        if (rIdx >= 3) return;
        for (let cIdx = 0; cIdx < Math.min(rowStr.length, 3); cIdx++) {
          const symbol = rowStr[cIdx];
          if (symbol === ' ') continue;
          grid[rIdx * 3 + cIdx] = resolveIngredient(raw.key[symbol]);
        }
      });
    } else if (type === 'crafting_shapeless' && Array.isArray(raw.ingredients)) {
      raw.ingredients.slice(0, 9).forEach((ing, idx) => {
        grid[idx] = resolveIngredient(ing);
      });
    }

    if (!itemsMap.has(resultId)) {
      itemsMap.set(resultId, {
        item: { name: resultId, displayName: resultDisplay },
        recipes: [],
      });
    }

    itemsMap.get(resultId).recipes.push({
      type: type === 'crafting_shaped' ? 'shaped' : 'shapeless',
      grid,
      result: {
        name: resultId,
        displayName: resultDisplay,
        count: resultCount,
      },
    });
  } catch {
    // Skip non-standard special recipes (e.g. armor_dye, firework_rocket)
  }
}

const outputPayload = {
  version: '26.3',
  items: Array.from(itemsMap.values()).sort((a, b) =>
    a.item.displayName.localeCompare(b.item.displayName)
  ),
};

const outFile = path.join(__dirname, '..', 'data', '26.3.json');
fs.writeFileSync(outFile, JSON.stringify(outputPayload, null, 2));
console.log(`Saved ${outputPayload.items.length} craftable 26.3 items to data/26.3.json`);