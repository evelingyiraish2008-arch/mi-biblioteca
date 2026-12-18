/*
 * Mi Biblioteca · readingkit.js
 * Estantes y diario de lecturas. Funciones puras (sin DOM): reciben libros y colecciones y devuelven datos listos para pintar.
 */
'use strict';
const SHELF_DEFS = [
    { id: 'reading', icon: '📖', label: 'Leyendo ahora', test: w => w.status === 'leyendo' },
    { id: 'planned', icon: '🔖', label: 'Por leer', test: w => w.status === 'quiero leer' },
    { id: 'done', icon: '✅', label: 'Leídos', test: w => w.status === 'terminado' },
    { id: 'reread', icon: '🔁', label: 'Para releer', test: w => w.status === 'para releer' || !!w.rereading },
    { id: 'favs', icon: '❤️', label: 'Favoritos', test: w => !!w.favorite },
    { id: 'dropped', icon: '🥀', label: 'Abandonados', test: w => w.status === 'abandonado' }
];
const RK_MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const rkDay = d => (d && /^\d{4}-\d{2}-\d{2}/.test(String(d)) ? String(d).slice(0, 10) : '');
const rkMs = d => Date.parse(rkDay(d) + 'T00:00:00Z');

/** Estantes automáticos (por estado) y los tuyos (colecciones). Los automáticos vacíos no se enseñan, salvo "Por leer". */
function shelvesOf(works, collections = []) {
    const live = works.filter(w => !w.trashedAt);
    const auto = SHELF_DEFS.map(def => ({ id: def.id, icon: def.icon, label: def.label, auto: true, works: live.filter(def.test) }))
        .filter(s => s.works.length || s.id === 'planned');
    const byId = new Map(live.map(w => [w.id, w]));
    const own = collections.filter(c => c && !c.trashedAt && !c.smart).map(c => ({
        id: c.id, icon: c.emoji || '🗂️', label: c.name, auto: false,
        works: (c.items || []).map(id => byId.get(id)).filter(Boolean)
    }));
    return [...auto, ...own];
}

/** Una entrada por lectura: la actual, la primera y cada relectura. */
function readEntries(works) {
    const out = [];
    works.filter(w => !w.trashedAt).forEach(w => {
        const base = { workId: w.id, title: w.title, author: w.author || '', pages: Number(w.pages) || 0 };
        if (w.status === 'leyendo') out.push({ ...base, kind: 'current', start: rkDay(w.startDate), end: '', rating: 0 });
        else if (w.status === 'terminado' || w.status === 'para releer') out.push({ ...base, kind: 'first', start: rkDay(w.startDate), end: rkDay(w.endDate), rating: Number(w.rating) || 0 });
        (w.rereads || []).forEach((r, i) => out.push({ ...base, kind: 'reread', n: i + 2, start: '', end: rkDay(r.date), rating: Number(r.rating) || 0, note: r.note || '' }));
        if (w.rereading) out.push({ ...base, kind: 'current', n: (w.rereads || []).length + 2, start: '', end: '', rating: 0 });
    });
    out.forEach(e => {
        e.days = e.start && e.end && rkMs(e.end) >= rkMs(e.start) ? Math.round((rkMs(e.end) - rkMs(e.start)) / 86400000) + 1 : 0;
        e.pagesPerDay = e.days && e.pages ? Math.round(e.pages / e.days) : 0;
    });
    return out;
}

/** Agrupa: primero lo que se lee ahora, luego cada mes (más reciente primero) y al final lo que no tiene fecha. */
function groupReadEntries(entries) {
    const groups = new Map();
    const add = (key, label, e) => { if (!groups.has(key)) groups.set(key, { key, label, entries: [] }); groups.get(key).entries.push(e); };
    entries.forEach(e => {
        if (e.kind === 'current') add('now', 'Leyendo ahora', e);
        else if (e.end) add(e.end.slice(0, 7), `${RK_MONTHS[Number(e.end.slice(5, 7)) - 1]} ${e.end.slice(0, 4)}`, e);
        else add('nodate', 'Sin fecha', e);
    });
    const rank = k => (k === 'now' ? 0 : k === 'nodate' ? 2 : 1);
    return [...groups.values()]
        .sort((a, b) => rank(a.key) - rank(b.key) || b.key.localeCompare(a.key))
        .map(g => ({ ...g, entries: g.entries.sort((a, b) => b.end.localeCompare(a.end)), books: g.entries.length, pages: g.entries.reduce((s, e) => s + (e.kind === 'current' ? 0 : e.pages), 0) }));
}

/** Resumen de un año (por fecha de fin): libros, páginas, días medios, nota media, el más rápido y el más largo. */
function readingYear(entries, year) {
    const mine = entries.filter(e => e.kind !== 'current' && e.end.startsWith(String(year)));
    const timed = mine.filter(e => e.days);
    const rated = mine.filter(e => e.rating);
    const longest = mine.reduce((m, e) => (e.pages > (m ? m.pages : 0) ? e : m), null);
    const fastest = timed.reduce((m, e) => (!m || e.days < m.days ? e : m), null);
    return {
        books: mine.length, pages: mine.reduce((s, e) => s + e.pages, 0),
        avgDays: timed.length ? Math.round(timed.reduce((s, e) => s + e.days, 0) / timed.length) : 0,
        avgRating: rated.length ? Math.round(rated.reduce((s, e) => s + e.rating, 0) / rated.length * 10) / 10 : 0,
        longest, fastest
    };
}
/** Años con lecturas terminadas, del más reciente al más antiguo. */
function readingYears(entries) {
    return [...new Set(entries.filter(e => e.kind !== 'current' && e.end).map(e => Number(e.end.slice(0, 4))))].sort((a, b) => b - a);
}

if (typeof module !== 'undefined') module.exports = { SHELF_DEFS, shelvesOf, readEntries, groupReadEntries, readingYear, readingYears };
