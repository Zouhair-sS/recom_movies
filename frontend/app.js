/* ============================================================
   EMSI TV — Logique de l'application (JavaScript vanilla)
   Aucune dépendance externe : uniquement l'API REST relative.
   ============================================================ */
'use strict';

/* ------------------------------------------------------------
   1. Utilitaires
   ------------------------------------------------------------ */

const qs = (selector, root = document) => root.querySelector(selector);

/** Appel générique à l'API REST (retourne du JSON ou lève une erreur lisible). */
async function api(path, options = {}) {
  let response;
  try {
    response = await fetch(path, options);
  } catch (err) {
    throw new Error('serveur injoignable. Vérifiez que l\'API tourne sur le port 3000');
  }

  const raw = await response.text();
  let data = null;
  if (raw) {
    try { data = JSON.parse(raw); } catch (err) { data = null; }
  }

  if (!response.ok) {
    const message = (data && data.error) ? data.error : ('Erreur HTTP ' + response.status);
    throw new Error(message);
  }
  return data;
}

/**
 * Crée un élément DOM de façon sûre.
 * props : class, text (textContent), dataset, style (objet), href, type, hidden…
 * Les fonctions `onXXX` sont ajoutées comme écouteurs d'événements.
 */
function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const key in props) {
    const value = props[key];
    if (value === null || value === undefined || value === false) continue;

    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key === 'dataset') Object.assign(node.dataset, value);
    else if (key === 'style' && typeof value === 'object') Object.assign(node.style, value);
    else if (key.startsWith('on') && typeof value === 'function') {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else {
      node.setAttribute(key, value === true ? '' : value);
    }
  }
  [].concat(children).forEach(child => {
    if (child === null || child === undefined || child === false) return;
    if (typeof child === 'object' && child.nodeType) {
      node.appendChild(child);
    } else {
      node.appendChild(document.createTextNode(String(child)));
    }
  });
  return node;
}

function svgIcon(pathD, attrs = {}) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', attrs.viewBox || '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  if (attrs.class) svg.setAttribute('class', attrs.class);
  if (attrs.fill) svg.setAttribute('fill', attrs.fill);
  else svg.setAttribute('fill', 'none');
  if (attrs.stroke) svg.setAttribute('stroke', attrs.stroke);
  if (attrs.strokeWidth) svg.setAttribute('stroke-width', attrs.strokeWidth);

  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', pathD);
  if (attrs.linecap) path.setAttribute('stroke-linecap', attrs.linecap);
  if (attrs.linejoin) path.setAttribute('stroke-linejoin', attrs.linejoin);
  svg.appendChild(path);
  return svg;
}

function playIconSvg() {
  return svgIcon('M8 5.14v14l11-7-11-7z', { fill: 'currentColor' });
}

function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }

function debounce(fn, delay) {
  let timer = null;
  return function (...args) {
    clearTimeout(timer);
    timer = setTimeout(() => fn.apply(this, args), delay);
  };
}

const LEADING_ARTICLES_RE = /^(.*?),\s*(The|A|An|Les|Le|La|L'|Un|Une|El|Los|Las|Il|Lo|Gli|I|Der|Die|Das|Ein|Eine|Det|Den|De|Da)$/;

/** Replace trailing MovieLens article ("Shawshank Redemption, The" -> "The Shawshank Redemption"). */
function normalizeTitleSegment(segment) {
  const s = String(segment || '').trim();
  const colonIdx = s.indexOf(':');
  if (colonIdx > 0) {
    const head = s.slice(0, colonIdx).trim();
    const tail = s.slice(colonIdx + 1).trim();
    const headMatch = head.match(LEADING_ARTICLES_RE);
    if (headMatch) {
      const art = headMatch[2];
      const prefix = art.endsWith("'") ? art : art + ' ';
      return prefix + headMatch[1].trim() + ': ' + tail;
    }
  }
  const match = s.match(LEADING_ARTICLES_RE);
  if (!match) return s;
  const art = match[2];
  return (art.endsWith("'") ? art : art + ' ') + match[1].trim();
}

/** Normalise un titre de film (principal + éventuels titres alternatifs entre parenthèses). */
function normalizeMovieTitle(rawTitle) {
  const trimmed = String(rawTitle || '').trim();
  if (!trimmed) return '';
  const parenMatch = trimmed.match(/^(.+?)\s*(\([^()]+\)(?:\s*\([^()]+\))*)$/);
  if (parenMatch) {
    const main = normalizeTitleSegment(parenMatch[1]);
    const parens = parenMatch[2].replace(/\(([^()]+)\)/g, (_, inner) => '(' + normalizeTitleSegment(inner) + ')');
    return main + ' ' + parens;
  }
  return normalizeTitleSegment(trimmed);
}

/** Sépare "Toy Story (1995)" en { title: "Toy Story", year: "1995" } avec titre normalisé. */
function parseTitle(raw) {
  const value = String(raw || '').trim();
  const match = value.match(/^(.*?)\s*\((\d{4})\)\s*$/);
  if (match) return { title: normalizeMovieTitle(match[1]) || value, year: match[2] };
  return { title: normalizeMovieTitle(value), year: '' };
}

function initialsFor(title) {
  const words = String(title).replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  const initials = (words[0][0] + (words[1] ? words[1][0] : '')).toUpperCase();
  if (/^\d+$/.test(initials)) return words[0].slice(0, 1).toUpperCase();
  return initials;
}

/** Dégradé minimaliste noir / charbon / émeraude déterministe à partir d'un texte. */
function gradientFor(seed) {
  let hash = 0;
  const text = String(seed);
  for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) % 1000;
  const mode = hash % 3;
  const h = 138 + (hash % 24);
  if (mode === 0) {
    const l1 = 15 + (hash % 7);
    const l2 = 7 + (hash % 4);
    return (
      'radial-gradient(circle at 80% 18%, hsla(' + h + ', 82%, 34%, 0.36), transparent 58%), ' +
      'linear-gradient(145deg, hsl(' + h + ', 38%, ' + l1 + '%), hsl(' + h + ', 24%, ' + l2 + '%))'
    );
  }
  if (mode === 1) {
    const l1 = 16 + (hash % 6);
    const l2 = 7 + (hash % 4);
    return (
      'radial-gradient(circle at 78% 16%, hsla(' + h + ', 70%, 32%, 0.24), transparent 55%), ' +
      'linear-gradient(145deg, hsl(210, 8%, ' + l1 + '%), hsl(210, 8%, ' + l2 + '%))'
    );
  }
  const l1 = 17 + (hash % 6);
  const l2 = 8 + (hash % 3);
  return (
    'radial-gradient(circle at 75% 20%, rgba(255, 255, 255, 0.11), transparent 54%), ' +
    'linear-gradient(145deg, hsl(150, 12%, ' + l1 + '%), hsl(210, 7%, ' + l2 + '%))'
  );
}

const RATING_VALUES = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];

const formatRating = value => Number(value).toFixed(1) + ' / 5';
const formatNumber = value => Number(value).toLocaleString('fr-FR');
const formatDate = timestamp => new Date(timestamp * 1000).toLocaleDateString('fr-FR');

/** "★★★☆☆" – représentation en étoiles d'une note sur 5. */
function starsFor(value) {
  const rounded = Math.round(value * 2) / 2;
  let stars = '';
  for (let i = 1; i <= 5; i++) {
    if (i <= rounded) stars += '★';
    else if (i - 0.5 === rounded) stars += '½';
    else stars += '☆';
  }
  return stars;
}

function setStatus(node, text, type) {
  if (!node) return;
  if (!text) {
    node.hidden = true;
    node.textContent = '';
    node.className = 'status';
    return;
  }
  node.hidden = false;
  node.textContent = text;
  node.className = 'status' + (type ? ' is-' + type : '');
}

function setMessage(node, type, text) {
  if (!node) return;
  node.textContent = text || '';
  node.className = 'message' + (type ? ' is-' + type : '');
}

function genreBadges(genres, max) {
  const list = Array.isArray(genres) ? genres : [];
  const shown = max ? list.slice(0, max) : list;
  const wrap = el('div', { class: 'badges' });
  shown.forEach(g => wrap.appendChild(el('span', { class: 'badge', text: g })));
  if (max && list.length > max) {
    wrap.appendChild(el('span', { class: 'badge badge-more', text: '+' + (list.length - max) }));
  }
  if (list.length === 0) {
    wrap.appendChild(el('span', { class: 'badge', text: 'Genre inconnu' }));
  }
  return wrap;
}

