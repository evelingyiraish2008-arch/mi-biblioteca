'use strict';
const { test, expect } = require('@playwright/test');
const { openApp, goTo, stored } = require('./helpers');

const seed = page => page.evaluate(() => {
    const now = Date.now();
    appData.works = [
        { id: 'q1', type: 'book', title: 'Cola Uno', status: 'quiero leer', pages: 300, sadness: 1, spicy: 1, tags: 'comedia', createdAt: now - 1000 },
        { id: 'q2', type: 'book', title: 'Cola Dos', status: 'quiero leer', pages: 400, sadness: 5, tags: 'angustia, BL', bl: true, createdAt: now - 2000 },
        { id: 'q3', type: 'book', title: 'Cola Tres', status: 'para releer', pages: 500, progress: 500, sadness: 3, spicy: 4, createdAt: now - 3000 },
        { id: 'q4', type: 'book', title: 'Cola Corto', status: 'quiero leer', pages: 60, createdAt: now - 4000 },
        { id: 'q5', type: 'book', title: 'Cola Libro', status: 'quiero leer', pages: 240, createdAt: now - 5000 },
        { id: 'v1', type: 'book', title: 'Leyendo Ahora', status: 'leyendo', pages: 100, progress: 80, createdAt: now },
        { id: 'g1', type: 'book', title: 'Me Gustó', status: 'terminado', rating: 5, bl: true, tags: 'BL, angustia', createdAt: now }
    ];
    saveData(); refreshView();
});

test('Qué ver: la cola se ordena a mano y el orden se recuerda', async ({ page }) => {
    const errors = await openApp(page);
    await seed(page);
    await goTo(page, 'queue');
    const rows = page.locator('#queueList .queue-row');
    await expect(rows).toHaveCount(5);
    await expect(rows.first()).toContainText('Cola Uno'); // lo más reciente primero
    await expect(page.locator('#queueList')).toContainText('Para releer');
    await rows.nth(2).locator('[data-act="queue-top"]').click();
    await expect(rows.first()).toContainText('Cola Tres');
    await rows.first().locator('[data-act="queue-down"]').click();
    await expect(rows.nth(1)).toContainText('Cola Tres');
    await rows.nth(1).locator('[data-act="queue-up"]').click();
    await expect(rows.first()).toContainText('Cola Tres');
    await expect(rows.first().locator('[data-act="queue-up"]')).toBeDisabled();
    await expect(rows.last().locator('[data-act="queue-down"]')).toBeDisabled();
    const saved = (await stored(page)).works.filter(w => w.queuePos !== undefined).sort((a, b) => a.queuePos - b.queuePos).map(w => w.id);
    expect(saved).toEqual(['q3', 'q1', 'q2', 'q4', 'q5']);
    await page.reload();
    await goTo(page, 'queue');
    await expect(page.locator('#queueList .queue-row').first()).toContainText('Cola Tres');
    expect(errors).toEqual([]);
});

test('Qué ver: Sorpréndeme respeta el ánimo, el tipo y BL, y Empezar la pone en curso', async ({ page }) => {
    const errors = await openApp(page);
    await seed(page);
    await goTo(page, 'queue');
    await page.selectOption('#queueMood', 'llorar');
    await page.click('[data-act="surprise"]');
    await expect(page.locator('.queue-pick')).toContainText('Cola Dos');
    await page.selectOption('#queueMood', 'picante');
    await page.click('[data-act="surprise"]');
    await expect(page.locator('.queue-pick')).toContainText('Cola Tres');
    await page.selectOption('#queueMood', 'corto');
    await page.selectOption('#queueType', 'book');
    await page.click('[data-act="surprise"]');
    await expect(page.locator('.queue-pick')).toContainText('Cola Corto');
    await page.selectOption('#queueMood', 'cualquiera');
    await page.selectOption('#queueType', 'all');
    await page.check('#queueBl');
    await page.click('[data-act="surprise"]');
    await expect(page.locator('.queue-pick')).toContainText('Cola Dos');
    await page.click('.queue-pick [data-act="sugg-start"]');
    expect((await stored(page)).works.find(w => w.id === 'q2').status).toBe('leyendo');
    expect(errors).toEqual([]);
});

test('Qué ver: Maratón dice qué cabe en tus horas y las parecidas explican el porqué', async ({ page }) => {
    const errors = await openApp(page);
    await seed(page);
    await goTo(page, 'queue');
    await expect(page.locator('#marathonBody')).toContainText('Leyendo Ahora');
    await expect(page.locator('#marathonBody')).toContainText('20 págs'); // 80/100 leídas y quedan 20: ¡la terminas!
    await expect(page.locator('#marathonBody')).toContainText('¡la terminas!');
    await expect(page.locator('#marathonBody')).toContainText('Cola Corto'); // 1 h 12 min cabe en 3 h
    await expect(page.locator('#marathonBody')).not.toContainText('Cola Uno'); // 6 h no cabe en 3 h
    await page.fill('#marathonHours', '7');
    await expect(page.locator('#marathonBody')).toContainText('Cola Uno');
    await page.fill('#marathonHours', '0.01');
    await expect(page.locator('#marathonBody')).toContainText('no cabe nada entero');
    await expect(page.locator('#queueSimilar')).toContainText('Cola Dos');
    await expect(page.locator('#queueSimilar')).toContainText('Porque te gustó Me Gustó');
    expect(errors).toEqual([]);
});

test('Qué ver: atajo G Q, vacía muestra ayuda y sale en el menú', async ({ page }) => {
    const errors = await openApp(page);
    await expect(page.locator('.sidebar [data-nav="queue"]')).toBeVisible();
    await page.evaluate(() => { appData.works = []; saveData(); refreshView(); });
    await page.keyboard.press('g');
    await page.keyboard.press('q');
    await expect(page.locator('#page-queue')).toHaveClass(/active/);
    await expect(page.locator('#queueList')).toContainText('Tu cola está vacía');
    await expect(page.locator('#queueSurprise')).toBeVisible();
    await page.click('[data-act="surprise"]');
    await expect(page.locator('#queueSurprise')).toContainText('nada en la cola que encaje');
    expect(errors).toEqual([]);
});
