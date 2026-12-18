'use strict';
const { test, expect } = require('@playwright/test');
const { openApp, goTo, reloadSaved, stored } = require('./helpers');

/** Pulsa el botón de un aviso (toast) que contiene ese texto. */
async function clickToastAction(page, text, action) {
    await page.locator('.toast', { hasText: text }).locator('.toast-action', { hasText: action }).click();
}
const toast = page => page.locator('#toastStack');

test('eliminar un libro la manda a la papelera y el aviso permite deshacerlo', async ({ page }) => {
    const errors = await openApp(page);
    await goTo(page, 'books');
    await page.locator('#booksGrid .card', { hasText: 'El Nombre del Viento' }).click();
    await page.locator('#detailPanel [data-act="delete"]').click(); // sin notas ni colecciones: no pregunta
    await expect(page.locator('#booksGrid')).not.toContainText('El Nombre del Viento');
    await clickToastAction(page, 'papelera', 'Deshacer');
    await expect(page.locator('#booksGrid')).toContainText('El Nombre del Viento');
    expect((await stored(page)).works.find(w => w.id === 'w2').trashedAt).toBeUndefined();
    expect(errors).toEqual([]);
});

test('Ctrl+Z deshace y Ctrl+Shift+Z rehace, también desde el historial', async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => changeProgress('w4', 1));
    await page.evaluate(() => changeProgress('w4', 1));
    expect(await page.evaluate(() => getWorkById('w4').progress)).toBe(20);
    await page.locator('body').press('Control+z');
    expect(await page.evaluate(() => getWorkById('w4').progress)).toBe(10);
    await page.locator('body').press('Control+Shift+z');
    expect(await page.evaluate(() => getWorkById('w4').progress)).toBe(20);

    // Historial: deshacer hasta la primera acción
    await page.evaluate(() => openHistory());
    const items = page.locator('#sheetBody .history-item');
    await expect(items).toHaveCount(2);
    await items.last().locator('[data-act="undo-until"]').click();
    expect(await page.evaluate(() => getWorkById('w4').progress)).toBe(0);
    await expect(page.locator('#sheetBody [data-act="redo"]')).toBeVisible();
    await page.waitForFunction(() => getWorkById('w4').progress === 0);
    expect((await stored(page)).works.find(w => w.id === 'w4').progress).toBe(0);
});

test('papelera: restaurar devuelve el libro con sus notas y colecciones; vaciar pide doble confirmación', async ({ page }) => {
    await openApp(page);
    // Heaven Official (w1) tiene una nota y está en una colección: pregunta antes
    let asked = '';
    page.once('dialog', d => { asked = d.message(); d.accept(); });
    await page.evaluate(() => deleteWork('w1'));
    expect(asked).toContain('1 colección');
    expect(asked).toContain('1 nota');
    expect(await page.evaluate(() => appData.notes.some(n => n.workId === 'w1'))).toBe(false);

    await goTo(page, 'settings');
    const item = page.locator('#trashBody .trash-item', { hasText: "Heaven Official's Blessing" });
    await expect(item).toContainText('desde Libros');
    await expect(item).toContainText('con 1 nota');
    await expect(item).toContainText('se borra en 30 días');
    await expect(page.locator('#trashCount')).toHaveText('1');
    await item.locator('[data-act="trash-restore"]').click();
    await expect(page.locator('#trashBody')).toContainText('vacía');
    expect(await page.evaluate(() => [appData.notes.some(n => n.workId === 'w1'), getCollectionById('col2').items.includes('w1')])).toEqual([true, true]);

    // Vaciar: dos confirmaciones
    await page.evaluate(() => { appData.persons.push({ id: 'p9', name: 'Sin libros', type: 'author', createdAt: Date.now() }); deleteWork('w2'); deletePerson('p9'); });
    await expect(page.locator('#trashBody .trash-item')).toHaveCount(2);
    let confirms = 0;
    page.on('dialog', d => { confirms++; d.accept(); });
    await page.click('[data-act="trash-empty"]');
    expect(confirms).toBe(2);
    await expect(page.locator('#trashBody')).toContainText('vacía');
    const data = await stored(page);
    expect(data.works.some(w => w.id === 'w2')).toBe(false);
    expect(data.persons.some(p => p.id === 'p9')).toBe(false);
});

test('lo que lleva más de 30 días en la papelera se borra al abrir la app', async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => {
        trashRecord(appData, 'works', 'w2', Date.now() - 31 * 86400000);
        trashRecord(appData, 'works', 'w3', Date.now() - 3 * 86400000);
        saveData();
    });
    await reloadSaved(page);
    expect(await page.evaluate(() => appData.trash.works.map(w => w.id))).toEqual(['w3']);
    expect((await stored(page)).works.some(w => w.id === 'w2')).toBe(false);
});