function updateHeaderProfile(userId) {
  const label = qs('#header-user-label');
  const avatar = qs('.profile-avatar');
  if (!label || !avatar) return;
  if (userId) {
    label.textContent = 'Profil #' + userId;
    avatar.textContent = String(userId).slice(0, 2);
  } else {
    label.textContent = 'Profil invité';
    avatar.textContent = 'U';
  }
}

function syncUserSelects(userId) {
  try {
    if (userId) sessionStorage.setItem('last_user', String(userId));
    else sessionStorage.removeItem('last_user');
  } catch (e) {}

  updateHeaderProfile(userId);

  const ratingSelect = qs('#rating-user');
  const recoSelect = qs('#reco-user');
  if (ratingSelect && ratingSelect.value !== String(userId || '')) {
    ratingSelect.value = String(userId || '');
    syncSelectUI(ratingSelect);
    if (evaluationState.initialized) loadUserRatings();
  }
  if (recoSelect && recoSelect.value !== String(userId || '')) {
    recoSelect.value = String(userId || '');
    syncSelectUI(recoSelect);
  }
}

/* ------------------------------------------------------------
   1b. Menus déroulants personnalisés (Custom Select)
   ------------------------------------------------------------ */

const selectRegistry = new WeakMap();

function closeAllCustomSelects(exceptWrapper = null) {
  document.querySelectorAll('.cselect.is-open').forEach(node => {
    if (node !== exceptWrapper) {
      const apiRef = node._cselectClose;
      if (typeof apiRef === 'function') apiRef(false);
    }
  });
}

function syncSelectUI(selectEl) {
  const ctrl = selectRegistry.get(selectEl);
  if (ctrl) ctrl.sync();
}

/**
 * Transforme un <select> natif en menu déroulant streaming interactif
 * tout en conservant le <select> synchronisé dans le DOM.
 */
function enhanceSelect(selectEl, options = {}) {
  if (!selectEl) return null;
  if (selectRegistry.has(selectEl)) {
    syncSelectUI(selectEl);
    return selectRegistry.get(selectEl);
  }

  selectEl.classList.add('native-select-hidden');
  selectEl.setAttribute('tabindex', '-1');
  selectEl.setAttribute('aria-hidden', 'true');

  const wrapper = el('div', {
    class: 'cselect' + (options.variant ? ' cselect-' + options.variant : '')
  });

  const labelSpan = el('span', { class: 'cselect-label' });
  const chevron = svgIcon('m6 9 6 6 6-6', {
    class: 'cselect-chevron',
    stroke: 'currentColor',
    strokeWidth: '2.2',
    linecap: 'round',
    linejoin: 'round'
  });

  const trigger = el('button', {
    type: 'button',
    class: 'cselect-trigger',
    'aria-haspopup': 'listbox',
    'aria-expanded': 'false'
  }, [labelSpan, chevron]);

  const searchInput = el('input', {
    type: 'text',
    class: 'cselect-search',
    placeholder: options.searchPlaceholder || 'Filtrer…',
    autocomplete: 'off'
  });
  const searchWrap = el('div', { class: 'cselect-search-wrap', hidden: true }, [searchInput]);
  const listEl = el('ul', { class: 'cselect-list', role: 'listbox' });
  const dropdown = el('div', {
    class: 'cselect-dropdown' + (options.variant ? ' cselect-dropdown-' + options.variant : ''),
    hidden: true
  }, [searchWrap, listEl]);

  wrapper.appendChild(trigger);
  wrapper.appendChild(dropdown);
  selectEl.parentNode.insertBefore(wrapper, selectEl.nextSibling);

  let highlightedIndex = -1;
  let visibleOptionButtons = [];
  let isOpen = false;

  function positionDropdown() {
    if (!isOpen) return;
    const rect = trigger.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      close(false);
      return;
    }

    const gap = 6;
    const margin = 12;
    const minW = options.variant === 'compact' ? 140 : (options.variant === 'inline' ? 138 : Math.max(rect.width, 230));
    const width = Math.min(minW, window.innerWidth - margin * 2);
    let left = rect.left;
    if (left + width > window.innerWidth - margin) {
      left = Math.max(margin, window.innerWidth - width - margin);
    }

    const spaceBelow = window.innerHeight - rect.bottom - gap - margin;
    const spaceAbove = rect.top - gap - margin;
    const openUp = spaceBelow < 220 && spaceAbove > spaceBelow;

    dropdown.style.minWidth = width + 'px';
    dropdown.style.width = width + 'px';
    dropdown.style.left = Math.round(left) + 'px';
    dropdown.classList.toggle('is-open-up', openUp);

    if (openUp) {
      dropdown.style.top = 'auto';
      dropdown.style.bottom = Math.round(window.innerHeight - rect.top + gap) + 'px';
      listEl.style.maxHeight = Math.max(120, Math.min(260, spaceAbove - 56)) + 'px';
    } else {
      dropdown.style.bottom = 'auto';
      dropdown.style.top = Math.round(rect.bottom + gap) + 'px';
      listEl.style.maxHeight = Math.max(120, Math.min(260, spaceBelow - 56)) + 'px';
    }
  }

  function onViewportChange(e) {
    if (!isOpen) return;
    if (e && e.target && dropdown.contains(e.target)) return;
    positionDropdown();
  }

  function updateTriggerLabel() {
    const selectedOpt = selectEl.options[selectEl.selectedIndex];
    const text = selectedOpt ? selectedOpt.textContent : '';
    labelSpan.textContent = text;
    labelSpan.classList.toggle('is-placeholder', !selectEl.value);
  }

  function renderOptions(filterQuery = '') {
    clear(listEl);
    visibleOptionButtons = [];
    highlightedIndex = -1;

    const allOptions = Array.from(selectEl.options);
    const shouldSearch = options.searchable === true || (options.searchable !== false && allOptions.length > 10);
    searchWrap.hidden = !shouldSearch;

    const q = filterQuery.trim().toLowerCase();
    const filtered = q
      ? allOptions.filter(opt => opt.textContent.toLowerCase().includes(q))
      : allOptions;

    if (filtered.length === 0) {
      listEl.appendChild(el('li', { class: 'cselect-empty', text: 'Aucun résultat' }));
      return;
    }

    filtered.forEach((opt, idx) => {
      const isSelected = opt.value === selectEl.value;
      const checkSvg = svgIcon('M20 6 9 17l-5-5', {
        class: 'cselect-check',
        stroke: 'currentColor',
        strokeWidth: '2.5',
        linecap: 'round',
        linejoin: 'round'
      });

      const btn = el('button', {
        type: 'button',
        class: 'cselect-option' + (isSelected ? ' is-selected' : ''),
        role: 'option',
        'aria-selected': isSelected ? 'true' : 'false',
        dataset: { value: opt.value }
      }, [
        el('span', { text: opt.textContent }),
        checkSvg
      ]);

      btn.addEventListener('click', () => {
        chooseOption(opt.value);
      });

      btn.addEventListener('mouseenter', () => {
        setHighlight(idx, false);
      });

      visibleOptionButtons.push(btn);
      listEl.appendChild(el('li', {}, [btn]));
    });
  }

  function setHighlight(idx, scrollIntoView = true) {
    visibleOptionButtons.forEach((b, i) => b.classList.toggle('is-highlighted', i === idx));
    highlightedIndex = idx;
    if (scrollIntoView && visibleOptionButtons[idx]) {
      visibleOptionButtons[idx].scrollIntoView({ block: 'nearest' });
    }
  }

  function chooseOption(value) {
    const changed = selectEl.value !== value;
    selectEl.value = value;
    updateTriggerLabel();
    close(true);
    if (changed) {
      selectEl.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  function open() {
    if (isOpen) return;
    closeAllCustomSelects(wrapper);
    isOpen = true;
    wrapper.classList.add('is-open');
    trigger.setAttribute('aria-expanded', 'true');
    searchInput.value = '';
    renderOptions('');

    document.body.appendChild(dropdown);
    dropdown.hidden = false;
    positionDropdown();

    window.addEventListener('scroll', onViewportChange, true);
    window.addEventListener('resize', onViewportChange);

    const selectedBtnIdx = visibleOptionButtons.findIndex(b => b.classList.contains('is-selected'));
    if (selectedBtnIdx >= 0) setHighlight(selectedBtnIdx, true);

    if (!searchWrap.hidden) {
      setTimeout(() => searchInput.focus(), 10);
    }
  }

  function close(restoreFocus = false) {
    if (!isOpen) return;
    isOpen = false;
    wrapper.classList.remove('is-open');
    trigger.setAttribute('aria-expanded', 'false');
    dropdown.hidden = true;
    dropdown.classList.remove('is-open-up');
    window.removeEventListener('scroll', onViewportChange, true);
    window.removeEventListener('resize', onViewportChange);
    if (dropdown.parentNode !== wrapper && wrapper.isConnected) {
      wrapper.appendChild(dropdown);
    } else if (dropdown.parentNode === document.body) {
      dropdown.remove();
    }
    if (restoreFocus) trigger.focus();
  }

  wrapper._cselectClose = close;

  trigger.addEventListener('click', e => {
    e.stopPropagation();
    if (isOpen) close(false);
    else open();
  });

  trigger.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!isOpen) open();
    }
  });

  searchInput.addEventListener('input', () => {
    renderOptions(searchInput.value);
    if (visibleOptionButtons.length > 0) setHighlight(0, false);
  });

  function handleMenuKeys(e) {
    if (!isOpen) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      close(true);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (visibleOptionButtons.length === 0) return;
      const next = (highlightedIndex + 1) % visibleOptionButtons.length;
      setHighlight(next, true);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (visibleOptionButtons.length === 0) return;
      const prev = highlightedIndex <= 0 ? visibleOptionButtons.length - 1 : highlightedIndex - 1;
      setHighlight(prev, true);
    } else if (e.key === 'Enter' && highlightedIndex >= 0 && visibleOptionButtons[highlightedIndex]) {
      e.preventDefault();
      chooseOption(visibleOptionButtons[highlightedIndex].dataset.value);
    }
  }

  dropdown.addEventListener('keydown', handleMenuKeys);
  trigger.addEventListener('keydown', e => {
    if (isOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Escape' || e.key === 'Enter')) {
      handleMenuKeys(e);
    }
  });

  const observer = new MutationObserver(() => {
    updateTriggerLabel();
    if (isOpen) renderOptions(searchInput.value);
  });
  observer.observe(selectEl, { childList: true, subtree: true });

  selectEl.addEventListener('change', updateTriggerLabel);

  updateTriggerLabel();

  const ctrl = {
    sync: () => {
      updateTriggerLabel();
      if (isOpen) renderOptions(searchInput.value);
    },
    destroy: () => {
      close(false);
      observer.disconnect();
      dropdown.remove();
      wrapper.remove();
      selectEl.classList.remove('native-select-hidden');
      selectEl.removeAttribute('tabindex');
      selectEl.removeAttribute('aria-hidden');
      selectRegistry.delete(selectEl);
    }
  };
  selectRegistry.set(selectEl, ctrl);
  return ctrl;
}

