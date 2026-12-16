const YOUTUBE_API_KEY = 'AIzaSyDYsl0OaTVOoIxxvR4sflY9vFGcSzA3iDo';

const els = {
  form: document.getElementById('searchForm'),
  input: document.getElementById('searchInput'),
  country: document.getElementById('country'),
  songs: document.getElementById('songs'),
  listTitle: document.getElementById('listTitle'),
  updated: document.getElementById('updated'),
  refresh: document.getElementById('refreshBtn'),
  queueList: document.getElementById('queueList'),
  queueEmpty: document.getElementById('queueEmpty'),
  clear: document.getElementById('clearBtn'),
  skip: document.getElementById('skipBtn'),
  start: document.getElementById('startBtn'),
  restart: document.getElementById('restartBtn'),
  syncMinus: document.getElementById('syncMinus'),
  syncPlus: document.getElementById('syncPlus'),
  syncLabel: document.getElementById('syncLabel'),
  nowTitle: document.getElementById('nowTitle'),
  nowArtist: document.getElementById('nowArtist'),
  notice: document.getElementById('notice'),
  stageMsg: document.getElementById('stageMsg'),
  lyrics: document.getElementById('lyrics'),
  countdown: document.getElementById('countdown'),
  playerWrap: document.getElementById('playerWrap'),
  lyrControls: document.getElementById('lyrControls'),
  alt: document.getElementById('altBtn'),
  hint: document.getElementById('hint')
};

const state = {
  country: localStorage.getItem('karaoke_country') || 'ph',
  mode: 'charts',
  query: '',
  queue: JSON.parse(localStorage.getItem('karaoke_queue') || '[]'),
  current: null,
  token: 0,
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
  view: 'idle',
  videos: [],
  videoIndex: 0,
  player: null,
  playerReady: false,
  pendingVideo: null
};

const HINT_VIDEO = 'The karaoke video plays with sound and lyrics. Tap Other version if it is not the one you want.';
const HINT_LYRICS = 'Play the song on your phone, speaker, or music app, then press Start at the same moment. If the lyrics run early or late, use the sync buttons.';

function hasKey() {
  return !!YOUTUBE_API_KEY && !YOUTUBE_API_KEY.startsWith('PASTE_');
}

function showView(view) {
  state.view = view;
  const video = view === 'video';
  els.playerWrap.hidden = !video;
  els.lyrControls.hidden = video || (view === 'idle' && hasKey());
  els.alt.hidden = !video;
  els.hint.textContent = video || (view === 'idle' && hasKey()) ? HINT_VIDEO : HINT_LYRICS;
  if (video) els.stageMsg.hidden = true;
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

async function fetchVideos(song) {
  const cacheKey = 'karaoke_vid_' + song.id;
  try {
    const cached = localStorage.getItem(cacheKey);
    if (cached) return JSON.parse(cached);
  } catch (e) {}
  const params = new URLSearchParams({
    part: 'snippet',
    type: 'video',
    videoEmbeddable: 'true',
    maxResults: 5,
    q: song.title + ' ' + song.artist + ' karaoke',
    key: YOUTUBE_API_KEY
  });
  const data = await getJSON('https://www.googleapis.com/youtube/v3/search?' + params.toString());
  const videos = (data.items || []).map(i => ({ videoId: i.id.videoId, title: i.snippet.title }));
  if (!videos.length) {
    const err = new Error('no_video');
    err.code = 'no_video';
    throw err;
  }
  try { localStorage.setItem(cacheKey, JSON.stringify(videos)); } catch (e) {}
  return videos;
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
        if (state.pendingVideo) {
          state.player.loadVideoById(state.pendingVideo);
          state.pendingVideo = null;
        }
      },
      onStateChange: e => {
        if (e.data === YT.PlayerState.ENDED && state.view === 'video') playNext();
      },
      onError: onVideoError
    }
  });
}
window.onYouTubeIframeAPIReady = onYouTubeIframeAPIReady;

async function fetchCharts(country) {
  const data = await getJSON('https://rss.applemarketingtools.com/api/v2/' + country + '/music/most-played/50/songs.json');
  const songs = data.feed.results.map(r => ({
    id: r.id,
    title: r.name,
    artist: r.artistName,
    cover: bigCover(r.artworkUrl100)
  }));
  return { songs, updated: data.feed.updated || null };
}

async function fetchSearch(q, country) {
  const params = new URLSearchParams({
    term: q,
    media: 'music',
    entity: 'song',
    limit: 30,
    country
  });
  const data = await getJSON('https://itunes.apple.com/search?' + params.toString());
  return data.results.map(r => ({
    id: r.trackId,
    title: r.trackName,
    artist: r.artistName,
    cover: bigCover(r.artworkUrl100)
  }));
}

