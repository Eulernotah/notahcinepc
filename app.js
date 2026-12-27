/* ============================================================================
 * NOTAH CINE TV - Desktop PC / Notebook (Electron) v2.0
 * Login com DNS livre + Busca Global + Configurações (+18 PIN 0000, HLS/TS, VLC)
 * + Favoritos/Recentes + Modal IMDb + config.json remoto + Kids sem PPV
 * ============================================================================ */

const REMOTE_CONFIG_URL = 'https://raw.githubusercontent.com/Eulernotah/Notahcinecomplete/main/config.json';

const KIDS_KEYWORDS = [
  'kids', 'kid', 'infantil', 'desenho', 'desenhos', 'cartoon',
  'disney', 'pixar', 'dreamworks', 'nickelodeon', 'nick', 'gloob',
  'discovery kids', 'boomerang', 'baby', 'crianca', 'animacao', 'familia'
];

const DEFAULT_KIDS_LIVE_EXCLUDES = [
  'ppv', 'disney+', 'disney plus', 'futebol', 'football', 'esporte', 'esportes',
  'sport', 'sports', 'ufc', 'combate', 'premiere', 'espn', 'nba', 'nfl',
  'jogos', 'anime', 'animes', 'tokusatsu', 'dorama', 'adulto', 'xxx',
  '+18', '18+', 'porno', 'terror', 'horror', 'luta', 'novela'
];

const DEFAULT_KIDS_VOD_EXCLUDES = [
  'ppv', 'futebol', 'esporte', 'esportes', 'ufc', 'combate',
  'anime', 'animes', 'tokusatsu', 'dorama', 'adulto', 'xxx',
  '+18', '18+', 'porno', 'terror', 'horror'
];

const ADULT_KEYWORDS = [
  '+18', '18+', 'adulto', 'adultos', 'adult', 'xxx', 'porno', 'sexo',
  'sex ', ' sexy', 'erotic', 'erotico', 'playboy', 'prive', 'brazzers',
  'xvideos', 'onlyfans', 'hot ', 'canal adulto', 'filmes adultos', 'sensual'
];

const ANIME_KEYWORDS = [
  'anime', 'animes', 'tokusatsu', 'tokusatsus', 'kamen rider',
  'super sentai', 'ultraman', 'power rangers', 'jaspion', 'jiraiya',
  'changeman', 'jiban', 'metal hero'
];

const CAT_FAVORITES = '__FAVORITES__';
const CAT_RECENTS = '__RECENTS__';

const STORAGE_SESSION = 'notah_pc_session_v1';
const STORAGE_HISTORY = 'notah_pc_history_v1';
const STORAGE_SETTINGS = 'notah_pc_settings_v2';
const STORAGE_LIBRARY = 'notah_pc_library_v2';
const STORAGE_POPUP = 'notah_pc_popup_v1';

const state = {
  session: null, // { dns, user, pass, expDate }
  remoteConfig: {
    showFeaturedLive: false,
    splitContinueWatching: true,
    sections: [],
    kidsExclude: [],
    popup: null
  },
  activeContinueTab: 'todos',
  liveCats: [],
  vodCats: [],
  seriesCats: [],
  liveChannels: [],
  filteredLiveChannels: [],
  selectedLiveCatId: null,
  selectedLiveChannel: null,
  moviesList: [],
  currentMoviesCatId: null,
  seriesList: [],
  currentSeriesCatId: null,
  latestData: { loaded: false, loading: false, movies: [], series: [], live: [], all: [], hasTimestamps: false },
  latestTab: 'ALL',
  kidsData: { loaded: false, channels: [], cartoons24h: [], movies: [], series: [] },
  kidsTab: 'channels',
  hubConfig: { title: 'ANIMES & TOKUSATSU', color: '#FF6B1A', keywords: ANIME_KEYWORDS, strictOnly: true },
  hubData: { movies: [], series: [] },
  hubTab: 'ALL',
  heroPool: [],
  heroIndex: 0,
  heroTimer: null,
  miniHls: null,
  miniMpegts: null,
  mainHls: null,
  mainMpegts: null,
  playerContext: null,
  historySaveTimer: null,
  nextEpCountdownTimer: null,
  nextEpDismissedForUrl: null
};

const $ = (id) => document.getElementById(id);

function normalizeText(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showToast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.add('hidden'), 3200);
}

function normalizeDns(raw) {
  let s = (raw || '').trim();
  if (!s) return '';
  if (!/^https?:\/\//i.test(s)) s = 'http://' + s;
  return s.replace(/\/+$/, '');
}

/* ================= CONFIGURAÇÕES & CONTROLE PARENTAL ================= */
function getSettings() {
  const defaults = {
    parentalEnabled: true,
    parentalPin: '0000',
    streamFormat: 'm3u8', // 'm3u8' | 'ts'
    playerMode: 'INTERNAL' // 'INTERNAL' | 'VLC'
  };
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_SETTINGS) || 'null');
    return { ...defaults, ...(saved || {}) };
  } catch {
    return defaults;
  }
}

function saveSettings(partial) {
  const next = { ...getSettings(), ...partial };
  localStorage.setItem(STORAGE_SETTINGS, JSON.stringify(next));
  return next;
}

function isAdultText(name) {
  const norm = normalizeText(name);
  if (!norm) return false;
  return ADULT_KEYWORDS.some((kw) => norm.includes(kw)) ||
    /\b(xxx|18\+|\+18|porno|adulto|adultos|sexo)\b/.test(norm);
}

/* ================= FAVORITOS & RECENTES (PERSISTENTE) ================= */
function getLibrary() {
  const empty = { favChannels: [], favMovies: [], recentMovies: [], favSeries: [], recentSeries: [] };
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_LIBRARY) || 'null');
    return { ...empty, ...(saved || {}) };
  } catch {
    return empty;
  }
}

function saveLibrary(lib) {
  localStorage.setItem(STORAGE_LIBRARY, JSON.stringify(lib));
}

function isChannelFav(streamId) {
  return getLibrary().favChannels.some((c) => String(c.stream_id) === String(streamId));
}

function toggleChannelFav(ch) {
  const lib = getLibrary();
  const exists = lib.favChannels.some((c) => String(c.stream_id) === String(ch.stream_id));
  if (exists) {
    lib.favChannels = lib.favChannels.filter((c) => String(c.stream_id) !== String(ch.stream_id));
  } else {
    lib.favChannels.unshift({ stream_id: ch.stream_id, name: ch.name, stream_icon: ch.stream_icon || '' });
  }
  saveLibrary(lib);
  return !exists;
}

function isMovieFav(id) {
  return getLibrary().favMovies.some((m) => String(m.stream_id) === String(id));
}

function toggleMovieFav(item) {
  const lib = getLibrary();
  const exists = lib.favMovies.some((m) => String(m.stream_id) === String(item.id));
  if (exists) {
    lib.favMovies = lib.favMovies.filter((m) => String(m.stream_id) !== String(item.id));
  } else {
    lib.favMovies.unshift({
      stream_id: item.id,
      name: item.title,
      stream_icon: item.image || '',
      container_extension: item.ext || 'mp4'
    });
  }
  saveLibrary(lib);
  return !exists;
}

function addRecentMovie(item) {
  const lib = getLibrary();
  lib.recentMovies = lib.recentMovies.filter((m) => String(m.stream_id) !== String(item.id));
  lib.recentMovies.unshift({
    stream_id: item.id,
    name: item.title,
    stream_icon: item.image || '',
    container_extension: item.ext || 'mp4'
  });
  lib.recentMovies = lib.recentMovies.slice(0, 30);
  saveLibrary(lib);
}

function isSeriesFav(id) {
  return getLibrary().favSeries.some((s) => String(s.series_id) === String(id));
}

function toggleSeriesFav(item) {
  const lib = getLibrary();
  const exists = lib.favSeries.some((s) => String(s.series_id) === String(item.id));
  if (exists) {
    lib.favSeries = lib.favSeries.filter((s) => String(s.series_id) !== String(item.id));
  } else {
    lib.favSeries.unshift({
      series_id: item.id,
      name: item.title,
      cover: item.image || '',
      plot: item.plot || ''
    });
  }
  saveLibrary(lib);
  return !exists;
}

function addRecentSeries(item) {
  const lib = getLibrary();
  lib.recentSeries = lib.recentSeries.filter((s) => String(s.series_id) !== String(item.id));
  lib.recentSeries.unshift({
    series_id: item.id,
    name: item.title,
    cover: item.image || '',
    plot: item.plot || ''
  });
  lib.recentSeries = lib.recentSeries.slice(0, 30);
  saveLibrary(lib);
}

function clearAllRecentsAndHistory() {
  localStorage.removeItem(STORAGE_HISTORY);
  const lib = getLibrary();
  lib.recentMovies = [];
  lib.recentSeries = [];
  saveLibrary(lib);
  renderHomeContinueRow();
  renderContinueGrid();
}

/* ================= XTREAM API & CONFIG REMOTO ================= */
async function xtreamGet(action, extra = '') {
  const { dns, user, pass } = state.session;
  const base = `${dns}/player_api.php?username=${encodeURIComponent(user)}&password=${encodeURIComponent(pass)}`;
  const url = action ? `${base}&action=${action}${extra}` : base;
  const res = await window.notahApi.getJson(url);
  if (!res.ok) return null;
  return res.data;
}

function buildLiveUrl(streamId, extOverride = null) {
  const { dns, user, pass } = state.session;
  const ext = extOverride || getSettings().streamFormat || 'm3u8';
  return `${dns}/live/${encodeURIComponent(user)}/${encodeURIComponent(pass)}/${streamId}.${ext}`;
}

function getLiveUrlPair(streamId) {
  const pref = getSettings().streamFormat || 'm3u8';
  const fallback = pref === 'ts' ? 'm3u8' : 'ts';
  return {
    url: buildLiveUrl(streamId, pref),
    fallbackUrl: buildLiveUrl(streamId, fallback)
  };
}

function buildVodUrl(streamId, ext = 'mp4') {
  const { dns, user, pass } = state.session;
  return `${dns}/movie/${encodeURIComponent(user)}/${encodeURIComponent(pass)}/${streamId}.${ext || 'mp4'}`;
}

function buildSeriesEpisodeUrl(epId, ext = 'mp4') {
  const { dns, user, pass } = state.session;
  return `${dns}/series/${encodeURIComponent(user)}/${encodeURIComponent(pass)}/${epId}.${ext || 'mp4'}`;
}

async function fetchRemoteConfig() {
  try {
    const res = await window.notahApi.getJson(`${REMOTE_CONFIG_URL}?t=${Date.now()}`);
    if (res.ok && res.data && typeof res.data === 'object') {
      const obj = res.data;
      state.remoteConfig = {
        showFeaturedLive: Boolean(obj.mostrar_tv_destaque),
        splitContinueWatching: obj.continuar_assistindo_dividido !== false,
        sections: Array.isArray(obj.secoes_home) ? obj.secoes_home : [],
        kidsExclude: Array.isArray(obj.kids_excluir) ? obj.kids_excluir.map((k) => normalizeText(k).trim()).filter(Boolean) : [],
        popup: obj.popup || null
      };
    }
  } catch {}
}

function maybeShowRemotePopup() {
  const p = state.remoteConfig.popup;
  if (!p || !p.ativo) return;
  if (!p.mensagem && !p.imagem_url) return;
  const lastId = localStorage.getItem(STORAGE_POPUP) || '';
  if (p.mostrar_uma_vez !== false && lastId === String(p.id || 'aviso_01')) return;

  $('remotePopupTitle').textContent = p.titulo || 'Aviso NOTAH CINE TV';
  $('remotePopupMsg').textContent = p.mensagem || '';
  const img = $('remotePopupImg');
  if (p.imagem_url) {
    img.src = p.imagem_url;
    img.classList.remove('hidden');
  } else {
    img.classList.add('hidden');
  }
  const ack = () => {
    localStorage.setItem(STORAGE_POPUP, String(p.id || 'aviso_01'));
    $('remotePopupModal').classList.add('hidden');
  };
  $('btnAckRemotePopup').onclick = ack;
  $('btnCloseRemotePopup').onclick = ack;
  $('remotePopupModal').classList.remove('hidden');
}

/* ================= LOGIN (DNS LIVRE) ================= */
async function handleLogin() {
  const dns = normalizeDns($('dnsInput').value);
  const user = $('userInput').value.trim();
  const pass = $('passInput').value.trim();
  const errEl = $('loginError');
  errEl.classList.add('hidden');

  if (!dns || !user || !pass) {
    errEl.textContent = 'Preencha DNS, Usuário e Senha para entrar.';
    errEl.classList.remove('hidden');
    return;
  }

  const btn = $('btnLogin');
  btn.disabled = true;
  btn.textContent = 'CONECTANDO...';

  try {
    const url = `${dns}/player_api.php?username=${encodeURIComponent(user)}&password=${encodeURIComponent(pass)}`;
    const res = await window.notahApi.getJson(url);
    const info = res?.data?.user_info;

    if (!res.ok || !info || String(info.auth) === '0') {
      throw new Error('Usuário, senha ou DNS inválidos. Verifique os dados e tente novamente.');
    }

    state.session = {
      dns,
      user,
      pass,
      status: info.status || 'Active',
      expDate: info.exp_date || ''
    };

    if ($('rememberCheck').checked) {
      localStorage.setItem(STORAGE_SESSION, JSON.stringify(state.session));
    } else {
      localStorage.removeItem(STORAGE_SESSION);
    }

    enterApp();
  } catch (err) {
    errEl.textContent = err.message || 'Falha ao conectar no servidor.';
    errEl.classList.remove('hidden');
  } finally {
    btn.disabled = false;
    btn.textContent = 'ENTRAR';
  }
}

