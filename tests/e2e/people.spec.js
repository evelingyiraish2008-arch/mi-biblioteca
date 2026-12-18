'use strict';
const { test, expect } = require('@playwright/test');
const { openApp, goTo, stored } = require('./helpers');

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

/** Respuestas falsas de las fuentes de imágenes (en las pruebas no hay internet). */
async function mockImageSources(page, { slow = false } = {}) {
    await page.route('https://graphql.anilist.co/**', async route => {
        if (slow) await new Promise(r => setTimeout(r, 4000));
        const body = JSON.parse(route.request().postData());
        if (body.query.includes('staff')) return route.fulfill({ json: { data: { Page: { staff: [{ name: { full: body.variables.q }, image: { large: 'https://img.test/anilist-staff.png', medium: 'https://img.test/anilist-staff.png' }, siteUrl: 'https://anilist.co/staff/1' }], characters: [] } } } });
        return route.fulfill({ json: { data: { Page: { media: [{ title: { romaji: body.variables.q }, bannerImage: 'https://img.test/anilist-banner.png', coverImage: { extraLarge: 'https://img.test/anilist-cover.png', large: 'https://img.test/anilist-cover.png' }, siteUrl: 'https://anilist.co/anime/1' }] } } } });
    });
    await page.route(/wikipedia\.org\/w\/api\.php/, route => route.fulfill({ json: { query: { pages: { 1: { index: 1, title: 'Foto Wiki', original: { source: 'https://img.test/wiki.jpg', width: 600, height: 800 }, thumbnail: { source: 'https://img.test/wiki.jpg' } } } } } }));
    await page.route(/commons\.wikimedia\.org/, route => route.fulfill({ json: { query: { pages: { 1: { index: 1, title: 'File:Commons.jpg', imageinfo: [{ url: 'https://img.test/commons.jpg', thumburl: 'https://img.test/commons.jpg', width: 1500, height: 500, mime: 'image/jpeg', descriptionurl: 'https://commons.wikimedia.org/wiki/File:Commons.jpg' }] } } } } }));
    await page.route(/api\.jikan\.moe/, route => route.fulfill({ json: { data: [] } }));
    await page.route(/wikidata\.org/, route => route.fulfill({ json: { search: [], entities: {} } }));
    await page.route(/api\.openverse\.org/, route => route.fulfill({ json: { results: [] } })); // sin internet de verdad en las pruebas
    await page.route('https://img.test/**', route => route.fulfill({ status: 200, contentType: 'image/png', body: PNG, headers: { 'Access-Control-Allow-Origin': '*' } }));
}
const sug = page => page.locator('#chipsug_author');

test('autores como chips: sugerencias, "ya añadido", nombres parecidos y teclado', async ({ page }) => {
    const errors = await openApp(page);
    await page.evaluate(() => openWorkModal('book'));
    await page.fill('#f_title', 'Mi libro');
    const entry = page.locator('#chip_author');
    await entry.pressSequentially('pa');
    await expect(sug(page)).toBeVisible();
    await expect(sug(page)).toContainText('Ya tienes registradas');
    await expect(sug(page).locator('.chip-opt').first()).toContainText('Patrick Rothfuss');
    await expect(sug(page)).toContainText('Crear “pa”');
    // Enter elige la primera
    await entry.press('Enter');
    await expect(page.locator('[data-chip-field="author"] .pchip')).toHaveCount(1);
    await expect(page.locator('#f_author')).toHaveValue('Patrick Rothfuss');
    // La que ya está añadida sale marcada
    await entry.pressSequentially('patr');
    await expect(sug(page).locator('.chip-opt', { hasText: 'Patrick Rothfuss' })).toContainText('Ya añadido');
    await entry.fill('');
    // Un nombre mal escrito: "¿Quizás quisiste decir…?"
    await entry.pressSequentially('Liu Cixn');
    await expect(sug(page)).toContainText('¿Quizás quisiste decir');
    await sug(page).locator('.chip-opt', { hasText: 'Liu Cixin' }).click();
    await expect(page.locator('#f_author')).toHaveValue('Patrick Rothfuss, Liu Cixin');
    // Borrar con la tecla de retroceso
    await entry.press('Backspace');
    await expect(page.locator('#f_author')).toHaveValue('Patrick Rothfuss');
    // Enter con un nombre parcial elige la primera coincidencia (y no guarda el libro)
    await entry.pressSequentially('liu');
    await entry.press('Escape');
    await entry.press('Enter');
    await expect(page.locator('#f_author')).toHaveValue('Patrick Rothfuss, Liu Cixin');
    await expect(page.locator('#workModal')).toHaveClass(/active/);
    await page.click('#workSaveBtn');
    const w = (await stored(page)).works.find(x => x.title === 'Mi libro');
    expect(w.personIds.sort()).toEqual(['p2', 'p3']);
    // La ficha del autor lo muestra como obra asociada
    await page.evaluate(() => openPersonDetail('p3'));
    await expect(page.locator('#personDetailCard')).toContainText('Mi libro');
    expect(errors).toEqual([]);
});

