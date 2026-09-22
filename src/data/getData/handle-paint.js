// Parse GalleryPaintingImages.js and download the referenced painting images.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SOURCE = path.join(__dirname, '.temp', 'GalleryPaintingImages.js');
const PAINTINGS_SOURCE = path.join(__dirname, '.temp', 'GalleryPaintings.js');
const OUTPUT_DIR = path.join(__dirname, '..', '..', 'assets', 'paint');
const PAINTINGS_OUTPUT = path.join(__dirname, '..', 'paints.json');
const IMAGE_BASE_URL = 'https://raw.githubusercontent.com/fishpondstudio/CivIdle/refs/heads/main/src/images/Paintings';
const MAX_ATTEMPTS = 3;
const REQUEST_TIMEOUT = 30_000;

// Data representation of getPaintingMultipliers() in GalleryPaintings.ts.
const MULTIPLIER_RULES = {
  adjacentPairs: [
    { condition: 'sameSize', target: 'output', value: 0.5, unit: 'perPair' },
    { condition: 'samePainter', target: 'levelBoost', value: 0.5, unit: 'perPair' },
    { condition: 'sameCentury', target: 'sciencePerIdleWorker', value: 2, unit: 'perPair' },
    { condition: 'sameTheme', target: 'builderCapacity', value: 5, unit: 'perPair' },
  ],
  painterThresholds: [
    { painter: 'RembrandtVanRijn', minimum: 3, normal: { output: 1 }, festival: { output: 2 } },
    { painter: 'JohannesVermeer', minimum: 3, normal: { output: 1 }, festival: { output: 2 } },
    { painter: 'VincentVanGogh', minimum: 3, normal: { output: 1 }, festival: { output: 2 } },
  ],
  diversityThresholds: [
    { countType: 'painters', minimum: 5, normal: { levelBoost: 1 }, festival: { levelBoost: 2 } },
    { countType: 'themes', minimum: 5, normal: { levelBoost: 1 }, festival: { levelBoost: 2 } },
    { countType: 'masterpieces', minimum: 5, normal: { levelBoost: 1 }, festival: { levelBoost: 2 } },
  ],
};

function parsePaintingImports(source) {
  const paintings = [];
  const seen = new Set();
  const importPattern = /^\s*import\s+([A-Za-z_$][\w$]*)\s+from\s+["']([^"']+)["']\s*;?/gm;

  for (const match of source.matchAll(importPattern)) {
    const [, name, importPath] = match;
    if (!/\/Paintings\/[^/]+\.webp$/i.test(importPath)) continue;

    const fileName = path.posix.basename(importPath);
    if (seen.has(fileName)) continue;
    seen.add(fileName);
    paintings.push({ name, fileName, url: `${IMAGE_BASE_URL}/${encodeURIComponent(fileName)}` });
  }

  return paintings;
}

function findMatchingBrace(source, openIndex) {
  let depth = 0;
  let quote = null;
  let escaped = false;

  for (let index = openIndex; index < source.length; index++) {
    const char = source[index];
    const next = source[index + 1];

    if (quote) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === quote) quote = null;
      continue;
    }

    if (char === '"' || char === "'" || char === '`') {
      quote = char;
      continue;
    }
    if (char === '/' && next === '/') {
      index = source.indexOf('\n', index + 2);
      if (index === -1) return -1;
      continue;
    }
    if (char === '/' && next === '*') {
      index = source.indexOf('*/', index + 2);
      if (index === -1) return -1;
      index++;
      continue;
    }
    if (char === '{') depth++;
    else if (char === '}' && --depth === 0) return index;
  }

  return -1;
}

function extractObjectBody(source, declaration) {
  const match = source.match(declaration);
  if (!match || match.index === undefined) return null;

  const openIndex = source.indexOf('{', match.index);
  const closeIndex = findMatchingBrace(source, openIndex);
  if (closeIndex === -1) throw new Error(`Unclosed object for ${match[0]}`);
  return source.slice(openIndex + 1, closeIndex);
}

