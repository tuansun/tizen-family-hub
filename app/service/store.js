/*
 * Trạm Gia Đình v2.0.0 - Persistent Storage (pure ES5, Node.js v4.4.3 safe)
 * Zero npm dependencies; uses new Buffer() and custom mkdirpSync().
 */
var fs = require('fs');
var path = require('path');
var os = require('os');
var crypto = require('crypto');

var MAX_UPLOADS = 50;
var MAX_AUDIO_FILES = 80;
var MAX_RECENT_CHATS = 12;
var SEARCH_TTL_MS = 12 * 60 * 60 * 1000;

var CHAR_DEFAULT_PERSONAS = {
  rabbit: 'Bác Thỏ Quản Gia ấm áp, hóm hỉnh, thông thái; xưng Bác Thỏ, gọi bé Lavi, Mẹ và Bố; nói tự nhiên, vui tươi.',
  owl: 'Cô Cú Mèo Thông Thái dịu dàng, uyên bác, rất giỏi giải thích vì sao và kể chuyện khoa học thiên nhiên; xưng Cô Cú Mèo, gọi bé Lavi, Mẹ và Bố.',
  robot: 'Chú Robot Bông vui nhộn, tếu táo, mê khám phá vũ trụ và khoa học vui; xưng Chú Robot Bông hoặc Robot Bông, gọi bé Lavi, Mẹ và Bố.'
};

function normalizeCharId(id) {
  return CHAR_DEFAULT_PERSONAS[id] ? id : 'rabbit';
}

function isMismatchedOrLegacyPersona(text, targetCharId) {
  var t = String(text || '').trim();
  if (!t) return true;
  var lower = t.toLowerCase();
  if (lower.indexOf('nói ngắn gọn') !== -1) return true;
  if (targetCharId !== 'rabbit' && /bác thỏ/i.test(t)) return true;
  if (targetCharId !== 'owl' && /cô cú mèo/i.test(t)) return true;
  if (targetCharId !== 'robot' && /robot bông/i.test(t)) return true;
  return false;
}

var dataDir = '';
var uploadsDir = '';
var audioDir = '';
var storePath = '';
var searchCachePath = '';

var state = null;
var searchCache = {};

function mkdirpSync(dirPath) {
  if (!dirPath) return;
  if (fs.existsSync(dirPath)) return;
  var parent = path.dirname(dirPath);
  if (parent && parent !== dirPath && !fs.existsSync(parent)) {
    mkdirpSync(parent);
  }
  fs.mkdirSync(dirPath);
}

function pad2(n) {
  return (n < 10 ? '0' : '') + n;
}

function getTodayStr(d) {
  var dt = d || new Date();
  return dt.getFullYear() + '-' + pad2(dt.getMonth() + 1) + '-' + pad2(dt.getDate());
}

function getSafeEnv(name) {
  try {
    return (typeof process !== 'undefined' && process.env && process.env[name]) ? String(process.env[name]) : '';
  } catch (e) {
    return '';
  }
}

function cloneObj(o) {
  return JSON.parse(JSON.stringify(o));
}

