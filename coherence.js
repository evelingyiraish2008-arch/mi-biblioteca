/*
 * Mi Biblioteca · coherence.js
 * Etiquetas, parejas vinculadas, temporadas, notas con tipos y re-visionados.
 * Funciones puras (sin DOM). Dependen de utils.js y history.js (titleSimilarity).
 */
'use strict';

// ============================================================
// ETIQUETAS
// ============================================================
const tagKey = t => String(t || '').trim().toLowerCase();

/** Estadísticas de cada etiqueta: cuántas libros la usan y cuándo se usó por última vez. */
function tagStats(works) {
    const map = new Map();
    works.forEach(w => {
        const when = Math.max(Number(w.updatedAt) || 0, Number(w.createdAt) || 0);
        splitList(w.tags).forEach(t => {
            const k = tagKey(t);
            const cur = map.get(k) || { key: k, label: t, count: 0, lastUsed: 0 };
            cur.count++;
            cur.lastUsed = Math.max(cur.lastUsed, when);
            map.set(k, cur);
        });
    });
    return [...map.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'es'));
}
/** Une etiquetas repetidas (sin distinguir mayúsculas) manteniendo la primera. */
function dedupeTags(list) {
    const seen = new Set();
    return list.filter(t => { const k = tagKey(t); if (!k || seen.has(k)) return false; seen.add(k); return true; });
}
/** Cambia el nombre de una etiqueta en todas los libros (si "to" ya existe, se fusionan). Devuelve los libros cambiadas. */
function renameTag(works, from, to) {
    const k = tagKey(from), label = String(to || '').trim();
    if (!k || !label) return [];
    const changed = [];
    works.forEach(w => {
        const tags = splitList(w.tags);
        if (!tags.some(t => tagKey(t) === k)) return;
        w.tags = dedupeTags(tags.map(t => (tagKey(t) === k ? label : t))).join(', ');
        changed.push(w);
    });
    return changed;
}
/** Quita una etiqueta de todas los libros. Devuelve los libros cambiadas. */
function removeTag(works, tag) {
    const k = tagKey(tag);
    const changed = [];
    works.forEach(w => {
        const tags = splitList(w.tags);
        if (!tags.some(t => tagKey(t) === k)) return;
        w.tags = tags.filter(t => tagKey(t) !== k).join(', ');
        changed.push(w);
    });
    return changed;
}
/** "¿Quisiste decir…?": para cada etiqueta escrita que no existe, la existente más parecida. */
function suggestTagFixes(input, known, { min = 0.75 } = {}) {
    const knownKeys = new Map(known.map(t => [tagKey(t), t]));
    return splitList(input).map(typed => {
        if (knownKeys.has(tagKey(typed))) return null;
        let best = null;
        knownKeys.forEach(label => {
            const score = titleSimilarity(typed, label);
            if (score >= min && (!best || score > best.score)) best = { typed, suggestion: label, score };
        });
        return best;
    }).filter(Boolean);
}
/** Etiquetas que llevan libros parecidas (mismo autor/estudio, tipo, título parecido) y esta todavía no tiene. */
function suggestTagsFor(work, works, limit = 6) {
    const own = new Set(splitList(work.tags).map(tagKey));
    const scores = new Map();
    const people = f => splitList(work[f]).map(norm);
    works.forEach(o => {
        if (o.id === work.id) return;
        let weight = 0;
        if (o.type === work.type) weight += 0.5;
        if (work.bl && o.bl) weight += 0.5;
        ['author', 'studio', 'actors'].forEach(f => { if (splitList(o[f]).some(x => people(f).includes(norm(x)))) weight += 2; });
        if (work.title && titleSimilarity(work.title, o.title) >= 0.6) weight += 2;
        if (weight < 1) return;
        splitList(o.tags).forEach(t => {
            const k = tagKey(t);
            if (own.has(k)) return;
            const cur = scores.get(k) || { label: t, score: 0 };
            cur.score += weight;
            scores.set(k, cur);
        });
    });
    return [...scores.values()].sort((a, b) => b.score - a.score).slice(0, limit).map(x => x.label);
}



