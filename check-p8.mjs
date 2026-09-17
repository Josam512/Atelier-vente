import { chromium, devices } from 'playwright'
const SHOT = '/tmp/claude-0/-home-user-dynamic-photo-sphere/a4b63a15-e52a-5938-80a7-5e742ac29695/scratchpad'
const FILE = 'file:///home/user/dynamic-photo-sphere/atelier-verre/dist-preview/index.preview.html'
const checks = []
const check = (l, ok, d='') => { checks.push(ok); console.log(`${ok?'✓':'✗'} ${l}${d?` — ${d}`:''}`) }
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' })
const ctx = await b.newContext({ ...devices['iPhone 13'] })
const p = await ctx.newPage()
const errs = []
p.on('pageerror', e => errs.push(e.message.slice(0,160)))
await p.goto(FILE, { waitUntil:'domcontentloaded' })
await p.waitForSelector('text=Faisons connaissance', { timeout: 180000 })
await p.getByRole('button', { name: 'Continuer' }).click()
await p.waitForTimeout(400)
await p.getByRole('button', { name: 'Passer cette étape' }).click()
await p.waitForTimeout(400)
await p.getByRole('button', { name: 'Passer cette étape' }).click()
await p.waitForTimeout(700)
await p.locator('input[type=file]').first().setInputFiles(`${SHOT}/branche-p8.png`)
await p.waitForTimeout(120000)
const det = p.locator('details', { hasText: 'Voir le texte reconnu' }).first()
if (await det.count()) { await det.locator('summary').click(); await p.waitForTimeout(300)
  console.log('   TEXTE OCR >>>', (await det.innerText()).replace(/\n/g,' ⏎ ')) }
const m = await p.locator('main').innerText()
const i = m.indexOf('MONTURES RECONNUES')
const bloc = i >= 0 ? m.slice(i, i + 420) : '(aucune)'
console.log('   ', bloc.replace(/\n+/g,' | '))
check('modèle P.8 retrouvé depuis « P8 4323 »', /P\.8/.test(bloc))
check('cotes 43 / 23 reprises', /43\s*\/\s*23/.test(m))
check('déclinaisons de coloris annoncées', /coloris à reconnaître|déclinaisons/i.test(m))
check('aucune erreur JavaScript', errs.length === 0, errs.join(' / '))
console.log(`\n${checks.filter(Boolean).length}/${checks.length} vérifications passées`)
await b.close()
