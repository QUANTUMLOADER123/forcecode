/* Dedicated screenshot pass: one FRESH browser per state.
 *
 * The long-running smoke session hands back stale composited frames for some
 * captures (renderer never repaints after idle), while a brand-new page that
 * reaches its state and is captured immediately is always correct (verified
 * against DOM assertions). This script trades speed for correctness: each
 * state boots its own Chromium, performs the minimal interactions, forces a
 * visible DOM mutation (probe-proven repaint trigger) and captures via CDP
 * fromSurface:false. Outputs docs/screenshots/*.png.
 */
import chromium from '@sparticuz/chromium'
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const OUT = 'docs/screenshots'
fs.mkdirSync(OUT, { recursive: true })

const launch = async () => {
  const browser = await puppeteer.launch({
    args: [
      ...chromium.args,
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-renderer-backgrounding',
      '--disable-background-timer-throttling',
      '--disable-backgrounding-occluded-windows',
      '--disable-features=CalculateNativeWinOcclusion',
      '--run-all-compositor-stages-before-draw',
    ],
    executablePath: await chromium.executablePath(),
    headless: true,
    env: { ...process.env, LD_LIBRARY_PATH: '/tmp/al2023/lib' },
    defaultViewport: { width: 1500, height: 940, deviceScaleFactor: 1 },
  })
  const page = await browser.newPage()
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' })
  await wait(4500)
  return { browser, page }
}

const shot = async (path, page) => {
  // Visible mutation → forces the compositor to draw the CURRENT state.
  await page.evaluate(
    () =>
      new Promise((res) => {
        const m = document.createElement('div')
        m.id = '__shot_marker'
        m.style.cssText = 'position:fixed;top:0;left:0;width:2px;height:2px;background:#f0f;z-index:2147483647'
        document.body.appendChild(m)
        setTimeout(res, 500)
      }),
  )
  const client = await page.target().createCDPSession()
  try {
    const { data } = await client.send('Page.captureScreenshot', { format: 'png', fromSurface: false })
    fs.writeFileSync(path, Buffer.from(data, 'base64'))
  } finally {
    await client.detach()
  }
}

const send = async (page, text) => {
  const input = await page.$('textarea[aria-label="Сообщение агенту"]')
  await input.type(text)
  await page.keyboard.press('Enter')
}

const until = async (fn, timeoutMs, every = 400) => {
  const t0 = Date.now()
  for (;;) {
    if (await fn()) return true
    if (Date.now() - t0 > timeoutMs) return false
    await wait(every)
  }
}

const results = []
const run = async (name, fn) => {
  const t0 = Date.now()
  const { browser, page } = await launch()
  try {
    await fn(page)
    results.push(`OK   ${name} (${((Date.now() - t0) / 1000).toFixed(1)}s)`)
  } catch (e) {
    results.push(`FAIL ${name}: ${e.message}`)
  } finally {
    await browser.close()
  }
}

// 01 — empty workspace
await run('01-workspace', async (page) => {
  await shot(`${OUT}/01-workspace.png`, page)
})

// 02 — agent builds the calculator (demo failover chain, ~25s)
await run('02-agent-build', async (page) => {
  await send(page, 'сделай калькулятор')
  const ok = await until(
    () => page.evaluate(() => document.body.innerText.includes('Проект калькулятор собран')),
    60000,
  )
  if (!ok) throw new Error('demo build did not finish')
  await until(() => page.evaluate(() => !document.body.innerText.includes('Агент работает')), 20000)
  await wait(500)
  await shot(`${OUT}/02-agent-build.png`, page)
})

// 03 — preview with rendered calculator
await run('03-preview', async (page) => {
  await send(page, 'сделай калькулятор')
  const ok = await until(
    () => page.evaluate(() => document.body.innerText.includes('Проект калькулятор собран')),
    60000,
  )
  if (!ok) throw new Error('demo build did not finish')
  await until(() => page.evaluate(() => !document.body.innerText.includes('Агент работает')), 20000)
  const hasFrame = await page.$('iframe[title="Превью проекта"]')
  if (!hasFrame) {
    const btns = await page.$$('button')
    for (const b of btns) {
      const t = await b.evaluate((el) => el.textContent || '')
      if (t.includes('Превью')) {
        await b.click()
        break
      }
    }
    await wait(1500)
  }
  await shot(`${OUT}/03-preview.png`, page)
})

// 04 — command palette
await run('04-palette', async (page) => {
  await page.keyboard.down('Control')
  await page.keyboard.press('KeyK')
  await page.keyboard.up('Control')
  await page.waitForSelector('div[aria-label="Командная палитра"]', { timeout: 5000 })
  await wait(600)
  await shot(`${OUT}/04-palette.png`, page)
})

// 05 — settings modal (live model list loads from the service when reachable)
await run('05-settings', async (page) => {
  await page.click('button[aria-label="Настройки"]')
  await page.waitForSelector('div[aria-label="Настройки"]', { timeout: 5000 })
  await wait(1200)
  await shot(`${OUT}/05-settings.png`, page)
})

// 06 — image scenario → gallery tab
await run('06-gallery', async (page) => {
  await send(page, 'нарисуй неонового кота в космосе')
  const ok = await until(
    () => page.evaluate(() => document.querySelector('[role="tree"]')?.textContent?.includes('generated.png')),
    70000,
  )
  if (!ok) throw new Error('image scenario did not write /img/generated.png')
  await until(() => page.evaluate(() => !document.body.innerText.includes('Агент работает')), 20000)
  const btns = await page.$$('button')
  for (const b of btns) {
    const t = await b.evaluate((el) => el.textContent || '')
    if (t.includes('Изображения')) {
      await b.click()
      break
    }
  }
  await wait(1200)
  await shot(`${OUT}/06-gallery.png`, page)
})

console.log(results.join('\n'))
process.exit(results.some((r) => r.startsWith('FAIL')) ? 1 : 0)