function getDefaultStore() {
  return {
    settings: {
      familyName: 'Nhà mình',
      childName: 'Lavi',
      location: {
        name: 'Phường Tô Hiệu, Sơn La',
        lat: 21.3256,
        lon: 103.9188
      },
      launcherEnabled: true,
      closeHiddenAppMin: 5,
      wallpaperMode: 'mix',
      wallpaperIntervalMin: 15,
      ecoEnabled: true,
      ecoStart: '22:30',
      ecoEnd: '06:00',
      youtubeLimitMinutes: 20,
      youtubeChannels: [
        { name: 'VTV7', channelId: 'UC45fX5L9M5L7N2jN2M4b0rA' },
        { name: 'TED-Ed', channelId: 'UCsooa4yRKGN_zEE8iknghZA' }
      ],
      geminiApiKey: '',
      geminiModel: 'gemini-3.5-flash-lite',
      ttsModel: 'gemini-3.8-flash-lite-tts',
      ttsVoice: 'Sulafat',
      tavilyApiKey: '',
      dailyCaps: {
        gemini: 40,
        tts: 30,
        tavily: 15
      },
      agentCharacter: 'rabbit',
      autoFallbackModels: true,
      readChoicesAloud: true,
      butlerPersona: 'Bác Thỏ Quản Gia ấm áp, hóm hỉnh, thông thái; xưng Bác Thỏ, gọi bé Lavi, Mẹ và Bố; nói tự nhiên, vui tươi.'
    },
    schedules: [
      {
        id: 'sch_morning',
        time: '06:45',
        title: 'Bản tin sáng cùng Bác Thỏ',
        text: 'Chào buổi sáng Bố, Mẹ và bé Lavi!',
        assignee: 'Cả nhà',
        mode: 'ai_morning',
        hardBreak: false,
        timerMin: 0,
        enabled: true,
        doneDate: ''
      },
      {
        id: 'sch_school',
        time: '07:10',
        title: 'Nhắc bé Lavi chuẩn bị đi học',
        text: 'Lavi ơi, 7 giờ 10 rồi! Con mang đủ sách vở, bình nước và chào Bố Mẹ đi học thật vui nhé!',
        assignee: 'Lavi',
        mode: 'fixed',
        hardBreak: false,
        timerMin: 0,
        enabled: true,
        doneDate: ''
      },
      {
        id: 'sch_study',
        time: '19:30',
        title: 'Giờ học bài 20 phút của Lavi',
        text: 'Lavi ơi, 7 giờ 30 rồi! Mình ngồi vào bàn học 20 phút thật tập trung, xong Bác Thỏ kể chuyện hay cho nghe nhé!',
        assignee: 'Lavi',
        mode: 'study_remind',
        hardBreak: true,
        timerMin: 20,
        enabled: true,
        doneDate: ''
      },
      {
        id: 'sch_evening',
        time: '20:30',
        title: 'Dự báo thời tiết & chọn đồ ngày mai',
        text: 'Dự báo thời tiết ngày mai cho cả nhà.',
        assignee: 'Cả nhà',
        mode: 'ai_evening',
        hardBreak: false,
        timerMin: 0,
        enabled: true,
        doneDate: ''
      },
      {
        id: 'sch_story',
        time: '21:00',
        title: 'Chuyện lý thú trước khi ngủ cho Lavi',
        text: 'Đến giờ nghe Bác Thỏ kể một câu chuyện lý thú rồi nè Lavi ơi!',
        assignee: 'Lavi',
        mode: 'story_night',
        hardBreak: false,
        timerMin: 0,
        enabled: true,
        doneDate: ''
      },
      {
        id: 'sch_sleep',
        time: '21:30',
        title: 'Nhắc bé Lavi đánh răng & đi ngủ',
        text: 'Chín giờ rưỡi rồi, bé Lavi đi đánh răng rửa mặt rồi lên giường ngủ ngoan cho cao lớn nhé. Chúc cả nhà ngủ ngon!',
        assignee: 'Lavi',
        mode: 'fixed',
        hardBreak: true,
        timerMin: 0,
        enabled: true,
        doneDate: ''
      }
    ],
    memorials: [],
    uploadedPhotos: [],
    activeStory: {
      title: '',
      part: 0,
      summary: ''
    },
    quota: {
      date: getTodayStr(),
      gemini: 0,
      tts: 0,
      tavily: 0,
      wavCacheHits: 0,
      freeTtsHits: 0,
      tavilyCacheHits: 0
    },
    recentChats: [],
    lastSeenVersion: '2.3.0'
  };
}

function mergeDefaults(target, defaults) {
  var keys = Object.keys(defaults);
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    if (typeof target[k] === 'undefined' || target[k] === null) {
      target[k] = cloneObj(defaults[k]);
    } else if (
      typeof defaults[k] === 'object' &&
      defaults[k] !== null &&
      Object.prototype.toString.call(defaults[k]) !== '[object Array]' &&
      typeof target[k] === 'object' &&
      target[k] !== null &&
      Object.prototype.toString.call(target[k]) !== '[object Array]'
    ) {
      mergeDefaults(target[k], defaults[k]);
    }
  }
  return target;
}