document.addEventListener('click', e => {
  if (!e.target.closest('.cselect') && !e.target.closest('.cselect-dropdown')) {
    closeAllCustomSelects();
  }
});

/* ------------------------------------------------------------
   2. Données partagées (mises en cache)
   ------------------------------------------------------------ */

let genresCache = null;
let usersCache = null;

async function getGenres() {
  if (!genresCache) genresCache = await api('/api/genres');
  return genresCache;
}

async function getUsers() {
  if (!usersCache) usersCache = await api('/api/users');
  return usersCache;
}

/** Remplit un <select> d'utilisateurs avec un libellé générique. */
function fillUserSelect(select) {
  getUsers()
    .then(users => {
      clear(select);
      select.appendChild(el('option', { value: '', text: '— Choisir un utilisateur —' }));
      users.forEach(u => select.appendChild(el('option', { value: String(u), text: 'Utilisateur ' + u })));

      let savedUser = null;
      try { savedUser = sessionStorage.getItem('last_user'); } catch (e) {}
      if (savedUser && users.includes(Number(savedUser))) {
        select.value = savedUser;
        updateHeaderProfile(savedUser);
        if (select.id === 'rating-user') loadUserRatings();
      }
      syncSelectUI(select);
    })
    .catch(() => {
      clear(select);
      select.appendChild(el('option', { value: '', text: 'Utilisateurs indisponibles' }));
      syncSelectUI(select);
    });
}

/* ------------------------------------------------------------
   3. Navigation (4 onglets, sans rechargement)
   ------------------------------------------------------------ */

const initializedViews = new Set();
let activeViewName = null;
let viewTransitionTimer = null;

function showToast(message, type = 'info') {
  const container = qs('#toast-container');
  if (!container) return;

  const toast = el('div', {
    class: `toast is-${type}`,
    role: 'alert',
    text: message
  });

  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(10px)';
    setTimeout(() => toast.remove(), 300);
  }, 4000);
}

function initViewIfNeeded(name) {
  if (initializedViews.has(name)) return;
  initializedViews.add(name);
  if (name === 'catalogue') initCatalogue();
  else if (name === 'evaluation') initEvaluation();
  else if (name === 'recommandations') initRecommendations();
  else if (name === 'statistiques') initStats();
}

function showView(name) {
  closeAllCustomSelects();

  const stage = qs('#views-stage');
  const nextView = qs('#view-' + name);
  if (!nextView) return;

  document.querySelectorAll('.nav-item').forEach(btn => {
    const active = btn.dataset.view === name;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  });

  if (window.location.hash !== '#' + name) {
    history.replaceState(null, '', '#' + name);
  }

  if (activeViewName === name) {
    if (window.scrollY > 4) window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }

  // Premier affichage au chargement : aucune sortie à animer
  if (activeViewName === null) {
    activeViewName = name;
    document.querySelectorAll('.view').forEach(section => {
      section.classList.remove('is-leaving', 'is-entering');
      section.classList.toggle('is-active', section === nextView);
    });
    initViewIfNeeded(name);
    return;
  }

  if (viewTransitionTimer) {
    clearTimeout(viewTransitionTimer);
    viewTransitionTimer = null;
  }

  const prevView = qs('#view-' + activeViewName);
  const prevScrollY = window.scrollY || 0;
  const prevHeight = prevView ? prevView.offsetHeight : 0;

  // Nettoyer immédiatement d'éventuelles transitions interrompues sur d'autres vues
  document.querySelectorAll('.view').forEach(section => {
    if (section !== prevView && section !== nextView) {
      section.classList.remove('is-active', 'is-entering', 'is-leaving');
      section.style.top = '';
    }
  });

  activeViewName = name;
  initViewIfNeeded(name);

  if (stage && prevHeight > 0) {
    stage.style.minHeight = prevHeight + 'px';
  }

  if (prevView && prevView !== nextView) {
    if (prevScrollY > 0) {
      prevView.style.top = (-prevScrollY) + 'px';
      window.scrollTo(0, 0);
    } else {
      prevView.style.top = '0px';
    }
    prevView.classList.remove('is-active', 'is-entering');
    prevView.classList.add('is-leaving');
  }

  nextView.style.top = '';
  nextView.classList.remove('is-leaving', 'is-active');
  nextView.classList.add('is-entering');
  void nextView.offsetHeight;

  requestAnimationFrame(() => {
    if (activeViewName !== name) return;
    nextView.classList.remove('is-entering');
    nextView.classList.add('is-active');
  });

  viewTransitionTimer = setTimeout(() => {
    document.querySelectorAll('.view.is-leaving').forEach(section => {
      section.classList.remove('is-leaving');
      section.style.top = '';
    });
    if (stage) stage.style.minHeight = '';
    viewTransitionTimer = null;
  }, 320);
}

/** Raccourci UX : ouvre l'onglet Évaluation avec le film pré-sélectionné. */
function jumpToRateMovie(movie) {
  closeModal();
  const { title } = parseTitle(movie.title);
  pendingMovieToRate = { movieId: movie.movieId, title };
  showView('evaluation');
  applyPendingMovieToRate();
}

