/*
 * Mi Biblioteca · profilekit.js
 * Pasa una copia de seguridad de "Mi Mundo" (con series, anime, manhwas…) a esta app, que solo trae libros.
 * Función pura: no toca el DOM ni el estado de la app.
 */
'use strict';
const PROFILE_TYPES = ['book'];
const PROFILE_PERSON_TYPES = ['author'];

/** Deja solo lo que sirve para libros: libros del tipo permitido, autores, colecciones y notas de esas libros. */
function profileData(data, types = PROFILE_TYPES) {
    const src = data && typeof data === 'object' ? data : {};
    const all = k => [...(Array.isArray(src[k]) ? src[k] : []), ...(src.trash && Array.isArray(src.trash[k]) ? src.trash[k] : [])];
    const works = all('works').filter(w => w && w.id && types.includes(w.type));
    const keep = new Set(works.map(w => w.id));
    const linked = new Set(works.flatMap(w => [...(w.personIds || []), ...(w.authorIds || [])]));
    const persons = all('persons').filter(p => p && p.id && (PROFILE_PERSON_TYPES.includes(p.type) || linked.has(p.id)));
    const collections = all('collections').filter(Boolean).map(c => ({ ...c, items: (c.items || []).filter(id => keep.has(id)) }));
    const notes = all('notes').filter(n => n && (!n.workId || keep.has(n.workId)));
    const dropped = (Array.isArray(src.works) ? src.works : []).filter(w => w && w.id && !types.includes(w.type)).length;
    return { data: { ...src, works, persons, couples: [], collections, notes, trash: { works: [], persons: [], couples: [], collections: [], notes: [] } }, dropped };
}
if (typeof module !== 'undefined') module.exports = { profileData, PROFILE_TYPES, PROFILE_PERSON_TYPES };
