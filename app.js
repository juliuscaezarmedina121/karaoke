const YOUTUBE_API_KEY = 'AIzaSyDYsl0OaTVOoIxxvR4sflY9vFGcSzA3iDo';

const PREFERRED_CHANNELS = [
  'sing king',
  'singking',
  'karafun',
  'zoom karaoke',
  'karaoke version',
  'party tyme',
  'the karaoke channel',
  'stingray karaoke',
  'karaoke hits'
];

const BAD_WORDS = [
  'instrumental',
  'cover',
  'live',
  'reaction',
  'tutorial',
  'lesson',
  'piano',
  'guitar',
  'chords',
  'remix',
  'nightcore',
  'sped up',
  'slowed',
  '8d',
  'full album',
  'playlist',
  'compilation',
  'mashup',
  'medley',
  'official video',
  'official music video',
  'music video',
  'minus one'
];

const LEADERBOARD_DB_URL = '';
const SAMPLE_MS = 40;
const VOICE_RMS_MIN = 0.012;
const MIN_SCORE_SECONDS = 12;

const PEER_OPTIONS = {};
const PEER_PREFIX = 'singalong-';
const ROOM_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const REMOTE_ID = (() => {
  const v = (new URLSearchParams(location.search).get('remote') || '').toUpperCase();
  return /^[A-Z0-9]{4,8}$/.test(v) ? v : '';
})();

const $ = id => document.getElementById(id);

const els = {
  form: $('searchForm'),
  input: $('searchInput'),
  suggest: $('suggest'),
  country: $('country'),
  songs: $('songs'),
  listTitle: $('listTitle'),
  updated: $('updated'),
  refresh: $('refreshBtn'),
  queueList: $('queueList'),
  queueEmpty: $('queueEmpty'),
  queueCount: $('queueCount'),
  clear: $('clearBtn'),
  skip: $('skipBtn'),
  start: $('startBtn'),
  restart: $('restartBtn'),
  syncMinus: $('syncMinus'),
  syncPlus: $('syncPlus'),
  syncLabel: $('syncLabel'),
  lyrControls: $('lyrControls'),
  nowTitle: $('nowTitle'),
  nowArtist: $('nowArtist'),
  nowArt: $('nowArt'),
  nowEq: $('nowEq'),
  notice: $('notice'),
  hint: $('hint'),
  stageBox: $('stageBox'),
  stageMsg: $('stageMsg'),
  stageText: $('stageText'),
  lyrics: $('lyrics'),
  countdown: $('countdown'),
  playerWrap: $('playerWrap'),
  toast: $('toast'),
  scoreToggle: $('scoreToggle'),
  scoreTip: $('scoreTip'),
  micMeter: $('micMeter'),
  micFill: $('micFill'),
  boardList: $('boardList'),
  boardEmpty: $('boardEmpty'),
  boardMode: $('boardMode'),
  boardClear: $('boardClear'),
  scoreModal: $('scoreModal'),
  scoreForm: $('scoreForm'),
  scoreSong: $('scoreSong'),
  scoreNum: $('scoreNum'),
  scoreGrade: $('scoreGrade'),
  scoreMsg: $('scoreMsg'),
  scoreBars: $('scoreBars'),
  scoreNameRow: $('scoreNameRow'),
  scoreName: $('scoreName'),
  scoreSave: $('scoreSave'),
  scoreNext: $('scoreNext'),
  remoteBtn: $('remoteBtn'),
  remoteBadge: $('remoteBadge'),
  remoteModal: $('remoteModal'),
  qrBox: $('qrBox'),
  roomCode: $('roomCode'),
  roomLink: $('roomLink'),
  copyLink: $('copyLink'),
  remoteStatus: $('remoteStatus'),
  deviceList: $('deviceList'),
  deviceEmpty: $('deviceEmpty'),
  lockToggle: $('lockToggle'),
  remoteClose: $('remoteClose')
};

const state = {
  country: localStorage.getItem('karaoke_country') || 'ph',
  mode: 'charts',
  query: '',
  queue: JSON.parse(localStorage.getItem('karaoke_queue') || '[]'),
  trending: [],
  current: null,
  token: 0,
  view: 'idle',
  lines: [],
  lineEls: [],
  activeIndex: -1,
  synced: false,
  running: false,
  counting: false,
  base: 0,
  startedAt: 0,
  offset: 0,
  raf: 0,
  countTimer: 0,
  wakeLock: null,
  videos: [],
  videoIndex: 0,
  player: null,
  playerReady: false,
  pendingVideo: null,
  suggestSeq: 0,
  suggestTimer: 0,
  toastTimer: 0,
  videoPlaying: false,
  videoPaused: false,
  volume: 100,
  finishing: false
};

const HINT_LYRICS = 'Play the song on your phone, speaker, or music app, then press Start at the same moment. If the lyrics run early or late, use the sync buttons.';
const DEFAULT_TITLE = 'SingAlong';

function hasKey() {
  return !!YOUTUBE_API_KEY && !YOUTUBE_API_KEY.startsWith('PASTE_');
}

function saveQueue() {
  localStorage.setItem('karaoke_queue', JSON.stringify(state.queue));
}

function showNotice(text) {
  if (!text) {
    els.notice.hidden = true;
    return;
  }
  els.notice.textContent = text;
  els.notice.hidden = false;
}

function showToast(text) {
  els.toast.textContent = text;
  els.toast.classList.add('show');
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => els.toast.classList.remove('show'), 2200);
}

async function getJSON(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('http_' + res.status);
  return res.json();
}

function bigCover(url) {
  return (url || '').replace('100x100', '300x300');
}

function cleanTitle(title) {
  return (title || '')
    .replace(/\s*[\(\[][^\)\]]*[\)\]]/g, '')
    .replace(/\s+-\s+.*$/, '')
    .trim();
}

function firstArtist(artist) {
  return (artist || '').split(/\s*(?:,|&|\sx\s|\sand\s|\sfeat\.?\s|\sft\.?\s|\swith\s)\s*/i)[0].trim();
}

