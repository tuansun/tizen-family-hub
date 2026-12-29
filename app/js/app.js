/* Trạm Gia Đình v2.2.0 - Multi-Character Butler TV Frontend (pure ES5, Chromium 69 safe) */
/* Features: Gentle pre-speech soft cue chime, 3-minute idle auto-return, 3 characters (rabbit/owl/robot) */
(function () {
  var BASE_API = 'http://127.0.0.1:8855';
  var POLL_MS = 2500;
  var BUTLER_IDLE_MS = 3 * 60 * 1000;
  var RING_CIRCUMFERENCE = 2 * Math.PI * 50;

  var isTV = !!(window.tizen && window.tizen.application);
  var pkgId = 'FmHubV2001';
  var ownAppId = 'FmHubV2001.App';
  var serviceId = 'FmHubV2001.Service';

  var mode = 'ambient'; // ambient | butler | drawer | qr | eco
  var manualEcoOverride = null;

  var state = {
    ip: '127.0.0.1',
    port: 8855,
    pin: '------',
    ecoServer: false,
    ytRemainingSec: 0,
    store: {
      settings: {
        familyName: 'Nhà mình',
        childName: 'Lavi',
        agentCharacter: 'rabbit',
        location: { name: 'Phường Tô Hiệu, Sơn La', lat: 21.3256, lon: 103.9188 },
        wallpaperMode: 'mix',
        wallpaperIntervalMin: 15,
        youtubeLimitMinutes: 20,
        youtubeChannels: []
      },
      schedules: [],
      memorials: [],
      uploadedPhotos: [],
      quota: {}
    },
    weather: null,
    markets: null,
    news: [],
    bingPhotos: [],
    youtubeVideos: [],
    apps: [],
    inputs: []
  };

  var bgActiveLayer = 'a';
  var bgIndex = 0;
  var bgTimer = null;
  var tickerIndex = 0;
  var lastChoices = {
    left: { icon: '📖', label: 'Kể chuyện Lavi' },
    right: { icon: '🌤️', label: 'Tóm tắt hôm nay' }
  };
  var lastSpeech = '';
  var lastAudioUrl = '';
  var lastMood = 'sleepy';
  var speakingNow = false;
  var busyAsk = false;
  var storyScrollTimer = null;
  var butlerIdleTimer = null;
  var cueTimer = null;
  var stallTimer = null;
  var audioSeq = 0;
  var lastMiniKey = '';
  var lastBigKey = '';
  var lastCharId = 'rabbit';

  var drawerRow = 0; // 0: apps, 1: youtube, 2: controls
  var drawerCol = 0;
  var timerTotalSec = 0;
  var timerLeftSec = 0;
  var timerHandle = null;
  var toastTimer = null;
  var ecoShiftTimer = null;
  var webapisWaiters = [];
  var webapisLoading = false;

  function $(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function getCharId() {
    return (state.store && state.store.settings && state.store.settings.agentCharacter) || 'rabbit';
  }

  function getCharMeta() {
    if (window.AgentAvatar && typeof window.AgentAvatar.getMeta === 'function') {
      return window.AgentAvatar.getMeta(getCharId());
    }
    return { id: 'rabbit', fullName: 'Bác Thỏ Quản Gia', shortName: 'Bác Thỏ' };
  }

  function renderAvatarCached(elId, mood, speaking, charId) {
    var key = charId + '|' + mood + '|' + (speaking ? '1' : '0');
    if (elId === 'mini-rabbit') {
      if (lastMiniKey === key) return;
      lastMiniKey = key;
    } else if (elId === 'big-rabbit') {
      if (lastBigKey === key) return;
      lastBigKey = key;
    }
    window.AgentAvatar.render($(elId), mood, speaking, charId);
  }

  function syncCharLabels(force) {
    var meta = getCharMeta();
    var okEl = $('hint-ok-char');
    if (okEl && okEl.textContent !== meta.shortName) okEl.textContent = meta.shortName;
    var byeEl = $('bar-bye-char');
    var byeTxt = 'Tạm biệt ' + meta.shortName;
    if (byeEl && byeEl.textContent !== byeTxt) byeEl.textContent = byeTxt;
    if (force) {
      lastMiniKey = '';
      lastBigKey = '';
    }
    renderAvatarCached('mini-rabbit', mode === 'butler' ? lastMood : 'sleepy', speakingNow, meta.id);
    if (mode === 'butler') {
      renderAvatarCached('big-rabbit', lastMood, speakingNow, meta.id);
    }
  }

  function showToast(msg, ms) {
    var el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.style.display = 'block';
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.style.display = 'none'; }, ms || 3000);
  }

  function resolveIds() {
    try {
      if (isTV && tizen.application.getCurrentApplication) {
        var info = tizen.application.getCurrentApplication().appInfo;
        if (info && info.id) ownAppId = String(info.id);
        if (info && info.packageId) {
          pkgId = String(info.packageId);
          serviceId = pkgId + '.Service';
        }
      }
    } catch (e) {}
  }

  function wakeService() {
    if (!isTV) return;
    try {
      var data = [
        new tizen.ApplicationControlData('pkgId', [pkgId]),
        new tizen.ApplicationControlData('homeId', [ownAppId])
      ];
      var ctl = new tizen.ApplicationControl('http://tizen.org/appcontrol/operation/service', null, null, null, data);
      tizen.application.launchAppControl(ctl, serviceId, function () {}, function () {
        try { tizen.application.launch(serviceId, function () {}, function () {}); } catch (e2) {}
      });
    } catch (e) {}
  }

  function apiPost(urlPath, obj, cb) {
    var xhr = new XMLHttpRequest();
    xhr.open('POST', BASE_API + urlPath, true);
    xhr.setRequestHeader('Content-Type', 'application/json');
    xhr.timeout = 95000;
    xhr.onload = function () {
      var j = null;
      try { j = JSON.parse(xhr.responseText); } catch (e) {}
      if (cb) cb(xhr.status >= 400 ? new Error('HTTP ' + xhr.status) : null, j);
    };
    xhr.onerror = function () { if (cb) cb(new Error('network'), null); };
    xhr.ontimeout = function () { if (cb) cb(new Error('timeout'), null); };
    try { xhr.send(JSON.stringify(obj || {})); } catch (e) { if (cb) cb(e, null); }
  }

  function withWebapis(cb) {
    if (window.webapis) return cb(window.webapis);
    if (!isTV) return cb(null);
    webapisWaiters.push(cb);
    if (webapisLoading) return;
    webapisLoading = true;
    var done = false;
    function flush(w) {
      if (done) return;
      done = true;
      var arr = webapisWaiters;
      webapisWaiters = [];
      for (var i = 0; i < arr.length; i++) arr[i](w);
    }
    var t = setTimeout(function () { flush(window.webapis || null); }, 3000);
    var el = document.createElement('script');
    el.src = '$WEBAPIS/webapis/webapis.js';
    el.onload = function () { clearTimeout(t); flush(window.webapis || null); };
    el.onerror = function () { clearTimeout(t); flush(null); };
    document.body.appendChild(el);
  }

  function clearButlerIdleTimer() {
    if (butlerIdleTimer) {
      clearTimeout(butlerIdleTimer);
      butlerIdleTimer = null;
    }
  }

  function armButlerIdleTimer() {
    clearButlerIdleTimer();
    if (mode !== 'butler' || speakingNow || busyAsk) return;
    butlerIdleTimer = setTimeout(function () {
      butlerIdleTimer = null;
      if (mode === 'butler' && !speakingNow && !busyAsk) {
        stopAllAudio();
        setMode(manualEcoOverride === null && state.ecoServer ? 'eco' : 'ambient');
      }
    }, BUTLER_IDLE_MS);
  }

  function stopAudioHardware() {
    if (cueTimer) { clearTimeout(cueTimer); cueTimer = null; }
    if (stallTimer) { clearTimeout(stallTimer); stallTimer = null; }
    var el = $('tts-audio');
    if (el) {
      el.onplay = null;
      el.onended = null;
      el.onerror = null;
      try { el.pause(); } catch (e) {}
    }
    if (window.webapis && window.webapis.avplay) {
      try { window.webapis.avplay.stop(); } catch (e1) {}
      try { window.webapis.avplay.close(); } catch (e2) {}
    }
  }

  function stopAllAudio() {
    audioSeq++;
    stopAudioHardware();
    setSpeaking(false);
  }

  function reportAudioStatus(ok, engine, errMsg) {
    apiPost('/api/tv/audio-status', {
      ok: !!ok,
      engine: engine || '',
      error: errMsg ? String(errMsg).slice(0, 180) : ''
    });
  }

  function playChimeWav(seq, onDone) {
    var el = $('tts-audio');
    var called = false;
    function done() {
      if (cueTimer) { clearTimeout(cueTimer); cueTimer = null; }
      if (called) return;
      called = true;
      if (seq !== audioSeq || mode !== 'butler') return;
      cueTimer = setTimeout(function () {
        cueTimer = null;
        if (seq === audioSeq && mode === 'butler' && onDone) onDone();
      }, 120);
    }
    if (!el) return done();
    el.onplay = null;
    el.onended = done;
    el.onerror = done;
    el.muted = false;
    el.volume = 0.85;
    el.src = BASE_API + '/api/chime.wav?t=' + Date.now();
    try { el.load(); } catch (eL) {}
    cueTimer = setTimeout(done, 1100);
    try {
      var p = el.play();
      if (p && typeof p.then === 'function') {
        p.then(function () {}, done);
      }
    } catch (e) {
      done();
    }
  }

  function stopStoryAutoScroll() {
    if (storyScrollTimer) {
      clearInterval(storyScrollTimer);
      storyScrollTimer = null;
    }
  }

  function startStoryAutoScroll() {
    stopStoryAutoScroll();
    var el = $('butler-speech');
    if (!el) return;
    el.scrollTop = 0;
    if (el.scrollHeight <= el.clientHeight + 8) return;
    storyScrollTimer = setInterval(function () {
      if (mode !== 'butler' || !speakingNow) return;
      if (el.scrollTop + el.clientHeight < el.scrollHeight) {
        el.scrollTop += 1;
      }
    }, 90);
  }

  function setSpeaking(flag) {
    speakingNow = !!flag;
    var cid = getCharId();
    renderAvatarCached('big-rabbit', lastMood, speakingNow, cid);
    renderAvatarCached('mini-rabbit', mode === 'butler' ? lastMood : 'sleepy', speakingNow, cid);
    if (speakingNow) {
      clearButlerIdleTimer();
      startStoryAutoScroll();
    } else {
      stopStoryAutoScroll();
      if (mode === 'butler' && !busyAsk) armButlerIdleTimer();
    }
  }

  function playAudio(audioUrl, skipCue, ttsError) {
    var seq = ++audioSeq;
    stopAudioHardware();
    clearButlerIdleTimer();
    setSpeaking(false);

    function startVoice() {
      if (seq !== audioSeq || mode !== 'butler') return;
      if (!audioUrl) {
        if (ttsError) {
          $('butler-meta').textContent = 'Chưa có giọng nói (' + ttsError + ')';
          reportAudioStatus(false, 'tts', ttsError);
        } else {
          reportAudioStatus(false, 'tts', 'Không có URL âm thanh');
        }
        var usedWebSpeech = false;
        try {
          if (lastSpeech && window.speechSynthesis && typeof window.SpeechSynthesisUtterance === 'function') {
            window.speechSynthesis.cancel();
            var u = new window.SpeechSynthesisUtterance(lastSpeech);
            u.lang = 'vi-VN';
            u.onstart = function () { if (seq === audioSeq) setSpeaking(true); };
            u.onend = function () { if (seq === audioSeq) setSpeaking(false); };
            u.onerror = function () { if (seq === audioSeq) setSpeaking(false); };
            window.speechSynthesis.speak(u);
            usedWebSpeech = true;
            setSpeaking(true);
            setTimeout(function () { if (seq === audioSeq && speakingNow) setSpeaking(false); }, 15000);
          }
        } catch (eWs) {}
        if (!usedWebSpeech) {
          setSpeaking(true);
          setTimeout(function () {
            if (seq === audioSeq) setSpeaking(false);
          }, 3000);
        }
        return;
      }
      lastAudioUrl = audioUrl;
      var el = $('tts-audio');
      var fellBack = false;
      var started = false;
      function fallbackOnce(reason) {
        if (fellBack || seq !== audioSeq || mode !== 'butler') return;
        fellBack = true;
        if (stallTimer) { clearTimeout(stallTimer); stallTimer = null; }
        playAvplayFallback(audioUrl, seq, reason);
      }

      if (el) {
        el.onplay = function () {
          if (seq !== audioSeq) return;
          started = true;
          if (stallTimer) { clearTimeout(stallTimer); stallTimer = null; }
          setSpeaking(true);
          reportAudioStatus(true, 'html5', '');
        };
        el.onended = function () {
          if (seq !== audioSeq) return;
          if (stallTimer) { clearTimeout(stallTimer); stallTimer = null; }
          setSpeaking(false);
        };
        el.onerror = function () {
          fallbackOnce('html5 onerror');
        };
        el.muted = false;
        el.volume = 1.0;
        el.src = audioUrl + '?t=' + Date.now();
        try { el.load(); } catch (eLoad) {}
        stallTimer = setTimeout(function () {
          if (!started && seq === audioSeq && mode === 'butler') {
            fallbackOnce('html5 timeout 2.5s');
          }
        }, 2500);
        try {
          var p = el.play();
          if (p && typeof p.then === 'function') {
            p.then(function () {}, function (err) {
              fallbackOnce('html5 reject: ' + (err && err.message ? err.message : String(err)));
            });
          }
        } catch (ePlay) {
          fallbackOnce('html5 threw: ' + ePlay.message);
        }
      } else {
        fallbackOnce('no audio tag');
      }
    }

    if (skipCue) {
      startVoice();
    } else {
      playChimeWav(seq, startVoice);
    }
  }

  function playAvplayFallback(audioUrl, seq, reason) {
    withWebapis(function (w) {
      if (seq !== audioSeq || mode !== 'butler') return;
      if (!w || !w.avplay) {
        setSpeaking(false);
        reportAudioStatus(false, 'avplay', (reason ? reason + ' | ' : '') + 'webapis.avplay unavailable');
        return;
      }
      try {
        var el = $('tts-audio');
        if (el) {
          el.onplay = null; el.onended = null; el.onerror = null;
          try { el.pause(); } catch (ep) {}
        }
        try { w.avplay.stop(); } catch (e1) {}
        try { w.avplay.close(); } catch (e2) {}
        w.avplay.open(audioUrl);
        w.avplay.setListener({
          onstreamcompleted: function () {
            if (seq === audioSeq) setSpeaking(false);
            try { w.avplay.stop(); w.avplay.close(); } catch (e3) {}
          },
          onerror: function (err) {
            if (seq === audioSeq) {
              setSpeaking(false);
              reportAudioStatus(false, 'avplay', 'onerror: ' + String(err));
            }
            try { w.avplay.close(); } catch (e4) {}
          }
        });
        w.avplay.prepareAsync(function () {
          if (seq !== audioSeq || mode !== 'butler') {
            try { w.avplay.close(); } catch (ec) {}
            return;
          }
          setSpeaking(true);
          w.avplay.play();
          reportAudioStatus(true, 'avplay', reason || '');
        }, function (err) {
          if (seq === audioSeq) {
            setSpeaking(false);
            reportAudioStatus(false, 'avplay', 'prepareAsync: ' + (err && err.message ? err.message : String(err)));
          }
          try { w.avplay.close(); } catch (e5) {}
        });
      } catch (e) {
        if (seq === audioSeq) {
          setSpeaking(false);
          reportAudioStatus(false, 'avplay', 'threw: ' + e.message);
        }
      }
    });
  }

  function setMode(next) {
    var prev = mode;
    mode = next;
    if (prev === 'butler' && next !== 'butler') {
      audioSeq++;
      clearButlerIdleTimer();
      stopStoryAutoScroll();
      stopAudioHardware();
      speakingNow = false;
      renderAvatarCached('mini-rabbit', 'sleepy', false, getCharId());
    }
    $('ambient-hud').className = (next === 'butler' || next === 'drawer') ? 'hidden' : '';
    $('butler-overlay').className = next === 'butler' ? '' : 'hidden';
    $('launcher-drawer').className = next === 'drawer' ? '' : 'hidden';
    $('qr-modal').className = next === 'qr' ? '' : 'hidden';
    $('eco-overlay').className = next === 'eco' ? '' : 'hidden';
    if (next === 'ambient') {
      $('mini-dot').className = 'hidden';
      renderAvatarCached('mini-rabbit', 'sleepy', false, getCharId());
    } else if (next === 'qr') {
      renderQrModal();
    } else if (next === 'drawer') {
      renderDrawer();
    } else if (next === 'eco') {
      shiftEcoClock();
    }
  }

  function shiftEcoClock() {
    var wrap = $('eco-clock-wrap');
    if (!wrap) return;
    wrap.style.left = (120 + Math.floor(Math.random() * 1100)) + 'px';
    wrap.style.top = (140 + Math.floor(Math.random() * 520)) + 'px';
  }

  function getLunarText() {
    var d = new Date();
    try {
      if (window.LunarVN && typeof window.LunarVN.convertSolar2Lunar === 'function') {
        var lu = window.LunarVN.convertSolar2Lunar(d.getDate(), d.getMonth() + 1, d.getFullYear(), 7);
        if (lu && lu.day && lu.month) {
          return 'Âm lịch ' + lu.day + '/' + lu.month + (lu.leap ? ' nhuận' : '') + (lu.canChiYear ? ' ' + lu.canChiYear : '');
        }
      }
    } catch (e) {}
    return '';
  }

  function updateMarketLine() {
    var parts = [];
    if (state.markets && state.markets.gold && state.markets.gold.sjc) {
      parts.push('Vàng SJC (PNJ): ' + state.markets.gold.sjc);
    }
    if (state.markets && state.markets.usd && state.markets.usd.transfer) {
      parts.push('USD (VCB): ' + state.markets.usd.transfer + (state.markets.usd.sell ? ' (bán ' + state.markets.usd.sell + ')' : ''));
    }
    $('market-line').textContent = parts.length ? parts.join('   •   ') : 'Đang cập nhật giá vàng & tỷ giá...';
  }

  function updateClock() {
    var d = new Date();
    var days = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
    var hhmm = pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    $('clock-time').textContent = hhmm;
    $('eco-clock').textContent = hhmm;
    var locName = (state.store.settings.location && state.store.settings.location.name) || 'Sơn La';
    var lTxt = getLunarText();
    var dateStr = days[d.getDay()] + ', ' + pad2(d.getDate()) + '/' + pad2(d.getMonth() + 1) + '/' + d.getFullYear() +
      (lTxt ? '  •  ' + lTxt : '') + '  •  ' + locName;
    $('date-line').textContent = dateStr;
    $('eco-date').textContent = dateStr;
    if (state.weather && state.weather.temp !== undefined) {
      $('weather-chip').textContent = state.weather.temp + '°C  ' + (state.weather.desc || '');
    }
    updateMarketLine();
  }

  function rotateTicker() {
    var lines = [];
    var d = new Date();
    var nowHHMM = pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    var today = d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
    var schs = state.store.schedules || [];
    for (var i = 0; i < schs.length; i++) {
      if (schs[i].enabled && schs[i].doneDate !== today && schs[i].time >= nowHHMM) {
        lines.push('Lịch sắp tới: ' + schs[i].time + ' — ' + schs[i].title);
        break;
      }
    }
    try {
      if (window.LunarVN && typeof window.LunarVN.getUpcomingMemorials === 'function' && state.store.memorials && state.store.memorials.length) {
        var norm = [];
        for (var m = 0; m < state.store.memorials.length; m++) {
          var it = state.store.memorials[m];
          norm.push({ id: it.id, title: it.title, day: it.day, month: it.month, calendar: it.isLunar ? 'lunar' : 'solar' });
        }
        var mems = window.LunarVN.getUpcomingMemorials(norm, d);
        if (mems && mems.length && mems[0].daysLeft <= 14) {
          lines.push('Sắp tới: ' + mems[0].title + ' (' + mems[0].dateLabel + ', còn ' + mems[0].daysLeft + ' ngày)');
        }
      }
    } catch (e) {}
    if (state.news && state.news.length) {
      lines.push('Tin mới: ' + state.news[tickerIndex % state.news.length]);
    }
    if (!lines.length) {
      var meta = getCharMeta();
      lines.push(meta.fullName + ' sẵn sàng phục vụ Bố, Mẹ và bé ' + (state.store.settings.childName || 'Lavi') + '.');
    }
    $('ticker-line').textContent = lines[tickerIndex % lines.length];
    tickerIndex++;
  }

  function getWallpaperList() {
    var wm = state.store.settings.wallpaperMode || 'mix';
    if (wm === 'dark') return [];
    var fam = [];
    var up = state.store.uploadedPhotos || [];
    for (var i = 0; i < up.length; i++) {
      fam.push({ url: BASE_API + '/api/uploads/' + encodeURIComponent(up[i]), title: 'Ảnh gia đình ' + (state.store.settings.familyName || '') });
    }
    if (wm === 'family') return fam.length ? fam : state.bingPhotos;
    if (wm === 'bing') return state.bingPhotos;
    return fam.concat(state.bingPhotos);
  }

  function showNextWallpaper() {
    var list = getWallpaperList();
    if (!list.length) {
      $('bg-layer-a').style.backgroundImage = 'none';
      $('bg-layer-b').style.backgroundImage = 'none';
      $('photo-caption').textContent = '';
      return;
    }
    var item = list[bgIndex % list.length];
    bgIndex++;
    var nextId = bgActiveLayer === 'a' ? 'b' : 'a';
    var nextEl = $('bg-layer-' + nextId);
    var curEl = $('bg-layer-' + bgActiveLayer);
    var img = new Image();
    img.onload = function () {
      nextEl.style.backgroundImage = 'url("' + item.url + '")';
      nextEl.className = 'bg-layer active';
      curEl.className = 'bg-layer';
      bgActiveLayer = nextId;
      $('photo-caption').textContent = item.title || '';
    };
    img.src = item.url;
  }

  function resetWallpaperTimer() {
    if (bgTimer) clearInterval(bgTimer);
    var mins = Math.max(1, parseInt(state.store.settings.wallpaperIntervalMin, 10) || 15);
    bgTimer = setInterval(showNextWallpaper, mins * 60000);
  }

  function pushContextToService() {
    apiPost('/api/tv/context', {
      locationName: (state.store.settings.location && state.store.settings.location.name) || 'Sơn La',
      lunarText: getLunarText(),
      weather: state.weather,
      gold: state.markets ? state.markets.gold : null,
      usd: state.markets ? state.markets.usd : null,
      topNews: (state.news && state.news.length) ? state.news[0] : ''
    });
  }

  function refreshAllFeeds(force) {
    var loc = state.store.settings.location || { name: 'Sơn La', lat: 21.3256, lon: 103.9188 };
    var ch = state.store.settings.childName || 'Lavi';
    FamilyFeeds.fetchBing(force, function (list) {
      state.bingPhotos = list || [];
      if (!$('bg-layer-a').style.backgroundImage && !$('bg-layer-b').style.backgroundImage) showNextWallpaper();
    });
    FamilyFeeds.fetchWeather(loc, ch, force, function (w) {
      if (w) { state.weather = w; updateClock(); pushContextToService(); }
    });
    FamilyFeeds.fetchMarkets(force, function (m) {
      if (m) { state.markets = m; updateMarketLine(); pushContextToService(); }
    });
    FamilyFeeds.fetchNews(force, function (n) {
      if (n) { state.news = n; pushContextToService(); }
    });
    FamilyFeeds.fetchYouTube(state.store.settings.youtubeChannels, force, function (v) {
      state.youtubeVideos = v || [];
      if (mode === 'drawer') renderDrawer();
    });
  }

  function startTimer(minutes) {
    if (timerHandle) clearInterval(timerHandle);
    timerTotalSec = Math.max(60, Math.round(minutes * 60));
    timerLeftSec = timerTotalSec;
    updateTimerUi();
    timerHandle = setInterval(function () {
      timerLeftSec--;
      if (timerLeftSec <= 0) {
        clearInterval(timerHandle);
        timerHandle = null;
        timerLeftSec = 0;
        updateTimerUi();
        var meta = getCharMeta();
        openButler(
          'happy',
          'Hết giờ rồi nè bé ' + (state.store.settings.childName || 'Lavi') + ' ơi! Con giỏi lắm, ' + meta.shortName + ' thưởng cho con một tràng pháo tay thật to nào!',
          '',
          { left: { icon: '📖', label: 'Kể chuyện thưởng' }, right: { icon: '📺', label: 'Mở ứng dụng TV' } },
          meta.fullName,
          ''
        );
        return;
      }
      updateTimerUi();
    }, 1000);
  }

  function updateTimerUi() {
    var chip = $('timer-chip');
    var box = $('butler-timer-box');
    if (timerLeftSec <= 0) {
      chip.className = 'hidden';
      box.className = 'hidden';
      return;
    }
    var txt = pad2(Math.floor(timerLeftSec / 60)) + ':' + pad2(timerLeftSec % 60);
    chip.textContent = '⏱ ' + txt;
    chip.className = '';
    box.className = '';
    $('timer-ring-text').textContent = txt;
    var ring = $('timer-ring');
    if (ring) {
      ring.setAttribute('stroke-dasharray', String(RING_CIRCUMFERENCE));
      var frac = timerTotalSec ? (timerLeftSec / timerTotalSec) : 0;
      ring.setAttribute('stroke-dashoffset', String(RING_CIRCUMFERENCE * (1 - frac)));
    }
  }

  function applySpeechSizing(text) {
    var el = $('butler-speech');
    var len = (text || '').length;
    if (len > 480) el.className = 'story-lg';
    else if (len > 180) el.className = 'story-md';
    else el.className = '';
    el.scrollTop = 0;
  }

  function openButler(mood, speech, audioUrl, leftRightObj, title, meta, ttsError) {
    var cMeta = getCharMeta();
    manualEcoOverride = false;
    lastMood = mood || 'happy';
    lastSpeech = speech || '';
    if (leftRightObj && leftRightObj.left && leftRightObj.right) {
      lastChoices = leftRightObj;
    }
    $('butler-title').textContent = title || cMeta.fullName;
    $('butler-speech').textContent = lastSpeech;
    applySpeechSizing(lastSpeech);
    $('butler-meta').textContent = meta || 'Tự động về màn hình ảnh sau 3 phút nếu không thao tác';
    $('butler-status').textContent = lastMood === 'remind' ? 'Nhắc lịch gia đình' : (lastMood === 'story' ? 'Giờ kể chuyện' : (lastMood === 'thinking' ? 'Đang suy nghĩ...' : cMeta.fullName));
    $('ico-left').textContent = (lastChoices.left && lastChoices.left.icon) || '📖';
    $('txt-left').textContent = (lastChoices.left && lastChoices.left.label) || 'Kể chuyện Lavi';
    $('ico-right').textContent = (lastChoices.right && lastChoices.right.icon) || '🌤️';
    $('txt-right').textContent = (lastChoices.right && lastChoices.right.label) || 'Tóm tắt hôm nay';
    syncCharLabels();
    renderAvatarCached('big-rabbit', lastMood, false, cMeta.id);
    setMode('butler');
    playAudio(audioUrl, false, ttsError || '');
  }

  function askButler(promptText, reqMode, allowSearch) {
    if (busyAsk) return;
    var cMeta = getCharMeta();
    busyAsk = true;
    clearButlerIdleTimer();
    stopStoryAutoScroll();
    lastMood = 'thinking';
    $('butler-status').textContent = cMeta.shortName + ' đang nghĩ...';
    $('butler-speech').textContent = 'Chờ ' + cMeta.shortName + ' một tí xíu nhé...';
    applySpeechSizing('');
    $('butler-title').textContent = cMeta.fullName;
    renderAvatarCached('big-rabbit', 'thinking', false, cMeta.id);
    setMode('butler');

    apiPost('/api/tv/butler', { prompt: promptText, mode: reqMode || 'chat', allowSearch: allowSearch !== false }, function (err, res) {
      busyAsk = false;
      if (err || !res || !res.reply) {
        openButler('playful', cMeta.shortName + ' hơi nghẽn mạng xíu, cả nhà thử bấm lại nhé!', '', lastChoices, cMeta.fullName, '', err ? err.message : '');
        return;
      }
      var r = res.reply;
      var meta = '';
      if (r.story_title) meta = 'Truyện: ' + r.story_title;
      else if (r.searched) meta = 'Đã tra cứu: ' + r.searched + (r.searchCached ? ' (cache)' : '');
      else if (res.ttsEngine === 'gtts_free') meta = 'Giọng dự phòng miễn phí (hết hạn mức Gemini TTS)';
      else if (res.ttsFallback && res.ttsEngine) meta = 'Giọng dự phòng (' + res.ttsEngine + ')';
      else if (res.cachedAudio) meta = 'Giọng đọc từ cache (0 token)';
      openButler(r.mood, r.speech, res.audioUrl, { left: r.left, right: r.right }, cMeta.fullName, meta, res.ttsError || '');
      if (r.action === 'timer_5') startTimer(5);
      else if (r.action === 'timer_10') startTimer(10);
      else if (r.action === 'timer_20') startTimer(20);
      else if (r.action === 'open_launcher') setMode('drawer');
      else if (r.action === 'eco_sleep') { manualEcoOverride = true; setMode('eco'); }
    });
  }

  function handleChoice(side) {
    if (busyAsk) return;
    clearButlerIdleTimer();
    var card = $('choice-' + side);
    if (card) {
      card.className = 'big-choice choice-' + side + ' flash';
      setTimeout(function () { card.className = 'big-choice choice-' + side; }, 260);
    }
    var item = lastChoices[side] || {};
    var txt = String(item.label || '').trim();
    var cMeta = getCharMeta();
    if (/mở kho ứng dụng|mở ứng dụng/i.test(txt)) return setMode('drawer');
    if (/đóng |tạm biệt/i.test(txt)) return setMode('ambient');
    if (/ngủ eco|ngủ đêm/i.test(txt)) { manualEcoOverride = true; return setMode('eco'); }
    if (/học bài 20|bấm giờ học/i.test(txt)) {
      startTimer(20);
      showToast('Đã bật đồng hồ học tập 20 phút cho bé ' + (state.store.settings.childName || 'Lavi') + '!', 3000);
      armButlerIdleTimer();
      return;
    }
    if (/khất 5 phút/i.test(txt)) {
      startTimer(5);
      openButler('playful', cMeta.shortName + ' gia hạn đúng 5 phút thôi nha, hết 5 phút là mình quay lại học liền đó!', '', {
        left: { icon: '⏱️', label: 'Học bài 20 phút' },
        right: { icon: '📖', label: 'Kể chuyện ' + (state.store.settings.childName || 'Lavi') }
      }, cMeta.fullName, '');
      return;
    }
    var isStory = /chuyện|truyện|kể|nghe tiếp|đổi truyện/i.test(txt);
    var wantSearch = /tra cứu|mới nhất|tin tức|sao /i.test(txt);
    askButler(txt, isStory ? 'story_night' : 'chat', wantSearch);
  }

  function loadAppsAndInputs() {
    var catalog = window.TV_APPS || [];
    if (!isTV) {
      state.apps = catalog.slice(0, 8);
      state.inputs = [{ label: 'TV 1' }, { label: 'HDMI 1' }, { label: 'HDMI 2' }];
      return;
    }
    var STORE_ID = /^[A-Za-z0-9]{10}\.[A-Za-z0-9_.-]+$/;
    var NOT_APP = /service|widget|preview|daemon|agent|helper|plugin|wgt-installer|devicecare|\.bg$|_bg$/i;
    try {
      tizen.application.getAppsInfo(function (list) {
        var byId = {}, out = [], seen = {};
        for (var i = 0; i < catalog.length; i++) byId[catalog[i].id] = catalog[i];
        for (var j = 0; j < (list || []).length; j++) {
          var a = list[j];
          if (!a || !a.id || seen[a.id] || a.id.indexOf(pkgId + '.') === 0) continue;
          var known = byId[a.id];
          if (!known && (a.show === false || !STORE_ID.test(a.id) || NOT_APP.test(a.id))) continue;
          seen[a.id] = true;
          out.push(known || { id: a.id, storeId: '', title: a.name || a.id, color: '#334155', isYouTube: false });
        }
        out.sort(function (x, y) {
          var ox = byId[x.id] ? catalog.indexOf(byId[x.id]) : 999;
          var oy = byId[y.id] ? catalog.indexOf(byId[y.id]) : 999;
          return ox - oy;
        });
        state.apps = out.length ? out : catalog.slice(0, 8);
        var ids = [];
        for (var k = 0; k < state.apps.length; k++) ids.push(state.apps[k].storeId || state.apps[k].id);
        apiPost('/api/tv/known-apps', { ids: ids });
      }, function () { state.apps = catalog.slice(0, 8); });
    } catch (e) { state.apps = catalog.slice(0, 8); }

    try {
      tizen.systeminfo.getPropertyValue('VIDEOSOURCE', function (vs) {
        var arr = [];
        var all = (vs.connected || []).concat(vs.disconnected || []);
        for (var i = 0; i < all.length; i++) {
          var s = all[i];
          var lbl = s.type === 'HDMI' ? 'HDMI ' + s.number : (s.type === 'TV' ? 'TV' : (s.type === 'AV' ? 'AV' : ''));
          if (lbl) arr.push({ label: lbl, source: s });
        }
        arr.sort(function (a, b) { return a.label < b.label ? -1 : 1; });
        state.inputs = arr;
      }, function () {});
    } catch (e2) {}
  }

  function getControlsList() {
    var list = [];
    for (var i = 0; i < state.inputs.length; i++) {
      list.push({ kind: 'input', label: state.inputs[i].label, source: state.inputs[i].source });
    }
    list.push({ kind: 'tv_settings', label: 'Cài đặt TV' });
    list.push({ kind: 'qr', label: 'Kết nối ĐT (QR)' });
    list.push({ kind: 'next_bg', label: 'Đổi ảnh nền' });
    list.push({ kind: 'eco', label: 'Ngủ đêm Eco' });
    return list;
  }

  function getRowLength(r) {
    if (r === 0) return Math.max(1, state.apps.length);
    if (r === 1) return Math.max(1, state.youtubeVideos.length || 1);
    return getControlsList().length;
  }

  function alignTrackToFocus(vpId, trackId, colIdx) {
    var vp = $(vpId);
    var track = $(trackId);
    if (!vp || !track) return;
    var children = track.children;
    if (!children || !children.length || !children[colIdx]) {
      track.style.transform = 'translateX(0px)';
      return;
    }
    var active = children[colIdx];
    var vpW = vp.clientWidth || 1780;
    var left = active.offsetLeft;
    var right = left + active.offsetWidth + 24;
    var shift = 0;
    if (right > vpW) {
      shift = right - vpW;
    }
    track.style.transform = 'translateX(-' + shift + 'px)';
  }

  function renderDrawer() {
    var lim = parseInt(state.store.settings.youtubeLimitMinutes, 10) || 0;
    $('yt-limit-label').textContent = lim > 0 ? ('(giới hạn ' + lim + 'p/lần)') : '';

    var ah = '';
    for (var i = 0; i < state.apps.length; i++) {
      var a = state.apps[i];
      var cls = 'tile tile-app' + (drawerRow === 0 && drawerCol === i ? ' focused' : '');
      ah += '<div class="' + cls + '" style="background-color:' + (a.color || '#334155') + '">' +
            '<div class="tile-app-title">' + esc(a.title) + '</div>' +
            '<div class="tile-app-badge">' + (a.isYouTube ? 'Giới hạn giờ' : 'Mở ứng dụng') + '</div></div>';
    }
    $('row-apps').innerHTML = ah;

    var yh = '';
    if (!state.youtubeVideos.length) {
      yh = '<div class="tile tile-yt' + (drawerRow === 1 ? ' focused' : '') + '"><div class="tile-yt-title" style="padding:52px 16px">Đang tải video YouTube chọn lọc...</div></div>';
    } else {
      for (var j = 0; j < state.youtubeVideos.length; j++) {
        var v = state.youtubeVideos[j];
        var yc = 'tile tile-yt' + (drawerRow === 1 && drawerCol === j ? ' focused' : '');
        yh += '<div class="' + yc + '"><img src="' + esc(v.thumb) + '"><div class="tile-yt-title">' + esc(v.title) + '</div></div>';
      }
    }
    $('row-yt').innerHTML = yh;

    var ctrls = getControlsList();
    var ch = '';
    for (var k = 0; k < ctrls.length; k++) {
      var cc = 'tile tile-ctrl' + (drawerRow === 2 && drawerCol === k ? ' focused' : '');
      ch += '<div class="' + cc + '">' + esc(ctrls[k].label) + '</div>';
    }
    $('row-controls').innerHTML = ch;

    alignTrackToFocus('vp-apps', 'row-apps', drawerRow === 0 ? drawerCol : 0);
    alignTrackToFocus('vp-yt', 'row-yt', drawerRow === 1 ? drawerCol : 0);
    alignTrackToFocus('vp-controls', 'row-controls', drawerRow === 2 ? drawerCol : 0);
  }

  function launchApp(appObj, videoPayload) {
    var ids = [];
    if (appObj.storeId) ids.push(appObj.storeId);
    if (appObj.id && ids.indexOf(appObj.id) === -1) ids.push(appObj.id);
    apiPost('/api/tv/app-launched', { ids: ids, isYouTube: !!appObj.isYouTube }, function () {
      if (!isTV) return showToast('Mở ' + appObj.title + (videoPayload ? ' (' + videoPayload + ')' : ''), 2500);
      function plain() {
        try { tizen.application.launch(appObj.id, function () {}, function () {}); } catch (e) {}
      }
      try {
        var data = videoPayload ? [new tizen.ApplicationControlData('PAYLOAD', [videoPayload])] : [];
        var ctl = new tizen.ApplicationControl('http://tizen.org/appcontrol/operation/default', null, null, null, data);
        tizen.application.launchAppControl(ctl, appObj.id, function () {}, plain);
      } catch (e) { plain(); }
    });
  }

  function activateDrawerItem() {
    if (drawerRow === 0) {
      var a = state.apps[drawerCol];
      if (a) launchApp(a, null);
    } else if (drawerRow === 1) {
      var v = state.youtubeVideos[drawerCol];
      if (v) launchApp({ id: '9Ur5IzDKqV.TizenYouTube', storeId: '111299001912', title: 'YouTube', isYouTube: true }, '#watch?v=' + v.videoId);
    } else {
      var c = getControlsList()[drawerCol];
      if (!c) return;
      if (c.kind === 'input' && isTV && c.source) {
        try {
          tizen.tvwindow.setSource(c.source, function () {
            try { tizen.application.launch('org.tizen.tv-viewer', function () {}, function () {}); } catch (e) {}
          }, function () {}, 'MAIN');
        } catch (e) {}
      } else if (c.kind === 'tv_settings' && isTV) {
        try {
          var ctl = new tizen.ApplicationControl('http://tizen.org/appcontrol/operation/setting', null, null, null, null);
          tizen.application.findAppControl(ctl, function (infos) {
            if (infos && infos.length) tizen.application.launchAppControl(ctl, infos[0].id, function () {}, function () {});
          }, function () {});
        } catch (e) {}
      } else if (c.kind === 'qr') {
        setMode('qr');
      } else if (c.kind === 'next_bg') {
        showNextWallpaper();
        setMode('ambient');
      } else if (c.kind === 'eco') {
        manualEcoOverride = true;
        setMode('eco');
      }
    }
  }

  function renderQrModal() {
    var url = 'http://' + state.ip + ':' + state.port;
    $('qr-url').textContent = url;
    $('qr-pin').textContent = state.pin;
    var q = state.store.quota || {};
    var caps = state.store.settings.dailyCaps || { gemini: 40, tts: 30, tavily: 15 };
    $('qr-quota').textContent = 'Quota hôm nay: Gemini ' + (q.gemini || 0) + '/' + caps.gemini +
      ' • TTS ' + (q.tts || 0) + '/' + caps.tts +
      ' • Tavily ' + (q.tavily || 0) + '/' + caps.tavily +
      ' (Cache WAV: ' + (q.wavCacheHits || 0) + ')';
    try {
      if (window.MiniQR && typeof window.MiniQR.renderToCanvas === 'function') {
        window.MiniQR.renderToCanvas($('qr-canvas'), url, 240);
      } else {
        var ctx = $('qr-canvas').getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, 240, 240);
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 16px sans-serif';
        ctx.fillText(url, 20, 124);
      }
    } catch (e) {}
  }

  function handleEvents(events) {
    if (!events || !events.length) return;
    for (var i = 0; i < events.length; i++) {
      var ev = events[i];
      if (ev.type === 'butler_speak') {
        if (ev.timerMin > 0) startTimer(ev.timerMin);
        var meta = ev.storyTitle
          ? ('Truyện: ' + ev.storyTitle)
          : (ev.ttsEngine === 'gtts_free'
            ? 'Giọng dự phòng miễn phí (hết hạn mức Gemini TTS)'
            : (ev.ttsFallback && ev.ttsEngine
              ? ('Giọng dự phòng (' + ev.ttsEngine + ')')
              : (ev.cachedAudio ? 'Giọng đọc cache (0 token)' : (ev.searched ? 'Đã tra cứu: ' + ev.searched : ''))));
        openButler(ev.mood, ev.speech, ev.audioUrl, { left: ev.left, right: ev.right }, ev.title, meta, ev.ttsError || '');
      } else if (ev.type === 'start_timer') {
        startTimer(ev.minutes || 20);
        showToast('Đã bật đồng hồ ' + (ev.minutes || 20) + ' phút!', 3000);
      } else if (ev.type === 'set_eco') {
        manualEcoOverride = !!ev.enabled;
        setMode(ev.enabled ? 'eco' : 'ambient');
      } else if (ev.type === 'wake_ui') {
        manualEcoOverride = false;
        setMode('ambient');
      } else if (ev.type === 'refresh_feeds') {
        refreshAllFeeds(true);
        showToast('Đang làm mới dữ liệu...', 2000);
      } else if (ev.type === 'config_updated') {
        syncCharLabels(true);
        var m = getCharMeta();
        if (mode === 'butler') $('butler-title').textContent = m.fullName;
        rotateTicker();
        resetWallpaperTimer();
        showNextWallpaper();
        refreshAllFeeds(false);
      }
    }
  }

  function pollService() {
    var xhr = new XMLHttpRequest();
    xhr.open('GET', BASE_API + '/api/tv/poll?t=' + Date.now(), true);
    xhr.timeout = 3000;
    xhr.onload = function () {
      if (xhr.status !== 200) return;
      try {
        var d = JSON.parse(xhr.responseText);
        state.ip = d.ip || state.ip;
        state.port = d.port || 8855;
        state.pin = d.pin || '------';
        state.ecoServer = !!d.ecoMode;
        state.ytRemainingSec = d.youtubeRemainingSec || 0;
        if (d.store) state.store = d.store;
        var curChar = getCharId();
        if (curChar !== lastCharId) {
          lastCharId = curChar;
          syncCharLabels(true);
          var cm = getCharMeta();
          if (mode === 'butler') $('butler-title').textContent = cm.fullName;
          rotateTicker();
        } else {
          syncCharLabels(false);
        }
        if (manualEcoOverride === null && state.ecoServer && mode === 'ambient') setMode('eco');
        else if (manualEcoOverride === null && !state.ecoServer && mode === 'eco') setMode('ambient');
        if (mode === 'qr') renderQrModal();
        handleEvents(d.events);
      } catch (e) {}
    };
    try { xhr.send(); } catch (e) {}
  }

  function onKeyDown(e) {
    var k = e.keyCode || e.which;
    if (mode === 'eco') {
      e.preventDefault();
      manualEcoOverride = false;
      return setMode('ambient');
    }
    if (mode === 'qr') {
      if (k === 13 || k === 10009 || k === 27 || k === 8) {
        e.preventDefault();
        setMode('ambient');
      }
      return;
    }
    if (mode === 'butler') {
      e.preventDefault();
      clearButlerIdleTimer();
      if (k === 37) handleChoice('left');
      else if (k === 39) handleChoice('right');
      else if (k === 13) playAudio(lastAudioUrl, true, '');
      else if (k === 38) setMode('drawer');
      else if (k === 40 || k === 10009 || k === 27 || k === 8) setMode('ambient');
      else armButlerIdleTimer();
      return;
    }
    if (mode === 'drawer') {
      e.preventDefault();
      if (k === 37) { drawerCol = Math.max(0, drawerCol - 1); renderDrawer(); }
      else if (k === 39) { drawerCol = Math.min(getRowLength(drawerRow) - 1, drawerCol + 1); renderDrawer(); }
      else if (k === 38) {
        if (drawerRow === 0) return setMode('ambient');
        drawerRow--;
        drawerCol = Math.min(drawerCol, getRowLength(drawerRow) - 1);
        renderDrawer();
      } else if (k === 40) {
        drawerRow = Math.min(2, drawerRow + 1);
        drawerCol = Math.min(drawerCol, getRowLength(drawerRow) - 1);
        renderDrawer();
      } else if (k === 13) activateDrawerItem();
      else if (k === 10009 || k === 27 || k === 8) setMode('ambient');
      return;
    }
    // ambient
    if (k === 13) {
      e.preventDefault();
      askButler('', 'chat', false);
    } else if (k === 40) {
      e.preventDefault();
      drawerRow = 0; drawerCol = 0;
      setMode('drawer');
    } else if (k === 38) {
      e.preventDefault();
      setMode('qr');
    } else if (k === 39) {
      e.preventDefault();
      showNextWallpaper();
    } else if (k === 37) {
      e.preventDefault();
      bgIndex = Math.max(0, bgIndex - 2);
      showNextWallpaper();
    }
  }

  function init() {
    try {
      if (window.tizen && window.tizen.tvinputdevice) {
        window.tizen.tvinputdevice.registerKey('Return');
      }
    } catch (e) {}

    resolveIds();
    wakeService();
    syncCharLabels();
    loadAppsAndInputs();
    updateClock();
    rotateTicker();
    refreshAllFeeds(false);
    resetWallpaperTimer();
    pollService();

    document.addEventListener('keydown', onKeyDown);
    setInterval(updateClock, 10000);
    setInterval(rotateTicker, 20000);
    setInterval(pollService, POLL_MS);
    setInterval(function () { refreshAllFeeds(false); }, 20 * 60000);
    ecoShiftTimer = setInterval(function () { if (mode === 'eco') shiftEcoClock(); }, 90000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