function songCard(song) {
  const card = document.createElement('div');
  card.className = 'card';

  const img = document.createElement('img');
  img.src = song.cover;
  img.alt = '';
  img.loading = 'lazy';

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
  sing.className = 'sing';
  sing.textContent = 'Sing';
  sing.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    startSong(song);
  });
  const add = document.createElement('button');
  add.textContent = '+ Queue';
  add.addEventListener('click', () => addToQueue(song));
  actions.append(sing, add);

  card.append(img, info, actions);
  return card;
}

function renderSongs(songs) {
  els.songs.replaceChildren();
  if (!songs.length) {
    const p = document.createElement('p');
    p.className = 'empty';
    p.textContent = 'No songs found';
    els.songs.append(p);
    return;
  }
  songs.forEach(s => els.songs.append(songCard(s)));
}

function renderQueue() {
  els.queueList.replaceChildren();
  els.queueEmpty.hidden = state.queue.length > 0;
  state.queue.forEach((song, i) => {
    const li = document.createElement('li');
    const img = document.createElement('img');
    img.src = song.cover;
    img.alt = '';
    const text = document.createElement('div');
    text.className = 'q-text';
    const t = document.createElement('div');
    t.className = 'q-t';
    t.textContent = song.title;
    const a = document.createElement('div');
    a.className = 'q-a';
    a.textContent = song.artist;
    text.append(t, a);
    const rm = document.createElement('button');
    rm.textContent = '✕';
    rm.addEventListener('click', () => {
      state.queue.splice(i, 1);
      saveQueue();
      renderQueue();
    });
    li.append(img, text, rm);
    els.queueList.append(li);
  });
}

async function loadCharts() {
  state.mode = 'charts';
  els.listTitle.textContent = 'Trending now';
  els.songs.replaceChildren();
  const cacheKey = 'karaoke_charts_' + state.country;
  try {
    const data = await fetchCharts(state.country);
    try { localStorage.setItem(cacheKey, JSON.stringify(data)); } catch (e) {}
    renderSongs(data.songs);
    els.updated.textContent = data.updated ? 'Updated ' + new Date(data.updated).toLocaleString() : '';
    showNotice('');
  } catch (e) {
    const cached = localStorage.getItem(cacheKey);
    if (cached) {
      const data = JSON.parse(cached);
      renderSongs(data.songs);
      els.updated.textContent = 'Offline copy';
      showNotice('Could not reach the song chart. Showing the last saved list.');
    } else {
      showNotice('Could not load the latest songs. Check your internet connection and try again.');
    }
  }
}

async function runSearch(q) {
  state.mode = 'search';
  state.query = q;
  els.listTitle.textContent = 'Results for "' + q + '"';
  els.updated.textContent = '';
  try {
    const songs = await fetchSearch(q, state.country);
    renderSongs(songs);
    showNotice('');
  } catch (e) {
    showNotice('Search failed. Try again in a moment.');
  }
}

function addToQueue(song) {
  state.queue.push(song);
  saveQueue();
  renderQueue();
  if (!state.current) playNext();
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

function stopTimers() {
  cancelAnimationFrame(state.raf);
  clearInterval(state.countTimer);
  state.running = false;
  state.counting = false;
  els.countdown.hidden = true;
  releaseWakeLock();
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
  try {
    if (state.player && state.playerReady) state.player.stopVideo();
  } catch (e) {}
  state.pendingVideo = null;
  showView('idle');
  setControls();
}

function showMessage(text) {
  els.stageMsg.textContent = text;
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
    playNext();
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
  setControls();
  state.raf = requestAnimationFrame(tick);
}

function pauseRun() {
  state.base = state.base + (performance.now() - state.startedAt) / 1000;
  state.running = false;
  cancelAnimationFrame(state.raf);
  releaseWakeLock();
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
    els.nowTitle.textContent = 'Nothing playing';
    els.nowArtist.textContent = '';
    showMessage('Pick a song and press Sing');
  }
}

async function startSong(song) {
  const token = ++state.token;
  state.current = song;
  resetStage();
  state.offset = 0;
  updateSyncLabel();
  els.nowTitle.textContent = song.title;
  els.nowArtist.textContent = song.artist;
  showNotice('');

  if (hasKey()) {
    showMessage('Finding karaoke video...');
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
  try {
    if (state.player && state.playerReady) state.player.stopVideo();
  } catch (e) {}
  state.pendingVideo = null;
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

els.form.addEventListener('submit', e => {
  e.preventDefault();
  const q = els.input.value.trim();
  if (q) runSearch(q);
  else loadCharts();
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
els.alt.addEventListener('click', () => {
  if (state.videos.length < 2) return;
  state.videoIndex = (state.videoIndex + 1) % state.videos.length;
  playVideo(state.videos[state.videoIndex].videoId);
});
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
showView('idle');
renderQueue();
updateSyncLabel();
setControls();
loadCharts();
