/* Light / dark / automatic theme (Settings menu). Runs in <head> so the page never flashes the wrong colours. */
(function () {
  var KEY = 'dd-theme';
  function apply(t) {
    var root = document.documentElement;
    root.style.colorScheme = t === 'light' ? 'light' : t === 'dark' ? 'dark' : '';
    root.dataset.theme = t || 'auto';
    var meta = document.querySelector('meta[name=theme-color]');
    if (meta) meta.content = '#0F5E5A';
  }
  var saved = 'auto';
  try { saved = localStorage.getItem(KEY) || 'auto'; } catch (e) { /* storage blocked */ }
  apply(saved);
  window.DDTheme = {
    get: function () { try { return localStorage.getItem(KEY) || 'auto'; } catch (e) { return 'auto'; } },
    set: function (t) { try { localStorage.setItem(KEY, t); } catch (e) { /* ignore */ } apply(t); }
  };
})();
