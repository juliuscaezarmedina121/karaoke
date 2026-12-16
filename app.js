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
  micBtn: $('micBtn'),
  micText: $('micText'),
  live: $('live'),
  liveNum: $('liveNum'),
  board: $('board'),
  boardBtn: $('boardBtn'),
  boardList: $('boardList'),
  boardEmpty: $('boardEmpty'),
  boardClear: $('boardClear'),
  result: $('result'),
  rArt: $('rArt'),
  rTitle: $('rTitle'),
  rArtist: $('rArtist'),
  rRing: $('rRing'),
  rScore: $('rScore'),
  rGrade: $('rGrade'),
  rRank: $('rRank'),
  bVoice: $('bVoice'),
  vVoice: $('vVoice'),
  bClarity: $('bClarity'),
  vClarity: $('vClarity'),
  bSteady: $('bSteady'),
  vSteady: $('vSteady'),
  saveForm: $('saveForm'),
  nameInput: $('nameInput'),
  againBtn: $('againBtn'),
  boardGo: $('boardGo'),
  nextBtn: $('nextBtn')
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
  result: null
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
  ensureMic();
  window.scrollTo({ top: 0, behavior: 'smooth' });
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
    a.textContent = song.artist;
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

function addToQueue(song) {
  ensureMic();
  state.queue.push(song);
  saveQueue();
  renderQueue();
  if (!state.current) {
    playNext();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } else {
    showToast('Added to queue: ' + song.title);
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
  state.lines = [];
  state.lineEls = [];
  state.activeIndex = -1;
  state.synced = false;
  state.base = 0;
  els.lyrics.hidden = true;
  els.lyrics.classList.remove('plain');
  els.lyrics.replaceChildren();
  stopVideo();
  state.videoPlaying = false;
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
  resetScore();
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
  state.videoPlaying = false;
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
        if (state.pendingVideo) {
          state.player.loadVideoById(state.pendingVideo);
          state.pendingVideo = null;
        }
      },
      onStateChange: e => {
        state.videoPlaying = e.data === YT.PlayerState.PLAYING;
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
    els.nowArtist.textContent = song.artist;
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
  resetScore();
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


/* ---------- microphone scoring ---------- */

const FRAME_MS = 60;
const PITCH_N = 1024;
const NAME_KEY = 'karaoke_name';
const SCORES_KEY = 'karaoke_scores';
const MIN_SECONDS = 15;

const mic = {
  on: localStorage.getItem('karaoke_mic') !== '0',
  stream: null,
  ctx: null,
  analyser: null,
  buf: null,
  timer: 0,
  pending: null
};

const score = { mode: 'video', active: 0, voiced: 0, pitched: 0, steadyOk: 0, steadyN: 0, lastPitch: 0 };
const levelHistory = [];
let liveCounter = 0;

function resetScore() {
  score.active = 0;
  score.voiced = 0;
  score.pitched = 0;
  score.steadyOk = 0;
  score.steadyN = 0;
  score.lastPitch = 0;
  levelHistory.length = 0;
  updateLive();
}

function updateMicBtn() {
  els.micBtn.setAttribute('aria-pressed', mic.on ? 'true' : 'false');
  els.micText.textContent = mic.on ? 'Mic on' : 'Mic off';
}

function stopMic() {
  clearInterval(mic.timer);
  try { if (mic.stream) mic.stream.getTracks().forEach(t => t.stop()); } catch (e) {}
  try { if (mic.ctx) mic.ctx.close(); } catch (e) {}
  mic.stream = null;
  mic.ctx = null;
  mic.analyser = null;
  mic.buf = null;
}

function setMic(on) {
  mic.on = on;
  try { localStorage.setItem('karaoke_mic', on ? '1' : '0'); } catch (e) {}
  if (!on) stopMic();
  updateMicBtn();
  updateLive();
}

async function ensureMic() {
  if (!mic.on) return false;
  if (mic.stream && mic.stream.active) {
    if (mic.ctx && mic.ctx.state === 'suspended') mic.ctx.resume().catch(() => {});
    return true;
  }
  if (mic.pending) return mic.pending;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    setMic(false);
    showToast('This browser cannot use the microphone, so scoring is off');
    return false;
  }
  mic.pending = (async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false }
      });
      const Ctx = window.AudioContext || window.webkitAudioContext;
      const ctx = new Ctx();
      await ctx.resume().catch(() => {});
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 4096;
      ctx.createMediaStreamSource(stream).connect(analyser);
      mic.stream = stream;
      mic.ctx = ctx;
      mic.analyser = analyser;
      mic.buf = new Float32Array(analyser.fftSize);
      clearInterval(mic.timer);
      mic.timer = setInterval(scoreTick, FRAME_MS);
      showToast('Mic is on. Earphones give the most accurate score');
      return true;
    } catch (e) {
      setMic(false);
      showToast('Microphone blocked. Allow it in the browser to get scores');
      return false;
    } finally {
      mic.pending = null;
    }
  })();
  return mic.pending;
}

