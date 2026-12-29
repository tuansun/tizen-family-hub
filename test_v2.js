#!/usr/bin/env node
/* End-to-end automated verification for Trạm Gia Đình v2.3.0 */
var http = require('http');
var https = require('https');
var spawn = require('child_process').spawn;
var path = require('path');
var fs = require('fs');
var os = require('os');

var PORT = 18859;
var tmpDir = path.join(os.tmpdir(), 'fh_v230_test_' + Date.now());
var svcPath = path.resolve(__dirname, 'app/service/service.js');
var caRoots = require('./app/service/ca_roots.js');
var ai = require('./app/service/ai.js');
var lunar = require('./app/js/lunar.js');
var avatar = require('./app/js/rabbit.js');

function req(method, urlPath, headers, bodyObj, cb) {
  var payload = bodyObj ? JSON.stringify(bodyObj) : null;
  var hdrs = Object.assign({}, headers || {});
  if (payload) {
    hdrs['Content-Type'] = 'application/json';
    hdrs['Content-Length'] = Buffer.byteLength(payload);
  }
  var r = http.request({ hostname: '127.0.0.1', port: PORT, path: urlPath, method: method, headers: hdrs }, function (res) {
    var chunks = [];
    res.on('data', function (c) { chunks.push(c); });
    res.on('end', function () { cb(null, res.statusCode, res.headers, Buffer.concat(chunks)); });
  });
  r.on('error', function (err) { cb(err); });
  if (payload) r.write(payload);
  r.end();
}

function assert(cond, msg) {
  if (!cond) throw new Error('ASSERT FAIL: ' + msg);
  console.log('PASS:', msg);
}

// 1. Unit checks: LunarVN, 3 SVG avatars
var lu = lunar.convertSolar2Lunar(29, 12, 2026, 7);
assert(lu && lu.day > 0 && lu.month > 0 && !!lu.canChiYear, 'LunarVN convertSolar2Lunar works');
var mockEl = { innerHTML: '' };
avatar.render(mockEl, 'happy', true, 'rabbit');
var svgRabbit = mockEl.innerHTML;
avatar.render(mockEl, 'story', true, 'owl');
var svgOwl = mockEl.innerHTML;
avatar.render(mockEl, 'playful', true, 'robot');
var svgRobot = mockEl.innerHTML;
assert(svgRabbit.indexOf('char-rabbit') !== -1 && svgOwl.indexOf('char-owl') !== -1 && svgRobot.indexOf('char-robot') !== -1, 'rabbit.js renders distinct SVGs for rabbit, owl, robot');

// 2. Unit check: app.js chime WAV + audioSeq + 3-min timer + no AudioContext + speechSynthesis fallback
var appJs = fs.readFileSync(path.resolve(__dirname, 'app/js/app.js'), 'utf8');
assert(
  appJs.indexOf('/api/chime.wav') !== -1 &&
  appJs.indexOf('audioSeq') !== -1 &&
  appJs.indexOf('BUTLER_IDLE_MS = 3 * 60 * 1000') !== -1 &&
  appJs.indexOf('AudioContext') === -1 &&
  appJs.indexOf('speechSynthesis') !== -1,
  'app.js uses /api/chime.wav, audioSeq, 3-min timer, speechSynthesis fallback, no AudioContext'
);

// 3. Unit check: ensureWavBuffer repairs 0xFFFFFFFF / 0 chunk sizes & wraps raw PCM
var fakeWav = Buffer.alloc(100);
fakeWav.write('RIFF', 0, 4, 'ascii');
fakeWav.writeUInt32LE(0xFFFFFFFF, 4);
fakeWav.write('WAVE', 8, 4, 'ascii');
fakeWav.write('fmt ', 12, 4, 'ascii');
fakeWav.writeUInt32LE(16, 16);
fakeWav.writeUInt16LE(1, 20);
fakeWav.writeUInt16LE(1, 22);
fakeWav.writeUInt32LE(24000, 24);
fakeWav.writeUInt32LE(48000, 28);
fakeWav.writeUInt16LE(2, 32);
fakeWav.writeUInt16LE(16, 34);
fakeWav.write('data', 36, 4, 'ascii');
fakeWav.writeUInt32LE(0, 40);
var repaired = ai.ensureWavBuffer(fakeWav);
assert(repaired.readUInt32LE(4) === 92 && repaired.readUInt32LE(40) === 56, 'ensureWavBuffer repairs 0xFFFFFFFF RIFF and 0 data sizes');
var wrapped = ai.ensureWavBuffer(Buffer.alloc(300));
assert(wrapped.toString('ascii', 0, 4) === 'RIFF' && wrapped.readUInt32LE(4) === 336 && wrapped.readUInt32LE(40) === 300, 'ensureWavBuffer wraps raw PCM with 44-byte RIFF header');

