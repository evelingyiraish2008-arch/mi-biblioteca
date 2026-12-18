'use strict';
const { test, expect } = require('@playwright/test');
const { openApp, goTo, stored } = require('./helpers');

test('etiquetas: renombrar, unir, color y emoji desde el gestor', async ({ page }) => {
    const errors = await openApp(page);
    await page.evaluate(() => {
        const t = { w1: 'fantasía, acción', w2: 'fantasía, aventura', w3: 'fantasía, ciencia ficción, china', w4: 'fantasía' };
        Object.entries(t).forEach(([id, tags]) => { getWorkById(id).tags = tags; }); saveData();
    });
    await page.evaluate(() => openTagManager());
    const row = label => page.locator('#sheetBody .tag-row', { has: page.locator('.tag-chip', { hasText: new RegExp(`(^|\\s)${label}$`) }) });
    await expect(row('fantasía')).toContainText('4 libros');

    page.once('dialog', d => d.accept('Fantasía épica'));
    await row('fantasía').locator('[data-act="tag-rename"]').click();
    await expect(page.locator('#sheetBody')).toContainText('Fantasía épica');
    expect(await page.evaluate(() => getWorkById('w2').tags)).toBe('Fantasía épica, aventura');

    // Unir "aventura" (1 libro) con "acción"
    page.once('dialog', d => d.accept('acción'));
    await row('aventura').locator('[data-act="tag-merge"]').click();
    expect(await page.evaluate(() => getWorkById('w2').tags)).toBe('Fantasía épica, acción');

    page.once('dialog', d => d.accept('✨'));
    await row('Fantasía épica').locator('[data-act="tag-emoji"]').click();
    await row('Fantasía épica').locator('input[type=color]').evaluate(el => { el.value = '#10b981'; el.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(await page.evaluate(() => appData.settings.tagMeta['fantasía épica'])).toEqual({ emoji: '✨', color: '#10b981' });

    // En la ficha la etiqueta sale con su emoji y abre sus libros
    await page.evaluate(() => { closeModal('sheetModal'); openDetail('w2'); });
    await page.locator('#detailPanel .tag-chip', { hasText: '✨ Fantasía épica' }).click();
    await expect(page.locator('#sheetBody .pick-item')).toHaveCount(4);
    expect((await stored(page)).settings.tagMeta['fantasía épica'].emoji).toBe('✨');
    expect(errors).toEqual([]);
});

test('etiquetas: el formulario sugiere correcciones y etiquetas de libros parecidas', async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => {
        const t = { w1: 'fantasía, acción', w2: 'fantasía, aventura', w3: 'fantasía, ciencia ficción, china', w4: 'fantasía' };
        Object.entries(t).forEach(([id, tags]) => { getWorkById(id).tags = tags; }); saveData();
    });
    await page.evaluate(() => openWorkModal('book'));
    await page.fill('#f_title', 'El Bosque Oscuro');
    await page.locator('#chip_author').pressSequentially('Liu Cixin,');
    await page.fill('#f_tags', 'ciencia ficcion');
    await expect(page.locator('#tagsHint')).toContainText('¿Quisiste decir');
    await page.locator('#tagsHint [data-act="tag-fix"]').click();
    await expect(page.locator('#f_tags')).toHaveValue('ciencia ficción');
    await page.locator('#tagsHint [data-act="tag-add"]', { hasText: 'china' }).click();
    await expect(page.locator('#f_tags')).toHaveValue('ciencia ficción, china');
});

