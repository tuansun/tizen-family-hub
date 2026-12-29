/*
 * Trạm Gia Đình v2.0.0 - Background Service (pure ES5, Node.js v4.4.3 safe)
 * Port: 8855 (override with FAMILYHUB_PORT). Primary Launcher + Bác Thỏ Quản Gia + LAN Setup.
 */
var http = require('http');
var fs = require('fs');
var path = require('path');
var os = require('os');

var store = require('./store');
var watcher = require('./watcher');
var ai = require('./ai');
var lunar = require('../js/lunar');

var PORT = (typeof process !== 'undefined' && process.env && parseInt(process.env.FAMILYHUB_PORT, 10)) || 8855;
var BODY_LIMIT = 6 * 1024 * 1024;

var pkgId = 'FmHubV2001';
var homeAppId = 'FmHubV2001.App';
var serviceAppId = 'FmHubV2001.Service';

var server = null;
var schedulerTimer = null;
var lastCheckedMinute = '';
var currentPin = String(Math.floor(100000 + Math.random() * 900000));
var pendingEvents = [];
var logs = [];
var startedAt = new Date().toISOString();
var startedByBoot = false;
var setupHtmlCache = '';
var latestContext = {};
var ecoMode = false;
var versionInfo = { version: '2.3.0', releaseDate: '2026-12-30', codename: 'Quay Vòng Model Thông Minh & Giọng Đọc Miễn Phí', changelog: [] };
var lastTvAudio = { at: '', ok: true, engine: '', error: '' };

function generateGentleChimeWav() {
  var sr = 44100;
  var dur = 0.65;
  var samples = Math.floor(sr * dur);
  var dataBytes = samples * 2;
  var buf = new Buffer(44 + dataBytes);
  buf.fill(0);
  buf.write('RIFF', 0, 4, 'ascii');
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8, 4, 'ascii');
  buf.write('fmt ', 12, 4, 'ascii');
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sr, 24);
  buf.writeUInt32LE(sr * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36, 4, 'ascii');
  buf.writeUInt32LE(dataBytes, 40);

  var twoPi = Math.PI * 2;
  var i, t, v, tl, env;
  for (i = 0; i < samples; i++) {
    t = i / sr;
    v = 0;
    if (t >= 0.0 && t <= 0.48) {
      tl = t;
      env = tl < 0.06 ? (tl / 0.06) : Math.exp(-(tl - 0.06) * 7.5);
      v += Math.sin(twoPi * 523.25 * tl) * env * 0.14;
    }
    if (t >= 0.16 && t <= 0.65) {
      tl = t - 0.16;
      env = tl < 0.06 ? (tl / 0.06) : Math.exp(-(tl - 0.06) * 6.5);
      v += Math.sin(twoPi * 783.99 * tl) * env * 0.13;
    }
    if (v > 0.18) v = 0.18;
    else if (v < -0.18) v = -0.18;
    buf.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
  }
  return buf;
}

var chimeWavBuf = generateGentleChimeWav();

try {
  versionInfo = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../version.json'), 'utf8'));
} catch (e) {}
try {
  setupHtmlCache = fs.readFileSync(path.resolve(__dirname, 'setup.html'), 'utf8');
} catch (e) {}

function pad2(n) {
  return (n < 10 ? '0' : '') + n;
}

function addLog(msg) {
  var d = new Date();
  var ts = pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
  logs.push(ts + ' ' + msg);
  if (logs.length > 50) logs.shift();
}

function getLanIp() {
  try {
    var ifaces = os.networkInterfaces();
    var keys = Object.keys(ifaces);
    for (var i = 0; i < keys.length; i++) {
      var list = ifaces[keys[i]] || [];
      for (var j = 0; j < list.length; j++) {
        if (list[j].family === 'IPv4' && !list[j].internal) return list[j].address;
      }
    }
  } catch (e) {}
  return '127.0.0.1';
}

function isLocalReq(req) {
  var a = (req.socket && req.socket.remoteAddress) || '';
  return a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1';
}

function resolveTizenIds() {
  try {
    if (typeof tizen !== 'undefined' && tizen.application && tizen.application.getCurrentApplication) {
      var info = tizen.application.getCurrentApplication().appInfo;
      if (info && info.packageId) {
        pkgId = String(info.packageId);
        if (homeAppId.indexOf(pkgId + '.') !== 0) homeAppId = pkgId + '.App';
      }
      if (info && info.id) serviceAppId = String(info.id);
    }
  } catch (e) {}
}

