import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const MOVEMENTS = [
  'world',
  'renaissance',
  'baroque',
  'rococo',
  'neoclassicism',
  'victorian',
  'arts-and-crafts',
  'art-nouveau',
  'art-deco',
  'bauhaus',
  'de-stijl',
  'modernism',
  'international-style',
  'scandinavian-modern',
  'mid-century-modern',
  'brutalism',
  'pop-art',
  'minimalism',
  'postmodernism',
  'memphis-design',
  'contemporary',
];

const BASE_URL = process.env.BASE_URL || 'http://localhost:5173';
const OUT_DIR = path.resolve(process.cwd(), 'public/backdrops');

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });

  for (const id of MOVEMENTS) {
    const url = `${BASE_URL}/__backdrop?movement=${id}`;
    await page.goto(url, { waitUntil: 'networkidle' });
    await page.waitForTimeout(id === 'world' ? 1200 : 300);

    const outPath = path.join(OUT_DIR, `${id}.webp`);
    await page.screenshot({ path: outPath, type: 'jpeg', quality: 82 });
    const sizeKb = (fs.statSync(outPath).size / 1024).toFixed(1);
    console.log(`Rendered ${id}.webp (${sizeKb} KB)`);
  }

  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
