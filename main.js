const msg = document.querySelector('#msg');
const bulkForm = document.querySelector('#bulkForm');
const toggleMaskBtn = document.querySelector('#toggleMaskBtn');

const urlInputs = [
  document.querySelector('#url1'),
  document.querySelector('#url2'),
  document.querySelector('#url3'),
  document.querySelector('#url4'),
];

const fillDemoBtn = document.querySelector('#fillDemoBtn');
const clearAllBtn = document.querySelector('#clearAllBtn');

function setMsg(text, type) {
  msg.textContent = text;
  msg.className = `msg ${type || ''}`.trim();
}

/**
 * ✅ 改用 sessionStorage 專用 Key
 * 使用 v2_session 確保不與舊的 localStorage 資料混淆
 */
const STORAGE_KEYS = {
  tracks: 'blindTestPlayer.tracks.v2_session',
  maskOff: 'blindTestPlayer.maskOff.v2_session',
};

/**
 * 解析 YouTube URL → embed URL
 * 增加 youtube-nocookie.com 支援，避免帳號同步干擾
 */
function toYouTubeEmbedUrl(raw) {
  if (!raw || !raw.trim()) return null;

  let url;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }

  const host = url.hostname.replace('www.', '').toLowerCase();
  let videoId = null;

  if (host === 'youtu.be') {
    videoId = url.pathname.slice(1);
  } else if (host === 'youtube.com' || host === 'm.youtube.com') {
    if (url.pathname === '/watch') videoId = url.searchParams.get('v');
    else if (url.pathname.startsWith('/embed/')) videoId = url.pathname.split('/embed/')[1];
    else if (url.pathname.startsWith('/shorts/')) videoId = url.pathname.split('/shorts/')[1];
  }

  if (!videoId) return null;
  videoId = videoId.split('?')[0].split('&')[0];

  let start = 0;
  const spStart = url.searchParams.get('start');
  if (spStart && /^\d+$/.test(spStart)) start = parseInt(spStart, 10);
  const spT = url.searchParams.get('t');
  if (!start && spT) start = parseTimeToSeconds(spT);

  // 使用 youtube-nocookie 防止跨視窗帳號同步播放狀態
  const embed = new URL(`https://www.youtube-nocookie.com/embed/${videoId}`);
  if (start > 0) embed.searchParams.set('start', String(start));

  return embed.toString();
}

