/*
 * Trạm Gia Đình v2.2.0 - Multi-Character SVG Avatar Renderer (Chromium 69 safe)
 * Characters: rabbit (Bác Thỏ Quản Gia), owl (Cô Cú Mèo Thông Thái), robot (Chú Robot Bông)
 * Moods: sleepy, thinking, happy, playful, story, remind
 */
(function (global) {
  var META = {
    rabbit: { id: 'rabbit', fullName: 'Bác Thỏ Quản Gia', shortName: 'Bác Thỏ' },
    owl: { id: 'owl', fullName: 'Cô Cú Mèo Thông Thái', shortName: 'Cô Cú Mèo' },
    robot: { id: 'robot', fullName: 'Chú Robot Bông', shortName: 'Robot Bông' }
  };

  function getMeta(charId) {
    return META[charId] || META.rabbit;
  }

  // ---- RABBIT ------------------------------------------------------------------
  function getRabbitEyes(mood) {
    if (mood === 'sleepy') {
      return '<path d="M52 72 Q60 77 68 72" stroke="#334155" stroke-width="3.5" fill="none" stroke-linecap="round"/>' +
             '<path d="M92 72 Q100 77 108 72" stroke="#334155" stroke-width="3.5" fill="none" stroke-linecap="round"/>';
    }
    if (mood === 'playful') {
      return '<path d="M52 71 Q60 64 68 71" stroke="#1e293b" stroke-width="4" fill="none" stroke-linecap="round"/>' +
             '<circle cx="100" cy="70" r="6.5" fill="#1e293b"/><circle cx="102" cy="67.5" r="2.2" fill="#fff"/>';
    }
    if (mood === 'remind') {
      return '<circle cx="60" cy="70" r="7" fill="#1e293b"/><circle cx="62" cy="67.5" r="2.4" fill="#fff"/>' +
             '<circle cx="100" cy="70" r="7" fill="#1e293b"/><circle cx="102" cy="67.5" r="2.4" fill="#fff"/>' +
             '<path d="M50 58 L70 62" stroke="#475569" stroke-width="3.5" stroke-linecap="round"/>' +
             '<path d="M110 58 L90 62" stroke="#475569" stroke-width="3.5" stroke-linecap="round"/>';
    }
    if (mood === 'thinking') {
      return '<circle cx="60" cy="68" r="6.5" fill="#1e293b"/><circle cx="62" cy="65.5" r="2.3" fill="#fff"/>' +
             '<circle cx="100" cy="68" r="6.5" fill="#1e293b"/><circle cx="102" cy="65.5" r="2.3" fill="#fff"/>' +
             '<path d="M51 57 Q60 53 69 57" stroke="#64748b" stroke-width="3" fill="none" stroke-linecap="round"/>';
    }
    return '<circle cx="60" cy="70" r="7" fill="#1e293b"/><circle cx="62.5" cy="67.2" r="2.5" fill="#fff"/>' +
           '<circle cx="100" cy="70" r="7" fill="#1e293b"/><circle cx="102.5" cy="67.2" r="2.5" fill="#fff"/>';
  }

  function getRabbitMouth(mood, speaking) {
    if (speaking) {
      return '<ellipse class="rabbit-mouth-open" cx="80" cy="94" rx="10" ry="7" fill="#e11d48" stroke="#881337" stroke-width="2"/>' +
             '<ellipse cx="80" cy="97" rx="5.5" ry="2.6" fill="#fda4af"/>';
    }
    if (mood === 'sleepy') return '<circle cx="80" cy="93" r="3.5" fill="#64748b"/>';
    if (mood === 'thinking') return '<path d="M72 93 Q80 91 88 95" stroke="#475569" stroke-width="3" fill="none" stroke-linecap="round"/>';
    if (mood === 'remind') return '<path d="M71 92 Q80 99 89 92" stroke="#334155" stroke-width="3" fill="none" stroke-linecap="round"/>';
    return '<path d="M70 90 Q75 97 80 91 Q85 97 90 90" stroke="#334155" stroke-width="3" fill="none" stroke-linecap="round"/>';
  }

  function getBadgeProp(mood) {
    if (mood === 'sleepy') {
      return '<text x="118" y="34" font-size="18" font-weight="bold" fill="#fde68a">Z</text>' +
             '<text x="130" y="22" font-size="14" font-weight="bold" fill="#93c5fd">z</text>';
    }
    if (mood === 'thinking') return '<circle cx="126" cy="36" r="6" fill="#fef08a"/><circle cx="118" cy="48" r="3.5" fill="#fef08a"/>';
    if (mood === 'story') return '<polygon points="126,20 129,28 137,28 131,33 133,41 126,36 119,41 121,33 115,28 123,28" fill="#facc15"/>';
    if (mood === 'remind') return '<circle cx="126" cy="34" r="10" fill="#ef4444"/><text x="126" y="40" text-anchor="middle" font-size="16" font-weight="bold" fill="#fff">!</text>';
    return '';
  }

  function renderRabbitSvg(m, speaking) {
    var glasses = m === 'sleepy' ? '' :
      '<circle cx="60" cy="70" r="14.5" fill="rgba(255,255,255,0.12)" stroke="#d97706" stroke-width="3"/>' +
      '<circle cx="100" cy="70" r="14.5" fill="rgba(255,255,255,0.12)" stroke="#d97706" stroke-width="3"/>' +
      '<line x1="74.5" y1="70" x2="85.5" y2="70" stroke="#d97706" stroke-width="3"/>';
    return (
      '<svg class="rabbit-svg char-rabbit mood-' + m + (speaking ? ' is-speaking' : '') + '" viewBox="0 0 160 155" xmlns="http://www.w3.org/2000/svg">' +
      '<g class="rabbit-ears">' +
      '<ellipse cx="52" cy="30" rx="14" ry="28" transform="rotate(-12 52 30)" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2.5"/>' +
      '<ellipse cx="52" cy="31" rx="7.5" ry="19" transform="rotate(-12 52 31)" fill="#fecdd3"/>' +
      '<ellipse cx="108" cy="30" rx="14" ry="28" transform="rotate(12 108 30)" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2.5"/>' +
      '<ellipse cx="108" cy="31" rx="7.5" ry="19" transform="rotate(12 108 31)" fill="#fecdd3"/>' +
      '</g>' +
      '<path d="M40 148 Q80 112 120 148 Z" fill="#1e3a5f" stroke="#0f172a" stroke-width="2.5"/>' +
      '<path d="M68 118 L80 132 L92 118 Z" fill="#f8fafc"/>' +
      '<polygon points="64,121 80,126 64,132" fill="#dc2626"/>' +
      '<polygon points="96,121 80,126 96,132" fill="#dc2626"/>' +
      '<circle cx="80" cy="126.5" r="4" fill="#b91c1c"/>' +
      '<ellipse cx="80" cy="78" rx="46" ry="40" fill="#f8fafc" stroke="#cbd5e1" stroke-width="3"/>' +
      '<ellipse cx="47" cy="84" rx="9" ry="5.5" fill="#fda4af" opacity="0.6"/>' +
      '<ellipse cx="113" cy="84" rx="9" ry="5.5" fill="#fda4af" opacity="0.6"/>' +
      '<ellipse cx="80" cy="82" rx="5.5" ry="4" fill="#fb7185"/>' +
      '<path d="M32 82 L49 84 M33 90 L50 88 M128 82 L111 84 M127 90 L110 88" stroke="#94a3b8" stroke-width="2" stroke-linecap="round"/>' +
      getRabbitEyes(m) + glasses + getRabbitMouth(m, speaking) + getBadgeProp(m) +
      '</svg>'
    );
  }

  // ---- OWL (CÔ CÚ MÈO THÔNG THÁI) ---------------------------------------------
  function getOwlEyes(m) {
    if (m === 'sleepy') {
      return '<path d="M47 72 Q58 80 69 72" stroke="#451a03" stroke-width="4" fill="none" stroke-linecap="round"/>' +
             '<path d="M91 72 Q102 80 113 72" stroke="#451a03" stroke-width="4" fill="none" stroke-linecap="round"/>';
    }
    if (m === 'playful') {
      return '<path d="M47 73 Q58 63 69 73" stroke="#451a03" stroke-width="4.5" fill="none" stroke-linecap="round"/>' +
             '<circle cx="102" cy="72" r="9" fill="#1c1917"/><circle cx="105" cy="68.5" r="3" fill="#fff"/>';
    }
    var r = m === 'remind' ? 9.5 : 8.5;
    var dy = m === 'thinking' ? -2 : 0;
    return '<circle cx="58" cy="' + (72 + dy) + '" r="' + r + '" fill="#1c1917"/><circle cx="61" cy="' + (68.5 + dy) + '" r="3" fill="#fff"/>' +
           '<circle cx="102" cy="' + (72 + dy) + '" r="' + r + '" fill="#1c1917"/><circle cx="105" cy="' + (68.5 + dy) + '" r="3" fill="#fff"/>';
  }

  function renderOwlSvg(m, speaking) {
    var beak = speaking
      ? '<polygon class="rabbit-mouth-open" points="73,84 87,84 80,99" fill="#f59e0b" stroke="#92400e" stroke-width="2"/>' +
        '<ellipse cx="80" cy="91" rx="4" ry="3" fill="#7c2d12"/>'
      : '<polygon points="73,84 87,84 80,97" fill="#f59e0b" stroke="#b45309" stroke-width="2"/>';
    var glasses = m === 'sleepy' ? '' :
      '<circle cx="58" cy="72" r="19" fill="none" stroke="#facc15" stroke-width="3"/>' +
      '<circle cx="102" cy="72" r="19" fill="none" stroke="#facc15" stroke-width="3"/>' +
      '<line x1="77" y1="72" x2="83" y2="72" stroke="#facc15" stroke-width="3"/>';
    return (
      '<svg class="rabbit-svg char-owl mood-' + m + (speaking ? ' is-speaking' : '') + '" viewBox="0 0 160 155" xmlns="http://www.w3.org/2000/svg">' +
      // Wings
      '<g class="owl-wings">' +
      '<ellipse cx="29" cy="112" rx="16" ry="30" transform="rotate(18 29 112)" fill="#78350f" stroke="#451a03" stroke-width="2.5"/>' +
      '<ellipse cx="131" cy="112" rx="16" ry="30" transform="rotate(-18 131 112)" fill="#78350f" stroke="#451a03" stroke-width="2.5"/>' +
      '</g>' +
      // Ear tufts
      '<polygon points="36,48 44,20 62,40" fill="#78350f" stroke="#451a03" stroke-width="2"/>' +
      '<polygon points="124,48 116,20 98,40" fill="#78350f" stroke="#451a03" stroke-width="2"/>' +
      // Body
      '<ellipse cx="80" cy="96" rx="50" ry="50" fill="#92400e" stroke="#451a03" stroke-width="3"/>' +
      // Cream belly
      '<ellipse cx="80" cy="116" rx="34" ry="27" fill="#fef3c7"/>' +
      '<path d="M62 114 Q68 120 74 114 M74 114 Q80 120 86 114 M86 114 Q92 120 98 114 M68 126 Q74 132 80 126 M80 126 Q86 132 92 126" stroke="#d97706" stroke-width="2" fill="none" stroke-linecap="round"/>' +
      // Face disc
      '<circle cx="58" cy="72" r="22" fill="#fffbeb"/>' +
      '<circle cx="102" cy="72" r="22" fill="#fffbeb"/>' +
      // Mini scholar cap
      '<polygon points="80,14 112,26 80,38 48,26" fill="#1e293b" stroke="#0f172a" stroke-width="2"/>' +
      '<rect x="64" y="30" width="32" height="10" rx="3" fill="#334155"/>' +
      '<line x1="108" y1="27" x2="112" y2="44" stroke="#facc15" stroke-width="2.5"/>' +
      '<circle cx="112" cy="46" r="3.5" fill="#facc15"/>' +
      // Golden scarf bow
      '<path d="M44 102 Q80 115 116 102" stroke="#eab308" stroke-width="7" fill="none" stroke-linecap="round"/>' +
      getOwlEyes(m) + glasses + beak + getBadgeProp(m) +
      '</svg>'
    );
  }

  // ---- ROBOT (CHÚ ROBOT BÔNG) --------------------------------------------------
  function getRobotEyes(m) {
    if (m === 'sleepy') {
      return '<rect x="46" y="70" width="22" height="5" rx="2.5" fill="#38bdf8"/>' +
             '<rect x="92" y="70" width="22" height="5" rx="2.5" fill="#38bdf8"/>';
    }
    if (m === 'playful') {
      return '<path d="M47 74 Q57 60 67 74" stroke="#4ade80" stroke-width="5" fill="none" stroke-linecap="round"/>' +
             '<circle cx="103" cy="69" r="8" fill="#4ade80"/>';
    }
    if (m === 'story') {
      return '<polygon points="57,59 60,66 68,66 62,71 64,78 57,74 50,78 52,71 46,66 54,66" fill="#facc15"/>' +
             '<polygon points="103,59 106,66 114,66 108,71 110,78 103,74 96,78 98,71 92,66 100,66" fill="#facc15"/>';
    }
    if (m === 'remind') {
      return '<circle cx="57" cy="69" r="9" fill="#fb7185"/>' +
             '<circle cx="103" cy="69" r="9" fill="#fb7185"/>';
    }
    if (m === 'thinking') {
      return '<circle cx="57" cy="68" r="6" fill="#fde047"/>' +
             '<circle cx="80" cy="68" r="6" fill="#fde047" opacity="0.6"/>' +
             '<circle cx="103" cy="68" r="6" fill="#fde047" opacity="0.35"/>';
    }
    return '<circle cx="57" cy="69" r="8.5" fill="#38bdf8"/><circle cx="59.5" cy="66.5" r="2.5" fill="#e0f2fe"/>' +
           '<circle cx="103" cy="69" r="8.5" fill="#38bdf8"/><circle cx="105.5" cy="66.5" r="2.5" fill="#e0f2fe"/>';
  }

  function renderRobotSvg(m, speaking) {
    var ledMouth = speaking
      ? '<g class="robot-led-bars">' +
        '<rect x="64" y="84" width="6" height="10" rx="3" fill="#4ade80"/>' +
        '<rect x="74" y="81" width="6" height="16" rx="3" fill="#38bdf8"/>' +
        '<rect x="84" y="82" width="6" height="14" rx="3" fill="#facc15"/>' +
        '<rect x="94" y="85" width="6" height="8" rx="3" fill="#4ade80"/>' +
        '</g>'
      : (m === 'sleepy'
        ? '<rect x="70" y="88" width="20" height="4" rx="2" fill="#64748b"/>'
        : '<path d="M66 86 Q80 96 94 86" stroke="#38bdf8" stroke-width="4" fill="none" stroke-linecap="round"/>');
    return (
      '<svg class="rabbit-svg char-robot mood-' + m + (speaking ? ' is-speaking' : '') + '" viewBox="0 0 160 155" xmlns="http://www.w3.org/2000/svg">' +
      // Antenna
      '<g class="robot-antenna">' +
      '<line x1="80" y1="30" x2="80" y2="14" stroke="#64748b" stroke-width="5" stroke-linecap="round"/>' +
      '<circle cx="80" cy="12" r="8.5" fill="#facc15" stroke="#ca8a04" stroke-width="2"/>' +
      '</g>' +
      // Side ear pods
      '<rect x="19" y="60" width="15" height="32" rx="7" fill="#0ea5e9" stroke="#0369a1" stroke-width="2"/>' +
      '<rect x="126" y="60" width="15" height="32" rx="7" fill="#0ea5e9" stroke="#0369a1" stroke-width="2"/>' +
      // Shoulders
      '<path d="M36 148 Q80 112 124 148 Z" fill="#e0f2fe" stroke="#0284c7" stroke-width="3"/>' +
      '<circle cx="80" cy="134" r="10" fill="#38bdf8" stroke="#0369a1" stroke-width="2"/>' +
      // Round head
      '<rect x="28" y="30" width="104" height="86" rx="38" fill="#f8fafc" stroke="#94a3b8" stroke-width="3.5"/>' +
      // Dark screen visor
      '<rect x="38" y="45" width="84" height="58" rx="22" fill="#0f172a" stroke="#38bdf8" stroke-width="2.5"/>' +
      getRobotEyes(m) + ledMouth + getBadgeProp(m) +
      '</svg>'
    );
  }

  function render(container, mood, speaking, charId) {
    if (!container) return;
    var m = mood || 'happy';
    var cid = charId || 'rabbit';
    if (cid === 'owl') container.innerHTML = renderOwlSvg(m, speaking);
    else if (cid === 'robot') container.innerHTML = renderRobotSvg(m, speaking);
    else container.innerHTML = renderRabbitSvg(m, speaking);
  }

  var api = { render: render, getMeta: getMeta, META: META };
  global.AgentAvatar = api;
  global.RabbitAvatar = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : global);