function detectPitch(buf, sampleRate) {
  const n = PITCH_N;
  let e0 = 0;
  for (let i = 0; i < n; i++) e0 += buf[i] * buf[i];
  if (e0 < 1e-6) return null;
  const minLag = Math.floor(sampleRate / 1000);
  const maxLag = Math.min(Math.floor(sampleRate / 80), buf.length - n - 1);
  const sums = new Float32Array(maxLag + 2);
  let best = 0;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += buf[i] * buf[i + lag];
    sums[lag] = sum;
    if (sum > best) best = sum;
  }
  if (best <= 0) return null;
  // take the first strong peak so multiples of the period are not picked (octave errors)
  let bestLag = 0;
  for (let lag = minLag + 1; lag < maxLag; lag++) {
    if (sums[lag] >= best * 0.9 && sums[lag] >= sums[lag - 1] && sums[lag] >= sums[lag + 1]) {
      bestLag = lag;
      best = sums[lag];
      break;
    }
  }
  if (!bestLag) return null;
  return { freq: sampleRate / bestLag, clarity: best / e0 };
}

// 1 when this moment should count toward the score, 0 when it should not
function scoringNow() {
  if (state.result) return 0;
  if (state.view === 'video') return state.videoPlaying ? 1 : 0;
  if (state.view === 'lyrics' && state.running && state.synced) {
    const t = elapsed();
    const idx = findIndex(t);
    if (idx < 0) return 0;
    const cur = state.lines[idx];
    const next = state.lines[idx + 1];
    if (cur.text === '♪') return 0;
    const end = Math.min(next ? next.t : cur.t + 5, cur.t + 8);
    return t < end ? 1 : 0;
  }
  return 0;
}

function scoreTick() {
  const an = mic.analyser;
  if (!an) return;
  an.getFloatTimeDomainData(mic.buf);
  const buf = mic.buf;
  let sum = 0;
  for (let i = 0; i < PITCH_N; i++) sum += buf[i] * buf[i];
  const rms = Math.sqrt(sum / PITCH_N);

  levelHistory.push(rms);
  if (levelHistory.length > 140) levelHistory.shift();

  if (!scoringNow()) return;

  const sorted = levelHistory.slice().sort((a, b) => a - b);
  const floor = sorted[Math.floor(sorted.length * 0.1)] || 0;
  const threshold = Math.max(0.018, floor * 3);

  score.mode = state.view;
  score.active++;
  if (rms > threshold) {
    score.voiced++;
    const p = detectPitch(buf, mic.ctx.sampleRate);
    if (p && p.clarity > 0.55) {
      score.pitched++;
      if (score.lastPitch) {
        const cents = Math.abs(1200 * Math.log2(p.freq / score.lastPitch));
        score.steadyN++;
        if (cents < 150) score.steadyOk++;
      }
      score.lastPitch = p.freq;
    } else {
      score.lastPitch = 0;
    }
  } else {
    score.lastPitch = 0;
  }
  if (++liveCounter % 8 === 0) updateLive();
}

