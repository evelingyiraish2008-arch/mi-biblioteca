'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const k = require('../../readingkit.js');

const works = [
    { id: 'a', type: 'book', title: 'A', status: 'leyendo', startDate: '2026-04-01', pages: 300 },
    { id: 'b', type: 'book', title: 'B', status: 'terminado', startDate: '2026-03-01', endDate: '2026-03-10', pages: 200, rating: 4, favorite: true, rereads: [{ date: '2026-05-02', rating: 5 }] },
    { id: 'c', type: 'book', title: 'C', status: 'terminado', endDate: '2025-12-30', pages: 500, rating: 3 },
    { id: 'd', type: 'book', title: 'D', status: 'quiero leer' },
    { id: 'e', type: 'book', title: 'E', status: 'terminado', pages: 100 },
    { id: 'x', type: 'book', title: 'Borrado', status: 'leyendo', trashedAt: 1 }
];

describe('estantes', () => {
    it('crea estantes por estado, sin vacíos, y suma los tuyos', () => {
        const s = k.shelvesOf(works, [{ id: 'c1', name: 'Mis favoritos de fantasía', items: ['b', 'zzz', 'a'] }, { id: 'c2', name: 'Inteligente', smart: true, items: [] }]);
        assert.deepEqual(s.map(x => x.id), ['reading', 'planned', 'done', 'favs', 'c1']); // sin "para releer" ni "abandonados": están vacíos
        assert.deepEqual(s.find(x => x.id === 'done').works.map(w => w.id), ['b', 'c', 'e']);
        assert.deepEqual(s.find(x => x.id === 'c1').works.map(w => w.id), ['b', 'a']); // ignora lo que ya no existe
        assert.equal(s.find(x => x.id === 'c1').auto, false);
    });
    it('"Por leer" se enseña aunque esté vacío', () => {
        assert.ok(k.shelvesOf([]).some(s => s.id === 'planned'));
    });
});

describe('diario de lecturas', () => {
    const entries = k.readEntries(works);
    it('una entrada por lectura: actual, primera y relecturas', () => {
        assert.deepEqual(entries.map(e => e.workId + ':' + e.kind), ['a:current', 'b:first', 'b:reread', 'c:first', 'e:first']);
    });
    it('calcula días y páginas por día', () => {
        const b = entries.find(e => e.workId === 'b' && e.kind === 'first');
        assert.equal(b.days, 10);
        assert.equal(b.pagesPerDay, 20);
        assert.equal(entries.find(e => e.workId === 'c').days, 0);
    });
    it('agrupa: ahora, meses de más nuevo a más viejo y sin fecha al final', () => {
        const g = k.groupReadEntries(entries);
        assert.deepEqual(g.map(x => x.key), ['now', '2026-05', '2026-03', '2025-12', 'nodate']);
        assert.equal(g[1].label, 'mayo 2026');
        assert.equal(g[2].pages, 200);
    });
    it('resume un año', () => {
        const y = k.readingYear(entries, 2026);
        assert.equal(y.books, 2); // la primera de B y su relectura
        assert.equal(y.pages, 400);
        assert.equal(y.avgDays, 10);
        assert.equal(y.avgRating, 4.5);
        assert.equal(y.fastest.workId, 'b');
        assert.deepEqual(k.readingYears(entries), [2026, 2025]);
    });
});