test('historial de un libro: muestra los cambios y permite volver a una versión anterior', async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => openDetail('w4'));
    await page.locator('#detailPanel [data-act="edit"]').click();
    await page.fill('#f_title', 'Cien años (editada)');
    await page.selectOption('#f_status', 'abandonado');
    await page.click('#workSaveBtn');
    const hist = page.locator('#detailPanel details', { hasText: 'Historial' });
    await hist.locator('summary').click();
    await expect(hist).toContainText('Título: Cien años de soledad → Cien años (editada)');
    await expect(hist).toContainText('Estado: Quiero leer → Abandonado');
    await hist.locator('[data-act="version-restore"]').click();
    await expect(page.locator('#detailPanel .detail-title')).toHaveText('Cien años de soledad');
    expect(await page.evaluate(() => getWorkById('w4').status)).toBe('quiero leer');
});

test('un libro bloqueada no se puede editar, avanzar, valorar ni borrar', async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => openDetail('w4'));
    await page.locator('#detailPanel [data-act="lock"]').click();
    await expect(page.locator('#detailPanel [data-act="lock"]')).toContainText('Bloqueada');
    await page.locator('#detailPanel [data-act="progress"]').click();
    await page.locator('#detailPanel [data-act="edit"]').click();
    await page.locator('#detailPanel [data-act="delete"]').click();
    await expect(toast(page)).toContainText('bloqueada');
    await expect(page.locator('#workModal')).not.toHaveClass(/active/);
    expect(await page.evaluate(() => [getWorkById('w4').progress, !!getWorkById('w4').trashedAt])).toEqual([0, false]);
});

test('cerrar el formulario con cambios pregunta, y el borrador se puede recuperar', async ({ page }) => {
    await openApp(page);
    await page.locator('#page-home [data-add="book"]').first().click();
    await page.fill('#f_title', 'Mi borrador');
    let asked = '';
    page.once('dialog', d => { asked = d.message(); d.dismiss(); });
    await page.keyboard.press('Escape');
    expect(asked).toContain('cambios sin guardar');
    await expect(page.locator('#workModal')).toHaveClass(/active/);

    // Se cierra la app sin guardar: al volver se ofrece el borrador
    await page.reload();
    await page.locator('#page-home [data-add="book"]').first().click();
    await expect(page.locator('#workDraftBar')).toContainText('Mi borrador');
    await page.locator('[data-act="draft-restore"]').click();
    await expect(page.locator('#f_title')).toHaveValue('Mi borrador');
    await page.click('#workSaveBtn');
    await expect(page.locator('#workModal')).not.toHaveClass(/active/);
    expect(await page.evaluate(() => localStorage.getItem('mi_biblioteca_borrador_obra'))).toBeNull();
});

test('avisa de títulos parecidos mientras escribes y al guardar', async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => openWorkModal('book'));
    await page.fill('#f_title', 'el nombre del vientp');
    await expect(page.locator('#titleHint')).toContainText('El Nombre del Viento');
    let asked = '';
    page.once('dialog', d => { asked = d.message(); d.dismiss(); });
    await page.click('#workSaveBtn');
    expect(asked).toContain('Se parece mucho a “El Nombre del Viento”');
    // Pulsar la sugerencia abre el libro que ya tienes
    page.once('dialog', d => d.accept()); // descartar el formulario
    await page.locator('#titleHint [data-open]').click();
    await expect(page.locator('#detailPanel .detail-title')).toHaveText('El Nombre del Viento');
});

test('confirmaciones inteligentes: persona con libros y colección con libros', async ({ page }) => {
    await openApp(page);
    const msgs = [];
    page.on('dialog', d => { msgs.push(d.message()); d.dismiss(); });
    await page.evaluate(() => deletePerson('p1')); // Mo Xiang Tong Xiu aparece en un libro
    await page.evaluate(() => deleteCollection('col2'));
    await page.evaluate(() => { appData.persons.push({ id: 'p9', name: 'Sin libros', type: 'author', createdAt: Date.now() }); });
    expect(msgs[0]).toContain('aparece en 1 libro');
    expect(msgs[1]).toContain('tiene 2 libros');
    await page.evaluate(() => deletePerson('p9')); // sin libros: no pregunta
    expect(msgs).toHaveLength(2);
    expect(await page.evaluate(() => appData.trash.persons.map(p => p.id))).toEqual(['p9']);
});

test('editar un libro sin cambiar nada no apunta cambios raros en su historial', async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => openWorkModal(null, getWorkById('w2')));
    await page.fill('#f_title', 'El Nombre del Viento ');
    await page.fill('#f_title', 'El Nombre del Viento');
    await page.click('#workSaveBtn');
    const w = await page.evaluate(() => getWorkById('w2'));
    expect(w.versions).toBeUndefined();
    expect('anilistId' in w).toBe(false);
});