function canWriteDir(dirPath) {
  try {
    mkdirpSync(dirPath);
    var probe = path.join(dirPath, '.write_test');
    fs.writeFileSync(probe, 'ok', 'utf8');
    fs.unlinkSync(probe);
    return true;
  } catch (e) {
    return false;
  }
}

function init(pkgId) {
  var override = getSafeEnv('FAMILYHUB_DATA_DIR');
  var homeEnv = getSafeEnv('HOME');
  var tmpBase = '/tmp';
  try { tmpBase = os.tmpdir(); } catch (e) {}

  var candidates = [];
  if (override) candidates.push(override);
  candidates.push('/opt/usr/home/owner/apps_rw/' + pkgId + '/data');
  if (homeEnv) candidates.push(path.join(homeEnv, 'apps_rw', pkgId, 'data'));
  candidates.push(path.join(tmpBase, 'familyhub_v2_data'));

  dataDir = '';
  for (var i = 0; i < candidates.length; i++) {
    if (canWriteDir(candidates[i])) {
      dataDir = candidates[i];
      break;
    }
  }
  if (!dataDir) {
    dataDir = path.join(tmpBase, 'familyhub_v2_data');
    try { mkdirpSync(dataDir); } catch (e) {}
  }

  uploadsDir = path.join(dataDir, 'uploads');
  audioDir = path.join(dataDir, 'audio_cache');
  storePath = path.join(dataDir, 'store.json');
  searchCachePath = path.join(dataDir, 'search_cache.json');

  try { mkdirpSync(uploadsDir); } catch (e1) {}
  try { mkdirpSync(audioDir); } catch (e2) {}

  var defs = getDefaultStore();
  if (fs.existsSync(storePath)) {
    try {
      var raw = fs.readFileSync(storePath, 'utf8');
      state = mergeDefaults(JSON.parse(raw), defs);
    } catch (e) {
      state = defs;
    }
    var cid = normalizeCharId(state.settings.agentCharacter);
    var dirty = false;
    if (state.settings.agentCharacter !== cid) {
      state.settings.agentCharacter = cid;
      dirty = true;
    }
    if (isMismatchedOrLegacyPersona(state.settings.butlerPersona, cid)) {
      state.settings.butlerPersona = CHAR_DEFAULT_PERSONAS[cid];
      dirty = true;
    }
    if (dirty) save();
  } else {
    state = defs;
    save();
  }

  // Sync uploadedPhotos list with actual files on disk
  reconcileUploads();

  if (fs.existsSync(searchCachePath)) {
    try {
      searchCache = JSON.parse(fs.readFileSync(searchCachePath, 'utf8')) || {};
    } catch (e3) {
      searchCache = {};
    }
  } else {
    searchCache = {};
  }

  ensureQuotaDate();
  return dataDir;
}

function getDataDir() {
  return dataDir;
}

function save() {
  try {
    var tmp = storePath + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8');
    fs.renameSync(tmp, storePath);
  } catch (e) {
    try {
      fs.writeFileSync(storePath, JSON.stringify(state, null, 2), 'utf8');
    } catch (e2) {}
  }
}

function saveSearchCache() {
  try {
    fs.writeFileSync(searchCachePath, JSON.stringify(searchCache), 'utf8');
  } catch (e) {}
}

function ensureQuotaDate() {
  var today = getTodayStr();
  if (!state.quota || state.quota.date !== today) {
    state.quota = {
      date: today,
      gemini: 0,
      tts: 0,
      tavily: 0,
      wavCacheHits: 0,
      freeTtsHits: 0,
      tavilyCacheHits: 0
    };
    save();
  }
}

function getState() {
  ensureQuotaDate();
  return state;
}

