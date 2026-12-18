'use strict';
const { test, expect } = require('@playwright/test');
const { openApp, goTo, stored } = require('./helpers');

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

/** Respuestas simuladas de Open Library y Google Books (en las pruebas no se sale a internet). */
async function mockApis(page) {
    await page.route('https://www.googleapis.com/**', route => route.fulfill({ json: { items: [{ id: 'g1', volumeInfo: { title: 'Dune', authors: ['F. Herbert'], publishedDate: '1990-01-01', description: 'Otra sinopsis', pageCount: 600, imageLinks: { thumbnail: 'https://books.test/dune.png' } } }] } }));
    await page.route('https://openlibrary.org/search.json**', route => route.fulfill({ json: { docs: [{ key: '/works/OL1W', title: 'Dune', author_name: ['Frank Herbert'], first_publish_year: 1965, cover_i: 42, number_of_pages_median: 412, subject: ['Science fiction'] }] } }));
    await page.route('https://openlibrary.org/works/**', route => route.fulfill({ json: { description: 'Una historia de arena y especia en un planeta desierto.' } }));
    await page.route(/covers\.openlibrary\.org|books\.test/, route => route.fulfill({ body: PNG, contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' } }));
}

test('rellenar datos por el título sin pisar lo que ya escribiste', async ({ page }) => {
    const errors = await openApp(page);
    await mockApis(page);
    await page.evaluate(() => openWorkModal('book'));
    await page.fill('#f_title', 'Dune');
    await page.locator('#moreDetails').evaluate(d => { d.open = true; });
    await page.locator('[data-field="publisher"]').fill('Mi editorial');
    await page.click('[data-act="meta-search"]');
    await expect(page.locator('#sheetBody .meta-result')).toHaveCount(2);
    await expect(page.locator('#sheetBody .meta-result').first()).toContainText('Open Library');
    await page.locator('#sheetBody .meta-result').first().click();
    await expect(page.locator('.toast').last()).toContainText('desde Open Library');
    await expect(page.locator('[data-field="publisher"]')).toHaveValue('Mi editorial');
    await expect(page.locator('[data-field="pages"]')).toHaveValue('412');
    await expect(page.locator('[data-field="year"]')).toHaveValue('1965');
    await expect(page.locator('[data-field="synopsis"]')).toHaveValue('Una historia de arena y especia en un planeta desierto.');
    await expect(page.locator('#f_image')).toHaveValue(/^idb:img_/); // la portada se descarga y se guarda
    expect(errors).toEqual([]);
});

test('buscar portada: muestra opciones y guarda la elegida', async ({ page }) => {
    await openApp(page);
    await mockApis(page);
    await page.evaluate(() => openWorkModal('book'));
    await page.fill('#f_title', 'Dune');
    await page.click('[data-act="cover-search"]');
    await expect(page.locator('#sheetBody .cover-option')).toHaveCount(2);
    await page.locator('#sheetBody .cover-option').nth(1).click();
    await expect(page.locator('#f_image')).toHaveValue(/^idb:img_/);
});

test('si no hay internet, la búsqueda lo dice en vez de quedarse esperando', async ({ page, context }) => {
    await openApp(page);
    await context.setOffline(true);
    await page.evaluate(() => openWorkModal('book'));
    await page.fill('#f_title', 'Dune');
    await page.click('[data-act="meta-search"]');
    await expect(page.locator('#sheetBody')).toContainText('Conéctate a internet');
});

test('importar un CSV de Goodreads: columnas, vista previa, duplicados y deshacer', async ({ page }) => {
    await openApp(page);
    await goTo(page, 'settings');
    await page.click('[data-act="import-wizard"]');
    const csv = 'Title,Author,My Rating,Number of Pages,Exclusive Shelf,Date Read\n' +
        'El Nombre del Viento,Patrick Rothfuss,5,662,read,2026/08/20\n' +
        'Dune,Frank Herbert,4,412,read,2026/01/10\n' +
        'Circe,Madeline Miller,0,393,to-read,\n';
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-act="imp-source"][data-id="csv"]')]);
    await chooser.setFiles({ name: 'goodreads.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    await expect(page.locator('[data-imp-map="My Rating"]')).toHaveValue('rating');
    await page.click('[data-act="imp-mapped"]');
    await expect(page.locator('.import-table tbody tr')).toHaveCount(3);
    await expect(page.locator('.import-table tbody tr').first()).toContainText('Ya la tienes');
    // No importar Circe
    await page.locator('.import-table tbody tr', { hasText: 'Circe' }).locator('input').uncheck();
    await page.locator('label', { hasText: 'Ignorarlas' }).click();
    await page.click('[data-act="imp-run"]');
    await expect(page.locator('#sheetBody')).toContainText('1 libro nueva');
    await expect(page.locator('#sheetBody')).toContainText('1 ignorada');
    const dune = (await stored(page)).works.find(w => w.title === 'Dune');
    expect([dune.type, dune.status, dune.rating, dune.pages, dune.endDate]).toEqual(['book', 'terminado', 4, 412, '2026-01-10']);
    expect(await page.evaluate(() => appData.works.some(w => w.title === 'Circe'))).toBe(false);

    await page.evaluate(() => undo());
    expect(await page.evaluate(() => appData.works.some(w => w.title === 'Dune'))).toBe(false);
});

test('seleccionar varios libros: cambiar estado, colección y enviar a la papelera', async ({ page }) => {
    await openApp(page);
    await goTo(page, 'books');
    await page.locator('#page-books [data-act="select-mode"]').click();
    await expect(page.locator('#bulkBar')).toBeVisible();
    await page.locator('#booksGrid .card', { hasText: 'El Nombre del Viento' }).click();
    await page.locator('#booksGrid .card', { hasText: 'Tres Cuerpos' }).click();
    await expect(page.locator('#bulkBar .bulk-count')).toContainText('2 seleccionadas');
    await expect(page.locator('#detailPanel')).not.toHaveClass(/active/); // no abre la ficha
    await page.selectOption('#bulkStatus', 'plan');
    expect(await page.evaluate(() => ['w2', 'w3'].map(id => getWorkById(id).status))).toEqual(['quiero leer', 'quiero leer']);

    await page.click('[data-act="bulk-coll"]');
    await page.locator('#sheetBody [data-act="bulk-coll-add"]', { hasText: 'Favoritos del año' }).click();
    expect(await page.evaluate(() => getCollectionById('col2').items)).toEqual(['w1', 'w3', 'w2']);

    await page.click('[data-act="bulk-all"]');
    await expect(page.locator('#bulkBar .bulk-count')).toContainText('4 seleccionadas');
    page.once('dialog', d => d.accept());
    await page.click('[data-act="bulk-delete"]');
    await expect(page.locator('#booksGrid .card')).toHaveCount(0);
    await page.locator('body').press('Control+z'); // un solo deshacer las devuelve todas
    await expect(page.locator('#booksGrid .card')).toHaveCount(4);
    await page.keyboard.press('Escape');
    await expect(page.locator('#bulkBar')).toBeHidden();
});

test('modo rápido: añade varias seguidas con Intro', async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => openQuickAdd());
    await page.fill('#quickTitle', 'Lookism');
    await page.press('#quickTitle', 'Enter');
    await expect(page.locator('#quickTitle')).toHaveValue('');
    await page.fill('#quickTitle', 'Omniscient Reader');
    await page.selectOption('#quickStatus', 'done');
    await page.press('#quickTitle', 'Enter');
    await expect(page.locator('.quick-added')).toContainText('2 añadidas');
    const added = (await stored(page)).works.filter(w => ['Lookism', 'Omniscient Reader'].includes(w.title)).map(w => [w.type, w.status]);
    expect(added).toEqual([['book', 'quiero leer'], ['book', 'terminado']]);
});

test('exportar a CSV', async ({ page }) => {
    await openApp(page);
    await goTo(page, 'settings');
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('[data-act="export-csv"]')]);
    const text = require('fs').readFileSync(await download.path(), 'utf8');
    expect(text.split('\n')[0]).toContain('title,type,status');
    expect(text).toContain('El Nombre del Viento,book,terminado');
});

test('en el móvil ninguna página es más ancha que la pantalla', async ({ page }) => {
    await openApp(page);
    for (const p of ['home', 'books', 'shelves', 'readings', 'persons', 'collections', 'stats', 'notes', 'settings']) {
        await page.evaluate(name => navigateTo(name), p);
        const [scroll, inner] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
        expect(scroll, p).toBeLessThanOrEqual(inner);
    }
});
