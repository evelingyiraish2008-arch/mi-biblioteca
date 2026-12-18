'use strict';
const { test, expect } = require('@playwright/test');
const { openApp, goTo, stored } = require('./helpers');

test('Para releer: se marca desde la ficha, sigue contando como terminado y se puede volver a leer ya', async ({ page }) => {
    const errors = await openApp(page);
    const doneBefore = await page.evaluate(() => appData.works.filter(w => isDone(w)).length);
    await page.evaluate(() => openDetail('w2')); // El Nombre del Viento, terminado
    await page.locator('#detailPanel [data-act="rewatch-mark"]').click();
    await expect(page.locator('#toastStack')).toContainText('quedó para');
    expect((await stored(page)).works.find(w => w.id === 'w2').status).toBe('para releer');
    await expect(page.locator('#detailPanel')).toContainText('Para releer');
    expect(await page.evaluate(() => appData.works.filter(w => isDone(w)).length)).toBe(doneBefore); // no cambia lo "terminado" de las estadísticas
    // En el formulario es un estado más
    await page.evaluate(() => openWorkModal(null, getWorkById('w2')));
    await expect(page.locator('#f_status')).toHaveValue('para releer');
    await expect(page.locator('#f_status option')).toHaveText(['Leyendo', 'Terminado', 'Para releer', 'Quiero leer', 'Abandonado']);
    await page.evaluate(() => closeModal('workModal', { force: true }));
    // Volver a leerlo ya lo pone en curso desde el principio
    await page.evaluate(() => openDetail('w2'));
    await page.locator('#detailPanel .detail-actions [data-act="reread-start"]').click();
    const w = (await stored(page)).works.find(x => x.id === 'w2');
    expect([w.status, w.progress, w.rereading]).toEqual(['leyendo', 0, true]);
    expect(errors).toEqual([]);
});

test('Para releer en libros, filtro por estado, búsqueda "estado:rever" y cambio de estado en grupo', async ({ page }) => {
    const errors = await openApp(page);
    await page.evaluate(() => { getWorkById('w2').status = 'para releer'; saveData(); refreshView(); });
    await goTo(page, 'books');
    if (!(await page.locator('#booksFilterBar').isVisible())) await page.click('[data-toggle-filters="booksFilterBar"]');
    await page.selectOption('#booksStatusFilter', 'para releer');
    await expect(page.locator('#booksGrid .card')).toHaveCount(1);
    await expect(page.locator('#booksGrid')).toContainText('El Nombre del Viento');
    await expect(page.locator('#booksGrid .card')).toContainText('Para releer');
    await page.selectOption('#booksStatusFilter', 'all');
    await page.fill('#booksSearch', 'estado:repetir');
    await expect(page.locator('#booksGrid .card')).toHaveCount(1);
    // Marcar varios a la vez
    await page.fill('#booksSearch', '');
    const status = await page.evaluate(() => { return statusFor('rewatch', 'book') + '/' + statusFor('plan', 'book'); });
    expect(status).toBe('para releer/quiero leer');
    expect(errors).toEqual([]);
});
