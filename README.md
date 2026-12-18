# Mi Biblioteca 📚

Tus libros, organizados: lo que lees, lo que quieres leer, autores, notas, colecciones y estadísticas.

Esta app nació de [Mi Mundo](https://github.com/evelingyiraish2008-arch/y) y ahora es independiente: **solo libros**.

## Estado

Primera versión de la separación (base técnica):

- Datos propios (IndexedDB `mi_biblioteca_db`), sin mezclarse con los de Mi Mundo.
- Menú reducido a libros, autores, qué leer, colecciones, estadísticas, notas y personalizar.
- **Importar** una copia de seguridad de Mi Mundo (Personalizar → Copias de seguridad): se toman los libros, sus autores, colecciones y notas; lo demás se deja fuera.
- Pruebas unitarias (`npm run test:unit`) y de navegador (`npm run test:e2e`, escritorio y móvil), ya adaptadas a libros y activas en CI.

Pendiente: rediseño propio de libros (estantes, sagas, formatos, lecturas, citas, retos), limpieza del código heredado y sus pruebas.

## Usar la app

Abre `index.html` en el navegador, o publícala con GitHub Pages (Settings → Pages → Source: GitHub Actions).