function dedupeSongs(songs) {
  const seen = new Set();
  return songs.filter(s => {
    const key = normalizeText(cleanTitle(s.title));
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function parseLRC(text) {
  const out = [];
  const tag = /\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g;
  (text || '').split(/\r?\n/).forEach(raw => {
    const times = [];
    let m;
    tag.lastIndex = 0;
    while ((m = tag.exec(raw)) !== null) {
      times.push(parseInt(m[1], 10) * 60 + parseFloat(m[2].replace(':', '.')));
    }
    if (!times.length) return;
    const lyric = raw.replace(/\[[^\]]*\]/g, '').trim();
    times.forEach(t => out.push({ t, text: lyric || '♪' }));
  });
  out.sort((a, b) => a.t - b.t);
  return out;
}

function pickLyrics(results) {
  let plain = null;
  for (const r of results || []) {
    if (r.syncedLyrics && r.syncedLyrics.trim()) {
      return { synced: r.syncedLyrics, plain: null };
    }
    if (!plain && r.plainLyrics && r.plainLyrics.trim()) plain = r.plainLyrics;
  }
  return plain ? { synced: null, plain } : null;
}

async function fetchLyrics(song) {
  const cacheKey = 'karaoke_lrc_' + song.id;
  try {
    const cached = localStorage.getItem(cacheKey);
    if (cached) return JSON.parse(cached);
  } catch (e) {}

  const title = cleanTitle(song.title);
  const artist = firstArtist(song.artist);
  const base = 'https://lrclib.net/api/search?';
  const attempts = [
    base + new URLSearchParams({ track_name: title, artist_name: artist }).toString(),
    base + new URLSearchParams({ q: title + ' ' + artist }).toString(),
    base + new URLSearchParams({ q: title }).toString()
  ];

  let plainFallback = null;
  let failures = 0;
  for (const url of attempts) {
    try {
      const found = pickLyrics(await getJSON(url));
      if (found && found.synced) {
        try { localStorage.setItem(cacheKey, JSON.stringify(found)); } catch (e) {}
        return found;
      }
      if (found && !plainFallback) plainFallback = found;
    } catch (e) {
      failures++;
    }
  }
  if (plainFallback) return plainFallback;
  if (failures === attempts.length) throw new Error('lyrics_unreachable');
  return null;
}

function normalizeText(s) {
  return (s || '').toLowerCase().replace(/['\u2019\u2018`]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function scoreVideo(item, song) {
  const rawTitle = (item.snippet.title || '').toLowerCase();
  const title = normalizeText(rawTitle);
  const channel = (item.snippet.channelTitle || '').toLowerCase();
  const name = normalizeText(cleanTitle(song.title));
  const artist = normalizeText(firstArtist(song.artist));
  let score = 0;
  if (name) score += (' ' + title + ' ').includes(' ' + name + ' ') ? 8 : -6;
  if (title.includes('karaoke')) score += 5;
  if (title.includes('lyrics')) score += 3;
  if (PREFERRED_CHANNELS.some(c => channel.includes(c))) score += 5;
  if (artist && title.includes(artist)) score += 1;
  BAD_WORDS.forEach(word => {
    if (name.includes(word)) return;
    const pattern = new RegExp('(^|[^a-z0-9])' + word + '([^a-z0-9]|$)');
    if (pattern.test(rawTitle)) score -= 6;
  });
  return score;
}

async function fetchVideos(song) {
  const cacheKey = 'karaoke_vid3_' + song.id;
  try {
    const cached = localStorage.getItem(cacheKey);
    if (cached) return JSON.parse(cached);
  } catch (e) {}

  const params = new URLSearchParams({
    part: 'snippet',
    type: 'video',
    videoEmbeddable: 'true',
    maxResults: 10,
    q: '"' + cleanTitle(song.title) + '" karaoke with lyrics',
    key: YOUTUBE_API_KEY
  });
  const data = await getJSON('https://www.googleapis.com/youtube/v3/search?' + params.toString());
  const ranked = (data.items || [])
    .filter(i => i.id && i.id.videoId)
    .map((item, index) => ({ item, index, score: scoreVideo(item, song) }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, 5)
    .map(r => ({ videoId: r.item.id.videoId, title: r.item.snippet.title }));
  if (!ranked.length) {
    const err = new Error('no_video');
    err.code = 'no_video';
    throw err;
  }
  try { localStorage.setItem(cacheKey, JSON.stringify(ranked)); } catch (e) {}
  return ranked;
}

async function fetchCharts(country) {
  const data = await getJSON('https://rss.applemarketingtools.com/api/v2/' + country + '/music/most-played/50/songs.json');
  const songs = dedupeSongs(data.feed.results.map(r => ({
    id: r.id,
    title: r.name,
    artist: r.artistName,
    cover: bigCover(r.artworkUrl100)
  })));
  return { songs, updated: data.feed.updated || null };
}

async function fetchSearch(q, country, limit = 30) {
  const params = new URLSearchParams({
    term: q,
    media: 'music',
    entity: 'song',
    limit,
    country
  });
  const data = await getJSON('https://itunes.apple.com/search?' + params.toString());
  return dedupeSongs(data.results.map(r => ({
    id: r.trackId,
    title: r.trackName,
    artist: r.artistName,
    cover: bigCover(r.artworkUrl100)
  })));
}

function setEq(on) {
  els.nowEq.hidden = !on;
}

function showView(view) {
  state.view = view;
  const video = view === 'video';
  const waiting = view === 'idle' && hasKey();
  els.stageBox.dataset.view = video || waiting ? 'video' : 'lyrics';
  els.playerWrap.hidden = !video;
  els.lyrControls.hidden = video || waiting;
  els.hint.hidden = video || waiting;
  els.hint.textContent = HINT_LYRICS;
  if (video) {
    els.stageMsg.hidden = true;
    setEq(true);
  } else {
    setEq(false);
  }
}

function getRecents() {
  try {
    const list = JSON.parse(localStorage.getItem('karaoke_recent') || '[]');
    return Array.isArray(list) ? list : [];
  } catch (e) {
    return [];
  }
}

function saveRecents(list) {
  try { localStorage.setItem('karaoke_recent', JSON.stringify(list)); } catch (e) {}
}

function addRecent(q) {
  const list = [q, ...getRecents().filter(x => x.toLowerCase() !== q.toLowerCase())].slice(0, 6);
  saveRecents(list);
}

function hideSuggest() {
  clearTimeout(state.suggestTimer);
  state.suggestSeq++;
  els.suggest.hidden = true;
}

function sgHead(text, actionLabel, action) {
  const head = document.createElement('div');
  head.className = 'sg-head';
  const span = document.createElement('span');
  span.textContent = text;
  head.append(span);
  if (actionLabel) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = actionLabel;
    btn.addEventListener('click', action);
    head.append(btn);
  }
  return head;
}

function sgRow(iconNode, title, subtitle, onPick) {
  const row = document.createElement('button');
  row.type = 'button';
  row.className = 'sg-row';
  const text = document.createElement('div');
  text.className = 'sg-text';
  const t = document.createElement('div');
  t.className = 'sg-t';
  t.textContent = title;
  text.append(t);
  if (subtitle) {
    const a = document.createElement('div');
    a.className = 'sg-a';
    a.textContent = subtitle;
    text.append(a);
  }
  row.append(iconNode, text);
  row.addEventListener('mousedown', e => e.preventDefault());
  row.addEventListener('click', onPick);
  return row;
}

function sgCover(song) {
  const img = document.createElement('img');
  img.src = song.cover;
  img.alt = '';
  return img;
}

function sgIcon(char) {
  const span = document.createElement('span');
  span.className = 'sg-ico';
  span.textContent = char;
  return span;
}

function pickSuggestion(song) {
  els.input.value = song.title;
  addRecent(song.title);
  hideSuggest();
  runSearch(song.title);
}

function pickRecent(q) {
  els.input.value = q;
  addRecent(q);
  hideSuggest();
  runSearch(q);
}

function renderEmptySuggest() {
  const recents = getRecents();
  const nodes = [];
  if (recents.length) {
    nodes.push(sgHead('Recent searches', 'Clear', () => {
      saveRecents([]);
      renderEmptySuggest();
    }));
    recents.forEach(q => nodes.push(sgRow(sgIcon('↺'), q, '', () => pickRecent(q))));
  }
  if (state.trending.length) {
    nodes.push(sgHead('Trending now'));
    state.trending.forEach(song => nodes.push(sgRow(sgCover(song), song.title, song.artist, () => pickSuggestion(song))));
  }
  if (!nodes.length) {
    hideSuggest();
    return;
  }
  els.suggest.replaceChildren(...nodes);
  els.suggest.hidden = false;
}

function renderTypedSuggest(songs, q) {
  const unique = dedupeSongs(songs).slice(0, 6);
  const nodes = [sgHead('Suggestions')];
  if (!unique.length) {
    const empty = document.createElement('div');
    empty.className = 'sg-empty';
    empty.textContent = 'No suggestions for "' + q + '". Press Search to try anyway.';
    nodes.push(empty);
  } else {
    unique.forEach(song => nodes.push(sgRow(sgCover(song), song.title, song.artist, () => pickSuggestion(song))));
  }
  els.suggest.replaceChildren(...nodes);
  els.suggest.hidden = false;
}

function onSearchInput() {
  clearTimeout(state.suggestTimer);
  const q = els.input.value.trim();
  if (!q) {
    state.suggestSeq++;
    renderEmptySuggest();
    return;
  }
  if (q.length < 2) {
    hideSuggest();
    return;
  }
  const seq = ++state.suggestSeq;
  state.suggestTimer = setTimeout(async () => {
    try {
      const songs = await fetchSearch(q, state.country, 12);
      if (seq !== state.suggestSeq) return;
      renderTypedSuggest(songs, q);
    } catch (e) {
      if (seq === state.suggestSeq) hideSuggest();
    }
  }, 250);
}

function singSong(song) {
  window.scrollTo({ top: 0, behavior: 'smooth' });
  ensureMic();
  startSong(song);
}

function songCard(song, rank) {
  const card = document.createElement('div');
  card.className = 'card';

  const cover = document.createElement('div');
  cover.className = 'cover';
  const img = document.createElement('img');
  img.src = song.cover;
  img.alt = '';
  img.loading = 'lazy';
  cover.append(img);

  if (rank) {
    const badge = document.createElement('span');
    badge.className = 'rank' + (rank <= 3 ? ' top' : '');
    badge.textContent = '#' + rank;
    cover.append(badge);
  }

  const fab = document.createElement('button');
  fab.type = 'button';
  fab.className = 'fab';
  fab.setAttribute('aria-label', 'Sing ' + song.title);
  fab.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"></path></svg>';
  fab.addEventListener('click', () => singSong(song));
  cover.append(fab);

  const info = document.createElement('div');
  info.className = 'info';
  const t = document.createElement('div');
  t.className = 't';
  t.textContent = song.title;
  const a = document.createElement('div');
  a.className = 'a';
  a.textContent = song.artist;
  info.append(t, a);

  const actions = document.createElement('div');
  actions.className = 'actions';
  const sing = document.createElement('button');
  sing.type = 'button';
  sing.className = 'sing';
  sing.textContent = 'Sing';
  sing.addEventListener('click', () => singSong(song));
  const add = document.createElement('button');
  add.type = 'button';
  add.className = 'ghost';
  add.textContent = '+ Queue';
  add.addEventListener('click', () => addToQueue(song));
  actions.append(sing, add);

  card.append(cover, info, actions);
  return card;
}

function renderSkeleton(count = 12) {
  els.songs.dataset.kind = 'skeleton';
  const nodes = [];
  for (let i = 0; i < count; i++) {
    const card = document.createElement('div');
    card.className = 'card skel';
    card.innerHTML = '<div class="cover"></div><div class="info"><div class="sk-line"></div><div class="sk-line short"></div></div>';
    nodes.push(card);
  }
  els.songs.replaceChildren(...nodes);
}

function renderSongs(songs, ranked) {
  els.songs.dataset.kind = ranked ? 'charts' : 'search';
  els.songs.replaceChildren();
  if (!songs.length) {
    const p = document.createElement('p');
    p.className = 'empty';
    p.textContent = 'No songs found';
    els.songs.append(p);
    return;
  }
  songs.forEach((s, i) => els.songs.append(songCard(s, ranked ? i + 1 : 0)));
}

function renderQueue() {
  els.queueList.replaceChildren();
  els.queueEmpty.hidden = state.queue.length > 0;
  els.queueCount.textContent = String(state.queue.length);
  els.queueCount.hidden = state.queue.length === 0;
  state.queue.forEach((song, i) => {
    const li = document.createElement('li');
    if (i === 0) li.className = 'next';
    const n = document.createElement('span');
    n.className = 'q-n';
    n.textContent = String(i + 1);
    const img = document.createElement('img');
    img.src = song.cover;
    img.alt = '';
    const text = document.createElement('div');
    text.className = 'q-text';
    if (i === 0) {
      const tag = document.createElement('div');
      tag.className = 'q-tag';
      tag.textContent = 'Next';
      text.append(tag);
    }
    const t = document.createElement('div');
    t.className = 'q-t';
    t.textContent = song.title;
    const a = document.createElement('div');
    a.className = 'q-a';
    a.textContent = song.artist + (song.by ? ' · ' + song.by : '');
    text.append(t, a);
    const rm = document.createElement('button');
    rm.type = 'button';
    rm.setAttribute('aria-label', 'Remove ' + song.title);
    rm.textContent = '✕';
    rm.addEventListener('click', () => {
      state.queue.splice(i, 1);
      saveQueue();
      renderQueue();
    });
    li.append(n, img, text, rm);
    els.queueList.append(li);
  });
}

async function loadCharts() {
  state.mode = 'charts';
  els.listTitle.textContent = 'Trending now';
  if (els.songs.dataset.kind !== 'charts') renderSkeleton();
  const cacheKey = 'karaoke_charts_' + state.country;
  try {
    const data = await fetchCharts(state.country);
    try { localStorage.setItem(cacheKey, JSON.stringify(data)); } catch (e) {}
    state.trending = data.songs.slice(0, 6);
    renderSongs(data.songs, true);
    els.updated.textContent = data.updated ? 'Updated ' + new Date(data.updated).toLocaleString() : '';
    showNotice('');
  } catch (e) {
    let cached = null;
    try { cached = JSON.parse(localStorage.getItem(cacheKey)); } catch (err) {}
    if (cached && cached.songs) {
      state.trending = cached.songs.slice(0, 6);
      renderSongs(cached.songs, true);
      els.updated.textContent = 'Offline copy';
      showNotice('Could not reach the song chart. Showing the last saved list.');
    } else {
      els.songs.replaceChildren();
      els.songs.dataset.kind = '';
      showNotice('Could not load the latest songs. Check your internet connection and try again.');
    }
  }
}

async function runSearch(q) {
  state.mode = 'search';
  state.query = q;
  els.listTitle.textContent = 'Results for "' + q + '"';
  els.updated.textContent = '';
  renderSkeleton(8);
  try {
    const songs = await fetchSearch(q, state.country);
    if (state.mode !== 'search' || state.query !== q) return;
    renderSongs(songs, false);
    showNotice('');
  } catch (e) {
    els.songs.replaceChildren();
    showNotice('Search failed. Try again in a moment.');
  }
}

function makeId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function addToQueue(song, by, front) {
  const item = by ? { ...song, by } : { ...song };
  item.qid = makeId();
  if (front) state.queue.unshift(item);
  else state.queue.push(item);
  saveQueue();
  renderQueue();
  if (!state.current) {
    ensureMic();
    playNext();
    if (!by) window.scrollTo({ top: 0, behavior: 'smooth' });
  } else {
    showToast('Added to queue: ' + song.title + (by ? ' (' + by + ')' : ''));
  }
}

function elapsed() {
  const raw = state.running ? state.base + (performance.now() - state.startedAt) / 1000 : state.base;
  return raw + state.offset;
}

function setControls() {
  const hasSynced = state.synced && state.lines.length > 0;
  els.start.disabled = !hasSynced || state.counting;
  els.restart.disabled = !hasSynced;
  els.syncMinus.disabled = !hasSynced;
  els.syncPlus.disabled = !hasSynced;
  els.start.textContent = state.running ? 'Pause' : (state.base > 0 ? 'Resume' : 'Start');
}

function updateSyncLabel() {
  const v = state.offset;
  els.syncLabel.textContent = (v > 0 ? '+' : '') + v.toFixed(1) + 's';
}

async function requestWakeLock() {
  try {
    if (navigator.wakeLock) state.wakeLock = await navigator.wakeLock.request('screen');
  } catch (e) {}
}

function releaseWakeLock() {
  try {
    if (state.wakeLock) state.wakeLock.release();
  } catch (e) {}
  state.wakeLock = null;
}

function stopTimers() {
  cancelAnimationFrame(state.raf);
  clearInterval(state.countTimer);
  state.running = false;
  state.counting = false;
  els.countdown.hidden = true;
  releaseWakeLock();
}

function stopVideo() {
  try {
    if (state.player && state.playerReady) state.player.stopVideo();
  } catch (e) {}
  state.pendingVideo = null;
}

function resetStage() {
  stopTimers();
  resetScorer();
  state.lines = [];
  state.lineEls = [];
  state.activeIndex = -1;
  state.synced = false;
  state.base = 0;
  els.lyrics.hidden = true;
  els.lyrics.classList.remove('plain');
  els.lyrics.replaceChildren();
  stopVideo();
  showView('idle');
  setControls();
}

function showMessage(text) {
  els.stageText.textContent = text;
  els.stageMsg.hidden = false;
  els.lyrics.hidden = true;
}

function buildSynced(lines) {
  state.lines = lines;
  state.synced = true;
  els.lyrics.classList.remove('plain');
  els.lyrics.replaceChildren();
  const top = document.createElement('div');
  top.className = 'spacer';
  els.lyrics.append(top);
  state.lineEls = lines.map(l => {
    const div = document.createElement('div');
    div.className = 'line';
    div.textContent = l.text;
    els.lyrics.append(div);
    return div;
  });
  const bottom = document.createElement('div');
  bottom.className = 'spacer';
  els.lyrics.append(bottom);
  els.stageMsg.hidden = true;
  els.lyrics.hidden = false;
  els.lyrics.scrollTop = 0;
}

function buildPlain(text) {
  state.synced = false;
  els.lyrics.classList.add('plain');
  els.lyrics.replaceChildren();
  text.split(/\r?\n/).forEach(row => {
    const div = document.createElement('div');
    div.className = 'line';
    div.textContent = row || ' ';
    els.lyrics.append(div);
  });
  els.stageMsg.hidden = true;
  els.lyrics.hidden = false;
  els.lyrics.scrollTop = 0;
}

function findIndex(t) {
  let lo = 0;
  let hi = state.lines.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (state.lines[mid].t <= t) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

function paint(t) {
  const idx = findIndex(t);
  if (idx !== state.activeIndex) {
    state.activeIndex = idx;
    state.lineEls.forEach((el, i) => {
      el.classList.toggle('on', i === idx);
      el.classList.toggle('past', i < idx);
    });
    if (idx >= 0) {
      const el = state.lineEls[idx];
      els.lyrics.scrollTo({
        top: el.offsetTop - els.lyrics.clientHeight / 2 + el.clientHeight / 2,
        behavior: 'smooth'
      });
    }
  }
  if (idx >= 0) {
    const cur = state.lines[idx];
    const next = state.lines[idx + 1];
    const span = Math.min(next ? next.t - cur.t : 5, 8) || 1;
    const p = Math.max(0, Math.min(1, (t - cur.t) / span));
    state.lineEls[idx].style.setProperty('--p', (p * 100).toFixed(1) + '%');
  }
}

function tick() {
  if (!state.running) return;
  const t = elapsed();
  paint(t);
  const last = state.lines[state.lines.length - 1];
  if (last && t > last.t + 6) {
    finishSong();
    return;
  }
  state.raf = requestAnimationFrame(tick);
}

function beginRun() {
  state.running = true;
  state.startedAt = performance.now();
  state.counting = false;
  els.countdown.hidden = true;
  requestWakeLock();
  setEq(true);
  setControls();
  state.raf = requestAnimationFrame(tick);
}

function pauseRun() {
  state.base = state.base + (performance.now() - state.startedAt) / 1000;
  state.running = false;
  cancelAnimationFrame(state.raf);
  releaseWakeLock();
  setEq(false);
  setControls();
}

function startCountdown() {
  let n = 3;
  state.counting = true;
  els.countdown.textContent = String(n);
  els.countdown.hidden = false;
  setControls();
  state.countTimer = setInterval(() => {
    n--;
    if (n <= 0) {
      clearInterval(state.countTimer);
      beginRun();
    } else {
      els.countdown.textContent = String(n);
    }
  }, 1000);
}

function toggleStart() {
  if (!state.synced || state.counting) return;
  if (state.running) {
    pauseRun();
  } else if (state.base > 0) {
    beginRun();
  } else {
    startCountdown();
  }
}

function restartSong() {
  if (!state.synced) return;
  stopTimers();
  setEq(false);
  state.base = 0;
  state.activeIndex = -1;
  state.lineEls.forEach(el => {
    el.classList.remove('on', 'past');
    el.style.removeProperty('--p');
  });
  els.lyrics.scrollTo({ top: 0, behavior: 'smooth' });
  setControls();
}

function changeOffset(delta) {
  state.offset = Math.round((state.offset + delta) * 10) / 10;
  updateSyncLabel();
  if (!state.running && state.synced) paint(state.base + state.offset);
}

function playVideo(id) {
  els.stageMsg.hidden = true;
  if (state.player && state.playerReady) {
    state.player.loadVideoById(id);
  } else {
    state.pendingVideo = id;
  }
}

function onVideoError() {
  if (state.view !== 'video' || !state.current) return;
  if (state.videoIndex < state.videos.length - 1) {
    state.videoIndex++;
    playVideo(state.videos[state.videoIndex].videoId);
    return;
  }
  startLyrics(state.current, state.token, 'The karaoke video could not be played, so the lyrics are shown instead.');
}

function onYouTubeIframeAPIReady() {
  if (!hasKey()) return;
  state.player = new YT.Player('player', {
    width: '100%',
    height: '100%',
    playerVars: { autoplay: 1, rel: 0, modestbranding: 1, playsinline: 1 },
    events: {
      onReady: () => {
        state.playerReady = true;
        try { state.player.setVolume(state.volume); } catch (e) {}
        if (state.pendingVideo) {
          state.player.loadVideoById(state.pendingVideo);
          state.pendingVideo = null;
        }
      },
      onStateChange: e => {
        state.videoPlaying = e.data === YT.PlayerState.PLAYING;
        state.videoPaused = e.data === YT.PlayerState.PAUSED;
        if (e.data === YT.PlayerState.ENDED && state.view === 'video') finishSong();
      },
      onError: onVideoError
    }
  });
}
window.onYouTubeIframeAPIReady = onYouTubeIframeAPIReady;

function setNowPlaying(song) {
  if (song) {
    els.nowTitle.textContent = song.title;
    els.nowArtist.textContent = song.artist + (song.by ? ' · ' + song.by : '');
    els.nowArt.src = song.cover;
    els.nowArt.hidden = false;
    document.title = song.title + ' - ' + DEFAULT_TITLE;
  } else {
    els.nowTitle.textContent = 'Nothing playing';
    els.nowArtist.textContent = '';
    els.nowArt.hidden = true;
    document.title = DEFAULT_TITLE;
  }
}

function playNext() {
  const next = state.queue.shift();
  saveQueue();
  renderQueue();
  if (next) {
    startSong(next);
  } else {
    state.token++;
    state.current = null;
    resetStage();
    setNowPlaying(null);
    showMessage('Pick a song and press Sing');
  }
}

async function startSong(song) {
  const token = ++state.token;
  state.current = song;
  resetStage();
  state.offset = 0;
  updateSyncLabel();
  setNowPlaying(song);
  showNotice('');

  if (hasKey()) {
    showMessage('Finding the karaoke video...');
    try {
      const videos = await fetchVideos(song);
      if (token !== state.token) return;
      state.videos = videos;
      state.videoIndex = 0;
      showView('video');
      playVideo(videos[0].videoId);
      return;
    } catch (e) {
      if (token !== state.token) return;
      const msg = e.code === 'no_video'
        ? 'No karaoke video was found, so the lyrics are shown instead.'
        : 'Could not load the karaoke video (the YouTube daily limit may be used up), so the lyrics are shown instead.';
      await startLyrics(song, token, msg);
      return;
    }
  }
  await startLyrics(song, token, '');
}

async function startLyrics(song, token, prefix) {
  stopTimers();
  resetScorer();
  stopVideo();
  showView('lyrics');
  state.synced = false;
  state.lines = [];
  state.lineEls = [];
  state.activeIndex = -1;
  state.base = 0;
  els.lyrics.classList.remove('plain');
  els.lyrics.replaceChildren();
  setControls();
  const note = extra => showNotice([prefix, extra].filter(Boolean).join(' '));
  note('');
  showMessage('Finding lyrics...');

  let found = null;
  try {
    found = await fetchLyrics(song);
  } catch (e) {
    if (token !== state.token) return;
    showMessage('Could not reach the lyrics service');
    note('Could not load lyrics. Check your internet connection, then press Sing again.');
    return;
  }
  if (token !== state.token) return;

  if (found && found.synced) {
    const lines = parseLRC(found.synced);
    if (lines.length) {
      buildSynced(lines);
      setControls();
      return;
    }
  }
  if (found && found.plain) {
    buildPlain(found.plain);
    setControls();
    note('Timed lyrics are not available for this song, so the lyrics are shown without timing.');
    return;
  }
  showMessage('No lyrics found for this song');
  if (state.queue.length) {
    note('No lyrics found. Moving to the next song.');
    setTimeout(() => {
      if (token === state.token) playNext();
    }, 2500);
  } else {
    note('No lyrics found for this song. Try a different song.');
  }
}

function detectPitch(buf, sampleRate) {
  const n = 1024;
  let energy = 0;
  for (let i = 0; i < n; i++) energy += buf[i] * buf[i];
  const rms = Math.sqrt(energy / n);
  if (rms < 0.008) return { rms, freq: -1, corr: 0 };
  const minLag = Math.floor(sampleRate / 900);
  const maxLag = Math.min(Math.floor(sampleRate / 70), buf.length - n - 1);
  const corr = new Float32Array(maxLag + 2);
  let best = 0;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let sum = 0;
    let e2 = 0;
    for (let i = 0; i < n; i++) {
      const b = buf[i + lag];
      sum += buf[i] * b;
      e2 += b * b;
    }
    const c = sum / Math.sqrt(energy * e2 + 1e-9);
    corr[lag] = c;
    if (c > best) best = c;
  }
  if (best < 0.55) return { rms, freq: -1, corr: best };
  for (let lag = minLag + 1; lag < maxLag; lag++) {
    if (corr[lag] >= best * 0.9 && corr[lag] >= corr[lag - 1] && corr[lag] >= corr[lag + 1]) {
      return { rms, freq: sampleRate / lag, corr: best };
    }
  }
  return { rms, freq: -1, corr: best };
}

const scorer = {
  enabled: localStorage.getItem('karaoke_score') !== '0',
  stream: null,
  ctx: null,
  analyser: null,
  data: null,
  timer: 0,
  requesting: null,
  level: 0,
  meterShown: null
};

function resetScorer() {
  scorer.frames = 0;
  scorer.voiced = 0;
  scorer.windowFrames = 0;
  scorer.windowHits = 0;
  scorer.pitched = 0;
  scorer.stable = 0;
  scorer.rmsSum = 0;
  scorer.recent = [];
  state.videoPlaying = false;
  state.videoPaused = false;
  state.finishing = false;
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function renderScoreToggle() {
  els.scoreToggle.textContent = scorer.enabled ? 'Score: On' : 'Score: Off';
  els.scoreToggle.setAttribute('aria-pressed', scorer.enabled ? 'true' : 'false');
  els.scoreTip.hidden = !scorer.enabled;
  updateMeter();
}

function updateMeter() {
  const show = scorer.enabled && !!scorer.stream && !!state.current && !state.finishing;
  if (show !== scorer.meterShown) {
    scorer.meterShown = show;
    els.micMeter.hidden = !show;
  }
  if (show) els.micFill.style.transform = 'scaleX(' + scorer.level.toFixed(3) + ')';
}

function isMeasuring() {
  if (!scorer.enabled || !state.current || state.finishing) return false;
  if (state.view === 'video') return state.videoPlaying;
  return state.view === 'lyrics' && state.synced && state.running;
}

function sampleMic() {
  if (!scorer.analyser) return;
  scorer.analyser.getFloatTimeDomainData(scorer.data);
  const p = detectPitch(scorer.data, scorer.ctx.sampleRate);
  scorer.level = scorer.level * 0.6 + Math.min(1, p.rms * 6) * 0.4;
  updateMeter();
  if (!isMeasuring()) return;
  const voiced = p.freq > 0 && p.rms >= VOICE_RMS_MIN;
  scorer.frames++;
  if (voiced) {
    scorer.voiced++;
    scorer.pitched++;
    scorer.rmsSum += p.rms;
    scorer.recent.push(69 + 12 * Math.log2(p.freq / 440));
    if (scorer.recent.length > 8) scorer.recent.shift();
    if (scorer.recent.length >= 5) {
      const spread = Math.max(...scorer.recent) - Math.min(...scorer.recent);
      if (spread <= 1.6) scorer.stable++;
    }
  } else {
    scorer.recent = [];
  }
  if (state.view === 'lyrics') {
    const t = elapsed();
    const idx = findIndex(t);
    if (idx >= 0) {
      const cur = state.lines[idx];
      const next = state.lines[idx + 1];
      const span = Math.min(next ? next.t - cur.t : 5, 6);
      if (cur.text !== '♪' && t - cur.t < span) {
        scorer.windowFrames++;
        if (voiced) scorer.windowHits++;
      }
    }
  }
}

async function ensureMic() {
  if (!scorer.enabled) return false;
  if (scorer.stream && scorer.ctx) {
    if (scorer.ctx.state === 'suspended') {
      try { await scorer.ctx.resume(); } catch (e) {}
    }
    return true;
  }
  if (scorer.requesting) return scorer.requesting;
  scorer.requesting = (async () => {
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('unsupported');
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false }
      });
      const Ctx = window.AudioContext || window.webkitAudioContext;
      const ctx = new Ctx();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      source.connect(analyser);
      scorer.stream = stream;
      scorer.ctx = ctx;
      scorer.analyser = analyser;
      scorer.data = new Float32Array(analyser.fftSize);
      if (ctx.state === 'suspended') await ctx.resume();
      clearInterval(scorer.timer);
      scorer.timer = setInterval(sampleMic, SAMPLE_MS);
      updateMeter();
      return true;
    } catch (e) {
      scorer.enabled = false;
      localStorage.setItem('karaoke_score', '0');
      renderScoreToggle();
      showToast('Microphone is blocked, so scoring is off');
      return false;
    } finally {
      scorer.requesting = null;
    }
  })();
  return scorer.requesting;
}

function stopMic() {
  clearInterval(scorer.timer);
  try {
    if (scorer.stream) scorer.stream.getTracks().forEach(t => t.stop());
  } catch (e) {}
  try {
    if (scorer.ctx) scorer.ctx.close();
  } catch (e) {}
  scorer.stream = null;
  scorer.ctx = null;
  scorer.analyser = null;
  scorer.level = 0;
}

function computeScore() {
  const seconds = scorer.frames * SAMPLE_MS / 1000;
  if (seconds < MIN_SCORE_SECONDS) return { valid: false };
  const sang = scorer.voiced / scorer.frames;
  const participation = scorer.windowFrames > 25
    ? clamp01(scorer.windowHits / scorer.windowFrames / 0.8)
    : clamp01(sang / 0.6);
  const steady = scorer.pitched ? clamp01((scorer.stable / scorer.pitched - 0.15) / 0.55) : 0;
  const power = scorer.voiced ? clamp01((scorer.rmsSum / scorer.voiced - 0.02) / 0.1) : 0;
  const total = Math.round(100 * (0.6 * participation + 0.25 * steady + 0.15 * power));
  return {
    valid: true,
    sang,
    total: Math.max(0, Math.min(100, total)),
    parts: [
      { label: 'Singing time', v: participation },
      { label: 'Steady pitch', v: steady },
      { label: 'Power', v: power }
    ]
  };
}

function gradeFor(total) {
  if (total >= 90) return { g: 'S', msg: 'Superstar! That was a performance.' };
  if (total >= 80) return { g: 'A', msg: 'Amazing voice!' };
  if (total >= 65) return { g: 'B', msg: 'Nice one, keep going!' };
  if (total >= 45) return { g: 'C', msg: 'Good try. Sing a little louder!' };
  return { g: 'D', msg: 'Warm up and go again!' };
}

function countUp(target) {
  const start = performance.now();
  const step = now => {
    const k = Math.min(1, (now - start) / 900);
    els.scoreNum.textContent = String(Math.round(target * (1 - Math.pow(1 - k, 3))));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function barRow(part) {
  const row = document.createElement('div');
  row.className = 'sb-row';
  const label = document.createElement('span');
  label.textContent = part.label;
  const track = document.createElement('div');
  track.className = 'sb-track';
  const fill = document.createElement('div');
  fill.className = 'sb-fill';
  track.append(fill);
  const val = document.createElement('span');
  val.className = 'sb-val';
  val.textContent = Math.round(part.v * 100) + '%';
  row.append(label, track, val);
  requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.width = Math.round(part.v * 100) + '%'; }));
  return row;
}