function readAppControl() {
  var count = 0;
  try {
    if (typeof tizen === 'undefined' || !tizen.application || !tizen.application.getCurrentApplication) {
      return -1;
    }
    var req = tizen.application.getCurrentApplication().getRequestedAppControl();
    var data = (req && req.appControl && req.appControl.data) ? req.appControl.data : [];
    count = data.length;
    for (var i = 0; i < data.length; i++) {
      var d = data[i];
      if (!d || !d.key || !d.value || !d.value.length) continue;
      if (d.key === 'pkgId' && d.value[0]) pkgId = String(d.value[0]);
      else if (d.key === 'homeId' && d.value[0]) homeAppId = String(d.value[0]);
    }
  } catch (e) {}
  return count;
}

function pushEvent(ev) {
  pendingEvents.push(ev);
  if (pendingEvents.length > 20) pendingEvents.shift();
}

function parseMinutes(hhmm) {
  var m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ''));
  if (!m) return -1;
  return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
}

function computeEcoMode() {
  var s = store.getState().settings;
  if (!s.ecoEnabled) return false;
  var startM = parseMinutes(s.ecoStart);
  var endM = parseMinutes(s.ecoEnd);
  if (startM < 0 || endM < 0) return false;
  var d = new Date();
  var nowM = d.getHours() * 60 + d.getMinutes();
  if (startM < endM) return nowM >= startM && nowM < endM;
  return nowM >= startM || nowM < endM;
}

function buildUpcomingSummary() {
  var st = store.getState();
  var d = new Date();
  var nowHHMM = pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  var today = store.getTodayStr(d);
  var items = [];
  for (var i = 0; i < st.schedules.length; i++) {
    var sc = st.schedules[i];
    if (sc.enabled && sc.doneDate !== today && sc.time >= nowHHMM) {
      items.push(sc.time + ' ' + sc.title);
      if (items.length >= 2) break;
    }
  }
  try {
    if (lunar && typeof lunar.getUpcomingMemorials === 'function' && st.memorials && st.memorials.length) {
      var normalized = [];
      for (var m = 0; m < st.memorials.length; m++) {
        var it = st.memorials[m];
        normalized.push({
          id: it.id,
          title: it.title,
          day: it.day,
          month: it.month,
          calendar: it.isLunar ? 'lunar' : 'solar',
          note: it.note || ''
        });
      }
      var mems = lunar.getUpcomingMemorials(normalized, d);
      if (mems && mems.length && mems[0].daysLeft <= 14) {
        items.push(mems[0].title + ' (còn ' + mems[0].daysLeft + ' ngày)');
      }
    }
  } catch (e) {}
  return items.join('; ');
}

function deliverButlerSpeak(mode, title, promptText, fixedSpeech, timerMin, allowSearch, forcePull) {
  var settings = store.getState().settings;
  var ch = ai.getCharacter(settings.agentCharacter);

  function finishReply(reply) {
    if (reply.speech) store.pushChat('assistant', reply.speech, reply.mood);
    var spokenText = ai.buildSpokenTextWithChoices(reply, settings);
    ai.synthesizeSpeech(spokenText, reply.style, settings, function (tErr, ttsRes) {
      var ttsError = tErr ? String(tErr.message || tErr) : '';
      var ttsEngine = (ttsRes && ttsRes.engine) ? String(ttsRes.engine) : '';
      var ttsFallback = !!(ttsRes && ttsRes.fallback);
      if (ttsError) addLog('TTS err: ' + ttsError);
      else if (ttsFallback && ttsEngine) addLog('TTS fallback -> ' + ttsEngine);
      var audioUrl = (!tErr && ttsRes && ttsRes.audioFile) ? ('http://127.0.0.1:' + PORT + '/api/audio/' + ttsRes.audioFile) : '';
      var ev = {
        type: 'butler_speak',
        title: title || ch.fullName,
        mood: reply.mood || 'happy',
        speech: reply.speech || '',
        storyTitle: reply.story_title || '',
        audioUrl: audioUrl,
        ttsError: ttsError,
        ttsEngine: ttsEngine,
        ttsFallback: ttsFallback,
        brainModel: reply._modelUsed || '',
        cachedAudio: !!(ttsRes && ttsRes.cached),
        action: reply.action || 'none',
        timerMin: timerMin || 0,
        left: reply.left || { icon: '📖', label: 'Kể chuyện ' + (settings.childName || 'Lavi') },
        right: reply.right || { icon: '🌤️', label: 'Tóm tắt hôm nay' },
        searched: reply.searched || '',
        at: new Date().toISOString()
      };
      if (forcePull) {
        watcher.forcePullHome('schedule hardBreak: ' + title, function () {
          pushEvent(ev);
        });
      } else {
        pushEvent(ev);
      }
    });
  }

  if (fixedSpeech) {
    finishReply({
      mood: mode === 'study_remind' ? 'remind' : 'happy',
      speech: fixedSpeech,
      style: ch.voiceStyle,
      story_title: '',
      action: 'none',
      left: mode === 'study_remind'
        ? { icon: '⏱️', label: 'Học bài 20 phút' }
        : { icon: '📖', label: 'Kể chuyện ' + (settings.childName || 'Lavi') },
      right: mode === 'study_remind'
        ? { icon: '⏰', label: 'Xin khất 5 phút' }
        : { icon: '🌤️', label: 'Tóm tắt hôm nay' }
    });
    return;
  }

  var ctx = JSON.parse(JSON.stringify(latestContext || {}));
  ctx.upcoming = buildUpcomingSummary();
  ai.askButler({ mode: mode, prompt: promptText, context: ctx, allowSearch: allowSearch }, function (err, reply) {
    if (reply) finishReply(reply);
  });
}

