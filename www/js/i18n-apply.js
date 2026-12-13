/* Runs right after js/i18n.js (and the chosen language's dictionary) and before the app scripts:
   translates the page and sets up the language picker. */
(function () {
  'use strict';
  const I = window.DDI18N;
  if (!I) return;
  I.translateDOM(document.body);
  const $ = (s) => document.getElementById(s);
  const btn = $('langbtn'), card = $('langpick'), grid = $('langgrid'), close = $('langclose');
  if (!btn || !card) return;
  const nameEl = $('langname');
  if (nameEl) nameEl.textContent = I.lang.name;
  grid.innerHTML = I.LANGS.map((l) =>
    '<button type="button" class="langbtn" data-lang="' + l.code + '" lang="' + l.code + '" dir="' + (l.rtl ? 'rtl' : 'ltr') + '" aria-pressed="' + (l.code === I.code) + '">' +
    '<b>' + l.name + '</b><small>' + l.en + '</small></button>').join('');
  grid.addEventListener('click', (e) => {
    const b = e.target.closest('[data-lang]'); if (!b) return;
    I.setLang(b.dataset.lang); // saves and reloads
  });
  const open = (first) => {
    card.hidden = false; close.hidden = !!first;
    card.scrollIntoView({block: 'start'});
  };
  btn.addEventListener('click', () => open(false));
  close.addEventListener('click', () => { card.hidden = true; });
  // First time the app opens: ask for the language before anything else.
  if (!I.chosen()) open(true);
})();