let pendingMovieToRate = null;
function applyPendingMovieToRate() {
  if (!pendingMovieToRate || !evaluationState.initialized) return;
  const movieInput = qs('#rating-movie-search');
  const clearBtn = qs('#rating-movie-clear');
  const selectedLabel = qs('#rating-movie-selected');
  const results = qs('#rating-movie-results');
  if (!movieInput || !selectedLabel) return;

  evaluationState.selectedMovie = pendingMovieToRate;
  movieInput.value = pendingMovieToRate.title;
  if (clearBtn) clearBtn.hidden = false;
  if (results) results.hidden = true;
  selectedLabel.textContent = 'Film sélectionné : ' + pendingMovieToRate.title;
  selectedLabel.classList.remove('muted');
  pendingMovieToRate = null;
}

/* ------------------------------------------------------------
   4. Interface 1 – Catalogue
   ------------------------------------------------------------ */

const catalogueState = { search: '', genre: '', page: 1, pages: 1 };
let catalogueRequestId = 0;

function initCatalogue() {
  const searchInput = qs('#catalogue-search');
  const searchClear = qs('#catalogue-search-clear');
  const resetBtn = qs('#catalogue-reset');
  const prevBtn = qs('#catalogue-prev');
  const nextBtn = qs('#catalogue-next');
  const status = qs('#catalogue-status');
  const pillsContainer = qs('#catalogue-genre-pills');

  if (pillsContainer) {
    pillsContainer.addEventListener('wheel', e => {
      if (pillsContainer.scrollWidth > pillsContainer.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        pillsContainer.scrollLeft += e.deltaY;
      }
    }, { passive: false });
  }

  function syncClearButton() {
    if (searchClear) searchClear.hidden = searchInput.value.length === 0;
  }

  const triggerSearch = debounce(() => {
    catalogueState.search = searchInput.value.trim();
    catalogueState.page = 1;
    loadCatalogue();
  }, 260);

  searchInput.addEventListener('input', () => {
    syncClearButton();
    triggerSearch();
  });

  searchInput.addEventListener('keydown', e => {
    if (e.key === 'Escape' && searchInput.value) {
      e.preventDefault();
      searchInput.value = '';
      syncClearButton();
      catalogueState.search = '';
      catalogueState.page = 1;
      loadCatalogue();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      catalogueState.search = searchInput.value.trim();
      catalogueState.page = 1;
      loadCatalogue();
    }
  });

  if (searchClear) {
    searchClear.addEventListener('click', () => {
      searchInput.value = '';
      syncClearButton();
      catalogueState.search = '';
      catalogueState.page = 1;
      loadCatalogue();
      searchInput.focus();
    });
  }

  resetBtn.addEventListener('click', () => {
    searchInput.value = '';
    syncClearButton();
    catalogueState.search = '';
    catalogueState.genre = '';
    catalogueState.page = 1;
    updateActiveGenrePill('');
    if (pillsContainer) pillsContainer.scrollTo({ left: 0, behavior: 'smooth' });
    loadCatalogue();
  });

  prevBtn.addEventListener('click', () => {
    if (catalogueState.page > 1) { catalogueState.page -= 1; loadCatalogue(); }
  });
  nextBtn.addEventListener('click', () => {
    if (catalogueState.page < catalogueState.pages) { catalogueState.page += 1; loadCatalogue(); }
  });

  getGenres()
    .then(list => {
      renderGenrePills(list);
    })
    .catch(err => setStatus(status, 'Genres indisponibles : ' + err.message, 'error'));

  loadCatalogue();
}

function renderGenrePills(genres) {
  const container = qs('#catalogue-genre-pills');
  if (!container) return;
  clear(container);

  const makePill = (value, label) => {
    const btn = el('button', {
      type: 'button',
      class: 'genre-pill' + (catalogueState.genre === value ? ' is-active' : ''),
      dataset: { genre: value },
      text: label
    });
    btn.addEventListener('click', () => {
      catalogueState.genre = value;
      catalogueState.page = 1;
      updateActiveGenrePill(value);
      btn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      loadCatalogue();
    });
    return btn;
  };

  container.appendChild(makePill('', 'Tous les genres'));
  genres.forEach(g => container.appendChild(makePill(g, g)));
}

function updateActiveGenrePill(activeGenre) {
  document.querySelectorAll('#catalogue-genre-pills .genre-pill').forEach(pill => {
    pill.classList.toggle('is-active', pill.dataset.genre === activeGenre);
  });
}

function renderCatalogueSkeletons(grid, count = 10) {
  clear(grid);
  for (let i = 0; i < count; i++) {
    grid.appendChild(el('div', { class: 'skeleton-card', 'aria-hidden': 'true' }, [
      el('div', { class: 'skeleton-poster' }),
      el('div', { class: 'skeleton-body' }, [
        el('div', { class: 'skeleton-line' }),
        el('div', { class: 'skeleton-line short' })
      ])
    ]));
  }
}

function renderCatalogueHero(movie) {
  const hero = qs('#catalogue-hero');
  if (!hero) return;
  clear(hero);

  if (!movie) {
    hero.hidden = true;
    return;
  }

  const { title, year } = parseTitle(movie.title);
  const backdrop = el('div', { class: 'hero-backdrop' });
  backdrop.style.background = gradientFor(title + movie.movieId);

  const tag = el('span', { class: 'hero-tag' }, [
    el('span', { class: 'hero-tag-dot' }),
    el('span', { text: catalogueState.genre ? ('Sélection • ' + catalogueState.genre) : 'À la une • Catalogue' })
  ]);

  const meta = el('div', { class: 'hero-meta' });
  if (year) meta.appendChild(el('span', { class: 'hero-year', text: year }));
  meta.appendChild(genreBadges(movie.genres, 4));

  const detailsBtn = el('button', {
    class: 'btn btn-light',
    type: 'button',
    onClick: () => openMovieModal(movie.movieId)
  }, [playIconSvg(), el('span', { text: 'Voir la fiche' })]);

  const rateBtn = el('button', {
    class: 'btn btn-secondary',
    type: 'button',
    text: '★ Noter ce film',
    onClick: () => jumpToRateMovie(movie)
  });

  hero.appendChild(backdrop);
  hero.appendChild(el('div', { class: 'hero-scrim' }));
  hero.appendChild(el('div', { class: 'hero-ring', 'aria-hidden': 'true' }));
  hero.appendChild(el('div', { class: 'hero-watermark', text: initialsFor(title), 'aria-hidden': 'true' }));
  hero.appendChild(el('div', { class: 'hero-content' }, [
    tag,
    el('h2', { class: 'hero-title', text: title }),
    meta,
    el('div', { class: 'hero-actions' }, [detailsBtn, rateBtn])
  ]));

  hero.hidden = false;
}

async function loadCatalogue() {
  const reqId = ++catalogueRequestId;
  const grid = qs('#catalogue-grid');
  const prevBtn = qs('#catalogue-prev');
  const nextBtn = qs('#catalogue-next');
  const pageInfo = qs('#catalogue-pageinfo');
  const countBadge = qs('#catalogue-count');
  const status = qs('#catalogue-status');
  const spinner = qs('#catalogue-search-spinner');

  setStatus(status, '', '');
  if (spinner) spinner.hidden = false;
  const skeletonTimer = setTimeout(() => {
    if (reqId === catalogueRequestId) renderCatalogueSkeletons(grid, 10);
  }, 150);

  const params = new URLSearchParams();
  if (catalogueState.search) params.set('search', catalogueState.search);
  if (catalogueState.genre) params.set('genre', catalogueState.genre);
  params.set('page', String(catalogueState.page));

  try {
    const data = await api('/api/movies?' + params.toString());
    clearTimeout(skeletonTimer);
    if (reqId !== catalogueRequestId) return;

    catalogueState.pages = Math.max(data.pages || 1, 1);
    if (catalogueState.page > catalogueState.pages) {
      catalogueState.page = catalogueState.pages;
      return loadCatalogue();
    }

    if (countBadge) {
      if (typeof data.total === 'number') {
        countBadge.textContent = formatNumber(data.total) + ' film' + (data.total > 1 ? 's' : '');
        countBadge.hidden = false;
      } else {
        countBadge.hidden = true;
      }
    }

    clear(grid);
    if (!data.movies || data.movies.length === 0) {
      renderCatalogueHero(null);
      grid.appendChild(el('div', { class: 'empty' }, [
        el('p', { class: 'empty-title', text: 'Aucun film trouvé' }),
        el('p', { class: 'muted', text: 'Aucun film ne correspond à votre recherche ou au genre sélectionné.' })
      ]));
    } else {
      renderCatalogueHero(data.movies[0]);
      data.movies.forEach(movie => {
        grid.appendChild(movieCard(movie));
      });
    }
  } catch (err) {
    clearTimeout(skeletonTimer);
    if (reqId !== catalogueRequestId) return;
    renderCatalogueHero(null);
    clear(grid);
    grid.appendChild(el('p', { class: 'empty error', text: 'Erreur : ' + err.message }));
  } finally {
    clearTimeout(skeletonTimer);
    if (reqId === catalogueRequestId && spinner) spinner.hidden = true;
  }

  prevBtn.disabled = catalogueState.page <= 1;
  nextBtn.disabled = catalogueState.page >= catalogueState.pages;
  pageInfo.textContent = 'Page ' + catalogueState.page + ' / ' + catalogueState.pages;
}