function getPublicState() {
  ensureQuotaDate();
  var copy = cloneObj(state);
  // Mask API keys for display while letting UI know whether they are configured
  var gk = copy.settings.geminiApiKey || '';
  var tk = copy.settings.tavilyApiKey || '';
  copy.settings.hasGeminiKey = gk.length > 5;
  copy.settings.hasTavilyKey = tk.length > 5;
  copy.settings.geminiApiKeyMasked = gk.length > 8 ? (gk.slice(0, 4) + '...' + gk.slice(-4)) : '';
  copy.settings.tavilyApiKeyMasked = tk.length > 8 ? (tk.slice(0, 5) + '...' + tk.slice(-4)) : '';
  delete copy.settings.geminiApiKey;
  delete copy.settings.tavilyApiKey;
  copy.dataDir = dataDir;
  return copy;
}

function updateSettings(patch) {
  if (!patch || typeof patch !== 'object') return state.settings;
  var s = state.settings;
  var prevChar = normalizeCharId(s.agentCharacter);
  var simpleFields = [
    'familyName', 'childName', 'launcherEnabled', 'closeHiddenAppMin',
    'wallpaperMode', 'wallpaperIntervalMin', 'ecoEnabled', 'ecoStart', 'ecoEnd',
    'youtubeLimitMinutes', 'geminiModel', 'ttsModel', 'ttsVoice', 'agentCharacter',
    'autoFallbackModels', 'readChoicesAloud', 'butlerPersona'
  ];
  for (var i = 0; i < simpleFields.length; i++) {
    var k = simpleFields[i];
    if (typeof patch[k] !== 'undefined') {
      s[k] = patch[k];
    }
  }
  s.agentCharacter = normalizeCharId(s.agentCharacter);
  if (s.agentCharacter !== prevChar && isMismatchedOrLegacyPersona(s.butlerPersona, s.agentCharacter)) {
    s.butlerPersona = CHAR_DEFAULT_PERSONAS[s.agentCharacter];
  } else if (isMismatchedOrLegacyPersona(s.butlerPersona, s.agentCharacter) && typeof patch.butlerPersona === 'undefined') {
    s.butlerPersona = CHAR_DEFAULT_PERSONAS[s.agentCharacter];
  }
  if (patch.location && typeof patch.location === 'object') {
    s.location = {
      name: String(patch.location.name || s.location.name || 'Phường Tô Hiệu, Sơn La'),
      lat: parseFloat(patch.location.lat) || s.location.lat || 21.3256,
      lon: parseFloat(patch.location.lon) || s.location.lon || 103.9188
    };
  }
  if (Object.prototype.toString.call(patch.youtubeChannels) === '[object Array]') {
    var cleanCh = [];
    for (var j = 0; j < patch.youtubeChannels.length; j++) {
      var ch = patch.youtubeChannels[j];
      if (ch && ch.channelId) {
        cleanCh.push({ name: String(ch.name || ch.channelId), channelId: String(ch.channelId).trim() });
      }
    }
    s.youtubeChannels = cleanCh;
  }
  if (patch.dailyCaps && typeof patch.dailyCaps === 'object') {
    s.dailyCaps = {
      gemini: Math.max(1, parseInt(patch.dailyCaps.gemini, 10) || s.dailyCaps.gemini || 40),
      tts: Math.max(1, parseInt(patch.dailyCaps.tts, 10) || s.dailyCaps.tts || 30),
      tavily: Math.max(0, isNaN(parseInt(patch.dailyCaps.tavily, 10)) ? (s.dailyCaps.tavily || 15) : parseInt(patch.dailyCaps.tavily, 10))
    };
  }
  // Only overwrite API keys when explicitly supplied as non-empty string or clear flag
  if (patch.clearGeminiKey === true) {
    s.geminiApiKey = '';
  } else if (typeof patch.geminiApiKey === 'string' && patch.geminiApiKey.trim().length > 5) {
    s.geminiApiKey = patch.geminiApiKey.trim();
  }
  if (patch.clearTavilyKey === true) {
    s.tavilyApiKey = '';
  } else if (typeof patch.tavilyApiKey === 'string' && patch.tavilyApiKey.trim().length > 5) {
    s.tavilyApiKey = patch.tavilyApiKey.trim();
  }
  save();
  return s;
}

