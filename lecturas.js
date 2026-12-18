/*
 * Mi Biblioteca · lecturas.js
 * Páginas "Estantes" (filas de portadas sobre una balda) y "Lecturas" (diario por meses con resumen del año).
 * La lógica está en readingkit.js; aquí solo se pinta.
 */
'use strict';
let readingsYear = 0; // 0 = el año actual

function shelfBook(w) {
    const p = getProgress(w);
    return `<button class="bshelf-book" data-open="${esc(w.id)}" title="${esc(w.title)}${w.author ? ' · ' + esc(w.author) : ''}">
        ${img(w.image, w.type, w.title)}
        ${w.status === 'leyendo' && p > 0 ? `<span class="bshelf-progress"><span style="width:${p}%"></span></span>` : ''}
        ${w.saga && Number(w.sagaNumber) ? `<span class="bshelf-no">#${esc(w.sagaNumber)}</span>` : ''}
    </button>`;
}
function renderShelves() {
    const shelves = shelvesOf(appData.works, appData.collections);
    $('shelvesBody').innerHTML = shelves.map(s => `
        <section class="bshelf" data-shelf="${esc(s.id)}">
            <div class="bshelf-head">
                <h3 class="section-title">${esc(s.icon)} ${esc(s.label)} <span class="muted">${s.works.length}</span></h3>
                ${s.auto ? '' : `<button class="btn btn-secondary btn-sm" data-act="coll-edit" data-id="${esc(s.id)}">✎ Editar</button>`}
            </div>
            <div class="bshelf-row">${s.works.length ? s.works.map(shelfBook).join('') : `<p class="bshelf-empty muted">${s.id === 'planned' ? 'Aquí irán los libros que quieres leer.' : 'Estante vacío. Agrega libros desde su ficha con 🗂️.'}</p>`}</div>
            <div class="bshelf-plank" aria-hidden="true"></div>
        </section>`).join('');
}

const readKindLabel = e => (e.kind === 'reread' ? `🔁 ${e.n}ª vez` : e.kind === 'current' ? (e.n ? `🔁 ${e.n}ª vez · leyendo` : '📖 Leyendo') : '✓ Leído');
function readingRow(e) {
    const w = getWorkById(e.workId);
    const bits = [e.author, e.start && e.end ? `${fmtDate(e.start)} → ${fmtDate(e.end)}` : e.end ? fmtDate(e.end) : e.start ? `desde ${fmtDate(e.start)}` : '',
        e.days ? `${e.days} ${e.days === 1 ? 'día' : 'días'}` : '', e.pagesPerDay ? `${e.pagesPerDay} págs/día` : '', e.pages ? `${e.pages} págs` : ''].filter(Boolean);
    return `<button class="read-row" data-open="${esc(e.workId)}">
        <span class="read-cover">${w ? img(w.image, w.type, w.title) : ''}</span>
        <span class="read-main"><b>${esc(e.title)}</b><small>${esc(bits.join(' · '))}</small>${e.note ? `<small class="read-note">“${esc(e.note)}”</small>` : ''}</span>
        <span class="read-side"><span class="pill">${esc(readKindLabel(e))}</span>${e.rating ? `<span class="read-stars">${getStars(e.rating)}</span>` : ''}</span>
    </button>`;
}
function renderReadings() {
    const entries = readEntries(appData.works);
    const years = readingYears(entries);
    const thisYear = new Date().getFullYear();
    const year = readingsYear || thisYear;
    const opts = [...new Set([thisYear, ...years])].sort((a, b) => b - a);
    const y = readingYear(entries, year);
    const goal = Number(appData.settings.yearGoal) || 0;
    const stat = (v, l) => `<div class="read-stat"><b>${v}</b><small>${l}</small></div>`;
    $('readingsSummary').innerHTML = `
        <div class="section-header"><h3 class="section-title">📅 ${year}</h3>
            <select class="filter-select" id="readingsYearSel" aria-label="Año">${opts.map(o => `<option value="${o}" ${o === year ? 'selected' : ''}>${o}</option>`).join('')}</select></div>
        <div class="read-stats">
            ${stat(goal && year === thisYear ? `${y.books} / ${goal}` : y.books, y.books === 1 ? 'lectura' : 'lecturas')}
            ${stat(y.pages.toLocaleString(APP_LOCALE), 'páginas')}
            ${stat(y.avgDays ? y.avgDays + ' días' : '–', 'por libro (media)')}
            ${stat(y.avgRating ? '★ ' + y.avgRating : '–', 'nota media')}
        </div>
        ${y.longest || y.fastest ? `<p class="muted read-extremes">${y.longest ? `📚 El más largo: <b>${esc(y.longest.title)}</b> (${y.longest.pages} págs). ` : ''}${y.fastest ? `⚡ El más rápido: <b>${esc(y.fastest.title)}</b> (${y.fastest.days} ${y.fastest.days === 1 ? 'día' : 'días'}).` : ''}</p>` : ''}`;
    const groups = groupReadEntries(entries);
    $('readingsLog').innerHTML = groups.length ? groups.map(g => `
        <section class="read-group">
            <div class="section-header"><h3 class="section-title">${esc(g.label)} <span class="muted">${g.books}${g.pages ? ' · ' + g.pages.toLocaleString(APP_LOCALE) + ' págs' : ''}</span></h3></div>
            ${g.entries.map(readingRow).join('')}
        </section>`).join('') : emptyState('📅', 'Aún no hay lecturas', 'Cuando empieces o termines un libro, aparecerá aquí con sus fechas.', 'book');
    const sel = $('readingsYearSel');
    if (sel) sel.addEventListener('change', () => { readingsYear = Number(sel.value) || 0; renderReadings(); });
}