function buildResult() {
  const target = score.mode === 'lyrics' ? 0.8 : 0.65;
  const sing = score.active ? score.voiced / score.active : 0;
  const part = Math.min(1, sing / target);
  const clarity = score.voiced ? Math.min(1, (score.pitched / score.voiced) / 0.7) : 0;
  const steady = score.steadyN ? score.steadyOk / score.steadyN : 0;
  const raw = 0.6 * part + 0.25 * clarity + 0.15 * steady;
  return {
    score: Math.round(Math.min(1, raw) * 100),
    sing: part,
    clarity,
    steady,
    seconds: score.active * FRAME_MS / 1000
  };
}

function updateLive() {
  const show = mic.on && !!mic.stream && !!state.current && !state.result && (state.view === 'video' || state.view === 'lyrics');
  els.live.hidden = !show;
  if (show) els.liveNum.textContent = score.active > 40 ? String(buildResult().score) : '0';
}

/* ---------- song end, result screen ---------- */

function gradeFor(n) {
  if (n >= 90) return 'Superstar! ★';
  if (n >= 80) return 'Amazing!';
  if (n >= 65) return 'Great job!';
  if (n >= 50) return 'Nice try!';
  if (n >= 30) return 'Keep going!';
  return 'Warm up and try again';
}

function finishSong() {
  if (state.result) return;
  const song = state.current;
  const res = buildResult();
  const counted = mic.on && !!mic.stream && res.seconds >= MIN_SECONDS;
  stopTimers();
  setEq(false);
  state.videoPlaying = false;
  if (song && counted) showResult(song, res);
  else playNext();
}

function setBar(bar, label, value) {
  const pct = Math.round(value * 100);
  bar.style.width = pct + '%';
  label.textContent = pct + '%';
}

