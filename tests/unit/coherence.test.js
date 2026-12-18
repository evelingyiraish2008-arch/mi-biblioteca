'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
Object.assign(global, require('../../utils.js'));
Object.assign(global, require('../../history.js'));
Object.assign(global, require('../../peoplekit.js'));
const c = require('../../coherence.js');

describe('etiquetas', () => {
    const works = () => [
        { id: '1', tags: 'BL, Drama', updatedAt: 50 },
        { id: '2', tags: 'bl, fantasia', createdAt: 80 },
        { id: '3', tags: 'Fantasía, drama' }
    ];
    it('tagStats cuenta sin distinguir mayúsculas y recuerda el último uso', () => {
        const s = c.tagStats(works());
        assert.deepEqual(s.map(t => [t.label, t.count]), [['BL', 2], ['Drama', 2], ['fantasia', 1], ['Fantasía', 1]]);
        assert.equal(s.find(t => t.key === 'bl').lastUsed, 80);
    });
    it('renombrar une con la existente sin duplicar', () => {
        const w = works();
        const changed = c.renameTag(w, 'fantasia', 'Fantasía');
        assert.equal(changed.length, 1);
        assert.equal(w[1].tags, 'bl, Fantasía');
        c.renameTag(w, 'drama', 'Fantasía');
        assert.equal(w[2].tags, 'Fantasía'); // ya la tenía: no se repite
    });
    it('quitar una etiqueta de todas los libros', () => {
        const w = works();
        assert.equal(c.removeTag(w, 'bl').length, 2);
        assert.equal(w[0].tags, 'Drama');
    });
    it('¿quisiste decir…?', () => {
        assert.deepEqual(c.suggestTagFixes('fantsía, BL, nuevo', ['Fantasía', 'BL']).map(x => [x.typed, x.suggestion]), [['fantsía', 'Fantasía']]);
    });
    it('sugiere etiquetas de libros del mismo autor', () => {
        const all = [{ id: 'a', type: 'book', author: 'Liu Cixin', tags: 'ciencia ficción, china' }, { id: 'b', type: 'book', author: 'Otro', tags: 'romance' }];
        assert.deepEqual(c.suggestTagsFor({ id: 'n', type: 'book', author: 'liu cixin', tags: 'china' }, all), ['ciencia ficción']);
    });
});

describe('notas y re-visionados', () => {
    it('reseñas: media de los criterios valorados', () => {
        assert.equal(c.reviewAverage({ historia: 5, personajes: 4, final: 0 }), 4.5);
        assert.equal(c.reviewAverage(undefined), 0);
    });
    it('notas de un libro: fijadas primero y luego las más nuevas; filtro por tipo', () => {
        const notes = [{ id: 'a', workId: 'w', createdAt: 1 }, { id: 'b', workId: 'w', createdAt: 3, type: 'teoria' }, { id: 'c', workId: 'w', createdAt: 2, pinned: true }, { id: 'd', workId: 'x', createdAt: 9 }];
        assert.deepEqual(c.notesOfWork(notes, 'w').map(n => n.id), ['c', 'b', 'a']);
        assert.deepEqual(c.notesOfWork(notes, 'w', 'teoria').map(n => n.id), ['b']);
        assert.deepEqual(c.notesOfWork(notes, 'w', 'comentario').map(n => n.id), ['c', 'a']); // sin tipo = comentario
    });
    it('relecturas: insignia, veces terminada y más repetidas', () => {
        const w = { title: 'A', status: 'terminado' };
        assert.equal(c.rereadBadge(w), '');
        w.rereading = true;
        assert.equal(c.rereadBadge(w), '🔁 2ª vez');
        c.addReread(w, { date: '2026-10-01', rating: 5 });
        assert.equal(w.rereading, false);
        assert.equal(c.rereadBadge(w), '🔁 ×2');
        assert.equal(c.timesCompleted(w), 2);
        assert.deepEqual(c.mostRevisited([w, { title: 'B' }]).map(x => x.times), [2]);
    });
});

