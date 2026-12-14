const YOUTUBE_API_KEY = 'PASTE_YOUR_YOUTUBE_API_KEY_HERE';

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
  alt: document.getElementById('altBtn'),
  nowTitle: document.getElementById('nowTitle'),
  nowArtist: document.getElementById('nowArtist'),
  notice: document.getElementById('notice'),
  placeholder: document.getElementById('placeholder'),
  manual: document.getElementById('manual'),
  manualTitle: document.getElementById('manualTitle'),
  manualLink: document.getElementById('manualLink'),
  manualForm: document.getElementById('manualForm'),
  manualInput: document.getElementById('manualInput')
};

const state = {
  country: localStorage.getItem('karaoke_country') || 'ph',
  mode: 'charts',
  query: '',
  queue: JSON.parse(localStorage.getItem('karaoke_queue') || '[]'),
  current: null,
  videos: [],
  videoIndex: 0,
  player: null,
  playerReady: false,
  pendingVideo: null
};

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

function extractVideoId(text) {
  const value = (text || '').trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(value)) return value;
  const m = value.match(/(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/|\/live\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : null;
}

function savedLink(song) {
  return localStorage.getItem('karaoke_link_' + song.id);
}

function showManual(song) {
  els.manualTitle.textContent = song.title + ' - ' + song.artist;
  els.manualLink.href = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(song.title + ' ' + song.artist + ' karaoke');
  els.manualInput.value = '';
  els.manual.hidden = false;
}

function hideManual() {
  els.manual.hidden = true;
}

async function fetchVideos(song) {
  const cacheKey = 'karaoke_vid_' + song.id;
  const cached = localStorage.getItem(cacheKey);
  if (cached) return JSON.parse(cached);

  if (!YOUTUBE_API_KEY || YOUTUBE_API_KEY.startsWith('PASTE_')) {
    const err = new Error('no_key');
    err.code = 'no_key';
    throw err;
  }

  const params = new URLSearchParams({
    part: 'snippet',
    type: 'video',
    videoEmbeddable: 'true',
    maxResults: 5,
    q: song.title + ' ' + song.artist + ' karaoke',
    key: YOUTUBE_API_KEY
  });
  const data = await getJSON('https://www.googleapis.com/youtube/v3/search?' + params.toString());
  const videos = (data.items || []).map(i => ({
    videoId: i.id.videoId,
    title: i.snippet.title
  }));
  if (!videos.length) {
    const err = new Error('no_video');
    err.code = 'no_video';
    throw err;
  }
  localStorage.setItem(cacheKey, JSON.stringify(videos));
  return videos;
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
  sing.addEventListener('click', () => playNow(song));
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
    localStorage.setItem(cacheKey, JSON.stringify(data));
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

function playNow(song) {
  state.current = null;
  startSong(song);
}

function playNext() {
  const next = state.queue.shift();
  saveQueue();
  renderQueue();
  if (next) {
    startSong(next);
  } else {
    state.current = null;
    els.nowTitle.textContent = 'Nothing playing';
    els.nowArtist.textContent = '';
    els.placeholder.classList.remove('hide');
    hideManual();
    if (state.player && state.playerReady) state.player.stopVideo();
  }
}

async function startSong(song) {
  state.current = song;
  els.nowTitle.textContent = song.title;
  els.nowArtist.textContent = song.artist;
  showNotice('');
  hideManual();
  const saved = savedLink(song);
  if (saved) {
    state.videos = [{ videoId: saved, title: song.title }];
    state.videoIndex = 0;
    loadVideo(saved);
    return;
  }
  try {
    state.videos = await fetchVideos(song);
    state.videoIndex = 0;
    loadVideo(state.videos[0].videoId);
  } catch (e) {
    if (e.code === 'no_key') {
      if (state.current === song) showManual(song);
    } else if (e.code === 'no_video') {
      showNotice('No karaoke video found for this song. Skipping to the next one.');
      setTimeout(playNext, 2500);
    } else {
      showNotice('Could not look up the karaoke video. The YouTube daily limit may be used up, or the key is invalid.');
    }
  }
}

function loadVideo(id) {
  els.placeholder.classList.add('hide');
  if (state.player && state.playerReady) {
    state.player.loadVideoById(id);
  } else {
    state.pendingVideo = id;
  }
}

function onYouTubeIframeAPIReady() {
  state.player = new YT.Player('player', {
    width: '100%',
    height: '100%',
    playerVars: { autoplay: 1, rel: 0, modestbranding: 1 },
    events: {
      onReady: () => {
        state.playerReady = true;
        if (state.pendingVideo) {
          state.player.loadVideoById(state.pendingVideo);
          state.pendingVideo = null;
        }
      },
      onStateChange: e => {
        if (e.data === YT.PlayerState.ENDED) playNext();
      },
      onError: () => {
        showNotice('This video cannot be played. Skipping to the next one.');
        setTimeout(playNext, 2000);
      }
    }
  });
}
window.onYouTubeIframeAPIReady = onYouTubeIframeAPIReady;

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

els.manualForm.addEventListener('submit', e => {
  e.preventDefault();
  const id = extractVideoId(els.manualInput.value);
  if (!id) {
    showNotice('That does not look like a YouTube link. Copy the video link and paste it again.');
    return;
  }
  showNotice('');
  if (state.current) localStorage.setItem('karaoke_link_' + state.current.id, id);
  state.videos = [{ videoId: id, title: state.current ? state.current.title : '' }];
  state.videoIndex = 0;
  hideManual();
  loadVideo(id);
});

els.skip.addEventListener('click', playNext);

els.alt.addEventListener('click', () => {
  if (state.videos.length < 2) return;
  state.videoIndex = (state.videoIndex + 1) % state.videos.length;
  loadVideo(state.videos[state.videoIndex].videoId);
});

setInterval(() => {
  if (state.mode === 'charts') loadCharts();
}, 30 * 60 * 1000);

els.country.value = state.country;
renderQueue();
loadCharts();

const tag = document.createElement('script');
tag.src = 'https://www.youtube.com/iframe_api';
document.head.append(tag);
