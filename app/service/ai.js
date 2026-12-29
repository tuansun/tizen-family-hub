/*
 * Trạm Gia Đình v2.2.0 - 3 Selectable Characters (rabbit, owl, robot) + Gemini AI + TTS + Tavily
 * Pure ES5, Node.js v4.4.3 safe.
 */
var https = require('https');
var store = require('./store');
var caRoots = null;
try { caRoots = require('./ca_roots'); } catch (e) { caRoots = { EXTRA_CAS: [] }; }

var GEMINI_HOST = 'generativelanguage.googleapis.com';
var GEMINI_PATH = '/v1beta/interactions';
var TAVILY_HOST = 'api.tavily.com';
var TAVILY_PATH = '/search';

var CHARACTERS = {
  rabbit: {
    id: 'rabbit',
    fullName: 'Bác Thỏ Quản Gia',
    shortName: 'Bác Thỏ',
    voiceStyle: 'warm, cheerful, witty Vietnamese elder rabbit butler',
    defaultPersona: 'Bác Thỏ Quản Gia ấm áp, hóm hỉnh, thông thái; xưng Bác Thỏ, gọi bé Lavi, Mẹ và Bố; nói tự nhiên, vui tươi.'
  },
  owl: {
    id: 'owl',
    fullName: 'Cô Cú Mèo Thông Thái',
    shortName: 'Cô Cú Mèo',
    voiceStyle: 'gentle, warm, articulate Vietnamese storytelling owl teacher',
    defaultPersona: 'Cô Cú Mèo Thông Thái dịu dàng, uyên bác, rất giỏi giải thích vì sao và kể chuyện khoa học thiên nhiên; xưng Cô Cú Mèo, gọi bé Lavi, Mẹ và Bố.'
  },
  robot: {
    id: 'robot',
    fullName: 'Chú Robot Bông',
    shortName: 'Robot Bông',
    voiceStyle: 'playful, upbeat, friendly Vietnamese cartoon robot buddy',
    defaultPersona: 'Chú Robot Bông vui nhộn, tếu táo, mê khám phá vũ trụ và khoa học vui; xưng Chú Robot Bông hoặc Robot Bông, gọi bé Lavi, Mẹ và Bố.'
  }
};

function getCharacter(id) {
  return CHARACTERS[id] || CHARACTERS.rabbit;
}

var BUTLER_SCHEMA = {
  type: 'object',
  properties: {
    mood: {
      type: 'string',
      enum: ['happy', 'playful', 'story', 'remind', 'thinking', 'sleepy']
    },
    speech: { type: 'string' },
    style: { type: 'string' },
    story_title: { type: 'string' },
    story_summary: { type: 'string' },
    action: {
      type: 'string',
      enum: ['none', 'timer_5', 'timer_10', 'timer_20', 'open_launcher', 'eco_sleep', 'snooze_5']
    },
    need_search: { type: 'boolean' },
    search_query: { type: 'string' },
    left: {
      type: 'object',
      properties: {
        icon: { type: 'string' },
        label: { type: 'string' }
      },
      required: ['icon', 'label']
    },
    right: {
      type: 'object',
      properties: {
        icon: { type: 'string' },
        label: { type: 'string' }
      },
      required: ['icon', 'label']
    }
  },
  required: ['mood', 'speech', 'style', 'story_title', 'story_summary', 'action', 'need_search', 'search_query', 'left', 'right']
};

function httpsPostJson(hostname, reqPath, headersMap, payloadObj, extraCa, timeoutMs, cb) {
  var bodyStr = JSON.stringify(payloadObj);
  var done = false;
  function finish(err, code, jsonObj) {
    if (!done) {
      done = true;
      cb(err, code, jsonObj);
    }
  }

  var hdrs = {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(bodyStr, 'utf8')
  };
  if (headersMap) {
    var hk = Object.keys(headersMap);
    for (var i = 0; i < hk.length; i++) hdrs[hk[i]] = headersMap[hk[i]];
  }

  var opts = {
    hostname: hostname,
    port: 443,
    path: reqPath,
    method: 'POST',
    headers: hdrs
  };
  if (extraCa && extraCa.length) {
    opts.ca = extraCa;
  }

  var req;
  var timer = setTimeout(function () {
    if (req) {
      try { req.abort(); } catch (e) {}
    }
    finish(new Error('Kết nối quá thời gian chờ (' + Math.round((timeoutMs || 30000) / 1000) + 's)'), 0, null);
  }, timeoutMs || 30000);

  try {
    req = https.request(opts, function (res) {
      var chunks = [];
      res.on('data', function (c) { chunks.push(c); });
      res.on('end', function () {
        clearTimeout(timer);
        var raw = Buffer.concat(chunks).toString('utf8');
        var json = null;
        try {
          json = raw ? JSON.parse(raw) : {};
        } catch (pe) {
          return finish(new Error('Phản hồi không phải JSON (HTTP ' + res.statusCode + ')'), res.statusCode, null);
        }
        if (res.statusCode >= 400) {
          var em = (json && json.error && json.error.message) ? json.error.message : ('HTTP ' + res.statusCode);
          return finish(new Error(em), res.statusCode, json);
        }
        finish(null, res.statusCode, json);
      });
    });
    req.on('error', function (err) {
      clearTimeout(timer);
      finish(err, 0, null);
    });
    req.write(bodyStr);
    req.end();
  } catch (e) {
    clearTimeout(timer);
    finish(e, 0, null);
  }
}

var BRAIN_FALLBACK_ORDER = [
  'gemini-helium',
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemma-4-31b-it',
  'gemma-4-26b-a4b-it'
];
var TTS_FALLBACK_ORDER = [
  'gemini-3.8-flash-lite-tts',
  'gemini-3.8-flash-tts'
];
var GTTS_HOST = 'translate.google.com';
var modelCooldowns = {};

var diagnostics = {
  lastBrain: '',
  lastTts: ''
};

function parseRetryMs(errMsg, isDaily) {
  var s = String(errMsg || '');
  var m = /retry\s+in\s+(?:(\d+)h)?(?:(\d+)m)?(\d+(?:\.\d+)?)?s/i.exec(s);
  var ms = 0;
  if (m && (m[1] || m[2] || m[3])) {
    ms += (parseInt(m[1] || '0', 10) * 3600000);
    ms += (parseInt(m[2] || '0', 10) * 60000);
    ms += Math.round(parseFloat(m[3] || '0') * 1000);
  }
  var dailyHint = !!isDaily || /per\s+day|daily|rpd/i.test(s) || ms >= 30 * 60 * 1000;
  if (dailyHint) {
    if (!ms || ms < 60000) ms = 6 * 3600 * 1000;
    if (ms > 12 * 3600 * 1000) ms = 12 * 3600 * 1000;
    return ms;
  }
  if (!ms || ms < 5000) ms = 65000;
  if (ms > 30 * 60 * 1000) ms = 30 * 60 * 1000;
  return ms;
}

function isRateLimitOrTransient(code, errMsg) {
  if (code === 429 || code === 500 || code === 502 || code === 503 || code === 504) return true;
  return /rate\s*limit|quota|resource_exhausted|overloaded|too\s+many\s+requests/i.test(String(errMsg || ''));
}

