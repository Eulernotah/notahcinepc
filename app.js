/* ============================================================================
 * NOTAH CINE TV - Desktop PC / Notebook (Electron)
 * Login exclusivo por DNS, Usuário e Senha + Gerenciador de DNS persistente
 * ============================================================================ */

const DEFAULT_DNS_LIST = [
  { name: 'Pulse Black 1', url: 'http://dns2.ppblack.com' },
  { name: 'Pulse Black 2', url: 'http://dns.pulseblack.cc' },
  { name: 'Pulse PP', url: 'http://dns.pulsepp.com' },
  { name: 'Servidor Neflex', url: 'http://seven.srvz.top' },
  { name: 'Servidor Neotv', url: 'http://neotvv.ddns.net:80' },
  { name: 'Servidor Conect', url: 'http://connstar.xyz' }
];

const KIDS_KEYWORDS = [
  'kids', 'kid', 'infantil', 'desenho', 'desenhos', 'cartoon',
  'disney', 'nickelodeon', 'nick jr', 'gloob', 'discovery kids',
  'boomerang', 'baby', 'criança', 'crianca', 'animação', 'animacao'
];

const KIDS_EXCLUDES = [
  'ppv', 'futebol', 'esport', 'sport', 'ufc', 'combate', 'premiere',
  'espn', 'anime', 'animes', 'tokusatsu', 'dorama', 'adulto', 'xxx',
  '+18', 'terror', 'horror', 'luta', 'novela'
];

const ANIME_KEYWORDS = [
  'anime', 'animes', 'tokusatsu', 'tokusatsus', 'kamen rider',
  'super sentai', 'ultraman', 'power rangers', 'jaspion', 'jiraiya',
  'changeman', 'jiban', 'metal hero'
];

const STORAGE_DNS = 'notah_pc_dns_list_v1';
const STORAGE_SESSION = 'notah_pc_session_v1';
const STORAGE_HISTORY = 'notah_pc_history_v1';

const state = {
  session: null, // { dns, user, pass, expDate }
  dnsList: [],
  liveCats: [],
  vodCats: [],
  seriesCats: [],
  liveChannels: [],
  filteredLiveChannels: [],
  selectedLiveCatId: null,
  selectedLiveChannel: null,
  moviesList: [],
  seriesList: [],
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
  playerContext: null, // { url, fallbackUrl, title, poster, isLive, playlist, index }
  historySaveTimer: null
};

const $ = (id) => document.getElementById(id);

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

function loadDnsList() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_DNS) || 'null');
    if (Array.isArray(saved) && saved.length > 0) {
      state.dnsList = saved;
      return;
    }
  } catch {}
  state.dnsList = [...DEFAULT_DNS_LIST];
  saveDnsList();
}

function saveDnsList() {
  localStorage.setItem(STORAGE_DNS, JSON.stringify(state.dnsList));
}

function renderDnsSelect(selectedUrl = '') {
  const sel = $('dnsSelect');
  sel.innerHTML = '';
  state.dnsList.forEach((item) => {
    const opt = document.createElement('option');
    opt.value = item.url;
    opt.textContent = `${item.name} — ${item.url}`;
    sel.appendChild(opt);
  });
  const customOpt = document.createElement('option');
  customOpt.value = '__custom__';
  customOpt.textContent = 'Outro servidor (digitar DNS abaixo)...';
  sel.appendChild(customOpt);

  if (selectedUrl && state.dnsList.some((d) => d.url === selectedUrl)) {
    sel.value = selectedUrl;
    $('dnsInput').value = selectedUrl;
  } else if (selectedUrl) {
    sel.value = '__custom__';
    $('dnsInput').value = selectedUrl;
  } else if (state.dnsList.length > 0) {
    sel.value = state.dnsList[0].url;
    $('dnsInput').value = state.dnsList[0].url;
  }
}

