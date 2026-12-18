/**
 * Genera los iconos PNG de la PWA a partir de scripts/icon-source.svg.
 * Requiere Playwright con Chromium:  npm i -D playwright && npx playwright install chromium
 * Uso: npm run icons
 */
const fs = require('node:fs');
const path = require('node:path');

let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  console.error('Falta Playwright. Instálalo con: npm i -D playwright && npx playwright install chromium');
  process.exit(1);
}

const root = path.resolve(__dirname, '..');
const svg = fs.readFileSync(path.join(root, 'scripts/icon-source.svg'), 'utf8');
// Variante "maskable" y apple-touch: fondo a sangre (sin esquinas redondeadas); el sistema aplica su máscara.
const fullBleed = svg.replace('rx="112"', 'rx="0"');

const targets = [
  { file: 'public/icons/icon-192.png', size: 192, svg },
  { file: 'public/icons/icon-512.png', size: 512, svg },
  { file: 'public/icons/icon-maskable-512.png', size: 512, svg: fullBleed },
  { file: 'public/apple-touch-icon.png', size: 180, svg: fullBleed },
];

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  for (const t of targets) {
    await page.setViewportSize({ width: t.size, height: t.size });
    await page.setContent(
      `<html><body style="margin:0;background:transparent">${t.svg.replace('<svg ', `<svg width="${t.size}" height="${t.size}" `)}</body></html>`,
    );
    await page.screenshot({ path: path.join(root, t.file), omitBackground: true, clip: { x: 0, y: 0, width: t.size, height: t.size } });
    console.log('✓', t.file);
  }
  await browser.close();
})();