function isAuthError(code, errMsg) {
  if (code === 401 || code === 403) return true;
  return /api\s*key\s*not\s*valid|invalid\s*api\s*key|permission\s*denied/i.test(String(errMsg || ''));
}

function markCooldown(model, code, errMsg) {
  if (!model) return 0;
  var dur = parseRetryMs(errMsg, /per\s+day|daily|rpd/i.test(String(errMsg || '')));
  modelCooldowns[model] = Date.now() + dur;
  return dur;
}

function isCooledDown(model) {
  var until = modelCooldowns[model] || 0;
  if (!until) return false;
  if (Date.now() >= until) {
    delete modelCooldowns[model];
    return false;
  }
  return true;
}

function formatRemaining(ms) {
  var sec = Math.max(0, Math.round(ms / 1000));
  if (sec >= 3600) {
    var h = Math.floor(sec / 3600);
    var m = Math.floor((sec % 3600) / 60);
    return h + 'g' + (m > 0 ? m + 'p' : '');
  }
  if (sec >= 60) {
    var mm = Math.floor(sec / 60);
    var ss = sec % 60;
    return mm + 'p' + (ss > 0 ? ss + 's' : '');
  }
  return sec + 's';
}

function getActiveCooldowns() {
  var out = {};
  var now = Date.now();
  var keys = Object.keys(modelCooldowns);
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    if (modelCooldowns[k] > now) {
      out[k] = formatRemaining(modelCooldowns[k] - now);
    } else {
      delete modelCooldowns[k];
    }
  }
  return out;
}

function resetCooldowns() {
  modelCooldowns = {};
}

function buildFallbackOrder(primary, pool) {
  var p = primary || (pool && pool[0]) || '';
  var out = [];
  if (p) out.push(p);
  if (!pool || !pool.length) return out;
  var idx = pool.indexOf(p);
  var i;
  if (idx >= 0) {
    for (i = idx + 1; i < pool.length; i++) {
      if (out.indexOf(pool[i]) === -1) out.push(pool[i]);
    }
    for (i = idx - 1; i >= 0; i--) {
      if (out.indexOf(pool[i]) === -1) out.push(pool[i]);
    }
  } else {
    for (i = 0; i < pool.length; i++) {
      if (out.indexOf(pool[i]) === -1) out.push(pool[i]);
    }
  }
  return out;
}

