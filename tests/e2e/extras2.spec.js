'use strict';
const { test, expect } = require('@playwright/test');
const { openApp, goTo, stored } = require('./helpers');

/** Abre la barra de filtros si está plegada (en el móvil empieza cerrada). */
async function openFilters(page, bar) {
    if (!(await page.locator('#' + bar).isVisible())) await page.click(`[data-toggle-filters="${bar}"]`);
}

test('filtro por país: aparece con bandera y cantidad, filtra y se guarda en las vistas', async ({ page }) => {
    const errors = await openApp(page);
    await page.evaluate(() => { getWorkById('w1').country = 'China'; getWorkById('w2').country = 'Estados Unidos'; getWorkById('w3').country = 'China'; saveData(); refreshView(); });
    await goTo(page, 'books');
    await openFilters(page, 'booksFilterBar');
    const sel = page.locator('#booksCountryFilter');
    const labels = await sel.locator('option').allTextContents();
    expect(labels[0]).toContain('País: todos');
    expect(labels.join('|')).toMatch(/🇨🇳 China \(2\)/);
    await sel.selectOption('china');
    await expect(page.locator('#booksGrid .card')).toHaveCount(2);
    await expect(page.locator('#booksGrid')).not.toContainText('El Nombre del Viento');
    // Una vista guardada recuerda el país
    page.once('dialog', d => d.accept('Libros de China'));
    await page.click('[data-saved-views="books"] [data-act="view-save"]');
    await sel.selectOption('all');
    await page.click('[data-saved-views="books"] [data-act="view-apply"]');
    await expect(sel).toHaveValue('china');
    expect(errors).toEqual([]);
});

test('el formulario de libros y manhwas también tiene País', async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => openWorkModal('book'));
    await expect(page.locator('[data-field="country"]')).toBeVisible();
});

test('etiquetas: sugerencias detalladas, autocompletar y todas por grupos', async ({ page }) => {
    const errors = await openApp(page);
    await page.evaluate(() => openWorkModal('book'));
    await page.locator('#f_bl, [data-field="bl"]').first().check().catch(() => {});
    await page.fill('[data-field="country"]', 'Tailandia');
    await page.fill('#f_tags', 'BL, ');
    const hint = page.locator('#tagsHint');
    await expect(hint).toContainText('Más específicas');
    // Una etiqueta del catálogo se añade
    await hint.locator('[data-act="tag-add"]', { hasText: 'slow burn' }).first().click();
    await expect(page.locator('#f_tags')).toHaveValue(/slow burn/);
    // Autocompletar: lo escrito a medias se completa, no se queda al lado
    await page.fill('#f_tags', 'BL, enem');
    await expect(hint).toContainText('Etiquetas que encajan');
    await hint.locator('[data-act="tag-add"]', { hasText: 'enemigos a amantes' }).click();
    await expect(page.locator('#f_tags')).toHaveValue('BL, enemigos a amantes');
    // Todas por grupos
    await page.click('[data-act="tags-more"]');
    await expect(hint.locator('.tag-group')).toHaveCount(6);
    await expect(hint).toContainText('Ambientación');
    await hint.locator('.tag-group [data-act="tag-add"]', { hasText: 'universidad' }).click();
    await expect(page.locator('#f_tags')).toHaveValue(/universidad/);
    expect(errors).toEqual([]);
});

test('sinopsis en español: Rellenar datos la traduce, el botón del formulario y el de la ficha también', async ({ page }) => {
    const errors = await openApp(page);
    const asked = [];
    await page.route('https://api.mymemory.translated.net/**', route => {
        const q = new URL(route.request().url()).searchParams.get('q');
        asked.push(q);
        route.fulfill({ json: { responseStatus: 200, responseData: { translatedText: 'Dos jóvenes se enamoran en la universidad.' } } });
    });
    await page.route('https://www.googleapis.com/**', route => route.fulfill({ json: {} }));
    await page.route('https://openlibrary.org/search.json**', route => route.fulfill({ json: { docs: [{ key: '/works/OL5W', title: 'Love Class', first_publish_year: 2022, subject: ['Drama'] }] } }));
    await page.route('https://openlibrary.org/works/**', route => route.fulfill({ json: { description: 'Two young men fall in love while they study at the university for the world.' } }));
    await page.evaluate(() => openWorkModal('book'));
    await page.fill('#f_title', 'Love Class');
    await page.click('[data-act="meta-search"]');
    await expect(page.locator('#metaTranslate')).toBeChecked();
    await page.locator('#sheetBody .meta-result').first().click();
    await expect(page.locator('[data-field="synopsis"]')).toHaveValue('Dos jóvenes se enamoran en la universidad.');
    await expect(page.locator('#toastStack')).toContainText('sinopsis traducida');
    expect(asked.length).toBe(1);
    expect(asked[0]).toContain('Two young men');
    // Ya en español: el botón avisa y no llama al servicio
    await page.click('[data-act="synopsis-translate"]');
    await expect(page.locator('#toastStack')).toContainText('Ya parece estar en español');
    expect(asked.length).toBe(1);
    // Texto en inglés escrito a mano
    await page.fill('[data-field="synopsis"]', 'A spy, an assassin and a telepath form a family for the world.');
    await page.click('[data-act="synopsis-translate"]');
    await expect(page.locator('[data-field="synopsis"]')).toHaveValue('Dos jóvenes se enamoran en la universidad.');
    // En la ficha de una obra guardada (con deshacer)
    await page.evaluate(() => { closeModal('workModal', { force: true }); const w = appData.works.find(x => x.id === 'w4'); w.synopsis = 'Sorcerers fight curses that are born from the world and the people.'; saveData(); openDetail('w4'); });
    await page.locator('#detailPanel [data-act="work-translate"]').click();
    await expect.poll(async () => (await stored(page)).works.find(x => x.id === 'w4').synopsis).toBe('Dos jóvenes se enamoran en la universidad.');
    const w4 = (await stored(page)).works.find(x => x.id === 'w4');
    expect(w4.synopsis).toBe('Dos jóvenes se enamoran en la universidad.');
    expect(w4.synopsisOriginal).toContain('Sorcerers');
    expect(errors).toEqual([]);
});

