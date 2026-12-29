/*
 * Trạm Gia Đình v2.0.0 - Primary Launcher Watchdog (pure ES5, Node.js v4.4.3 safe)
 * Modeled on meocong/prj-tv-samsung/app/service/watch.js, upgraded with Hard Pull-Back timer.
 */
var http = require('http');
var fs = require('fs');

var POLL_MS = 350;
var HIDDEN_MS = 1200;
var GIVE_UP_MS = 30 * 60 * 1000;
var RESTARTS = /^xvvl3S1/;
var RESTART_MS = 10000;
var GUARD_MIN = 3000;
var GUARD_MAX = 12000;
var POWER_MS = 1500;
var CLEAN_MS = 60000;
var BOOT_S = 180;
var WAKE_TRIES = [1500, 4000, 8000, 12000, 16000, 20000];
var BOOT_TRIES = [3000, 8000, 15000, 25000, 40000, 55000];
var WAKE_LAUNCHES = 3;

var homeAppId = 'FmHubV2001.App';
var launcherEnabled = true;
var closeAfterMs = 5 * 60000;
var logFn = function () {};

var timer = null;
var ytTimer = null;
var ytExpiresAt = 0;
var watched = null;
var known = [];
var lastTick = Date.now();
var guardEvery = GUARD_MIN;
var guardAt = 0;
var guardBusy = false;
var power = 'on';
var powerAt = 0;
var selfDebug = false;
var wakeAt = 0;
var cleanAt = 0;
var hiddenSince = {};

function configure(opts) {
  if (!opts) return;
  if (opts.homeAppId) homeAppId = String(opts.homeAppId);
  if (typeof opts.launcherEnabled === 'boolean') launcherEnabled = opts.launcherEnabled;
  if (typeof opts.closeHiddenAppMin === 'number') {
    closeAfterMs = Math.max(0, opts.closeHiddenAppMin) * 60000;
  }
  if (typeof opts.log === 'function') logFn = opts.log;
}

function setKnownApps(ids) {
  var list = [];
  if (Object.prototype.toString.call(ids) === '[object Array]') {
    for (var i = 0; i < ids.length; i++) {
      var id = ids[i];
      if (id && id !== homeAppId) list.push(String(id));
    }
  }
  known = list;
}

function tvUptimeS() {
  try {
    var raw = String(fs.readFileSync('/proc/uptime', 'utf8'));
    var v = parseFloat(raw.split(' ')[0]);
    return isNaN(v) ? null : Math.round(v);
  } catch (e) {
    return null;
  }
}

function httpRequest8001(method, pathStr, timeoutMs, cb) {
  var done = false;
  function finish(err, body) {
    if (!done) {
      done = true;
      cb(err, body);
    }
  }
  var req;
  var t = setTimeout(function () {
    if (req) {
      try { req.abort(); } catch (e) {}
    }
    finish(new Error('timeout'), null);
  }, timeoutMs);

  try {
    req = http.request({
      host: '127.0.0.1',
      port: 8001,
      path: pathStr,
      method: method
    }, function (res) {
      var chunks = [];
      res.on('data', function (c) { chunks.push(c); });
      res.on('end', function () {
        clearTimeout(t);
        finish(null, Buffer.concat(chunks).toString('utf8'));
      });
    });
    req.on('error', function (err) {
      clearTimeout(t);
      finish(err, null);
    });
    req.end();
  } catch (e) {
    clearTimeout(t);
    finish(e, null);
  }
}

function appStatus(id, cb) {
  httpRequest8001('GET', '/api/v2/applications/' + encodeURIComponent(id), 2500, function (err, body) {
    if (err || !body) return cb(null);
    try {
      var j = JSON.parse(body);
      cb(j && j.id ? j : null);
    } catch (e) {
      cb(null);
    }
  });
}

function appState(ids, cb) {
  var i = 0;
  function next() {
    if (i >= ids.length) return cb(null);
    appStatus(ids[i++], function (s) {
      if (s) cb(s);
      else next();
    });
  }
  next();
}

function anyVisible(ids, cb) {
  var left = ids.length;
  var found = false;
  if (!left) return cb(false);
  for (var i = 0; i < ids.length; i++) {
    appStatus(ids[i], function (s) {
      if (s && s.visible) found = true;
      left--;
      if (left === 0) cb(found);
    });
  }
}