function buildPosterNode(title, year, seed, score, rank) {
  const poster = el('div', { class: 'card-poster' });
  poster.style.background = gradientFor(seed);

  if (rank) {
    poster.appendChild(el('span', { class: 'card-rank-chip', text: '#' + rank }));
  } else if (year) {
    poster.appendChild(el('span', { class: 'poster-year-chip', text: year }));
  }

  if (score !== undefined && score !== null) {
    poster.appendChild(el('span', { class: 'card-score', text: '★ ' + Number(score).toFixed(1) }));
  }

  poster.appendChild(el('span', { class: 'poster-monogram', text: initialsFor(title) }));

  poster.appendChild(el('div', { class: 'card-hover-overlay' }, [
    el('span', { class: 'play-circle' }, [playIconSvg()]),
    el('span', { class: 'hover-label', text: 'Voir les détails' })
  ]));

  return poster;
}

function movieCard(movie) {
  const { title, year } = parseTitle(movie.title);
  const card = el('article', { class: 'movie-card', tabindex: '0', role: 'button', 'aria-label': title });

  const poster = buildPosterNode(title, year, title + movie.movieId, movie.averageRating);

  const body = el('div', { class: 'card-body' });
  body.appendChild(el('h3', { class: 'card-title', text: title }));
  if (year) {
    body.appendChild(el('p', { class: 'card-meta-line', text: year }));
  }
  body.appendChild(genreBadges(movie.genres, 2));

  card.appendChild(poster);
  card.appendChild(body);

  card.addEventListener('click', () => openMovieModal(movie.movieId));
  card.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openMovieModal(movie.movieId);
    }
  });
  return card;
}

/* ------------------------------------------------------------
   5. Modale – détails d'un film
   ------------------------------------------------------------ */

let modalCloseTimer = null;

function openMovieModal(movieId) {
  const modal = qs('#modal');
  const titleNode = qs('#modal-title');
  const body = qs('#modal-body');

  if (modalCloseTimer) {
    clearTimeout(modalCloseTimer);
    modalCloseTimer = null;
  }
  modal.classList.remove('is-closing');
  modal.hidden = false;
  document.body.classList.add('modal-open');
  titleNode.textContent = 'Détails du film';
  clear(body);
  body.appendChild(el('div', { style: 'padding:40px 30px; text-align:center' }, [
    el('p', { class: 'status is-loading', text: 'Chargement des détails…' })
  ]));

  api('/api/movies/' + encodeURIComponent(movieId))
    .then(movie => {
      const { title, year } = parseTitle(movie.title);
      titleNode.textContent = title;
      clear(body);

      const hero = el('div', { class: 'modal-hero' });
      hero.style.background = gradientFor(title + movie.movieId);

      const metaRow = el('div', { class: 'modal-meta-row' });
      if (year) metaRow.appendChild(el('span', { class: 'hero-year', text: year }));
      metaRow.appendChild(el('span', { class: 'badge', text: 'Film #' + movie.movieId }));

      hero.appendChild(el('span', { class: 'modal-hero-monogram', text: initialsFor(title), 'aria-hidden': 'true' }));
      hero.appendChild(el('div', { class: 'modal-hero-content' }, [
        el('h3', { class: 'modal-movie-title', text: title }),
        metaRow
      ]));

      const detailsBody = el('div', { class: 'modal-details-body' });
      detailsBody.appendChild(genreBadges(movie.genres));

      const ratingBox = el('div', { class: 'modal-rating-box' });
      if (movie.averageRating) {
        ratingBox.appendChild(el('div', { class: 'modal-rating-main' }, [
          el('span', { class: 'modal-score-num', text: movie.averageRating.toFixed(2) }),
          el('div', {}, [
            el('div', { class: 'modal-stars', text: starsFor(movie.averageRating) }),
            el('div', { class: 'muted', style: 'font-size:13px', text: `${formatNumber(movie.ratingsCount || 0)} évaluation(s)` })
          ])
        ]));
      } else {
        ratingBox.appendChild(el('span', { class: 'muted', text: 'Aucune évaluation enregistrée pour ce film.' }));
      }

      const actionsRow = el('div', { class: 'modal-actions-row' }, [
        el('button', {
          class: 'btn btn-primary',
          type: 'button',
          text: '★ Noter ce film',
          onClick: () => jumpToRateMovie(movie)
        }),
        el('button', {
          class: 'btn btn-secondary',
          type: 'button',
          text: 'Fermer',
          onClick: closeModal
        })
      ]);

      detailsBody.appendChild(ratingBox);
      detailsBody.appendChild(actionsRow);

      body.appendChild(hero);
      body.appendChild(detailsBody);
    })
    .catch(err => {
      clear(body);
      body.appendChild(el('div', { style: 'padding:30px' }, [
        el('p', { class: 'empty error', text: 'Impossible de charger les détails : ' + err.message })
      ]));
    });
}

function closeModal() {
  const modal = qs('#modal');
  if (!modal || modal.hidden || modal.classList.contains('is-closing')) return;
  modal.classList.add('is-closing');
  document.body.classList.remove('modal-open');
  modalCloseTimer = setTimeout(() => {
    modal.hidden = true;
    modal.classList.remove('is-closing');
    modalCloseTimer = null;
  }, 190);
}

/* ------------------------------------------------------------
   6. Interface 2 – Évaluation
   ------------------------------------------------------------ */

const evaluationState = { selectedMovie: null, rating: 3, initialized: false };
let ratingSearchRequestId = 0;

function buildSvgStar(fillRatio, clipId) {
  const svgNS = 'http://www.w3.org/2000/svg';
  const starPath = 'M12 2.2l2.92 5.92 6.53.95-4.72 4.6 1.11 6.5L12 17.1l-5.84 3.07 1.11-6.5-4.72-4.6 6.53-.95L12 2.2z';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');

  const bg = document.createElementNS(svgNS, 'path');
  bg.setAttribute('d', starPath);
  bg.setAttribute('class', 'star-bg');
  svg.appendChild(bg);

  if (fillRatio > 0) {
    if (fillRatio < 1) {
      const defs = document.createElementNS(svgNS, 'defs');
      const clip = document.createElementNS(svgNS, 'clipPath');
      clip.setAttribute('id', clipId);
      const rect = document.createElementNS(svgNS, 'rect');
      rect.setAttribute('x', '0');
      rect.setAttribute('y', '0');
      rect.setAttribute('width', String(24 * fillRatio));
      rect.setAttribute('height', '24');
      clip.appendChild(rect);
      defs.appendChild(clip);
      svg.appendChild(defs);
    }
    const fg = document.createElementNS(svgNS, 'path');
    fg.setAttribute('d', starPath);
    fg.setAttribute('class', 'star-fg');
    if (fillRatio < 1) fg.setAttribute('clip-path', `url(#${clipId})`);
    svg.appendChild(fg);
  }
  return svg;
}