let pendingScore = null;

function showScoreModal(song, result) {
  state.finishing = true;
  updateMeter();
  const sang = result.sang >= 0.05 && result.total > 0;
  const shown = sang ? result.total : 0;
  pendingScore = sang ? { song, total: result.total } : null;
  if (sang) host.lastResult = { song: song.title, by: song.by || '', score: shown, ts: Date.now() };
  els.scoreSong.textContent = song.title;
  els.scoreNum.textContent = '0';
  els.scoreGrade.textContent = sang ? gradeFor(shown).g : '-';
  els.scoreGrade.hidden = !sang;
  els.scoreMsg.textContent = sang ? gradeFor(shown).msg : 'We did not hear you singing this time. Check the mic bar and try again!';
  els.scoreBars.replaceChildren(...result.parts.map(barRow));
  els.scoreNameRow.hidden = !sang;
  els.scoreSave.hidden = !sang;
  els.scoreName.value = song.by || localStorage.getItem('karaoke_name') || '';
  els.scoreNext.textContent = state.queue.length ? 'Next song' : 'Done';
  els.scoreModal.hidden = false;
  countUp(shown);
  els.scoreSave.hidden ? els.scoreNext.focus() : els.scoreSave.focus();
}

function closeScoreModal() {
  els.scoreModal.hidden = true;
  pendingScore = null;
  state.finishing = false;
  playNext();
}

