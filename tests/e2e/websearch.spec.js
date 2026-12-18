'use strict';
const { test, expect } = require('@playwright/test');
const { openApp, goTo } = require('./helpers');

/** Pulsa algo que abre otra pestaña y devuelve su dirección (se intercepta window.open: no hace falta internet). */
async function popupUrl(page, click) {
    await page.evaluate(() => { window.__opened = []; window.open = (u) => { window.__opened.push(String(u)); return null; }; });
    await click();
    await expect.poll(() => page.evaluate(() => window.__opened.length)).toBeGreaterThan(0);
    return page.evaluate(() => window.__opened[0]);
}

test('búsqueda global: encuentra personas por cualquier nombre y etiquetas, y ofrece Google y Pinterest', async ({ page }) => {
    const errors = await openApp(page);
    await page.evaluate(() => { const p = getPersonById('p2'); p.nativeName = 'パトリック'; p.birthName = 'Patrick James Rothfuss'; getWorkById('w1').tags = 'wuxia'; saveData(); });
    // Una persona, por su nombre de nacimiento: sale con el nombre artístico y dice cuál coincidió
    await page.fill('#globalSearch', 'James Rothfuss');
    const hit = page.locator('#globalSearchResults .search-result', { hasText: 'Patrick Rothfuss' });
    await expect(hit).toHaveCount(1);
    await expect(hit).toContainText('Patrick James Rothfuss');
    // Una etiqueta: sale como resultado y al tocarla se ven sus libros
    await page.fill('#globalSearch', 'wuxia');
    const tag = page.locator('#globalSearchResults .search-result', { hasText: '#wuxia' });
    await expect(tag).toContainText('Etiqueta · 1 libro');
    await tag.click();
    await expect(page.locator('#sheetBody')).toContainText("Heaven Official");
    await page.evaluate(() => closeModal('sheetModal'));
    // Siempre al final: ¿No está? Google · Pinterest
    await page.fill('#globalSearch', 'el nombre del viento');
    const foot = page.locator('#globalSearchResults .search-web');
    await expect(foot).toContainText('¿No está? Buscar “el nombre del viento”');
    expect(await popupUrl(page, () => foot.locator('[data-id="google"]').click())).toContain('google.com/search?q=el%20nombre%20del%20viento');
    expect(await popupUrl(page, () => foot.locator('[data-id="pinterest"]').click())).toContain('pinterest.com/search/pins/?q=el%20nombre%20del%20viento');
    // Y también cuando no hay ningún resultado
    await page.fill('#globalSearch', 'zzzqqq');
    await expect(page.locator('#globalSearchResults')).toContainText('Sin resultados');
    await expect(page.locator('#globalSearchResults .search-web')).toBeVisible();
    expect(errors).toEqual([]);
});

test('paleta de comandos: grupo "Buscar en internet" y la ventana con más buscadores', async ({ page }) => {
    await openApp(page);
    await page.keyboard.press('Control+k');
    await page.fill('#paletteInput', 'perth santa');
    const group = page.locator('#paletteList .palette-group', { hasText: 'Buscar en internet' });
    await expect(group).toBeVisible();
    const gpt = page.locator('#paletteList .palette-item', { hasText: 'en Pinterest' });
    expect(await popupUrl(page, () => gpt.click())).toContain('pinterest.com/search/pins/?q=perth%20santa');
    await page.keyboard.press('Control+k');
    await page.fill('#paletteInput', 'perth santa');
    await page.locator('#paletteList .palette-item', { hasText: 'Más buscadores' }).click();
    await expect(page.locator('#sheetTitle')).toContainText('Buscar');
    await expect(page.locator('#webQ')).toHaveValue('perth santa');
    // Cambiar el texto y buscar con Enter abre Google con lo nuevo
    await page.fill('#webQ', 'perth santa dramas');
    expect(await popupUrl(page, () => page.press('#webQ', 'Enter'))).toContain('google.com/search?q=perth%20santa%20dramas');
});

test('fichas: buscar el libro o el autor con sugerencias que sirven', async ({ page }) => {
    const errors = await openApp(page);
    await page.evaluate(() => openDetail('w4'));
    await page.locator('#detailPanel [data-act="web-work"]').click();
    await expect(page.locator('#webQ')).toHaveValue('Cien años de soledad');
    const sugg = page.locator('#sheetBody .tag-list .chip');
    await expect(sugg.first()).toBeVisible();
    await expect(sugg).toContainText(['El libro']);
    expect(await popupUrl(page, () => sugg.filter({ hasText: 'Sinopsis' }).click())).toContain('google.com/search?q=Cien%20a');
    // Autor
    await page.evaluate(() => { closeModal('sheetModal'); closeDetail(); openPersonDetail('p2'); });
    await page.locator('#personDetailCard [data-act="web-person"]').click();
    await expect(page.locator('#sheetBody .tag-list')).toContainText('Nombre real');
    // Sin texto no se busca
    await page.fill('#webQ', '');
    await page.click('#sheetBody [data-act="web-go"][data-id="google"]');
    await expect(page.locator('#toastStack')).toContainText('Escribe qué quieres buscar');
    expect(errors).toEqual([]);
});

test('panel de imágenes: solo Recomendadas y Google y Pinterest; el resto está en "Más fuentes"', async ({ page }) => {
    await openApp(page);
    await page.route(/graphql\.anilist\.co|wikipedia\.org|commons\.wikimedia\.org|api\.jikan\.moe|api\.openverse\.org/, route => route.fulfill({ json: {} }));
    await page.evaluate(() => openImageSearch({ use: 'banner', query: 'Given', onPick: () => {} }));
    const tabs = page.locator('#imgSearchTabs [data-act="img-search-tab"]');
    await expect(tabs).toHaveText(['✨ Recomendadas', '🌐 Google y Pinterest']);
    const more = page.locator('[data-act="img-search-more-sources"]');
    await expect(more).toContainText('Más fuentes');
    await more.click();
    await expect(tabs).toContainText(['✨ Recomendadas', '🌐 Google y Pinterest', '🎌 AniList']);
    await page.locator('[data-act="img-search-tab"][data-id="anilist"]').click();
    await more.click(); // con una fuente abierta, esconderlas te devuelve a Recomendadas
    await expect(tabs).toHaveCount(2);
    await expect(page.locator('#imgSearchTabs .is-on')).toHaveText('✨ Recomendadas');
});

test('al buscar datos de un libro, también se ofrece buscarla en internet', async ({ page }) => {
    await openApp(page);
    await page.route(/graphql\.anilist\.co|api\.tvmaze\.com|api\.jikan\.moe|openlibrary\.org|googleapis\.com/, route => route.fulfill({ json: [] }));
    await page.evaluate(() => openWorkModal('book'));
    await page.fill('#f_title', 'Un Libro Rarísimo');
    await page.click('[data-act="meta-search"]');
    await expect(page.locator('#sheetBody .meta-web')).toContainText('¿No está? Buscar “Un Libro Rarísimo”');
    expect(await popupUrl(page, () => page.locator('#sheetBody .meta-web [data-id="google"]').click())).toContain('google.com/search?q=Un%20Libro%20Rar');
});