// 4. Unit check: buildSpokenTextWithChoices has no < or >
var spoken = ai.buildSpokenTextWithChoices({
  speech: 'Xin chào <short pause> bé Lavi **vui**!',
  left: { icon: '📖', label: 'Kể chuyện' },
  right: { icon: '🌤️', label: 'Thời tiết' }
}, { childName: 'Lavi', readChoicesAloud: true });
assert(spoken.indexOf('<') === -1 && spoken.indexOf('>') === -1 && spoken.indexOf('short pause') === -1 && spoken.indexOf('nút TRÁI') !== -1, 'buildSpokenTextWithChoices strips broken tags & emojis safely');

// 5. Unit check: v2.3.0 parseRetryMs, buildFallbackOrder, cooldown tracker, splitTextForGtts
var r8 = ai.parseRetryMs('Rate limit exceeded for model gemini-3.8-flash-lite-tts (limit: 10 requests per day on Free Tier). Please retry in 8h29m40s');
assert(r8 === (8 * 3600 + 29 * 60 + 40) * 1000, 'parseRetryMs parses 8h29m40s accurately');
var r45 = ai.parseRetryMs('Please retry in 45s');
assert(r45 === 45000, 'parseRetryMs parses 45s accurately');

var order = ai.buildFallbackOrder('gemini-3.5-flash-lite', ai.BRAIN_FALLBACK_ORDER);
assert(
  order[0] === 'gemini-3.5-flash-lite' &&
  order[1] === 'gemini-3.1-flash-lite' &&
  order[2] === 'gemma-4-31b-it' &&
  order[3] === 'gemma-4-26b-a4b-it' &&
  order.length === ai.BRAIN_FALLBACK_ORDER.length,
  'buildFallbackOrder cascades down to lower-tier models before wrapping'
);

ai.resetCooldowns();
assert(!ai.isCooledDown('gemini-3.8-flash-lite-tts'), 'cooldown clear before marking');
ai.markCooldown('gemini-3.8-flash-lite-tts', 429, 'limit per day. Please retry in 8h29m40s');
assert(ai.isCooledDown('gemini-3.8-flash-lite-tts'), 'markCooldown activates cooldown');
assert(!!ai.getDiagnostics().cooldowns['gemini-3.8-flash-lite-tts'], 'diagnostics.cooldowns exposes remaining time');
ai.resetCooldowns();
assert(!ai.isCooledDown('gemini-3.8-flash-lite-tts'), 'resetCooldowns clears active cooldowns');

var longStory = 'Ngày xửa ngày xưa trong khu rừng xanh mướt có một chú Thỏ Bông rất thích khám phá vũ trụ. Một buổi tối trời đầy sao lấp lánh, chú mang chiếc kính thiên văn nhỏ lên đỉnh đồi cao ngắm nhìn Mặt Trăng tròn vành vạnh. Bỗng nhiên bạn Cú Mèo bay xuống đậu trên cành thông kế bên và kể rằng trên Sao Kim một ngày còn dài hơn cả một năm quay quanh Mặt Trời! Chú Thỏ Bông tròn xoe mắt ngạc nhiên rồi rủ cả đàn đom đóm cùng vẽ bản đồ các hành tinh sáng rực trên thảm cỏ xanh trước khi vui vẻ trở về nhà ngủ ngoan.';
var parts = ai.splitTextForGtts(longStory, 170);
assert(parts.length >= 3 && parts.every(function (p) { return p.length > 0 && p.length <= 170; }), 'splitTextForGtts chunks 400+ char story into <=170 char segments');
assert(parts.join(' ').replace(/\s+/g, ' ').trim() === longStory.replace(/\s+/g, ' ').trim(), 'splitTextForGtts preserves full story text');

// 6. Seed legacy v2.0.0 store.json to verify auto-migration on startup (NO Gemini API key set!)
fs.mkdirSync(tmpDir, { recursive: true });
fs.writeFileSync(path.join(tmpDir, 'store.json'), JSON.stringify({
  settings: {
    agentCharacter: 'rabbit',
    butlerPersona: 'Bác Thỏ Quản Gia ấm áp, hóm hỉnh, thông thái; xưng Bác Thỏ, gọi bé Lavi, Mẹ và Bố; nói ngắn gọn tự nhiên, vui tươi.'
  }
}, null, 2), 'utf8');