function enterApp() {
  $('loginScreen').classList.add('hidden');
  $('appShell').classList.remove('hidden');

  const host = state.session.dns.replace(/^https?:\/\//i, '');
  $('accountBadge').textContent = `${state.session.user} • ${host}`;

  switchTab('home');
  loadInitialCatalog();
  if (!state.updateCheckedOnce) {
    state.updateCheckedOnce = true;
    setTimeout(() => checkForAppUpdate(true), 3000);
  }
}

function logout() {
  stopAllPlayers();
  clearInterval(state.heroTimer);
  localStorage.removeItem(STORAGE_SESSION);
  state.session = null;
  state.liveCats = [];
  state.vodCats = [];
  state.seriesCats = [];
  state.selectedLiveCatId = null;
  state.selectedLiveChannel = null;
  state.moviesList = [];
  state.seriesList = [];
  state.latestData = { loaded: false, loading: false, movies: [], series: [], live: [], all: [], hasTimestamps: false };
  state.latestTab = 'ALL';
  state.kidsData = { loaded: false, channels: [], cartoons24h: [], movies: [], series: [] };
  $('appShell').classList.add('hidden');
  $('loginScreen').classList.remove('hidden');
}

/* ================= NAVIGATION ================= */
function switchTab(tab) {
  document.querySelectorAll('.nav-tab').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === tab);
  });
  document.querySelectorAll('.view').forEach((v) => {
    v.classList.toggle('active', v.id === `view-${tab}`);
  });

  if (tab !== 'live') stopMiniPlayer();

  if (tab === 'live' && state.liveCats.length > 0 && !state.selectedLiveCatId) {
    const firstSafe = state.liveCats.find((c) => !getSettings().parentalEnabled || !isAdultText(c.category_name)) || state.liveCats[0];
    selectLiveCategory(firstSafe);
  }
  if (tab === 'movies' && state.vodCats.length > 0 && state.moviesList.length === 0) {
    const firstSafe = state.vodCats.find((c) => !getSettings().parentalEnabled || !isAdultText(c.category_name)) || state.vodCats[0];
    selectMoviesCategory(firstSafe);
  }
  if (tab === 'series' && state.seriesCats.length > 0 && state.seriesList.length === 0) {
    const firstSafe = state.seriesCats.find((c) => !getSettings().parentalEnabled || !isAdultText(c.category_name)) || state.seriesCats[0];
    selectSeriesCategory(firstSafe);
  }
  if (tab === 'latest') loadLatestAdded(false);
  if (tab === 'kids') loadKidsHub();
  if (tab === 'anime') openStreamingHub('ANIMES & TOKUSATSU', '#FF6B1A', ANIME_KEYWORDS, true);
  if (tab === 'sports') loadSportsToday();
  if (tab === 'continue') renderContinueGrid();
}

/* ================= INITIAL CATALOG & HOME ================= */
async function loadInitialCatalog() {
  await fetchRemoteConfig();
  maybeShowRemotePopup();

  const [liveCats, vodCats, seriesCats] = await Promise.all([
    xtreamGet('get_live_categories'),
    xtreamGet('get_vod_categories'),
    xtreamGet('get_series_categories')
  ]);

  state.liveCats = Array.isArray(liveCats) ? liveCats : [];
  state.vodCats = Array.isArray(vodCats) ? vodCats : [];
  state.seriesCats = Array.isArray(seriesCats) ? seriesCats : [];

  renderLiveCategorySidebar();
  renderMoviesCategorySidebar();
  renderSeriesCategorySidebar();

  loadHomeFeed();
}

function getLiveCatsWithVirtual() {
  return [{ category_id: CAT_FAVORITES, category_name: '⭐ FAVORITOS' }, ...state.liveCats];
}

function getVodCatsWithVirtual() {
  return [
    { category_id: CAT_FAVORITES, category_name: '⭐ FAVORITOS' },
    { category_id: CAT_RECENTS, category_name: '🕒 RECENTES' },
    ...state.vodCats
  ];
}

function getSeriesCatsWithVirtual() {
  return [
    { category_id: CAT_FAVORITES, category_name: '⭐ FAVORITOS' },
    { category_id: CAT_RECENTS, category_name: '🕒 RECENTES' },
    ...state.seriesCats
  ];
}

function renderLiveCategorySidebar(filterQ = '') {
  const cats = getLiveCatsWithVirtual().filter((c) => !filterQ || normalizeText(c.category_name).includes(filterQ));
  renderCategoryList('liveCatList', cats, (cat) => guardAdultCategory(cat.category_name, () => selectLiveCategory(cat)));
}

function renderMoviesCategorySidebar(filterQ = '') {
  const cats = getVodCatsWithVirtual().filter((c) => !filterQ || normalizeText(c.category_name).includes(filterQ));
  renderCategoryList('moviesCatList', cats, (cat) => guardAdultCategory(cat.category_name, () => selectMoviesCategory(cat)));
}

function renderSeriesCategorySidebar(filterQ = '') {
  const cats = getSeriesCatsWithVirtual().filter((c) => !filterQ || normalizeText(c.category_name).includes(filterQ));
  renderCategoryList('seriesCatList', cats, (cat) => guardAdultCategory(cat.category_name, () => selectSeriesCategory(cat)));
}

function guardAdultCategory(catName, onAllowed) {
  if (getSettings().parentalEnabled && isAdultText(catName)) {
    promptParentalPin(`🔒 ${catName}`, onAllowed);
  } else {
    onAllowed();
  }
}

async function loadHomeFeed() {
  renderHomeContinueRow();

  const topVodCat = state.vodCats.find((c) => /lanç|lanc|novidad|2026|2025/i.test(c.category_name)) || state.vodCats[0];
  const topSeriesCat = state.seriesCats.find((c) => /lanç|lanc|netflix|novidad/i.test(c.category_name)) || state.seriesCats[0];
  const animeCat = state.seriesCats.find((c) => {
    const n = normalizeText(c.category_name);
    return (n.includes('anime') || n.includes('tokusatsu')) && !n.includes('dorama');
  });
  const topLiveCat = state.remoteConfig.showFeaturedLive
    ? (state.liveCats.find((c) => /abert|esport|filme|hd/i.test(c.category_name)) || state.liveCats[0])
    : null;

  const [movies, series, animes, lives] = await Promise.all([
    topVodCat ? xtreamGet('get_vod_streams', `&category_id=${topVodCat.category_id}`) : [],
    topSeriesCat ? xtreamGet('get_series', `&category_id=${topSeriesCat.category_id}`) : [],
    animeCat ? xtreamGet('get_series', `&category_id=${animeCat.category_id}`) : [],
    topLiveCat ? xtreamGet('get_live_streams', `&category_id=${topLiveCat.category_id}`) : []
  ]);

  const topMovies = (Array.isArray(movies) ? movies : []).sort((a, b) => b.stream_id - a.stream_id).slice(0, 16);
  const topSeries = (Array.isArray(series) ? series : []).sort((a, b) => b.series_id - a.series_id).slice(0, 16);
  const topAnimes = (Array.isArray(animes) ? animes : []).sort((a, b) => b.series_id - a.series_id).slice(0, 14);
  const topLives = (Array.isArray(lives) ? lives : []).slice(0, 16);

  renderHorizontalPosters('homeMoviesRow', topMovies.map((m) => ({
    id: m.stream_id, title: m.name, image: m.stream_icon, isSeries: false, ext: m.container_extension
  })));
  renderHorizontalPosters('homeSeriesRow', topSeries.map((s) => ({
    id: s.series_id, title: s.name, image: s.cover, isSeries: true, plot: s.plot
  })));

  if (topAnimes.length > 0) {
    $('homeAnimeSection').classList.remove('hidden');
    renderHorizontalPosters('homeAnimeRow', topAnimes.map((a) => ({
      id: a.series_id, title: a.name, image: a.cover, isSeries: true, plot: a.plot
    })));
  }

  if (state.remoteConfig.showFeaturedLive && topLives.length > 0) {
    $('homeLiveSection').classList.remove('hidden');
    const liveRow = $('homeLiveRow');
    liveRow.innerHTML = '';
    topLives.forEach((ch, idx) => {
      const pair = getLiveUrlPair(ch.stream_id);
      liveRow.appendChild(createPosterCard({
        title: ch.name,
        image: ch.stream_icon,
        isLiveCard: true,
        onClick: () => playMediaDispatch({
          ...pair,
          title: ch.name,
          poster: ch.stream_icon,
          isLive: true,
          playlist: topLives,
          index: idx
        })
      }));
    });
  } else {
    $('homeLiveSection').classList.add('hidden');
  }

  // Hero pool
  const pool = [];
  const max = Math.max(topMovies.length, topSeries.length);
  for (let i = 0; i < max; i++) {
    if (topMovies[i]?.stream_icon) {
      pool.push({ id: topMovies[i].stream_id, title: topMovies[i].name, image: topMovies[i].stream_icon, isSeries: false, ext: topMovies[i].container_extension });
    }
    if (topSeries[i]?.cover) {
      pool.push({ id: topSeries[i].series_id, title: topSeries[i].name, image: topSeries[i].cover, isSeries: true, plot: topSeries[i].plot });
    }
  }
  state.heroPool = pool;
  state.heroIndex = 0;
  renderDualHero();
  clearInterval(state.heroTimer);
  state.heroTimer = setInterval(() => {
    if (state.heroPool.length >= 2) {
      state.heroIndex = (state.heroIndex + 2) % state.heroPool.length;
      renderDualHero();
    }
  }, 7000);

  // Carrega seções dinâmicas do config.json
  loadDynamicHomeSections();
}

async function loadDynamicHomeSections() {
  const container = $('homeDynamicSections');
  container.innerHTML = '';
  const sections = state.remoteConfig.sections || [];
  for (const sec of sections) {
    const title = (sec.titulo || '').trim();
    const type = (sec.tipo || 'filmes').toLowerCase();
    const kws = (sec.palavras_chave || []).map((k) => normalizeText(k)).filter(Boolean);
    if (!title || !kws.length) continue;

    let items = [];
    if (type === 'series') {
      const cats = state.seriesCats.filter((c) => kws.some((kw) => normalizeText(c.category_name).includes(kw))).slice(0, 2);
      const lists = await Promise.all(cats.map((c) => xtreamGet('get_series', `&category_id=${c.category_id}`)));
      const seen = new Set();
      items = lists.flat().filter((s) => s && !seen.has(s.series_id) && seen.add(s.series_id))
        .sort((a, b) => b.series_id - a.series_id)
        .slice(0, 15)
        .map((s) => ({ id: s.series_id, title: s.name, image: s.cover, isSeries: true, plot: s.plot }));
    } else {
      const cats = state.vodCats.filter((c) => kws.some((kw) => normalizeText(c.category_name).includes(kw))).slice(0, 3);
      const lists = await Promise.all(cats.map((c) => xtreamGet('get_vod_streams', `&category_id=${c.category_id}`)));
      const seen = new Set();
      items = lists.flat().filter((m) => m && !seen.has(m.stream_id) && seen.add(m.stream_id))
        .sort((a, b) => b.stream_id - a.stream_id)
        .slice(0, 15)
        .map((m) => ({ id: m.stream_id, title: m.name, image: m.stream_icon, isSeries: false, ext: m.container_extension }));
    }

    if (items.length > 0) {
      const secEl = document.createElement('div');
      secEl.className = 'row-section';
      const rowId = `dynRow_${Math.random().toString(36).slice(2, 8)}`;
      secEl.innerHTML = `<h3 class="row-title">${escapeHtml(title)}</h3><div id="${rowId}" class="horizontal-row"></div>`;
      container.appendChild(secEl);
      renderHorizontalPosters(rowId, items);
    }
  }
}

function renderDualHero() {
  if (state.heroPool.length === 0) return;
  const left = state.heroPool[state.heroIndex % state.heroPool.length];
  const right = state.heroPool[(state.heroIndex + 1) % state.heroPool.length];

  $('heroLeftImg').src = left.image || '../assets/logo_notah.png';
  $('heroLeftBadge').textContent = left.isSeries ? 'SÉRIE EM DESTAQUE' : 'FILME EM DESTAQUE';
  $('heroLeftTitle').textContent = left.title;
  $('heroLeft').onclick = () => openMediaItem(left);

  $('heroRightImg').src = right.image || '../assets/logo_notah.png';
  $('heroRightBadge').textContent = right.isSeries ? 'SÉRIE RECENTE' : 'FILME RECENTE';
  $('heroRightTitle').textContent = right.title;
  $('heroRight').onclick = () => openMediaItem(right);
}

function renderHorizontalPosters(containerId, items) {
  const el = $(containerId);
  if (!el) return;
  el.innerHTML = '';
  items.forEach((item) => {
    el.appendChild(createPosterCard({
      title: item.title,
      image: item.image,
      onClick: () => openMediaItem(item)
    }));
  });
}