test('si la traducción falla, se queda la sinopsis original y se avisa', async ({ page }) => {
    await openApp(page);
    await page.route('https://api.mymemory.translated.net/**', route => route.fulfill({ json: { responseStatus: 200, responseData: { translatedText: 'MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS FOR TODAY' } } }));
    await page.evaluate(() => openWorkModal('book'));
    await page.fill('[data-field="synopsis"]', 'Two young men fall in love while they study at the university for the world.');
    await page.click('[data-act="synopsis-translate"]');
    await expect(page.locator('#toastStack')).toContainText('No pude traducirla');
    await expect(page.locator('[data-field="synopsis"]')).toHaveValue(/Two young men/);
});

test('buscador de imágenes: Openverse y Commons recientes aportan fotos más actuales sin salir de la app', async ({ page }) => {
    const errors = await openApp(page);
    const urls = [];
    await page.route(/graphql\.anilist\.co|wikipedia\.org|api\.jikan\.moe/, route => route.fulfill({ json: {} }));
    await page.route(/commons\.wikimedia\.org/, route => {
        urls.push(route.request().url());
        route.fulfill({ json: { query: { pages: { 1: { index: 1, title: 'File:Evento 2026.jpg', imageinfo: [{ url: 'https://up.test/evento.jpg', thumburl: 'https://up.test/evento-t.jpg', width: 1600, height: 900, mime: 'image/jpeg', descriptionurl: 'https://commons.test/evento' }] } } } } });
    });
    await page.route(/api\.openverse\.org/, route => route.fulfill({ json: { results: [{ url: 'https://ov.test/a.jpg', thumbnail: 'https://ov.test/a-t.jpg', width: 800, height: 1200, title: 'Retrato reciente', foreign_landing_url: 'https://ov.test/p' }] } }));
    await page.route(/(up|ov)\.test/, route => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"/>' }));
    await page.evaluate(() => openImageSearch({ use: 'photo', query: 'Perth Tanapon', onPick: () => {} }));
    await expect(page.locator('#imgSearchSuggest')).toContainText(`Perth Tanapon ${new Date().getFullYear()}`);
    await expect(page.locator('#imgSearchResults')).toContainText('Retrato reciente');
    await expect(page.locator('#imgSearchResults')).toContainText('Evento 2026');
    expect(urls.some(u => u.includes('gsrsort=create_timestamp_desc'))).toBe(true); // una de las dos pide lo último subido
    await page.click('[data-act="img-search-more-sources"]');
    await expect(page.locator('#imgSearchTabs')).toContainText('Openverse');
    await expect(page.locator('#imgSearchTabs')).toContainText('Commons recientes');
    await page.locator('[data-act="img-search-tab"][data-id="openverse"]').click();
    await expect(page.locator('#imgSearchResults')).toContainText('Retrato reciente');
    expect(errors).toEqual([]);
});

test('rellenar por el título trae más detalles (se ven en el formulario) y la ficha ofrece Volver a leer', async ({ page }) => {
    const errors = await openApp(page);
    await page.route('https://www.googleapis.com/**', route => route.fulfill({ json: {} }));
    await page.route('https://openlibrary.org/search.json**', route => route.fulfill({ json: { docs: [{ key: '/works/OL8W', title: 'Detalles Test', first_publish_year: 2023, publisher: ['Planeta'], language: ['spa'], number_of_pages_median: 300, subject: ['Drama'] }] } }));
    await page.route('https://openlibrary.org/works/**', route => route.fulfill({ json: { description: 'Una historia con muchos detalles para todos los que la leen en casa.' } }));
    await page.evaluate(() => openWorkModal('book'));
    await expect(page.locator('#moreDetails')).not.toHaveAttribute('open', '');
    await page.fill('#f_title', 'Detalles Test');
    await page.click('[data-act="meta-search"]');
    await page.locator('#sheetBody .meta-result').first().click();
    await expect(page.locator('#moreDetails')).toHaveAttribute('open', '');
    await expect(page.locator('[data-field="language"]')).toHaveValue('Español');
    await expect(page.locator('[data-field="publisher"]')).toHaveValue('Planeta');
    await page.fill('[data-field="altTitle"]', 'Título alternativo');
    await page.locator('#f_status').selectOption('terminado');
    await page.click('#workSaveBtn');
    const w = (await stored(page)).works.find(x => x.title === 'Detalles Test');
    expect([w.language, w.publisher, w.altTitle, w.pages]).toEqual(['Español', 'Planeta', 'Título alternativo', 300]);
    await page.evaluate(id => openDetail(id), w.id);
    // Terminado: botón visible para volver a leerlo
    await page.locator('#detailPanel [data-act="reread-start"]').first().click();
    await expect(page.locator('#toastStack')).toContainText('2ª vez');
    await expect(page.locator('#detailPanel .detail-actions [data-act="reread-finish"]')).toBeVisible();
    expect(errors).toEqual([]);
});