function setSchedules(list) {
  if (Object.prototype.toString.call(list) !== '[object Array]') return state.schedules;
  var clean = [];
  for (var i = 0; i < list.length; i++) {
    var it = list[i];
    if (!it || !it.time || !it.title) continue;
    clean.push({
      id: String(it.id || ('sch_' + Date.now() + '_' + i)),
      time: String(it.time).slice(0, 5),
      title: String(it.title),
      text: String(it.text || it.title),
      assignee: String(it.assignee || 'Cả nhà'),
      mode: String(it.mode || 'fixed'),
      hardBreak: !!it.hardBreak,
      timerMin: parseInt(it.timerMin, 10) || 0,
      enabled: it.enabled !== false,
      doneDate: String(it.doneDate || '')
    });
  }
  clean.sort(function (a, b) { return a.time < b.time ? -1 : (a.time > b.time ? 1 : 0); });
  state.schedules = clean;
  save();
  return clean;
}

function markScheduleDone(id) {
  var today = getTodayStr();
  for (var i = 0; i < state.schedules.length; i++) {
    if (state.schedules[i].id === id) {
      state.schedules[i].doneDate = today;
      save();
      return true;
    }
  }
  return false;
}

function setMemorials(list) {
  if (Object.prototype.toString.call(list) !== '[object Array]') return state.memorials;
  var clean = [];
  for (var i = 0; i < list.length; i++) {
    var it = list[i];
    if (!it || !it.title) continue;
    clean.push({
      id: String(it.id || ('mem_' + Date.now() + '_' + i)),
      title: String(it.title),
      day: Math.max(1, Math.min(31, parseInt(it.day, 10) || 1)),
      month: Math.max(1, Math.min(12, parseInt(it.month, 10) || 1)),
      isLunar: !!it.isLunar,
      note: String(it.note || '')
    });
  }
  state.memorials = clean;
  save();
  return clean;
}

function addQuota(key) {
  ensureQuotaDate();
  if (typeof state.quota[key] !== 'number') state.quota[key] = 0;
  state.quota[key] += 1;
  save();
}

function canUseQuota(key) {
  ensureQuotaDate();
  var cap = (state.settings.dailyCaps && typeof state.settings.dailyCaps[key] === 'number')
    ? state.settings.dailyCaps[key]
    : 20;
  return (state.quota[key] || 0) < cap;
}

function pushChat(role, text, mood) {
  if (!text) return;
  state.recentChats.push({
    at: new Date().toISOString(),
    role: role,
    text: String(text).slice(0, 400),
    mood: mood || ''
  });
  while (state.recentChats.length > MAX_RECENT_CHATS) {
    state.recentChats.shift();
  }
  save();
}

function reconcileUploads() {
  try {
    var files = fs.readdirSync(uploadsDir);
    var kept = [];
    for (var i = 0; i < files.length; i++) {
      var fn = files[i];
      if (/\.(jpe?g|png|webp)$/i.test(fn)) {
        kept.push(fn);
      }
    }
    kept.sort().reverse();
    state.uploadedPhotos = kept.slice(0, MAX_UPLOADS);
  } catch (e) {}
}

