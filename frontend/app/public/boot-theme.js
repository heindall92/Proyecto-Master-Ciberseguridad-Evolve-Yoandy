// Tema, acento e idioma guardados, aplicados antes de pintar: sin esto el modo claro
// parpadeaba en oscuro en cada carga. Fichero aparte (no inline) por la CSP del gateway.
(function () {
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  document.body.dataset.theme = get('valhalla_theme') === 'light' ? 'light' : 'dark';
  document.body.dataset.scheme = get('valhalla_scheme') || 'forest';
  document.body.dataset.scan = get('valhalla_scanlines') === 'false' ? 'off' : 'on';
  document.documentElement.lang = get('valhalla_lang') === 'en' ? 'en' : 'es';
})();