// ============================================================
// NOTAS CON TIPOS Y RESEÑAS
// ============================================================
const NOTE_TYPES = {
    comentario: { icon: '💬', label: 'Comentario' },
    resena: { icon: '⭐', label: 'Reseña' },
    teoria: { icon: '🔮', label: 'Teoría' },
    cita: { icon: '❝', label: 'Cita' },
    recordatorio: { icon: '⏰', label: 'Recordatorio' }
};
const REVIEW_CRITERIA = [['historia', 'Historia'], ['personajes', 'Personajes'], ['arte', 'Arte / animación'], ['musica', 'Banda sonora'], ['final', 'Final']];
const noteType = n => (NOTE_TYPES[n.type] ? n.type : 'comentario');
function reviewAverage(scores) {
    const vals = REVIEW_CRITERIA.map(([k]) => Number((scores || {})[k]) || 0).filter(v => v > 0);
    return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
}
/** Notas de un libro: primero las fijadas, luego de la más nueva a la más antigua. */
function notesOfWork(notes, workId, type = 'all') {
    return notes.filter(n => n.workId === workId && (type === 'all' || noteType(n) === type))
        .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
}
const wordCount = text => (String(text || '').trim().match(/\S+/g) || []).length;

// ============================================================
// RE-VISIONADOS / RELECTURAS
// ============================================================
/** Veces que se ha terminado (la primera + las repeticiones). */
function timesCompleted(w) {
    return (isDone(w) || (w.rereads || []).length ? 1 : 0) + (w.rereads || []).length;
}
/** Etiqueta para la tarjeta: "🔁 2ª vez" mientras se repite, "🔁 ×3" si ya se terminó varias veces. */
function rereadBadge(w) {
    const n = (w.rereads || []).length;
    if (w.rereading) return `🔁 ${n + 2}ª vez`;
    if (n) return `🔁 ×${n + 1}`;
    return '';
}
/** Apunta que se ha terminado otra vez. */
function addReread(w, { date, rating = 0, note = '' } = {}) {
    w.rereads = [...(w.rereads || []), { date, rating: Number(rating) || 0, ...(note ? { note } : {}) }];
    w.rereading = false;
    return w;
}
/** Libros más repetidas: [{ work, times }]. */
function mostRevisited(works, limit = 5) {
    return works.filter(w => (w.rereads || []).length)
        .map(w => ({ work: w, times: (w.rereads || []).length + 1 }))
        .sort((a, b) => b.times - a.times || String(a.work.title).localeCompare(String(b.work.title), 'es'))
        .slice(0, limit);
}

// ============================================================
// FECHAS: cuándo salió y mi recorrido
// ============================================================
const isoDayNumber = iso => { const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400000 : NaN; };
/** Días entre dos fechas ISO (0 si es el mismo día); null si falta alguna o están al revés. */
function isoDaysBetween(a, b) {
    const d = isoDayNumber(b) - isoDayNumber(a);
    return Number.isFinite(d) && d >= 0 ? Math.round(d) : null;
}
/** Cuándo salió: primer y último episodio. `ongoing` si sigue emitiéndose (sin último episodio). */
function airedSpan(w) {
    const from = w.firstAired || '', to = w.lastAired || '';
    if (!from && !to) return null;
    const days = isoDaysBetween(from, to);
    return { from, to, days, weeks: days === null ? null : Math.max(1, Math.round(days / 7)), ongoing: !!from && !to && (w.airStatus === 'En emisión' || w.airStatus === 'En pausa') };
}
/** Mi recorrido: cuándo la empecé y cuándo la terminé, y cuántas veces. */
function myRun(w) {
    const start = w.startDate || '', end = w.endDate || '';
    const rereads = (w.rereads || []).length;
    if (!start && !end && !rereads) return null;
    return { start, end, days: start && end ? isoDaysBetween(start, end) : null, rereads, rereading: !!w.rereading };
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        tagKey, tagStats, dedupeTags, renameTag, removeTag, suggestTagFixes, suggestTagsFor,
        NOTE_TYPES, REVIEW_CRITERIA, noteType, reviewAverage, notesOfWork, wordCount,
        timesCompleted, rereadBadge, addReread, mostRevisited, isoDaysBetween, airedSpan, myRun
    };
}