function savePhoto(dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string') {
    return { ok: false, message: 'Dữ liệu ảnh trống.' };
  }
  var m = /^data:image\/(jpeg|jpg|png|webp);base64,([\s\S]+)$/i.exec(dataUrl);
  if (!m) {
    return { ok: false, message: 'Định dạng ảnh không hợp lệ (chỉ hỗ trợ JPG, PNG, WebP).' };
  }
  var ext = m[1].toLowerCase() === 'jpeg' ? 'jpg' : m[1].toLowerCase();
  var buf = new Buffer(m[2].replace(/\s+/g, ''), 'base64');
  if (!buf || buf.length < 32 || buf.length > 4 * 1024 * 1024) {
    return { ok: false, message: 'Kích thước ảnh phải dưới 4MB.' };
  }
  var filename = 'fam_' + Date.now() + '_' + Math.floor(Math.random() * 999) + '.' + ext;
  try {
    fs.writeFileSync(path.join(uploadsDir, filename), buf);
    reconcileUploads();
    // Enforce cap on disk
    var allFiles = fs.readdirSync(uploadsDir).filter(function (f) { return /\.(jpe?g|png|webp)$/i.test(f); }).sort();
    while (allFiles.length > MAX_UPLOADS) {
      var old = allFiles.shift();
      try { fs.unlinkSync(path.join(uploadsDir, old)); } catch (e0) {}
    }
    reconcileUploads();
    save();
    return { ok: true, filename: filename, photos: state.uploadedPhotos };
  } catch (e) {
    return { ok: false, message: 'Không lưu được ảnh: ' + e.message };
  }
}

function deletePhoto(filename) {
  var safe = path.basename(String(filename || ''));
  if (!safe) return { ok: false, message: 'Tên file không hợp lệ.' };
  try {
    var p = path.join(uploadsDir, safe);
    if (fs.existsSync(p)) fs.unlinkSync(p);
    reconcileUploads();
    save();
    return { ok: true, photos: state.uploadedPhotos };
  } catch (e) {
    return { ok: false, message: e.message };
  }
}

function getPhotoPath(filename) {
  var safe = path.basename(String(filename || ''));
  if (!safe || safe.indexOf('..') !== -1) return null;
  var p = path.join(uploadsDir, safe);
  return fs.existsSync(p) ? p : null;
}

function getAudioFilename(text, voice, style, ext) {
  var h = crypto.createHash('md5');
  var e = (ext === 'mp3') ? 'mp3' : 'wav';
  h.update('v23|' + String(voice || '') + '|' + String(style || '') + '|' + String(text || ''));
  return h.digest('hex') + '.' + e;
}

function getAudioPath(filename) {
  var safe = path.basename(String(filename || ''));
  if (!safe || !/^[a-f0-9]+\.(wav|mp3)$/i.test(safe)) return null;
  return path.join(audioDir, safe);
}

function hasCachedAudio(filename) {
  var p = getAudioPath(filename);
  if (!p || !fs.existsSync(p)) return false;
  var fd = -1;
  try {
    var st = fs.statSync(p);
    if (!st || st.size <= 200) return false;
    fd = fs.openSync(p, 'r');
    var hdr = new Buffer(4);
    var n = fs.readSync(fd, hdr, 0, 4, 0);
    fs.closeSync(fd);
    fd = -1;
    if (n < 3) return false;
    if (/\.mp3$/i.test(p)) {
      var isId3 = (hdr[0] === 0x49 && hdr[1] === 0x44 && hdr[2] === 0x33);
      var isSync = (hdr[0] === 0xFF && (hdr[1] & 0xE0) === 0xE0);
      return isId3 || isSync;
    }
    return n === 4 && hdr.toString('ascii', 0, 4) === 'RIFF';
  } catch (e) {
    if (fd >= 0) { try { fs.closeSync(fd); } catch (ec) {} }
    return false;
  }
}

function saveAudioFile(filename, wavBuf) {
  var p = getAudioPath(filename);
  if (!p) return false;
  try {
    fs.writeFileSync(p, wavBuf);
    pruneAudioCache();
    return true;
  } catch (e) {
    return false;
  }
}

function pruneAudioCache() {
  try {
    var files = fs.readdirSync(audioDir);
    if (files.length <= MAX_AUDIO_FILES) return;
    var stats = [];
    for (var i = 0; i < files.length; i++) {
      var fp = path.join(audioDir, files[i]);
      try {
        var st = fs.statSync(fp);
        stats.push({ path: fp, mtime: st.mtime ? st.mtime.getTime() : 0 });
      } catch (e) {}
    }
    stats.sort(function (a, b) { return a.mtime - b.mtime; });
    while (stats.length > MAX_AUDIO_FILES) {
      var rm = stats.shift();
      try { fs.unlinkSync(rm.path); } catch (e2) {}
    }
  } catch (e) {}
}