function launchHome(why, cb) {
  logFn('launchHome: ' + why);
  try {
    if (typeof tizen !== 'undefined' && tizen.application && typeof tizen.application.launch === 'function') {
      tizen.application.launch(
        homeAppId,
        function () { if (cb) cb(true, ''); },
        function (err) {
          var m = err && err.message ? String(err.message) : String(err);
          logFn('launchHome fail: ' + m);
          if (cb) cb(false, m);
        }
      );
      return;
    }
  } catch (e) {
    logFn('launchHome threw: ' + e.message);
    if (cb) cb(false, e.message);
    return;
  }
  if (cb) cb(false, 'tizen.application unavailable');
}

function forcePullHome(why, cb) {
  watched = null;
  wakeAt = 0;
  clearYouTubeLimit();
  launchHome(why || 'hard pull', cb);
}

function goHome(others) {
  if (!launcherEnabled) return;
  appStatus(homeAppId, function (me) {
    if (me && me.visible) return;
    anyVisible(others || [], function (busy) {
      if (busy) return logFn('other app visible, skip goHome');
      launchHome('app exited');
    });
  });
}

function notifyAppLaunched(ids, others) {
  wakeAt = 0;
  if (!launcherEnabled) return;
  var clean = [];
  if (Object.prototype.toString.call(ids) === '[object Array]') {
    for (var i = 0; i < ids.length; i++) {
      if (ids[i]) clean.push(String(ids[i]));
    }
  }
  if (!clean.length) return;
  watched = {
    ids: clean,
    since: Date.now(),
    seenRunning: false,
    hiddenSince: 0,
    goneSince: 0,
    others: (Object.prototype.toString.call(others) === '[object Array]') ? others : known.filter(function (x) { return clean.indexOf(x) === -1; })
  };
  logFn('watching: ' + clean.join(','));
}

function armYouTubeLimit(minutes, onExpire) {
  clearYouTubeLimit();
  var mins = parseFloat(minutes);
  if (isNaN(mins) || mins <= 0) return 0;
  var ms = Math.round(mins * 60000);
  ytExpiresAt = Date.now() + ms;
  logFn('YouTube limit armed: ' + mins + ' min');
  ytTimer = setTimeout(function () {
    ytTimer = null;
    ytExpiresAt = 0;
    watched = null;
    wakeAt = 0;
    launchHome('YouTube limit reached', function (ok, err) {
      if (onExpire) onExpire(ok, err);
    });
  }, ms);
  return ytExpiresAt;
}

function clearYouTubeLimit() {
  if (ytTimer) {
    clearTimeout(ytTimer);
    ytTimer = null;
  }
  ytExpiresAt = 0;
}

function getYouTubeRemainingSec() {
  if (!ytExpiresAt) return 0;
  return Math.max(0, Math.round((ytExpiresAt - Date.now()) / 1000));
}

function powerState(cb) {
  httpRequest8001('GET', '/api/v2/', 1500, function (err, body) {
    if (err || !body) return cb(null);
    try {
      var d = JSON.parse(body).device || {};
      selfDebug = d.developerMode === '1' && (d.developerIP === '127.0.0.1' || d.developerIP === '1.0.0.127');
      cb(d.PowerState || null);
    } catch (e) {
      cb(null);
    }
  });
}

function bringHome(why, tries) {
  if (!launcherEnabled) return;
  var at = Date.now();
  wakeAt = at;
  var list = tries || WAKE_TRIES;
  var until = list[list.length - 1] + 10000;
  var launches = 0;

  function scheduleOne(ms) {
    setTimeout(function () {
      if (!launcherEnabled || power !== 'on' || wakeAt !== at || Date.now() - at > until) return;
      appStatus(homeAppId, function (me) {
        if (wakeAt !== at) return;
        if (!(me && me.visible) && launches < WAKE_LAUNCHES) {
          launches++;
          launchHome(why);
        }
      });
    }, ms);
  }

  for (var i = 0; i < list.length; i++) {
    scheduleOne(list[i]);
  }
}

function checkPower() {
  if (Date.now() - powerAt < POWER_MS) return;
  powerAt = Date.now();
  powerState(function (st) {
    if (!st || st === power) return;
    logFn('power: ' + power + ' -> ' + st);
    var leaving = (power === 'on');
    power = st;
    watched = null;
    if (!launcherEnabled) return;
    if (!leaving) {
      bringHome('TV wake');
    } else {
      appStatus(homeAppId, function (me) {
        if (!me || !me.visible) launchHome('TV standby prep');
      });
    }
  });
}

