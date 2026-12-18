'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
Object.assign(global, require('../../utils.js'));
const im = require('../../importers.js');
const md = require('../../metadata.js');

describe('CSV', () => {
    it('lee comillas, saltos de línea dentro de comillas y detecta el separador', () => {
        const { headers, rows } = im.parseCSV('﻿Title;Author;Notes\n"Dune; edición";"Herbert, Frank";"línea 1\nlínea ""2"""\n\n');
        assert.deepEqual(headers, ['Title', 'Author', 'Notes']);
        assert.equal(rows.length, 1);
        assert.equal(rows[0].Title, 'Dune; edición');
        assert.equal(rows[0].Notes, 'línea 1\nlínea "2"');
    });
    it('Goodreads: adivina columnas, convierte estados, notas, fechas y "Apellido, Nombre"', () => {
        const csv = 'Book Id,Title,Author l-f,Author,My Rating,Number of Pages,Original Publication Year,Date Read,Exclusive Shelf,Bookshelves\n' +
            '1,El Nombre del Viento,"Rothfuss, Patrick",Patrick Rothfuss,5,662,2007,2026/08/20,read,"fantasía, favoritos"\n' +
            '2,Dune,"Herbert, Frank",Frank Herbert,0,412,1965,,to-read,to-read\n' +
            '3,Circe,"Miller, Madeline",Madeline Miller,4,393,2018,,currently-reading,';
        const { headers, rows } = im.parseCSV(csv);
        const map = im.guessMapping(headers);
        assert.equal(map['Title'], 'title');
        assert.equal(map['My Rating'], 'rating');
        assert.equal(map['Exclusive Shelf'], 'status');
        assert.equal(map['Number of Pages'], 'total');
        const works = im.rowsToWorks(rows, map, { defaultType: 'book' });
        assert.deepEqual(works[0], {
            type: 'book', title: 'El Nombre del Viento', status: 'terminado', rating: 5, pages: 662, progress: 662, year: 2007,
            author: 'Patrick Rothfuss', tags: 'fantasía, favoritos', endDate: '2026-08-20'
        });
        assert.equal(works[1].status, 'quiero leer');
        assert.equal(works[1].tags, undefined);
        assert.equal(works[2].status, 'leyendo');
    });
    it('normaliza tipos, estados, valoraciones y fechas de otras apps', () => {
        assert.equal(im.normalizeType('Película'), 'series');
        assert.equal(im.normalizeType('Manga'), 'manhwa');
        assert.equal(im.normalizeType('TV', 'anime'), 'series');
        assert.equal(im.normalizeStatus('Plan to Watch', 'anime'), 'quiero ver');
        assert.equal(im.normalizeStatus('Reading', 'manhwa'), 'leyendo');
        assert.equal(im.normalizeStatus('Completed', 'anime'), 'terminado');
        assert.equal(im.normalizeStatus('Dropped', 'series'), 'abandonado');
        assert.equal(im.normalizeRating('8', 10), 4);
        assert.equal(im.normalizeRating('87'), 4.5);
        assert.equal(im.normalizeRating('3,5'), 3.5);
        assert.equal(im.normalizeDate('15/08/2026'), '2026-08-15');
        assert.equal(im.normalizeDate('0000-00-00'), '');
    });
    it('exporta a CSV y se puede volver a leer', () => {
        const csv = im.worksToCSV([{ type: 'anime', title: 'Spy, Family', status: 'terminado', totalEpisodes: 25, rating: 5, bl: false }]);
        const { headers, rows } = im.parseCSV(csv);
        const back = im.rowsToWorks(rows, im.guessMapping(headers));
        assert.deepEqual(back[0], { type: 'anime', title: 'Spy, Family', status: 'terminado', rating: 5, totalEpisodes: 25, progress: 25 });
    });
});

describe('plan de importación', () => {
    const existing = [{ id: '1', type: 'book', title: 'Dune', status: 'leyendo', progress: 100, rating: 0, author: 'Frank Herbert' }];
    const incoming = [{ type: 'book', title: 'dune', status: 'terminado', progress: 412, rating: 4, author: 'Otro' }, { type: 'book', title: 'Nuevo', status: 'quiero leer' }];
    it('actualizar: completa lo vacío y avanza progreso/estado sin pisar lo tuyo', () => {
        const plan = im.planImport(incoming, existing, 'update');
        assert.equal(plan.create.length, 1);
        assert.deepEqual(plan.update[0].patch, { status: 'terminado', progress: 412, rating: 4 });
        assert.deepEqual(im.markExisting(incoming, existing), [true, false]);
    });
    it('ignorar o duplicar', () => {
        assert.deepEqual([im.planImport(incoming, existing, 'skip')].map(p => [p.create.length, p.update.length, p.skip.length]), [[1, 0, 1]]);
        assert.equal(im.planImport(incoming, existing, 'duplicate').create.length, 2);
    });
});

describe('búsqueda de datos', () => {
    it('Open Library y Google Books', () => {
        const ol = md.parseOpenLibrary({ docs: [{ key: '/works/OL1W', title: 'Dune', author_name: ['Frank Herbert'], first_publish_year: 1965, cover_i: 42, number_of_pages_median: 412, subject: ['Science fiction', 'Fiction'] }] });
        assert.equal(ol[0].cover, 'https://covers.openlibrary.org/b/id/42-M.jpg');
        assert.equal(ol[0].tags, 'ciencia ficción, ficción');
        assert.equal(ol[0].pages, 412);
        const gb = md.parseGoogleBooks({ items: [{ id: 'g', volumeInfo: { title: 'Dune', authors: ['F. H.'], publishedDate: '1990-01-01', description: '<p>Arena &amp; especia</p>', pageCount: 600, imageLinks: { thumbnail: 'http://books.google.com/x?zoom=1' } } }] });
        assert.equal(gb[0].synopsis, 'Arena & especia');
        assert.equal(gb[0].cover, 'https://books.google.com/x?zoom=1');
        assert.equal(gb[0].year, 1990);
    });
});
