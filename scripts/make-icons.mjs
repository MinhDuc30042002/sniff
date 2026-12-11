// Renders Sniff's icon set from one SVG paw. Run inside the Playwright Docker image:
//   docker run --rm -u $(id -u):$(id -g) -e HOME=/tmp -v ~/fun:/home/ducne/fun \
//     -e NODE_PATH=/home/ducne/fun/makefun/pw/node_modules mcr.microsoft.com/playwright:v1.62.1-noble \
//     node /home/ducne/fun/superteam/hack/sniff/scripts/make-icons.mjs
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const { chromium } = require(
  process.env.NODE_PATH ? path.join(process.env.NODE_PATH, 'playwright-core') : 'playwright-core',
)
const here = path.dirname(fileURLToPath(import.meta.url))
const out = path.join(here, '..', 'assets', 'images')

const BG_A = '#0E1116'
const BG_B = '#13261C'
const GREEN = '#22C55E'

// A paw whose main pad is a magnifier lens: "sniff it before you touch it".
const paw = (fill, lens = BG_A) => `
  <g>
    <ellipse cx="300" cy="215" rx="46" ry="58" fill="${fill}" transform="rotate(-22 300 215)"/>
    <ellipse cx="400" cy="178" rx="46" ry="60" fill="${fill}"/>
    <ellipse cx="500" cy="178" rx="46" ry="60" fill="${fill}"/>
    <ellipse cx="600" cy="215" rx="46" ry="58" fill="${fill}" transform="rotate(22 600 215)"/>
    <path d="M450 290 C 560 290 640 380 640 470 C 640 560 560 600 450 600 C 340 600 260 560 260 470 C 260 380 340 290 450 290 Z" fill="${fill}"/>
    <circle cx="430" cy="440" r="70" fill="none" stroke="${lens}" stroke-width="30"/>
    <line x1="482" y1="492" x2="548" y2="558" stroke="${lens}" stroke-width="34" stroke-linecap="round"/>
  </g>`

const svg = ({ size, bg, scale = 1, fill = GREEN, lens = BG_A }) => `
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 900 900">
  <defs>
    <radialGradient id="g" cx="50%" cy="35%" r="75%">
      <stop offset="0" stop-color="${BG_B}"/><stop offset="1" stop-color="${BG_A}"/>
    </radialGradient>
  </defs>
  ${bg ? '<rect width="900" height="900" fill="url(#g)"/>' : ''}
  <g transform="translate(450 450) scale(${scale}) translate(-450 -360)">${paw(fill, lens)}</g>
</svg>`

const jobs = [
  { file: 'icon.png', size: 1024, bg: true, scale: 1.05 },
  { file: 'android-icon-background.png', size: 512, bg: true, scale: 0.0001, fill: 'transparent' },
  { file: 'android-icon-foreground.png', size: 512, bg: false, scale: 0.72, lens: '#0E1116' },
  { file: 'android-icon-monochrome.png', size: 512, bg: false, scale: 0.72, fill: '#FFFFFF', lens: '#000000' },
  { file: 'splash-icon.png', size: 512, bg: false, scale: 1, lens: '#0E1116' },
  { file: 'favicon.png', size: 48, bg: true, scale: 1.1 },
]

const browser = await chromium.launch()
const page = await browser.newPage()
for (const j of jobs) {
  await page.setViewportSize({ width: j.size, height: j.size })
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg(j)}</body></html>`)
  await page.locator('svg').screenshot({ path: path.join(out, j.file), omitBackground: true })
  console.log('wrote', j.file, j.size)
}
await browser.close()