function guard() {
  if (!launcherEnabled || guardBusy || !known.length || Date.now() - guardAt < guardEvery) return;
  guardAt = Date.now();
  guardBusy = true;
  appStatus(homeAppId, function (me) {
    if (me && me.visible) {
      guardEvery = GUARD_MIN;
      guardBusy = false;
      return;
    }
    var i = 0;
    function next() {
      if (watched) { guardBusy = false; return; }
      if (i >= known.length) {
        guardEvery = Math.min(GUARD_MAX, guardEvery * 2);
        guardBusy = false;
        return;
      }
      var id = known[i++];
      appStatus(id, function (s) {
        if (!s || !s.visible) return next();
        watched = {
          ids: [id],
          since: Date.now(),
          seenRunning: true,
          hiddenSince: 0,
          goneSince: 0,
          others: known.filter(function (x) { return x !== id; })
        };
        guardEvery = GUARD_MIN;
        guardBusy = false;
        logFn('guard watching ' + (s.name || id));
      });
    }
    next();
  });
}

function cleanHiddenApps() {
  if (!closeAfterMs || Date.now() - cleanAt < CLEAN_MS || !known.length) return;
  cleanAt = Date.now();
  var now = Date.now();
  for (var i = 0; i < known.length; i++) {
    (function (id) {
      appStatus(id, function (s) {
        if (!s || !s.running || s.visible) {
          delete hiddenSince[id];
          return;
        }
        if (!hiddenSince[id]) {
          hiddenSince[id] = now;
          return;
        }
        if (now - hiddenSince[id] >= closeAfterMs) {
          delete hiddenSince[id];
          httpRequest8001('DELETE', '/api/v2/applications/' + encodeURIComponent(id), 2500, function () {
            logFn('RAM freed: closed ' + id);
          });
        }
      });
    })(known[i]);
  }
}

function tick() {
  var now = Date.now();
  if (now - lastTick > 3000) {
    if (watched) watched.hiddenSince = 0;
    hiddenSince = {};
    wakeAt = 0;
  }
  lastTick = now;
  checkPower();
  if (power === 'on') cleanHiddenApps();
  if (!launcherEnabled) return;
  if (!watched) return guard();
  if (now - watched.since > GIVE_UP_MS && !watched.seenRunning) {
    watched = null;
    return;
  }
  appState(watched.ids, function (s) {
    if (!watched || !s) return;
    if (s.visible) {
      watched.seenRunning = true;
      watched.hiddenSince = 0;
      watched.goneSince = 0;
      return;
    }
    if (s.running && !watched.seenRunning) return;
    var others = watched.others;
    if (!s.running && watched.seenRunning) {
      if (selfDebug && watched.ids.some(function (id) { return RESTARTS.test(id); })) {
        if (!watched.goneSince) { watched.goneSince = Date.now(); return; }
        if (Date.now() - watched.goneSince < RESTART_MS) return;
      }
      watched = null;
      return goHome(others);
    }
    if (s.running && watched.seenRunning) {
      if (!watched.hiddenSince) watched.hiddenSince = Date.now();
      else if (Date.now() - watched.hiddenSince >= HIDDEN_MS) {
        watched = null;
        goHome(others);
      }
    }
  });
}

function start(startedByBoot) {
  if (timer) return;
  var up = tvUptimeS();
  if (startedByBoot && launcherEnabled && up !== null && up < BOOT_S) {
    bringHome('TV cold boot', BOOT_TRIES);
  }
  timer = setInterval(tick, POLL_MS);
}

function stop() {
  clearYouTubeLimit();
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}

function getStatus() {
  return {
    launcherEnabled: launcherEnabled,
    power: power,
    watching: watched ? watched.ids : null,
    knownCount: known.length,
    closeAfterMin: closeAfterMs / 60000,
    youtubeRemainingSec: getYouTubeRemainingSec()
  };
}

module.exports = {
  configure: configure,
  setKnownApps: setKnownApps,
  notifyAppLaunched: notifyAppLaunched,
  armYouTubeLimit: armYouTubeLimit,
  clearYouTubeLimit: clearYouTubeLimit,
  getYouTubeRemainingSec: getYouTubeRemainingSec,
  forcePullHome: forcePullHome,
  start: start,
  stop: stop,
  getStatus: getStatus,
  tvUptimeS: tvUptimeS
};