describe('filtro por país', () => {
    const works = [
        { id: '1', title: 'A', country: 'Corea del Sur' }, { id: '2', title: 'B', country: 'Korea' }, { id: '3', title: 'C', country: 'Tailandia, Corea del Sur' },
        { id: '4', title: 'D', country: 'Japón' }, { id: '5', title: 'E' }
    ];
    it('agrupa escrituras distintas del mismo país y cuenta', () => {
        const o = countryOptions(works);
        assert.deepEqual(o.map(x => [x.key, x.label, x.count]), [['corea del sur', 'Corea del Sur', 3], ['japon', 'Japón', 1], ['tailandia', 'Tailandia', 1]]);
        assert.equal(countryFlag('Korea'), '🇰🇷');
        assert.equal(countryFlag('Atlántida'), '');
    });
    it('filtra por país (también si el libro tiene varios)', () => {
        assert.deepEqual(filterWorks(works, { country: 'corea del sur' }).map(w => w.id), ['1', '2', '3']);
        assert.deepEqual(filterWorks(works, { country: 'tailandia' }).map(w => w.id), ['3']);
        assert.equal(filterWorks(works, { country: 'all' }).length, 5);
    });
});

describe('fechas de la ficha', () => {
    it('días entre fechas, cuándo salió y mi recorrido', () => {
        assert.equal(c.isoDaysBetween('2026-08-01', '2026-08-20'), 19);
        assert.equal(c.isoDaysBetween('2026-08-01', '2026-08-01'), 0);
        assert.equal(c.isoDaysBetween('2026-08-20', '2026-08-01'), null); // al revés
        assert.equal(c.isoDaysBetween('', '2026-08-01'), null);
        assert.deepEqual(c.airedSpan({ firstAired: '2023-01-06', lastAired: '2023-03-24' }), { from: '2023-01-06', to: '2023-03-24', days: 77, weeks: 11, ongoing: false });
        assert.equal(c.airedSpan({ firstAired: '2023-01-06', airStatus: 'En emisión' }).ongoing, true);
        assert.equal(c.airedSpan({ firstAired: '2023-01-06', airStatus: 'Finalizada' }).ongoing, false);
        assert.equal(c.airedSpan({}), null);
        assert.deepEqual(c.myRun({ startDate: '2026-08-01', endDate: '2026-08-20', rereads: [{ date: '2027-01-01' }] }), { start: '2026-08-01', end: '2026-08-20', days: 19, rereads: 1, rereading: false });
        assert.equal(c.myRun({}), null);
        assert.equal(c.myRun({ startDate: '2026-08-01' }).days, null);
    });
});
describe('estado Para rever / releer', () => {
    it('cuenta como terminada para las estadísticas, pero no como pendiente', () => {
        const u = require('../../utils.js');
        assert.deepEqual(['terminado', 'para rever', 'para releer', 'viendo', 'quiero ver'].map(s => u.isDone({ status: s })), [true, true, true, false, false]);
        assert.equal(u.isPlanned({ status: 'para rever' }), false);
        assert.equal(u.isActive({ status: 'para rever' }), false);
        assert.equal(u.isRewatchWish({ status: 'para releer' }), true);
        assert.equal(u.statusClass('para rever'), 'st-rewatch');
        assert.equal(u.getStatusLabel('para releer'), 'Para releer');
        assert.deepEqual(u.STATUS_BY_TYPE.series, ['viendo', 'terminado', 'para rever', 'quiero ver', 'abandonado']);
        assert.deepEqual(u.STATUS_BY_TYPE.book, ['leyendo', 'terminado', 'para releer', 'quiero leer', 'abandonado']);
        assert.deepEqual([u.plannedStatusOf('book'), u.plannedStatusOf('manhwa'), u.plannedStatusOf('anime'), u.plannedStatusOf('series')], ['quiero leer', 'quiero leer', 'quiero ver', 'quiero ver']);
        assert.equal(u.getProgress({ type: 'series', status: 'para rever' }), 100); // sin total: terminada = 100 %
        assert.equal(c.timesCompleted({ status: 'para rever', rereads: [{ date: 'x' }] }), 2);
    });
});