test('notas: varias por libro, con tipos, reseña con criterios, fijar y editar', async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => openDetail('w1')); // ya tiene una nota de ejemplo
    const notes = page.locator('#detailPanel details[data-key="notes"]');
    await notes.evaluate(d => { d.open = true; });
    await notes.locator('label', { hasText: 'Reseña' }).click();
    await expect(page.locator('#reviewCriteria')).toBeVisible();
    await page.fill('#detailNote', 'Un libro maestra de la fantasía.');
    await page.locator('[data-criteria="historia"]').selectOption('5');
    await page.locator('[data-criteria="final"]').selectOption('4');
    await notes.locator('[data-act="note-save"]').click();
    await expect(notes.locator('.note-item')).toHaveCount(2);
    await expect(notes.locator('.note-item').first()).toContainText('★ 4.5');

    await notes.locator('label', { hasText: 'Teoría' }).click();
    await page.fill('#detailNote', 'Creo que el final tiene otra lectura');
    await notes.locator('[data-act="note-save"]').click();
    await expect(notes.locator('.note-item')).toHaveCount(3);

    // Filtrar por tipo y fijar la más antigua
    await notes.locator('[data-act="note-filter"][data-id="teoria"]').click();
    await expect(notes.locator('.note-item')).toHaveCount(1);
    await notes.locator('[data-act="note-filter"][data-id="all"]').click();
    await notes.locator('.note-item').last().locator('[data-act="note-pin"]').click();
    await expect(notes.locator('.note-item').first()).toContainText('Me encanta');

    // Editar
    await notes.locator('.note-item').first().locator('[data-act="note-edit"]').click();
    await expect(page.locator('#detailNote')).toHaveValue(/Me encanta/);
    await page.fill('#detailNote', 'Nota editada');
    await notes.locator('[data-act="note-save"]').click();
    await expect(notes.locator('.note-item').first()).toContainText('Nota editada');
    const saved = (await stored(page)).notes.filter(n => n.workId === 'w1');
    expect(saved).toHaveLength(3);
    expect(saved.find(n => n.type === 'resena').scores).toEqual({ historia: 5, final: 4 });

    // La página de notas filtra por tipo
    await page.evaluate(() => closeDetail());
    await goTo(page, 'notes');
    await page.selectOption('#notesTypeFilter', 'resena');
    await expect(page.locator('#notesList .note-card')).toHaveCount(1);
});

test('lo escrito en una nota no se pierde si la ficha se vuelve a pintar', async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => openDetail('w1'));
    await page.locator('#detailPanel details[data-key="notes"]').evaluate(d => { d.open = true; });
    await page.fill('#detailNote', 'A medio escribir');
    await page.evaluate(() => refreshView());
    await expect(page.locator('#detailNote')).toHaveValue('A medio escribir');
});

test('relecturas: volver a leer, terminar otra vez y apuntar una pasada', async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => openDetail('w3')); // terminado
    const sec = page.locator('#detailPanel details[data-key="rereads"]');
    await sec.locator('summary').click();
    await sec.locator('[data-act="reread-start"]').click();
    expect(await page.evaluate(() => [getWorkById('w3').status, getWorkById('w3').progress])).toEqual(['leyendo', 0]);
    await page.evaluate(() => closeDetail());
    await goTo(page, 'books');
    await expect(page.locator('#booksGrid .card', { hasText: 'Tres Cuerpos' })).toContainText('🔁 2ª vez');

    // Al llegar a la última página se apunta la 2ª vez
    const before = await page.evaluate(() => (getWorkById('w3').rereads || []).length);
    await page.evaluate(() => { getWorkById('w3').progress = 511; saveData(); changeProgress('w3', 1); });
    const w = await page.evaluate(() => getWorkById('w3'));
    expect([w.status, w.rereading, w.rereads.length]).toEqual(['terminado', false, before + 1]);
    expect(w.endDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    await expect(page.locator('#booksGrid .card', { hasText: 'Tres Cuerpos' })).toContainText('🔁 ×');

    await page.evaluate(() => openDetail('w3'));
    await page.locator('#detailPanel [data-act="reread-log"]').click();
    await page.fill('#rereadDate', '2026-09-01');
    await page.selectOption('#rereadRating', '4.5');
    await page.click('[data-act="reread-save"]');
    await expect(page.locator('#detailPanel .reread-list li')).toHaveCount(before + 3);
    expect((await stored(page)).works.find(x => x.id === 'w3').rereads.map(r => r.date)).toContain('2026-09-01');
});