function parseGalleryPaintings(source, imageFiles) {
  const body = extractObjectBody(source, /\b_Paintings\s*=\s*\{/);
  if (body === null) throw new Error('Could not find the _Paintings object');

  const paintings = [];
  const propertyPattern = /^\s*([A-Za-z_$][\w$]*)\s*:\s*\{/gm;
  let match;
  while ((match = propertyPattern.exec(body)) !== null) {
    const id = match[1];
    const openIndex = match.index + match[0].lastIndexOf('{');
    const closeIndex = findMatchingBrace(body, openIndex);
    if (closeIndex === -1) throw new Error(`Unclosed painting definition: ${id}`);
    propertyPattern.lastIndex = closeIndex + 1;

    const definition = body.slice(openIndex + 1, closeIndex);
    const name = definition.match(/\bname\s*:\s*\(\)\s*=>\s*\$t\(L\.(\w+)\)/)?.[1];
    const width = Number(definition.match(/\bwidth\s*:\s*(\d+)/)?.[1]);
    const height = Number(definition.match(/\bheight\s*:\s*(\d+)/)?.[1]);
    const painter = definition.match(/\bpainter\s*:\s*["']([^"']+)["']/)?.[1];
    const theme = definition.match(/\btheme\s*:\s*["']([^"']+)["']/)?.[1];
    const year = Number(definition.match(/\byear\s*:\s*(\d+)/)?.[1]);
    const image = imageFiles.get(id);

    if (!name || !Number.isInteger(width) || !Number.isInteger(height) || !painter || !theme || !Number.isInteger(year)) {
      throw new Error(`Incomplete painting definition: ${id}`);
    }
    if (!image) throw new Error(`Painting ${id} has no image import`);

    paintings.push({
      id,
      name,
      width,
      height,
      painter,
      theme,
      year,
      masterpiece: /\bmasterpiece\b/.test(definition),
      image,
    });
  }

  if (paintings.length === 0) throw new Error('No painting definitions found');
  return paintings;
}

async function downloadImage(url) {
  let lastError;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);
    try {
      const response = await fetch(url, {
        signal: controller.signal,
        headers: { 'User-Agent': 'CivIdleTool/1.0' },
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = Buffer.from(await response.arrayBuffer());
      if (data.length === 0) throw new Error('empty response');
      return data;
    } catch (error) {
      lastError = error;
      if (attempt < MAX_ATTEMPTS) {
        const delay = attempt * 1_000;
        console.warn(`  Retry ${attempt}/${MAX_ATTEMPTS - 1} after ${delay}ms: ${error.message}`);
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError;
}

async function main() {
  if (!fs.existsSync(SOURCE)) {
    throw new Error(`Source file not found: ${SOURCE}. Run downloadFiles.js first.`);
  }
  if (!fs.existsSync(PAINTINGS_SOURCE)) {
    throw new Error(`Source file not found: ${PAINTINGS_SOURCE}. Run downloadFiles.js first.`);
  }

  const paintings = parsePaintingImports(fs.readFileSync(SOURCE, 'utf8'));
  if (paintings.length === 0) throw new Error(`No painting imports found in ${SOURCE}`);
  const paintingData = parseGalleryPaintings(
    fs.readFileSync(PAINTINGS_SOURCE, 'utf8'),
    new Map(paintings.map(({ name, fileName }) => [name, fileName])),
  );

  if (paintingData.length !== paintings.length) {
    throw new Error(`Painting metadata/image count mismatch: ${paintingData.length}/${paintings.length}`);
  }

  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  console.log(`Found ${paintingData.length} paintings and ${paintings.length} painting images.`);

  let downloaded = 0;
  let skipped = 0;
  for (const painting of paintings) {
    const target = path.join(OUTPUT_DIR, painting.fileName);
    if (fs.existsSync(target) && fs.statSync(target).size > 0) {
      skipped++;
      console.log(`  Skip ${painting.fileName} (already exists)`);
      continue;
    }

    const temporary = `${target}.download`;
    try {
      console.log(`  Download ${painting.name} -> ${painting.fileName}`);
      const data = await downloadImage(painting.url);
      fs.writeFileSync(temporary, data);
      fs.renameSync(temporary, target);
      downloaded++;
    } catch (error) {
      if (fs.existsSync(temporary)) fs.rmSync(temporary, { force: true });
      throw new Error(`Failed to download ${painting.fileName}: ${error.message}`);
    }
  }

  fs.writeFileSync(
    PAINTINGS_OUTPUT,
    JSON.stringify({ multiplier: MULTIPLIER_RULES, paints: paintingData }, null, 2) + '\n',
    'utf8',
  );
  console.log(`Painting data written to ${PAINTINGS_OUTPUT}`);
  console.log(`Painting images complete: ${downloaded} downloaded, ${skipped} skipped.`);
}

main().catch((error) => {
  console.error(`Painting image sync failed: ${error.message}`);
  process.exitCode = 1;
});