function initEvaluation() {
  if (evaluationState.initialized) return;
  evaluationState.initialized = true;

  const userSelect = qs('#rating-user');
  const movieInput = qs('#rating-movie-search');
  const movieClear = qs('#rating-movie-clear');
  const movieSpinner = qs('#rating-movie-spinner');
  const results = qs('#rating-movie-results');
  const selectedLabel = qs('#rating-movie-selected');
  const starsPicker = qs('#rating-stars-picker');
  const saveBtn = qs('#rating-save');

  enhanceSelect(userSelect, { searchable: true, searchPlaceholder: 'Rechercher un ID utilisateur…' });

  let hoverRating = null;

  function setRatingValue(val) {
    evaluationState.rating = val;
    if (starsPicker) starsPicker.setAttribute('aria-valuenow', String(val));
  }

  function renderStarPicker(displayVal) {
    if (!starsPicker) return;
    clear(starsPicker);
    const val = parseFloat(displayVal) || 0;
    const hoveredStarIdx = hoverRating !== null ? Math.ceil(hoverRating) : -1;

    for (let i = 1; i <= 5; i++) {
      let ratio = 0;
      if (val >= i) ratio = 1;
      else if (val >= i - 0.5) ratio = 0.5;

      const slot = el('span', {
        class: 'star-slot' + (i === hoveredStarIdx ? ' is-hovered' : ''),
        dataset: { star: String(i) }
      }, [buildSvgStar(ratio, `star-half-${i}-${ratio}`)]);

      slot.addEventListener('mousemove', e => {
        const rect = slot.getBoundingClientRect();
        const isLeftHalf = (e.clientX - rect.left) < (rect.width / 2);
        const nextHover = isLeftHalf ? (i - 0.5) : i;
        if (hoverRating !== nextHover) {
          hoverRating = nextHover;
          renderStarPicker(hoverRating);
        }
      });

      slot.addEventListener('click', e => {
        const rect = slot.getBoundingClientRect();
        const isLeftHalf = (e.clientX - rect.left) < (rect.width / 2);
        const chosen = isLeftHalf ? (i - 0.5) : i;
        setRatingValue(chosen);
        hoverRating = null;
        renderStarPicker(chosen);
      });

      starsPicker.appendChild(slot);
    }

    starsPicker.appendChild(el('span', { class: 'star-live-badge' }, [
      el('span', { text: val.toFixed(1) }),
      el('span', { class: 'star-live-max', text: '/ 5' })
    ]));
  }

  if (starsPicker) {
    starsPicker.addEventListener('mouseleave', () => {
      if (hoverRating !== null) {
        hoverRating = null;
        renderStarPicker(evaluationState.rating);
      }
    });

    starsPicker.addEventListener('keydown', e => {
      const current = evaluationState.rating || 3;
      let next = null;
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = Math.min(5, current + 0.5);
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = Math.max(0.5, current - 0.5);
      if (next !== null) {
        e.preventDefault();
        setRatingValue(next);
        renderStarPicker(next);
      }
    });
  }

  renderStarPicker(evaluationState.rating);

  fillUserSelect(userSelect);

  userSelect.addEventListener('change', () => {
    syncUserSelects(userSelect.value);
  });

  let pickerItems = [];
  let pickerHighlighted = -1;

  function syncMovieClear() {
    if (movieClear) movieClear.hidden = movieInput.value.length === 0;
  }

  function setResultsOpen(open) {
    results.hidden = !open;
    movieInput.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (!open) pickerHighlighted = -1;
  }

  function highlightPickerItem(idx) {
    pickerItems.forEach((btn, i) => btn.classList.toggle('is-highlighted', i === idx));
    pickerHighlighted = idx;
    if (pickerItems[idx]) pickerItems[idx].scrollIntoView({ block: 'nearest' });
  }

  function setSelectedMovie(movie) {
    evaluationState.selectedMovie = movie;
    if (movie) {
      selectedLabel.textContent = 'Film sélectionné : ' + movie.title;
      selectedLabel.classList.remove('muted');
    } else {
      selectedLabel.textContent = 'Aucun film sélectionné.';
      selectedLabel.classList.add('muted');
    }
  }

  const debouncedMovieSearch = debounce(() => searchMoviesForRating(), 260);

  movieInput.addEventListener('input', () => {
    syncMovieClear();
    debouncedMovieSearch();
  });

  movieInput.addEventListener('focus', () => {
    if (!evaluationState.selectedMovie && movieInput.value.trim().length >= 2 && pickerItems.length > 0) {
      setResultsOpen(true);
    }
  });

  movieInput.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      if (!results.hidden) {
        e.preventDefault();
        setResultsOpen(false);
      } else if (movieInput.value) {
        e.preventDefault();
        movieInput.value = '';
        syncMovieClear();
        setSelectedMovie(null);
      }
      return;
    }

    if (results.hidden || pickerItems.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      highlightPickerItem((pickerHighlighted + 1) % pickerItems.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      highlightPickerItem(pickerHighlighted <= 0 ? pickerItems.length - 1 : pickerHighlighted - 1);
    } else if (e.key === 'Enter' && pickerHighlighted >= 0 && pickerItems[pickerHighlighted]) {
      e.preventDefault();
      pickerItems[pickerHighlighted].click();
    }
  });

  if (movieClear) {
    movieClear.addEventListener('click', () => {
      movieInput.value = '';
      syncMovieClear();
      setSelectedMovie(null);
      clear(results);
      pickerItems = [];
      setResultsOpen(false);
      movieInput.focus();
    });
  }

  document.addEventListener('click', e => {
    if (!e.target.closest('.picker')) setResultsOpen(false);
  });

  async function searchMoviesForRating() {
    const reqId = ++ratingSearchRequestId;
    const query = movieInput.value.trim();
    setSelectedMovie(null);
    clear(results);
    pickerItems = [];

    if (query.length < 2) {
      setResultsOpen(false);
      return;
    }

    if (movieSpinner) movieSpinner.hidden = false;
    try {
      const data = await api('/api/movies?search=' + encodeURIComponent(query) + '&page=1');
      if (reqId !== ratingSearchRequestId) return;

      clear(results);
      pickerItems = [];
      if (!data.movies || data.movies.length === 0) {
        results.appendChild(el('li', { class: 'picker-empty', text: 'Aucun film trouvé.' }));
      } else {
        data.movies.slice(0, 8).forEach((movie, idx) => {
          const { title, year } = parseTitle(movie.title);
          const swatch = el('span', { class: 'picker-swatch' });
          swatch.style.background = gradientFor(title + movie.movieId);

          const button = el('button', { class: 'picker-btn', type: 'button', role: 'option' }, [
            el('span', { class: 'picker-left' }, [
              swatch,
              el('span', { class: 'picker-title', text: title })
            ]),
            year ? el('span', { class: 'picker-year', text: year }) : null
          ]);

          button.addEventListener('mouseenter', () => highlightPickerItem(idx));
          button.addEventListener('click', () => {
            setSelectedMovie({ movieId: movie.movieId, title });
            movieInput.value = title;
            syncMovieClear();
            setResultsOpen(false);
          });
          pickerItems.push(button);
          results.appendChild(el('li', {}, [button]));
        });
      }
      setResultsOpen(true);
    } catch (err) {
      if (reqId !== ratingSearchRequestId) return;
      setResultsOpen(false);
      showToast('Recherche impossible : ' + err.message, 'error');
    } finally {
      if (reqId === ratingSearchRequestId && movieSpinner) movieSpinner.hidden = true;
    }
  }

  saveBtn.addEventListener('click', async () => {
    const userId = parseInt(userSelect.value, 10);
    const movie = evaluationState.selectedMovie;
    const rating = evaluationState.rating;

    if (!userId) return showToast('Veuillez choisir un utilisateur.', 'error');
    if (!movie) return showToast('Veuillez sélectionner un film.', 'error');
    if (!(rating >= 0.5 && rating <= 5)) return showToast('Note invalide (0,5 à 5).', 'error');

    saveBtn.disabled = true;
    try {
      await api('/api/ratings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, movieId: movie.movieId, rating })
      });
      showToast('Note enregistrée pour « ' + movie.title + ' ».', 'success');
      loadUserRatings();
      movieInput.value = '';
      syncMovieClear();
      setSelectedMovie(null);
    } catch (err) {
      showToast('Échec de l\'enregistrement : ' + err.message, 'error');
    } finally {
      saveBtn.disabled = false;
    }
  });

  setSelectedMovie(null);
  applyPendingMovieToRate();
}

