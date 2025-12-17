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
 * ✅ localStorage key（你可以改，但改了舊的就讀不到）
 * - tracks: 儲存 4 首的「watch url」或「原始輸入」
 * - maskOff: 儲存遮罩狀態
 */
const STORAGE_KEYS = {
  tracks: 'blindTestPlayer.tracks.v1',
  maskOff: 'blindTestPlayer.maskOff.v1',
};

/**
 * 解析 YouTube URL → embed URL
 * 支援：
 * - watch?v=
 * - youtu.be/
 * - embed/
 * - shorts/
 * 以及 start= / t= (秒數或 1m30s)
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

  const embed = new URL(`https://www.youtube.com/embed/${videoId}`);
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

/** embed URL → watch URL（讓輸入框顯示「目前使用的可讀連結」） */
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

/** 初次載入：把目前 iframe 的 src 回填到輸入框 */
function syncInputsFromIframes() {
  urlInputs.forEach((input, idx) => {
    const trackNo = idx + 1;
    const item = document.querySelector(`.iframe-item[data-track="${trackNo}"]`);
    if (!item) return;

    const iframe = item.querySelector('iframe');
    const current = iframe?.getAttribute('src') || '';
    const watch = embedToWatchUrl(current);

    // 如果解析不到，就先照實放 iframe src（至少「有東西」）
    input.value = watch || current || '';
  });
}

/* -------------------------------------------------------
 * ✅ 新增：localStorage 存取（核心）
 * ----------------------------------------------------- */

/** 讀取已儲存的 tracks（回傳長度 4 的陣列或 null） */
function loadTracksFromStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.tracks);
    if (!raw) return null;
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return null;

    // 確保至少 4 格，不夠補空字串
    const fixed = Array.from({ length: 4 }, (_, i) => (typeof arr[i] === 'string' ? arr[i] : ''));
    return fixed;
  } catch {
    return null;
  }
}

/** 儲存目前 inputs（存「input.value」即可；watch url 或原始輸入都行） */
function saveTracksToStorage() {
  const arr = urlInputs.map(i => (i.value || '').trim());
  try {
    localStorage.setItem(STORAGE_KEYS.tracks, JSON.stringify(arr));
  } catch {
    // localStorage 滿了或被禁用，就算了（不影響主功能）
  }
}

/** 把 storage 裡的 tracks 套用到 iframe + 回填 input */
function applyTracks(tracks, { showMsg = false } = {}) {
  let updated = 0;
  const errors = [];

  tracks.forEach((raw, idx) => {
    const trackNo = idx + 1;
    const value = (raw || '').trim();
    if (!value) return;

    const embedUrl = toYouTubeEmbedUrl(value);
    if (!embedUrl) {
      errors.push(`曲目 ${trackNo}：儲存的連結無效（已略過）`);
      return;
    }

    const ok = updateTrack(trackNo, embedUrl);
    if (!ok) {
      errors.push(`曲目 ${trackNo}：找不到播放器區塊（已略過）`);
      return;
    }

    // 回填成可讀的 watch url
    urlInputs[idx].value = embedToWatchUrl(embedUrl) || value;
    updated++;
  });

  if (showMsg) {
    if (errors.length) setMsg(errors.join('；'), 'err');
    else if (updated > 0) setMsg(`已從瀏覽器記憶體自動載入 ${updated} 首 ✅`, 'ok');
  }
}

/** ✅ 進站時：優先使用 localStorage 的 tracks；沒有才用 iframe 現狀 */
function bootLoad() {
  const saved = loadTracksFromStorage();

  if (saved && saved.some(v => v && v.trim())) {
    applyTracks(saved, { showMsg: false }); // 你想要提示可改 true
  } else {
    // 第一次來或沒存過：就用原本 iframe 的示範內容回填 input
    syncInputsFromIframes();
  }
}