function runSchedulerTick() {
  var d = new Date();
  var hhmm = pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  var today = store.getTodayStr(d);
  ecoMode = computeEcoMode();

  if (hhmm === lastCheckedMinute) return;
  lastCheckedMinute = hhmm;

  var list = store.getState().schedules || [];
  for (var i = 0; i < list.length; i++) {
    var sc = list[i];
    if (!sc.enabled || sc.doneDate === today || sc.time !== hhmm) continue;
    addLog('schedule trigger: ' + sc.time + ' ' + sc.title);
    store.markScheduleDone(sc.id);
    if (sc.mode === 'fixed') {
      deliverButlerSpeak('fixed', sc.title, '', sc.text || sc.title, sc.timerMin || 0, false, !!sc.hardBreak);
    } else {
      deliverButlerSpeak(sc.mode, sc.title, '', '', sc.timerMin || 0, false, !!sc.hardBreak);
    }
  }
}

function sendHeaders(res, code, contentType, extra) {
  var h = {
    'Content-Type': contentType,
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, HEAD, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-PIN',
    'Cache-Control': 'no-store'
  };
  if (extra) {
    var ks = Object.keys(extra);
    for (var i = 0; i < ks.length; i++) h[ks[i]] = extra[ks[i]];
  }
  res.writeHead(code, h);
}

function sendJson(res, code, obj) {
  var body = JSON.stringify(obj);
  sendHeaders(res, code, 'application/json; charset=utf-8', { 'Content-Length': Buffer.byteLength(body, 'utf8') });
  res.end(body);
}

function readJsonBody(req, cb) {
  var chunks = [];
  var size = 0;
  var done = false;
  req.on('data', function (c) {
    size += c.length;
    if (size > BODY_LIMIT) {
      done = true;
      cb(new Error('Dữ liệu quá lớn'), null);
      try { req.destroy(); } catch (e) {}
      return;
    }
    chunks.push(c);
  });
  req.on('end', function () {
    if (done) return;
    var str = chunks.length ? Buffer.concat(chunks).toString('utf8') : '';
    if (!str) return cb(null, {});
    try {
      cb(null, JSON.parse(str));
    } catch (e) {
      cb(e, null);
    }
  });
  req.on('error', function (err) {
    if (!done) { done = true; cb(err, null); }
  });
}

function getQueryParam(rawUrl, key) {
  var m = new RegExp('[?&]' + key + '=([^&]*)').exec(rawUrl || '');
  return m ? decodeURIComponent(m[1]) : '';
}

function checkPin(req, rawUrl) {
  var given = (req.headers && req.headers['x-pin']) ? String(req.headers['x-pin']) : getQueryParam(rawUrl, 'pin');
  return given && given === currentPin;
}