async function loadUserRatings() {
  const userSelect = qs('#rating-user');
  const table = qs('#ratings-table');
  const tbody = qs('#ratings-tbody');
  const empty = qs('#ratings-empty');
  const countBadge = qs('#ratings-count');
  const userId = parseInt(userSelect.value, 10);

  clear(tbody);
  empty.className = 'empty';

  if (!userId) {
    table.hidden = true;
    empty.hidden = false;
    if (countBadge) countBadge.hidden = true;
    empty.textContent = 'Sélectionnez un utilisateur pour afficher ses évaluations.';
    return;
  }

  try {
    const ratings = await api('/api/users/' + userId + '/ratings');
    clear(tbody);

    if (!ratings || ratings.length === 0) {
      table.hidden = true;
      empty.hidden = false;
      if (countBadge) countBadge.hidden = true;
      empty.textContent = 'Cet utilisateur n\'a encore évalué aucun film.';
      return;
    }

    empty.hidden = true;
    table.hidden = false;
    if (countBadge) {
      countBadge.textContent = formatNumber(ratings.length) + ' note' + (ratings.length > 1 ? 's' : '');
      countBadge.hidden = false;
    }
    ratings.forEach(rating => tbody.appendChild(ratingRow(rating, userId)));
  } catch (err) {
    table.hidden = true;
    empty.hidden = false;
    if (countBadge) countBadge.hidden = true;
    empty.textContent = 'Erreur : ' + err.message;
    empty.classList.add('error');
  }
}

function ratingRow(rating, userId) {
  const { title, year } = parseTitle(rating.title);
  const row = el('tr');

  const miniPoster = el('span', { class: 'mini-poster', text: initialsFor(title) });
  miniPoster.style.background = gradientFor(title + rating.movieId);

  const titleBtn = el('button', {
    type: 'button',
    class: 'btn-ghost',
    style: 'border:none; background:transparent; color:#fff; font-weight:600; padding:0; text-align:left; cursor:pointer;',
    text: title + (year ? ` (${year})` : ''),
    onClick: () => openMovieModal(rating.movieId)
  });

  row.appendChild(el('td', { class: 'col-title' }, [
    el('div', { class: 'movie-cell-wrap' }, [miniPoster, titleBtn])
  ]));

  const ratingCell = el('td', { class: 'cell-rating' }, [
    el('span', { class: 'rating-pill', text: '★ ' + formatRating(rating.rating) })
  ]);
  row.appendChild(ratingCell);
  row.appendChild(el('td', { class: 'muted', text: formatDate(rating.timestamp) }));

  const actions = el('td', { class: 'col-actions' });
  const editBtn = el('button', { class: 'btn btn-sm btn-secondary', type: 'button', text: 'Modifier' });
  const deleteBtn = el('button', { class: 'btn btn-sm btn-danger', type: 'button', text: 'Supprimer' });
  actions.appendChild(editBtn);
  actions.appendChild(deleteBtn);
  row.appendChild(actions);

  editBtn.addEventListener('click', () => startRatingEdit(row, ratingCell, actions, editBtn, deleteBtn, rating, userId));
  deleteBtn.addEventListener('click', () => deleteUserRating(deleteBtn, rating, userId));

  return row;
}

function startRatingEdit(row, ratingCell, actions, editBtn, deleteBtn, rating, userId) {
  if (row.classList.contains('is-editing')) return;
  row.classList.add('is-editing');
  editBtn.disabled = true;
  deleteBtn.disabled = true;

  clear(ratingCell);
  const select = el('select', { class: 'inline-select' });
  RATING_VALUES.forEach(v => select.appendChild(el('option', { value: String(v), text: formatRating(v) })));
  select.value = String(rating.rating);
  ratingCell.appendChild(select);
  const inlineCtrl = enhanceSelect(select, { searchable: false, variant: 'inline' });

  const okBtn = el('button', { class: 'btn btn-sm btn-primary', type: 'button', text: 'Enregistrer' });
  const cancelBtn = el('button', { class: 'btn btn-sm btn-ghost', type: 'button', text: 'Annuler' });

  const originalActions = Array.from(actions.children);
  clear(actions);
  actions.appendChild(okBtn);
  actions.appendChild(cancelBtn);

  cancelBtn.addEventListener('click', () => {
    if (inlineCtrl) inlineCtrl.destroy();
    clear(actions);
    originalActions.forEach(node => actions.appendChild(node));
    clear(ratingCell);
    ratingCell.appendChild(el('span', { class: 'rating-pill', text: '★ ' + formatRating(rating.rating) }));
    editBtn.disabled = false;
    deleteBtn.disabled = false;
    row.classList.remove('is-editing');
  });

  okBtn.addEventListener('click', async () => {
    const newRating = parseFloat(select.value);
    okBtn.disabled = true;
    cancelBtn.disabled = true;
    try {
      await api('/api/ratings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, movieId: rating.movieId, rating: newRating })
      });
      if (inlineCtrl) inlineCtrl.destroy();
      showToast('Note modifiée.', 'success');
      loadUserRatings();
    } catch (err) {
      showToast('Échec de la modification : ' + err.message, 'error');
      okBtn.disabled = false;
      cancelBtn.disabled = false;
    }
  });
}

async function deleteUserRating(button, rating, userId) {
  const { title } = parseTitle(rating.title);

  const confirmed = await showConfirm(`Supprimer l'évaluation de « ${title} » (${formatRating(rating.rating)}) ?`);
  if (!confirmed) return;

  button.disabled = true;
  try {
    await api('/api/ratings/' + userId + '/' + rating.movieId, { method: 'DELETE' });
    showToast('Évaluation supprimée.', 'success');
    loadUserRatings();
  } catch (err) {
    showToast('Échec de la suppression : ' + err.message, 'error');
    button.disabled = false;
  }
}

function showConfirm(text) {
  return new Promise(resolve => {
    const modal = el('div', { class: 'modal' });
    const cleanup = result => {
      document.removeEventListener('keydown', onKey);
      modal.remove();
      resolve(result);
    };
    const onKey = e => {
      if (e.key === 'Escape') cleanup(false);
    };
    const content = el('div', { class: 'modal-content', role: 'alertdialog', 'aria-modal': 'true' }, [
      el('h3', { text: 'Confirmation', style: 'margin-bottom:12px; font-size:20px;' }),
      el('p', { class: 'muted', text, style: 'margin-bottom:24px; line-height:1.6;' }),
      el('div', { style: 'display:flex; gap:12px; justify-content:flex-end' }, [
        el('button', { class: 'btn btn-secondary', type: 'button', text: 'Annuler', onclick: () => cleanup(false) }),
        el('button', { class: 'btn btn-danger', type: 'button', text: 'Supprimer', onclick: () => cleanup(true) })
      ])
    ]);
    modal.addEventListener('click', e => {
      if (e.target === modal) cleanup(false);
    });
    document.addEventListener('keydown', onKey);
    modal.appendChild(content);
    document.body.appendChild(modal);
  });
}

/* ------------------------------------------------------------
   7. Interface 3 – Recommandations
   ------------------------------------------------------------ */

function initRecommendations() {
  const userSelect = qs('#reco-user');
  enhanceSelect(userSelect, { searchable: true, searchPlaceholder: 'Rechercher un ID utilisateur…' });
  fillUserSelect(userSelect);
  qs('#reco-generate').addEventListener('click', generateRecommendations);

  userSelect.addEventListener('change', () => {
    syncUserSelects(userSelect.value);
  });
}

