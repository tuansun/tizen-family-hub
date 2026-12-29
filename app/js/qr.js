(function (global) {
  var EXP = new Array(512);
  var LOG = new Array(256);
  var x = 1;
  for (var i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (var j = 255; j < 512; j++) {
    EXP[j] = EXP[j - 255];
  }

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return EXP[LOG[a] + LOG[b]];
  }

  function rsGeneratorPoly(degree) {
    var poly = [1];
    for (var i = 0; i < degree; i++) {
      var next = new Array(poly.length + 1);
      for (var k = 0; k < next.length; k++) next[k] = 0;
      for (var p = 0; p < poly.length; p++) {
        next[p] ^= poly[p];
        next[p + 1] ^= gfMul(poly[p], EXP[i]);
      }
      poly = next;
    }
    return poly;
  }

  function rsComputeEc(data, ecCount) {
    var gen = rsGeneratorPoly(ecCount);
    var res = new Array(ecCount);
    for (var i = 0; i < ecCount; i++) res[i] = 0;
    for (var d = 0; d < data.length; d++) {
      var factor = data[d] ^ res[0];
      res.shift();
      res.push(0);
      if (factor !== 0) {
        for (var j = 0; j < ecCount; j++) {
          res[j] ^= gfMul(gen[j + 1], factor);
        }
      }
    }
    return res;
  }

  function getFormatBits(ecLevelBits, mask) {
    var data = (ecLevelBits << 3) | mask;
    var d = data << 10;
    for (var i = 4; i >= 0; i--) {
      if ((d >> (i + 10)) & 1) d ^= (0x537 << i);
    }
    return ((data << 10) | d) ^ 0x5412;
  }

  function buildQrMatrixV3L(text) {
    var SIZE = 29;
    var DATA_CAP = 55;
    var EC_COUNT = 15;
    var bytes = [];
    for (var i = 0; i < text.length && bytes.length < 53; i++) {
      bytes.push(text.charCodeAt(i) & 0xff);
    }

    var bits = [];
    function pushBits(val, len) {
      for (var b = len - 1; b >= 0; b--) bits.push((val >> b) & 1);
    }
    pushBits(4, 4);
    pushBits(bytes.length, 8);
    for (var c = 0; c < bytes.length; c++) pushBits(bytes[c], 8);
    pushBits(0, Math.min(4, DATA_CAP * 8 - bits.length));
    while (bits.length % 8 !== 0) bits.push(0);

    var codewords = [];
    for (var bi = 0; bi < bits.length; bi += 8) {
      var val = 0;
      for (var k = 0; k < 8; k++) val = (val << 1) | bits[bi + k];
      codewords.push(val);
    }
    var padToggle = true;
    while (codewords.length < DATA_CAP) {
      codewords.push(padToggle ? 0xec : 0x11);
      padToggle = !padToggle;
    }

    var ec = rsComputeEc(codewords, EC_COUNT);
    var full = codewords.concat(ec);

    var mat = [];
    var isFunc = [];
    for (var r = 0; r < SIZE; r++) {
      mat.push(new Array(SIZE));
      isFunc.push(new Array(SIZE));
      for (var col = 0; col < SIZE; col++) {
        mat[r][col] = 0;
        isFunc[r][col] = false;
      }
    }

    function setMod(r, c, dark) {
      if (r < 0 || r >= SIZE || c < 0 || c >= SIZE) return;
      mat[r][c] = dark ? 1 : 0;
      isFunc[r][c] = true;
    }

    function drawFinder(r0, c0) {
      for (var dr = -1; dr <= 7; dr++) {
        for (var dc = -1; dc <= 7; dc++) {
          var inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
          var onBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
          var inCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
          setMod(r0 + dr, c0 + dc, inOuter && (onBorder || inCenter));
        }
      }
    }
    drawFinder(0, 0);
    drawFinder(0, SIZE - 7);
    drawFinder(SIZE - 7, 0);

    for (var ar = -2; ar <= 2; ar++) {
      for (var ac = -2; ac <= 2; ac++) {
        var dark = Math.max(Math.abs(ar), Math.abs(ac)) !== 1;
        setMod(22 + ar, 22 + ac, dark);
      }
    }

    for (var t = 8; t < SIZE - 8; t++) {
      setMod(6, t, t % 2 === 0);
      setMod(t, 6, t % 2 === 0);
    }

    var fmt = getFormatBits(1, 0);
    var coords1 = [
      [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
      [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]
    ];
    var coords2 = [
      [28, 8], [27, 8], [26, 8], [25, 8], [24, 8], [23, 8], [22, 8],
      [8, 21], [8, 22], [8, 23], [8, 24], [8, 25], [8, 26], [8, 27], [8, 28]
    ];
    for (var f = 0; f < 15; f++) {
      var bit = (fmt >> (14 - f)) & 1;
      setMod(coords1[f][0], coords1[f][1], bit === 1);
      setMod(coords2[f][0], coords2[f][1], bit === 1);
    }
    setMod(21, 8, true);

    var bitIdx = 0;
    var up = true;
    for (var colRight = SIZE - 1; colRight > 0; colRight -= 2) {
      if (colRight === 6) colRight--;
      for (var step = 0; step < SIZE; step++) {
        var row = up ? (SIZE - 1 - step) : step;
        for (var dx = 0; dx < 2; dx++) {
          var cc = colRight - dx;
          if (!isFunc[row][cc]) {
            var bVal = 0;
            if (bitIdx < full.length * 8) {
              bVal = (full[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1;
            }
            bitIdx++;
            if ((row + cc) % 2 === 0) bVal ^= 1;
            mat[row][cc] = bVal;
          }
        }
      }
      up = !up;
    }
    return mat;
  }

  function renderToCanvas(canvas, text, pxSize) {
    if (!canvas) return;
    var mat = buildQrMatrixV3L(String(text || ''));
    var quiet = 3;
    var totalMods = mat.length + quiet * 2;
    var size = pxSize || 240;
    canvas.width = size;
    canvas.height = size;
    var ctx = canvas.getContext('2d');
    var scale = size / totalMods;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#0f172a';
    for (var r = 0; r < mat.length; r++) {
      for (var c = 0; c < mat.length; c++) {
        if (mat[r][c]) {
          ctx.fillRect(
            Math.floor((c + quiet) * scale),
            Math.floor((r + quiet) * scale),
            Math.ceil(scale),
            Math.ceil(scale)
          );
        }
      }
    }
  }

  global.MiniQR = { renderToCanvas: renderToCanvas };
})(window);