function finishSong() {
  const song = state.current;
  stopTimers();
  state.videoPlaying = false;
  if (!song || !scorer.enabled || !scorer.stream) {
    playNext();
    return;
  }
  const result = computeScore();
  if (!result.valid) {
    playNext();
    return;
  }
  showScoreModal(song, result);
}

const BOARD_KEY = 'karaoke_board';

function localBoard() {
  try {
    const list = JSON.parse(localStorage.getItem(BOARD_KEY) || '[]');
    return Array.isArray(list) ? list : [];
  } catch (e) {
    return [];
  }
}

function saveLocalBoard(list) {
  try { localStorage.setItem(BOARD_KEY, JSON.stringify(list.slice(0, 50))); } catch (e) {}
}

function sortBoard(list) {
  return list.slice().sort((a, b) => b.score - a.score || a.ts - b.ts);
}

function validEntry(e) {
  return e && typeof e.score === 'number' && typeof e.name === 'string' && typeof e.song === 'string' && typeof e.ts === 'number';
}

function boardUrl() {
  return LEADERBOARD_DB_URL.replace(/\/+$/, '') + '/scores.json';
}

async function fetchGlobalBoard() {
  const params = new URLSearchParams({ orderBy: '"$key"', limitToLast: '300' });
  const data = await getJSON(boardUrl() + '?' + params.toString());
  return Object.values(data || {}).filter(validEntry);
}