function serveBufferWithRange(req, res, buf, contentType) {
  var total = buf.length;
  var range = req.headers && req.headers.range ? String(req.headers.range) : '';
  if (range) {
    var m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (m) {
      var start = m[1] ? parseInt(m[1], 10) : 0;
      var end = m[2] ? parseInt(m[2], 10) : total - 1;
      if (isNaN(start) || start < 0) start = 0;
      if (isNaN(end) || end >= total) end = total - 1;
      if (start <= end) {
        var slice = buf.slice(start, end + 1);
        sendHeaders(res, 206, contentType, {
          'Accept-Ranges': 'bytes',
          'Content-Range': 'bytes ' + start + '-' + end + '/' + total,
          'Content-Length': slice.length
        });
        if (req.method === 'HEAD') return res.end();
        return res.end(slice);
      }
    }
  }
  sendHeaders(res, 200, contentType, {
    'Accept-Ranges': 'bytes',
    'Content-Length': total
  });
  if (req.method === 'HEAD') return res.end();
  res.end(buf);
}

function serveFileWithRange(req, res, filePath, contentType) {
  try {
    var buf = fs.readFileSync(filePath);
    return serveBufferWithRange(req, res, buf, contentType);
  } catch (e) {
    sendJson(res, 404, { ok: false, error: 'File not found' });
  }
}