function normalizeQuery(q) {
  return String(q || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function getCachedSearch(query) {
  var key = normalizeQuery(query);
  var item = searchCache[key];
  if (!item) return null;
  if (Date.now() - (item.at || 0) > SEARCH_TTL_MS) {
    delete searchCache[key];
    return null;
  }
  return item.results || null;
}

function setCachedSearch(query, results) {
  var key = normalizeQuery(query);
  if (!key) return;
  searchCache[key] = { at: Date.now(), results: results };
  var keys = Object.keys(searchCache);
  if (keys.length > 60) {
    keys.sort(function (a, b) { return (searchCache[a].at || 0) - (searchCache[b].at || 0); });
    while (keys.length > 50) {
      delete searchCache[keys.shift()];
    }
  }
  saveSearchCache();
}

function clearAllPhotos() {
  try {
    var files = fs.readdirSync(uploadsDir);
    for (var i = 0; i < files.length; i++) {
      if (/\.(jpe?g|png|webp)$/i.test(files[i])) {
        try { fs.unlinkSync(path.join(uploadsDir, files[i])); } catch (e0) {}
      }
    }
    state.uploadedPhotos = [];
    save();
    return { ok: true, photos: [], message: 'Đã xóa toàn bộ ảnh gia đình.' };
  } catch (e) {
    return { ok: false, message: e.message };
  }
}

function setActiveStory(obj) {
  state.activeStory = {
    title: obj && obj.title ? String(obj.title).slice(0, 120) : '',
    part: obj && obj.part ? (parseInt(obj.part, 10) || 1) : 1,
    summary: obj && obj.summary ? String(obj.summary).slice(0, 400) : ''
  };
  save();
}

function clearActiveStory() {
  state.activeStory = { title: '', part: 0, summary: '' };
  save();
}

function exportBackup() {
  var copy = cloneObj(state);
  delete copy.settings.geminiApiKey;
  delete copy.settings.tavilyApiKey;
  return {
    app: 'TramGiaDinh',
    version: '2.3.0',
    exportedAt: new Date().toISOString(),
    data: copy
  };
}

function importBackup(backup, preserveKeys) {
  if (!backup || !backup.data || typeof backup.data !== 'object') {
    return { ok: false, message: 'File sao lưu không hợp lệ.' };
  }
  var oldGemini = state.settings.geminiApiKey || '';
  var oldTavily = state.settings.tavilyApiKey || '';
  var defs = getDefaultStore();
  var incoming = mergeDefaults(cloneObj(backup.data), defs);
  if (preserveKeys !== false) {
    if (!incoming.settings.geminiApiKey) incoming.settings.geminiApiKey = oldGemini;
    if (!incoming.settings.tavilyApiKey) incoming.settings.tavilyApiKey = oldTavily;
  }
  state = incoming;
  reconcileUploads();
  ensureQuotaDate();
  save();
  return { ok: true, message: 'Đã khôi phục cài đặt và lịch gia đình!' };
}

module.exports = {
  init: init,
  getDataDir: getDataDir,
  getState: getState,
  getPublicState: getPublicState,
  updateSettings: updateSettings,
  setSchedules: setSchedules,
  markScheduleDone: markScheduleDone,
  setMemorials: setMemorials,
  addQuota: addQuota,
  canUseQuota: canUseQuota,
  pushChat: pushChat,
  savePhoto: savePhoto,
  deletePhoto: deletePhoto,
  clearAllPhotos: clearAllPhotos,
  setActiveStory: setActiveStory,
  clearActiveStory: clearActiveStory,
  getPhotoPath: getPhotoPath,
  getAudioFilename: getAudioFilename,
  getAudioPath: getAudioPath,
  hasCachedAudio: hasCachedAudio,
  saveAudioFile: saveAudioFile,
  getCachedSearch: getCachedSearch,
  setCachedSearch: setCachedSearch,
  exportBackup: exportBackup,
  importBackup: importBackup,
  getTodayStr: getTodayStr
};