function createPosterCard({ title, image, isLiveCard = false, progressPct = 0, typeBadge = '', typeBadgeClass = '', dateBadge = '', onClick }) {
  const card = document.createElement('div');
  card.className = 'poster-card';
  card.tabIndex = 0;
  const imgClass = isLiveCard ? 'poster-img contain' : 'poster-img';
  const wrapClass = isLiveCard ? 'poster-img-wrap live-aspect' : 'poster-img-wrap';
  card.innerHTML = `
    <div class="${wrapClass}">
      ${typeBadge ? `<span class="poster-badge poster-badge-type ${typeBadgeClass}">${escapeHtml(typeBadge)}</span>` : ''}
      ${dateBadge ? `<span class="poster-badge poster-badge-date">${escapeHtml(dateBadge)}</span>` : ''}
      <img class="${imgClass}" src="${escapeHtml(image || '../assets/logo_notah.png')}" onerror="this.src='../assets/logo_notah.png'" loading="lazy" alt="" />
    </div>
    ${progressPct > 0 ? `<div class="progress-bar-bg"><div class="progress-bar-fill" style="width:${Math.min(100, progressPct)}%"></div></div>` : ''}
    <div class="poster-name" title="${escapeHtml(title)}">${escapeHtml(title)}</div>
  `;
  card.addEventListener('click', onClick);
  card.addEventListener('keydown', (e) => { if (e.key === 'Enter') onClick(); });
  return card;
}

function openMediaItem(item) {
  if (item.isSeries) {
    openSeriesModal(item);
  } else {
    openMovieDetailModal(item);
  }
}

/* ================= MODAL DETALHES DO FILME (IMDb + SINOPSE + FAVORITAR) ================= */
async function openMovieDetailModal(item) {
  $('movieModalTitle').textContent = item.title;
  $('movieModalPoster').src = item.image || '../assets/logo_notah.png';
  $('movieModalMeta').textContent = 'Carregando nota IMDb e detalhes...';
  $('movieModalPlot').textContent = 'Buscando sinopse...';

  const btnPlay = $('btnMoviePlay');
  const btnFav = $('btnMovieFav');

  const syncFavBtn = () => {
    const fav = isMovieFav(item.id);
    btnFav.textContent = fav ? '★ Nos Favoritos' : '⭐ Favoritar';
    btnFav.classList.toggle('is-fav', fav);
  };
  syncFavBtn();

  btnPlay.onclick = () => {
    $('movieModal').classList.add('hidden');
    addRecentMovie(item);
    playMediaDispatch({
      url: buildVodUrl(item.id, item.ext || 'mp4'),
      title: item.title,
      poster: item.image,
      isLive: false
    });
  };

  btnFav.onclick = () => {
    const added = toggleMovieFav(item);
    syncFavBtn();
    showToast(added ? 'Filme adicionado aos Favoritos!' : 'Filme removido dos Favoritos.');
    if (state.currentMoviesCatId === CAT_FAVORITES) {
      selectMoviesCategory({ category_id: CAT_FAVORITES, category_name: '⭐ FAVORITOS' });
    }
  };

  $('movieModal').classList.remove('hidden');
  setTimeout(() => btnPlay.focus(), 40);

  const data = await xtreamGet('get_vod_info', `&vod_id=${item.id}`);
  const info = data?.info || {};
  const parts = [];
  const rating = String(info.rating || info.rating_5based || '').trim();
  if (rating && rating !== '0' && rating !== 'N/A') parts.push(`★ IMDb ${rating}`);
  const rel = String(info.releasedate || info.releaseDate || info.year || '').trim();
  if (rel) parts.push(rel.slice(0, 4));
  if (info.duration) parts.push(String(info.duration).trim());
  if (info.genre) parts.push(String(info.genre).trim());
  if (item.addedEpochSec > 0) {
    const dt = new Date(item.addedEpochSec * 1000);
    const dd = String(dt.getDate()).padStart(2, '0');
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const yyyy = dt.getFullYear();
    parts.push(`Adicionado em ${dd}/${mm}/${yyyy}`);
  }

  $('movieModalMeta').textContent = parts.length ? parts.join('  •  ') : 'Filme sob demanda';
  $('movieModalPlot').textContent = (info.plot || info.description || '').trim() || 'Sinopse não informada pelo servidor para este título.';
}

/* ================= ÚLTIMOS ADICIONADOS ================= */
function parseUnixSeconds(raw) {
  if (raw === null || raw === undefined) return 0;
  const n = Number(String(raw).trim());
  if (!Number.isFinite(n) || n <= 0) return 0;
  return n > 9999999999 ? Math.floor(n / 1000) : Math.floor(n);
}

