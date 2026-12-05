import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const OUT_DIR = path.resolve(process.cwd(), 'public/world');
const SRC_IMG = path.resolve(process.cwd(), 'public/backdrops/world.webp');

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const raw = fs.readFileSync(SRC_IMG);
  const dataUri = `data:image/jpeg;base64,${raw.toString('base64')}`;

  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });

  const specs = [
    {
      name: 'world-wide.webp',
      sx: 0,
      sy: 0,
      sw: 1,
      sh: 1,
      blurPx: 2,
      tealAlpha: 0.14,
    },
    {
      name: 'world-house.webp',
      sx: 0.22,
      sy: 0.05,
      sw: 0.44,
      sh: 0.56,
      blurPx: 3,
      tealAlpha: 0.18,
    },
    {
      name: 'world-room.webp',
      sx: 0.44,
      sy: 0.12,
      sw: 0.34,
      sh: 0.40,
      blurPx: 4,
      tealAlpha: 0.22,
    },
  ];

  for (const spec of specs) {
    const dataUrl = await page.evaluate(
      ({ src, sx, sy, sw, sh, blurPx, tealAlpha }) =>
        new Promise((resolve, reject) => {
          const img = new Image();
          img.onload = () => {
            const canvas = document.createElement('canvas');
            canvas.width = 1920;
            canvas.height = 1080;
            const ctx = canvas.getContext('2d');
            if (!ctx) return reject(new Error('No 2D context'));

            ctx.fillStyle = '#6DCABB';
            ctx.fillRect(0, 0, canvas.width, canvas.height);

            ctx.save();
            ctx.filter = `blur(${blurPx}px) saturate(0.95)`;
            ctx.drawImage(
              img,
              sx * img.width,
              sy * img.height,
              sw * img.width,
              sh * img.height,
              0,
              0,
              canvas.width,
              canvas.height,
            );
            ctx.restore();

            // Soft radial vignette fading outer frame seamlessly into sea-teal
            const grad = ctx.createRadialGradient(
              canvas.width * 0.5,
              canvas.height * 0.5,
              canvas.height * 0.24,
              canvas.width * 0.5,
              canvas.height * 0.5,
              canvas.width * 0.58,
            );
            grad.addColorStop(0, `rgba(109, 202, 187, ${tealAlpha})`);
            grad.addColorStop(1, 'rgba(109, 202, 187, 0.92)');
            ctx.fillStyle = grad;
            ctx.fillRect(0, 0, canvas.width, canvas.height);

            resolve(canvas.toDataURL('image/webp', 0.8));
          };
          img.onerror = () => reject(new Error('Failed loading world.webp'));
          img.src = src;
        }),
      { src: dataUri, ...spec },
    );

    const b64 = String(dataUrl).replace(/^data:image\/webp;base64,/, '');
    const outPath = path.join(OUT_DIR, spec.name);
    fs.writeFileSync(outPath, Buffer.from(b64, 'base64'));
    const kb = (fs.statSync(outPath).size / 1024).toFixed(1);
    console.log(`Generated ${spec.name} (${kb} KB)`);
  }

  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