var env = Object.assign({}, process.env, { FAMILYHUB_PORT: String(PORT), FAMILYHUB_DATA_DIR: tmpDir });
var child = spawn(process.execPath, [svcPath], { env: env, stdio: ['ignore', 'pipe', 'pipe'] });
var stderr = '';
child.stderr.on('data', function (d) { stderr += String(d); });

function cleanup(code) {
  try { child.kill('SIGTERM'); } catch (e) {}
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e) {}
  process.exit(code);
}

setTimeout(function () {
  req('GET', '/status', {}, null, function (e1, c1, h1, b1) {
    try {
      var st = JSON.parse(b1.toString('utf8'));
      assert(!e1 && c1 === 200 && st.version === '2.3.0' && st.pkgId === 'FmHubV2001', 'service version 2.3.0 & pkgId FmHubV2001');
    } catch (ex) { console.error(ex.message, stderr); return cleanup(1); }

    req('GET', '/api/chime.wav', {}, null, function (ec, cc, hc, bc) {
      try {
        assert(!ec && cc === 200 && bc.toString('ascii', 0, 4) === 'RIFF' && bc.readUInt32LE(4) === bc.length - 8 && bc.readUInt32LE(24) === 44100, 'GET /api/chime.wav returns valid 44.1kHz RIFF WAV');
      } catch (ex) { console.error(ex.message); return cleanup(1); }

      req('GET', '/api/chime.wav', { Range: 'bytes=0-43' }, null, function (er, cr, hr, br) {
        try {
          assert(!er && cr === 206 && br.length === 44, 'GET /api/chime.wav supports HTTP 206 Range');
        } catch (ex) { console.error(ex.message); return cleanup(1); }

        req('GET', '/', {}, null, function (e2, c2, h2, b2) {
          try {
            var html = b2.toString('utf8');
            assert(!e2 && c2 === 200 && html.indexOf('editSchedule') !== -1 && html.indexOf('toggleSchedule') !== -1, 'setup.html has editSchedule and toggleSchedule');
            assert(html.indexOf('chkAutoFallback') !== -1 && html.indexOf('ttsModel') !== -1 && html.indexOf('gemma-4-31b-it') !== -1 && html.indexOf('reset_cooldowns') !== -1, 'setup.html has chkAutoFallback, ttsModel, gemma-4-31b-it, reset_cooldowns');
            assert(html.indexOf('char-rabbit') !== -1 && html.indexOf('char-owl') !== -1 && html.indexOf('char-robot') !== -1, 'setup.html has 3 character cards');
          } catch (ex) { console.error(ex.message); return cleanup(1); }

          req('GET', '/api/tv/poll', {}, null, function (e3, c3, h3, b3) {
            var p = JSON.parse(b3.toString('utf8'));
            var pin = p.pin;
            try {
              assert(p.store.settings.butlerPersona.indexOf('nói ngắn gọn') === -1 && p.store.settings.autoFallbackModels === true, 'legacy v2.0.0 persona migrated & autoFallbackModels defaults true');
            } catch (ex) { console.error(ex.message); return cleanup(1); }

            // Switch rabbit -> owl -> robot
            req('POST', '/api/phone/settings', { 'X-PIN': pin }, {
              agentCharacter: 'owl',
              butlerPersona: 'Bác Thỏ Quản Gia ấm áp; nói ngắn gọn tự nhiên, vui tươi.'
            }, function (e5, c5, h5, b5) {
              try {
                var r5 = JSON.parse(b5.toString('utf8'));
                assert(!e5 && c5 === 200 && r5.store.settings.agentCharacter === 'owl' && r5.store.settings.butlerPersona.indexOf('Cô Cú Mèo') !== -1 && r5.store.settings.butlerPersona.indexOf('Bác Thỏ') === -1, 'switch rabbit->owl auto-replaces legacy Bác Thỏ persona');
              } catch (ex) { console.error(ex.message); return cleanup(1); }

              req('POST', '/api/phone/settings', { 'X-PIN': pin }, { agentCharacter: 'robot' }, function (e6, c6, h6, b6) {
                try {
                  var r6 = JSON.parse(b6.toString('utf8'));
                  assert(!e6 && c6 === 200 && r6.store.settings.butlerPersona.indexOf('Robot Bông') !== -1, 'switch owl->robot auto-updates persona to Robot Bông');
                } catch (ex) { console.error(ex.message); return cleanup(1); }

                // Test reset_cooldowns command
                req('POST', '/api/phone/command', { 'X-PIN': pin }, { cmd: 'reset_cooldowns' }, function (erc, crc) {
                  assert(!erc && crc === 200, 'POST /api/phone/command reset_cooldowns returns 200');

                  // Live gtts_free fallback test via test_voice (NO Gemini key set!)
                  req('POST', '/api/phone/command', { 'X-PIN': pin }, { cmd: 'test_voice' }, function (e7, c7, h7, b7) {
                    var r7 = JSON.parse(b7.toString('utf8'));
                    try {
                      assert(!e7 && c7 === 200 && r7.message.indexOf('Robot Bông') !== -1, 'test_voice responds with active character name');
                    } catch (ex) { console.error(ex.message); return cleanup(1); }

                    var tries = 0;
                    function waitForEvent() {
                      tries++;
                      req('GET', '/api/tv/poll', {}, null, function (e8, c8, h8, b8) {
                        var p2 = JSON.parse(b8.toString('utf8'));
                        var ev = (p2.events || []).filter(function (x) { return x.type === 'butler_speak'; })[0];
                        if (!ev && tries < 25) return setTimeout(waitForEvent, 400);
                        try {
                          assert(ev && ev.speech.indexOf('Chú Robot Bông') !== -1, 'test_voice queues butler_speak for Chú Robot Bông');
                          assert(ev.ttsEngine === 'gtts_free' && /\.mp3$/.test(ev.audioUrl || ''), 'gtts_free fallback generates cached .mp3 audioUrl');
                          assert(p2.store.quota.freeTtsHits >= 1, 'quota.freeTtsHits incremented on gtts_free synthesis');
                        } catch (ex) { console.error(ex.message, ev); return cleanup(1); }

                        var mp3Path = ev.audioUrl.replace(/^http:\/\/127\.0\.0\.1:\d+/, '');
                        req('GET', mp3Path, {}, null, function (em, cm, hm, bm) {
                          try {
                            assert(!em && cm === 200 && String(hm['content-type'] || '').indexOf('audio/mpeg') !== -1 && bm.length > 500, 'GET /api/audio/<hash>.mp3 returns 200 audio/mpeg');
                          } catch (ex) { console.error(ex.message); return cleanup(1); }

                          req('GET', mp3Path, { Range: 'bytes=0-127' }, null, function (emr, cmr, hmr, bmr) {
                            try {
                              assert(!emr && cmr === 206 && bmr.length === 128, 'GET /api/audio/<hash>.mp3 supports HTTP 206 Range');
                            } catch (ex) { console.error(ex.message); return cleanup(1); }

                            req('POST', '/api/tv/audio-status', {}, { ok: false, engine: 'html5', error: 'NotSupportedError' }, function (e9, c9) {
                              assert(!e9 && c9 === 200, 'POST /api/tv/audio-status succeeds');
                              req('GET', '/api/phone/state', { 'X-PIN': pin }, null, function (e10, c10, h10, b10) {
                                try {
                                  var ps = JSON.parse(b10.toString('utf8'));
                                  assert(!e10 && c10 === 200 && ps.diagnostics && ps.diagnostics.tvAudio && ps.diagnostics.tvAudio.error === 'NotSupportedError', 'diagnostics.tvAudio persisted in /api/phone/state');
                                } catch (ex) { console.error(ex.message); return cleanup(1); }

                                var tr = https.get({ hostname: 'api.tavily.com', port: 443, path: '/', ca: caRoots.EXTRA_CAS }, function (res) {
                                  res.resume();
                                  console.log('PASS: api.tavily.com TLS handshake OK (HTTP ' + res.statusCode + ')');
                                  console.log('ALL TRAM GIA DINH v2.3.0 TESTS PASSED');
                                  cleanup(0);
                                });
                                tr.on('error', function (terr) {
                                  console.error('ASSERT FAIL: Tavily TLS failed:', terr.message);
                                  cleanup(1);
                                });
                              });
                            });
                          });
                        });
                      });
                    }
                    setTimeout(waitForEvent, 500);
                  });
                });
              });
            });
          });
        });
      });
    });
  });
}, 800);
