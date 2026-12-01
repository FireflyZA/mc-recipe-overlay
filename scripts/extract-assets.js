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

// 2. Extract item & block textures + resolve exact model -> texture mappings
const iconsDir = path.join(__dirname, '..', 'assets', 'icons');
fs.mkdirSync(iconsDir, { recursive: true });

// Cache all textures by their internal resource path (e.g. "minecraft:block/oak_planks")
const textureBufferMap = new Map();
for (const entry of entries) {
  const match = entry.entryName.match(/^assets\/minecraft\/textures\/((?:item|block|entity)\/.+)\.png$/);
  if (match) {
    textureBufferMap.set(`minecraft:${match[1]}`, entry.getData());
    textureBufferMap.set(match[1], entry.getData());
  }
}

// Cache all JSON model definitions (models/item/*.json and models/block/*.json)
const modelMap = new Map();
for (const entry of entries) {
  const match = entry.entryName.match(/^assets\/minecraft\/models\/((?:item|block)\/.+)\.json$/);
  if (match) {
    try {
      const parsed = JSON.parse(entry.getData().toString('utf8'));
      modelMap.set(`minecraft:${match[1]}`, parsed);
      modelMap.set(match[1], parsed);
    } catch {}
  }
}

// Walk parent models and texture variables (e.g. "#all", "#front", "#side", "#0") to find a real PNG
function resolveTextureFromModel(modelKey, visited = new Set()) {
  if (!modelKey || visited.has(modelKey)) return null;
  visited.add(modelKey);

  const model = modelMap.get(modelKey);
  if (!model) return null;

  if (model.textures) {
    const preferredKeys = ['layer0', 'all', 'front', 'side', 'top', 'texture', 'particle', '0', '1'];
    const allKeys = [...preferredKeys, ...Object.keys(model.textures)];

    for (const key of allKeys) {
      let texRef = model.textures[key];
      if (!texRef) continue;

      // Follow texture variable references like "#side" -> "#all" -> "minecraft:block/stone"
      let depth = 0;
      while (typeof texRef === 'string' && texRef.startsWith('#') && depth < 10) {
        texRef = model.textures[texRef.slice(1)];
        depth++;
      }

      if (typeof texRef === 'string' && !texRef.startsWith('#')) {
        if (textureBufferMap.has(texRef)) {
          return textureBufferMap.get(texRef);
        }
      }
    }
  }

  return model.parent ? resolveTextureFromModel(model.parent, visited) : null;
}

// Also inspect assets/minecraft/items/*.json (1.21.4+ / 26.x client item definitions)
const clientItemModels = new Map();
for (const entry of entries) {
  const match = entry.entryName.match(/^assets\/minecraft\/items\/([^/]+)\.json$/);
  if (match) {
    try {
      const def = JSON.parse(entry.getData().toString('utf8'));
      const findModel = (node) => {
        if (!node || typeof node !== 'object') return null;
        if (typeof node.model === 'string') return node.model;
        if (node.model) return findModel(node.model);
        if (node.on_true) return findModel(node.on_true);
        if (node.fallback) return findModel(node.fallback);
        if (Array.isArray(node.cases) && node.cases[0]) return findModel(node.cases[0].model);
        return null;
      };
      const targetModel = findModel(def.model);
      if (targetModel) clientItemModels.set(match[1], targetModel);
    } catch {}
  }
}

let iconCount = 0;
// Write direct item/block PNGs first
for (const [key, buf] of textureBufferMap.entries()) {
  if (key.startsWith('item/') || key.startsWith('block/')) {
    const baseName = path.basename(key) + '.png';
    fs.writeFileSync(path.join(iconsDir, baseName), buf);
    iconCount++;
  }
}

// Resolve every item definition & item model to its exact texture
const allItemNames = new Set([
  ...clientItemModels.keys(),
  ...Array.from(modelMap.keys())
    .filter((k) => k.startsWith('item/'))
    .map((k) => k.slice('item/'.length)),
]);

for (const itemName of allItemNames) {
  const outPath = path.join(iconsDir, `${itemName}.png`);
  if (fs.existsSync(outPath)) continue;

  const modelRef = clientItemModels.get(itemName) || `minecraft:item/${itemName}`;
  const texBuf = resolveTextureFromModel(modelRef);
  if (texBuf) {
    fs.writeFileSync(outPath, texBuf);
    iconCount++;
  }
}