test('crear un autor al momento, sin foto, y queda vinculado por id aunque cambie de nombre', async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => openWorkModal('book'));
    await page.fill('#f_title', 'La casa de los espíritus');
    await page.locator('#chip_author').pressSequentially('Isabel Allende');
    await page.locator('#chip_author').press('Enter');
    await expect(page.locator('#quickPerson')).toBeVisible();
    await expect(page.locator('#qpName')).toHaveValue('Isabel Allende');
    await page.fill('#qpNat', 'Chile');
    await page.click('[data-act="quick-create"][data-id="nophoto"]');
    await expect(page.locator('#quickPerson')).toHaveCount(0);
    await expect(page.locator('[data-chip-field="author"] .pchip')).toContainText('IA'); // iniciales mientras no tenga foto
    await page.click('#workSaveBtn');
    const data = await stored(page);
    const isabel = data.persons.find(p => p.name === 'Isabel Allende');
    expect(isabel).toMatchObject({ type: 'author', nationality: 'Chile', autoCreated: true });
    expect(isabel.linkPending).toBeUndefined();
    const w = data.works.find(x => x.title === 'La casa de los espíritus');
    expect(w.personIds).toContain(isabel.id);

    // Renombrar al autor cambia el nombre en el libro
    await page.evaluate(id => openPersonModal(getPersonById(id)), isabel.id);
    await page.fill('#personName', 'Isabel A.');
    await page.fill('#personAliases', 'Isabel Allende');
    await page.click('#personSaveBtn');
    expect(await page.evaluate(() => appData.works.find(x => x.title === 'La casa de los espíritus').author)).toBe('Isabel A.');
    // y se le sigue encontrando por su otro nombre
    await page.evaluate(() => openWorkModal('book'));
    await page.fill('#f_title', 'Otro');
    await page.locator('#chip_author').pressSequentially('Isabel Allende');
    await expect(sug(page).locator('.chip-opt').first()).toContainText('Isabel A.');
});

test('pegar varios nombres: los conocidos se vinculan y los nuevos se crean de una vez', async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => openWorkModal('book'));
    await page.fill('#f_title', 'Reparto pegado');
    await page.locator('#chip_author').focus();
    await page.evaluate(() => {
        const dt = new DataTransfer();
        dt.setData('text', 'Patrick Rothfuss, Ana Nueva, Beto Nuevo');
        document.getElementById('chip_author').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    await expect(page.locator('[data-chip-field="author"] .pchip')).toHaveCount(3);
    const note = page.locator('[data-chip-field="author"] .chip-note');
    await expect(note).toContainText('2 personas nuevas');
    await note.locator('[data-act="chip-create-all"]').click();
    await expect(note).toBeHidden();
    await expect(page.locator('[data-chip-field="author"] .pchip.is-text')).toHaveCount(0);
    expect(await page.evaluate(() => appData.persons.filter(p => ['Ana Nueva', 'Beto Nuevo'].includes(p.name)).map(p => p.type))).toEqual(['author', 'author']);
});

test('si cierras sin guardar, ofrece borrar las personas creadas y sin obra', async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => openWorkModal('book'));
    await page.fill('#f_title', 'Borrador');
    await page.locator('#chip_author').pressSequentially('Persona Suelta');
    await page.locator('#chip_author').press('Enter');
    await page.click('[data-act="quick-create"][data-id="nophoto"]');
    expect(await page.evaluate(() => appData.persons.some(p => p.name === 'Persona Suelta'))).toBe(true);
    const asked = [];
    page.on('dialog', d => { asked.push(d.message()); d.accept(); });
    await page.locator('#workModal [data-close]').first().click();
    await expect.poll(() => asked.length).toBe(2);
    expect(asked[1]).toContain('1 persona creada sin obra vinculada (Persona Suelta)');
    await expect.poll(() => page.evaluate(() => appData.persons.some(p => p.name === 'Persona Suelta'))).toBe(false);
});