function parseTimeToSeconds(t) {
  if (/^\d+$/.test(t)) return parseInt(t, 10);
  const m = t.match(/(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?/i);
  if (!m) return 0;
  const h = parseInt(m[1] || '0', 10);
  const mm = parseInt(m[2] || '0', 10);
  const ss = parseInt(m[3] || '0', 10);
  const sec = h * 3600 + mm * 60 + ss;
  return Number.isFinite(sec) ? sec : 0;
}

function embedToWatchUrl(embedUrl) {
  try {
    const u = new URL(embedUrl);
    const videoId = u.pathname.split('/').filter(Boolean).pop();
    if (!videoId) return '';
    let watch = `https://www.youtube.com/watch?v=${videoId}`;
    const start = u.searchParams.get('start');
    if (start) watch += `&t=${start}`;
    return watch;
  } catch {
    return '';
  }
}

function updateTrack(trackNo, embedUrl) {
  const item = document.querySelector(`.iframe-item[data-track="${trackNo}"]`);
  if (!item) return false;
  const iframe = item.querySelector('iframe');
  iframe.src = embedUrl;
  return true;
}

function syncInputsFromIframes() {
  urlInputs.forEach((input, idx) => {
    const trackNo = idx + 1;
    const item = document.querySelector(`.iframe-item[data-track="${trackNo}"]`);
    if (!item) return;
    const iframe = item.querySelector('iframe');
    const current = iframe?.getAttribute('src') || '';
    const watch = embedToWatchUrl(current);
    input.value = watch || current || '';
  });
}

/* -------------------------------------------------------
 * ✅ 核心修改：全部改為 sessionStorage
 * ----------------------------------------------------- */

function loadTracksFromStorage() {
  try {
    // 徹底改為 sessionStorage
    const raw = sessionStorage.getItem(STORAGE_KEYS.tracks);
    if (!raw) return null;
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return null;
    return Array.from({ length: 4 }, (_, i) => (typeof arr[i] === 'string' ? arr[i] : ''));
  } catch {
    return null;
  }
}

function saveTracksToStorage() {
  const arr = urlInputs.map(i => (i.value || '').trim());
  try {
    // 徹底改為 sessionStorage
    sessionStorage.setItem(STORAGE_KEYS.tracks, JSON.stringify(arr));
  } catch { }
}

function applyTracks(tracks, { showMsg = false } = {}) {
  let updated = 0;
  const errors = [];
  tracks.forEach((raw, idx) => {
    const trackNo = idx + 1;
    const value = (raw || '').trim();
    if (!value) return;
    const embedUrl = toYouTubeEmbedUrl(value);
    if (!embedUrl) return;
    const ok = updateTrack(trackNo, embedUrl);
    if (ok) {
      urlInputs[idx].value = embedToWatchUrl(embedUrl) || value;
      updated++;
    }
  });
  if (showMsg && updated > 0) setMsg(`已載入 ${updated} 首曲目 ✅`, 'ok');
}

function bootLoad() {
  const saved = loadTracksFromStorage();
  if (saved && saved.some(v => v && v.trim())) {
    applyTracks(saved, { showMsg: false });
  } else {
    syncInputsFromIframes();
  }
}

/* --- 遮罩狀態也改為 sessionStorage --- */
function loadMaskState() {
  try {
    return sessionStorage.getItem(STORAGE_KEYS.maskOff) === '1';
  } catch {
    return false;
  }
}
function saveMaskState(isOff) {
  try {
    sessionStorage.setItem(STORAGE_KEYS.maskOff, isOff ? '1' : '0');
  } catch { }
}
function applyMaskState(isOff) {
  const body = document.body;
  body.classList.toggle('mask-off', isOff);
  const maskOn = !isOff;
  toggleMaskBtn?.setAttribute('aria-pressed', String(maskOn));
  if (toggleMaskBtn) toggleMaskBtn.textContent = `遮罩：${maskOn ? '開' : '關'}`;
}

/* --- 事件監聽 --- */
bulkForm.addEventListener('submit', (e) => {
  e.preventDefault();
  setMsg('');
  let updated = 0;
  urlInputs.forEach((input, idx) => {
    const trackNo = idx + 1;
    const raw = input.value.trim();
    if (!raw) return;
    const embedUrl = toYouTubeEmbedUrl(raw);
    if (embedUrl && updateTrack(trackNo, embedUrl)) {
      input.value = embedToWatchUrl(embedUrl) || raw;
      updated++;
    }
  });
  if (updated > 0) {
    saveTracksToStorage();
    setMsg(`已套用並儲存 ${updated} 首（僅限此分頁） ✅`, 'ok');
  }
});

fillDemoBtn.addEventListener('click', () => {
  urlInputs[0].value = 'https://www.youtube.com/watch?v=tTGEo3scnq8';
  urlInputs[1].value = 'https://www.youtube.com/watch?v=UtkIWqISreY';
  urlInputs[2].value = 'https://www.youtube.com/watch?v=yDSxPiFOrEY&t=20';
  urlInputs[3].value = 'https://www.youtube.com/watch?v=EvNsPyp5O2I';
  saveTracksToStorage();
  setMsg('已填入示範（已保存）。', 'ok');
});

clearAllBtn.addEventListener('click', () => {
  urlInputs.forEach(i => (i.value = ''));
  saveTracksToStorage();
  setMsg('已清空儲存內容。', 'ok');
});

toggleMaskBtn.addEventListener('click', () => {
  const body = document.body;
  const isOff = body.classList.toggle('mask-off');
  applyMaskState(isOff);
  saveMaskState(isOff);
});

// 進站啟動
applyMaskState(loadMaskState());
bootLoad();