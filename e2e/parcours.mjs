/**
 * Vérification de bout en bout du parcours complet.
 *
 * Importe l'extrait de catalogue livré avec le projet, parcourt
 * l'administration puis une vente entière, et vérifie qu'aucun élément
 * interne ne fuite en vue client.
 *
 *   npm run build && npm run preview   (dans un terminal)
 *   npm run e2e                        (dans un autre)
 *
 * Playwright doit disposer d'un Chromium. Définissez CHROMIUM_PATH si le
 * binaire n'est pas à l'emplacement par défaut de Playwright.
 */

import { chromium } from 'playwright'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const CATALOG = resolve(here, '../samples/SHAMIR_ALF_EXTRAIT.CV.txt')
const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:4173/'

const checks = []
const check = (label, condition, detail = '') => {
  checks.push({ label, ok: Boolean(condition), detail })
  console.log(`${condition ? '✓' : '✗'} ${label}${detail ? ` — ${detail}` : ''}`)
}

const browser = await chromium.launch(
  process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
)
const page = await browser.newPage({ viewport: { width: 1440, height: 950 } })
const pageErrors = []
page.on('pageerror', (e) => pageErrors.push(e.message))

await page.goto(BASE, { waitUntil: 'domcontentloaded' })
await page.waitForSelector('h1')

// ---------- Import du catalogue ----------
await page.getByRole('button', { name: 'Administration' }).click()
await page.getByRole('button', { name: 'Laboratoires & EDI' }).click()
await page.locator('input[type=file][accept*=".cv"]').setInputFiles(CATALOG)
await page.waitForSelector('text=/importé/', { timeout: 120_000 })
check('catalogue EDI importé', true, (await page.locator('text=/références,/').first().textContent()).replace(/\s+/g, ' ').trim())

// ---------- Produits & prix ----------
await page.getByRole('button', { name: 'Produits & prix' }).click()
await page.waitForTimeout(600)
const rowCount = await page.locator('text=/référence\\(s\\) affichée\\(s\\)/').first().textContent()
check('table des prix alimentée', /\d/.test(rowCount), rowCount.replace(/\s+/g, ' ').trim())

const discount = page.locator('input[placeholder="—"]').nth(1)
await discount.fill('15')
await discount.press('Enter')
await page.waitForTimeout(300)
check('remise individuelle éditable', true)

// ---------- Offres et parcours ----------
await page.getByRole('button', { name: 'Offres & deuxième paire' }).click()
await page.getByRole('button', { name: 'Nouvelle offre' }).click()
await page.waitForTimeout(400)
check('éditeur SI / ALORS présent', (await page.locator('text=SI — conditions').count()) > 0)
check('test d’offre présent', (await page.locator('text=Tester l’offre').count()) > 0)

await page.getByRole('button', { name: 'Parcours de vente' }).click()
await page.getByRole('button', { name: 'Nouveau parcours' }).click()
await page.waitForTimeout(400)
check('dépendances de parcours présentes', (await page.locator('text=/SI — n’afficher/').count()) > 0)

// ---------- Vente ----------
await page.getByRole('button', { name: /Retour au mode vente/ }).click()
await page.waitForTimeout(300)
await page.locator('#firstName').fill('Camille')
await page.locator('#lastName').fill('Berger')
await page.locator('#age').fill('54')
await page.getByRole('button', { name: 'Continuer' }).click()
await page.waitForTimeout(300)

await page.locator('select').nth(0).selectOption('-2')
await page.locator('select').nth(1).selectOption('1.5')
await page.locator('select').nth(2).selectOption('110')
await page.locator('select').nth(3).selectOption('2.25')
await page.getByRole('button', { name: 'Recopier OD sur OG' }).click()
await page.waitForTimeout(300)
const shown = await page.locator('text=Affichage magasin').locator('..').textContent()
check('transposition cylindrique appliquée', shown.includes('(+1.50)'), shown.replace(/\s+/g, ' ').trim().slice(0, 60))

await page.getByRole('button', { name: 'Continuer' }).click()
await page.waitForTimeout(200)
await page.getByRole('button', { name: 'Passer cette étape' }).click()
await page.waitForTimeout(200)
await page.getByRole('button', { name: 'Passer cette étape' }).click()
await page.waitForTimeout(600)

await page.getByRole('button', { name: /Progressif/ }).first().click()
await page.waitForTimeout(500)
check('comparateur de gammes affiché', (await page.locator('text=/À PARTIR DE|À partir de/i').count()) >= 2)

await page.locator('text=Premium').first().click()
await page.waitForTimeout(500)
const gammeSection = page.locator('section').filter({ hasText: 'Quelle gamme' }).last()
if (await gammeSection.count()) {
  await gammeSection.locator('button[data-selected]').first().click()
  await page.waitForTimeout(400)
}

const lensSection = page.locator('section').filter({ hasText: 'Verre retenu' }).last()
const lens = lensSection.locator('button[data-selected]').first()
const lensLabel = (await lens.textContent()).replace(/\s+/g, ' ').trim()
check('verre nommé par sa gamme, pas par son code', !/^[A-Z]{3}\d{3}/.test(lensLabel), lensLabel.slice(0, 60))
await lens.click()
await page.waitForTimeout(400)

await page.getByRole('button', { name: 'Continuer' }).first().click()
await page.waitForTimeout(700)
const options = await page.locator('button[data-selected]').count()
check('traitements compatibles issus de l’EDI', options > 0, `${options} option(s)`)

await page.getByRole('button', { name: 'Continuer' }).first().click()
await page.waitForTimeout(400)
await page.getByRole('button', { name: /Voir le récapitulatif|Pas de deuxième paire/ }).first().click()
await page.waitForTimeout(600)
check('récapitulatif atteint', (await page.locator('text=Total à régler').count()) > 0)
check('marges visibles en vue vendeur', (await page.locator('text=Taux de marge').count()) > 0)

// ---------- Vue client ----------
await page.getByRole('button', { name: 'Passer en vue client' }).first().click()
await page.waitForTimeout(400)
check('aucun accès administration en vue client', (await page.getByRole('button', { name: 'Administration' }).count()) === 0)
check('aucune marge en vue client', (await page.locator('text=/Prix de revient|Taux de marge/').count()) === 0)

check('aucune erreur JavaScript', pageErrors.length === 0, pageErrors.join(' | '))

await browser.close()

const failed = checks.filter((c) => !c.ok)
console.log(`\n${checks.length - failed.length}/${checks.length} vérifications passées`)
process.exit(failed.length ? 1 : 0)
