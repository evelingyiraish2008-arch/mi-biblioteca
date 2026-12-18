'use strict';
const { test, expect } = require('@playwright/test');
const { openApp, goTo, stored } = require('./helpers');

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const image = route => route.fulfill({ status: 200, contentType: 'image/png', body: PNG, headers: { 'Access-Control-Allow-Origin': '*' } });

/** Open Library con autor y foto, y Wikipedia para las fotos que falten. */
async function mockSources(page, { wikiTitle = null } = {}) {
    await page.route('https://openlibrary.org/search.json**', route => route.fulfill({ json: { docs: [{ key: '/works/OL42W', title: 'Word of Honor', first_publish_year: 2021, author_name: ['Frank Herbert'], author_key: ['OL1A'], subject: ['Drama'] }] } }));
    await page.route('https://openlibrary.org/works/**', route => route.fulfill({ json: { description: 'Una historia muy larga que ya está en español para todos.' } }));
    await page.route('https://covers.openlibrary.org/**', image);
    await page.route(/wikipedia\.org\/w\/api\.php/, route => {
        const q = new URL(route.request().url()).searchParams.get('gsrsearch');
        const title = wikiTitle === null ? q : wikiTitle;
        return route.fulfill({ json: { query: { pages: { 1: { index: 1, title, original: { source: 'https://img.test/wiki.png', width: 400, height: 500 }, thumbnail: { source: 'https://img.test/wiki.png' } } } } } });
    });
    await page.route('https://img.test/**', image);
    // El resto de fuentes de fotos, sin resultados: la prueba no debe depender de internet
    await page.route('https://graphql.anilist.co/**', route => route.fulfill({ json: { data: { Page: { staff: [], characters: [], media: [] } } } }));
    await page.route(/commons\.wikimedia\.org|api\.jikan\.moe|api\.themoviedb\.org|googleapis\.com|api\.openverse\.org|wikidata\.org/, route => route.fulfill({ json: {} }));
}

test('al guardar un libro, los autores nuevos se crean en Autores (con foto si se encuentra)', async ({ page }) => {
    const errors = await openApp(page);
    await mockSources(page);
    await page.evaluate(() => openWorkModal('book'));
    await page.fill('#f_title', 'Mi libro nuevo');
    await page.locator('#chip_author').fill('Ana Nueva, Patrick Rothfuss,');
    await expect(page.locator('[data-chip-field="author"] .pchip.is-new')).toHaveCount(1);
    await expect(page.locator('[data-chip-field="author"] .chip-note')).toContainText('se crearán al guardar');
    await page.click('#workSaveBtn');
    await expect(page.locator('#toastStack')).toContainText('1 persona nueva');
    const data = await stored(page);
    const ana = data.persons.find(p => p.name === 'Ana Nueva');
    expect([ana.type, ana.autoCreated]).toEqual(['author', true]);
    const w = data.works.find(x => x.title === 'Mi libro nuevo');
    expect(w.personIds.sort()).toEqual([ana.id, 'p2'].sort());
    // La foto se busca sola en segundo plano (Wikipedia devuelve una página con su nombre)
    await expect.poll(() => page.evaluate(() => (appData.persons.find(p => p.name === 'Ana Nueva') || {}).image || '')).toMatch(/^idb:img_/);
    await expect(page.locator('#toastStack')).toContainText('Fotos encontradas: 1 de 1');
    expect(errors).toEqual([]);
});

test('no guarda la foto de otra persona: si el nombre no coincide, se queda sin foto', async ({ page }) => {
    await openApp(page);
    await mockSources(page, { wikiTitle: 'Alguien Distinto' });
    await page.evaluate(() => openWorkModal('book'));
    await page.fill('#f_title', 'Libro raro');
    await page.locator('#chip_author').fill('Autora Rara,');
    await page.click('#workSaveBtn');
    await expect(page.locator('#toastStack')).toContainText('No encontré fotos');
    expect(await page.evaluate(() => appData.persons.find(p => p.name === 'Autora Rara').image)).toBeUndefined();
});

test('“Rellenar datos” trae el autor con su foto, y al guardar se crea y se vincula', async ({ page }) => {
    await openApp(page);
    await mockSources(page);
    await page.evaluate(() => openWorkModal('book'));
    await page.fill('#f_title', 'Word of Honor');
    await page.click('[data-act="meta-search"]');
    await page.locator('#sheetBody .meta-result').first().click();
    await expect(page.locator('#chip_author')).toBeVisible();
    await expect(page.locator('[data-chip-field="author"] .pchip').first()).toContainText('Frank Herbert');
    await page.click('#workSaveBtn');
    await expect.poll(() => page.evaluate(() => /^idb:/.test((appData.persons.find(p => p.name === 'Frank Herbert') || {}).image || ''))).toBe(true);
    const w = await page.evaluate(() => appData.works.find(x => x.title === 'Word of Honor'));
    const id = await page.evaluate(() => appData.persons.find(p => p.name === 'Frank Herbert').id);
    expect(w.personIds).toContain(id);
});

test('libros que ya tenías: Autores avisa de los nombres sin ficha y los crea de una vez', async ({ page }) => {
    await openApp(page);
    await goTo(page, 'persons');
    const banner = page.locator('#personLinkBanner .link-banner');
    await expect(banner).toContainText('nombre en tus libros sin ficha');
    const before = await page.evaluate(() => appData.persons.length);
    page.once('dialog', d => { expect(d.message()).toContain('Gabriel García Márquez'); d.accept(); });
    await banner.locator('[data-act="link-all"]').click();
    await expect(page.locator('#personLinkBanner .link-banner')).toHaveCount(0);
    expect(await page.evaluate(() => appData.persons.length)).toBe(before + 1);
    const w4 = await page.evaluate(() => getWorkById('w4'));
    const names = await page.evaluate(ids => ids.map(id => getPersonById(id).name), w4.personIds);
    expect(names).toEqual(['Gabriel García Márquez']);
    // Deshacer lo quita todo de una vez
    await page.evaluate(() => undo());
    expect(await page.evaluate(() => appData.persons.length)).toBe(before);
});

test('se puede desactivar: sin crear fichas al guardar y con “Solo el nombre”', async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => openWorkModal('book'));
    await page.fill('#f_title', 'Solo nombres');
    await page.locator('#chip_author').fill('Persona Texto,');
    await page.locator('[data-act="chip-keep-text"]').click();
    await expect(page.locator('[data-chip-field="author"] .pchip.is-new')).toHaveCount(0);
    await page.click('#workSaveBtn');
    expect(await page.evaluate(() => appData.persons.some(p => p.name === 'Persona Texto'))).toBe(false);
    await goTo(page, 'settings');
    const tog = page.locator('[data-act="link-toggle"][data-id="linkCreateOnSave"]');
    await expect(tog).toHaveAttribute('aria-checked', 'true');
    await tog.click();
    await expect(tog).toHaveAttribute('aria-checked', 'false');
    await page.evaluate(() => openWorkModal('book'));
    await page.fill('#f_title', 'Otra');
    await page.locator('#chip_author').fill('Otra Persona,');
    await expect(page.locator('#f_author')).toHaveValue('Otra Persona');
    await page.click('#workSaveBtn');
    await expect.poll(() => page.evaluate(() => (appData.works.find(w => w.title === 'Otra') || {}).author)).toBe('Otra Persona');
    expect(await page.evaluate(() => appData.persons.some(p => p.name === 'Otra Persona'))).toBe(false);
});