test('buscar la foto de una persona nueva en varias fuentes y guardarla en cuadrado', async ({ page }) => {
    await openApp(page);
    await mockImageSources(page);
    await page.evaluate(() => openWorkModal('book'));
    await page.fill('#f_title', 'Otra');
    await page.locator('#chip_author').pressSequentially('Isabel Allende');
    await page.locator('#chip_author').press('Enter');
    await page.click('[data-act="quick-create"][data-id="photo"]');
    const panel = page.locator('#imgSearchModal');
    await expect(panel).toHaveClass(/active/);
    await expect(page.locator('#imgSearchQ')).toHaveValue('Isabel Allende');
    await expect(page.locator('#imgSearchNotice')).toBeVisible(); // aviso de derechos, una vez por sesión
    await expect(page.locator('#imgSearchSuggest')).toContainText('Isabel Allende photoshoot');
    await expect(page.locator('#imgSearchResults .img-result')).toHaveCount(3); // AniList, Wikipedia y Commons
    await expect(page.locator('[data-act="img-search-tab"][data-id="wikipedia"]')).toHaveCount(0); // escondidas en "Más fuentes"
    await page.locator('[data-act="img-search-more-sources"]').click();
    await page.locator('[data-act="img-search-tab"][data-id="wikipedia"]').click();
    await expect(page.locator('#imgSearchResults .img-result')).toHaveCount(1);
    await page.locator('#imgSearchResults .img-result-pick').first().click();
    await expect(panel).not.toHaveClass(/active/);
    await expect.poll(() => page.evaluate(() => (appData.persons.find(p => p.name === 'Isabel Allende') || {}).image || '')).toMatch(/^idb:img_/);
    const size = await page.evaluate(() => new Promise(r => { const i = new Image(); i.onload = () => r([i.width, i.height]); i.src = resolveImageSrc(appData.persons.find(p => p.name === 'Isabel Allende').image); }));
    expect(size[0]).toBe(size[1]); // cuadrada
    await expect(page.locator('[data-chip-field="author"] .pchip img')).toHaveCount(1);
    // El aviso no se repite en la misma sesión
    await page.evaluate(() => openImageSearch({ use: 'banner', query: 'x', onPick: () => {} }));
    await expect(page.locator('#imgSearchNotice')).toBeHidden();
});

test('buscador: Pinterest y la web en otra pestaña, pegar el enlace y la espera larga', async ({ page }) => {
    await openApp(page);
    await mockImageSources(page, { slow: true });
    await page.evaluate(() => openWorkModal(null, getWorkById('w3')));
    await page.locator('[data-img-field="f_banner"] [data-act="img-search"]').click();
    await expect(page.locator('#imgSearchQ')).toHaveValue('El Problema de los Tres Cuerpos');
    await expect(page.locator('#imgSearchStatus')).toContainText(/Buscando en \d fuentes?…/);
    // Simula que pasan 15 segundos
    await page.evaluate(() => { imgSearch.slow = true; renderImgSearchResults(); });
    await expect(page.locator('#imgSearchStatus')).toContainText('¿Continuar esperando?');
    await page.locator('[data-act="img-search-stop"]').click();
    await expect(page.locator('#imgSearchStatus')).not.toContainText('Buscando');
    await page.locator('[data-act="img-search-tab"][data-id="web"]').click();
    await expect(page.locator('#imgSearchResults a', { hasText: 'Abrir Pinterest' })).toHaveAttribute('href', 'https://www.pinterest.com/search/pins/?q=El%20Problema%20de%20los%20Tres%20Cuerpos');
    await page.fill('#imgWebUrl', 'https://www.pinterest.com/pin/999/');
    await page.press('#imgWebUrl', 'Enter');
    await expect(page.locator('#imgWebError')).toContainText('enlace del pin');
    await page.fill('#imgWebUrl', 'https://img.test/pin-imagen.png');
    await page.click('[data-act="img-web-use"]');
    await expect(page.locator('#imgSearchModal')).not.toHaveClass(/active/);
    await expect(page.locator('#f_banner')).toHaveValue(/^idb:img_/);
});