function handleRequest(req, res) {
  var rawUrl = req.url || '/';
  var qIdx = rawUrl.indexOf('?');
  var pathname = qIdx >= 0 ? rawUrl.slice(0, qIdx) : rawUrl;
  var method = String(req.method || 'GET').toUpperCase();

  if (method === 'OPTIONS') {
    sendHeaders(res, 204, 'text/plain', { 'Content-Length': 0 });
    return res.end();
  }

  if (method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
    var html = setupHtmlCache;
    if (!html) {
      try { html = fs.readFileSync(path.resolve(__dirname, 'setup.html'), 'utf8'); setupHtmlCache = html; }
      catch (e) { html = 'setup.html missing'; }
    }
    sendHeaders(res, 200, 'text/html; charset=utf-8', { 'Content-Length': Buffer.byteLength(html, 'utf8') });
    return res.end(html);
  }

  if (method === 'GET' && pathname === '/status') {
    return sendJson(res, 200, {
      ok: true,
      version: versionInfo.version,
      pkgId: pkgId,
      homeAppId: homeAppId,
      lanIp: getLanIp(),
      port: PORT,
      dataDir: store.getDataDir(),
      startedAt: startedAt,
      startedByBoot: startedByBoot,
      tvUptimeS: watcher.tvUptimeS(),
      ecoMode: ecoMode,
      watcher: watcher.getStatus(),
      quota: store.getState().quota,
      diagnostics: {
        ai: ai.getDiagnostics(),
        tvAudio: lastTvAudio,
        logs: logs.slice(-8)
      },
      logs: logs.slice(-20)
    });
  }

  if ((method === 'GET' || method === 'HEAD') && pathname === '/api/chime.wav') {
    return serveBufferWithRange(req, res, chimeWavBuf, 'audio/wav');
  }

  if ((method === 'GET' || method === 'HEAD') && pathname.indexOf('/api/audio/') === 0) {
    var fn = pathname.slice('/api/audio/'.length);
    var ap = store.getAudioPath(fn);
    if (!ap || !fs.existsSync(ap)) return sendJson(res, 404, { ok: false, error: 'Audio not found' });
    var aMime = /\.mp3$/i.test(fn) ? 'audio/mpeg' : 'audio/wav';
    return serveFileWithRange(req, res, ap, aMime);
  }

  if (method === 'GET' && pathname.indexOf('/api/uploads/') === 0) {
    var pfn = pathname.slice('/api/uploads/'.length);
    var pp = store.getPhotoPath(pfn);
    if (!pp) return sendJson(res, 404, { ok: false, error: 'Photo not found' });
    var mime = /\.png$/i.test(pfn) ? 'image/png' : (/\.webp$/i.test(pfn) ? 'image/webp' : 'image/jpeg');
    return serveFileWithRange(req, res, pp, mime);
  }

  // TV-local APIs
  if (pathname.indexOf('/api/tv/') === 0) {
    if (!isLocalReq(req)) return sendJson(res, 403, { ok: false, error: 'TV local only' });

    if (method === 'GET' && pathname === '/api/tv/poll') {
      var evs = pendingEvents;
      pendingEvents = [];
      return sendJson(res, 200, {
        ok: true,
        ip: getLanIp(),
        port: PORT,
        pin: currentPin,
        ecoMode: ecoMode,
        versionInfo: versionInfo,
        youtubeRemainingSec: watcher.getYouTubeRemainingSec(),
        store: store.getPublicState(),
        events: evs
      });
    }

    return readJsonBody(req, function (err, body) {
      if (err) return sendJson(res, 400, { ok: false, error: err.message });

      if (pathname === '/api/tv/context') {
        latestContext = body || {};
        return sendJson(res, 200, { ok: true });
      }

      if (pathname === '/api/tv/known-apps') {
        watcher.setKnownApps(body.ids || []);
        return sendJson(res, 200, { ok: true });
      }

      if (pathname === '/api/tv/app-launched') {
        watcher.notifyAppLaunched(body.ids || [], body.others || null);
        if (body.isYouTube) {
          var lim = Number(store.getState().settings.youtubeLimitMinutes) || 0;
          if (lim > 0) {
            watcher.armYouTubeLimit(lim, function () {
              var stNow = store.getState().settings;
              var ch = stNow.childName || 'Lavi';
              var ag = ai.getCharacter(stNow.agentCharacter);
              deliverButlerSpeak(
                'study_remind',
                'Hết giờ xem YouTube rồi!',
                '',
                'Hết ' + lim + ' phút xem YouTube rồi bé ' + ch + ' ơi! Nghỉ mắt uống nước một chút rồi mình quay lại học bài hoặc nghe ' + ag.shortName + ' kể chuyện nhé!',
                0,
                false,
                false
              );
            });
          }
        } else {
          watcher.clearYouTubeLimit();
        }
        return sendJson(res, 200, { ok: true, youtubeRemainingSec: watcher.getYouTubeRemainingSec() });
      }

      if (pathname === '/api/tv/schedule-done') {
        store.markScheduleDone(body.id);
        return sendJson(res, 200, { ok: true });
      }

      if (pathname === '/api/tv/audio-status') {
        lastTvAudio = {
          at: new Date().toISOString(),
          ok: !!body.ok,
          engine: String(body.engine || ''),
          error: String(body.error || '').slice(0, 200)
        };
        if (!lastTvAudio.ok) {
          addLog('TV audio fail [' + lastTvAudio.engine + ']: ' + lastTvAudio.error);
        }
        return sendJson(res, 200, { ok: true });
      }

      if (pathname === '/api/tv/butler') {
        var prompt = String(body.prompt || '').trim();
        var mode = String(body.mode || 'chat');
        if (prompt) store.pushChat('user', prompt, '');
        var ctx = JSON.parse(JSON.stringify(latestContext || {}));
        ctx.upcoming = buildUpcomingSummary();
        ai.askButler({ mode: mode, prompt: prompt, context: ctx, allowSearch: body.allowSearch !== false }, function (aErr, reply) {
          var settings = store.getState().settings;
          if (reply && reply.speech) store.pushChat('assistant', reply.speech, reply.mood);
          var spokenText = ai.buildSpokenTextWithChoices(reply, settings);
          ai.synthesizeSpeech(spokenText, reply.style, settings, function (tErr, ttsRes) {
            var ttsError = tErr ? String(tErr.message || tErr) : '';
            var ttsEngine = (ttsRes && ttsRes.engine) ? String(ttsRes.engine) : '';
            var ttsFallback = !!(ttsRes && ttsRes.fallback);
            if (ttsError) addLog('TTS err: ' + ttsError);
            else if (ttsFallback && ttsEngine) addLog('TTS fallback -> ' + ttsEngine);
            var audioUrl = (!tErr && ttsRes && ttsRes.audioFile) ? ('http://127.0.0.1:' + PORT + '/api/audio/' + ttsRes.audioFile) : '';
            return sendJson(res, 200, {
              ok: true,
              reply: reply,
              audioUrl: audioUrl,
              ttsError: ttsError,
              ttsEngine: ttsEngine,
              ttsFallback: ttsFallback,
              brainModel: (reply && reply._modelUsed) || '',
              cachedAudio: !!(ttsRes && ttsRes.cached),
              quota: store.getState().quota
            });
          });
        });
        return;
      }

      return sendJson(res, 404, { ok: false, error: 'Unknown TV endpoint' });
    });
  }

  // Phone-LAN APIs (PIN protected)
  if (pathname.indexOf('/api/phone/') === 0) {
    if (!checkPin(req, rawUrl)) {
      return sendJson(res, 401, { ok: false, message: 'Sai mã PIN! Nhấn nút Lên (▲) trên TV để xem mã PIN 6 số.' });
    }

    if (method === 'GET' && pathname === '/api/phone/state') {
      return sendJson(res, 200, {
        ok: true,
        ip: getLanIp(),
        port: PORT,
        ecoMode: ecoMode,
        versionInfo: versionInfo,
        watcher: watcher.getStatus(),
        diagnostics: {
          ai: ai.getDiagnostics(),
          tvAudio: lastTvAudio,
          logs: logs.slice(-8)
        },
        store: store.getPublicState()
      });
    }

    if (method === 'GET' && pathname === '/api/phone/backup') {
      return sendJson(res, 200, store.exportBackup());
    }

    return readJsonBody(req, function (err, body) {
      if (err) return sendJson(res, 400, { ok: false, message: err.message });

      if (pathname === '/api/phone/settings') {
        store.updateSettings(body);
        if (typeof body.geminiApiKey === 'string' && body.geminiApiKey.trim().length > 5) {
          ai.resetCooldowns();
          addLog('API key updated -> cooldowns reset');
        }
        var s = store.getState().settings;
        watcher.configure({
          launcherEnabled: !!s.launcherEnabled,
          closeHiddenAppMin: Number(s.closeHiddenAppMin) || 0
        });
        ecoMode = computeEcoMode();
        pushEvent({ type: 'config_updated' });
        return sendJson(res, 200, { ok: true, message: 'Đã lưu cài đặt!', store: store.getPublicState() });
      }

      if (pathname === '/api/phone/schedules') {
        store.setSchedules(body.schedules || []);
        pushEvent({ type: 'config_updated' });
        return sendJson(res, 200, { ok: true, message: 'Đã lưu lịch sinh hoạt!', store: store.getPublicState() });
      }

      if (pathname === '/api/phone/memorials') {
        store.setMemorials(body.memorials || []);
        pushEvent({ type: 'config_updated' });
        return sendJson(res, 200, { ok: true, message: 'Đã lưu ngày giỗ & kỷ niệm!', store: store.getPublicState() });
      }

      if (pathname === '/api/phone/command') {
        var cmd = body.cmd;
        var stSet = store.getState().settings;
        var ag = ai.getCharacter(stSet.agentCharacter);
        if (cmd === 'reset_cooldowns') {
          ai.resetCooldowns();
          addLog('model cooldowns reset by phone');
          return sendJson(res, 200, { ok: true, message: 'Đã đặt lại bộ xoay vòng model!' });
        }
        if (cmd === 'test_voice') {
          var childNm = stSet.childName || 'Lavi';
          deliverButlerSpeak(
            'fixed',
            'Thử giọng ' + ag.fullName,
            '',
            'Xin chào Bố, Mẹ và bé ' + childNm + '! ' + ag.fullName + ' đang kiểm tra loa trên ti vi, giọng nói nghe rõ rồi phải không nào?',
            0,
            false,
            false
          );
          return sendJson(res, 200, { ok: true, message: ag.shortName + ' đang đọc câu thử giọng trên TV!' });
        }
        if (cmd === 'speak' && body.text) {
          deliverButlerSpeak('fixed', 'Lời nhắn từ điện thoại', '', String(body.text), 0, false, !!body.forcePull);
          return sendJson(res, 200, { ok: true, message: ag.shortName + ' đang đọc lời nhắn trên TV!' });
        }
        if (cmd === 'ask' && body.text) {
          store.pushChat('user', String(body.text), '');
          deliverButlerSpeak('chat', ag.shortName + ' trả lời', String(body.text), '', 0, body.allowSearch !== false, !!body.forcePull);
          return sendJson(res, 200, { ok: true, message: ag.shortName + ' đang suy nghĩ và trả lời trên TV!' });
        }
        if (cmd === 'briefing') {
          var bm = body.mode === 'evening' ? 'ai_evening' : (body.mode === 'story' ? 'story_night' : 'ai_morning');
          var bt = bm === 'ai_evening' ? 'Dự báo ngày mai' : (bm === 'story_night' ? ('Chuyện lý thú cho bé ' + (stSet.childName || 'Lavi')) : ('Bản tin sáng ' + ag.shortName));
          deliverButlerSpeak(bm, bt, '', '', 0, false, false);
          return sendJson(res, 200, { ok: true, message: ag.shortName + ' đang chuẩn bị lên sóng!' });
        }
        if (cmd === 'timer') {
          var mins = parseInt(body.minutes, 10) || 20;
          pushEvent({ type: 'start_timer', minutes: mins });
          return sendJson(res, 200, { ok: true, message: 'Đã bật đồng hồ ' + mins + ' phút trên TV!' });
        }
        if (cmd === 'eco') {
          pushEvent({ type: 'set_eco', enabled: !!body.enabled });
          return sendJson(res, 200, { ok: true, message: body.enabled ? 'Đã chuyển TV về chế độ ngủ đêm Eco!' : 'Đã đánh thức màn hình tranh!' });
        }
        if (cmd === 'pull_home') {
          watcher.forcePullHome('phone button', function () {
            pushEvent({ type: 'wake_ui' });
          });
          return sendJson(res, 200, { ok: true, message: 'Đã kéo TV về Trạm Gia Đình!' });
        }
        if (cmd === 'refresh_feeds') {
          pushEvent({ type: 'refresh_feeds' });
          return sendJson(res, 200, { ok: true, message: 'TV đang làm mới thời tiết, giá vàng & ảnh Bing!' });
        }
        return sendJson(res, 400, { ok: false, message: 'Lệnh không hợp lệ.' });
      }

      if (pathname === '/api/phone/photo/upload') {
        var r = store.savePhoto(body.dataUrl);
        if (r.ok) pushEvent({ type: 'config_updated' });
        return sendJson(res, r.ok ? 200 : 400, r);
      }

      if (pathname === '/api/phone/photo/delete') {
        var dr = store.deletePhoto(body.filename);
        if (dr.ok) pushEvent({ type: 'config_updated' });
        return sendJson(res, dr.ok ? 200 : 400, dr);
      }

      if (pathname === '/api/phone/photo/clear') {
        var cr = store.clearAllPhotos();
        if (cr.ok) pushEvent({ type: 'config_updated' });
        return sendJson(res, cr.ok ? 200 : 400, cr);
      }

      if (pathname === '/api/phone/restore') {
        var rr = store.importBackup(body.backup, body.preserveKeys !== false);
        if (rr.ok) pushEvent({ type: 'config_updated' });
        return sendJson(res, rr.ok ? 200 : 400, rr);
      }

      if (pathname === '/api/phone/test-api') {
        ai.testConnectivity(store.getState().settings, function (tr) {
          return sendJson(res, 200, { ok: true, result: tr, quota: store.getState().quota });
        });
        return;
      }

      return sendJson(res, 404, { ok: false, message: 'Không tìm thấy API' });
    });
  }

  sendJson(res, 404, { ok: false, error: 'Not Found' });
}

