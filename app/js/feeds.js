/*
 * Trạm Gia Đình v2.0.0 - Public Feeds via TV WebView (Chromium 69 has fresh CAs & no CORS on Tizen)
 * Sources: Bing Image of the Day, Open-Meteo (weather + AQI + tomorrow), PNJ Gold, VCB USD XML, VnExpress & YouTube RSS.
 */
(function (global) {
  var CACHE_PREFIX = 'fhv2_feed_';

  function cacheGet(key, ttlMs) {
    try {
      var raw = localStorage.getItem(CACHE_PREFIX + key);
      if (!raw) return null;
      var obj = JSON.parse(raw);
      if (!obj || (ttlMs && Date.now() - (obj.at || 0) > ttlMs)) return null;
      return obj.data;
    } catch (e) {
      return null;
    }
  }

  function cacheSet(key, data) {
    try {
      localStorage.setItem(CACHE_PREFIX + key, JSON.stringify({ at: Date.now(), data: data }));
    } catch (e) {}
  }

  function getText(url, cb, timeoutMs) {
    var xhr = new XMLHttpRequest();
    var done = false;
    function finish(err, text) {
      if (!done) { done = true; cb(err, text); }
    }
    xhr.open('GET', url, true);
    xhr.timeout = timeoutMs || 12000;
    xhr.onload = function () {
      if (xhr.status < 200 || xhr.status >= 300) return finish(new Error('HTTP ' + xhr.status), null);
      finish(null, xhr.responseText || '');
    };
    xhr.onerror = function () { finish(new Error('network'), null); };
    xhr.ontimeout = function () { finish(new Error('timeout'), null); };
    try { xhr.send(); } catch (e) { finish(e, null); }
  }

  function getJson(url, cb, timeoutMs) {
    getText(url, function (err, txt) {
      if (err) return cb(err, null);
      try { cb(null, JSON.parse(txt)); } catch (e) { cb(e, null); }
    }, timeoutMs);
  }

  function wmoDesc(code) {
    var map = {
      0: 'Trời quang', 1: 'Ít mây', 2: 'Có mây', 3: 'Nhiều mây',
      45: 'Sương mù', 48: 'Sương mù',
      51: 'Mưa phùn nhẹ', 53: 'Mưa phùn', 55: 'Mưa phùn dày',
      61: 'Mưa nhỏ', 63: 'Mưa vừa', 65: 'Mưa to',
      80: 'Mưa rào nhẹ', 81: 'Mưa rào', 82: 'Mưa rào to',
      95: 'Có dông', 96: 'Dông mưa đá', 99: 'Dông mạnh'
    };
    return map[code] || 'Mây rải rác';
  }

  function buildOutfitHint(tempMin, tempMax, rainProb, childName) {
    var ch = childName || 'Lavi';
    var parts = [];
    if (tempMin <= 14) {
      parts.push('Trời lạnh, cho bé ' + ch + ' mặc áo khoác ấm, khăn quàng cổ và đi tất.');
    } else if (tempMin <= 19) {
      parts.push('Sáng và tối se lạnh, nên khoác thêm áo gió nhẹ cho bé ' + ch + '.');
    } else if (tempMax >= 33) {
      parts.push('Trời nóng, mặc đồ cotton thoáng mát và mang thêm nước cho bé ' + ch + '.');
    } else {
      parts.push('Thời tiết dễ chịu, mặc đồ thường ngày thoải mái.');
    }
    if (rainProb >= 50) parts.push('Khả năng mưa cao, nhớ mang áo mưa hoặc ô nhé!');
    return parts.join(' ');
  }

  function fetchBing(force, cb) {
    var TTL = 12 * 60 * 60 * 1000;
    var cached = cacheGet('bing', force ? 0 : TTL);
    if (cached && cached.length && !force) return cb(cached);

    var markets = ['vi-VN', 'en-US', 'ja-JP', 'en-GB'];
    var out = [];
    var seen = {};
    var pending = markets.length;

    function doneOne() {
      pending--;
      if (pending === 0) {
        if (out.length) cacheSet('bing', out);
        cb(out.length ? out : (cacheGet('bing', 0) || []));
      }
    }

    for (var i = 0; i < markets.length; i++) {
      (function (mkt, rank) {
        getJson('https://www.bing.com/HPImageArchive.aspx?format=js&idx=0&n=8&mkt=' + mkt, function (err, data) {
          if (!err && data && data.images) {
            for (var j = 0; j < data.images.length; j++) {
              var im = data.images[j];
              if (!im || !im.urlbase || seen[im.urlbase]) continue;
              seen[im.urlbase] = true;
              var cp = String(im.copyright || '');
              var m = /^(.*?)\s*\((©[^)]*)\)\s*$/.exec(cp);
              var title = m ? m[1] : (im.title || 'Phong cảnh Bing');
              if (/[\u3040-\u9fff]/.test(title)) title = 'Phong cảnh thế giới (' + mkt + ')';
              out.push({
                url: 'https://www.bing.com' + im.urlbase + '_1920x1080.jpg',
                title: title,
                rank: rank
              });
            }
          }
          doneOne();
        }, 10000);
      })(markets[i], i);
    }
  }

  function fetchWeather(loc, childName, force, cb) {
    var TTL = 20 * 60 * 1000;
    var key = 'weather_' + String(loc.lat || 21.3256) + '_' + String(loc.lon || 103.9188);
    var cached = cacheGet(key, force ? 0 : TTL);
    if (cached && !force) return cb(cached);

    var url = 'https://api.open-meteo.com/v1/forecast?latitude=' + encodeURIComponent(loc.lat || 21.3256) +
      '&longitude=' + encodeURIComponent(loc.lon || 103.9188) +
      '&current_weather=true&daily=weathercode,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Asia%2FBangkok&forecast_days=2';

    getJson(url, function (err, j) {
      if (err || !j || !j.current_weather) return cb(cacheGet(key, 0));
      var cw = j.current_weather;
      var d = j.daily || {};
      var tMin0 = (d.temperature_2m_min && d.temperature_2m_min[0] !== undefined) ? Math.round(d.temperature_2m_min[0]) : Math.round(cw.temperature);
      var tMax0 = (d.temperature_2m_max && d.temperature_2m_max[0] !== undefined) ? Math.round(d.temperature_2m_max[0]) : Math.round(cw.temperature);
      var rProb0 = (d.precipitation_probability_max && d.precipitation_probability_max[0]) || 0;
      var tomorrow = null;
      if (d.temperature_2m_max && d.temperature_2m_max.length > 1) {
        var tMin1 = Math.round(d.temperature_2m_min[1]);
        var tMax1 = Math.round(d.temperature_2m_max[1]);
        var rProb1 = (d.precipitation_probability_max && d.precipitation_probability_max[1]) || 0;
        var wCode1 = (d.weathercode && d.weathercode[1]) || 0;
        tomorrow = {
          min: tMin1,
          max: tMax1,
          rainProb: rProb1,
          desc: wmoDesc(wCode1),
          outfitHint: buildOutfitHint(tMin1, tMax1, rProb1, childName)
        };
      }
      var res = {
        temp: Math.round(cw.temperature),
        code: cw.weathercode,
        desc: wmoDesc(cw.weathercode),
        min: tMin0,
        max: tMax0,
        rainProb: rProb0,
        outfitHint: buildOutfitHint(tMin0, tMax0, rProb0, childName),
        tomorrow: tomorrow
      };
      cacheSet(key, res);
      cb(res);
    }, 10000);
  }

  function formatMillion(v) {
    return v.toFixed(1).replace('.', ',');
  }

  function formatVnd(v) {
    return Math.round(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }

  function fetchMarkets(force, cb) {
    var TTL = 30 * 60 * 1000;
    var cached = cacheGet('markets', force ? 0 : TTL);
    if (cached && !force) return cb(cached);

    var out = cacheGet('markets', 0) || { gold: null, usd: null };
    var pending = 2;
    function doneOne() {
      pending--;
      if (pending === 0) {
        if (out.gold || out.usd) cacheSet('markets', out);
        cb(out);
      }
    }

    getJson('https://edge-api.pnj.io/ecom-frontend/v1/get-gold-price?zone=00', function (err, json) {
      if (!err && json && json.data) {
        var bar = null, ring = null;
        for (var i = 0; i < json.data.length; i++) {
          var r = json.data[i];
          if (r.masp === 'SJC' && r.giamua && r.giaban) bar = { buy: r.giamua / 100, sell: r.giaban / 100 };
          if (r.masp === 'N24K' && r.giamua && r.giaban) ring = { buy: r.giamua / 100, sell: r.giaban / 100 };
        }
        if (bar || ring) {
          var main = bar || ring;
          out.gold = {
            sjc: formatMillion(main.buy) + ' - ' + formatMillion(main.sell) + ' tr/lượng',
            ring: ring ? (formatMillion(ring.buy) + ' - ' + formatMillion(ring.sell)) : ''
          };
        }
      }
      doneOne();
    }, 10000);

    getText('https://portal.vietcombank.com.vn/Usercontrols/TVPortal.TyGia/pXML.aspx', function (err, xml) {
      if (!err && xml) {
        var m = /<Exrate[^>]*CurrencyCode="USD"[^>]*>/.exec(xml);
        if (m) {
          var tr = /Transfer="([^"]*)"/.exec(m[0]);
          var sl = /Sell="([^"]*)"/.exec(m[0]);
          if (tr) {
            var tv = parseFloat(tr[1].replace(/,/g, ''));
            var sv = sl ? parseFloat(sl[1].replace(/,/g, '')) : 0;
            if (tv > 0) {
              out.usd = {
                transfer: formatVnd(tv) + 'đ',
                sell: sv > 0 ? formatVnd(sv) + 'đ' : ''
              };
            }
          }
        }
      }
      doneOne();
    }, 10000);
  }

  function stripTags(s) {
    return String(s || '')
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function fetchNews(force, cb) {
    var TTL = 30 * 60 * 1000;
    var cached = cacheGet('news', force ? 0 : TTL);
    if (cached && cached.length && !force) return cb(cached);

    getText('https://vnexpress.net/rss/tin-noi-bat.rss', function (err, xml) {
      if (err || !xml) return cb(cacheGet('news', 0) || []);
      var items = [];
      var re = /<item>[\s\S]*?<title>([\s\S]*?)<\/title>[\s\S]*?<\/item>/g;
      var m;
      while ((m = re.exec(xml)) !== null && items.length < 8) {
        var t = stripTags(m[1]);
        if (t) items.push(t);
      }
      if (items.length) cacheSet('news', items);
      cb(items);
    }, 10000);
  }

  function fetchYouTube(channels, force, cb) {
    var list = channels && channels.length ? channels : [
      { name: 'VTV7', channelId: 'UC45fX5L9M5L7N2jN2M4b0rA' },
      { name: 'TED-Ed', channelId: 'UCsooa4yRKGN_zEE8iknghZA' }
    ];
    var TTL = 60 * 60 * 1000;
    var cached = cacheGet('yt', force ? 0 : TTL);
    if (cached && cached.length && !force) return cb(cached);

    var videos = [];
    var pending = Math.min(4, list.length);
    if (!pending) return cb([]);

    function doneOne() {
      pending--;
      if (pending === 0) {
        if (videos.length) cacheSet('yt', videos.slice(0, 12));
        cb(videos.length ? videos.slice(0, 12) : (cacheGet('yt', 0) || []));
      }
    }

    for (var i = 0; i < Math.min(4, list.length); i++) {
      (function (ch) {
        var url = 'https://www.youtube.com/feeds/videos.xml?channel_id=' + encodeURIComponent(ch.channelId);
        getText(url, function (err, xml) {
          if (!err && xml) {
            var re = /<entry>([\s\S]*?)<\/entry>/g;
            var m, cnt = 0;
            while ((m = re.exec(xml)) !== null && cnt < 4) {
              var b = m[1];
              var idM = /<yt:videoId>([^<]+)<\/yt:videoId>/.exec(b);
              var tM = /<title>([\s\S]*?)<\/title>/.exec(b);
              if (idM && tM) {
                videos.push({
                  videoId: idM[1].trim(),
                  title: stripTags(tM[1]).slice(0, 68),
                  channel: ch.name || 'YouTube',
                  thumb: 'https://i.ytimg.com/vi/' + idM[1].trim() + '/mqdefault.jpg'
                });
                cnt++;
              }
            }
          }
          doneOne();
        }, 10000);
      })(list[i]);
    }
  }

  global.FamilyFeeds = {
    fetchBing: fetchBing,
    fetchWeather: fetchWeather,
    fetchMarkets: fetchMarkets,
    fetchNews: fetchNews,
    fetchYouTube: fetchYouTube
  };
})(window);
