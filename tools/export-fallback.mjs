// Exporta assets/vaso-terminado.webp desde el estado final estático centrado (progreso 1).
// Uso: node tools/export-fallback.mjs (requiere playwright-core y Edge/Chrome instalado)
import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const root = path.resolve(import.meta.dirname, '..');
const exe = process.env.BROWSER || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({
  executablePath: exe,
  headless: true,
  args: ['--allow-file-access-from-files']
});
const ctx = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 2,
  reducedMotion: 'reduce'
});
const page = await ctx.newPage();
await page.goto('file:///' + path.join(root, 'index.html').replace(/\\/g, '/'), { waitUntil: 'load' });
await page.addStyleTag({ content: 'html,body,.story,.stage,.studio-backdrop{background:transparent!important} .site-header,.studio-backdrop,.track,.contact,.site-footer,.spot-canvas-front{display:none!important}' });
await page.waitForTimeout(550);
const box = await page.$eval('#scene', el => {
  const r = el.getBoundingClientRect();
  return { x: r.x, y: r.y, width: r.width, height: r.height };
});
const png = path.join(root, 'tools', '_fallback.png');
await page.screenshot({ path: png, clip: box, omitBackground: true });
await browser.close();

execFileSync('python', ['-c', `
from PIL import Image
im = Image.open(r'${png}').convert('RGBA').resize((900, 1260), Image.LANCZOS)
im.save(r'${path.join(root, 'assets', 'vaso-terminado.webp')}', quality=92, method=6)
print('saved assets/vaso-terminado.webp', im.size)
`]);
fs.unlinkSync(png);