/* -------------------------------------------------------
 * ✅ 遮罩狀態也順便記起來（你不需要可刪）
 * ----------------------------------------------------- */
function loadMaskState() {
  try {
    return localStorage.getItem(STORAGE_KEYS.maskOff) === '1';
  } catch {
    return false;
  }
}
function saveMaskState(isOff) {
  try {
    localStorage.setItem(STORAGE_KEYS.maskOff, isOff ? '1' : '0');
  } catch { }
}
function applyMaskState(isOff) {
  const body = document.body;
  body.classList.toggle('mask-off', isOff);
  const maskOn = !isOff;
  toggleMaskBtn?.setAttribute('aria-pressed', String(maskOn));
  if (toggleMaskBtn) toggleMaskBtn.textContent = `遮罩：${maskOn ? '開' : '關'}`;
}

/* -------------------------------------------------------
 * 表單：套用 + ✅ 存 storage
 * ----------------------------------------------------- */
bulkForm.addEventListener('submit', (e) => {
  e.preventDefault();
  setMsg('');

  const errors = [];
  let updated = 0;

  urlInputs.forEach((input, idx) => {
    const trackNo = idx + 1;
    const raw = input.value.trim();

    // 允許空白：不更新那一格
    if (!raw) return;

    const embedUrl = toYouTubeEmbedUrl(raw);
    if (!embedUrl) {
      errors.push(`曲目 ${trackNo}：不是有效的 YouTube 連結`);
      return;
    }

    const ok = updateTrack(trackNo, embedUrl);
    if (!ok) {
      errors.push(`曲目 ${trackNo}：找不到播放器區塊`);
      return;
    }

    // ✅ 套用後：輸入框顯示「目前使用中的連結」
    input.value = embedToWatchUrl(embedUrl) || raw;
    updated++;
  });

  if (errors.length) {
    setMsg(errors.join('；'), 'err');
    return;
  }

  if (updated === 0) {
    setMsg('你沒有填任何連結（至少填一首才會更新）。', 'err');
    return;
  }

  // ✅ 關鍵：成功套用後把 4 個 input 全部存起來
  saveTracksToStorage();

  setMsg(`已更新 ${updated} 首 ✅（空白的曲目不會變動；重新整理也不會跑掉）`, 'ok');
});

// demo / clear
fillDemoBtn.addEventListener('click', () => {
  urlInputs[0].value = 'https://www.youtube.com/watch?v=tTGEo3scnq8';
  urlInputs[1].value = 'https://www.youtube.com/watch?v=UtkIWqISreY';
  urlInputs[2].value = 'https://www.youtube.com/watch?v=yDSxPiFOrEY&t=20';
  urlInputs[3].value = 'https://www.youtube.com/watch?v=EvNsPyp5O2I';

  // ✅ 你點 demo 的當下也存起來（不然 refresh 又回別的）
  saveTracksToStorage();

  setMsg('已填入示範連結（也已保存；可直接按「套用」）。', 'ok');
});

clearAllBtn.addEventListener('click', () => {
  urlInputs.forEach(i => (i.value = ''));

  // ✅ 清空也要存，不然 refresh 又回舊資料
  saveTracksToStorage();

  setMsg('已清空全部輸入（也已保存）。', 'ok');
});

// 遮罩開關：用 body.mask-off 控制
toggleMaskBtn.addEventListener('click', () => {
  const body = document.body;
  const isOff = body.classList.toggle('mask-off'); // true 表示目前關閉遮罩

  const maskOn = !isOff;
  toggleMaskBtn.setAttribute('aria-pressed', String(maskOn));
  toggleMaskBtn.textContent = `遮罩：${maskOn ? '開' : '關'}`;

  // ✅ 保存遮罩狀態
  saveMaskState(isOff);
});

/* -------------------------------------------------------
 * ✅ 進站啟動：先套用遮罩狀態，再載入 tracks
 * ----------------------------------------------------- */
applyMaskState(loadMaskState());
bootLoad();