async function submitScore(entry) {
  saveLocalBoard(sortBoard([...localBoard(), entry]));
  if (!LEADERBOARD_DB_URL) return true;
  try {
    const res = await fetch(boardUrl(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(entry)
    });
    return res.ok;
  } catch (e) {
    return false;
  }
}

function renderBoard(list, modeLabel) {
  els.boardMode.textContent = modeLabel;
  els.boardClear.hidden = !!LEADERBOARD_DB_URL;
  els.boardEmpty.hidden = list.length > 0;
  const rows = list.map((entry, i) => {
    const li = document.createElement('li');
    const rank = document.createElement('span');
    rank.className = 'b-rank' + (i < 3 ? ' r' + (i + 1) : '');
    rank.textContent = String(i + 1);
    const text = document.createElement('div');
    text.className = 'b-text';
    const name = document.createElement('div');
    name.className = 'b-name';
    name.textContent = entry.name;
    const song = document.createElement('div');
    song.className = 'b-song';
    song.textContent = entry.song;
    text.append(name, song);
    const score = document.createElement('span');
    score.className = 'b-score';
    score.textContent = String(entry.score);
    li.append(rank, text, score);
    return li;
  });
  els.boardList.replaceChildren(...rows);
}

async function loadBoard() {
  let list = localBoard();
  let label = 'This device';
  if (LEADERBOARD_DB_URL) {
    try {
      list = await fetchGlobalBoard();
      label = 'Everyone';
    } catch (e) {
      label = 'This device (offline)';
    }
  }
  const sorted = sortBoard(list);
  renderBoard(sorted.slice(0, 10), label);
  return sorted;
}