test('ficha: el autor con su foto y borrar al autor quita las referencias', async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => openDetail('w2'));
    const ficha = page.locator('#detailPanel details[data-key="ficha"]');
    await ficha.evaluate(d => { d.open = true; });
    await expect(ficha.locator('.person-chip', { hasText: 'Patrick Rothfuss' })).toBeVisible();
    await page.evaluate(() => closeDetail());
    // Borrar al autor y quitarlo también del libro
    page.on('dialog', d => d.accept());
    await page.evaluate(() => deletePerson('p2'));
    const w = await page.evaluate(() => getWorkById('w2'));
    expect(w.author || '').toBe('');
    expect(w.personIds || []).not.toContain('p2');
});

test('Personalizar: auto-vinculación (crear automáticamente) y limpiar huérfanas', async ({ page }) => {
    await openApp(page);
    await goTo(page, 'settings');
    const auto = page.locator('[data-act="link-toggle"][data-id="linkAutoCreate"]');
    await expect(auto).toHaveAttribute('aria-checked', 'false');
    await auto.click();
    await expect(auto).toHaveAttribute('aria-checked', 'true');
    await page.evaluate(() => openWorkModal('book'));
    await page.fill('#f_title', 'Con auto');
    await page.locator('#chip_author').pressSequentially('Nombre Nuevo');
    await page.locator('#chip_author').press('Enter');
    await expect(page.locator('#quickPerson')).toHaveCount(0); // sin preguntar
    expect(await page.evaluate(() => appData.persons.some(p => p.name === 'Nombre Nuevo' && p.autoCreated))).toBe(true);
    // Se cierra sin guardar y se dice que no: queda huérfana. Se limpia desde Personalizar.
    page.on('dialog', d => (d.message().includes('sin obra vinculada') ? d.dismiss() : d.accept()));
    await page.evaluate(() => closeModal('workModal', { force: true }));
    await page.waitForTimeout(100);
    await page.evaluate(() => renderSettings());
    await expect(page.locator('[data-act="orphans-clean"]')).toContainText('(1)');
    await page.click('[data-act="orphans-clean"]');
    expect(await page.evaluate(() => appData.persons.some(p => p.name === 'Nombre Nuevo'))).toBe(false);
    // Desactivar las sugerencias
    await page.locator('[data-act="link-toggle"][data-id="linkSuggest"]').click();
    await page.evaluate(() => openWorkModal('book'));
    await page.fill('#f_title', 'Sin sugerencias');
    await page.locator('#chip_author').pressSequentially('patr');
    await expect(sug(page)).toBeHidden();
});

test('moodboard de una persona: categorías, filtros, mover, quitar y deshacer', async ({ page }) => {
    const errors = await openApp(page);
    await page.evaluate(() => openPersonDetail('p2'));
    const card = page.locator('#personDetailCard');
    await expect(card.locator('.mb-empty')).toContainText('Tu tablero está vacío');
    await page.setInputFiles('#mbFile_persons_p2', [{ name: 'uno.png', mimeType: 'image/png', buffer: PNG }, { name: 'dos.png', mimeType: 'image/png', buffer: PNG }]);
    await expect(card.locator('.mb-item')).toHaveCount(2);
    await card.locator('.mb-item').nth(1).locator('.mb-cat').selectOption('editorial');
    await card.locator('[data-act="mb-filter"][data-cat="editorial"]').click();
    await expect(card.locator('.mb-item')).toHaveCount(1);
    await card.locator('[data-act="mb-filter"][data-cat="all"]').click();
    // Mover la segunda al principio: su categoría viaja con ella
    await card.locator('.mb-item').nth(1).locator('[data-act="mb-move"][data-dir="-1"]').click({ force: true });
    expect(await page.evaluate(() => getPersonById('p2').galleryInfo.map(m => m.cat || ''))).toEqual(['editorial', '']);
    await card.locator('.mb-item').first().locator('[data-act="mb-del"]').click({ force: true });
    await expect(card.locator('.mb-item')).toHaveCount(1);
    expect(await page.evaluate(() => getPersonById('p2').galleryInfo)).toEqual([{ o: 'square', title: 'uno' }]);
    await page.evaluate(() => undo());
    await expect(card.locator('.mb-item')).toHaveCount(2);
    expect(errors).toEqual([]);
});

