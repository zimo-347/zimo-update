/* 纯 JS SHA-256 / HMAC / PBKDF2（不依赖 WebCrypto，file:// 下也能用） */
(function (global) {
  var K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];

  function rotr(x, n) { return (x >>> n) | (x << (32 - n)); }

  var _B = new Uint8Array(1024);
  var _W = new Int32Array(64);

  function sha256(bytes) {
    var l = bytes.length;
    var total = ((l + 9 + 63) >> 6) << 6;
    var buf;
    if (total <= _B.length) {
      buf = _B;
      for (var z = 0; z < total; z++) buf[z] = 0;
    } else {
      buf = new Uint8Array(total);
    }
    buf.set(bytes);
    buf[l] = 0x80;
    var bitLenHi = Math.floor(l / 536870912);
    var bitLenLo = (l << 3) >>> 0;
    buf[total - 8] = (bitLenHi >>> 24) & 255;
    buf[total - 7] = (bitLenHi >>> 16) & 255;
    buf[total - 6] = (bitLenHi >>> 8) & 255;
    buf[total - 5] = bitLenHi & 255;
    buf[total - 4] = (bitLenLo >>> 24) & 255;
    buf[total - 3] = (bitLenLo >>> 16) & 255;
    buf[total - 2] = (bitLenLo >>> 8) & 255;
    buf[total - 1] = bitLenLo & 255;

    var h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a,
        h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
    var w = _W;

    for (var off = 0; off < total; off += 64) {
      for (var i = 0; i < 16; i++) {
        var j = off + i * 4;
        w[i] = (buf[j] << 24) | (buf[j + 1] << 16) | (buf[j + 2] << 8) | buf[j + 3];
      }
      for (var i2 = 16; i2 < 64; i2++) {
        var x = w[i2 - 15], y = w[i2 - 2];
        var s0 = rotr(x, 7) ^ rotr(x, 18) ^ (x >>> 3);
        var s1 = rotr(y, 17) ^ rotr(y, 19) ^ (y >>> 10);
        w[i2] = (w[i2 - 16] + s0 + w[i2 - 7] + s1) | 0;
      }
      var a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (var i3 = 0; i3 < 64; i3++) {
        var S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        var ch = (e & f) ^ (~e & g);
        var t1 = (h + S1 + ch + K[i3] + w[i3]) | 0;
        var S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var t2 = (S0 + maj) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0;
        d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0;
      h4 = (h4 + e) | 0; h5 = (h5 + f) | 0; h6 = (h6 + g) | 0; h7 = (h7 + h) | 0;
    }
    var out = new Uint8Array(32);
    var hs = [h0, h1, h2, h3, h4, h5, h6, h7];
    for (var i4 = 0; i4 < 8; i4++) {
      out[i4 * 4] = (hs[i4] >>> 24) & 255;
      out[i4 * 4 + 1] = (hs[i4] >>> 16) & 255;
      out[i4 * 4 + 2] = (hs[i4] >>> 8) & 255;
      out[i4 * 4 + 3] = hs[i4] & 255;
    }
    return out;
  }

  function pbkdf2(pwdBytes, saltBytes, iters, keyLen) {
    /* 预计算 HMAC 的 ipad / opad，循环里只拼消息，速度提升 3~4 倍 */
    var block = 64;
    var key = pwdBytes.length > block ? sha256(pwdBytes) : pwdBytes;
    var kb = new Uint8Array(block);
    kb.set(key);
    var ipad = new Uint8Array(block);
    var opad = new Uint8Array(block);
    for (var q = 0; q < block; q++) {
      ipad[q] = kb[q] ^ 0x36;
      opad[q] = kb[q] ^ 0x5c;
    }
    var inner = new Uint8Array(block + 32);
    var outer = new Uint8Array(block + 32);
    inner.set(ipad);
    outer.set(opad);

    function round32(msg32) {
      inner.set(msg32, block);
      var h1 = sha256(inner);
      outer.set(h1, block);
      return sha256(outer);
    }

    var parts = [];
    var idx = 1;
    while (parts.length * 32 < keyLen) {
      var msg = new Uint8Array(saltBytes.length + 4);
      msg.set(saltBytes);
      msg[saltBytes.length] = (idx >>> 24) & 255;
      msg[saltBytes.length + 1] = (idx >>> 16) & 255;
      msg[saltBytes.length + 2] = (idx >>> 8) & 255;
      msg[saltBytes.length + 3] = idx & 255;
      var u = hmacWithPad(ipad, opad, msg);
      var t = new Uint8Array(u);
      for (var i = 1; i < iters; i++) {
        u = round32(u);
        for (var j = 0; j < 32; j++) t[j] ^= u[j];
      }
      parts.push(t);
      idx++;
    }
    var out = new Uint8Array(keyLen);
    for (var p = 0; p < parts.length && p * 32 < keyLen; p++) out.set(parts[p].subarray(0, Math.min(32, keyLen - p * 32)), p * 32);
    return out;
  }

  function hmacWithPad(ipad, opad, msg) {
    var block = 64;
    var buf = new Uint8Array(block + msg.length);
    buf.set(ipad);
    buf.set(msg, block);
    var h1 = sha256(buf);
    var buf2 = new Uint8Array(block + 32);
    buf2.set(opad);
    buf2.set(h1, block);
    return sha256(buf2);
  }

  function hmac(key, msg) {
    var block = 64;
    if (key.length > block) key = sha256(key);
    var k = new Uint8Array(block);
    k.set(key);
    var ipad = new Uint8Array(block), opad = new Uint8Array(block);
    for (var i = 0; i < block; i++) {
      ipad[i] = k[i] ^ 0x36;
      opad[i] = k[i] ^ 0x5c;
    }
    return hmacWithPad(ipad, opad, msg);
  }

  function pbkdf2(pwdBytes, saltBytes, iters, keyLen) {
    var parts = [];
    var block = 1;
    while (parts.length * 32 < keyLen) {
      var msg = new Uint8Array(saltBytes.length + 4);
      msg.set(saltBytes);
      msg[saltBytes.length] = (block >>> 24) & 255;
      msg[saltBytes.length + 1] = (block >>> 16) & 255;
      msg[saltBytes.length + 2] = (block >>> 8) & 255;
      msg[saltBytes.length + 3] = block & 255;
      var u = hmac(pwdBytes, msg);
      var t = new Uint8Array(u);
      for (var i = 1; i < iters; i++) {
        u = hmac(pwdBytes, u);
        for (var j = 0; j < 32; j++) t[j] ^= u[j];
      }
      parts.push(t);
      block++;
    }
    var out = new Uint8Array(keyLen);
    for (var p = 0; p < parts.length && p * 32 < keyLen; p++) out.set(parts[p].subarray(0, Math.min(32, keyLen - p * 32)), p * 32);
    return out;
  }

  function utf8(str) {
    if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(str);
    var s = unescape(encodeURIComponent(str));
    var a = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
    return a;
  }

  function hex(bytes) {
    var s = "";
    for (var i = 0; i < bytes.length; i++) s += (bytes[i] < 16 ? "0" : "") + bytes[i].toString(16);
    return s;
  }

  function fromHex(h) {
    h = String(h || "");
    var n = h.length >> 1;
    var a = new Uint8Array(n);
    for (var i = 0; i < n; i++) a[i] = parseInt(h.substr(i * 2, 2), 16) || 0;
    return a;
  }

  global.ZHash = {
    sha256: sha256,
    hmac: hmac,
    pbkdf2: pbkdf2,
    utf8: utf8,
    hex: hex,
    fromHex: fromHex,
    /* 生成：pbkdf2$iters$salt$hash，与旧站格式一致 */
    makePwd: function (pwd, iters) {
      iters = iters || 100000;
      var salt = new Uint8Array(8);
      for (var i = 0; i < 8; i++) salt[i] = Math.floor(Math.random() * 256);
      var saltHex = hex(salt);
      var h = pbkdf2(utf8(pwd), utf8(saltHex), iters, 32);
      return "pbkdf2$" + iters + "$" + saltHex + "$" + hex(h);
    },
    /* 校验：支持 pbkdf2$iters$salt$hash 与旧式 salt 字段（盐按字符串/hex 两种形态都试） */
    checkPwd: function (pwd, stored, saltField) {
      stored = String(stored || "");
      var self = this;
      function trySalt(saltBytes, iters, want) {
        var got = hex(pbkdf2(utf8(pwd), saltBytes, iters, 32));
        return got === want;
      }
      if (stored.indexOf("pbkdf2$") === 0) {
        var parts = stored.split("$");
        var iters = parseInt(parts[1], 10) || 100000;
        var salt = parts[2] || "";
        var want = (parts[3] || "").toLowerCase();
        if (!want) return false;
        if (trySalt(utf8(salt), iters, want)) return true;
        if (salt && /^[0-9a-fA-F]+$/.test(salt) && salt.length % 2 === 0) {
          if (trySalt(fromHex(salt), iters, want)) return true;
        }
        return false;
      }
      /* 旧式：salt 字段 + 明文哈希 */
      var salt2 = saltField || "";
      var want2 = stored.toLowerCase();
      if (want2.length >= 32) {
        if (trySalt(utf8(salt2), 100000, want2)) return true;
        if (salt2 && /^[0-9a-fA-F]+$/.test(salt2) && salt2.length % 2 === 0) {
          if (trySalt(fromHex(salt2), 100000, want2)) return true;
        }
        /* 有的老实现是 sha256(pwd + salt) */
        if (hex(sha256(utf8(pwd + salt2))) === want2) return true;
        if (hex(sha256(utf8(salt2 + pwd))) === want2) return true;
      }
      return false;
    }
  };
})(window);
