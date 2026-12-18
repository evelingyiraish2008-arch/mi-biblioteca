/*
 * Mi Biblioteca · recientes.js
 * Búsquedas recientes e ideas al tocar el buscador global sin escribir. Se carga antes que app.js.
 */
'use strict';

const RECENT_KEY = 'mi_biblioteca_busquedas';
function loadRecentSearches() { try { return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]').filter(x => typeof x === 'string'); } catch (e) { return []; } }
function rememberSearch(q) {
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(pushRecentSearch(loadRecentSearches(), q))); } catch (e) { /* sin almacenamiento: no pasa nada */ }
}
const SEARCH_IDEAS = [['⭐', 'nota>=4'], ['📖', 'estado:leyendo'], ['🔖', 'estado:pendiente'], ['📚', 'formato:ebook'], ['💖', 'bl nota>=4']];
/** Lo que se ve al tocar el buscador sin escribir: recientes e ideas. */
function searchHomeHtml() {
    const recent = loadRecentSearches();
    return `<div class="search-home">
        ${recent.length ? `<div class="detail-section-title">Recientes <button type="button" class="link-btn" data-act="search-recent-clear">Borrar</button></div>
            <div class="tag-list">${recent.map(q => `<button type="button" class="chip chip-muted" data-act="search-recent" data-id="${esc(q)}">🕘 ${esc(q)}</button>`).join('')}</div>` : ''}
        <div class="detail-section-title">Prueba con</div>
        <div class="tag-list">${SEARCH_IDEAS.map(([i, q]) => `<button type="button" class="chip" data-act="search-recent" data-id="${esc(q)}">${i} ${esc(q)}</button>`).join('')}</div></div>`;
}
FEATURE_ACTIONS['search-recent'] = q => { const i = $('globalSearch'); i.value = q; i.focus(); runGlobalSearch(); };
FEATURE_ACTIONS['search-recent-clear'] = () => { try { localStorage.removeItem(RECENT_KEY); } catch (e) { /* nada */ } $('globalSearchResults').innerHTML = searchHomeHtml(); };
document.addEventListener('focusin', e => {
    if (e.target.id !== 'globalSearch' || norm(e.target.value).length >= 2) return;
    $('globalSearchResults').innerHTML = searchHomeHtml();
    $('globalSearchResults').classList.add('active');
});
