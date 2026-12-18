/*
 * Mi Biblioteca · metadata.js
 * Busca datos y portadas de una obra por su título en servicios públicos y gratuitos:
 *   Libros  → Open Library y Google Books
 *   Series  → TVmaze (y TMDB si pones tu clave gratuita en Personalizar)
 *   Películas → TMDB (con clave) o iTunes
 *   Anime   → AniList y Jikan (MyAnimeList)
 *   Manhwa  → AniList (manga coreano)
 * Todo se normaliza al mismo formato. Las funciones de lectura son puras para poder probarlas.
 */
'use strict';

const META_TIMEOUT = 9000;
const COUNTRY_ES = {
    JP: 'Japón', KR: 'Corea del Sur', CN: 'China', TW: 'Taiwán', TH: 'Tailandia', US: 'Estados Unidos', GB: 'Reino Unido',
    ES: 'España', MX: 'México', PH: 'Filipinas', AR: 'Argentina', FR: 'Francia', DE: 'Alemania', IT: 'Italia', IN: 'India', VN: 'Vietnam',
    Japan: 'Japón', 'Korea, Republic of': 'Corea del Sur', 'South Korea': 'Corea del Sur', Korea: 'Corea del Sur', China: 'China', Taiwan: 'Taiwán',
    Thailand: 'Tailandia', 'United States': 'Estados Unidos', 'United Kingdom': 'Reino Unido', Spain: 'España', Mexico: 'México', Philippines: 'Filipinas'
};
const GENRE_ES = {
    action: 'acción', adventure: 'aventura', comedy: 'comedia', drama: 'drama', fantasy: 'fantasía', romance: 'romance', horror: 'terror',
    mystery: 'misterio', 'sci-fi': 'ciencia ficción', 'science-fiction': 'ciencia ficción', 'science fiction': 'ciencia ficción',
    'slice of life': 'recuentos de la vida', sports: 'deportes', supernatural: 'sobrenatural', thriller: 'suspense', psychological: 'psicológico',
    music: 'música', historical: 'histórico', history: 'histórico', school: 'escolar', mecha: 'mecha', crime: 'crimen', family: 'familiar',
    'boys love': 'BL', 'boys\' love': 'BL', 'shounen ai': 'BL', yaoi: 'BL', 'shonen-ai': 'BL', bl: 'BL', 'gay romance': 'BL', medical: 'médico',
    war: 'bélico', western: 'western', anime: 'anime', 'young adult fiction': 'juvenil', fiction: 'ficción', 'legal': 'legal', ecchi: 'ecchi',
    'mahou shoujo': 'magical girl', shounen: 'shonen', shoujo: 'shojo', seinen: 'seinen', josei: 'josei', isekai: 'isekai', 'martial arts': 'artes marciales'
};
// tagkit.js (si está cargado) conoce muchas más etiquetas: tropos, tono, ambientación…
const translateGenre = g => GENRE_ES[String(g).trim().toLowerCase()] || (typeof translateTagName === 'function' ? translateTagName(g) : String(g).trim().toLowerCase());
const stripHtml = s => String(s || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\n{3,}/g, '\n\n').trim();
const httpsUrl = u => (u ? String(u).replace(/^http:\/\//i, 'https://') : '');
const yearOf = d => { const y = parseInt(String(d || '').slice(0, 4), 10); return y > 1000 ? y : ''; };
function genreFields(genres) {
    const list = [...new Set((genres || []).map(translateGenre).filter(Boolean))];
    return { tags: list.slice(0, 12).join(', '), genre: list.filter(g => g !== 'BL').slice(0, 2).map(g => g.charAt(0).toUpperCase() + g.slice(1)).join(', '), bl: list.includes('BL') };
}

const LANG_ES = { en: 'Inglés', es: 'Español', ja: 'Japonés', ko: 'Coreano', zh: 'Chino', cn: 'Chino (cantonés)', th: 'Tailandés', tl: 'Filipino', fr: 'Francés', de: 'Alemán', it: 'Italiano', pt: 'Portugués', hi: 'Hindi', vi: 'Vietnamita', id: 'Indonesio', ru: 'Ruso',
    english: 'Inglés', spanish: 'Español', japanese: 'Japonés', korean: 'Coreano', chinese: 'Chino', thai: 'Tailandés', french: 'Francés', german: 'Alemán', italian: 'Italiano', portuguese: 'Portugués', mandarin: 'Chino' };
const languageEs = l => LANG_ES[String(l || '').trim().toLowerCase()] || '';
const SOURCE_ES = { manga: 'Manga', 'light novel': 'Novela ligera', light_novel: 'Novela ligera', novel: 'Novela', 'web novel': 'Novela web', web_novel: 'Novela web', 'visual novel': 'Novela visual', visual_novel: 'Novela visual', original: 'Original', 'video game': 'Videojuego', video_game: 'Videojuego',
    game: 'Videojuego', 'web manga': 'Manga web', '4-koma manga': 'Manga', 'live action': 'Imagen real', anime: 'Anime', comic: 'Cómic', 'picture book': 'Libro ilustrado' };
const basedOnEs = x => SOURCE_ES[String(x || '').trim().toLowerCase()] || '';
/** "24 min per ep" / "1 hr 30 min" → minutos. */
function minutesFrom(text) {
    const t = String(text || '').toLowerCase();
    const h = (t.match(/(\d+)\s*hr/) || [])[1], m = (t.match(/(\d+)\s*min/) || [])[1];
    return (Number(h) || 0) * 60 + (Number(m) || 0);
}
const scoreOf = (n, scale = 10) => { const v = Number(n); return v > 0 ? Math.round((v * 10 / scale) * 10) / 10 : ''; };
/** Fecha ISO (AAAA-MM-DD) o '' a partir de un texto o de {year, month, day} (AniList). Sin mes o día no se inventa nada. */
function isoDate(v) {
    if (v && typeof v === 'object') {
        if (!v.year || !v.month || !v.day) return '';
        return `${v.year}-${String(v.month).padStart(2, '0')}-${String(v.day).padStart(2, '0')}`;
    }
    const m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? `${m[1]}-${m[2]}-${m[3]}` : '';
}
const cleanUrl = u => (/^https?:\/\//i.test(String(u || '')) ? String(u).trim() : '');

// ---------- Lectores de cada servicio (puros) ----------
function parseOpenLibrary(json) {
    return (json.docs || []).map(d => ({
        source: 'openlibrary', sourceLabel: 'Open Library', externalId: d.key, title: d.title,
        year: d.first_publish_year || '', author: (d.author_name || []).slice(0, 2).join(', '),
        pages: d.number_of_pages_median || 0,
        publisher: (d.publisher || [])[0] || '', language: languageEs((d.language || [])[0] === 'spa' ? 'es' : (d.language || [])[0] === 'eng' ? 'en' : ''),
        cover: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg` : '',
        coverLarge: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-L.jpg` : '',
        // Foto del autor (default=false: si no tiene, da error en vez de una imagen vacía)
        people: (d.author_name || []).slice(0, 2).map((n, i) => metaPerson(n, 'author', (d.author_key || [])[i] ? `https://covers.openlibrary.org/a/olid/${d.author_key[i]}-L.jpg?default=false` : '')),
        ...genreFields((d.subject || []).slice(0, 4))
    }));
}
function parseOpenLibraryWork(json) {
    const desc = typeof json.description === 'string' ? json.description : (json.description && json.description.value) || '';
    return { synopsis: stripHtml(desc).slice(0, 1500) };
}
function parseGoogleBooks(json) {
    return (json.items || []).map(it => {
        const v = it.volumeInfo || {};
        const thumb = httpsUrl((v.imageLinks || {}).thumbnail || (v.imageLinks || {}).smallThumbnail);
        return {
            source: 'googlebooks', sourceLabel: 'Google Books', externalId: it.id,
            title: v.subtitle ? `${v.title}: ${v.subtitle}` : v.title, year: yearOf(v.publishedDate),
            author: (v.authors || []).slice(0, 2).join(', '), pages: v.pageCount || 0,
            synopsis: stripHtml(v.description).slice(0, 1500),
            publisher: v.publisher || '', language: languageEs(v.language), score: scoreOf(v.averageRating, 5), officialUrl: cleanUrl(v.infoLink),
            cover: thumb, coverLarge: thumb ? thumb.replace('zoom=1', 'zoom=2') : '',
            ...genreFields(v.categories)
        };
    });
}
/**
 * Personas que trae una fuente, con su foto y el personaje que interpretan:
 * [{ name, role: 'actor' | 'author' | 'director', image, character, characterRole, characterImage }]
 */
const metaPerson = (name, role, image, extra = {}) => ({ name: String(name || '').trim(), role, image: httpsUrl(image), ...Object.fromEntries(Object.entries(extra).filter(([, v]) => v !== '')) });


/** Une etiquetas ya escritas ("a, b") con más (lista) sin repetir; máx. 14. */
function joinTags(current, extra) {
    const seen = new Set(), out = [];
    [...String(current || '').split(','), ...extra].map(x => String(x).trim()).filter(Boolean).forEach(t => { const k = t.toLowerCase(); if (!seen.has(k)) { seen.add(k); out.push(t); } });
    return out.slice(0, 14).join(', ');
}

// ---------- Peticiones ----------
async function getJson(url, { fetchFn = fetch, ...init } = {}) {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), META_TIMEOUT) : null;
    try {
        const res = await fetchFn(url, { ...init, ...(ctrl ? { signal: ctrl.signal } : {}) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return await res.json();
    } finally { if (timer) clearTimeout(timer); }
}
const enc = encodeURIComponent;
/** Fuentes de datos de libros: [{ id, label, run(query) }]. */
function metadataSources(type, { fetchFn = fetch } = {}) {
    const opts = { fetchFn };
    if (type === 'book') return [
        { id: 'openlibrary', label: 'Open Library', run: q => getJson(`https://openlibrary.org/search.json?limit=8&fields=key,title,author_name,author_key,first_publish_year,cover_i,number_of_pages_median,subject,publisher,language&q=${enc(q)}`, opts).then(parseOpenLibrary) },
        { id: 'googlebooks', label: 'Google Books', run: q => getJson(`https://www.googleapis.com/books/v1/volumes?maxResults=8&q=${enc(q)}`, opts).then(parseGoogleBooks) }
    ];

    return [];
}
/** Busca en todas las fuentes del tipo a la vez. Devuelve { results, errors }. */
async function searchMetadata(type, query, opts = {}) {
    const sources = metadataSources(type, opts);
    const settled = await Promise.allSettled(sources.map(s => s.run(query)));
    const results = [], errors = [];
    settled.forEach((r, i) => (r.status === 'fulfilled' ? results.push(...r.value.slice(0, 8)) : errors.push(sources[i].label)));
    // Intercala las fuentes para que las primeras de cada una salgan arriba
    const bySource = new Map();
    results.forEach(r => { if (!bySource.has(r.source)) bySource.set(r.source, []); bySource.get(r.source).push(r); });
    const mixed = [];
    for (let i = 0; i < 8; i++) bySource.forEach(list => { if (list[i]) mixed.push(list[i]); });
    return { results: mixed, errors };
}

/** Datos extra que solo se piden al elegir un resultado (la sinopsis del libro). */
async function fetchMetadataDetails(meta, { fetchFn = fetch } = {}) {
    try {
        if (meta.source === 'openlibrary' && !meta.synopsis) return parseOpenLibraryWork(await getJson(`https://openlibrary.org${meta.externalId}.json`, { fetchFn }));
    } catch (e) { /* los detalles son opcionales */ }
    return {};
}

/** Campos que se rellenarían: solo los que están vacíos en el formulario (lo que escribiste no se toca). */
const META_FIELDS = ['title', 'author', 'country', 'genre', 'year', 'pages', 'tags', 'synopsis', 'altTitle', 'language', 'basedOn', 'score', 'officialUrl', 'publisher'];
function mergeMetadata(current, meta, { overwrite = false } = {}) {
    const patch = {};
    const empty = v => v === undefined || v === null || v === '' || v === 0 || (typeof v === 'number' && isNaN(v));
    META_FIELDS.forEach(f => {
        const v = meta[f];
        if (empty(v)) return;
        if (overwrite || empty(current[f])) patch[f] = v;
    });
    if (meta.bl && !current.bl) patch.bl = true;
    return patch;
}
if (typeof module !== 'undefined' && module.exports) {
    module.exports = { joinTags,
        translateGenre, stripHtml, parseOpenLibrary, parseOpenLibraryWork, parseGoogleBooks, isoDate, languageEs, basedOnEs,
        minutesFrom, scoreOf, metadataSources, searchMetadata, fetchMetadataDetails, mergeMetadata, META_FIELDS
    };
}