function formatLatestDateBadge(epochSec) {
  if (!epochSec || epochSec <= 0) return 'NOVO';
  const itemDate = new Date(epochSec * 1000);
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startItem = new Date(itemDate.getFullYear(), itemDate.getMonth(), itemDate.getDate()).getTime();
  const diffDays = Math.round((startToday - startItem) / 86400000);
  if (diffDays === 0) return 'HOJE';
  if (diffDays === 1) return 'ONTEM';
  const dd = String(itemDate.getDate()).padStart(2, '0');
  const mm = String(itemDate.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}`;
}

async function loadLatestAdded(forceRefresh = false) {
  if (state.latestData.loading) return;
  if (state.latestData.loaded && !forceRefresh) {
    renderLatestGrid();
    return;
  }

  state.latestData.loading = true;
  $('latestSub').textContent = 'Buscando últimos lançamentos do servidor...';
  $('latestGrid').innerHTML = '<div class="muted-text" style="padding:18px">Carregando últimos adicionados...</div>';

  try {
    const parentalEnabled = getSettings().parentalEnabled;
    const adultVodCatIds = new Set(
      parentalEnabled ? state.vodCats.filter((c) => isAdultText(c.category_name)).map((c) => String(c.category_id)) : []
    );
    const adultSeriesCatIds = new Set(
      parentalEnabled ? state.seriesCats.filter((c) => isAdultText(c.category_name)).map((c) => String(c.category_id)) : []
    );
    const adultLiveCatIds = new Set(
      parentalEnabled ? state.liveCats.filter((c) => isAdultText(c.category_name)).map((c) => String(c.category_id)) : []
    );

    const [rawVod, rawSeries, rawLive] = await Promise.all([
      xtreamGet('get_vod_streams'),
      xtreamGet('get_series'),
      xtreamGet('get_live_streams')
    ]);

    const seenVod = new Set();
    const movies = (Array.isArray(rawVod) ? rawVod : [])
      .filter((m) => {
        if (!m || !m.stream_id || seenVod.has(m.stream_id)) return false;
        if (parentalEnabled && (adultVodCatIds.has(String(m.category_id)) || isAdultText(m.name))) return false;
        seenVod.add(m.stream_id);
        return true;
      })
      .map((m) => ({
        id: m.stream_id,
        title: m.name || 'Filme',
        image: m.stream_icon || '',
        type: 'MOVIE',
        isSeries: false,
        ext: m.container_extension || 'mp4',
        addedEpochSec: parseUnixSeconds(m.added)
      }))
      .sort((a, b) => (b.addedEpochSec - a.addedEpochSec) || (b.id - a.id))
      .slice(0, 120);

    const seenSeries = new Set();
    const series = (Array.isArray(rawSeries) ? rawSeries : [])
      .filter((s) => {
        if (!s || !s.series_id || seenSeries.has(s.series_id)) return false;
        if (parentalEnabled && (adultSeriesCatIds.has(String(s.category_id)) || isAdultText(s.name))) return false;
        seenSeries.add(s.series_id);
        return true;
      })
      .map((s) => ({
        id: s.series_id,
        title: s.name || 'Série',
        image: s.cover || '',
        type: 'SERIES',
        isSeries: true,
        plot: s.plot || '',
        addedEpochSec: parseUnixSeconds(s.last_modified)
      }))
      .sort((a, b) => (b.addedEpochSec - a.addedEpochSec) || (b.id - a.id))
      .slice(0, 120);

    const seenLive = new Set();
    const live = (Array.isArray(rawLive) ? rawLive : [])
      .filter((c) => {
        if (!c || !c.stream_id || seenLive.has(c.stream_id)) return false;
        if (parentalEnabled && (adultLiveCatIds.has(String(c.category_id)) || isAdultText(c.name))) return false;
        seenLive.add(c.stream_id);
        return true;
      })
      .map((c) => ({
        id: c.stream_id,
        stream_id: c.stream_id,
        name: c.name || 'Canal',
        title: c.name || 'Canal',
        stream_icon: c.stream_icon || '',
        image: c.stream_icon || '',
        type: 'LIVE',
        addedEpochSec: parseUnixSeconds(c.added)
      }))
      .sort((a, b) => (b.addedEpochSec - a.addedEpochSec) || (b.id - a.id))
      .slice(0, 60);

    const hasTimestamps = movies.some((m) => m.addedEpochSec > 0) || series.some((s) => s.addedEpochSec > 0);
    let combined = [];
    if (hasTimestamps) {
      combined = [...movies, ...series]
        .sort((a, b) => (b.addedEpochSec - a.addedEpochSec) || (b.id - a.id))
        .slice(0, 200);
    } else {
      const maxLen = Math.max(movies.length, series.length);
      for (let i = 0; i < maxLen; i++) {
        if (i < movies.length) combined.push(movies[i]);
        if (i < series.length) combined.push(series[i]);
      }
      combined = combined.slice(0, 200);
    }

    state.latestData = {
      loaded: true,
      loading: false,
      movies,
      series,
      live,
      all: combined,
      hasTimestamps
    };

    const tabsEl = $('latestSubtabs');
    if (tabsEl) {
      const setLabel = (key, text) => {
        const b = tabsEl.querySelector(`[data-latesttab="${key}"]`);
        if (b) b.textContent = text;
      };
      setLabel('ALL', `Tudo (${combined.length})`);
      setLabel('MOVIES', `Filmes (${movies.length})`);
      setLabel('SERIES', `Séries (${series.length})`);
      setLabel('LIVE', `Canais (${live.length})`);
    }

    $('latestSub').textContent = hasTimestamps
      ? 'Ordenado pelos títulos adicionados mais recentemente no servidor'
      : 'Ordenado pelos lançamentos mais recentes do servidor';

    renderLatestGrid();
  } catch (err) {
    state.latestData.loading = false;
    $('latestSub').textContent = 'Não foi possível carregar os últimos adicionados.';
    $('latestGrid').innerHTML = '<div class="muted-text" style="padding:18px">Erro ao buscar dados do servidor. Tente clicar em Atualizar.</div>';
  }
}

function renderLatestGrid() {
  const q = normalizeText(($('latestSearch')?.value || '').trim());
  let source = state.latestData.all;
  if (state.latestTab === 'MOVIES') source = state.latestData.movies;
  else if (state.latestTab === 'SERIES') source = state.latestData.series;
  else if (state.latestTab === 'LIVE') source = state.latestData.live;

  const list = q ? source.filter((item) => normalizeText(item.title).includes(q)) : source;
  const grid = $('latestGrid');
  grid.innerHTML = '';

  if (!list.length) {
    grid.innerHTML = '<div class="muted-text" style="padding:18px">Nenhum item recém-adicionado encontrado.</div>';
    return;
  }

  const livePlaylist = state.latestData.live;
  list.forEach((item) => {
    const isLive = item.type === 'LIVE';
    const typeBadge = item.type === 'MOVIE' ? 'FILME' : (item.type === 'SERIES' ? 'SÉRIE' : 'TV');
    const typeBadgeClass = item.type === 'MOVIE'
      ? 'poster-badge-movie'
      : (item.type === 'SERIES' ? 'poster-badge-series' : 'poster-badge-live');
    const dateBadge = formatLatestDateBadge(item.addedEpochSec);

    grid.appendChild(createPosterCard({
      title: item.title,
      image: item.image,
      isLiveCard: isLive,
      typeBadge,
      typeBadgeClass,
      dateBadge,
      onClick: () => {
        if (item.type === 'MOVIE') {
          openMovieDetailModal(item);
        } else if (item.type === 'SERIES') {
          openSeriesModal(item);
        } else {
          const pair = getLiveUrlPair(item.id);
          const idx = Math.max(0, livePlaylist.findIndex((c) => c.id === item.id));
          playMediaDispatch({
            ...pair,
            title: item.title,
            poster: item.image,
            isLive: true,
            playlist: livePlaylist,
            index: idx
          });
        }
      }
    }));
  });
}

/* ================= LIVE TV + FAVORITOS + EPG ================= */
function renderCategoryList(containerId, categories, onSelect) {
  const el = $(containerId);
  el.innerHTML = '';
  categories.forEach((cat) => {
    const row = document.createElement('div');
    row.className = 'list-item';
    row.tabIndex = 0;
    row.dataset.catId = cat.category_id;
    row.innerHTML = `<span class="list-item-text">${escapeHtml(cat.category_name)}</span>`;
    const handle = () => {
      el.querySelectorAll('.list-item').forEach((n) => n.classList.remove('active'));
      row.classList.add('active');
      onSelect(cat);
    };
    row.addEventListener('click', handle);
    row.addEventListener('keydown', (e) => { if (e.key === 'Enter') handle(); });
    el.appendChild(row);
  });
}

async function selectLiveCategory(cat, preFilterQuery = '') {
  state.selectedLiveCatId = cat.category_id;
  $('liveSelectedCatTitle').textContent = cat.category_name;

  if (cat.category_id === CAT_FAVORITES) {
    state.liveChannels = getLibrary().favChannels;
    $('liveChannelSearch').value = preFilterQuery;
    renderLiveChannels();
    return;
  }

  $('liveChannelList').innerHTML = '<div class="muted-text" style="padding:12px">Carregando canais...</div>';
  const channels = await xtreamGet('get_live_streams', `&category_id=${cat.category_id}`);
  state.liveChannels = Array.isArray(channels) ? channels : [];
  $('liveChannelSearch').value = preFilterQuery;
  renderLiveChannels();
}

function renderLiveChannels() {
  const q = normalizeText($('liveChannelSearch').value.trim());
  const list = q
    ? state.liveChannels.filter((c) => normalizeText(c.name).includes(q))
    : state.liveChannels;
  state.filteredLiveChannels = list;
  $('liveCountBadge').textContent = list.length;

  const el = $('liveChannelList');
  el.innerHTML = '';
  if (!list.length) {
    el.innerHTML = '<div class="muted-text" style="padding:12px">Nenhum canal encontrado.</div>';
    return;
  }
  list.forEach((ch, idx) => {
    const row = document.createElement('div');
    row.className = 'list-item' + (state.selectedLiveChannel?.stream_id === ch.stream_id ? ' active' : '');
    row.tabIndex = 0;
    const favStar = isChannelFav(ch.stream_id) ? '⭐ ' : '';
    row.innerHTML = `
      <img class="channel-icon" src="${escapeHtml(ch.stream_icon || '../assets/logo_notah.png')}" onerror="this.src='../assets/logo_notah.png'" loading="lazy" alt="" />
      <span class="list-item-text">${favStar}${escapeHtml(ch.name)}</span>
    `;
    row.addEventListener('click', () => selectLiveChannel(ch, idx));
    row.addEventListener('dblclick', () => openSelectedLiveFullscreen());
    row.addEventListener('keydown', (e) => { if (e.key === 'Enter') selectLiveChannel(ch, idx); });
    el.appendChild(row);
  });
}

function updateLiveFavButton() {
  const ch = state.selectedLiveChannel;
  const btn = $('btnLiveFav');
  if (!ch) {
    btn.disabled = true;
    btn.textContent = '⭐ Favoritar';
    btn.classList.remove('is-fav');
    return;
  }
  btn.disabled = false;
  const fav = isChannelFav(ch.stream_id);
  btn.textContent = fav ? '★ Favorito' : '⭐ Favoritar';
  btn.classList.toggle('is-fav', fav);
}

function selectLiveChannel(ch, idx) {
  state.selectedLiveChannel = { ...ch, _idx: idx };
  renderLiveChannels();
  updateLiveFavButton();
  $('previewChannelName').textContent = ch.name;
  $('previewChannelStatus').textContent = 'Carregando transmissão ao vivo...';
  $('btnLiveFullscreen').disabled = false;
  $('btnLiveVlc').disabled = false;
  $('miniPlaceholder').classList.add('hidden');

  const pair = getLiveUrlPair(ch.stream_id);
  playVideoInElement($('miniVideo'), pair.url, pair.fallbackUrl, true, 'mini', (status) => {
    $('previewChannelStatus').textContent = status;
  });

  loadChannelEpg(ch.stream_id);
}

function openSelectedLiveFullscreen() {
  const ch = state.selectedLiveChannel;
  if (!ch) return;
  stopMiniPlayer();
  const pair = getLiveUrlPair(ch.stream_id);
  playMediaDispatch({
    ...pair,
    title: ch.name,
    poster: ch.stream_icon,
    isLive: true,
    playlist: state.filteredLiveChannels,
    index: ch._idx || 0
  });
}

function decodeBase64Utf8(str) {
  try {
    const bin = atob(str);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return new TextDecoder('utf-8').decode(bytes);
  } catch {
    return str || '';
  }
}

async function loadChannelEpg(streamId) {
  const epgEl = $('epgList');
  epgEl.innerHTML = '<div class="muted-text">Buscando grade (EPG)...</div>';
  const data = await xtreamGet('get_short_epg', `&stream_id=${streamId}&limit=6`);
  const listings = data?.epg_listings || [];
  if (!listings.length) {
    epgEl.innerHTML = '<div class="muted-text">Sem programação EPG disponível para este canal.</div>';
    return;
  }
  epgEl.innerHTML = '';
  listings.forEach((ep) => {
    const title = decodeBase64Utf8(ep.title);
    const desc = decodeBase64Utf8(ep.description);
    const start = (ep.start || '').slice(11, 16);
    const stop = (ep.end || '').slice(11, 16);
    const div = document.createElement('div');
    div.className = 'epg-item';
    div.innerHTML = `
      <div class="epg-time">${escapeHtml(start)} - ${escapeHtml(stop)}</div>
      <div class="epg-title">${escapeHtml(title)}</div>
      ${desc ? `<div class="epg-desc">${escapeHtml(desc)}</div>` : ''}
    `;
    epgEl.appendChild(div);
  });
}

/* ================= MOVIES & SERIES ================= */
async function selectMoviesCategory(cat) {
  state.currentMoviesCatId = cat.category_id;
  $('moviesTitle').textContent = cat.category_name;
  if (cat.category_id === CAT_FAVORITES) {
    state.moviesList = getLibrary().favMovies;
    renderMoviesGrid();
    return;
  }
  if (cat.category_id === CAT_RECENTS) {
    state.moviesList = getLibrary().recentMovies;
    renderMoviesGrid();
    return;
  }
  $('moviesGrid').innerHTML = '<div class="muted-text">Carregando filmes...</div>';
  const list = await xtreamGet('get_vod_streams', `&category_id=${cat.category_id}`);
  state.moviesList = Array.isArray(list) ? list : [];
  renderMoviesGrid();
}

function renderMoviesGrid() {
  const q = normalizeText($('moviesSearch').value.trim());
  const filtered = q ? state.moviesList.filter((m) => normalizeText(m.name).includes(q)) : state.moviesList;
  const grid = $('moviesGrid');
  grid.innerHTML = '';
  if (!filtered.length) {
    grid.innerHTML = '<div class="muted-text">Nenhum filme encontrado nesta categoria.</div>';
    return;
  }
  filtered.slice(0, 250).forEach((m) => {
    grid.appendChild(createPosterCard({
      title: m.name,
      image: m.stream_icon,
      onClick: () => openMediaItem({ id: m.stream_id, title: m.name, image: m.stream_icon, isSeries: false, ext: m.container_extension })
    }));
  });
}

async function selectSeriesCategory(cat) {
  state.currentSeriesCatId = cat.category_id;
  $('seriesTitle').textContent = cat.category_name;
  if (cat.category_id === CAT_FAVORITES) {
    state.seriesList = getLibrary().favSeries;
    renderSeriesGrid();
    return;
  }
  if (cat.category_id === CAT_RECENTS) {
    state.seriesList = getLibrary().recentSeries;
    renderSeriesGrid();
    return;
  }
  $('seriesGrid').innerHTML = '<div class="muted-text">Carregando séries...</div>';
  const list = await xtreamGet('get_series', `&category_id=${cat.category_id}`);
  state.seriesList = Array.isArray(list) ? list : [];
  renderSeriesGrid();
}

function renderSeriesGrid() {
  const q = normalizeText($('seriesSearch').value.trim());
  const filtered = q ? state.seriesList.filter((s) => normalizeText(s.name).includes(q)) : state.seriesList;
  const grid = $('seriesGrid');
  grid.innerHTML = '';
  if (!filtered.length) {
    grid.innerHTML = '<div class="muted-text">Nenhuma série encontrada nesta categoria.</div>';
    return;
  }
  filtered.slice(0, 250).forEach((s) => {
    grid.appendChild(createPosterCard({
      title: s.name,
      image: s.cover,
      onClick: () => openSeriesModal({ id: s.series_id, title: s.name, image: s.cover, isSeries: true, plot: s.plot })
    }));
  });
}

async function openSeriesModal(item) {
  $('seriesModalTitle').textContent = item.title;
  $('seriesModalCover').src = item.image || '../assets/logo_notah.png';
  $('seriesModalMeta').textContent = 'Carregando detalhes...';
  $('seriesModalPlot').textContent = item.plot || 'Carregando episódios...';
  $('seasonTabs').innerHTML = '';
  $('episodesList').innerHTML = '<div class="muted-text">Carregando temporadas...</div>';

  const btnFav = $('btnSeriesFav');
  const syncFav = () => {
    const fav = isSeriesFav(item.id);
    btnFav.textContent = fav ? '★ Nos Favoritos' : '⭐ Favoritar';
    btnFav.classList.toggle('is-fav', fav);
  };
  syncFav();
  btnFav.onclick = () => {
    const added = toggleSeriesFav(item);
    syncFav();
    showToast(added ? 'Série adicionada aos Favoritos!' : 'Série removida dos Favoritos.');
    if (state.currentSeriesCatId === CAT_FAVORITES) {
      selectSeriesCategory({ category_id: CAT_FAVORITES, category_name: '⭐ FAVORITOS' });
    }
  };

  $('seriesModal').classList.remove('hidden');

  const data = await xtreamGet('get_series_info', `&series_id=${item.id}`);
  const info = data?.info || {};
  const metaParts = [];
  if (info.rating && info.rating !== '0') metaParts.push(`★ IMDb ${info.rating}`);
  if (info.releaseDate) metaParts.push(String(info.releaseDate).slice(0, 4));
  if (info.genre) metaParts.push(String(info.genre));
  $('seriesModalMeta').textContent = metaParts.join('  •  ') || 'Série sob demanda';
  if (info.plot) $('seriesModalPlot').textContent = info.plot;

  const episodesObj = data?.episodes || {};
  const seasonKeys = Object.keys(episodesObj).sort((a, b) => Number(a) - Number(b));
  if (seasonKeys.length === 0) {
    $('episodesList').innerHTML = '<div class="muted-text">Nenhum episódio encontrado para esta série.</div>';
    return;
  }

  const allEpisodes = [];
  seasonKeys.forEach((sk) => {
    (episodesObj[sk] || []).forEach((ep) => {
      allEpisodes.push({
        id: ep.id,
        season: sk,
        episode_num: ep.episode_num,
        epTitle: ep.title || `Episódio ${ep.episode_num}`,
        container_extension: ep.container_extension || 'mp4',
        url: buildSeriesEpisodeUrl(ep.id, ep.container_extension || 'mp4'),
        title: `${item.title} - T${sk}E${ep.episode_num}`,
        poster: item.image,
        seriesId: item.id,
        seriesTitle: item.title
      });
    });
  });

  const renderSeason = (key) => {
    $('seasonTabs').querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.season === key));
    const eps = episodesObj[key] || [];
    const listEl = $('episodesList');
    listEl.innerHTML = '';
    eps.forEach((ep) => {
      const card = document.createElement('div');
      card.className = 'episode-card';
      card.tabIndex = 0;
      card.innerHTML = `
        <div class="episode-num">Temporada ${escapeHtml(key)} • Ep. ${escapeHtml(ep.episode_num)}</div>
        <div class="episode-title">${escapeHtml(ep.title || `Episódio ${ep.episode_num}`)}</div>
      `;
      const playEp = () => {
        $('seriesModal').classList.add('hidden');
        addRecentSeries(item);
        const epIdx = allEpisodes.findIndex((x) => String(x.id) === String(ep.id));
        const selected = epIdx >= 0 ? allEpisodes[epIdx] : null;
        playMediaDispatch({
          url: selected ? selected.url : buildSeriesEpisodeUrl(ep.id, ep.container_extension || 'mp4'),
          title: selected ? selected.title : `${item.title} - T${key}E${ep.episode_num}`,
          poster: item.image,
          isLive: false,
          episodes: allEpisodes,
          episodeIndex: epIdx >= 0 ? epIdx : 0,
          seriesId: item.id,
          seriesTitle: item.title,
          season: key,
          episodeNum: ep.episode_num,
          episodeId: ep.id
        });
      };
      card.addEventListener('click', playEp);
      card.addEventListener('keydown', (e) => { if (e.key === 'Enter') playEp(); });
      listEl.appendChild(card);
    });
  };

  seasonKeys.forEach((k) => {
    const btn = document.createElement('button');
    btn.className = 'subtab';
    btn.dataset.season = k;
    btn.textContent = `Temporada ${k}`;
    btn.addEventListener('click', () => renderSeason(k));
    $('seasonTabs').appendChild(btn);
  });
  renderSeason(seasonKeys[0]);
}

/* ================= ÁREA KIDS (SEM DISNEY+ PPV / ESPORTES + config.json) ================= */
function isExcludedKidsLive(text) {
  const norm = normalizeText(text);
  const allEx = [...DEFAULT_KIDS_LIVE_EXCLUDES, ...(state.remoteConfig.kidsExclude || [])];
  return allEx.some((ex) => norm.includes(ex));
}

function isExcludedKidsVod(text) {
  const norm = normalizeText(text);
  const remoteVodEx = (state.remoteConfig.kidsExclude || []).filter((k) => k !== 'disney+' && k !== 'disney plus');
  const allEx = [...DEFAULT_KIDS_VOD_EXCLUDES, ...remoteVodEx];
  return allEx.some((ex) => norm.includes(ex));
}

function isStrictKids(text, isLive = true) {
  const norm = normalizeText(text);
  if (isLive ? isExcludedKidsLive(norm) : isExcludedKidsVod(norm)) return false;
  return KIDS_KEYWORDS.some((kw) => norm.includes(kw));
}

async function loadKidsHub() {
  if (state.kidsData.loaded) {
    renderKidsGrid();
    return;
  }
  $('kidsGrid').innerHTML = '<div class="muted-text">Carregando conteúdo infantil...</div>';

  const liveKidsCats = state.liveCats.filter((c) => isStrictKids(c.category_name, true));
  const vodKidsCats = state.vodCats.filter((c) => isStrictKids(c.category_name, false));
  const seriesKidsCats = state.seriesCats.filter((c) => isStrictKids(c.category_name, false));

  const [liveLists, vodLists, seriesLists] = await Promise.all([
    Promise.all(liveKidsCats.slice(0, 8).map((c) => xtreamGet('get_live_streams', `&category_id=${c.category_id}`))),
    Promise.all(vodKidsCats.slice(0, 6).map((c) => xtreamGet('get_vod_streams', `&category_id=${c.category_id}`))),
    Promise.all(seriesKidsCats.slice(0, 6).map((c) => xtreamGet('get_series', `&category_id=${c.category_id}`)))
  ]);

  const allLive = liveLists.flat().filter((c) => c && !isExcludedKidsLive(c.name));
  const cartoons24h = allLive.filter((c) => /24h|24\s*h|desenho/i.test(c.name || ''));
  const channels = allLive.filter((c) => !/24h|24\s*h/i.test(c.name || ''));

  const movies = vodLists.flat().filter((m) => m && !isExcludedKidsVod(m.name));
  const series = seriesLists.flat().filter((s) => s && !isExcludedKidsVod(s.name));

  state.kidsData = { loaded: true, channels, cartoons24h, movies, series };
  renderKidsGrid();
}

function renderKidsGrid() {
  const q = normalizeText($('kidsSearch').value.trim());
  const grid = $('kidsGrid');
  grid.innerHTML = '';

  const tab = state.kidsTab;
  let items = state.kidsData[tab] || [];
  if (q) items = items.filter((i) => normalizeText(i.name).includes(q));

  if (!items.length) {
    grid.innerHTML = '<div class="muted-text">Nenhum conteúdo infantil encontrado nesta aba.</div>';
    return;
  }

  items.slice(0, 200).forEach((item, idx) => {
    if (tab === 'channels' || tab === 'cartoons24h') {
      const pair = getLiveUrlPair(item.stream_id);
      grid.appendChild(createPosterCard({
        title: item.name,
        image: item.stream_icon,
        isLiveCard: true,
        onClick: () => playMediaDispatch({
          ...pair,
          title: item.name,
          poster: item.stream_icon,
          isLive: true,
          playlist: items,
          index: idx
        })
      }));
    } else if (tab === 'movies') {
      grid.appendChild(createPosterCard({
        title: item.name,
        image: item.stream_icon,
        onClick: () => openMediaItem({ id: item.stream_id, title: item.name, image: item.stream_icon, isSeries: false, ext: item.container_extension })
      }));
    } else {
      grid.appendChild(createPosterCard({
        title: item.name,
        image: item.cover,
        onClick: () => openSeriesModal({ id: item.series_id, title: item.name, image: item.cover, isSeries: true, plot: item.plot })
      }));
    }
  });
}

/* ================= ANIMES & STREAMING HUB ================= */
async function openStreamingHub(title, color, keywords, strictOnly = false) {
  state.hubConfig = { title, color, keywords, strictOnly };
  $('hubTitle').textContent = title;
  $('hubTitle').style.color = color;
  $('hubSub').textContent = strictOnly
    ? 'Filtro estrito: somente animes e tokusatsus (sem filmes gerais nem doramas)'
    : `Catálogo filtrado de ${title}`;

  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-anime'));
  $('hubGrid').innerHTML = '<div class="muted-text">Carregando catálogo...</div>';

  const matches = (name) => {
    const low = normalizeText(name);
    if (strictOnly && low.includes('dorama')) return false;
    return keywords.some((kw) => low.includes(normalizeText(kw)));
  };

  const vodCats = state.vodCats.filter((c) => matches(c.category_name));
  const seriesCats = state.seriesCats.filter((c) => matches(c.category_name));

  const [vodLists, seriesLists] = await Promise.all([
    Promise.all(vodCats.slice(0, 6).map((c) => xtreamGet('get_vod_streams', `&category_id=${c.category_id}`))),
    Promise.all(seriesCats.slice(0, 6).map((c) => xtreamGet('get_series', `&category_id=${c.category_id}`)))
  ]);

  const movies = vodLists.flat().filter(Boolean).map((m) => ({
    id: m.stream_id, title: m.name, image: m.stream_icon, isSeries: false, ext: m.container_extension
  }));
  const series = seriesLists.flat().filter(Boolean).map((s) => ({
    id: s.series_id, title: s.name, image: s.cover, isSeries: true, plot: s.plot
  }));

  state.hubData = { movies, series };
  state.hubTab = 'ALL';
  $('hubSubtabs').querySelectorAll('.subtab').forEach((b) => b.classList.toggle('active', b.dataset.hubtab === 'ALL'));
  renderHubGrid();
}

function renderHubGrid() {
  const q = normalizeText($('hubSearch').value.trim());
  const { movies, series } = state.hubData;
  let source = [];
  if (state.hubTab === 'MOVIES') source = movies;
  else if (state.hubTab === 'SERIES') source = series;
  else {
    const max = Math.max(movies.length, series.length);
    for (let i = 0; i < max; i++) {
      if (movies[i]) source.push(movies[i]);
      if (series[i]) source.push(series[i]);
    }
  }
  if (q) source = source.filter((i) => normalizeText(i.title).includes(q));

  const grid = $('hubGrid');
  grid.innerHTML = '';
  if (!source.length) {
    grid.innerHTML = '<div class="muted-text">Nenhum título encontrado nesta categoria no servidor.</div>';
    return;
  }
  source.slice(0, 220).forEach((item) => {
    grid.appendChild(createPosterCard({
      title: item.title,
      image: item.image,
      onClick: () => openMediaItem(item)
    }));
  });
}

/* ================= BUSCA GLOBAL ================= */
async function runGlobalSearch() {
  const q = $('globalSearchInput').value.trim();
  const statusEl = $('globalSearchStatus');
  const resultsEl = $('globalSearchResults');
  if (q.length < 2) {
    showToast('Digite pelo menos 2 letras.');
    return;
  }
  statusEl.textContent = `Pesquisando "${q}" em Filmes, Séries e Canais...`;
  resultsEl.innerHTML = '';

  const normQ = normalizeText(q);
  const parentalOn = getSettings().parentalEnabled;

  const [movies, series, lives] = await Promise.all([
    xtreamGet('get_vod_streams'),
    xtreamGet('get_series'),
    xtreamGet('get_live_streams')
  ]);

  const foundMovies = (Array.isArray(movies) ? movies : [])
    .filter((m) => normalizeText(m.name).includes(normQ) && (!parentalOn || !isAdultText(m.name)))
    .slice(0, 20);
  const foundSeries = (Array.isArray(series) ? series : [])
    .filter((s) => normalizeText(s.name).includes(normQ) && (!parentalOn || !isAdultText(s.name)))
    .slice(0, 20);
  const foundLive = (Array.isArray(lives) ? lives : [])
    .filter((c) => normalizeText(c.name).includes(normQ) && (!parentalOn || !isAdultText(c.name)))
    .slice(0, 15);

  const total = foundMovies.length + foundSeries.length + foundLive.length;
  statusEl.textContent = total > 0
    ? `${total} resultado(s) encontrado(s) para "${q}":`
    : `Nenhum resultado encontrado para "${q}".`;

  foundMovies.forEach((m) => {
    const btn = document.createElement('button');
    btn.className = 'choice-btn';
    btn.textContent = `🎬 ${m.name}`;
    btn.onclick = () => {
      $('searchModal').classList.add('hidden');
      openMovieDetailModal({ id: m.stream_id, title: m.name, image: m.stream_icon, isSeries: false, ext: m.container_extension });
    };
    resultsEl.appendChild(btn);
  });
  foundSeries.forEach((s) => {
    const btn = document.createElement('button');
    btn.className = 'choice-btn';
    btn.textContent = `📺 ${s.name}`;
    btn.onclick = () => {
      $('searchModal').classList.add('hidden');
      openSeriesModal({ id: s.series_id, title: s.name, image: s.cover, isSeries: true, plot: s.plot });
    };
    resultsEl.appendChild(btn);
  });
  foundLive.forEach((ch) => {
    const btn = document.createElement('button');
    btn.className = 'choice-btn';
    btn.textContent = `📡 ${ch.name}`;
    btn.onclick = () => {
      $('searchModal').classList.add('hidden');
      const pair = getLiveUrlPair(ch.stream_id);
      playMediaDispatch({ ...pair, title: ch.name, poster: ch.stream_icon, isLive: true });
    };
    resultsEl.appendChild(btn);
  });
}

/* ================= JOGOS DE HOJE + ONDE ASSISTIR ================= */
const LEAGUES = [
  { name: 'Brasileirão Série A', url: 'https://site.api.espn.com/apis/site/v2/sports/soccer/bra.1/scoreboard', fallbackCh: 'Premiere / SporTV / Globo' },
  { name: 'Libertadores', url: 'https://site.api.espn.com/apis/site/v2/sports/soccer/conmebol.libertadores/scoreboard', fallbackCh: 'ESPN / Disney+ / Paramount+' },
  { name: 'Copa Sul-Americana', url: 'https://site.api.espn.com/apis/site/v2/sports/soccer/conmebol.sudamericana/scoreboard', fallbackCh: 'ESPN / Disney+ / Paramount+' },
  { name: 'Copa do Brasil', url: 'https://site.api.espn.com/apis/site/v2/sports/soccer/bra.copa_do_brasil/scoreboard', fallbackCh: 'SporTV / Premiere / Amazon Prime' },
  { name: 'Champions League', url: 'https://site.api.espn.com/apis/site/v2/sports/soccer/uefa.champions/scoreboard', fallbackCh: 'TNT / Max / SBT' },
  { name: 'Premier League', url: 'https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard', fallbackCh: 'ESPN / Disney+' },
  { name: 'La Liga', url: 'https://site.api.espn.com/apis/site/v2/sports/soccer/esp.1/scoreboard', fallbackCh: 'ESPN / Disney+' },
  { name: 'NBA', url: 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard', fallbackCh: 'ESPN / NBA League Pass / Prime Video' }
];

async function loadSportsToday() {
  const container = $('sportsList');
  container.innerHTML = '<div class="muted-text">Buscando jogos, placares e canais de transmissão...</div>';

  const results = await Promise.all(LEAGUES.map(async (lg) => {
    const res = await window.notahApi.getJson(lg.url);
    const events = res?.data?.events || [];
    return events.map((ev) => {
      const comp = ev.competitions?.[0] || {};
      const competitors = comp.competitors || [];
      const home = competitors.find((c) => c.homeAway === 'home') || competitors[0] || {};
      const away = competitors.find((c) => c.homeAway === 'away') || competitors[1] || {};
      const statusType = ev.status?.type || {};
      const stateStr = statusType.state || 'pre';
      const isLive = stateStr === 'in';
      const isFinished = stateStr === 'post' || statusType.completed === true;

      const chSet = new Set();
      (comp.broadcasts || []).forEach((b) => (b.names || []).forEach((n) => n && chSet.add(n)));
      (comp.geoBroadcasts || []).forEach((g) => {
        const n = g.media?.shortName || g.media?.name;
        if (n) chSet.add(n);
      });
      const channels = chSet.size > 0 ? Array.from(chSet).join(' • ') : lg.fallbackCh;
      const dateObj = ev.date ? new Date(ev.date) : null;
      const timeStr = dateObj ? dateObj.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';

      return {
        league: lg.name,
        homeName: home.team?.shortDisplayName || home.team?.displayName || 'Mandante',
        awayName: away.team?.shortDisplayName || away.team?.displayName || 'Visitante',
        homeScore: home.score ?? '0',
        awayScore: away.score ?? '0',
        isLive,
        isFinished,
        detail: statusType.shortDetail || timeStr,
        channels,
        sortOrder: isLive ? 0 : (!isFinished ? 1 : 2)
      };
    });
  }));

  const matches = results.flat().sort((a, b) => a.sortOrder - b.sortOrder);
  container.innerHTML = '';

  if (!matches.length) {
    container.innerHTML = '<div class="muted-text">Nenhum jogo encontrado nas ligas monitoradas hoje.</div>';
    return;
  }

  matches.forEach((m) => {
    const card = document.createElement('div');
    card.className = 'sport-card';
    card.tabIndex = 0;
    const badgeClass = m.isLive ? 'badge-live' : (m.isFinished ? 'badge-finished' : 'badge-scheduled');
    const badgeText = m.isLive ? `● AO VIVO (${m.detail})` : (m.isFinished ? 'ENCERRADO' : m.detail);
    const scoreText = (m.isLive || m.isFinished) ? `${m.homeScore} x ${m.awayScore}` : 'VS';
    const chLabel = m.isFinished ? `Transmitido em: ${m.channels}` : `Onde assistir: ${m.channels}`;

    card.innerHTML = `
      <div class="sport-top">
        <span class="sport-league">${escapeHtml(m.league)}</span>
        <span class="sport-badge ${badgeClass}">${escapeHtml(badgeText)}</span>
      </div>
      <div class="sport-match-row">
        <div class="sport-team">${escapeHtml(m.homeName)}</div>
        <div class="sport-score ${m.isLive ? 'live' : ''}">${escapeHtml(scoreText)}</div>
        <div class="sport-team right">${escapeHtml(m.awayName)}</div>
      </div>
      <div class="sport-channels">📺 ${escapeHtml(chLabel)}</div>
    `;
    const openMatchChannels = () => findChannelsForMatch(m);
    card.addEventListener('click', openMatchChannels);
    card.addEventListener('keydown', (e) => { if (e.key === 'Enter') openMatchChannels(); });
    container.appendChild(card);
  });
}

async function findChannelsForMatch(m) {
  showToast(`Buscando canais para ${m.homeName} x ${m.awayName}...`);
  const sportCats = state.liveCats.filter((c) => /esport|sport|futebol|premiere|ppv|aberto/i.test(normalizeText(c.category_name))).slice(0, 6);
  const lists = await Promise.all(sportCats.map((c) => xtreamGet('get_live_streams', `&category_id=${c.category_id}`)));
  const allSportChannels = lists.flat().filter(Boolean);

  const homeKey = normalizeText(m.homeName).split(' ')[0];
  const awayKey = normalizeText(m.awayName).split(' ')[0];
  const chHints = m.channels.split(/[•/]/).map((s) => normalizeText(s).trim()).filter((s) => s.length >= 2);

  let matched = allSportChannels.filter((c) => {
    const n = normalizeText(c.name);
    return (homeKey.length >= 3 && n.includes(homeKey)) || (awayKey.length >= 3 && n.includes(awayKey));
  });

  if (matched.length === 0) {
    matched = allSportChannels.filter((c) => {
      const n = normalizeText(c.name);
      return chHints.some((h) => n.includes(h));
    }).slice(0, 18);
  }

  if (matched.length === 0) {
    const sportCat = sportCats[0] || state.liveCats[0];
    switchTab('live');
    if (sportCat) selectLiveCategory(sportCat);
    return;
  }

  openChoiceModal({
    title: `⚽ Onde assistir: ${m.homeName} x ${m.awayName}`,
    desc: `Transmissão prevista: ${m.channels}`,
    items: matched.map((ch) => ({
      label: `📡 ${ch.name}`,
      onClick: () => {
        const pair = getLiveUrlPair(ch.stream_id);
        playMediaDispatch({ ...pair, title: ch.name, poster: ch.stream_icon, isLive: true, playlist: matched, index: matched.indexOf(ch) });
      }
    }))
  });
}

/* ================= CONTINUAR ASSISTINDO (COM FILTROS TODOS / CANAIS / FILMES / SÉRIES) ================= */
function getHistory() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_HISTORY) || '[]');
  } catch {
    return [];
  }
}

function isSeriesHistoryEntry(item) {
  if (item.isLive) return false;
  const u = (item.url || '').toLowerCase();
  const t = (item.title || '').toLowerCase();
  return u.includes('/series/') || /temporada|epis[oó]dio|\bt\d{1,2}\s*e\d{1,2}\b|\bs\d{1,2}e\d{1,2}\b/.test(t);
}

function saveToHistory(entry) {
  let list = getHistory().filter((i) => i.url !== entry.url);
  list.unshift({ ...entry, updatedAt: Date.now() });
  list = list.slice(0, 30);
  localStorage.setItem(STORAGE_HISTORY, JSON.stringify(list));
  renderHomeContinueRow();
}

function renderHomeContinueRow() {
  const list = getHistory();
  if (!list.length) {
    $('homeContinueSection').classList.add('hidden');
    return;
  }
  $('homeContinueSection').classList.remove('hidden');

  const canais = list.filter((i) => i.isLive || (i.url || '').includes('/live/'));
  const series = list.filter((i) => !i.isLive && !(i.url || '').includes('/live/') && isSeriesHistoryEntry(i));
  const filmes = list.filter((i) => !i.isLive && !(i.url || '').includes('/live/') && !isSeriesHistoryEntry(i));

  const filterBar = $('homeContinueFilters');
  filterBar.innerHTML = '';
  if (state.remoteConfig.splitContinueWatching) {
    const tabs = [
      ['todos', `Todos (${list.length})`],
      ['canais', `Canais (${canais.length})`],
      ['filmes', `Filmes (${filmes.length})`],
      ['series', `Séries (${series.length})`]
    ];
    tabs.forEach(([key, label]) => {
      const btn = document.createElement('button');
      btn.className = 'continue-pill' + (state.activeContinueTab === key ? ' active' : '');
      btn.textContent = label;
      btn.onclick = () => {
        state.activeContinueTab = key;
        renderHomeContinueRow();
      };
      filterBar.appendChild(btn);
    });
  }

  let filtered = list;
  if (state.remoteConfig.splitContinueWatching) {
    if (state.activeContinueTab === 'canais') filtered = canais;
    else if (state.activeContinueTab === 'filmes') filtered = filmes;
    else if (state.activeContinueTab === 'series') filtered = series;
  }

  const row = $('homeContinueRow');
  row.innerHTML = '';
  (filtered.length ? filtered : list).slice(0, 14).forEach((item) => {
    const pct = item.duration > 0 ? Math.round((item.position / item.duration) * 100) : 0;
    row.appendChild(createPosterCard({
      title: item.title,
      image: item.poster,
      isLiveCard: item.isLive,
      progressPct: pct,
      onClick: () => playMediaDispatch({
        url: item.url,
        fallbackUrl: item.fallbackUrl,
        title: item.title,
        poster: item.poster,
        isLive: item.isLive,
        resumeSec: item.position || 0,
        seriesId: item.seriesId || null,
        seriesTitle: item.seriesTitle || null,
        season: item.season || null,
        episodeNum: item.episodeNum || null,
        episodeId: item.episodeId || null
      })
    }));
  });
}

function renderContinueGrid() {
  const list = getHistory();
  const grid = $('continueGrid');
  grid.innerHTML = '';
  if (!list.length) {
    grid.innerHTML = '<div class="muted-text">Seu histórico está vazio. Tudo o que você assistir aparecerá aqui.</div>';
    return;
  }
  list.forEach((item) => {
    const pct = item.duration > 0 ? Math.round((item.position / item.duration) * 100) : 0;
    grid.appendChild(createPosterCard({
      title: item.title,
      image: item.poster,
      isLiveCard: item.isLive,
      progressPct: pct,
      onClick: () => playMediaDispatch({
        url: item.url,
        fallbackUrl: item.fallbackUrl,
        title: item.title,
        poster: item.poster,
        isLive: item.isLive,
        resumeSec: item.position || 0,
        seriesId: item.seriesId || null,
        seriesTitle: item.seriesTitle || null,
        season: item.season || null,
        episodeNum: item.episodeNum || null,
        episodeId: item.episodeId || null
      })
    }));
  });
}

/* ================= PAINEL DE CONFIGURAÇÕES & MODAIS AUXILIARES ================= */
function openChoiceModal({ title, desc = '', items = [], onBack = null }) {
  $('choiceModalTitle').textContent = title;
  const descEl = $('choiceModalDesc');
  if (desc) {
    descEl.textContent = desc;
    descEl.classList.remove('hidden');
  } else {
    descEl.classList.add('hidden');
  }
  const body = $('choiceModalBody');
  body.innerHTML = '';
  items.forEach((it) => {
    const btn = document.createElement('button');
    btn.className = 'choice-btn' + (it.checked ? ' checked' : '');
    btn.textContent = it.label;
    btn.onclick = () => {
      $('choiceModal').classList.add('hidden');
      it.onClick?.();
    };
    body.appendChild(btn);
  });
  const backFn = () => {
    $('choiceModal').classList.add('hidden');
    onBack?.();
  };
  $('btnCancelChoiceModal').onclick = backFn;
  $('btnCloseChoiceModal').onclick = backFn;
  $('choiceModal').classList.remove('hidden');
  const firstBtn = body.querySelector('button');
  if (firstBtn) setTimeout(() => firstBtn.focus(), 40);
}

function promptParentalPin(title, onUnlocked) {
  $('choiceModalTitle').textContent = title;
  const descEl = $('choiceModalDesc');
  descEl.textContent = 'Informe a senha do Controle Parental (padrão: 0000).';
  descEl.classList.remove('hidden');
  const body = $('choiceModalBody');
  body.innerHTML = `
    <input type="password" id="pinModalInput" class="input-field" placeholder="Digite o PIN" />
    <button id="btnConfirmPin" class="btn-primary" style="margin-top:8px;">🔓 Desbloquear</button>
  `;
  const confirm = () => {
    const entered = $('pinModalInput').value.trim();
    if (entered === getSettings().parentalPin) {
      $('choiceModal').classList.add('hidden');
      onUnlocked();
    } else {
      showToast('PIN incorreto.');
    }
  };
  $('btnConfirmPin').onclick = confirm;
  $('pinModalInput').onkeydown = (e) => { if (e.key === 'Enter') confirm(); };
  $('btnCancelChoiceModal').onclick = () => $('choiceModal').classList.add('hidden');
  $('btnCloseChoiceModal').onclick = () => $('choiceModal').classList.add('hidden');
  $('choiceModal').classList.remove('hidden');
  setTimeout(() => $('pinModalInput').focus(), 40);
}

function openSettingsModal() {
  const s = getSettings();
  $('subParental').textContent = s.parentalEnabled ? 'Bloqueado • PIN ativo' : 'Desativado';
  $('subStreamFormat').textContent = s.streamFormat === 'ts' ? 'MPEG-TS (.ts)' : 'HLS (.m3u8)';
  $('subPlayerMode').textContent = s.playerMode === 'VLC' ? 'VLC Player (Externo)' : 'Player Interno';
  if (window.notahApi?.getAppVersion) {
    window.notahApi.getAppVersion().then((ver) => {
      const el = $('subAppVersion');
      if (el) el.textContent = `Versão atual: v${ver}`;
    }).catch(() => {});
  }
  if (state.session) {
    $('settingsAccountFooter').textContent = `Conta: ${state.session.user}  •  Servidor: ${state.session.dns}`;
  }
  $('settingsModal').classList.remove('hidden');
  setTimeout(() => $('tileParental').focus(), 40);
}

async function checkForAppUpdate(silent = false) {
  if (!window.notahApi?.checkUpdate) {
    if (!silent) showToast('Atualização automática indisponível nesta execução.');
    return;
  }
  if (!silent) showToast('Verificando atualizações...');
  const res = await window.notahApi.checkUpdate();
  if (!res?.ok) {
    if (!silent) showToast(`Não foi possível verificar agora (${res?.error || 'sem conexão'}).`);
    return;
  }
  if (!res.hasUpdate) {
    if (!silent) showToast(`Você já está na versão mais recente (v${res.currentVersion})!`);
    return;
  }
  openChoiceModal({
    title: `🚀 Nova Versão Disponível (v${res.latestVersion})`,
    desc: `Você está na v${res.currentVersion}. Deseja baixar e instalar a v${res.latestVersion} automaticamente agora?`,
    items: [
      {
        label: `⬇️ Baixar e Instalar v${res.latestVersion}`,
        onClick: async () => {
          showToast('Baixando atualização...');
          window.notahApi.onUpdateProgress?.((prog) => {
            if (prog?.pct > 0) showToast(`Baixando atualização: ${prog.pct}%`);
          });
          const dl = await window.notahApi.downloadAndInstallUpdate(res.downloadUrl, res.assetName);
          if (!dl?.ok) {
            showToast(`Erro ao atualizar: ${dl?.error || 'falha no download'}`);
          } else {
            showToast('Instalador iniciado! O app será fechado para atualizar.');
          }
        }
      },
      { label: 'Agora não', onClick: () => {} }
    ]
  });
}

function openParentalMenu() {
  const s = getSettings();
  openChoiceModal({
    title: '🔒 Controle Parental (+18)',
    onBack: openSettingsModal,
    items: [
      {
        label: s.parentalEnabled ? '🔓 Desativar bloqueio +18' : '🔒 Ativar bloqueio +18 (PIN: 0000)',
        onClick: () => {
          promptParentalPin('Confirmar PIN atual', () => {
            saveSettings({ parentalEnabled: !s.parentalEnabled });
            showToast(!s.parentalEnabled ? 'Controle Parental +18 ATIVADO!' : 'Controle Parental +18 desativado.');
            openSettingsModal();
          });
        }
      },
      {
        label: '🔑 Alterar senha (PIN)',
        onClick: () => {
          promptParentalPin('Digite o PIN atual (padrão: 0000)', () => {
            $('choiceModalTitle').textContent = '🔑 Definir Novo PIN';
            $('choiceModalDesc').textContent = 'Digite pelo menos 4 números para o novo PIN.';
            $('choiceModalDesc').classList.remove('hidden');
            $('choiceModalBody').innerHTML = `
              <input type="password" id="newPinInput" class="input-field" placeholder="Novo PIN de 4 dígitos" />
              <button id="btnSaveNewPin" class="btn-primary" style="margin-top:8px;">💾 Salvar PIN</button>
            `;
            $('btnSaveNewPin').onclick = () => {
              const np = $('newPinInput').value.trim();
              if (np.length < 4) { showToast('Digite pelo menos 4 números.'); return; }
              saveSettings({ parentalPin: np });
              $('choiceModal').classList.add('hidden');
              showToast('Novo PIN salvo!');
              openSettingsModal();
            };
            $('choiceModal').classList.remove('hidden');
            setTimeout(() => $('newPinInput').focus(), 40);
          });
        }
      }
    ]
  });
}

function openStreamFormatMenu() {
  const cur = getSettings().streamFormat;
  openChoiceModal({
    title: '📡 Formato de Stream Ao Vivo',
    onBack: openSettingsModal,
    items: [
      {
        label: `${cur === 'm3u8' ? '● ' : '○ '}HLS (.m3u8) — mais estável em Wi-Fi`,
        checked: cur === 'm3u8',
        onClick: () => { saveSettings({ streamFormat: 'm3u8' }); showToast('Formato definido: HLS (.m3u8)'); openSettingsModal(); }
      },
      {
        label: `${cur === 'ts' ? '● ' : '○ '}MPEG-TS (.ts) — troca de canal mais rápida`,
        checked: cur === 'ts',
        onClick: () => { saveSettings({ streamFormat: 'ts' }); showToast('Formato definido: MPEG-TS (.ts)'); openSettingsModal(); }
      }
    ]
  });
}

function openPlayerModeMenu() {
  const cur = getSettings().playerMode;
  openChoiceModal({
    title: '🎬 Player de Vídeo',
    onBack: openSettingsModal,
    items: [
      {
        label: `${cur === 'INTERNAL' ? '● ' : '○ '}Player Interno (Padrão)`,
        checked: cur === 'INTERNAL',
        onClick: () => { saveSettings({ playerMode: 'INTERNAL' }); showToast('Player definido: Interno'); openSettingsModal(); }
      },
      {
        label: `${cur === 'VLC' ? '● ' : '○ '}VLC Player (Externo no Windows)`,
        checked: cur === 'VLC',
        onClick: () => { saveSettings({ playerMode: 'VLC' }); showToast('Player definido: VLC Externo'); openSettingsModal(); }
      }
    ]
  });
}

/* ================= VIDEO ENGINE (INTERNO + VLC EXTERNO) ================= */
async function playMediaDispatch(ctx) {
  if (getSettings().playerMode === 'VLC') {
    const targetUrl = ctx.isLive ? (ctx.fallbackUrl?.endsWith('.ts') ? ctx.fallbackUrl : ctx.url) : ctx.url;
    const res = await window.notahApi.openInVlc(targetUrl);
    if (res.launched) {
      saveToHistory({ url: ctx.url, fallbackUrl: ctx.fallbackUrl, title: ctx.title, poster: ctx.poster, isLive: ctx.isLive, position: 0, duration: 0 });
      showToast('Abrindo no VLC Player...');
      return;
    }
    if (res.message) showToast(res.message);
  }
  openFullPlayer(ctx);
}

function destroyPlayerInstance(slot) {
  if (slot === 'mini') {
    if (state.miniHls) { state.miniHls.destroy(); state.miniHls = null; }
    if (state.miniMpegts) { state.miniMpegts.destroy(); state.miniMpegts = null; }
  } else {
    if (state.mainHls) { state.mainHls.destroy(); state.mainHls = null; }
    if (state.mainMpegts) { state.mainMpegts.destroy(); state.mainMpegts = null; }
  }
}

function stopMiniPlayer() {
  destroyPlayerInstance('mini');
  const v = $('miniVideo');
  if (v) { v.pause(); v.removeAttribute('src'); v.load(); }
}

function clearNextEpOverlay() {
  if (state.nextEpCountdownTimer) {
    clearInterval(state.nextEpCountdownTimer);
    state.nextEpCountdownTimer = null;
  }
  const ov = $('nextEpOverlay');
  if (ov) ov.classList.add('hidden');
}

function updateEpisodeButtons() {
  const ctx = state.playerContext;
  const hasEps = !ctx?.isLive && Array.isArray(ctx?.episodes) && ctx.episodes.length > 0 && typeof ctx.episodeIndex === 'number';
  const prevBtn = $('btnPrevEpisode');
  const nextBtn = $('btnNextEpisode');
  if (!prevBtn || !nextBtn) return;
  if (!hasEps) {
    prevBtn.classList.add('hidden');
    nextBtn.classList.add('hidden');
    return;
  }
  prevBtn.classList.toggle('hidden', ctx.episodeIndex <= 0);
  nextBtn.classList.toggle('hidden', ctx.episodeIndex >= ctx.episodes.length - 1);
}

function getNextEpisodeInfo() {
  const ctx = state.playerContext;
  if (!ctx || ctx.isLive || !Array.isArray(ctx.episodes)) return null;
  const nextIdx = (typeof ctx.episodeIndex === 'number' ? ctx.episodeIndex : -1) + 1;
  if (nextIdx < 0 || nextIdx >= ctx.episodes.length) return null;
  return { ep: ctx.episodes[nextIdx], index: nextIdx };
}

function showNextEpPrompt(autoCountdownSec = 0) {
  const ctx = state.playerContext;
  const next = getNextEpisodeInfo();
  if (!ctx || !next) return;
  if (state.nextEpDismissedForUrl === ctx.url && autoCountdownSec <= 0) return;

  const ov = $('nextEpOverlay');
  const label = $('nextEpLabel');
  const titleEl = $('nextEpTitle');
  if (!ov || !label || !titleEl) return;

  titleEl.textContent = `T${next.ep.season}E${next.ep.episode_num} • ${next.ep.epTitle || next.ep.title}`;
  if (state.nextEpCountdownTimer) {
    clearInterval(state.nextEpCountdownTimer);
    state.nextEpCountdownTimer = null;
  }

  if (autoCountdownSec > 0) {
    let left = autoCountdownSec;
    label.textContent = `PRÓXIMO EPISÓDIO EM ${left}s`;
    state.nextEpCountdownTimer = setInterval(() => {
      left -= 1;
      if (left <= 0) {
        clearNextEpOverlay();
        stepEpisode(1);
      } else {
        label.textContent = `PRÓXIMO EPISÓDIO EM ${left}s`;
      }
    }, 1000);
  } else {
    label.textContent = 'PRÓXIMO EPISÓDIO';
  }
  ov.classList.remove('hidden');
}

function stepEpisode(delta) {
  const ctx = state.playerContext;
  if (!ctx || ctx.isLive || !Array.isArray(ctx.episodes) || !ctx.episodes.length) return;
  const nextIdx = ctx.episodeIndex + delta;
  if (nextIdx < 0 || nextIdx >= ctx.episodes.length) {
    showToast(delta > 0 ? 'Você já está no último episódio!' : 'Você já está no primeiro episódio.');
    return;
  }
  const ep = ctx.episodes[nextIdx];
  clearNextEpOverlay();
  openFullPlayer({
    url: ep.url,
    title: ep.title,
    poster: ep.poster || ctx.poster,
    isLive: false,
    episodes: ctx.episodes,
    episodeIndex: nextIdx,
    seriesId: ep.seriesId || ctx.seriesId,
    seriesTitle: ep.seriesTitle || ctx.seriesTitle,
    season: ep.season,
    episodeNum: ep.episode_num,
    episodeId: ep.id,
    resumeSec: 0
  });
}

function extractEpisodeIdFromUrl(url) {
  const m = String(url || '').match(/\/series\/[^/]+\/[^/]+\/(\d+)(?:\.[a-z0-9]+)?(?:\?|$)/i);
  return m ? m[1] : null;
}

function extractSeriesMetaFromTitle(title) {
  const t = String(title || '').trim();
  const m = t.match(/^(.*?)\s*[-–—]\s*T(\d{1,3})\s*E(\d{1,4})\b/i);
  if (m) return { seriesTitle: m[1].trim(), season: m[2], episodeNum: m[3] };
  const m2 = t.match(/^(.*?)\s*[-–—]\s*S(\d{1,3})\s*E(\d{1,4})\b/i);
  if (m2) return { seriesTitle: m2[1].trim(), season: m2[2], episodeNum: m2[3] };
  return { seriesTitle: t.replace(/\s*[-–—]\s*T\d+E\d+.*$/i, '').trim(), season: null, episodeNum: null };
}

async function resolveSeriesIdForContext(ctx) {
  if (ctx.seriesId) return ctx.seriesId;
  const parsed = extractSeriesMetaFromTitle(ctx.seriesTitle || ctx.title);
  if (!parsed.seriesTitle) return null;
  const targetNorm = normalizeText(parsed.seriesTitle);

  let catalog = Array.isArray(state.allSeriesCache) && state.allSeriesCache.length
    ? state.allSeriesCache
    : (Array.isArray(state.seriesList) ? state.seriesList : []);

  let found = catalog.find((s) => normalizeText(s.name) === targetNorm)
    || catalog.find((s) => {
      const n = normalizeText(s.name);
      return n && (n.startsWith(targetNorm) || targetNorm.startsWith(n));
    });

  if (!found && (!state.allSeriesCache || !state.allSeriesCache.length)) {
    try {
      const full = await xtreamGet('get_series');
      if (Array.isArray(full) && full.length) {
        state.allSeriesCache = full;
        found = full.find((s) => normalizeText(s.name) === targetNorm)
          || full.find((s) => {
            const n = normalizeText(s.name);
            return n && (n.startsWith(targetNorm) || targetNorm.startsWith(n));
          });
      }
    } catch {}
  }

  return found ? found.series_id : null;
}

async function hydrateEpisodesForContext(ctx) {
  if (!ctx || ctx.isLive || (Array.isArray(ctx.episodes) && ctx.episodes.length > 0)) return;
  const looksLikeSeries = Boolean(ctx.seriesId) || isSeriesHistoryEntry(ctx) || Boolean(extractEpisodeIdFromUrl(ctx.url));
  if (!looksLikeSeries) return;

  try {
    const epIdFromUrl = ctx.episodeId || extractEpisodeIdFromUrl(ctx.url);
    const parsed = extractSeriesMetaFromTitle(ctx.seriesTitle || ctx.title);
    const seriesId = await resolveSeriesIdForContext(ctx);
    if (!seriesId || state.playerContext !== ctx) return;

    const data = await xtreamGet('get_series_info', `&series_id=${seriesId}`);
    if (state.playerContext !== ctx) return;

    const episodesObj = data?.episodes || {};
    const seasonKeys = Object.keys(episodesObj).sort((a, b) => Number(a) - Number(b));
    const allEpisodes = [];
    const sTitle = ctx.seriesTitle || data?.info?.name || parsed.seriesTitle;
    seasonKeys.forEach((sk) => {
      (episodesObj[sk] || []).forEach((ep) => {
        allEpisodes.push({
          id: ep.id,
          season: sk,
          episode_num: ep.episode_num,
          epTitle: ep.title || `Episódio ${ep.episode_num}`,
          container_extension: ep.container_extension || 'mp4',
          url: buildSeriesEpisodeUrl(ep.id, ep.container_extension || 'mp4'),
          title: `${sTitle} - T${sk}E${ep.episode_num}`,
          poster: ctx.poster,
          seriesId: seriesId,
          seriesTitle: sTitle
        });
      });
    });

    const idx = allEpisodes.findIndex((x) =>
      (epIdFromUrl && String(x.id) === String(epIdFromUrl)) ||
      x.url === ctx.url ||
      (parsed.season && parsed.episodeNum && String(x.season) === String(parsed.season) && String(x.episode_num) === String(parsed.episodeNum))
    );

    if (idx >= 0 && allEpisodes.length > 0) {
      ctx.seriesId = seriesId;
      ctx.seriesTitle = sTitle;
      ctx.season = allEpisodes[idx].season;
      ctx.episodeNum = allEpisodes[idx].episode_num;
      ctx.episodeId = allEpisodes[idx].id;
      ctx.episodes = allEpisodes;
      ctx.episodeIndex = idx;
      updateEpisodeButtons();

      // Atualiza o item antigo no histórico para abrir instantaneamente nas próximas vezes
      const hist = getHistory();
      const hIdx = hist.findIndex((i) => i.url === ctx.url);
      if (hIdx >= 0) {
        hist[hIdx] = {
          ...hist[hIdx],
          seriesId: ctx.seriesId,
          seriesTitle: ctx.seriesTitle,
          season: ctx.season,
          episodeNum: ctx.episodeNum,
          episodeId: ctx.episodeId
        };
        localStorage.setItem(STORAGE_HISTORY, JSON.stringify(hist));
      }
    }
  } catch {}
}

function stopMainPlayer() {
  clearInterval(state.historySaveTimer);
  clearNextEpOverlay();
  destroyPlayerInstance('main');
  const v = $('mainVideo');
  if (v) { v.pause(); v.removeAttribute('src'); v.load(); v.ontimeupdate = null; v.onended = null; }
}

function stopAllPlayers() {
  stopMiniPlayer();
  stopMainPlayer();
  $('playerOverlay').classList.add('hidden');
}

function playVideoInElement(videoEl, url, fallbackUrl, isLive, slot, onStatus, resumeSec = 0) {
  destroyPlayerInstance(slot);
  videoEl.pause();
  videoEl.removeAttribute('src');
  videoEl.load();

  const tryMpegTs = (tsUrl) => {
    if (window.mpegts && window.mpegts.isSupported()) {
      onStatus?.('Conectando via MPEG-TS...');
      const player = window.mpegts.createPlayer({ type: 'mpegts', isLive: true, url: tsUrl });
      player.attachMediaElement(videoEl);
      player.load();
      player.play().catch(() => {});
      if (slot === 'mini') state.miniMpegts = player;
      else state.mainMpegts = player;
      onStatus?.('Ao vivo (MPEG-TS)');
    } else {
      onStatus?.('Formato não suportado no player interno. Use "Abrir no VLC".');
    }
  };

  if (url.includes('.m3u8') && window.Hls && window.Hls.isSupported()) {
    onStatus?.('Conectando via HLS...');
    const hls = new window.Hls({ enableWorker: true, lowLatencyMode: true });
    hls.loadSource(url);
    hls.attachMedia(videoEl);
    hls.on(window.Hls.Events.MANIFEST_PARSED, () => {
      onStatus?.(isLive ? 'Ao vivo (HLS)' : 'Reproduzindo');
      videoEl.play().catch(() => {});
    });
    hls.on(window.Hls.Events.ERROR, (_ev, data) => {
      if (data.fatal) {
        hls.destroy();
        if (slot === 'mini') state.miniHls = null;
        else state.mainHls = null;
        if (fallbackUrl) tryMpegTs(fallbackUrl);
        else onStatus?.('Erro ao reproduzir stream. Tente "Abrir no VLC".');
      }
    });
    if (slot === 'mini') state.miniHls = hls;
    else state.mainHls = hls;
    return;
  }

  if (url.includes('.ts')) {
    tryMpegTs(url);
    return;
  }

  videoEl.src = url;
  videoEl.onloadedmetadata = () => {
    if (resumeSec > 5 && videoEl.duration && resumeSec < videoEl.duration - 15) {
      videoEl.currentTime = resumeSec;
    }
    videoEl.play().catch(() => {});
    onStatus?.('Reproduzindo');
  };
  videoEl.onerror = () => {
    onStatus?.('Formato não suportado nativamente (ex: MKV/AC3). Clique em "Abrir no VLC".');
  };
}

function openFullPlayer(ctx) {
  stopMiniPlayer();
  clearNextEpOverlay();
  state.nextEpDismissedForUrl = null;
  state.playerContext = ctx;
  $('playerTitle').textContent = ctx.title || 'NOTAH CINE TV';
  $('playerStatus').textContent = 'Carregando...';
  $('playerOverlay').classList.remove('hidden');

  const hasPlaylist = ctx.isLive && Array.isArray(ctx.playlist) && ctx.playlist.length > 1;
  $('btnPrevChannel').classList.toggle('hidden', !hasPlaylist);
  $('btnNextChannel').classList.toggle('hidden', !hasPlaylist);
  updateEpisodeButtons();
  hydrateEpisodesForContext(ctx);

  const video = $('mainVideo');
  playVideoInElement(video, ctx.url, ctx.fallbackUrl, ctx.isLive, 'main', (st) => {
    $('playerStatus').textContent = st;
  }, ctx.resumeSec || 0);

  video.ontimeupdate = () => {
    if (state.playerContext !== ctx || ctx.isLive) return;
    if (video.duration > 60 && video.duration - video.currentTime <= 30 && getNextEpisodeInfo()) {
      showNextEpPrompt(0);
    }
  };
  video.onended = () => {
    if (state.playerContext !== ctx || ctx.isLive) return;
    if (getNextEpisodeInfo()) {
      showNextEpPrompt(5);
    }
  };

  saveToHistory({
    url: ctx.url,
    fallbackUrl: ctx.fallbackUrl,
    title: ctx.title,
    poster: ctx.poster,
    isLive: ctx.isLive,
    position: ctx.resumeSec || 0,
    duration: 0,
    seriesId: ctx.seriesId || null,
    seriesTitle: ctx.seriesTitle || null,
    season: ctx.season || null,
    episodeNum: ctx.episodeNum || null,
    episodeId: ctx.episodeId || null
  });

  clearInterval(state.historySaveTimer);
  if (!ctx.isLive) {
    state.historySaveTimer = setInterval(() => {
      if (video.currentTime > 5 && video.duration > 0) {
        saveToHistory({
          url: ctx.url,
          fallbackUrl: ctx.fallbackUrl,
          title: ctx.title,
          poster: ctx.poster,
          isLive: false,
          position: Math.floor(video.currentTime),
          duration: Math.floor(video.duration),
          seriesId: ctx.seriesId || null,
          seriesTitle: ctx.seriesTitle || null,
          season: ctx.season || null,
          episodeNum: ctx.episodeNum || null,
          episodeId: ctx.episodeId || null
        });
      }
    }, 5000);
  }
}

function stepLiveChannel(delta) {
  const ctx = state.playerContext;
  if (!ctx?.playlist?.length) return;
  const nextIdx = (ctx.index + delta + ctx.playlist.length) % ctx.playlist.length;
  const ch = ctx.playlist[nextIdx];
  const pair = getLiveUrlPair(ch.stream_id);
  openFullPlayer({
    ...pair,
    title: ch.name,
    poster: ch.stream_icon,
    isLive: true,
    playlist: ctx.playlist,
    index: nextIdx
  });
}

/* ================= INIT & EVENTS ================= */
function bindEvents() {
  const updateClock = () => {
    $('clockDisplay').textContent = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  };
  updateClock();
  setInterval(updateClock, 15000);

  // Login (DNS livre)
  $('btnLogin').addEventListener('click', handleLogin);
  ['dnsInput', 'userInput', 'passInput'].forEach((id) => {
    $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') handleLogin(); });
  });

  // Navegação principal
  $('mainNav').addEventListener('click', (e) => {
    const btn = e.target.closest('.nav-tab');
    if (btn) switchTab(btn.dataset.tab);
  });
  $('btnLogout').addEventListener('click', logout);

  // Busca Global & Configurações no topo
  $('btnOpenSearch').addEventListener('click', () => {
    $('searchModal').classList.remove('hidden');
    setTimeout(() => $('globalSearchInput').focus(), 40);
  });
  $('btnCloseSearchModal').addEventListener('click', () => $('searchModal').classList.add('hidden'));
  $('btnRunGlobalSearch').addEventListener('click', runGlobalSearch);
  $('globalSearchInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') runGlobalSearch(); });

  $('btnOpenSettings').addEventListener('click', openSettingsModal);
  $('btnCloseSettingsModal').addEventListener('click', () => $('settingsModal').classList.add('hidden'));
  $('btnDoneSettings').addEventListener('click', () => $('settingsModal').classList.add('hidden'));
  $('tileParental').addEventListener('click', () => { $('settingsModal').classList.add('hidden'); openParentalMenu(); });
  $('tileStreamFormat').addEventListener('click', () => { $('settingsModal').classList.add('hidden'); openStreamFormatMenu(); });
  $('tilePlayerMode').addEventListener('click', () => { $('settingsModal').classList.add('hidden'); openPlayerModeMenu(); });
  $('tileClearHistory').addEventListener('click', () => {
    $('settingsModal').classList.add('hidden');
    openChoiceModal({
      title: '🗑️ Limpar Histórico',
      desc: 'Deseja apagar todo o histórico de Canais, Filmes e Séries assistidos?',
      onBack: openSettingsModal,
      items: [
        {
          label: '🗑️ Confirmar e Apagar Histórico',
          onClick: () => {
            clearAllRecentsAndHistory();
            showToast('Histórico apagado com sucesso!');
          }
        }
      ]
    });
  });
  $('tileCheckUpdate').addEventListener('click', () => {
    $('settingsModal').classList.add('hidden');
    checkForAppUpdate(false);
  });

  // Streaming pills da Home
  document.querySelectorAll('.stream-pill[data-platform]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openStreamingHub(btn.dataset.platform, btn.dataset.color, btn.dataset.kw.split(','), false);
    });
  });
  $('btnQuickSports').addEventListener('click', () => switchTab('sports'));

  // Buscas nas abas
  $('liveCatSearch').addEventListener('input', (e) => renderLiveCategorySidebar(normalizeText(e.target.value.trim())));
  $('moviesCatSearch').addEventListener('input', (e) => renderMoviesCategorySidebar(normalizeText(e.target.value.trim())));
  $('seriesCatSearch').addEventListener('input', (e) => renderSeriesCategorySidebar(normalizeText(e.target.value.trim())));

  $('liveChannelSearch').addEventListener('input', renderLiveChannels);
  $('moviesSearch').addEventListener('input', renderMoviesGrid);
  $('seriesSearch').addEventListener('input', renderSeriesGrid);
  $('latestSearch').addEventListener('input', renderLatestGrid);
  $('btnRefreshLatest').addEventListener('click', () => loadLatestAdded(true));
  $('latestSubtabs').addEventListener('click', (e) => {
    const btn = e.target.closest('.subtab');
    if (!btn) return;
    state.latestTab = btn.dataset.latesttab;
    $('latestSubtabs').querySelectorAll('.subtab').forEach((b) => b.classList.toggle('active', b === btn));
    renderLatestGrid();
  });
  $('kidsSearch').addEventListener('input', renderKidsGrid);
  $('hubSearch').addEventListener('input', renderHubGrid);

  // Kids subtabs
  $('kidsSubtabs').addEventListener('click', (e) => {
    const btn = e.target.closest('.subtab');
    if (!btn) return;
    state.kidsTab = btn.dataset.kidstab;
    $('kidsSubtabs').querySelectorAll('.subtab').forEach((b) => b.classList.toggle('active', b === btn));
    renderKidsGrid();
  });

  // Hub subtabs
  $('hubSubtabs').addEventListener('click', (e) => {
    const btn = e.target.closest('.subtab');
    if (!btn) return;
    state.hubTab = btn.dataset.hubtab;
    $('hubSubtabs').querySelectorAll('.subtab').forEach((b) => b.classList.toggle('active', b === btn));
    renderHubGrid();
  });

  // Live preview buttons
  $('btnLiveFav').addEventListener('click', () => {
    const ch = state.selectedLiveChannel;
    if (!ch) return;
    const added = toggleChannelFav(ch);
    updateLiveFavButton();
    renderLiveChannels();
    showToast(added ? 'Canal adicionado aos Favoritos!' : 'Canal removido dos Favoritos.');
  });
  $('btnLiveFullscreen').addEventListener('click', openSelectedLiveFullscreen);
  $('btnLiveVlc').addEventListener('click', async () => {
    if (!state.selectedLiveChannel) return;
    const res = await window.notahApi.openInVlc(buildLiveUrl(state.selectedLiveChannel.stream_id, 'ts'));
    if (res.message) showToast(res.message);
  });

  // Sports & History
  $('btnRefreshSports').addEventListener('click', loadSportsToday);
  $('btnClearHistory').addEventListener('click', () => {
    clearAllRecentsAndHistory();
    showToast('Histórico limpo.');
  });

  // Modais de Filme e Série
  $('btnCloseMovieModal').addEventListener('click', () => $('movieModal').classList.add('hidden'));
  $('btnCloseSeriesModal').addEventListener('click', () => $('seriesModal').classList.add('hidden'));

  // Fullscreen Player
  $('btnClosePlayer').addEventListener('click', () => {
    stopMainPlayer();
    $('playerOverlay').classList.add('hidden');
  });
  $('btnPrevChannel').addEventListener('click', () => stepLiveChannel(-1));
  $('btnNextChannel').addEventListener('click', () => stepLiveChannel(1));
  $('btnPrevEpisode').addEventListener('click', () => stepEpisode(-1));
  $('btnNextEpisode').addEventListener('click', () => stepEpisode(1));
  $('btnNextEpPlay').addEventListener('click', () => stepEpisode(1));
  $('btnNextEpCancel').addEventListener('click', () => {
    if (state.playerContext) state.nextEpDismissedForUrl = state.playerContext.url;
    clearNextEpOverlay();
  });
  $('btnPlayerFullscreen').addEventListener('click', () => window.notahApi.toggleFullscreen());
  $('btnPlayerVlc').addEventListener('click', async () => {
    if (!state.playerContext) return;
    const targetUrl = state.playerContext.fallbackUrl || state.playerContext.url;
    const res = await window.notahApi.openInVlc(targetUrl);
    if (res.message) showToast(res.message);
  });

  // Atalhos de teclado globais e no player
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.key.toLowerCase() === 'k' && state.session) {
      e.preventDefault();
      $('searchModal').classList.remove('hidden');
      setTimeout(() => $('globalSearchInput').focus(), 40);
      return;
    }
    if (e.key === 'Escape') {
      if (!$('playerOverlay').classList.contains('hidden')) {
        stopMainPlayer();
        $('playerOverlay').classList.add('hidden');
        return;
      }
      ['choiceModal', 'settingsModal', 'searchModal', 'movieModal', 'seriesModal', 'remotePopupModal'].forEach((id) => {
        $(id).classList.add('hidden');
      });
      return;
    }
    if ($('playerOverlay').classList.contains('hidden')) return;
    const v = $('mainVideo');
    if (e.key.toLowerCase() === 'f') {
      window.notahApi.toggleFullscreen();
    } else if (e.key === ' ') {
      e.preventDefault();
      if (v.paused) v.play().catch(() => {}); else v.pause();
    } else if ((e.key.toLowerCase() === 'n' || (e.shiftKey && e.key === 'ArrowRight')) && !state.playerContext?.isLive) {
      stepEpisode(1);
    } else if ((e.key.toLowerCase() === 'p' || (e.shiftKey && e.key === 'ArrowLeft')) && !state.playerContext?.isLive) {
      stepEpisode(-1);
    } else if (e.key === 'ArrowRight' && !state.playerContext?.isLive) {
      v.currentTime = Math.min(v.duration || 0, v.currentTime + 10);
    } else if (e.key === 'ArrowLeft' && !state.playerContext?.isLive) {
      v.currentTime = Math.max(0, v.currentTime - 10);
    }
  });
}

// Boot
bindEvents();

// Auto-preenche sessão salva (sem nenhum DNS padrão pré-salvo)
try {
  const saved = JSON.parse(localStorage.getItem(STORAGE_SESSION) || 'null');
  if (saved?.dns && saved?.user && saved?.pass) {
    $('dnsInput').value = saved.dns;
    $('userInput').value = saved.user;
    $('passInput').value = saved.pass;
    state.session = saved;
    enterApp();
  }
} catch {}