async function saveScoreFromModal() {
  if (!pendingScore) return;
  const name = (els.scoreName.value.trim() || 'Singer').slice(0, 16);
  try { localStorage.setItem('karaoke_name', name); } catch (e) {}
  const entry = { name, score: pendingScore.total, song: pendingScore.song.title, ts: Date.now() };
  els.scoreSave.disabled = true;
  const shared = await submitScore(entry);
  els.scoreSave.disabled = false;
  const sorted = await loadBoard();
  const pos = sorted.findIndex(e => e.ts === entry.ts && e.name === entry.name && e.score === entry.score);
  let message = pos >= 0 && pos < 10 ? 'Saved! You are #' + (pos + 1) + ' on the leaderboard' : 'Score saved';
  if (LEADERBOARD_DB_URL && !shared) message = 'Saved on this device only (could not reach the online board)';
  showToast(message);
  closeScoreModal();
}

const host = {
  peer: null,
  code: '',
  ready: false,
  conns: new Map(),
  locked: false,
  lastJson: '',
  attempts: 0,
  lastResult: null
};

function makeCode() {
  const bytes = new Uint8Array(5);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, n => ROOM_ALPHABET[n % ROOM_ALPHABET.length]).join('');
}

function roomLink() {
  return location.origin + location.pathname + '?remote=' + host.code;
}

function cleanName(v) {
  return String(v || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 16) || 'Guest';
}

function cleanSong(s) {
  if (!s || typeof s !== 'object') return null;
  const title = String(s.title || '').slice(0, 120);
  const artist = String(s.artist || '').slice(0, 120);
  const id = String(s.id || '').slice(0, 40);
  const cover = typeof s.cover === 'string' && /^https?:\/\//.test(s.cover) ? s.cover.slice(0, 300) : '';
  if (!title || !id) return null;
  return { id, title, artist, cover };
}

function playbackState() {
  if (!state.current) return 'idle';
  if (state.finishing) return 'score';
  if (state.view === 'video') return state.videoPlaying ? 'playing' : (state.videoPaused ? 'paused' : 'loading');
  if (state.view === 'lyrics') {
    if (state.running) return 'playing';
    if (state.counting) return 'loading';
    return state.base > 0 ? 'paused' : 'ready';
  }
  return 'loading';
}

function snapshot() {
  state.queue.forEach(q => { if (!q.qid) q.qid = makeId(); });
  const cur = state.current;
  return {
    type: 'state',
    room: host.code,
    now: cur ? { id: String(cur.id), title: cur.title, artist: cur.artist, cover: cur.cover, by: cur.by || '' } : null,
    view: state.view,
    playback: playbackState(),
    volume: state.volume,
    country: state.country,
    queue: state.queue.map(q => ({ qid: q.qid, id: String(q.id), title: q.title, artist: q.artist, cover: q.cover, by: q.by || '' })),
    result: host.lastResult
  };
}

function broadcastState(force) {
  if (!host.conns.size) return;
  const snap = snapshot();
  const json = JSON.stringify(snap);
  if (!force && json === host.lastJson) return;
  host.lastJson = json;
  host.conns.forEach(c => {
    try { c.conn.send(snap); } catch (e) {}
  });
}

function sendTo(info, msg) {
  try { info.conn.send(msg); } catch (e) {}
}

function allow(info) {
  const now = Date.now();
  if (now - info.stamp > 1000) {
    info.stamp = now;
    info.hits = 0;
  }
  info.hits++;
  return info.hits <= 12;
}

function hostPause() {
  if (state.finishing || !state.current) return;
  if (state.view === 'video') {
    try { if (state.player && state.playerReady) state.player.pauseVideo(); } catch (e) {}
  } else if (state.view === 'lyrics' && state.running) {
    pauseRun();
  }
}

function hostResume() {
  if (state.finishing || !state.current) return;
  if (state.view === 'video') {
    try { if (state.player && state.playerReady) state.player.playVideo(); } catch (e) {}
  } else if (state.view === 'lyrics' && state.synced && !state.running && !state.counting) {
    toggleStart();
  }
}

function hostVolume(v) {
  if (!Number.isFinite(v)) return;
  state.volume = Math.max(0, Math.min(100, Math.round(v)));
  try { if (state.player && state.playerReady) state.player.setVolume(state.volume); } catch (e) {}
}

function remoteAdd(info, song, front) {
  const key = normalizeText(cleanTitle(song.title));
  const dup = (state.current && normalizeText(cleanTitle(state.current.title)) === key)
    || state.queue.some(q => normalizeText(cleanTitle(q.title)) === key);
  if (dup) {
    sendTo(info, { type: 'toast', text: 'That song is already in the queue' });
    return;
  }
  if (state.queue.length >= 100) {
    sendTo(info, { type: 'toast', text: 'The queue is full' });
    return;
  }
  if (!state.current && navigator.userActivation && !navigator.userActivation.hasBeenActive) {
    showNotice('Click anywhere on this page once so songs can play with sound.');
  }
  addToQueue(song, info.name, front);
  sendTo(info, { type: 'toast', text: front ? 'Playing next: ' + song.title : 'Added: ' + song.title });
}

function onHostData(info, msg) {
  if (!msg || typeof msg !== 'object' || !allow(info)) return;
  switch (msg.type) {
    case 'hello':
      info.name = cleanName(msg.name);
      renderRemoteModal();
      break;
    case 'add':
    case 'next': {
      const song = cleanSong(msg.song);
      if (song) remoteAdd(info, song, msg.type === 'next');
      break;
    }
    case 'skip':
      if (state.finishing) sendTo(info, { type: 'toast', text: 'The score screen is open on the main screen' });
      else if (state.current) playNext();
      break;
    case 'pause':
      hostPause();
      break;
    case 'resume':
      hostResume();
      break;
    case 'volume':
      hostVolume(Number(msg.value));
      break;
    case 'remove': {
      const i = state.queue.findIndex(q => q.qid === String(msg.qid));
      if (i >= 0) {
        state.queue.splice(i, 1);
        saveQueue();
        renderQueue();
      }
      break;
    }
    case 'top': {
      const i = state.queue.findIndex(q => q.qid === String(msg.qid));
      if (i > 0) {
        const [item] = state.queue.splice(i, 1);
        state.queue.unshift(item);
        saveQueue();
        renderQueue();
      }
      break;
    }
  }
  broadcastState(true);
}

function dropConn(info) {
  if (host.conns.get(info.conn.peer) === info) host.conns.delete(info.conn.peer);
  renderRemoteModal();
}

function onHostConnection(conn) {
  if (host.locked || host.conns.size >= 8) {
    conn.on('open', () => {
      try { conn.send({ type: 'reject', text: host.locked ? 'This room is locked' : 'This room is full' }); } catch (e) {}
      setTimeout(() => { try { conn.close(); } catch (e) {} }, 400);
    });
    return;
  }
  const info = { conn, name: 'Guest', hits: 0, stamp: Date.now() };
  conn.on('open', () => {
    const old = host.conns.get(conn.peer);
    if (old && old !== info) {
      try { old.conn.close(); } catch (e) {}
    }
    host.conns.set(conn.peer, info);
    renderRemoteModal();
    broadcastState(true);
  });
  conn.on('data', data => onHostData(info, data));
  conn.on('close', () => dropConn(info));
  conn.on('error', () => dropConn(info));
}

function openHostPeer(code) {
  host.code = code;
  host.ready = false;
  renderRemoteModal();
  const peer = new Peer(PEER_PREFIX + code, PEER_OPTIONS);
  host.peer = peer;
  peer.on('open', () => {
    host.ready = true;
    host.attempts = 0;
    renderRemoteModal();
  });
  peer.on('connection', onHostConnection);
  peer.on('disconnected', () => {
    host.ready = false;
    renderRemoteModal();
    setTimeout(() => {
      try { if (!peer.destroyed) peer.reconnect(); } catch (e) {}
    }, 2500);
  });
  peer.on('error', err => {
    host.ready = false;
    if (err.type === 'unavailable-id') {
      try { peer.destroy(); } catch (e) {}
      host.attempts++;
      if (host.attempts < 4) {
        setTimeout(() => openHostPeer(code), 2000);
      } else {
        const next = makeCode();
        try { localStorage.setItem('karaoke_room', next); } catch (e) {}
        host.attempts = 0;
        openHostPeer(next);
      }
    } else {
      setTimeout(() => {
        try { if (!peer.destroyed && peer.disconnected) peer.reconnect(); } catch (e) {}
      }, 4000);
    }
    renderRemoteModal();
  });
}