function extractJsonFromText(txt) {
  var s = String(txt || '');
  s = s.replace(/<\|channel>thought[\s\S]*?<channel\|>/gi, '');
  s = s.replace(/^\s*```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '').trim();
  var start = s.indexOf('{');
  var end = s.lastIndexOf('}');
  if (start >= 0 && end > start) {
    s = s.slice(start, end + 1);
  }
  return s;
}

function splitTextForGtts(text, maxLen) {
  var lim = maxLen || 170;
  var clean = cleanTextForSpeech(text);
  if (!clean) return [];
  var out = [];
  var rest = clean;
  while (rest.length > 0 && out.length < 12) {
    if (rest.length <= lim) {
      out.push(rest);
      break;
    }
    var slice = rest.slice(0, lim);
    var cut = -1;
    var pIdx;
    var punct = ['. ', '! ', '? ', '… ', '; '];
    for (pIdx = 0; pIdx < punct.length; pIdx++) {
      var pos = slice.lastIndexOf(punct[pIdx]);
      if (pos > cut && pos >= 40) cut = pos + 1;
    }
    if (cut < 0) {
      var cPos = slice.lastIndexOf(', ');
      if (cPos >= 40) cut = cPos + 1;
    }
    if (cut < 0) {
      var sPos = slice.lastIndexOf(' ');
      if (sPos >= 20) cut = sPos;
    }
    if (cut < 0) cut = lim;
    var part = rest.slice(0, cut).trim();
    if (part) out.push(part);
    rest = rest.slice(cut).trim();
  }
  return out;
}

function stripLeadingId3(buf) {
  if (!buf || buf.length < 10) return buf;
  if (buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) {
    var tagSize = ((buf[6] & 0x7f) << 21) | ((buf[7] & 0x7f) << 14) | ((buf[8] & 0x7f) << 7) | (buf[9] & 0x7f);
    var skip = 10 + tagSize;
    if (skip > 0 && skip < buf.length) {
      return buf.slice(skip);
    }
  }
  return buf;
}

function httpsGetBuffer(hostname, reqPath, headersMap, extraCa, timeoutMs, cb) {
  var done = false;
  function finish(err, code, buf) {
    if (!done) {
      done = true;
      cb(err, code, buf);
    }
  }
  var opts = {
    hostname: hostname,
    port: 443,
    path: reqPath,
    method: 'GET',
    headers: headersMap || {}
  };
  if (extraCa && extraCa.length) opts.ca = extraCa;
  var req;
  var timer = setTimeout(function () {
    if (req) {
      try { req.abort(); } catch (e) {}
    }
    finish(new Error('HTTP GET timeout'), 0, null);
  }, timeoutMs || 12000);
  try {
    req = https.request(opts, function (res) {
      var chunks = [];
      res.on('data', function (c) { chunks.push(c); });
      res.on('end', function () {
        clearTimeout(timer);
        var buf = Buffer.concat(chunks);
        if (res.statusCode >= 400) {
          return finish(new Error('HTTP ' + res.statusCode), res.statusCode, buf);
        }
        finish(null, res.statusCode, buf);
      });
    });
    req.on('error', function (err) {
      clearTimeout(timer);
      finish(err, 0, null);
    });
    req.end();
  } catch (e) {
    clearTimeout(timer);
    finish(e, 0, null);
  }
}

function synthesizeFreeGtts(cleanText, cb) {
  var chunks = splitTextForGtts(cleanText, 170);
  if (!chunks.length) return cb(new Error('Nội dung rỗng'), null);
  var cas = (caRoots && caRoots.EXTRA_CAS && caRoots.EXTRA_CAS.length) ? caRoots.EXTRA_CAS : null;
  var buffers = [];
  var idx = 0;

  function fetchOne(textPart, tryExtraCa, doneOne) {
    var reqPath = '/translate_tts?ie=UTF-8&tl=vi&client=tw-ob&q=' + encodeURIComponent(textPart);
    var hdrs = { 'User-Agent': 'Mozilla/5.0' };
    httpsGetBuffer(GTTS_HOST, reqPath, hdrs, tryExtraCa ? cas : null, 12000, function (err, code, buf) {
      if (err && !tryExtraCa && cas && String(err.message || '').indexOf('CERT') !== -1) {
        return fetchOne(textPart, true, doneOne);
      }
      if (err) return doneOne(err, null);
      if (!buf || buf.length < 200) return doneOne(new Error('gtts_free trả file quá nhỏ'), null);
      doneOne(null, buf);
    });
  }

  function next() {
    if (idx >= chunks.length) {
      var merged = Buffer.concat(buffers);
      if (!merged || merged.length < 200) return cb(new Error('gtts_free MP3 rỗng'), null);
      return cb(null, merged);
    }
    var part = chunks[idx];
    var isFirst = (idx === 0);
    idx++;
    fetchOne(part, false, function (err, buf) {
      if (err) return cb(err, null);
      buffers.push(isFirst ? buf : stripLeadingId3(buf));
      if (idx < chunks.length) setTimeout(next, 80);
      else next();
    });
  }
  next();
}

function getDiagnostics() {
  return {
    lastBrain: diagnostics.lastBrain,
    lastTts: diagnostics.lastTts,
    cooldowns: getActiveCooldowns()
  };
}

function cleanTextForSpeech(str) {
  return String(str || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[*#_`~<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripEmojiAndSymbols(str) {
  return String(str || '')
    .replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, ' ')
    .replace(/[\u2600-\u27BF\uFE0F]/g, ' ')
    .replace(/[*#_`~<>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function ensureWavBuffer(rawBuf) {
  if (rawBuf.length >= 44 && rawBuf.toString('ascii', 0, 4) === 'RIFF') {
    var out = new Buffer(rawBuf.length);
    rawBuf.copy(out);
    var riffSize = out.readUInt32LE(4);
    var expectedRiff = out.length - 8;
    if (riffSize === 0 || riffSize === 0xFFFFFFFF || riffSize !== expectedRiff) {
      out.writeUInt32LE(expectedRiff, 4);
    }
    var offset = 12;
    while (offset + 8 <= out.length) {
      var chunkId = out.toString('ascii', offset, offset + 4);
      var chunkSize = out.readUInt32LE(offset + 4);
      if (chunkId === 'data') {
        var availData = out.length - (offset + 8);
        if (chunkSize === 0 || chunkSize === 0xFFFFFFFF || chunkSize > availData) {
          out.writeUInt32LE(availData, offset + 4);
        }
        break;
      }
      if (chunkSize === 0xFFFFFFFF || offset + 8 + chunkSize > out.length) {
        break;
      }
      offset += 8 + chunkSize + (chunkSize % 2);
    }
    return out;
  }
  var sampleRate = 24000;
  var numChannels = 1;
  var bitsPerSample = 16;
  var byteRate = sampleRate * numChannels * (bitsPerSample / 8);
  var blockAlign = numChannels * (bitsPerSample / 8);
  var header = new Buffer(44);
  header.fill(0);
  header.write('RIFF', 0, 4, 'ascii');
  header.writeUInt32LE(36 + rawBuf.length, 4);
  header.write('WAVE', 8, 4, 'ascii');
  header.write('fmt ', 12, 4, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36, 4, 'ascii');
  header.writeUInt32LE(rawBuf.length, 40);
  return Buffer.concat([header, rawBuf]);
}

function extractInteractionText(json) {
  if (!json) return '';
  if (typeof json.output_text === 'string' && json.output_text) return json.output_text;
  var i, j, step, item, out = '';
  if (json.steps && json.steps.length) {
    for (i = json.steps.length - 1; i >= 0; i--) {
      step = json.steps[i];
      if (step && step.type === 'model_output' && step.content && step.content.length) {
        for (j = 0; j < step.content.length; j++) {
          item = step.content[j];
          if (item && item.type === 'text' && item.text) out += item.text;
        }
        if (out) return out;
      }
    }
  }
  if (json.outputs && json.outputs.length) {
    for (i = json.outputs.length - 1; i >= 0; i--) {
      if (json.outputs[i] && json.outputs[i].text) return json.outputs[i].text;
    }
  }
  return '';
}

function extractInteractionAudioBase64(json) {
  if (!json) return '';
  if (json.output_audio && json.output_audio.data) return json.output_audio.data;
  var i, j, step, item;
  if (json.steps && json.steps.length) {
    for (i = json.steps.length - 1; i >= 0; i--) {
      step = json.steps[i];
      if (step && step.type === 'model_output' && step.content && step.content.length) {
        for (j = step.content.length - 1; j >= 0; j--) {
          item = step.content[j];
          if (item && item.type === 'audio' && item.data) return item.data;
        }
      }
    }
  }
  if (json.outputs && json.outputs.length) {
    for (i = json.outputs.length - 1; i >= 0; i--) {
      item = json.outputs[i];
      if (item && item.type === 'audio' && item.data) return item.data;
    }
  }
  return '';
}

function normalizeTavilyResults(json) {
  var list = (json && json.results) ? json.results : [];
  var out = [];
  for (var i = 0; i < Math.min(3, list.length); i++) {
    out.push({
      title: String(list[i].title || '').slice(0, 120),
      content: String(list[i].content || '').replace(/\s+/g, ' ').slice(0, 260)
    });
  }
  return out;
}

function tavilySearch(query, settings, cb) {
  var q = String(query || '').trim();
  if (!q) return cb(null, { results: [], cached: false });

  var cached = store.getCachedSearch(q);
  if (cached) {
    store.addQuota('tavilyCacheHits');
    return cb(null, { results: cached, cached: true });
  }

  var apiKey = settings && settings.tavilyApiKey ? settings.tavilyApiKey : '';
  if (!apiKey) {
    return cb(new Error('Chưa nhập Tavily API Key'), null);
  }
  if (!store.canUseQuota('tavily')) {
    return cb(new Error('Đã chạm trần Tavily hôm nay'), null);
  }

  var payload = {
    api_key: apiKey,
    query: q,
    search_depth: 'basic',
    max_results: 3,
    include_answer: false
  };
  var cas = (caRoots && caRoots.EXTRA_CAS && caRoots.EXTRA_CAS.length) ? caRoots.EXTRA_CAS : null;

  httpsPostJson(TAVILY_HOST, TAVILY_PATH, { 'Authorization': 'Bearer ' + apiKey }, payload, cas, 12000, function (err, code, json) {
    if (err) {
      if (cas && String(err.message || '').indexOf('CERT') !== -1) {
        return httpsPostJson(TAVILY_HOST, TAVILY_PATH, { 'Authorization': 'Bearer ' + apiKey }, payload, null, 12000, function (err2, code2, json2) {
          if (err2) return cb(err2, null);
          store.addQuota('tavily');
          var r2 = normalizeTavilyResults(json2);
          store.setCachedSearch(q, r2);
          cb(null, { results: r2, cached: false });
        });
      }
      return cb(err, null);
    }
    store.addQuota('tavily');
    var r = normalizeTavilyResults(json);
    store.setCachedSearch(q, r);
    cb(null, { results: r, cached: false });
  });
}

var OFFLINE_STORIES = [
  {
    title: 'Chú Thỏ Bông và Chiếc Đèn Đom Đóm',
    summary: 'Thỏ Bông đi tìm hạt dẻ vàng bị lạc trong rừng tối và được đàn đom đóm giúp chiếu sáng đường về.',
    speech: 'Ngày xửa ngày xưa, trong khu rừng thông xanh mướt có một chú Thỏ Bông rất thích đi khám phá. Một buổi chiều nọ, Thỏ Bông mải đuổi theo chú bướm vàng nên đi lạc sâu vào thung lũng đầy sương mù. Trời tối dần, chú thỏ hơi run vì chẳng nhìn thấy lối về nhà Mẹ. Bỗng nhiên, một đốm sáng xanh nhỏ xíu bay đến trước mũi và khe khẽ hỏi: "Cậu có cần tớ soi đường không?". Thì ra đó là bạn Đom Đóm tốt bụng cùng cả đàn bạn nhỏ đang rủ nhau bay thành một dải đèn lấp lánh. Nhờ ánh sáng ấm áp ấy, Thỏ Bông nhảy tung tăng về tới cửa hang đúng lúc Mẹ thỏ dọn xong bữa súp cà rốt nóng hổi. Từ hôm đó, mỗi tối trước khi ngủ, Thỏ Bông đều nhớ cảm ơn những người bạn nhỏ biết giúp đỡ nhau trong rừng!'
  },
  {
    title: 'Bí Mật Ba Trái Tim Của Bạch Tuộc',
    summary: 'Chuyến lặn xuống đáy biển khám phá chú bạch tuộc xanh có ba trái tim và tám chiếc xúc tu thông minh.',
    speech: 'Bé Lavi ơi, hôm nay {SHORT} đưa con lặn xuống tận đáy biển xanh thẳm nhé! Ở đó có một anh bạn vô cùng đặc biệt tên là Bạch Tuộc Xanh. Cả người anh ta không có một chiếc xương nào nên có thể chui lọt qua khe đá nhỏ xíu như miệng chai vậy đó. Điều kỳ diệu nhất là Bạch Tuộc có tới tận ba trái tim cùng đập bên trong ngực! Hai trái tim nhỏ chuyên bơm máu qua mang để anh ta hít thở dưới nước biển. Còn trái tim thứ ba to nhất thì lo bơm máu đi khắp tám chiếc xúc tu để bơi thật nhanh và mở nắp vỏ sò. Khi sợ hãi, Bạch Tuộc còn biết phun một làn mây mực đen kịt rồi đổi màu da giống hệt rạn san hô để trốn kẻ thù nữa đấy!'
  },
  {
    title: 'Chuyến Phiêu Lưu Lên Sao Kim',
    summary: 'Chuyến du hành bằng tàu vũ trụ lên Sao Kim, nơi một ngày còn dài hơn cả một năm.',
    speech: 'Tối nay mình cùng leo lên chiếc tàu vũ trụ bay vút lên bầu trời nhé! Điểm dừng chân đầu tiên là hành tinh sáng rực rỡ nhất cạnh Trái Đất, chính là Sao Kim. Khi bước xuống gần lớp mây vàng óng, bé Lavi sẽ tròn xoe mắt ngạc nhiên vì ở đây Mặt Trời mọc ở phía Tây chứ không phải phía Đông đâu! Không chỉ thế, Sao Kim tự quay quanh mình cực kỳ chậm chạp, chậm đến nỗi một ngày trên đó còn dài hơn cả một năm nó quay hết một vòng quanh Mặt Trời đấy. Chuyến tàu vũ trụ vừa bay qua, {SHORT} hỏi nhỏ: con có thấy thế giới ngoài kia rộng lớn và kỳ diệu không nào? Lớn lên nhớ học thật giỏi để khám phá thêm nhiều hành tinh nữa nhé!'
  }
];

function buildOfflineReply(mode, context, customText, charMeta) {
  var ch = charMeta || CHARACTERS.rabbit;
  var child = (context && context.childName) ? context.childName : 'Lavi';
  var w = context && context.weather;
  var gold = context && context.gold;
  var usd = context && context.usd;

  if (mode === 'study_remind') {
    return {
      mood: 'remind',
      speech: 'Bé ' + child + ' ơi, đồng hồ gõ rồi, đến giờ ngồi vào bàn học bài thật chăm chỉ nào! Con tập trung học trong hai mươi phút thôi nhé, học xong ' + ch.shortName + ' sẽ kể tặng con một câu chuyện siêu hấp dẫn về đại dương và vũ trụ!',
      style: ch.voiceStyle,
      story_title: '',
      story_summary: '',
      action: 'none',
      left: { icon: '⏱️', label: 'Học bài 20 phút' },
      right: { icon: '⏰', label: 'Xin khất 5 phút' },
      offline: true
    };
  }
  if (mode === 'ai_morning') {
    var mTxt = 'Chào buổi sáng Bố, Mẹ và bé ' + child + '! ';
    if (w && w.temp !== undefined) {
      mTxt += 'Ngoài trời hiện khoảng ' + w.temp + ' độ C, ' + (w.desc || 'thời tiết dễ chịu') + '. ';
      if (w.outfitHint) mTxt += w.outfitHint + ' ';
    }
    if (gold && gold.sjc) mTxt += 'Giá vàng SJC hôm nay ở mức ' + gold.sjc + '. ';
    if (usd && usd.transfer) mTxt += 'Tỷ giá đô la Mỹ là ' + usd.transfer + '. ';
    mTxt += ch.shortName + ' chúc cả nhà một ngày làm việc và đi học thật vui vẻ, nhiều năng lượng nhé!';
    return {
      mood: 'happy',
      speech: mTxt,
      style: ch.voiceStyle,
      story_title: '',
      story_summary: '',
      action: 'none',
      left: { icon: '📖', label: 'Kể chuyện hay' },
      right: { icon: '📺', label: 'Mở ứng dụng TV' },
      offline: true
    };
  }
  if (mode === 'ai_evening') {
    var eTxt = 'Chào buổi tối ấm áp Bố, Mẹ và bé ' + child + '! ';
    if (w && w.tomorrow) {
      eTxt += 'Ngày mai trời ' + (w.tomorrow.desc || 'mát mẻ') + ', nhiệt độ dao động từ ' + w.tomorrow.min + ' đến ' + w.tomorrow.max + ' độ C, khả năng mưa khoảng ' + w.tomorrow.rainProb + ' phần trăm. ';
      if (w.tomorrow.outfitHint) eTxt += w.tomorrow.outfitHint + ' ';
    } else {
      eTxt += 'Cả nhà nhớ chuẩn bị sẵn quần áo và sách vở đi học ngày mai cho bé ' + child + ' nhé. ';
    }
    eTxt += 'Tối nay mình cùng nghỉ ngơi sớm cho khỏe nào!';
    return {
      mood: 'happy',
      speech: eTxt,
      style: ch.voiceStyle,
      story_title: '',
      story_summary: '',
      action: 'none',
      left: { icon: '🌙', label: 'Kể chuyện ngủ ngon' },
      right: { icon: '😴', label: 'Đi ngủ Eco' },
      offline: true
    };
  }
  if (mode === 'story_night' || (customText && /chuyện|truyện|kể|tiếp/i.test(customText))) {
    var idx = Math.floor(Math.random() * OFFLINE_STORIES.length);
    var stItem = OFFLINE_STORIES[idx];
    return {
      mood: 'story',
      speech: stItem.speech.replace(/\{SHORT\}/g, ch.shortName),
      style: ch.voiceStyle,
      story_title: stItem.title,
      story_summary: stItem.summary,
      action: 'none',
      left: { icon: '✨', label: 'Nghe tiếp chuyện' },
      right: { icon: '🔄', label: 'Đổi truyện khác' },
      offline: true
    };
  }
  if (customText && /tóm tắt|thời tiết|vàng|tin/i.test(customText)) {
    var sTxt = ch.shortName + ' tổng hợp nhanh tình hình hôm nay cho cả nhà nè: ';
    if (w && w.temp !== undefined) sTxt += 'Nhiệt độ ngoài trời hiện ' + w.temp + ' độ, ' + (w.desc || '') + '. ';
    if (gold && gold.sjc) sTxt += 'Giá vàng SJC (PNJ) đang là ' + gold.sjc + '. ';
    if (usd && usd.transfer) sTxt += 'Tỷ giá USD Vietcombank là ' + usd.transfer + '. ';
    if (context && context.topNews) sTxt += 'Tin nổi bật: ' + context.topNews + '. ';
    sTxt += 'Bố Mẹ còn muốn ' + ch.shortName + ' kể thêm chuyện vui hay mở ứng dụng gì không ạ?';
    return {
      mood: 'happy',
      speech: sTxt,
      style: ch.voiceStyle,
      story_title: '',
      story_summary: '',
      action: 'none',
      left: { icon: '📖', label: 'Kể chuyện ' + child },
      right: { icon: '📺', label: 'Mở ứng dụng TV' },
      offline: true
    };
  }
  return {
    mood: 'playful',
    speech: 'Ơi, ' + ch.fullName + ' nghe đây! Hôm nay Bố, Mẹ và bé ' + child + ' muốn nghe ' + ch.shortName + ' kể một câu chuyện thật dài và kỳ thú, hay xem nhanh tin tức thời tiết và giá vàng nào?',
    style: ch.voiceStyle,
    story_title: '',
    story_summary: '',
    action: 'none',
    left: { icon: '📖', label: 'Kể chuyện ' + child },
    right: { icon: '🌤️', label: 'Tóm tắt hôm nay' },
    offline: true
  };
}

function buildContextPrompt(context, storeState, charMeta) {
  var parts = [];
  var d = new Date();
  parts.push('Thời điểm: ' + d.toLocaleString('vi-VN'));
  if (context) {
    if (context.lunarText) parts.push('Âm lịch: ' + context.lunarText);
    if (context.locationName) parts.push('Địa điểm: ' + context.locationName);
    if (context.weather) {
      parts.push('Thời tiết: ' + context.weather.temp + '°C, ' + (context.weather.desc || '') +
        (context.weather.outfitHint ? ' | Gợi ý đồ: ' + context.weather.outfitHint : ''));
      if (context.weather.tomorrow) {
        parts.push('Ngày mai: ' + context.weather.tomorrow.min + '-' + context.weather.tomorrow.max + '°C, ' +
          context.weather.tomorrow.desc + ', mưa ' + context.weather.tomorrow.rainProb + '%');
      }
    }
    if (context.gold && context.gold.sjc) parts.push('Vàng SJC (PNJ): ' + context.gold.sjc);
    if (context.usd && context.usd.transfer) parts.push('USD (VCB): ' + context.usd.transfer);
    if (context.topNews) parts.push('Tin nổi bật: ' + context.topNews);
    if (context.upcoming) parts.push('Sắp tới: ' + context.upcoming);
  }
  if (storeState && storeState.recentChats && storeState.recentChats.length) {
    var rc = storeState.recentChats.slice(-4);
    var hist = [];
    for (var i = 0; i < rc.length; i++) {
      hist.push((rc[i].role === 'user' ? 'Nhà: ' : (charMeta.shortName + ': ')) + rc[i].text.slice(0, 140));
    }
    parts.push('Hội thoại gần đây: ' + hist.join(' | '));
  }
  return parts.join('\n');
}

function sanitizeChoice(obj, defIcon, defLabel) {
  var icon = (obj && obj.icon) ? String(obj.icon).slice(0, 6) : defIcon;
  var label = (obj && obj.label) ? String(obj.label).trim().slice(0, 32) : defLabel;
  return { icon: icon, label: label };
}

function sanitizeButlerJson(obj, fallback, charMeta) {
  var ch = charMeta || CHARACTERS.rabbit;
  var validMoods = ['happy', 'playful', 'story', 'remind', 'thinking', 'sleepy'];
  var validActions = ['none', 'timer_5', 'timer_10', 'timer_20', 'open_launcher', 'eco_sleep', 'snooze_5'];
  var mood = (obj && validMoods.indexOf(obj.mood) !== -1) ? obj.mood : (fallback ? fallback.mood : 'happy');
  var action = (obj && validActions.indexOf(obj.action) !== -1) ? obj.action : 'none';
  var speech = (obj && obj.speech) ? String(obj.speech).trim() : (fallback ? fallback.speech : (ch.shortName + ' nghe đây!'));
  var style = (obj && obj.style) ? String(obj.style).trim() : ch.voiceStyle;
  var fbL = (fallback && fallback.left) || { icon: '📖', label: 'Kể chuyện Lavi' };
  var fbR = (fallback && fallback.right) || { icon: '🌤️', label: 'Tóm tắt hôm nay' };
  return {
    mood: mood,
    speech: speech.slice(0, 2200),
    style: style.slice(0, 140),
    story_title: (obj && obj.story_title) ? String(obj.story_title).trim().slice(0, 120) : '',
    story_summary: (obj && obj.story_summary) ? String(obj.story_summary).trim().slice(0, 400) : '',
    action: action,
    need_search: !!(obj && obj.need_search),
    search_query: (obj && obj.search_query) ? String(obj.search_query).trim() : '',
    left: sanitizeChoice(obj && obj.left, fbL.icon, fbL.label),
    right: sanitizeChoice(obj && obj.right, fbR.icon, fbR.label),
    _modelUsed: (obj && obj._modelUsed) ? String(obj._modelUsed) : ((fallback && fallback._modelUsed) ? String(fallback._modelUsed) : '')
  };
}

function buildSpokenTextWithChoices(reply, settings) {
  if (!reply || !reply.speech) return '';
  var readAloud = (!settings || settings.readChoicesAloud !== false);
  if (!readAloud || !reply.left || !reply.right || !reply.left.label || !reply.right.label) {
    return cleanTextForSpeech(reply.speech);
  }
  var lower = reply.speech.toLowerCase();
  if (lower.indexOf('nút trái') !== -1 || lower.indexOf('bên trái') !== -1) {
    return cleanTextForSpeech(reply.speech);
  }
  var child = (settings && settings.childName) ? settings.childName : 'Lavi';
  var leftClean = stripEmojiAndSymbols(reply.left.label);
  var rightClean = stripEmojiAndSymbols(reply.right.label);
  if (!leftClean || !rightClean) return cleanTextForSpeech(reply.speech);
  return cleanTextForSpeech(reply.speech) + '. ... Bé ' + child + ' chọn nhé: bấm nút TRÁI để ' +
    leftClean + ', hoặc bấm nút PHẢI để ' + rightClean + '!';
}

function isPersonaMismatched(text, charId) {
  var t = String(text || '').trim();
  if (!t) return true;
  if (charId !== 'rabbit' && /bác thỏ/i.test(t)) return true;
  if (charId !== 'owl' && /cô cú mèo/i.test(t)) return true;
  if (charId !== 'robot' && /robot bông/i.test(t)) return true;
  return false;
}

function callGeminiBrain(promptText, settings, opts, charMeta, cb) {
  var apiKey = settings.geminiApiKey || '';
  if (!apiKey) {
    diagnostics.lastBrain = 'Chưa nhập Gemini API Key';
    return cb(new Error('no_key'), null);
  }
  if (!store.canUseQuota('gemini')) {
    diagnostics.lastBrain = 'Đã chạm trần Gemini/ngày';
    return cb(new Error('quota_gemini'), null);
  }

  var isStory = !!(opts && opts.isStory);
  var isBriefing = !!(opts && opts.isBriefing);
  var lengthRule = isStory
    ? 'QUAN TRỌNG KHI KỂ CHUYỆN: TUYỆT ĐỐI KHÔNG chỉ nói câu dẫn kiểu "mình cùng nghe nhé" rồi dừng! Hãy KỂ THẲNG nội dung câu chuyện thật sự bằng tiếng Việt sống động, dài 7 đến 10 câu (khoảng 180-280 từ), có nhân vật, lời thoại vui, diễn biến hấp dẫn và đoạn kết mở hoặc bài học nhẹ nhàng cho bé Lavi. Điền story_title (tên truyện) và story_summary (tóm tắt 1-2 câu những gì vừa kể để phần sau kể tiếp không bị lặp).'
    : (isBriefing
      ? 'Trả lời đầy đủ, ấm áp, tự nhiên khoảng 4-6 câu giàu thông tin bằng tiếng Việt (không markdown, không emoji trong speech).'
      : 'Trả lời tự nhiên, hóm hỉnh khoảng 2-4 câu bằng tiếng Việt (không markdown, không emoji trong speech).');

  var rawPersona = (settings.butlerPersona && settings.butlerPersona.trim()) ? settings.butlerPersona.trim() : '';
  var persona = isPersonaMismatched(rawPersona, charMeta.id) ? charMeta.defaultPersona : rawPersona;
  var sys = 'Bạn đang đóng vai ' + charMeta.fullName + ' (xưng "' + charMeta.shortName + '"). ' + persona +
    ' Luôn trả lời đúng schema JSON. ' + lengthRule +
    ' Luôn trả về đúng 2 lựa chọn thật ngắn gọn (2-5 từ) kèm 1 emoji phù hợp ở left (nút Trái) và right (nút Phải) để bé Lavi dễ chọn. ' +
    'KHÔNG viết câu "bấm nút trái/phải" vào trong speech vì hệ thống sẽ tự nối giọng đọc hướng dẫn ở cuối. ' +
    'Chỉ đặt need_search=true khi câu hỏi thực sự cần thông tin mới trên mạng mà ngữ cảnh chưa có.';

  var maxTok = (isStory || isBriefing) ? 1800 : 1000;
  var primary = settings.geminiModel || 'gemini-3.5-flash-lite';
  var ordered = (settings.autoFallbackModels === false) ? [primary] : buildFallbackOrder(primary, BRAIN_FALLBACK_ORDER);
  var candidates = [];
  for (var ci = 0; ci < ordered.length; ci++) {
    if (!isCooledDown(ordered[ci])) candidates.push(ordered[ci]);
  }
  if (!candidates.length) {
    diagnostics.lastBrain = 'Tất cả model suy nghĩ đang tạm nghỉ (cooldown)';
    return cb(new Error('all_models_cooldown'), null);
  }

  var idx = 0;
  var lastErr = null;
  var triedGemmaPlain = {};

  function tryModel(modelName, usePlainJson) {
    var sysUse = usePlainJson
      ? (sys + ' CHỈ TRẢ VỀ 1 JSON object hợp lệ với đủ các khóa: mood, speech, style, story_title, story_summary, action, need_search, search_query, left:{icon,label}, right:{icon,label}. Không viết giải thích ngoài JSON.')
      : sys;
    var payload = {
      model: modelName,
      store: false,
      system_instruction: sysUse,
      input: promptText,
      generation_config: {
        max_output_tokens: maxTok
      }
    };
    if (!usePlainJson) {
      payload.response_format = {
        type: 'text',
        mime_type: 'application/json',
        schema: BUTLER_SCHEMA
      };
    }

    httpsPostJson(GEMINI_HOST, GEMINI_PATH, { 'x-goog-api-key': apiKey }, payload, null, 30000, function (err, code, json) {
      if (err) {
        lastErr = err;
        var em = String(err.message || '');
        if (isAuthError(code, em)) {
          diagnostics.lastBrain = 'Lỗi khóa API (' + modelName + '): ' + em;
          return cb(err, null);
        }
        if (code === 400 && !usePlainJson && !triedGemmaPlain[modelName] && /^gemma-/i.test(modelName)) {
          triedGemmaPlain[modelName] = true;
          return tryModel(modelName, true);
        }
        if (isRateLimitOrTransient(code, em)) {
          markCooldown(modelName, code, em);
        }
        idx++;
        if (idx < candidates.length) return tryModel(candidates[idx], false);
        diagnostics.lastBrain = 'Hết model khả dụng: ' + em;
        return cb(err, null);
      }

      store.addQuota('gemini');
      var txt = extractInteractionText(json);
      if (!txt) {
        lastErr = new Error('empty_response');
        idx++;
        if (idx < candidates.length) return tryModel(candidates[idx], false);
        diagnostics.lastBrain = 'Lỗi (' + modelName + '): phản hồi rỗng';
        return cb(lastErr, null);
      }

      var cleaned = extractJsonFromText(txt);
      try {
        var parsed = JSON.parse(cleaned);
        parsed._modelUsed = modelName;
        var tag = modelName !== primary ? ' [dự phòng]' : '';
        diagnostics.lastBrain = 'OK (' + modelName + tag + ', ' + charMeta.shortName + ')';
        cb(null, parsed);
      } catch (pe) {
        lastErr = new Error('JSON parse: ' + pe.message);
        idx++;
        if (idx < candidates.length) return tryModel(candidates[idx], false);
        diagnostics.lastBrain = 'Lỗi JSON (' + modelName + '): ' + pe.message;
        cb(lastErr, null);
      }
    });
  }

  tryModel(candidates[0], false);
}

function askButler(params, cb) {
  var st = store.getState();
  var settings = st.settings;
  var charMeta = getCharacter(settings.agentCharacter);
  var mode = params.mode || 'chat';
  var userInput = String(params.prompt || '').trim();
  var allowSearch = (params.allowSearch !== false) && !!settings.tavilyApiKey;
  var context = params.context || {};
  context.childName = settings.childName || 'Lavi';

  var isStory = (mode === 'story_night') || /truyện|chuyện|kể|nghe tiếp|đoạn sau|phần tiếp|cổ tích|thỏ ngọc|đổi truyện/i.test(userInput);
  var isContinue = /nghe tiếp|đoạn sau|phần tiếp|tiếp đi|kể tiếp/i.test(userInput);
  var isSwitchStory = /đổi truyện|truyện khác|chuyện khác|kể từ đầu/i.test(userInput);
  var isBriefing = (mode === 'ai_morning' || mode === 'ai_evening') || /tóm tắt|bản tin|thời tiết|giá vàng|giải thích|tại sao|vì sao/i.test(userInput);

  if (isSwitchStory) {
    store.clearActiveStory();
  }

  var fallback = buildOfflineReply(isStory ? 'story_night' : mode, context, userInput, charMeta);

  if (!settings.geminiApiKey || !store.canUseQuota('gemini')) {
    return cb(null, fallback);
  }

  var activeSt = st.activeStory || {};
  var taskLine = '';
  if (isContinue && activeSt.title) {
    taskLine = 'Đang kể dở truyện "' + activeSt.title + '" (đã xong phần ' + (activeSt.part || 1) + '). ' +
      'Tóm tắt phần trước: ' + (activeSt.summary || '') + '. ' +
      'Hãy KỂ TIẾP NGAY diễn biến phần tiếp theo dài 7-10 câu sinh động, không lặp lại phần cũ!';
  } else if (userInput) {
    taskLine = userInput;
    if (isStory && !isContinue) {
      taskLine += ' (Kể thẳng một câu chuyện mới thật hay và đầy đủ 7-10 câu cho bé ' + context.childName + '.)';
    }
  } else if (mode === 'ai_morning') {
    taskLine = 'Hãy đọc bản tin sáng ấm áp cho cả nhà (nhiệt độ, gợi ý mặc đồ cho bé ' + context.childName + ', vàng/tỷ giá, lịch hôm nay).';
  } else if (mode === 'ai_evening') {
    taskLine = 'Hãy chúc buổi tối cả nhà, báo thời tiết ngày mai và gợi ý mặc đồ đi học cho bé ' + context.childName + '.';
  } else if (mode === 'study_remind') {
    taskLine = 'Hãy nhắc bé ' + context.childName + ' ngồi vào bàn học 20 phút thật hóm hỉnh, dễ thương để bé thích thú.';
  } else if (mode === 'story_night') {
    taskLine = 'Hãy kể thẳng một câu chuyện cổ tích hoặc sự thật thiên nhiên/vũ trụ thật lý thú dài 7-10 câu cho bé ' + context.childName + ' trước giờ đi ngủ.';
  } else {
    taskLine = 'Chào cả nhà thật hóm hỉnh và hỏi xem ' + charMeta.shortName + ' giúp gì được.';
  }

  var basePrompt = buildContextPrompt(context, st, charMeta) + '\n\nYêu cầu hiện tại: ' + taskLine;
  var brainOpts = { isStory: isStory, isBriefing: isBriefing };

  callGeminiBrain(basePrompt, settings, brainOpts, charMeta, function (err, rawObj) {
    if (err || !rawObj) {
      fallback.note = err ? err.message : '';
      return cb(null, fallback);
    }
    var reply = sanitizeButlerJson(rawObj, fallback, charMeta);

    function persistStoryIfAny(rep) {
      if (rep && rep.story_title && rep.story_summary) {
        var nextPart = (isContinue && activeSt.title === rep.story_title) ? ((activeSt.part || 1) + 1) : 1;
        store.setActiveStory({ title: rep.story_title, part: nextPart, summary: rep.story_summary });
      }
    }

    if (allowSearch && reply.need_search && reply.search_query && store.canUseQuota('tavily')) {
      return tavilySearch(reply.search_query, settings, function (sErr, sRes) {
        if (sErr || !sRes || !sRes.results || !sRes.results.length) {
          reply.need_search = false;
          persistStoryIfAny(reply);
          return cb(null, reply);
        }
        var snippets = [];
        for (var i = 0; i < sRes.results.length; i++) {
          snippets.push('- ' + sRes.results[i].title + ': ' + sRes.results[i].content);
        }
        var prompt2 = basePrompt + '\n\nKết quả tra cứu web (Tavily) cho "' + reply.search_query + '":\n' +
          snippets.join('\n') + '\nHãy tổng hợp đầy đủ, tự nhiên cho cả nhà (đặt need_search=false).';
        callGeminiBrain(prompt2, settings, brainOpts, charMeta, function (err2, rawObj2) {
          if (err2 || !rawObj2) {
            persistStoryIfAny(reply);
            return cb(null, reply);
          }
          var reply2 = sanitizeButlerJson(rawObj2, reply, charMeta);
          reply2.searched = reply.search_query;
          reply2.searchCached = !!sRes.cached;
          persistStoryIfAny(reply2);
          cb(null, reply2);
        });
      });
    }

    persistStoryIfAny(reply);
    cb(null, reply);
  });
}

function synthesizeSpeech(text, style, settings, cb) {
  var clean = cleanTextForSpeech(text).slice(0, 2600);
  if (!clean) return cb(null, { audioFile: '', cached: false, engine: '', fallback: false });

  var ch = getCharacter(settings && settings.agentCharacter);
  var voice = (settings && settings.ttsVoice) ? settings.ttsVoice : 'Sulafat';
  var sty = ch.voiceStyle;
  var primaryTts = (settings && settings.ttsModel) ? settings.ttsModel : 'gemini-3.8-flash-lite-tts';
  var allowFallback = (!settings || settings.autoFallbackModels !== false);
  var ordered = allowFallback ? buildFallbackOrder(primaryTts, TTS_FALLBACK_ORDER) : [primaryTts];
  var wavFilename = store.getAudioFilename(clean, voice, sty, 'wav');

  // 1. Reuse cached Gemini WAV if available
  if (store.hasCachedAudio(wavFilename)) {
    store.addQuota('wavCacheHits');
    diagnostics.lastTts = 'Cache WAV (' + voice + ')';
    return cb(null, { audioFile: wavFilename, cached: true, engine: 'cache_wav', fallback: false });
  }

  function tryFreeFallback(prevErr) {
    if (!allowFallback) {
      var eMsg = prevErr ? String(prevErr.message || prevErr) : 'tts_unavailable';
      diagnostics.lastTts = 'Lỗi: ' + eMsg;
      return cb(prevErr || new Error(eMsg), { audioFile: '', cached: false, engine: '', fallback: false });
    }
    var mp3Filename = store.getAudioFilename(clean, 'gtts_free', 'vi', 'mp3');
    if (store.hasCachedAudio(mp3Filename)) {
      store.addQuota('wavCacheHits');
      diagnostics.lastTts = 'Cache MP3 (gtts_free — giọng miễn phí)';
      return cb(null, { audioFile: mp3Filename, cached: true, engine: 'gtts_free', fallback: true });
    }
    synthesizeFreeGtts(clean, function (gErr, mp3Buf) {
      if (gErr || !mp3Buf) {
        var ge = gErr ? gErr.message : 'gtts_free fail';
        diagnostics.lastTts = 'Lỗi TTS + dự phòng: ' + ge;
        return cb(gErr || prevErr || new Error(ge), { audioFile: '', cached: false, engine: '', fallback: true });
      }
      if (!store.saveAudioFile(mp3Filename, mp3Buf)) {
        diagnostics.lastTts = 'Lỗi lưu cache MP3 dự phòng';
        return cb(new Error('Không lưu được file MP3 cache'), { audioFile: '', cached: false, engine: '', fallback: true });
      }
      store.addQuota('freeTtsHits');
      diagnostics.lastTts = 'OK (gtts_free ' + Math.round(mp3Buf.length / 1024) + 'KB — giọng miễn phí)';
      return cb(null, { audioFile: mp3Filename, cached: false, engine: 'gtts_free', fallback: true });
    });
  }

  var apiKey = settings && settings.geminiApiKey ? settings.geminiApiKey : '';
  if (!apiKey || !store.canUseQuota('tts')) {
    var skipReason = !apiKey ? 'no_key' : 'quota_tts';
    return tryFreeFallback(new Error(skipReason));
  }

  var candidates = [];
  for (var ci = 0; ci < ordered.length; ci++) {
    if (!isCooledDown(ordered[ci])) candidates.push(ordered[ci]);
  }
  if (!candidates.length) {
    return tryFreeFallback(new Error('Tất cả Gemini TTS đang tạm nghỉ (cooldown)'));
  }

  var idx = 0;
  var lastErr = null;

  function handleTtsResponse(err, json, ttsModel) {
    if (err) return err;
    var b64 = extractInteractionAudioBase64(json);
    if (!b64) return new Error('TTS không trả dữ liệu âm thanh');
    var rawBuf = new Buffer(b64, 'base64');
    var wavBuf = ensureWavBuffer(rawBuf);
    if (!wavBuf || wavBuf.length < 200) {
      return new Error('File WAV TTS quá nhỏ (' + (wavBuf ? wavBuf.length : 0) + 'B)');
    }
    if (!store.saveAudioFile(wavFilename, wavBuf)) {
      return new Error('Không lưu được file WAV cache');
    }
    store.addQuota('tts');
    var tag = ttsModel !== primaryTts ? ' [dự phòng]' : '';
    diagnostics.lastTts = 'OK (' + ttsModel + tag + ', ' + Math.round(wavBuf.length / 1024) + 'KB, ' + voice + ')';
    return null;
  }

  function tryTtsModel(ttsModel) {
    var annotatedPayload = {
      model: ttsModel,
      store: false,
      input: [{
        type: 'user_input',
        content: [{
          type: 'text',
          text: clean,
          annotations: [{
            type: 'speech_metadata',
            style: sty
          }]
        }]
      }],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [{ voice: voice }]
      }
    };
    var plainPayload = {
      model: ttsModel,
      store: false,
      input: clean,
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [{ voice: voice }]
      }
    };

    function advanceOrFallback(errObj, httpCode) {
      lastErr = errObj;
      var em = String((errObj && errObj.message) || '');
      if (isAuthError(httpCode, em)) {
        return tryFreeFallback(errObj);
      }
      if (isRateLimitOrTransient(httpCode, em)) {
        markCooldown(ttsModel, httpCode, em);
      }
      idx++;
      if (idx < candidates.length) {
        return tryTtsModel(candidates[idx]);
      }
      return tryFreeFallback(errObj);
    }

    httpsPostJson(GEMINI_HOST, GEMINI_PATH, { 'x-goog-api-key': apiKey }, annotatedPayload, null, 60000, function (err, code, json) {
      var firstErr = handleTtsResponse(err, json, ttsModel);
      if (!firstErr) {
        return cb(null, { audioFile: wavFilename, cached: false, engine: ttsModel, fallback: ttsModel !== primaryTts });
      }
      var shouldRetryPlain = (!err || code === 400 || String(firstErr.message || '').indexOf('âm thanh') !== -1);
      if (!shouldRetryPlain) {
        return advanceOrFallback(firstErr, code);
      }
      httpsPostJson(GEMINI_HOST, GEMINI_PATH, { 'x-goog-api-key': apiKey }, plainPayload, null, 60000, function (err2, code2, json2) {
        var secondErr = handleTtsResponse(err2, json2, ttsModel);
        if (!secondErr) {
          diagnostics.lastTts = diagnostics.lastTts + ' [plain]';
          return cb(null, { audioFile: wavFilename, cached: false, engine: ttsModel, fallback: ttsModel !== primaryTts });
        }
        return advanceOrFallback(secondErr, code2);
      });
    });
  }

  tryTtsModel(candidates[0]);
}

function testConnectivity(settings, cb) {
  var result = {
    gemini: { ok: false, message: 'Chưa nhập Gemini API Key' },
    tts: { ok: false, message: 'Chưa nhập Gemini API Key' },
    tavily: { ok: false, message: 'Chưa nhập Tavily API Key' }
  };
  var pending = 0;
  function done() {
    if (pending === 0) cb(result);
  }

  if (settings.geminiApiKey) {
    pending++;
    httpsPostJson(
      GEMINI_HOST,
      GEMINI_PATH,
      { 'x-goog-api-key': settings.geminiApiKey },
      { model: settings.geminiModel || 'gemini-3.5-flash-lite', store: false, input: 'Nói đúng chữ OK', generation_config: { max_output_tokens: 10 } },
      null,
      12000,
      function (err, code) {
        result.gemini = err ? { ok: false, message: err.message } : { ok: true, message: 'OK (HTTP ' + code + ')' };
        pending--;
        done();
      }
    );

    pending++;
    var voice = settings.ttsVoice || 'Sulafat';
    var ttsPayload = {
      model: settings.ttsModel || 'gemini-3.8-flash-lite-tts',
      store: false,
      input: 'Xin chào',
      response_format: { type: 'audio' },
      generation_config: { speech_config: [{ voice: voice }] }
    };
    httpsPostJson(GEMINI_HOST, GEMINI_PATH, { 'x-goog-api-key': settings.geminiApiKey }, ttsPayload, null, 18000, function (err, code, json) {
      if (err) {
        result.tts = { ok: false, message: err.message };
      } else {
        var b64 = extractInteractionAudioBase64(json);
        if (!b64) {
          result.tts = { ok: false, message: 'HTTP ' + code + ' nhưng không có dữ liệu audio' };
        } else {
          var wb = ensureWavBuffer(new Buffer(b64, 'base64'));
          result.tts = { ok: wb.length >= 200, message: 'OK (' + Math.round(wb.length / 1024) + 'KB, ' + voice + ')' };
        }
      }
      pending--;
      done();
    });
  }

  if (settings.tavilyApiKey) {
    pending++;
    tavilySearch('thoi tiet Son La', settings, function (err, r) {
      result.tavily = err
        ? { ok: false, message: err.message }
        : { ok: true, message: 'OK (' + (r.cached ? 'từ cache' : r.results.length + ' kết quả') + ')' };
      pending--;
      done();
    });
  }

  if (pending === 0) done();
}

module.exports = {
  CHARACTERS: CHARACTERS,
  BRAIN_FALLBACK_ORDER: BRAIN_FALLBACK_ORDER,
  TTS_FALLBACK_ORDER: TTS_FALLBACK_ORDER,
  getCharacter: getCharacter,
  getDiagnostics: getDiagnostics,
  cleanTextForSpeech: cleanTextForSpeech,
  parseRetryMs: parseRetryMs,
  buildFallbackOrder: buildFallbackOrder,
  splitTextForGtts: splitTextForGtts,
  markCooldown: markCooldown,
  isCooledDown: isCooledDown,
  resetCooldowns: resetCooldowns,
  synthesizeFreeGtts: synthesizeFreeGtts,
  askButler: askButler,
  synthesizeSpeech: synthesizeSpeech,
  buildSpokenTextWithChoices: buildSpokenTextWithChoices,
  tavilySearch: tavilySearch,
  testConnectivity: testConnectivity,
  ensureWavBuffer: ensureWavBuffer
};