console.log(`Extracted and model-resolved ${iconCount} textures to assets/icons/`);

// 2b. Handle special 3D entity items (banners, beds, chests, signs) & irregular block textures
const DYE_COLORS = [
  'white', 'orange', 'magenta', 'light_blue', 'yellow', 'lime', 'pink', 'gray',
  'light_gray', 'cyan', 'purple', 'blue', 'brown', 'green', 'red', 'black',
];

function copyIconIfExists(sourceName, targetName) {
  const src = path.join(iconsDir, `${sourceName}.png`);
  const dst = path.join(iconsDir, `${targetName}.png`);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, dst);
    iconCount++;
  }
}

// Map colored banners & beds to their matching colored wool texture so every color is distinct
for (const color of DYE_COLORS) {
  copyIconIfExists(`${color}_wool`, `${color}_banner`);
  copyIconIfExists(`${color}_wool`, `${color}_bed`);
  copyIconIfExists(`${color}_terracotta`, `${color}_shulker_box`);
}
copyIconIfExists('purple_terracotta', 'shulker_box');

// Map wood-type signs & hanging signs to their matching planks texture
const WOOD_TYPES = [
  'oak', 'spruce', 'birch', 'jungle', 'acacia', 'dark_oak',
  'mangrove', 'cherry', 'bamboo', 'crimson', 'warped', 'pale_oak',
];
for (const wood of WOOD_TYPES) {
  copyIconIfExists(`${wood}_planks`, `${wood}_sign`);
  copyIconIfExists(`${wood}_planks`, `${wood}_hanging_sign`);
}

// Specific overrides where Mojang's default model picks an unintuitive face (like anvil_top)
const OVERRIDE_SOURCES = {
  anvil: 'iron_block',
  chipped_anvil: 'iron_block',
  damaged_anvil: 'iron_block',
  chest: 'oak_planks',
  trapped_chest: 'oak_planks',
  ender_chest: 'obsidian',
  shield: 'oak_planks',
  decorated_pot: 'terracotta',
};

for (const [target, source] of Object.entries(OVERRIDE_SOURCES)) {
  copyIconIfExists(source, target);
}

// Build tag -> first concrete item map from data/minecraft/tags/item/*.json
const tagFirstItem = new Map();
for (const entry of entries) {
  const match = entry.entryName.match(/^data\/minecraft\/tags\/item\/(.+)\.json$/);
  if (match) {
    try {
      const parsed = JSON.parse(entry.getData().toString('utf8'));
      const firstConcrete = (parsed.values || []).find((v) => typeof v === 'string' && !v.startsWith('#'));
      if (firstConcrete) {
        tagFirstItem.set(match[1], stripNamespace(firstConcrete));
      }
    } catch {}
  }
}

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

const SUPPORTED_TYPES = new Set([
  'crafting_shaped',
  'crafting_shapeless',
  'smelting',
  'blasting',
  'smoking',
  'campfire_cooking',
  'smithing_transform',
]);

for (const entry of recipeEntries) {
  try {
    const raw = JSON.parse(entry.getData().toString('utf8'));
    const type = stripNamespace(raw.type);
    if (!SUPPORTED_TYPES.has(type)) continue;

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
    } else if (['smelting', 'blasting', 'smoking', 'campfire_cooking'].includes(type)) {
      // Place smelting input in center slot (index 4)
      grid[4] = resolveIngredient(raw.ingredient);
    } else if (type === 'smithing_transform') {
      // Place template, base, and addition across the middle row (indices 3, 4, 5)
      grid[3] = resolveIngredient(raw.template);
      grid[4] = resolveIngredient(raw.base);
      grid[5] = resolveIngredient(raw.addition);
    }

    if (!itemsMap.has(resultId)) {
      itemsMap.set(resultId, {
        item: { name: resultId, displayName: resultDisplay },
        recipes: [],
      });
    }

    itemsMap.get(resultId).recipes.push({
      type,
      grid,
      cookingTime: raw.cookingtime || null,
      result: {
        name: resultId,
        displayName: resultDisplay,
        count: resultCount,
      },
    });
  } catch {
    // Skip special dynamic recipes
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