async function generateRecommendations() {
  const userSelect = qs('#reco-user');
  const generateBtn = qs('#reco-generate');
  const spotlight = qs('#reco-spotlight');
  const grid = qs('#reco-grid');
  const status = qs('#reco-status');
  const badge = qs('#reco-mode');
  const userId = parseInt(userSelect.value, 10);

  if (!userId) {
    showToast('Veuillez choisir un utilisateur.', 'error');
    badge.hidden = true;
    return;
  }

  generateBtn.disabled = true;
  badge.hidden = true;
  if (spotlight) { clear(spotlight); spotlight.hidden = true; }
  setStatus(status, '', '');
  renderCatalogueSkeletons(grid, 8);

  try {
    const data = await api('/api/recommendations/' + userId);
    clear(grid);

    const collaborative = data.mode === 'collaborative';
    badge.textContent = collaborative ? 'Recommandations personnalisées' : 'Tendances populaires';
    badge.className = 'mode-badge ' + (collaborative ? 'badge-collab' : 'badge-popular');
    badge.hidden = false;

    if (!data.recommendations || data.recommendations.length === 0) {
      grid.appendChild(el('p', { class: 'empty', text: 'Aucune recommandation disponible.' }));
    } else {
      const [topReco, ...rest] = data.recommendations;
      renderRecommendationSpotlight(topReco);
      rest.forEach((reco, idx) => {
        grid.appendChild(recommendationCard(reco, idx + 2));
      });
      showToast(`${formatNumber(data.recommendations.length)} recommandation(s) pour l'utilisateur ${data.userId}.`, 'info');
    }
  } catch (err) {
    if (spotlight) { clear(spotlight); spotlight.hidden = true; }
    clear(grid);
    grid.appendChild(el('p', { class: 'empty error', text: 'Erreur : ' + err.message }));
  } finally {
    generateBtn.disabled = false;
  }
}

function renderRecommendationSpotlight(reco) {
  const container = qs('#reco-spotlight');
  if (!container || !reco) return;
  clear(container);

  const { title, year } = parseTitle(reco.title);
  const poster = el('div', { class: 'spotlight-poster' });
  poster.style.background = gradientFor(title + reco.movieId);
  poster.appendChild(el('span', { class: 'poster-monogram', text: initialsFor(title) }));

  const topRow = el('div', { class: 'spotlight-top' }, [
    el('span', { class: 'spotlight-badge', text: '#1 Recommandé pour vous' }),
    reco.score ? el('span', { class: 'spotlight-score', text: '★ ' + Number(reco.score).toFixed(2) + ' / 5' }) : null,
    year ? el('span', { class: 'hero-year', text: year }) : null
  ]);

  const actions = el('div', { class: 'spotlight-actions' }, [
    el('button', {
      class: 'btn btn-light',
      type: 'button',
      onClick: e => { e.stopPropagation(); openMovieModal(reco.movieId); }
    }, [playIconSvg(), el('span', { text: 'Voir la fiche' })]),
    el('button', {
      class: 'btn btn-secondary',
      type: 'button',
      text: '★ Noter ce film',
      onClick: e => { e.stopPropagation(); jumpToRateMovie(reco); }
    })
  ]);

  const card = el('article', { class: 'spotlight-card', onClick: () => openMovieModal(reco.movieId) }, [
    poster,
    el('div', { class: 'spotlight-body' }, [
      topRow,
      el('h2', { class: 'spotlight-title', text: title }),
      reco.reason ? el('p', { class: 'reco-reason', text: reco.reason }) : null,
      genreBadges(reco.genres, 4),
      actions
    ])
  ]);

  container.appendChild(card);
  container.hidden = false;
}

function recommendationCard(reco, rank) {
  const { title, year } = parseTitle(reco.title);
  const card = el('article', { class: 'movie-card', tabindex: '0', role: 'button', 'aria-label': title });

  const poster = buildPosterNode(title, year, title + reco.movieId, reco.score, rank);

  const body = el('div', { class: 'card-body' });
  body.appendChild(el('h3', { class: 'card-title', text: title }));
  if (year) {
    body.appendChild(el('p', { class: 'card-meta-line', text: year }));
  }

  if (reco.reason) {
    body.appendChild(el('p', { class: 'reco-reason', text: reco.reason }));
  }

  body.appendChild(genreBadges(reco.genres, 2));

  card.appendChild(poster);
  card.appendChild(body);

  card.addEventListener('click', () => openMovieModal(reco.movieId));
  card.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openMovieModal(reco.movieId);
    }
  });
  return card;
}

/* ------------------------------------------------------------
   8. Interface 4 – Statistiques
   ------------------------------------------------------------ */

function initStats() {
  const container = qs('#view-statistiques');
  if (!container) return;

  const counters = container.querySelectorAll('.counter-value');
  counters.forEach(c => { c.textContent = '…'; });

  api('/api/stats')
    .then(data => {
      qs('#stat-movies').textContent = formatNumber(data.movies || 0);
      qs('#stat-users').textContent = formatNumber(data.users || 0);
      qs('#stat-ratings').textContent = formatNumber(data.ratings || 0);
      renderGenreBars(data.topGenres || []);
      renderTopMovies(data.topMovies || []);
    })
    .catch(err => showToast('Impossible de charger les statistiques : ' + err.message, 'error'));
}

function renderGenreBars(items) {
  const container = qs('#genre-bars');
  if (!container) return;
  clear(container);

  if (!items.length) {
    container.appendChild(el('p', { class: 'empty', text: 'Aucune donnée de genres disponible.' }));
    return;
  }

  const max = Math.max(...items.map(item => item.count));
  items.forEach(item => {
    const percentage = max > 0 ? (item.count / max) * 100 : 0;
    const barRow = el('div', { class: 'bar-row' });

    const label = el('div', { class: 'bar-header' }, [
      el('span', { text: item.genre }),
      el('span', { class: 'muted', text: formatNumber(item.count) + ' films' })
    ]);

    const track = el('div', { class: 'bar-track' });
    const fill = el('div', { class: 'bar-fill', style: { width: percentage + '%' } });

    track.appendChild(fill);
    barRow.appendChild(label);
    barRow.appendChild(track);
    container.appendChild(barRow);
  });
}

function renderTopMovies(items) {
  const tbody = qs('#top-movies-tbody');
  const empty = qs('#top-movies-empty');
  clear(tbody);

  if (!items.length) {
    empty.hidden = false;
    return;
  }
  empty.hidden = true;

  items.forEach((movie, index) => {
    const { title, year } = parseTitle(movie.title);
    const rank = index + 1;
    const rankClass = rank <= 3 ? `rank-pill rank-${rank}` : 'rank-pill';

    const miniPoster = el('span', { class: 'mini-poster', text: initialsFor(title) });
    miniPoster.style.background = gradientFor(title + movie.movieId);

    const titleCell = el('td', { class: 'col-title' }, [
      el('div', { class: 'movie-cell-wrap' }, [
        miniPoster,
        el('div', {}, [
          el('span', { text: title }),
          year ? el('span', { class: 'muted', style: 'margin-left:6px; font-size:12px', text: '(' + year + ')' }) : ''
        ])
      ])
    ]);

    const average = typeof movie.average === 'number' ? movie.average.toFixed(2) : movie.average;
    const row = el('tr', { class: 'is-clickable', title: 'Voir la fiche du film' }, [
      el('td', { class: 'col-rank' }, [el('span', { class: rankClass, text: '#' + rank })]),
      titleCell,
      el('td', { class: 'cell-rating' }, [el('span', { class: 'rating-pill', text: '★ ' + average })]),
      el('td', { class: 'muted', text: formatNumber(movie.count) })
    ]);

    if (movie.movieId) {
      row.addEventListener('click', () => openMovieModal(movie.movieId));
    }
    tbody.appendChild(row);
  });
}

/* ------------------------------------------------------------
   9. Initialisation
   ------------------------------------------------------------ */

document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('.nav-item').forEach(button => {
    button.addEventListener('click', () => showView(button.dataset.view));
  });

  const brandLink = qs('#brand-link');
  if (brandLink) {
    brandLink.addEventListener('click', e => {
      e.preventDefault();
      showView('catalogue');
    });
  }

  const headerUserPill = qs('#header-user-pill');
  if (headerUserPill) {
    headerUserPill.addEventListener('click', () => showView('evaluation'));
  }

  let savedUser = null;
  try { savedUser = sessionStorage.getItem('last_user'); } catch (e) {}
  if (savedUser) updateHeaderProfile(savedUser);

  qs('#modal-close').addEventListener('click', closeModal);
  qs('#modal').addEventListener('click', event => {
    if (event.target === qs('#modal')) closeModal();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !qs('#modal').hidden) closeModal();
  });

  const hash = window.location.hash.slice(1);
  const views = ['catalogue', 'evaluation', 'recommandations', 'statistiques'];
  if (views.includes(hash)) {
    showView(hash);
  } else {
    showView('catalogue');
  }
});