function drawQr(link) {
  if (typeof qrcode === 'undefined') {
    els.qrBox.textContent = 'QR code unavailable';
    return;
  }
  const qr = qrcode(0, 'M');
  qr.addData(link);
  qr.make();
  els.qrBox.innerHTML = qr.createSvgTag({ cellSize: 6, margin: 0, scalable: true });
  els.qrBox.dataset.link = link;
}

function renderRemoteModal() {
  const n = host.conns.size;
  els.remoteBadge.hidden = n === 0;
  els.remoteBadge.textContent = String(n);
  els.remoteBtn.classList.toggle('on', host.ready);
  els.roomCode.textContent = host.code || '-----';
  const link = host.code ? roomLink() : '';
  els.roomLink.value = link;
  if (host.ready && host.code) {
    if (els.qrBox.dataset.link !== link) drawQr(link);
  } else {
    els.qrBox.replaceChildren();
    els.qrBox.textContent = 'Connecting...';
    delete els.qrBox.dataset.link;
  }
  const local = location.protocol === 'file:' || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  let status;
  let warn = false;
  if (!host.ready) status = 'Connecting to the relay. This needs an internet connection.';
  else if (local) {
    status = 'This address only works on this computer. Open your deployed site (the Vercel link) so phones can reach it.';
    warn = true;
  } else status = n ? n + (n === 1 ? ' phone' : ' phones') + ' connected.' : 'Ready. Waiting for phones to scan.';
  els.remoteStatus.textContent = status;
  els.remoteStatus.classList.toggle('warn', warn);
  els.deviceEmpty.hidden = n > 0;
  const rows = Array.from(host.conns.values()).map(info => {
    const li = document.createElement('li');
    const name = document.createElement('span');
    name.textContent = info.name;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ghost';
    btn.textContent = 'Disconnect';
    btn.addEventListener('click', () => {
      sendTo(info, { type: 'reject', text: 'Disconnected by the main screen' });
      setTimeout(() => { try { info.conn.close(); } catch (e) {} }, 300);
      dropConn(info);
    });
    li.append(name, btn);
    return li;
  });
  els.deviceList.replaceChildren(...rows);
}

function closeRemoteModal() {
  els.remoteModal.hidden = true;
}

function startHost() {
  els.remoteBtn.addEventListener('click', () => {
    renderRemoteModal();
    els.remoteModal.hidden = false;
  });
  els.remoteClose.addEventListener('click', closeRemoteModal);
  els.remoteModal.addEventListener('click', e => {
    if (e.target === els.remoteModal) closeRemoteModal();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !els.remoteModal.hidden) closeRemoteModal();
  });
  els.lockToggle.addEventListener('change', () => {
    host.locked = els.lockToggle.checked;
  });
  els.copyLink.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(roomLink());
    } catch (e) {
      els.roomLink.select();
      try { document.execCommand('copy'); } catch (err) {}
    }
    showToast('Link copied');
  });
  document.addEventListener('click', () => {
    if (state.current && state.view === 'video' && !state.videoPlaying && !state.videoPaused && !state.finishing) {
      try { if (state.player && state.playerReady) state.player.playVideo(); } catch (e) {}
    }
  });

  if (typeof Peer === 'undefined') {
    els.remoteBtn.hidden = true;
    return;
  }
  let code = '';
  try { code = localStorage.getItem('karaoke_room') || ''; } catch (e) {}
  if (!/^[A-Z0-9]{4,8}$/.test(code)) {
    code = makeCode();
    try { localStorage.setItem('karaoke_room', code); } catch (e) {}
  }
  openHostPeer(code);
  setInterval(() => broadcastState(false), 700);
}

const rEls = {
  app: $('remoteApp'),
  status: $('rStatus'),
  art: $('rArt'),
  title: $('rTitle'),
  artist: $('rArtist'),
  state: $('rState'),
  pause: $('rPause'),
  skip: $('rSkip'),
  volRow: $('rVolRow'),
  vol: $('rVol'),
  form: $('rForm'),
  input: $('rInput'),
  listTitle: $('rListTitle'),
  results: $('rResults'),
  queue: $('rQueue'),
  queueEmpty: $('rQueueEmpty'),
  count: $('rCount'),
  nameModal: $('rNameModal'),
  nameForm: $('rNameForm'),
  nameInput: $('rNameInput')
};

const remote = {
  peer: null,
  conn: null,
  name: '',
  state: null,
  connected: false,
  stopped: false,
  timer: 0,
  guard: 0,
  country: '',
  searchSeq: 0,
  searchTimer: 0,
  volTimer: 0,
  dragging: false,
  resultTs: null
};

function setRStatus(kind, text) {
  rEls.status.className = 'pill ' + kind;
  rEls.status.textContent = text;
}

function sendRemote(msg) {
  if (!remote.connected || !remote.conn) return false;
  try {
    remote.conn.send(msg);
    return true;
  } catch (e) {
    return false;
  }
}

function scheduleReconnect(text, delay) {
  if (remote.stopped) return;
  setRStatus('wait', text);
  clearTimeout(remote.timer);
  remote.timer = setTimeout(connectRemote, delay || 2000);
}

function connectRemote() {
  clearTimeout(remote.timer);
  clearTimeout(remote.guard);
  if (typeof Peer === 'undefined') {
    setRStatus('error', 'Could not load the connection library');
    return;
  }
  try { if (remote.peer) remote.peer.destroy(); } catch (e) {}
  remote.connected = false;
  remote.stopped = false;
  setRStatus('wait', 'Connecting...');
  const peer = new Peer(PEER_OPTIONS);
  remote.peer = peer;
  remote.guard = setTimeout(() => {
    if (!remote.connected) scheduleReconnect('Still trying to reach the main screen...', 1000);
  }, 12000);
  peer.on('open', () => {
    const conn = peer.connect(PEER_PREFIX + REMOTE_ID, { reliable: true, serialization: 'json' });
    remote.conn = conn;
    conn.on('open', () => {
      clearTimeout(remote.guard);
      remote.connected = true;
      setRStatus('ok', 'Connected');
      sendRemote({ type: 'hello', name: remote.name || 'Guest' });
    });
    conn.on('data', onRemoteData);
    conn.on('close', () => {
      remote.connected = false;
      scheduleReconnect('Reconnecting...', 2000);
    });
    conn.on('error', () => {
      remote.connected = false;
      scheduleReconnect('Reconnecting...', 2000);
    });
  });
  peer.on('error', err => {
    remote.connected = false;
    if (err.type === 'peer-unavailable') scheduleReconnect('Room not found. Is the main screen open?', 4000);
    else scheduleReconnect('Reconnecting...', 3000);
  });
}

function onRemoteData(msg) {
  if (!msg || typeof msg !== 'object') return;
  if (msg.type === 'toast') {
    showToast(String(msg.text || ''));
  } else if (msg.type === 'reject') {
    remote.stopped = true;
    clearTimeout(remote.timer);
    clearTimeout(remote.guard);
    remote.connected = false;
    setRStatus('error', String(msg.text || 'Disconnected') + ' - tap to retry');
  } else if (msg.type === 'state') {
    remote.state = msg;
    renderRemote();
  }
}

function rRow(song, extraClass, tag) {
  const li = document.createElement('li');
  li.className = 'r-row' + (extraClass ? ' ' + extraClass : '');
  const img = document.createElement('img');
  img.src = song.cover || '';
  img.alt = '';
  const text = document.createElement('div');
  text.className = 'r-text';
  if (tag) {
    const t = document.createElement('div');
    t.className = 'r-tag';
    t.textContent = tag;
    text.append(t);
  }
  const title = document.createElement('div');
  title.className = 'r-t';
  title.textContent = song.title;
  const artist = document.createElement('div');
  artist.className = 'r-a';
  artist.textContent = song.artist + (song.by ? ' · ' + song.by : '');
  text.append(title, artist);
  const actions = document.createElement('div');
  actions.className = 'r-actions';
  li.append(img, text, actions);
  return { li, actions };
}

function rButton(label, className, onClick) {
  const btn = document.createElement('button');
  btn.type = 'button';
  if (className) btn.className = className;
  btn.textContent = label;
  btn.addEventListener('click', () => onClick(btn));
  return btn;
}