function startServer(fromOnStart) {
  if (server) return;
  resolveTizenIds();
  var rc = readAppControl();
  if (fromOnStart) startedByBoot = (rc === 0);

  var dd = store.init(pkgId);
  var s = store.getState().settings;
  watcher.configure({
    homeAppId: homeAppId,
    launcherEnabled: !!s.launcherEnabled,
    closeHiddenAppMin: Number(s.closeHiddenAppMin) || 0,
    log: addLog
  });

  addLog('start v' + versionInfo.version + ' pkg=' + pkgId + ' data=' + dd + ' byBoot=' + startedByBoot + ' pin=' + currentPin);
  ecoMode = computeEcoMode();

  server = http.createServer(function (req, res) {
    try {
      handleRequest(req, res);
    } catch (e) {
      addLog('req err: ' + e.message);
      try { sendJson(res, 500, { ok: false, error: e.message }); } catch (x) {}
    }
  });
  server.on('error', function (err) {
    addLog('server err: ' + (err && err.message ? err.message : String(err)));
  });
  server.listen(PORT, '0.0.0.0');

  watcher.start(startedByBoot);
  schedulerTimer = setInterval(runSchedulerTick, 15000);
}

function stopServer() {
  watcher.stop();
  if (schedulerTimer) { clearInterval(schedulerTimer); schedulerTimer = null; }
  if (server) { try { server.close(); } catch (e) {} server = null; }
}

module.exports.onStart = function () { startServer(true); };
module.exports.onRequest = function () {
  readAppControl();
  if (!server) startServer(false);
};
module.exports.onExit = function () { stopServer(); };

if (require.main === module) {
  startServer(false);
  console.log('Tram Gia Dinh v' + versionInfo.version + ' running at http://' + getLanIp() + ':' + PORT + '/ | PIN: ' + currentPin);
}