function renderDnsManager() {
  const list = $('dnsManagerList');
  list.innerHTML = '';
  state.dnsList.forEach((item, idx) => {
    const row = document.createElement('div');
    row.className = 'dns-row';
    row.innerHTML = `
      <div>
        <div class="dns-row-name">${escapeHtml(item.name)}</div>
        <div class="dns-row-url">${escapeHtml(item.url)}</div>
      </div>
      <button class="btn-danger" data-idx="${idx}">Remover</button>
    `;
    row.querySelector('button').addEventListener('click', () => {
      state.dnsList.splice(idx, 1);
      saveDnsList();
      renderDnsManager();
      renderDnsSelect($('dnsInput').value);
    });
    list.appendChild(row);
  });
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/* ================= XTREAM API ================= */
async function xtreamGet(action, extra = '') {
  const { dns, user, pass } = state.session;
  const base = `${dns}/player_api.php?username=${encodeURIComponent(user)}&password=${encodeURIComponent(pass)}`;
  const url = action ? `${base}&action=${action}${extra}` : base;
  const res = await window.notahApi.getJson(url);
  if (!res.ok) return null;
  return res.data;
}

function buildLiveUrl(streamId, ext = 'm3u8') {
  const { dns, user, pass } = state.session;
  return `${dns}/live/${encodeURIComponent(user)}/${encodeURIComponent(pass)}/${streamId}.${ext}`;
}

function buildVodUrl(streamId, ext = 'mp4') {
  const { dns, user, pass } = state.session;
  return `${dns}/movie/${encodeURIComponent(user)}/${encodeURIComponent(pass)}/${streamId}.${ext || 'mp4'}`;
}

function buildSeriesEpisodeUrl(epId, ext = 'mp4') {
  const { dns, user, pass } = state.session;
  return `${dns}/series/${encodeURIComponent(user)}/${encodeURIComponent(pass)}/${epId}.${ext || 'mp4'}`;
}

/* ================= LOGIN ================= */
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

    // Se digitou um DNS novo que não estava na lista, salva automaticamente
    if (!state.dnsList.some((d) => normalizeDns(d.url) === dns)) {
      state.dnsList.push({ name: dns.replace(/^https?:\/\//i, ''), url: dns });
      saveDnsList();
      renderDnsSelect(dns);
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
}

function logout() {
  stopAllPlayers();
  clearInterval(state.heroTimer);
  localStorage.removeItem(STORAGE_SESSION);
  state.session = null;
  state.liveCats = [];
  state.vodCats = [];
  state.seriesCats = [];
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
    selectLiveCategory(state.liveCats[0]);
  }
  if (tab === 'movies' && state.vodCats.length > 0 && state.moviesList.length === 0) {
    selectMoviesCategory(state.vodCats[0]);
  }
  if (tab === 'series' && state.seriesCats.length > 0 && state.seriesList.length === 0) {
    selectSeriesCategory(state.seriesCats[0]);
  }
  if (tab === 'kids') {
    loadKidsHub();
  }
  if (tab === 'anime') {
    openStreamingHub('ANIMES & TOKUSATSU', '#FF6B1A', ANIME_KEYWORDS, true);
  }
  if (tab === 'sports') {
    loadSportsToday();
  }
  if (tab === 'continue') {
    renderContinueGrid();
  }
}

/* ================= INITIAL CATALOG & HOME ================= */
async function loadInitialCatalog() {
  const [liveCats, vodCats, seriesCats] = await Promise.all([
    xtreamGet('get_live_categories'),
    xtreamGet('get_vod_categories'),
    xtreamGet('get_series_categories')
  ]);

  state.liveCats = Array.isArray(liveCats) ? liveCats : [];
  state.vodCats = Array.isArray(vodCats) ? vodCats : [];
  state.seriesCats = Array.isArray(seriesCats) ? seriesCats : [];

  renderCategoryList('liveCatList', state.liveCats, (cat) => selectLiveCategory(cat));
  renderCategoryList('moviesCatList', state.vodCats, (cat) => selectMoviesCategory(cat));
  renderCategoryList('seriesCatList', state.seriesCats, (cat) => selectSeriesCategory(cat));

  loadHomeFeed();
}

async function loadHomeFeed() {
  renderHomeContinueRow();

  const topVodCat = state.vodCats.find((c) => /lanç|lanc|novidad|2026|2025/i.test(c.category_name)) || state.vodCats[0];
  const topSeriesCat = state.seriesCats.find((c) => /lanç|lanc|netflix|novidad/i.test(c.category_name)) || state.seriesCats[0];
  const animeCat = state.seriesCats.find((c) => {
    const n = (c.category_name || '').toLowerCase();
    return (n.includes('anime') || n.includes('tokusatsu')) && !n.includes('dorama');
  });
  const topLiveCat = state.liveCats.find((c) => /abert|esport|filme|hd/i.test(c.category_name)) || state.liveCats[0];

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

  const liveRow = $('homeLiveRow');
  liveRow.innerHTML = '';
  topLives.forEach((ch, idx) => {
    const card = createPosterCard({
      title: ch.name,
      image: ch.stream_icon,
      isLiveCard: true,
      onClick: () => openFullPlayer({
        url: buildLiveUrl(ch.stream_id, 'm3u8'),
        fallbackUrl: buildLiveUrl(ch.stream_id, 'ts'),
        title: ch.name,
        poster: ch.stream_icon,
        isLive: true,
        playlist: topLives,
        index: idx
      })
    });
    liveRow.appendChild(card);
  });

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
  el.innerHTML = '';
  items.forEach((item) => {
    el.appendChild(createPosterCard({
      title: item.title,
      image: item.image,
      onClick: () => openMediaItem(item)
    }));
  });
}

function createPosterCard({ title, image, isLiveCard = false, progressPct = 0, onClick }) {
  const card = document.createElement('div');
  card.className = 'poster-card';
  const imgClass = isLiveCard ? 'poster-img contain' : 'poster-img';
  const wrapClass = isLiveCard ? 'poster-img-wrap live-aspect' : 'poster-img-wrap';
  card.innerHTML = `
    <div class="${wrapClass}">
      <img class="${imgClass}" src="${escapeHtml(image || '../assets/logo_notah.png')}" onerror="this.src='../assets/logo_notah.png'" loading="lazy" alt="" />
    </div>
    ${progressPct > 0 ? `<div class="progress-bar-bg"><div class="progress-bar-fill" style="width:${Math.min(100, progressPct)}%"></div></div>` : ''}
    <div class="poster-name" title="${escapeHtml(title)}">${escapeHtml(title)}</div>
  `;
  card.addEventListener('click', onClick);
  return card;
}

function openMediaItem(item) {
  if (item.isSeries) {
    openSeriesModal(item);
  } else {
    openFullPlayer({
      url: buildVodUrl(item.id, item.ext || 'mp4'),
      title: item.title,
      poster: item.image,
      isLive: false
    });
  }
}

/* ================= LIVE TV + EPG ================= */
function renderCategoryList(containerId, categories, onSelect) {
  const el = $(containerId);
  el.innerHTML = '';
  categories.forEach((cat) => {
    const row = document.createElement('div');
    row.className = 'list-item';
    row.dataset.catId = cat.category_id;
    row.innerHTML = `<span class="list-item-text">${escapeHtml(cat.category_name)}</span>`;
    row.addEventListener('click', () => {
      el.querySelectorAll('.list-item').forEach((n) => n.classList.remove('active'));
      row.classList.add('active');
      onSelect(cat);
    });
    el.appendChild(row);
  });
}

async function selectLiveCategory(cat, preFilterQuery = '') {
  state.selectedLiveCatId = cat.category_id;
  $('liveSelectedCatTitle').textContent = cat.category_name;
  $('liveChannelList').innerHTML = '<div class="muted-text" style="padding:12px">Carregando canais...</div>';

  const channels = await xtreamGet('get_live_streams', `&category_id=${cat.category_id}`);
  state.liveChannels = Array.isArray(channels) ? channels : [];
  $('liveChannelSearch').value = preFilterQuery;
  renderLiveChannels();
}

function renderLiveChannels() {
  const q = $('liveChannelSearch').value.trim().toLowerCase();
  const list = q
    ? state.liveChannels.filter((c) => (c.name || '').toLowerCase().includes(q))
    : state.liveChannels;
  state.filteredLiveChannels = list;
  $('liveCountBadge').textContent = list.length;

  const el = $('liveChannelList');
  el.innerHTML = '';
  list.forEach((ch, idx) => {
    const row = document.createElement('div');
    row.className = 'list-item' + (state.selectedLiveChannel?.stream_id === ch.stream_id ? ' active' : '');
    row.innerHTML = `
      <img class="channel-icon" src="${escapeHtml(ch.stream_icon || '../assets/logo_notah.png')}" onerror="this.src='../assets/logo_notah.png'" loading="lazy" alt="" />
      <span class="list-item-text">${escapeHtml(ch.name)}</span>
    `;
    row.addEventListener('click', () => selectLiveChannel(ch, idx));
    row.addEventListener('dblclick', () => openSelectedLiveFullscreen());
    el.appendChild(row);
  });
}

function selectLiveChannel(ch, idx) {
  state.selectedLiveChannel = { ...ch, _idx: idx };
  renderLiveChannels();
  $('previewChannelName').textContent = ch.name;
  $('previewChannelStatus').textContent = 'Carregando transmissão ao vivo...';
  $('btnLiveFullscreen').disabled = false;
  $('btnLiveVlc').disabled = false;
  $('miniPlaceholder').classList.add('hidden');

  const m3u8Url = buildLiveUrl(ch.stream_id, 'm3u8');
  const tsUrl = buildLiveUrl(ch.stream_id, 'ts');
  playVideoInElement($('miniVideo'), m3u8Url, tsUrl, true, 'mini', (status) => {
    $('previewChannelStatus').textContent = status;
  });

  loadChannelEpg(ch.stream_id);
}

function openSelectedLiveFullscreen() {
  const ch = state.selectedLiveChannel;
  if (!ch) return;
  stopMiniPlayer();
  openFullPlayer({
    url: buildLiveUrl(ch.stream_id, 'm3u8'),
    fallbackUrl: buildLiveUrl(ch.stream_id, 'ts'),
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
  $('moviesTitle').textContent = cat.category_name;
  $('moviesGrid').innerHTML = '<div class="muted-text">Carregando filmes...</div>';
  const list = await xtreamGet('get_vod_streams', `&category_id=${cat.category_id}`);
  state.moviesList = Array.isArray(list) ? list : [];
  renderMoviesGrid();
}

function renderMoviesGrid() {
  const q = $('moviesSearch').value.trim().toLowerCase();
  const filtered = q ? state.moviesList.filter((m) => (m.name || '').toLowerCase().includes(q)) : state.moviesList;
  const grid = $('moviesGrid');
  grid.innerHTML = '';
  filtered.slice(0, 250).forEach((m) => {
    grid.appendChild(createPosterCard({
      title: m.name,
      image: m.stream_icon,
      onClick: () => openMediaItem({ id: m.stream_id, title: m.name, image: m.stream_icon, isSeries: false, ext: m.container_extension })
    }));
  });
}

async function selectSeriesCategory(cat) {
  $('seriesTitle').textContent = cat.category_name;
  $('seriesGrid').innerHTML = '<div class="muted-text">Carregando séries...</div>';
  const list = await xtreamGet('get_series', `&category_id=${cat.category_id}`);
  state.seriesList = Array.isArray(list) ? list : [];
  renderSeriesGrid();
}

function renderSeriesGrid() {
  const q = $('seriesSearch').value.trim().toLowerCase();
  const filtered = q ? state.seriesList.filter((s) => (s.name || '').toLowerCase().includes(q)) : state.seriesList;
  const grid = $('seriesGrid');
  grid.innerHTML = '';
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
  $('seriesModalPlot').textContent = item.plot || 'Carregando episódios...';
  $('seasonTabs').innerHTML = '';
  $('episodesList').innerHTML = '<div class="muted-text">Carregando temporadas...</div>';
  $('seriesModal').classList.remove('hidden');

  const data = await xtreamGet('get_series_info', `&series_id=${item.id}`);
  const info = data?.info || {};
  if (info.plot) $('seriesModalPlot').textContent = info.plot;

  const episodesObj = data?.episodes || {};
  const seasonKeys = Object.keys(episodesObj).sort((a, b) => Number(a) - Number(b));
  if (seasonKeys.length === 0) {
    $('episodesList').innerHTML = '<div class="muted-text">Nenhum episódio encontrado para esta série.</div>';
    return;
  }

  const renderSeason = (key) => {
    $('seasonTabs').querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.season === key));
    const eps = episodesObj[key] || [];
    const listEl = $('episodesList');
    listEl.innerHTML = '';
    eps.forEach((ep) => {
      const card = document.createElement('div');
      card.className = 'episode-card';
      card.innerHTML = `
        <div class="episode-num">Temporada ${escapeHtml(key)} • Ep. ${escapeHtml(ep.episode_num)}</div>
        <div class="episode-title">${escapeHtml(ep.title || `Episódio ${ep.episode_num}`)}</div>
      `;
      card.addEventListener('click', () => {
        $('seriesModal').classList.add('hidden');
        openFullPlayer({
          url: buildSeriesEpisodeUrl(ep.id, ep.container_extension || 'mp4'),
          title: `${item.title} - T${key}E${ep.episode_num}`,
          poster: item.image,
          isLive: false
        });
      });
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

/* ================= ÁREA KIDS (ESTRITA - SEM PPV/ESPORTES/ANIMES) ================= */
function isStrictKids(text) {
  const low = (text || '').toLowerCase();
  if (KIDS_EXCLUDES.some((ex) => low.includes(ex))) return false;
  return KIDS_KEYWORDS.some((kw) => low.includes(kw));
}

async function loadKidsHub() {
  if (state.kidsData.loaded) {
    renderKidsGrid();
    return;
  }
  $('kidsGrid').innerHTML = '<div class="muted-text">Carregando conteúdo infantil...</div>';

  const liveKidsCats = state.liveCats.filter((c) => isStrictKids(c.category_name));
  const vodKidsCats = state.vodCats.filter((c) => isStrictKids(c.category_name));
  const seriesKidsCats = state.seriesCats.filter((c) => isStrictKids(c.category_name));

  const [liveLists, vodLists, seriesLists] = await Promise.all([
    Promise.all(liveKidsCats.slice(0, 6).map((c) => xtreamGet('get_live_streams', `&category_id=${c.category_id}`))),
    Promise.all(vodKidsCats.slice(0, 5).map((c) => xtreamGet('get_vod_streams', `&category_id=${c.category_id}`))),
    Promise.all(seriesKidsCats.slice(0, 5).map((c) => xtreamGet('get_series', `&category_id=${c.category_id}`)))
  ]);

  const allLive = liveLists.flat().filter((c) => c && !KIDS_EXCLUDES.some((ex) => (c.name || '').toLowerCase().includes(ex)));
  const cartoons24h = allLive.filter((c) => /24h|24\s*h|desenho/i.test(c.name || ''));
  const channels = allLive.filter((c) => !/24h|24\s*h/i.test(c.name || ''));

  const movies = vodLists.flat().filter((m) => m && !KIDS_EXCLUDES.some((ex) => (m.name || '').toLowerCase().includes(ex)));
  const series = seriesLists.flat().filter((s) => s && !KIDS_EXCLUDES.some((ex) => (s.name || '').toLowerCase().includes(ex)));

  state.kidsData = { loaded: true, channels, cartoons24h, movies, series };
  renderKidsGrid();
}

function renderKidsGrid() {
  const q = $('kidsSearch').value.trim().toLowerCase();
  const grid = $('kidsGrid');
  grid.innerHTML = '';

  const tab = state.kidsTab;
  let items = state.kidsData[tab] || [];
  if (q) items = items.filter((i) => (i.name || '').toLowerCase().includes(q));

  if (!items.length) {
    grid.innerHTML = '<div class="muted-text">Nenhum conteúdo infantil encontrado nesta aba.</div>';
    return;
  }

  items.slice(0, 200).forEach((item, idx) => {
    if (tab === 'channels' || tab === 'cartoons24h') {
      grid.appendChild(createPosterCard({
        title: item.name,
        image: item.stream_icon,
        isLiveCard: true,
        onClick: () => openFullPlayer({
          url: buildLiveUrl(item.stream_id, 'm3u8'),
          fallbackUrl: buildLiveUrl(item.stream_id, 'ts'),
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

/* ================= ANIMES & TOKUSATSU / STREAMING HUB ================= */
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
    const low = (name || '').toLowerCase();
    if (strictOnly && low.includes('dorama')) return false;
    return keywords.some((kw) => low.includes(kw));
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
  const q = $('hubSearch').value.trim().toLowerCase();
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
  if (q) source = source.filter((i) => (i.title || '').toLowerCase().includes(q));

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

/* ================= JOGOS DE HOJE (ESPN + CANAIS + ENCERRADOS) ================= */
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
      const stateStr = statusType.state || 'pre'; // pre | in | post
      const isLive = stateStr === 'in';
      const isFinished = stateStr === 'post' || statusType.completed === true;

      // Extrai canais de transmissão (broadcasts + geoBroadcasts)
      const chSet = new Set();
      (comp.broadcasts || []).forEach((b) => (b.names || []).forEach((n) => n && chSet.add(n)));
      (comp.geoBroadcasts || []).forEach((g) => {
        const n = g.media?.shortName || g.media?.name;
        if (n) chSet.add(n);
      });
      const channels = chSet.size > 0 ? Array.from(chSet).join(' • ') : lg.fallbackCh;

      const dateObj = ev.date ? new Date(ev.date) : null;
      const timeStr = dateObj
        ? dateObj.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
        : '';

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
    card.addEventListener('click', () => {
      const sportCat = state.liveCats.find((c) => /esport|sport|futebol|premiere|ppv/i.test(c.category_name)) || state.liveCats[0];
      switchTab('live');
      if (sportCat) {
        const firstChannel = (m.channels.split('•')[0] || '').trim();
        selectLiveCategory(sportCat, firstChannel);
      }
    });
    container.appendChild(card);
  });
}

/* ================= WATCH HISTORY (CONTINUAR ASSISTINDO) ================= */
function getHistory() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_HISTORY) || '[]');
  } catch {
    return [];
  }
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
  const row = $('homeContinueRow');
  row.innerHTML = '';
  list.slice(0, 12).forEach((item) => {
    const pct = item.duration > 0 ? Math.round((item.position / item.duration) * 100) : 0;
    row.appendChild(createPosterCard({
      title: item.title,
      image: item.poster,
      isLiveCard: item.isLive,
      progressPct: pct,
      onClick: () => openFullPlayer({
        url: item.url,
        fallbackUrl: item.fallbackUrl,
        title: item.title,
        poster: item.poster,
        isLive: item.isLive,
        resumeSec: item.position || 0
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
      onClick: () => openFullPlayer({
        url: item.url,
        fallbackUrl: item.fallbackUrl,
        title: item.title,
        poster: item.poster,
        isLive: item.isLive,
        resumeSec: item.position || 0
      })
    }));
  });
}

/* ================= VIDEO ENGINE (HLS + MPEG-TS + MP4) ================= */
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

function stopMainPlayer() {
  clearInterval(state.historySaveTimer);
  destroyPlayerInstance('main');
  const v = $('mainVideo');
  if (v) { v.pause(); v.removeAttribute('src'); v.load(); }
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

  // VOD / MP4 / MKV direto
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
  state.playerContext = ctx;
  $('playerTitle').textContent = ctx.title || 'NOTAH CINE TV';
  $('playerStatus').textContent = 'Carregando...';
  $('playerOverlay').classList.remove('hidden');

  const hasPlaylist = ctx.isLive && Array.isArray(ctx.playlist) && ctx.playlist.length > 1;
  $('btnPrevChannel').classList.toggle('hidden', !hasPlaylist);
  $('btnNextChannel').classList.toggle('hidden', !hasPlaylist);

  const video = $('mainVideo');
  playVideoInElement(video, ctx.url, ctx.fallbackUrl, ctx.isLive, 'main', (st) => {
    $('playerStatus').textContent = st;
  }, ctx.resumeSec || 0);

  saveToHistory({
    url: ctx.url,
    fallbackUrl: ctx.fallbackUrl,
    title: ctx.title,
    poster: ctx.poster,
    isLive: ctx.isLive,
    position: ctx.resumeSec || 0,
    duration: 0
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
          duration: Math.floor(video.duration)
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
  openFullPlayer({
    url: buildLiveUrl(ch.stream_id, 'm3u8'),
    fallbackUrl: buildLiveUrl(ch.stream_id, 'ts'),
    title: ch.name,
    poster: ch.stream_icon,
    isLive: true,
    playlist: ctx.playlist,
    index: nextIdx
  });
}

/* ================= INIT & EVENTS ================= */
function bindEvents() {
  // Relógio
  const updateClock = () => {
    $('clockDisplay').textContent = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  };
  updateClock();
  setInterval(updateClock, 15000);

  // Login & DNS
  $('dnsSelect').addEventListener('change', (e) => {
    if (e.target.value !== '__custom__') {
      $('dnsInput').value = e.target.value;
    } else {
      $('dnsInput').value = '';
      $('dnsInput').focus();
    }
  });

  $('btnLogin').addEventListener('click', handleLogin);
  ['dnsInput', 'userInput', 'passInput'].forEach((id) => {
    $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') handleLogin(); });
  });

  $('btnOpenDnsManager').addEventListener('click', () => {
    renderDnsManager();
    $('dnsModal').classList.remove('hidden');
  });
  $('btnCloseDnsModal').addEventListener('click', () => $('dnsModal').classList.add('hidden'));
  $('btnDoneDns').addEventListener('click', () => $('dnsModal').classList.add('hidden'));
  $('btnAddDns').addEventListener('click', () => {
    const name = $('newDnsName').value.trim();
    const url = normalizeDns($('newDnsUrl').value);
    if (!url) { showToast('Informe a URL do DNS.'); return; }
    state.dnsList.push({ name: name || url.replace(/^https?:\/\//i, ''), url });
    saveDnsList();
    $('newDnsName').value = '';
    $('newDnsUrl').value = '';
    renderDnsManager();
    renderDnsSelect(url);
    showToast('DNS adicionado com sucesso!');
  });
  $('btnResetDns').addEventListener('click', () => {
    state.dnsList = [...DEFAULT_DNS_LIST];
    saveDnsList();
    renderDnsManager();
    renderDnsSelect();
    showToast('DNS padrão restaurados.');
  });

  // Navegação principal
  $('mainNav').addEventListener('click', (e) => {
    const btn = e.target.closest('.nav-tab');
    if (btn) switchTab(btn.dataset.tab);
  });
  $('btnLogout').addEventListener('click', logout);

  // Streaming pills da Home
  document.querySelectorAll('.stream-pill[data-platform]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openStreamingHub(btn.dataset.platform, btn.dataset.color, btn.dataset.kw.split(','), false);
    });
  });
  $('btnQuickSports').addEventListener('click', () => switchTab('sports'));

  // Buscas
  const filterCat = (inputId, listId, cats, onSel) => {
    $(inputId).addEventListener('input', (e) => {
      const q = e.target.value.trim().toLowerCase();
      const filtered = q ? cats().filter((c) => (c.category_name || '').toLowerCase().includes(q)) : cats();
      renderCategoryList(listId, filtered, onSel);
    });
  };
  filterCat('liveCatSearch', 'liveCatList', () => state.liveCats, (c) => selectLiveCategory(c));
  filterCat('moviesCatSearch', 'moviesCatList', () => state.vodCats, (c) => selectMoviesCategory(c));
  filterCat('seriesCatSearch', 'seriesCatList', () => state.seriesCats, (c) => selectSeriesCategory(c));

  $('liveChannelSearch').addEventListener('input', renderLiveChannels);
  $('moviesSearch').addEventListener('input', renderMoviesGrid);
  $('seriesSearch').addEventListener('input', renderSeriesGrid);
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
  $('btnLiveFullscreen').addEventListener('click', openSelectedLiveFullscreen);
  $('btnLiveVlc').addEventListener('click', async () => {
    if (!state.selectedLiveChannel) return;
    const res = await window.notahApi.openInVlc(buildLiveUrl(state.selectedLiveChannel.stream_id, 'ts'));
    if (res.message) showToast(res.message);
  });

  // Sports & History
  $('btnRefreshSports').addEventListener('click', loadSportsToday);
  $('btnClearHistory').addEventListener('click', () => {
    localStorage.removeItem(STORAGE_HISTORY);
    renderHomeContinueRow();
    renderContinueGrid();
    showToast('Histórico limpo.');
  });

  // Series Modal
  $('btnCloseSeriesModal').addEventListener('click', () => $('seriesModal').classList.add('hidden'));

  // Fullscreen Player
  $('btnClosePlayer').addEventListener('click', () => {
    stopMainPlayer();
    $('playerOverlay').classList.add('hidden');
  });
  $('btnPrevChannel').addEventListener('click', () => stepLiveChannel(-1));
  $('btnNextChannel').addEventListener('click', () => stepLiveChannel(1));
  $('btnPlayerFullscreen').addEventListener('click', () => window.notahApi.toggleFullscreen());
  $('btnPlayerVlc').addEventListener('click', async () => {
    if (!state.playerContext) return;
    const targetUrl = state.playerContext.fallbackUrl || state.playerContext.url;
    const res = await window.notahApi.openInVlc(targetUrl);
    if (res.message) showToast(res.message);
  });

  // Atalhos de teclado no player
  document.addEventListener('keydown', (e) => {
    if ($('playerOverlay').classList.contains('hidden')) return;
    const v = $('mainVideo');
    if (e.key === 'Escape') {
      stopMainPlayer();
      $('playerOverlay').classList.add('hidden');
    } else if (e.key.toLowerCase() === 'f') {
      window.notahApi.toggleFullscreen();
    } else if (e.key === ' ') {
      e.preventDefault();
      if (v.paused) v.play().catch(() => {}); else v.pause();
    } else if (e.key === 'ArrowRight' && !state.playerContext?.isLive) {
      v.currentTime = Math.min(v.duration || 0, v.currentTime + 10);
    } else if (e.key === 'ArrowLeft' && !state.playerContext?.isLive) {
      v.currentTime = Math.max(0, v.currentTime - 10);
    }
  });
}

// Boot
loadDnsList();
renderDnsSelect();
bindEvents();

// Auto-preenche sessão salva
try {
  const saved = JSON.parse(localStorage.getItem(STORAGE_SESSION) || 'null');
  if (saved?.dns && saved?.user && saved?.pass) {
    renderDnsSelect(saved.dns);
    $('userInput').value = saved.user;
    $('passInput').value = saved.pass;
    state.session = saved;
    enterApp();
  }
} catch {}