function sendSong(type, song, btn) {
  const ok = sendRemote({ type, song: { id: String(song.id), title: song.title, artist: song.artist, cover: song.cover } });
  if (!ok) {
    showToast('Not connected yet');
    return;
  }
  const label = btn.textContent;
  btn.textContent = 'Sent';
  btn.disabled = true;
  setTimeout(() => {
    btn.textContent = label;
    btn.disabled = false;
  }, 1500);
}

function renderRemoteResults(songs) {
  if (!songs.length) {
    const li = document.createElement('li');
    li.className = 'r-empty';
    li.textContent = 'No songs found';
    rEls.results.replaceChildren(li);
    return;
  }
  rEls.results.replaceChildren(...songs.map(song => {
    const { li, actions } = rRow(song);
    actions.append(
      rButton('+ Queue', 'add', btn => sendSong('add', song, btn)),
      rButton('Next', 'ghost', btn => sendSong('next', song, btn))
    );
    return li;
  }));
}

async function loadRemoteTrending() {
  rEls.listTitle.textContent = 'Trending now';
  try {
    const data = await fetchCharts(remote.country || 'ph');
    if (rEls.input.value.trim().length < 2) renderRemoteResults(data.songs.slice(0, 20));
  } catch (e) {
    rEls.results.replaceChildren();
  }
}

function onRemoteSearch() {
  clearTimeout(remote.searchTimer);
  const q = rEls.input.value.trim();
  if (q.length < 2) {
    remote.searchSeq++;
    loadRemoteTrending();
    return;
  }
  const seq = ++remote.searchSeq;
  remote.searchTimer = setTimeout(async () => {
    rEls.listTitle.textContent = 'Results for "' + q + '"';
    try {
      const songs = await fetchSearch(q, remote.country || 'ph', 25);
      if (seq === remote.searchSeq) renderRemoteResults(songs);
    } catch (e) {
      if (seq === remote.searchSeq) showToast('Search failed. Try again.');
    }
  }, 300);
}

const PLAYBACK_TEXT = {
  idle: '',
  loading: 'Finding the karaoke video...',
  playing: 'Playing',
  paused: 'Paused',
  ready: 'Waiting for Start on the main screen',
  score: 'Showing the score screen'
};

function renderRemote() {
  const s = remote.state;
  if (!s) return;
  if (s.country && s.country !== remote.country) {
    remote.country = s.country;
    if (rEls.input.value.trim().length < 2) loadRemoteTrending();
  }
  if (s.now) {
    rEls.title.textContent = s.now.title;
    rEls.artist.textContent = s.now.artist + (s.now.by ? ' · ' + s.now.by : '');
    rEls.art.src = s.now.cover || '';
    rEls.art.hidden = !s.now.cover;
  } else {
    rEls.title.textContent = 'Nothing playing';
    rEls.artist.textContent = 'Add a song to get started';
    rEls.art.hidden = true;
  }
  rEls.state.textContent = PLAYBACK_TEXT[s.playback] || '';
  const active = !!s.now && s.playback !== 'score';
  rEls.pause.disabled = !active || s.playback === 'loading';
  rEls.pause.textContent = s.playback === 'playing' ? 'Pause' : (s.playback === 'ready' ? 'Start' : (s.playback === 'paused' ? 'Resume' : 'Pause'));
  rEls.skip.disabled = !active;
  rEls.volRow.hidden = s.view !== 'video' || !s.now;
  if (!remote.dragging) rEls.vol.value = String(s.volume);

  const q = s.queue || [];
  rEls.count.textContent = String(q.length);
  rEls.count.hidden = q.length === 0;
  rEls.queueEmpty.hidden = q.length > 0;
  rEls.queue.replaceChildren(...q.map((song, i) => {
    const { li, actions } = rRow(song, i === 0 ? 'next' : '', i === 0 ? 'Next' : '');
    if (i > 0) actions.append(rButton('Next', 'ghost', () => sendRemote({ type: 'top', qid: song.qid })));
    actions.append(rButton('✕', 'ghost', () => sendRemote({ type: 'remove', qid: song.qid })));
    return li;
  }));

  const r = s.result;
  if (remote.resultTs === null) {
    remote.resultTs = r ? r.ts : 0;
  } else if (r && r.ts !== remote.resultTs) {
    remote.resultTs = r.ts;
    showToast((r.by || 'Singer') + ' scored ' + r.score + ' on ' + r.song);
  }
}

function showNameModal() {
  rEls.nameInput.value = remote.name;
  rEls.nameModal.hidden = false;
}

function startRemote() {
  document.querySelector('.top').hidden = true;
  document.querySelector('.layout').hidden = true;
  rEls.app.hidden = false;
  document.title = 'SingAlong Remote';
  try { remote.name = (localStorage.getItem('karaoke_name') || '').slice(0, 16); } catch (e) {}

  rEls.form.addEventListener('submit', e => {
    e.preventDefault();
    rEls.input.blur();
    onRemoteSearch();
  });
  rEls.input.addEventListener('input', onRemoteSearch);
  rEls.pause.addEventListener('click', () => {
    const playing = remote.state && remote.state.playback === 'playing';
    if (!sendRemote({ type: playing ? 'pause' : 'resume' })) showToast('Not connected yet');
  });
  rEls.skip.addEventListener('click', () => {
    if (!sendRemote({ type: 'skip' })) showToast('Not connected yet');
  });
  rEls.vol.addEventListener('pointerdown', () => { remote.dragging = true; });
  rEls.vol.addEventListener('pointerup', () => { remote.dragging = false; });
  rEls.vol.addEventListener('change', () => { remote.dragging = false; });
  rEls.vol.addEventListener('input', () => {
    remote.dragging = true;
    clearTimeout(remote.volTimer);
    remote.volTimer = setTimeout(() => sendRemote({ type: 'volume', value: Number(rEls.vol.value) }), 120);
  });
  rEls.status.addEventListener('click', () => {
    if (!remote.connected) connectRemote();
    else showNameModal();
  });
  rEls.nameForm.addEventListener('submit', e => {
    e.preventDefault();
    remote.name = rEls.nameInput.value.replace(/[<>]/g, '').trim().slice(0, 16) || 'Guest';
    try { localStorage.setItem('karaoke_name', remote.name); } catch (err) {}
    rEls.nameModal.hidden = true;
    sendRemote({ type: 'hello', name: remote.name });
  });

  if (!remote.name) showNameModal();
  connectRemote();
  loadRemoteTrending();
}

els.form.addEventListener('submit', e => {
  e.preventDefault();
  const q = els.input.value.trim();
  hideSuggest();
  els.input.blur();
  if (q) {
    addRecent(q);
    runSearch(q);
  } else {
    loadCharts();
  }
});

els.input.addEventListener('input', onSearchInput);
els.input.addEventListener('focus', onSearchInput);
els.input.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    e.preventDefault();
    hideSuggest();
  }
});

document.addEventListener('click', e => {
  if (!e.target.closest('.search')) hideSuggest();
});

els.country.addEventListener('change', () => {
  state.country = els.country.value;
  localStorage.setItem('karaoke_country', state.country);
  if (state.mode === 'search' && state.query) runSearch(state.query);
  else loadCharts();
});

els.refresh.addEventListener('click', () => {
  if (state.mode === 'search' && state.query) runSearch(state.query);
  else loadCharts();
});

els.clear.addEventListener('click', () => {
  state.queue = [];
  saveQueue();
  renderQueue();
});

els.skip.addEventListener('click', playNext);

els.scoreToggle.addEventListener('click', () => {
  scorer.enabled = !scorer.enabled;
  localStorage.setItem('karaoke_score', scorer.enabled ? '1' : '0');
  if (scorer.enabled) ensureMic();
  else stopMic();
  renderScoreToggle();
});

els.scoreForm.addEventListener('submit', e => {
  e.preventDefault();
  saveScoreFromModal();
});

els.scoreNext.addEventListener('click', closeScoreModal);

document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !els.scoreModal.hidden) closeScoreModal();
});

els.boardClear.addEventListener('click', () => {
  if (!window.confirm('Reset the leaderboard on this device?')) return;
  saveLocalBoard([]);
  loadBoard();
});
els.start.addEventListener('click', toggleStart);
els.restart.addEventListener('click', restartSong);
els.syncMinus.addEventListener('click', () => changeOffset(-0.5));
els.syncPlus.addEventListener('click', () => changeOffset(0.5));

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && state.running) requestWakeLock();
});

if (REMOTE_ID) {
  startRemote();
} else {
  setInterval(() => {
    if (state.mode === 'charts') loadCharts();
  }, 30 * 60 * 1000);

  if (hasKey()) {
    const yt = document.createElement('script');
    yt.src = 'https://www.youtube.com/iframe_api';
    document.head.append(yt);
  }

  els.country.value = state.country;
  resetScorer();
  renderScoreToggle();
  loadBoard();
  showView('idle');
  renderQueue();
  updateSyncLabel();
  setControls();
  loadCharts();
  startHost();
}
