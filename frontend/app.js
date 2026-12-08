/* ============================================================
   MovieRecom – logique de l'application (JavaScript vanilla)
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
    node.appendChild(typeof child === 'object' ? child : document.createTextNode(String(child)));
  });
  return node;
}

function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }

function debounce(fn, delay) {
  let timer = null;
  return function (...args) {
    clearTimeout(timer);
    timer = setTimeout(() => fn.apply(this, args), delay);
  };
}

/** Sépare "Toy Story (1995)" en { title: "Toy Story", year: "1995" }. */
function parseTitle(raw) {
  const value = String(raw || '');
  const match = value.match(/^(.*?)\s*\((\d{4})\)\s*$/);
  if (match) return { title: match[1].trim() || value, year: match[2] };
  return { title: value, year: '' };
}

function initialsFor(title) {
  const words = String(title).replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

/** Dégradé déterministe (couleur stable) à partir d'un texte. */
function gradientFor(seed) {
  let hash = 0;
  const text = String(seed);
  for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) % 360;
  const h1 = hash;
  const h2 = (hash + 45) % 360;
  return 'linear-gradient(135deg, hsl(' + h1 + ', 52%, 33%), hsl(' + h2 + ', 58%, 17%))';
}

const RATING_VALUES = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];

const formatRating = value => Number(value).toFixed(1) + ' / 5';
const formatNumber = value => Number(value).toLocaleString('fr-FR');
const formatDate = timestamp => new Date(timestamp * 1000).toLocaleDateString('fr-FR');

/** "★★★☆☆" – représentation en étoiles d'une note sur 5. */
function starsFor(value) {
  const rounded = Math.round(value * 2) / 2;
  let stars = '';
  for (let i = 1; i <= 5; i++) stars += (i <= rounded ? '★' : '☆');
  return stars;
}

function setStatus(node, text, type) {
  node.textContent = text || '';
  node.className = 'status' + (type ? ' is-' + type : '');
}

function setMessage(node, type, text) {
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

function posterFor(seed, label, options = {}) {
  const poster = el('div', { class: 'poster' + (options.large ? ' poster-lg' : '') });
  poster.style.background = gradientFor(seed);
  poster.appendChild(el('span', { class: 'poster-initials', text: label }));
  if (options.year) poster.appendChild(el('span', { class: 'poster-year', text: options.year }));
  if (options.tag) poster.appendChild(el('span', { class: 'score-tag', text: options.tag }));
  return poster;
}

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
    })
    .catch(err => {
      clear(select);
      select.appendChild(el('option', { value: '', text: 'Utilisateurs indisponibles' }));
      console.error('Chargement des utilisateurs impossible :', err.message);
    });
}

/* ------------------------------------------------------------
   3. Navigation (4 onglets, sans rechargement)
   ------------------------------------------------------------ */

const initializedViews = new Set();