function animateScore(target) {
  const start = performance.now();
  const dur = 1100;
  const step = now => {
    const k = Math.min(1, (now - start) / dur);
    const v = Math.round(target * (1 - Math.pow(1 - k, 3)));
    els.rScore.textContent = String(v);
    els.rRing.style.setProperty('--v', String(v));
    if (k < 1 && state.result) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function showResult(song, res) {
  state.result = { song, res, saved: false };
  updateLive();
  els.rArt.src = song.cover;
  els.rTitle.textContent = song.title;
  els.rArtist.textContent = song.artist;
  els.rGrade.textContent = gradeFor(res.score);
  els.rScore.textContent = '0';
  els.rRing.style.setProperty('--v', '0');
  setBar(els.bVoice, els.vVoice, 0);
  setBar(els.bClarity, els.vClarity, 0);
  setBar(els.bSteady, els.vSteady, 0);
  els.nameInput.value = localStorage.getItem(NAME_KEY) || '';
  els.saveForm.hidden = false;
  els.rRank.hidden = true;
  els.nextBtn.textContent = state.queue.length ? 'Next song' : 'Done';
  els.result.hidden = false;
  document.body.classList.add('modal-open');
  animateScore(res.score);
  setTimeout(() => {
    setBar(els.bVoice, els.vVoice, res.sing);
    setBar(els.bClarity, els.vClarity, res.clarity);
    setBar(els.bSteady, els.vSteady, res.steady);
  }, 80);
  if (window.matchMedia && window.matchMedia('(pointer: fine)').matches) els.nameInput.focus();
}

function closeResult() {
  els.result.hidden = true;
  document.body.classList.remove('modal-open');
  state.result = null;
}

/* ---------- leaderboard ---------- */

function getScores() {
  try {
    const list = JSON.parse(localStorage.getItem(SCORES_KEY) || '[]');
    return Array.isArray(list) ? list : [];
  } catch (e) {
    return [];
  }
}

function saveScores(list) {
  try { localStorage.setItem(SCORES_KEY, JSON.stringify(list)); } catch (e) {}
}

function addScore(entry) {
  const list = getScores();
  list.push(entry);
  list.sort((a, b) => b.score - a.score || a.ts - b.ts);
  const top = list.slice(0, 50);
  saveScores(top);
  return top.indexOf(entry) + 1;
}

function renderBoard(highlightTs) {
  const list = getScores().slice(0, 10);
  els.boardList.replaceChildren();
  els.boardEmpty.hidden = list.length > 0;
  els.boardClear.hidden = list.length === 0;
  list.forEach((entry, i) => {
    const li = document.createElement('li');
    if (highlightTs && entry.ts === highlightTs) li.className = 'new';
    const rank = document.createElement('span');
    rank.className = 'b-rank';
    rank.textContent = String(i + 1);
    const img = document.createElement('img');
    img.src = entry.cover || '';
    img.alt = '';
    const text = document.createElement('div');
    text.className = 'b-text';
    const name = document.createElement('div');
    name.className = 'b-name';
    name.textContent = entry.name;
    const song = document.createElement('div');
    song.className = 'b-song';
    song.textContent = entry.title + ' - ' + entry.artist;
    text.append(name, song);
    const pts = document.createElement('span');
    pts.className = 'b-score';
    pts.textContent = String(entry.score);
    li.append(rank, img, text, pts);
    els.boardList.append(li);
  });
}

function jumpToBoard() {
  els.board.scrollIntoView({ behavior: 'smooth', block: 'start' });
  els.board.classList.remove('flash');
  void els.board.offsetWidth;
  els.board.classList.add('flash');
}

els.saveForm.addEventListener('submit', e => {
  e.preventDefault();
  const r = state.result;
  if (!r || r.saved) return;
  const name = els.nameInput.value.trim().slice(0, 16) || 'Singer';
  try { localStorage.setItem(NAME_KEY, name); } catch (err) {}
  const entry = {
    name,
    score: r.res.score,
    title: r.song.title,
    artist: r.song.artist,
    cover: r.song.cover,
    ts: Date.now()
  };
  const rank = addScore(entry);
  r.saved = true;
  els.saveForm.hidden = true;
  els.rRank.textContent = rank ? 'You are #' + rank + ' on the leaderboard!' : 'Saved, but it did not make the top 50.';
  els.rRank.hidden = false;
  renderBoard(entry.ts);
});

els.nextBtn.addEventListener('click', () => {
  closeResult();
  playNext();
});

els.againBtn.addEventListener('click', () => {
  const song = state.result && state.result.song;
  closeResult();
  if (song) startSong(song);
});

els.boardGo.addEventListener('click', () => {
  closeResult();
  jumpToBoard();
});

els.boardBtn.addEventListener('click', jumpToBoard);

els.boardClear.addEventListener('click', () => {
  if (window.confirm('Clear all saved scores?')) {
    saveScores([]);
    renderBoard();
  }
});

els.micBtn.addEventListener('click', () => {
  if (mic.on) {
    setMic(false);
  } else {
    setMic(true);
    ensureMic();
  }
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && state.result) closeResult();
});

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
els.start.addEventListener('click', toggleStart);
els.restart.addEventListener('click', restartSong);
els.syncMinus.addEventListener('click', () => changeOffset(-0.5));
els.syncPlus.addEventListener('click', () => changeOffset(0.5));

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && state.running) requestWakeLock();
});

setInterval(() => {
  if (state.mode === 'charts') loadCharts();
}, 30 * 60 * 1000);

if (hasKey()) {
  const yt = document.createElement('script');
  yt.src = 'https://www.youtube.com/iframe_api';
  document.head.append(yt);
}

els.country.value = state.country;
updateMicBtn();
renderBoard();
showView('idle');
renderQueue();
updateSyncLabel();
setControls();
loadCharts();