function showView(name) {
  document.querySelectorAll('.nav-item').forEach(btn => {
    const active = btn.dataset.view === name;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  document.querySelectorAll('.view').forEach(section => {
    section.classList.toggle('is-active', section.id === 'view-' + name);
  });

  if (!initializedViews.has(name)) {
    initializedViews.add(name);
    if (name === 'catalogue') initCatalogue();
    else if (name === 'evaluation') initEvaluation();
    else if (name === 'recommandations') initRecommendations();
    else if (name === 'statistiques') initStats();
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/* ------------------------------------------------------------
   4. Interface 1 – Catalogue
   ------------------------------------------------------------ */

const catalogueState = { search: '', genre: '', page: 1, pages: 1 };

function initCatalogue() {
  const searchInput = qs('#catalogue-search');
  const genreSelect = qs('#catalogue-genre');
  const resetBtn = qs('#catalogue-reset');
  const prevBtn = qs('#catalogue-prev');
  const nextBtn = qs('#catalogue-next');
  const status = qs('#catalogue-status');

  searchInput.addEventListener('input', debounce(() => {
    catalogueState.search = searchInput.value.trim();
    catalogueState.page = 1;
    loadCatalogue();
  }, 300));

  genreSelect.addEventListener('change', () => {
    catalogueState.genre = genreSelect.value;
    catalogueState.page = 1;
    loadCatalogue();
  });

  resetBtn.addEventListener('click', () => {
    searchInput.value = '';
    genreSelect.value = '';
    catalogueState.search = '';
    catalogueState.genre = '';
    catalogueState.page = 1;
    loadCatalogue();
  });

  prevBtn.addEventListener('click', () => {
    if (catalogueState.page > 1) { catalogueState.page -= 1; loadCatalogue(); }
  });
  nextBtn.addEventListener('click', () => {
    if (catalogueState.page < catalogueState.pages) { catalogueState.page += 1; loadCatalogue(); }
  });

  getGenres()
    .then(list => list.forEach(g => genreSelect.appendChild(el('option', { value: g, text: g }))))
    .catch(err => setStatus(status, 'Genres indisponibles : ' + err.message, 'error'));

  loadCatalogue();
}

async function loadCatalogue() {
  const grid = qs('#catalogue-grid');
  const status = qs('#catalogue-status');
  const prevBtn = qs('#catalogue-prev');
  const nextBtn = qs('#catalogue-next');
  const pageInfo = qs('#catalogue-pageinfo');

  clear(grid);
  grid.classList.add('is-loading');
  setStatus(status, 'Chargement des films…', 'loading');

  const params = new URLSearchParams();
  if (catalogueState.search) params.set('search', catalogueState.search);
  if (catalogueState.genre) params.set('genre', catalogueState.genre);
  params.set('page', String(catalogueState.page));

  try {
    const data = await api('/api/movies?' + params.toString());
    catalogueState.pages = Math.max(data.pages || 1, 1);
    if (catalogueState.page > catalogueState.pages) {
      catalogueState.page = catalogueState.pages;
      return loadCatalogue();
    }

    clear(grid);
    if (!data.movies || data.movies.length === 0) {
      grid.appendChild(el('p', { class: 'empty', text: 'Aucun film ne correspond à votre recherche.' }));
    } else {
      data.movies.forEach(movie => grid.appendChild(movieCard(movie)));
    }
    setStatus(status, formatNumber(data.total || 0) + ' film(s) trouvé(s).', 'info');
  } catch (err) {
    clear(grid);
    grid.appendChild(el('p', { class: 'empty error', text: 'Impossible de charger le catalogue : ' + err.message }));
    setStatus(status, '', null);
  } finally {
    grid.classList.remove('is-loading');
  }

  prevBtn.disabled = catalogueState.page <= 1;
  nextBtn.disabled = catalogueState.page >= catalogueState.pages;
  pageInfo.textContent = 'Page ' + catalogueState.page + ' / ' + catalogueState.pages;
}

function movieCard(movie) {
  const { title, year } = parseTitle(movie.title);
  const card = el('button', { class: 'movie-card', type: 'button' });
  card.appendChild(posterFor(title + movie.movieId, initialsFor(title), { year }));

  const body = el('div', { class: 'card-body' });
  body.appendChild(el('h3', { class: 'card-title', text: title }));
  body.appendChild(el('div', { class: 'card-meta' }, [year ? 'Année : ' + year : 'Année inconnue']));
  body.appendChild(genreBadges(movie.genres, 3));
  card.appendChild(body);

  card.addEventListener('click', () => openMovieModal(movie.movieId));
  return card;
}

/* ------------------------------------------------------------
   5. Modale – détails d'un film
   ------------------------------------------------------------ */

function openMovieModal(movieId) {
  const modal = qs('#modal');
  const titleNode = qs('#modal-title');
  const body = qs('#modal-body');

  modal.hidden = false;
  document.body.classList.add('modal-open');
  titleNode.textContent = 'Détails du film';
  clear(body);
  body.appendChild(el('p', { class: 'status is-loading', text: 'Chargement des détails…' }));

  api('/api/movies/' + encodeURIComponent(movieId))
    .then(movie => {
      const { title, year } = parseTitle(movie.title);
      titleNode.textContent = 'Fiche du film';
      clear(body);

      const info = el('div', { class: 'modal-info' });
      info.appendChild(el('h3', { class: 'modal-movie-title', text: title }));
      if (year) info.appendChild(el('p', { class: 'muted', text: 'Année : ' + year }));
      info.appendChild(genreBadges(movie.genres));

      const ratingLine = el('div', { class: 'modal-rating' });
      if (movie.averageRating === null || movie.averageRating === undefined) {
        ratingLine.appendChild(el('span', { class: 'muted', text: 'Aucune évaluation pour le moment' }));
      } else {
        ratingLine.appendChild(el('span', { class: 'rating-value', text: movie.averageRating.toFixed(2) + ' / 5' }));
        ratingLine.appendChild(el('span', { class: 'rating-stars', text: starsFor(movie.averageRating) }));
      }
      info.appendChild(ratingLine);
      info.appendChild(el('p', { class: 'muted', text: formatNumber(movie.ratingsCount || 0) + ' évaluation(s)' }));

      body.appendChild(el('div', { class: 'modal-head' }, [
        posterFor(title + movie.movieId, initialsFor(title), { large: true }),
        info
      ]));
    })
    .catch(err => {
      clear(body);
      body.appendChild(el('p', { class: 'empty error', text: 'Impossible de charger les détails : ' + err.message }));
    });
}

function closeModal() {
  qs('#modal').hidden = true;
  document.body.classList.remove('modal-open');
}

/* ------------------------------------------------------------
   6. Interface 2 – Évaluation
   ------------------------------------------------------------ */

const evaluationState = { selectedMovie: null, initialized: false };

function initEvaluation() {
  if (evaluationState.initialized) return;
  evaluationState.initialized = true;

  const userSelect = qs('#rating-user');
  const movieInput = qs('#rating-movie-search');
  const results = qs('#rating-movie-results');
  const selectedLabel = qs('#rating-movie-selected');
  const ratingSelect = qs('#rating-value');
  const saveBtn = qs('#rating-save');
  const message = qs('#rating-message');

  RATING_VALUES.forEach(v => ratingSelect.appendChild(el('option', { value: String(v), text: formatRating(v) })));
  ratingSelect.value = '3';

  fillUserSelect(userSelect);

  userSelect.addEventListener('change', loadUserRatings);
  movieInput.addEventListener('input', debounce(() => searchMoviesForRating(), 300));
  document.addEventListener('click', e => {
    if (!e.target.closest('.picker')) results.hidden = true;
  });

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

  async function searchMoviesForRating() {
    const query = movieInput.value.trim();
    setSelectedMovie(null);
    clear(results);

    if (query.length < 2) { results.hidden = true; return; }

    try {
      const data = await api('/api/movies?search=' + encodeURIComponent(query) + '&page=1');
      clear(results);
      if (!data.movies || data.movies.length === 0) {
        results.appendChild(el('li', { class: 'picker-empty', text: 'Aucun film trouvé.' }));
      } else {
        data.movies.slice(0, 8).forEach(movie => {
          const { title, year } = parseTitle(movie.title);
          const button = el('button', { class: 'picker-btn', type: 'button' });
          button.appendChild(el('span', { text: title }));
          if (year) button.appendChild(el('span', { class: 'picker-year', text: year }));
          button.addEventListener('click', () => {
            setSelectedMovie({ movieId: movie.movieId, title: title });
            movieInput.value = title;
            results.hidden = true;
          });
          results.appendChild(el('li', {}, [button]));
        });
      }
      results.hidden = false;
    } catch (err) {
      results.hidden = true;
      setMessage(message, 'error', 'Recherche impossible : ' + err.message);
    }
  }

  saveBtn.addEventListener('click', async () => {
    const userId = parseInt(userSelect.value, 10);
    const movie = evaluationState.selectedMovie;
    const rating = parseFloat(ratingSelect.value);

    if (!userId) return setMessage(message, 'error', 'Veuillez choisir un utilisateur.');
    if (!movie) return setMessage(message, 'error', 'Veuillez sélectionner un film.');
    if (!(rating >= 0.5 && rating <= 5)) return setMessage(message, 'error', 'Note invalide (0,5 à 5).');

    saveBtn.disabled = true;
    setMessage(message, 'loading', 'Enregistrement…');
    try {
      await api('/api/ratings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, movieId: movie.movieId, rating })
      });
      setMessage(message, 'success', 'Note ' + formatRating(rating) + ' enregistrée pour « ' + movie.title + ' ».');
      loadUserRatings();
    } catch (err) {
      setMessage(message, 'error', 'Échec de l\'enregistrement : ' + err.message);
    } finally {
      saveBtn.disabled = false;
    }
  });

  setSelectedMovie(null);
}

async function loadUserRatings() {
  const userSelect = qs('#rating-user');
  const table = qs('#ratings-table');
  const tbody = qs('#ratings-tbody');
  const empty = qs('#ratings-empty');
  const status = qs('#ratings-status');
  const userId = parseInt(userSelect.value, 10);

  clear(tbody);
  empty.className = 'empty';

  if (!userId) {
    table.hidden = true;
    empty.hidden = false;
    empty.textContent = 'Sélectionnez un utilisateur pour afficher ses évaluations.';
    setStatus(status, '', null);
    return;
  }

  setStatus(status, 'Chargement des évaluations…', 'loading');

  try {
    const ratings = await api('/api/users/' + userId + '/ratings');
    clear(tbody);

    if (!ratings || ratings.length === 0) {
      table.hidden = true;
      empty.hidden = false;
      empty.textContent = 'Cet utilisateur n\'a encore évalué aucun film.';
      setStatus(status, '', null);
      return;
    }

    empty.hidden = true;
    table.hidden = false;
    ratings.forEach(rating => tbody.appendChild(ratingRow(rating, userId)));
    setStatus(status, formatNumber(ratings.length) + ' évaluation(s) affichée(s) (100 plus récentes).', 'info');
  } catch (err) {
    table.hidden = true;
    empty.hidden = false;
    empty.textContent = 'Impossible de charger les évaluations : ' + err.message;
    empty.classList.add('error');
    setStatus(status, '', null);
  }
}

function ratingRow(rating, userId) {
  const { title } = parseTitle(rating.title);
  const row = el('tr');

  row.appendChild(el('td', { class: 'col-title', text: title }));
  const ratingCell = el('td', { class: 'cell-rating', text: formatRating(rating.rating) });
  row.appendChild(ratingCell);
  row.appendChild(el('td', { class: 'muted', text: formatDate(rating.timestamp) }));

  const actions = el('td', { class: 'col-actions' });
  const editBtn = el('button', { class: 'btn btn-sm btn-ghost', type: 'button', text: 'Modifier' });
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

  const okBtn = el('button', { class: 'btn btn-sm btn-primary', type: 'button', text: 'Enregistrer' });
  const cancelBtn = el('button', { class: 'btn btn-sm btn-ghost', type: 'button', text: 'Annuler' });

  const originalActions = Array.from(actions.children);
  clear(actions);
  actions.appendChild(okBtn);
  actions.appendChild(cancelBtn);

  cancelBtn.addEventListener('click', () => {
    clear(actions);
    originalActions.forEach(node => actions.appendChild(node));
    clear(ratingCell);
    ratingCell.textContent = formatRating(rating.rating);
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
      setMessage(qs('#rating-message'), 'success', 'Note modifiée : ' + formatRating(newRating) + '.');
      loadUserRatings();
    } catch (err) {
      setMessage(qs('#rating-message'), 'error', 'Échec de la modification : ' + err.message);
      okBtn.disabled = false;
      cancelBtn.disabled = false;
    }
  });
}

async function deleteUserRating(button, rating, userId) {
  const { title } = parseTitle(rating.title);
  if (!window.confirm('Supprimer votre évaluation (' + formatRating(rating.rating) + ') de « ' + title + ' » ?')) return;

  button.disabled = true;
  try {
    await api('/api/ratings/' + userId + '/' + rating.movieId, { method: 'DELETE' });
    setMessage(qs('#rating-message'), 'success', 'Évaluation supprimée.');
    loadUserRatings();
  } catch (err) {
    setMessage(qs('#rating-message'), 'error', 'Échec de la suppression : ' + err.message);
    button.disabled = false;
  }
}

/* ------------------------------------------------------------
   7. Interface 3 – Recommandations
   ------------------------------------------------------------ */

function initRecommendations() {
  const userSelect = qs('#reco-user');
  fillUserSelect(userSelect);
  qs('#reco-generate').addEventListener('click', generateRecommendations);
}

async function generateRecommendations() {
  const userSelect = qs('#reco-user');
  const generateBtn = qs('#reco-generate');
  const grid = qs('#reco-grid');
  const status = qs('#reco-status');
  const badge = qs('#reco-mode');
  const userId = parseInt(userSelect.value, 10);

  if (!userId) {
    setStatus(status, 'Veuillez choisir un utilisateur.', 'error');
    badge.hidden = true;
    return;
  }

  generateBtn.disabled = true;
  badge.hidden = true;
  clear(grid);
  grid.classList.add('is-loading');
  setStatus(status, 'Calcul des recommandations…', 'loading');

  try {
    const data = await api('/api/recommendations/' + userId);
    clear(grid);

    const collaborative = data.mode === 'collaborative';
    badge.textContent = collaborative ? 'Filtrage collaboratif – Neo4j' : 'Films populaires';
    badge.className = 'mode-badge ' + (collaborative ? 'badge-collab' : 'badge-popular');
    badge.hidden = false;

    if (!data.recommendations || data.recommendations.length === 0) {
      grid.appendChild(el('p', { class: 'empty', text: 'Aucune recommandation disponible pour cet utilisateur.' }));
      setStatus(status, '', null);
    } else {
      data.recommendations.forEach(reco => grid.appendChild(recommendationCard(reco)));
      setStatus(status, formatNumber(data.recommendations.length) + ' recommandation(s) pour l\'utilisateur ' + data.userId + '.', 'info');
    }
  } catch (err) {
    clear(grid);
    grid.appendChild(el('p', { class: 'empty error', text: 'Impossible de générer les recommandations : ' + err.message }));
    setStatus(status, '', null);
  } finally {
    generateBtn.disabled = false;
    grid.classList.remove('is-loading');
  }
}

function recommendationCard(reco) {
  const { title, year } = parseTitle(reco.title);
  const score = typeof reco.score === 'number' ? reco.score.toFixed(2) + ' / 5' : String(reco.score || '');
  const card = el('button', { class: 'movie-card', type: 'button' });
  card.appendChild(posterFor(title + reco.movieId, initialsFor(title), { tag: score }));

  const body = el('div', { class: 'card-body' });
  body.appendChild(el('h3', { class: 'card-title', text: title }));
  if (year) body.appendChild(el('div', { class: 'card-meta' }, ['Année : ' + year]));
  body.appendChild(genreBadges(reco.genres, 3));
  if (reco.reason) body.appendChild(el('p', { class: 'reco-reason', text: reco.reason }));
  card.appendChild(body);

  card.addEventListener('click', () => openMovieModal(reco.movieId));
  return card;
}

/* ------------------------------------------------------------
   8. Interface 4 – Statistiques
   ------------------------------------------------------------ */

function initStats() {
  const status = qs('#stats-status');
  setStatus(status, 'Chargement des statistiques…', 'loading');

  api('/api/stats')
    .then(data => {
      qs('#stat-movies').textContent = formatNumber(data.movies);
      qs('#stat-users').textContent = formatNumber(data.users);
      qs('#stat-ratings').textContent = formatNumber(data.ratings);
      renderGenreBars(data.topGenres || []);
      renderTopMovies(data.topMovies || []);
      setStatus(status, '', null);
    })
    .catch(err => setStatus(status, 'Impossible de charger les statistiques : ' + err.message, 'error'));
}

function renderGenreBars(items) {
  const container = qs('#genre-bars');
  clear(container);

  if (!items.length) {
    container.appendChild(el('p', { class: 'empty', text: 'Aucune donnée de genres disponible.' }));
    return;
  }

  const max = Math.max.apply(null, items.map(item => item.count));
  items.forEach(item => {
    const fill = el('div', { class: 'bar-fill' });
    fill.style.width = (max > 0 ? (item.count / max) * 100 : 0) + '%';
    container.appendChild(el('div', { class: 'bar-row' }, [
      el('span', { class: 'bar-label', text: item.genre }),
      el('div', { class: 'bar-track' }, [fill]),
      el('span', { class: 'bar-value', text: formatNumber(item.count) })
    ]));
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
    const titleCell = el('td', { class: 'col-title' }, [
      el('span', { text: title }),
      year ? el('span', { class: 'muted', text: ' (' + year + ')' }) : ''
    ]);
    const average = typeof movie.average === 'number' ? movie.average.toFixed(2) + ' / 5' : movie.average;
    tbody.appendChild(el('tr', {}, [
      el('td', { class: 'col-rank', text: '#' + (index + 1) }),
      titleCell,
      el('td', { class: 'cell-rating', text: average }),
      el('td', { class: 'muted', text: formatNumber(movie.count) })
    ]));
  });
}

/* ------------------------------------------------------------
   9. Initialisation
   ------------------------------------------------------------ */

document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('.nav-item').forEach(button => {
    button.addEventListener('click', () => showView(button.dataset.view));
  });

  qs('#modal-close').addEventListener('click', closeModal);
  qs('#modal').addEventListener('click', event => {
    if (event.target === qs('#modal')) closeModal();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !qs('#modal').hidden) closeModal();
  });

  showView('catalogue');
});
