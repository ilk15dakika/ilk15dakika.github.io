/*
 * kent3b.js — 3B mahallenin sabit parçaları: zemin, sokaklar, binalar, ağaçlar, araçlar
 *
 * Bina tabanı OpenStreetMap çizimidir; yükseklik = kat sayısı × kat yüksekliği (modelle aynı).
 * Sokak genişliği, zemin katın açık/kapalı oluşu ve park eden araç sıraları proje verisinden gelir.
 * Pencere, cephe rengi, çatı biçimi, ağaç ve araç modelleri yalnızca görseldir; hesaba girmez.
 *
 * Koordinat: hesaplar metre cinsinden (doğu, kuzey) yapılır. three.js'te bunun karşılığı
 * (x, yükseklik, -kuzey) noktasıdır.
 */
var Kent3B = (function () {
  var ayar = { zayif: false };      // ekran kartı hızlandırması yoksa gorunum3b.js true yapar
  function keskin(n) { return ayar.zayif ? 1 : n; }

  // ---------------------------------------------------------------- yardımcılar

  // Metinden 0–1 arası sabit bir sayı üretir (aynı bina her açılışta aynı renkte olsun)
  function karma(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    h ^= h >>> 13; h = Math.imul(h, 1540483477); h ^= h >>> 15;
    return (h >>> 0) / 4294967296;
  }
  function renk(kod) { return new THREE.Color(kod).convertSRGBToLinear(); }
  function uzunluk(a, b) { return Math.sqrt((a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1])); }
  function orta(a, b) { return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }

  function icinde(P, x, y) {
    var ic = false;
    for (var i = 0, j = P.length - 1; i < P.length; j = i++) {
      var a = P[i], b = P[j];
      if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) ic = !ic;
    }
    return ic;
  }

  // Çokgeni temizler: üst üste noktalar ve düz çizgi üstündeki gereksiz köşeler atılır, yön saatin tersi yapılır
  function duzelt(P) {
    var a = 0, i, j;
    for (i = 0, j = P.length - 1; i < P.length; j = i++) a += P[j][0] * P[i][1] - P[i][0] * P[j][1];
    var R = a < 0 ? P.slice().reverse() : P.slice(), degisti = true;
    while (degisti && R.length > 3) {
      degisti = false;
      for (i = 0; i < R.length; i++) {
        var o = R[(i + R.length - 1) % R.length], b = R[i], s = R[(i + 1) % R.length], L = uzunluk(o, s);
        var d = L < 0.01 ? 0 : Math.abs((s[0] - o[0]) * (o[1] - b[1]) - (o[0] - b[0]) * (s[1] - o[1])) / L;
        if (uzunluk(b, s) < 0.15 || d < 0.2) { R.splice(i, 1); degisti = true; break; }
      }
    }
    return R;
  }

  // Çokgenin kenarlarını d metre dışarı (d < 0 ise içeri) öteler
  function otele(P, d) {
    var n = P.length, R = [];
    for (var i = 0; i < n; i++) {
      var a = P[(i + n - 1) % n], b = P[i], c = P[(i + 1) % n], L1 = uzunluk(a, b) || 1, L2 = uzunluk(b, c) || 1;
      var x1 = (b[1] - a[1]) / L1, y1 = -(b[0] - a[0]) / L1, x2 = (c[1] - b[1]) / L2, y2 = -(c[0] - b[0]) / L2;
      var f = d / Math.max(0.35, 1 + x1 * x2 + y1 * y2);
      R.push([b[0] + (x1 + x2) * f, b[1] + (y1 + y2) * f]);
    }
    return R;
  }
  function alan(P) {
    var a = 0;
    for (var i = 0, j = P.length - 1; i < P.length; j = i++) a += P[j][0] * P[i][1] - P[i][0] * P[j][1];
    return a / 2;
  }

  // Yakındaki nesneleri hızlı bulmak için kareli dizin
  function Izgara(boy) { this.boy = boy; this.h = new Map(); }
  Izgara.prototype.ekle = function (x0, y0, x1, y1, v) {
    for (var gx = Math.floor(x0 / this.boy); gx <= Math.floor(x1 / this.boy); gx++) {
      for (var gy = Math.floor(y0 / this.boy); gy <= Math.floor(y1 / this.boy); gy++) {
        var k = (gx + 5000) * 10000 + gy + 5000, l = this.h.get(k);
        if (l) l.push(v); else this.h.set(k, [v]);
      }
    }
  };
  var BOS = [];
  Izgara.prototype.al = function (x, y) {
    return this.h.get((Math.floor(x / this.boy) + 5000) * 10000 + Math.floor(y / this.boy) + 5000) || BOS;
  };
  function sinirlar(P) {
    var s = [Infinity, Infinity, -Infinity, -Infinity];
    P.forEach(function (p) {
      s[0] = Math.min(s[0], p[0]); s[1] = Math.min(s[1], p[1]);
      s[2] = Math.max(s[2], p[0]); s[3] = Math.max(s[3], p[1]);
    });
    return s;
  }

  // Üçgenleri toplayıp tek bir çizim nesnesine çevirir (yüzlerce bina tek seferde çizilir)
  function Toplayici() { this.p = []; this.n = []; this.u = []; this.c = []; this.i = []; this.sahip = []; }
  Toplayici.prototype.nokta = function (a, nx, ny, nz, u, v, r, k) {
    this.p.push(a[0], a[2], -a[1]); this.n.push(nx, nz, -ny); this.u.push(u, v); this.c.push(r.r * k, r.g * k, r.b * k);
  };
  // Düzlemsel yüz: noktalar [doğu, kuzey, yükseklik], dışarıdan bakınca saatin tersine sıralı
  Toplayici.prototype.yuz = function (N, uvler, r, kim, koyu) {
    var a = N[0], b = N[1], c = N[2], t = this.p.length / 3;
    var ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, L = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    for (var j = 0; j < N.length; j++) this.nokta(N[j], nx / L, ny / L, nz / L, uvler[j][0], uvler[j][1], r, koyu ? koyu[j] : 1);
    for (j = 1; j < N.length - 1; j++) { this.i.push(t, t + j, t + j + 1); this.sahip.push(kim); }
  };
  // Yatay çokgen (çatı, plak)
  Toplayici.prototype.yatay = function (P, h, uvF, r, kim) {
    var t = this.p.length / 3, self = this;
    P.forEach(function (p) { var q = uvF(p[0], p[1]); self.nokta([p[0], p[1], h], 0, 0, 1, q[0], q[1], r, 1); });
    THREE.ShapeUtils.triangulateShape(P.map(function (p) { return new THREE.Vector2(p[0], p[1]); }), []).forEach(function (u) {
      self.i.push(t + u[0], t + u[1], t + u[2]); self.sahip.push(kim);
    });
  };
  Toplayici.prototype.geometri = function () {
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.p.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1));
    return g;
  };

  // ------------------------------------------------------------------ zemin

  var ALTLIK = {
    uydu: { z: 19, url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', kaynak: 'Görüntü © Esri, Maxar, Earthstar Geographics' },
    osm: { z: 18, url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', kaynak: '© OpenStreetMap katkıcıları' },
    gri: { z: 16, url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', kaynak: 'Altlık © Esri, HERE, Garmin, © OpenStreetMap katkıcıları' }
  };
  function kareX(lng, z) { return (lng + 180) / 360 * Math.pow(2, z); }
  function kareY(lat, z) { var r = lat * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * Math.pow(2, z); }
  function boylam(x, z) { return x / Math.pow(2, z) * 360 - 180; }
  function enlem(y, z) { var n = Math.PI - 2 * Math.PI * y / Math.pow(2, z); return 180 / Math.PI * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))); }

  // Ortasında delik olan dikdörtgen halka (katmanlar üst üste binmesin; zayıf ekran kartını yormaz).
  // k ve ic: [batı, güney, doğu, kuzey] metre
  function halka(k, ic) {
    var p = [], u = [], idx = [], P = 0.5;                       // yarım metre bindirme: arada çizgi görünmesin
    var l = ic ? [[k[0], k[1], k[2], ic[1] + P], [k[0], ic[3] - P, k[2], k[3]], [k[0], ic[1] + P, ic[0] + P, ic[3] - P], [ic[2] - P, ic[1] + P, k[2], ic[3] - P]] : [k];
    l.forEach(function (r) {
      var t = p.length / 3;
      [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]].forEach(function (q) { p.push(q[0], 0, -q[1]); u.push((q[0] - k[0]) / (k[2] - k[0]), (q[1] - k[1]) / (k[3] - k[1])); });
      idx.push(t, t + 1, t + 2, t, t + 2, t + 3);
    });
    var g = new THREE.BufferGeometry(), n = []; p.forEach(function (v, i) { n.push(i % 3 === 1 ? 1 : 0); });
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(idx);
    return g;
  }
  var YER_ISIK = [1.226, 1.214, 1.188];     // güneş + gök ışığının yatay yüzeydeki toplamı (uzak zeminde ışık hesabı yapılmaz)

  // Harita karelerini büyük bir resme dizip yere serer. Üç halka vardır: çalışma alanı en net,
  // çevresi daha az, ufuk en az ayrıntılıdır. degisti(): yeni kare geldi · bitti(basarili): iç halka tamam
  function Zemin(grup, proj, sinir, altlik, degisti, bitti) {
    var self = this, A = ALTLIK[altlik];
    this.kaynak = A ? A.kaynak : '';
    this.katmanlar = []; this.durdu = false; this.hazir = false;
    var UFUK = [-9000, -9000, 9000, 9000], uzak = renk(A ? '#9aa096' : '#d3d8ce'), ic = null;
    function yer(m, sira) { m.renderOrder = 1;                     // binalardan sonra: arkada kalan zemin boşuna çizilmez
      m.receiveShadow = sira === 0; grup.add(m); return m; }
    if (!A) {
      ic = [sinir[0] - 300, sinir[1] - 300, sinir[2] + 300, sinir[3] + 300];
      yer(new THREE.Mesh(halka(ic), new THREE.MeshLambertMaterial({ color: uzak })), 0);
      yer(new THREE.Mesh(halka(UFUK, ic), new THREE.MeshBasicMaterial({ color: new THREE.Color(uzak.r * YER_ISIK[0], uzak.g * YER_ISIK[1], uzak.b * YER_ISIK[2]) })), 1);
      setTimeout(function () { if (!self.durdu) bitti(true); }, 0);
      return;
    }

    var boy = Math.max(sinir[2] - sinir[0], sinir[3] - sinir[1]), z = A.z;
    var pikselM = 40075016.686 * Math.cos(proj.lat0 * Math.PI / 180) / 256;
    while (boy / (pikselM / Math.pow(2, z)) > (ayar.zayif ? 1850 : 3700)) z--;        // doku 4096 (zayıf bilgisayarda 2048) pikseli aşmasın
    var ox = (sinir[0] + sinir[2]) / 2, oy = (sinir[1] + sinir[3]) / 2;
    [[z, null], [z - 2, 780], [z - 4, 3000]].forEach(function (k, sira) {
      var s = k[1] ? [ox - k[1], oy - k[1], ox + k[1], oy + k[1]] : sinir;
      var kb = proj.latlng(s[0], s[3]), gd = proj.latlng(s[2], s[1]), zz = k[0];
      var x0 = Math.floor(kareX(kb[1], zz)), x1 = Math.floor(kareX(gd[1], zz)), y0 = Math.floor(kareY(kb[0], zz)), y1 = Math.floor(kareY(gd[0], zz));
      var c = document.createElement('canvas'); c.width = (x1 - x0 + 1) * 256; c.height = (y1 - y0 + 1) * 256;
      var cx = c.getContext('2d'); cx.fillStyle = altlik === 'uydu' ? '#8d9188' : '#e6e6e2'; cx.fillRect(0, 0, c.width, c.height);
      var A1 = proj.xy(enlem(y0, zz), boylam(x0, zz)), B1 = proj.xy(enlem(y1 + 1, zz), boylam(x1 + 1, zz));
      var doku = new THREE.CanvasTexture(c);
      doku.encoding = THREE.sRGBEncoding; doku.anisotropy = keskin(4);
      var kutu2 = [A1[0], B1[1], B1[0], A1[1]];
      var malzeme = sira ? new THREE.MeshBasicMaterial({ map: doku, color: new THREE.Color(YER_ISIK[0], YER_ISIK[1], YER_ISIK[2]) }) : new THREE.MeshLambertMaterial({ map: doku });
      var m = yer(new THREE.Mesh(halka(kutu2, ic), malzeme), sira);
      ic = kutu2;
      self.katmanlar.push({ z: zz, x0: x0, y0: y0, x1: x1, y1: y1, c: c, cx: cx, doku: doku, mesh: m, kb: A1, gd: B1, kirli: false });
    });
    yer(new THREE.Mesh(halka(UFUK, ic), new THREE.MeshBasicMaterial({ color: uzak })), 3);

    // Kareler: önce orta halka (hızlıca bir zemin görünsün), sonra içten dışa ayrıntı
    var isler = [];
    self.katmanlar.forEach(function (k, sira) {
      for (var x = k.x0; x <= k.x1; x++) for (var y = k.y0; y <= k.y1; y++) {
        var dx = x + 0.5 - (k.x0 + k.x1 + 1) / 2, dy = y + 0.5 - (k.y0 + k.y1 + 1) / 2;
        isler.push({ k: k, x: x, y: y, o: [1000, 0, 2000][sira] + Math.sqrt(dx * dx + dy * dy), ic: sira === 0 });
      }
    });
    isler.sort(function (a, b) { return a.o - b.o; });
    var kalan = isler.length, icKalan = isler.filter(function (i) { return i.ic; }).length, icHata = 0, icTop = icKalan, sonYukleme = 0, bekleyen = null;
    function tazele(hemen) {
      if (self.durdu) return;
      var simdi = Date.now();
      // Büyük resmi ekran kartına yollamak pahalıdır: kareler geldikçe değil, en çok 1,5 saniyede bir yenilenir
      if (!hemen && simdi - sonYukleme < 1500) { if (!bekleyen) bekleyen = setTimeout(function () { bekleyen = null; tazele(true); }, 1500); return; }
      sonYukleme = simdi;
      self.katmanlar.forEach(function (k) { if (k.kirli) { k.kirli = false; k.doku.needsUpdate = true; } });
      degisti();
    }
    function bitir(is, tamam) {
      kalan--;
      if (is.ic) { icKalan--; if (!tamam) icHata++; }
      if (self.durdu) return;
      if (tamam) { is.k.kirli = true; }
      if (is.ic && icKalan === 0) { self.hazir = icHata < icTop * 0.5; tazele(true); bitti(self.hazir); }
      else tazele(kalan === 0);
      siradaki();
    }
    function siradaki() {
      if (self.durdu || !isler.length) return;
      var is = isler.shift(), im = new Image();
      im.crossOrigin = 'anonymous';
      im.onload = function () { if (altlik === 'uydu') is.k.cx.filter = 'brightness(1.22) contrast(.88) saturate(.92)'; is.k.cx.drawImage(im, (is.x - is.k.x0) * 256, (is.y - is.k.y0) * 256, 256, 256); bitir(is, true); };
      im.onerror = function () { bitir(is, false); };
      im.src = A.url.replace('{z}', is.k.z).replace('{x}', is.x).replace('{y}', is.y);
    }
    for (var e = 0; e < 8; e++) siradaki();     // aynı anda en çok 8 istek
  }
  // Uydu resminin küçültülmüş kopyası: bir noktanın ortalama rengini hızlı okumak için (~1,8 m/piksel)
  Zemin.prototype.renkOkuyucu = function () {
    var k = this.katmanlar[0];
    if (!k || !this.hazir) return null;
    var b0 = ayar.zayif ? 4 : 8, w = Math.round(k.c.width / b0), h = Math.round(k.c.height / b0), c = document.createElement('canvas');
    c.width = w; c.height = h;
    var cx = c.getContext('2d'); cx.imageSmoothingQuality = 'high'; cx.drawImage(k.c, 0, 0, w, h);
    var v;
    try { v = cx.getImageData(0, 0, w, h).data; } catch (e) { return null; }
    var x0 = k.kb[0], y1 = k.kb[1], sx = w / (k.gd[0] - k.kb[0]), sy = h / (k.kb[1] - k.gd[1]);
    return function (x, y) {
      var a = Math.floor((x - x0) * sx), b = Math.floor((y1 - y) * sy);
      if (a < 0 || b < 0 || a >= w || b >= h) return null;
      var i = (b * w + a) * 4;
      return [v[i], v[i + 1], v[i + 2]];
    };
  };
  Zemin.prototype.sil = function () {
    this.durdu = true;
    this.katmanlar.forEach(function (k) { k.doku.dispose(); k.mesh.material.dispose(); });      // nesneleri sahneden gorunum3b.js siler
  };

  // --------------------------------------------------------------- cephe dokusu

  // 8 sütun × 8 satırlık pencere resmi. Satır 0–4: üst katlar · 5: penceresiz duvar ·
  // 6: kapalı zemin kat · 7: açık zemin kat (dükkân/otopark). Duvar rengi sonradan çarpılır.
  var HUCRE = 128;
  function cepheResmi(hasarli) {
    var c = document.createElement('canvas'); c.width = c.height = HUCRE * 8;
    var x = c.getContext('2d'), r = Model.rastgele(hasarli ? 77 : 41);
    function d(renkK, a, b, w, h) { x.fillStyle = renkK; x.fillRect(a, b, w, h); }
    function cam(a, b, w, h) {
      var kirik = hasarli && r() < 0.45;
      d('#ffffff', a - 4, b - 4, w + 8, h + 8);
      var g = x.createLinearGradient(a, b, a + w * 0.4, b + h);
      if (kirik) { g.addColorStop(0, '#15191d'); g.addColorStop(1, '#0c0e10'); }
      else { g.addColorStop(0, '#8fa9bb'); g.addColorStop(0.45, '#4c6071'); g.addColorStop(1, '#2d3a46'); }
      x.fillStyle = g; x.fillRect(a, b, w, h);
      if (!kirik && r() < 0.6) { x.fillStyle = 'rgba(240,232,215,' + (0.35 + 0.4 * r()) + ')'; var pw = w * (0.25 + 0.3 * r()); x.fillRect(r() < 0.5 ? a : a + w - pw, b, pw, h); }
      d('#ffffff', a + w / 2 - 1.5, b, 3, h);
      d('rgba(0,0,0,.22)', a - 6, b + h + 4, w + 12, 4); d('#ffffff', a - 6, b + h + 1, w + 12, 4);
    }
    function catlak(a, b) {
      x.strokeStyle = 'rgba(35,25,18,.85)';
      for (var t = 0; t < 2; t++) {
        x.lineWidth = 1.5 + 2.5 * r(); x.beginPath();
        var sx = a + (t ? 124 : 4), sy = b + 6; x.moveTo(sx, sy);
        for (var s = 1; s <= 7; s++) x.lineTo(sx + (t ? -1 : 1) * s * 17 + (r() - 0.5) * 14, sy + s * 16.5 + (r() - 0.5) * 12);
        x.stroke();
      }
    }
    var TUR = ['pencere', 'balkon', 'pencere', 'kucuk', 'pencere', 'balkon', 'genis', 'klima'];
    for (var s = 0; s < 8; s++) for (var k = 0; k < 8; k++) {
      var a = k * HUCRE, b = s * HUCRE;
      d('#f6f4f0', a, b, HUCRE, HUCRE);
      for (var n = 0; n < 26; n++) d('rgba(90,75,60,' + (0.03 * r()) + ')', a + r() * 110, b + r() * 110, 6 + r() * 26, 4 + r() * 22);
      if (s < 5) {
        d('rgba(70,60,50,.20)', a, b + HUCRE - 4, HUCRE, 4); d('rgba(255,255,255,.7)', a, b, HUCRE, 2);
        var t = TUR[k];
        if (t === 'pencere' || t === 'klima') cam(a + 36, b + 30, 56, 62);
        if (t === 'klima') { d('#dfe3e6', a + 92, b + 78, 26, 20); d('#9aa3aa', a + 96, b + 82, 18, 12); }
        if (t === 'genis') cam(a + 20, b + 30, 88, 60);
        if (t === 'kucuk') cam(a + 50, b + 34, 28, 32);
        if (t === 'balkon') {
          var g = x.createLinearGradient(0, b + 10, 0, b + 122); g.addColorStop(0, '#55585c'); g.addColorStop(1, '#8b8d8f');
          x.fillStyle = g; x.fillRect(a + 8, b + 12, 112, 110);
          cam(a + 28, b + 26, 40, 90); cam(a + 78, b + 34, 28, 44);
          d('#efeeea', a + 4, b + 78, 120, 5);
          for (var q = 0; q < 15; q++) d('#e2e1dc', a + 6 + q * 8, b + 82, 3, 38);
          d('#f7f6f2', a + 2, b + 118, 124, 8);
        }
        if (hasarli && r() < 0.6) catlak(a, b);
      } else if (s === 5) {
        for (n = 0; n < 5; n++) d('rgba(80,70,60,.05)', a + r() * 120, b, 3 + r() * 8, HUCRE);
        if (hasarli && k % 2) catlak(a, b);
      } else if (s === 6) {
        if (k === 2 || k === 6) {
          d('#6b5a4a', a + 34, b + 26, 60, 102); d('#2c2622', a + 39, b + 32, 24, 90); d('#3a332d', a + 66, b + 32, 24, 90);
          d('#dcd8d0', a + 24, b + 14, 80, 9); d('rgba(0,0,0,.25)', a + 24, b + 23, 80, 4);
        } else {
          cam(a + 36, b + 34, 56, 52);
          x.strokeStyle = 'rgba(40,40,40,.65)'; x.lineWidth = 2;
          for (q = 0; q <= 6; q++) { x.beginPath(); x.moveTo(a + 36 + q * 9.3, b + 34); x.lineTo(a + 36 + q * 9.3, b + 86); x.stroke(); }
        }
        d('rgba(95,85,75,.45)', a, b + 108, HUCRE, 20); d('rgba(70,60,50,.25)', a, b, HUCRE, 4);
        if (hasarli) catlak(a, b);
      } else {
        g = x.createLinearGradient(0, b + 30, 0, b + 128); g.addColorStop(0, '#4b5a66'); g.addColorStop(1, '#1d252c');
        x.fillStyle = g; x.fillRect(a + 6, b + 34, 116, 90);
        d('rgba(255,222,160,' + (0.18 + 0.25 * r()) + ')', a + 12, b + 44, 104, 40);
        d('#e9e9e6', a + 62, b + 34, 4, 90); d('#ffffff', a + 4, b + 14, 120, 12);
        for (q = 0; q < 8; q++) d(q % 2 ? '#ffffff' : '#c9c9c6', a + q * 16, b + 26, 16, 12);
        d('rgba(0,0,0,.3)', a, b + 38, HUCRE, 4);
        if (hasarli) catlak(a, b);
      }
    }
    var doku = new THREE.CanvasTexture(c);
    doku.wrapS = THREE.RepeatWrapping; doku.encoding = THREE.sRGBEncoding; doku.anisotropy = keskin(8);
    return doku;
  }
  // Çatı dokuları: kiremit sıraları ve düz (beton) çatı. Renkleri sonradan çarpılır.
  function catiDokusu(kiremit) {
    var c = document.createElement('canvas'), x = c.getContext('2d'), r = Model.rastgele(kiremit ? 3 : 4), i, j;
    c.width = c.height = 256; x.fillStyle = '#f1f1f1'; x.fillRect(0, 0, 256, 256);
    if (kiremit) {
      for (j = 0; j < 8; j++) for (i = 0; i < 16; i++) {
        var a = i * 16, b = j * 32, k = Math.round(205 + 50 * r()), g = x.createLinearGradient(a, 0, a + 16, 0);
        g.addColorStop(0, 'rgb(' + (k - 62) + ',' + (k - 62) + ',' + (k - 62) + ')'); g.addColorStop(0.5, 'rgb(' + k + ',' + k + ',' + k + ')'); g.addColorStop(1, 'rgb(' + (k - 62) + ',' + (k - 62) + ',' + (k - 62) + ')');
        x.fillStyle = g; x.fillRect(a, b, 16, 32); x.fillStyle = 'rgba(0,0,0,.34)'; x.fillRect(a, b + 28, 16, 4);
      }
    } else {
      for (i = 0; i < 260; i++) { x.fillStyle = 'rgba(' + (r() < 0.5 ? '0,0,0,' : '255,255,255,') + 0.05 * r() + ')'; x.fillRect(r() * 256, r() * 256, 8 + 50 * r(), 6 + 40 * r()); }
      x.strokeStyle = 'rgba(0,0,0,.13)'; x.lineWidth = 2; for (i = 0; i <= 256; i += 64) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 256); x.stroke(); }
    }
    var doku = new THREE.CanvasTexture(c);
    doku.wrapS = doku.wrapT = THREE.RepeatWrapping; doku.encoding = THREE.sRGBEncoding; doku.anisotropy = keskin(8);
    return doku;
  }
  var malz = null;
  function malzemeler() {
    if (!malz) {
      malz = {
        cephe: new THREE.MeshLambertMaterial({ map: cepheResmi(false), vertexColors: true }),
        cepheHasarli: new THREE.MeshLambertMaterial({ map: cepheResmi(true), vertexColors: true }),
        kiremit: new THREE.MeshLambertMaterial({ map: catiDokusu(true), vertexColors: true, side: THREE.DoubleSide }),
        cati: new THREE.MeshLambertMaterial({ map: catiDokusu(false), vertexColors: true, side: THREE.DoubleSide }),
        duz: new THREE.MeshLambertMaterial({ vertexColors: true })
      };
    }
    return malz;
  }

  // ------------------------------------------------------------------- binalar

  var MODUL = 3;                         // cephede bir pencere aralığı (m)
  var CEPHE = ['#ece0cc', '#f3e9d6', '#e2d6c6', '#eccfa9', '#dcc4a6', '#ead9cd', '#d3dadd', '#dde2e5', '#e7ccba', '#f3dcb6', '#d2c4b2', '#e0dad0', '#d7b99a', '#eac99e', '#c6cfd3', '#e9b99a'];
  var ZEMIN_KAT_KOYU = 0.74;
  var CEVRE_KAT = 2;                     // çalışma alanı dışındaki binaların temsilî kat sayısı

  // Projedeki binaları çizime hazırlar: taban, yükseklik, bitişik duvarlar, sabit renk
  function binaHazirla(proje, proj) {
    var P = proje.parametreler, D = new Izgara(20), cevre = [], bina = [];
    proje.binalar.forEach(function (b, i) {
      var poly = duzelt(b.poly.map(function (g) { return proj.xy(g[0], g[1]); }));
      var kat = b.kat || P.varsayilanKat, h = karma(b.id);
      bina.push({
        i: i, id: b.id, v: b, P: poly, kat: kat, kh: P.katYuksekligi, H: kat * P.katYuksekligi, kiremit: false, sapma: Math.floor(h * 8),
        merkez: Geo.poligonMerkez(poly), alan: Math.abs(alan(poly)),
        cephe: renk(b.kullanim === 'okul' ? '#e0a06a' : b.kullanim === 'ibadet' ? '#e9e6df' : CEPHE[Math.floor(h * CEPHE.length)])
      });
    });
    (proje.cevre || []).forEach(function (b) {
      var poly = duzelt(b.poly.map(function (g) { return proj.xy(g[0], g[1]); })), a = Math.abs(alan(poly));
      cevre.push({ i: -1, P: poly, H: (b.kat || CEVRE_KAT) * P.katYuksekligi, alan: a });   // yüksekliği bilinmiyor: hepsi aynı boyda
    });
    bina.concat(cevre).forEach(function (b) { var s = sinirlar(b.P); D.ekle(s[0] - 2, s[1] - 2, s[2] + 2, s[3] + 2, b); });
    // Bitişik nizam: 1,2 m ötesinde başka bina olan duvarda pencere çizilmez
    bina.forEach(function (b) {
      b.kor = b.P.map(function (p, j) {
        var q = b.P[(j + 1) % b.P.length], L = uzunluk(p, q) || 1, m = orta(p, q), nx = (q[1] - p[1]) / L, ny = -(q[0] - p[0]) / L;
        return [0.5, 1.2].some(function (d) {
          var x = m[0] + nx * d, y = m[1] + ny * d;
          return D.al(x, y).some(function (o) { return o !== b && icinde(o.P, x, y); });
        });
      });
    });
    return { bina: bina, cevre: cevre, dizin: D };
  }

  function duvarlar(T, b, r, taban) {
    var P = b.P, n = P.length, kh = b.kh, B = 1 / 8, bosV0 = 1 - 5.9 * B, bosV1 = 1 - 5.1 * B, h0 = taban || 0;
    for (var j = 0; j < n; j++) {
      var p = P[j], q = P[(j + 1) % n], L = uzunluk(p, q);
      if (L < 0.05) continue;
      function dik(alt, ust, u0, v0, u1, v1, k0, k1) {
        T.yuz([[p[0], p[1], alt], [q[0], q[1], alt], [q[0], q[1], ust], [p[0], p[1], ust]], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], r, b.i, [k0, k0, k1, k1]);
      }
      if (b.kor[j] || L < 1.7) { dik(h0, h0 + b.H, 0, bosV0, L / 24, bosV1, ZEMIN_KAT_KOYU, 0.97); continue; }
      var m = Math.max(1, Math.round(L / MODUL)), u = ((b.sapma + j * 3) % 8) * B, satir = b.v.yumusakKat ? 7 : 6;
      dik(h0, h0 + kh, u, 1 - (satir + 1) * B + 0.002, u + m * B, 1 - satir * B - 0.002, ZEMIN_KAT_KOYU, 0.92);
      for (var k = 1; k < b.kat; k += 5) {
        var say = Math.min(5, b.kat - k);
        dik(h0 + k * kh, h0 + (k + say) * kh, u, 1 - 5 * B, u + m * B, 1 - (5 - say) * B, 0.94, 1);
      }
    }
  }

  // Yönü verilen kutu (baca, çatıdaki merdiven kulesi)
  function kutu(T, x, y, yx, yy, en, boy, h0, h1, r, kim) {
    var K = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(function (k) { return [x + yx * k[0] * en / 2 - yy * k[1] * boy / 2, y + yy * k[0] * en / 2 + yx * k[1] * boy / 2]; });
    var u = [0.15, 1 - 5.5 / 8], U = [u, u, u, u];
    K.forEach(function (p, j) { var q = K[(j + 1) % 4]; T.yuz([[p[0], p[1], h0], [q[0], q[1], h0], [q[0], q[1], h1], [p[0], p[1], h1]], U, r, kim, [0.8, 0.8, 1, 1]); });
    T.yuz(K.map(function (p) { return [p[0], p[1], h1]; }), U, r, kim);
  }

  function kiremitCati(T, D, b, r) {
    var S = otele(b.P, 0.35), H = b.H, i = b.i, baca = renk('#cdbfae');
    // Kiremit sıraları saçak kenarına (ilk iki nokta) paralel uzanır
    function yuz(N) {
      var a = N[0], e = uzunluk(a, N[1]) || 1, ex = (N[1][0] - a[0]) / e, ey = (N[1][1] - a[1]) / e;
      T.yuz(N, N.map(function (p) { var dx = p[0] - a[0], dy = p[1] - a[1], u = dx * ex + dy * ey, y = -dx * ey + dy * ex, z = p[2] - a[2]; return [u / 3.2, Math.sqrt(y * y + z * z) / 2.6]; }), r, i);
    }
    function h(p, y) { return [p[0], p[1], y]; }
    if (S.length === 4) {
      if (uzunluk(S[0], S[1]) + uzunluk(S[2], S[3]) > uzunluk(S[1], S[2]) + uzunluk(S[3], S[0])) S = [S[1], S[2], S[3], S[0]];
      var kisa = (uzunluk(S[0], S[1]) + uzunluk(S[2], S[3])) / 2, a = orta(S[0], S[1]), c = orta(S[2], S[3]), uzun = uzunluk(a, c) || 1;
      var t = Math.min(0.48, kisa / 2 / uzun * 0.9), y = H + Math.min(3.4, kisa / 2 * 0.42);
      var m0 = [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t, y], m1 = [c[0] + (a[0] - c[0]) * t, c[1] + (a[1] - c[1]) * t, y];
      yuz([h(S[0], H), h(S[1], H), m0]); yuz([h(S[1], H), h(S[2], H), m1, m0]);
      yuz([h(S[2], H), h(S[3], H), m1]); yuz([h(S[3], H), h(S[0], H), m0, m1]);
      if (kisa > 6) [0.2, 0.75].forEach(function (k) { kutu(D, m0[0] + (m1[0] - m0[0]) * k + (c[1] - a[1]) / uzun * 0.9, m0[1] + (m1[1] - m0[1]) * k - (c[0] - a[0]) / uzun * 0.9, (c[0] - a[0]) / uzun, (c[1] - a[1]) / uzun, 0.9, 0.55, y - 1, y + 0.9, baca, i); });
      return true;
    }
    var d = Math.min(2.4, Math.sqrt(b.alan) * 0.2), I = otele(b.P, -d), y2 = H + d * 0.45, oran = alan(I) / b.alan;
    if (!(oran > 0.25 && oran < 1)) return false;
    for (var j = 0; j < S.length; j++) { var s = (j + 1) % S.length; yuz([h(S[j], H), h(S[s], H), h(I[s], y2), h(I[j], y2)]); }
    T.yatay(I, y2, function (x, y) { return [x / 3.2, y / 2.6]; }, r, i);
    return true;
  }

  // Düz çatı: kenarında 45 cm parapet, yüksek binada merdiven kulesi
  function duzCati(T, D, b, r, rd) {
    var p0 = b.P[0], e0 = uzunluk(p0, b.P[1]) || 1, ex = (b.P[1][0] - p0[0]) / e0, ey = (b.P[1][1] - p0[1]) / e0;
    T.yatay(b.P, b.H, function (x, y) { x -= p0[0]; y -= p0[1]; return [(x * ex + y * ey) / 12, (y * ex - x * ey) / 12]; }, r, b.i);
    var I = otele(b.P, -0.25), u = 1 - 5.5 / 8, U = [[0.1, u], [0.2, u], [0.2, u], [0.1, u]], H = b.H, h = H + 0.45;
    for (var j = 0; j < b.P.length; j++) {
      var s = (j + 1) % b.P.length, p = b.P[j], q = b.P[s], a = I[j], c = I[s];
      D.yuz([[p[0], p[1], H], [q[0], q[1], H], [q[0], q[1], h], [p[0], p[1], h]], U, rd, b.i);
      D.yuz([[c[0], c[1], H], [a[0], a[1], H], [a[0], a[1], h], [c[0], c[1], h]], U, rd, b.i);
      D.yuz([[p[0], p[1], h], [q[0], q[1], h], [c[0], c[1], h], [a[0], a[1], h]], U, rd, b.i);
    }
    if (b.kat > 3 && b.alan > 110 && b.v.kullanim !== 'ibadet' && icinde(b.P, b.merkez[0], b.merkez[1])) kutu(D, b.merkez[0], b.merkez[1], ex, ey, 3.8, 2.7, H, H + 2.3, rd.clone().multiplyScalar(0.62), b.i);
  }

  // Cami: kubbe ve minare (yalnızca yer bulmayı kolaylaştıran görsel öğe)
  function kubbe(T, b) {
    var u = [0.15, 1 - 5.5 / 8], rk = renk('#a9bac2'), rm = renk('#eeece6'), m = b.merkez, R = Math.min(7, Math.sqrt(b.alan) * 0.3), i, j;
    function kure(a, e) { return [m[0] + R * Math.cos(a) * Math.cos(e), m[1] + R * Math.sin(a) * Math.cos(e), b.H + 0.4 + R * 0.85 * Math.sin(e)]; }
    for (i = 0; i < 16; i++) for (j = 0; j < 5; j++) {
      var a0 = i / 16 * 2 * Math.PI, a1 = (i + 1) / 16 * 2 * Math.PI, e0 = j / 5 * Math.PI / 2, e1 = (j + 1) / 5 * Math.PI / 2;
      T.yuz(j === 4 ? [kure(a0, e0), kure(a1, e0), kure(a1, e1)] : [kure(a0, e0), kure(a1, e0), kure(a1, e1), kure(a0, e1)], [u, u, u, u], rk, b.i);
    }
    var k = otele(b.P, 1.1)[0], hm = b.H + 16;
    for (i = 0; i < 10; i++) {
      a0 = i / 10 * 2 * Math.PI; a1 = (i + 1) / 10 * 2 * Math.PI;
      [[0, hm * 0.62, 1], [hm * 0.62, hm * 0.62 + 1.1, 1.7], [hm * 0.62 + 1.1, hm, 0.8]].forEach(function (s) {
        T.yuz([[k[0] + s[2] * Math.cos(a0), k[1] + s[2] * Math.sin(a0), s[0]], [k[0] + s[2] * Math.cos(a1), k[1] + s[2] * Math.sin(a1), s[0]],
               [k[0] + s[2] * Math.cos(a1), k[1] + s[2] * Math.sin(a1), s[1]], [k[0] + s[2] * Math.cos(a0), k[1] + s[2] * Math.sin(a0), s[1]]], [u, u, u, u], rm, b.i);
      });
      T.yuz([[k[0] + 0.9 * Math.cos(a0), k[1] + 0.9 * Math.sin(a0), hm], [k[0] + 0.9 * Math.cos(a1), k[1] + 0.9 * Math.sin(a1), hm], [k[0], k[1], hm + 5]], [u, u, u], rk, b.i);
    }
  }

  // Verilen binaların duvar ve çatı nesnelerini üretir.
  // renkler(b): null ise gerçekçi görünüm, değilse veri rengi
  function binaAglari(liste, renkler, hasarli) {
    var D = new Toplayici(), C = new Toplayici(), K = new Toplayici(), M = malzemeler(), beyaz = renk('#ffffff'), g = new THREE.Group();
    liste.forEach(function (b) {
      var vr = renkler ? renkler(b) : null, r = vr ? renk(vr) : b.cephe;
      if (hasarli && !vr) r = r.clone().lerp(renk('#e8871a'), 0.6);
      duvarlar(D, b, r);
      var rc = vr ? r.clone().lerp(beyaz, 0.12) : hasarli ? renk('#f08c1c') : b.cati, kiremit = b.kiremit;
      if (!(kiremit && kiremitCati(K, D, b, rc))) duzCati(C, D, b, rc, vr ? r : r.clone().lerp(beyaz, 0.35));
      if (b.v.kullanim === 'ibadet') kubbe(D, b);
    });
    [[D, hasarli ? M.cepheHasarli : M.cephe], [C, M.cati], [K, M.kiremit]].forEach(function (k) {
      if (!k[0].i.length) return;
      var m = new THREE.Mesh(k[0].geometri(), k[1]);
      m.castShadow = m.receiveShadow = true; m.userData.sahip = k[0].sahip; g.add(m);
    });
    return g;
  }

  // Çalışma alanı dışındaki binalar: tek renk, temsilî yükseklik
  function cevreAgi(liste) {
    var T = new Toplayici(), r = renk('#a7a59f'), rc = renk('#b9b7b0'), bos = function () { return [0, 0]; }, U = [[0, 0], [0, 0], [0, 0], [0, 0]];
    liste.forEach(function (b) {
      for (var j = 0; j < b.P.length; j++) {
        var p = b.P[j], q = b.P[(j + 1) % b.P.length];
        T.yuz([[p[0], p[1], 0], [q[0], q[1], 0], [q[0], q[1], b.H], [p[0], p[1], b.H]], U, r, -1, [0.72, 0.72, 1, 1]);
      }
      T.yatay(b.P, b.H, bos, rc, -1);
    });
    var m = new THREE.Mesh(T.geometri(), malzemeler().duz);
    m.castShadow = m.receiveShadow = true;
    return m;
  }

  // Çatı türü ve rengi uydu resminden okunur: kırmızımsı ise kiremit, değilse düz çatı
  var KIREMIT = ['#b8603f', '#a9563a', '#c06c48', '#9f5037', '#b56a4e'], BETON = ['#a5a39d', '#97968f', '#b3b0a8', '#8f908d', '#aaa49a'];
  function catilariBelirle(H, zemin) {
    var oku = zemin && zemin.renkOkuyucu();
    H.bina.forEach(function (b) {
      var k = karma(b.id + 'c'), kirmizi = 0, n = 0, t = [0, 0, 0];
      if (oku) {
        var s = sinirlar(b.P);
        for (var x = s[0] + 1; x < s[2]; x += 1.8) for (var y = s[1] + 1; y < s[3]; y += 1.8) {
          var c = icinde(b.P, x, y) && oku(x, y);
          if (!c) continue;
          n++; t[0] += c[0]; t[1] += c[1]; t[2] += c[2];
          if (c[0] > c[1] * 1.15 && c[0] > c[2] * 1.18 && c[0] > 75) kirmizi++;
        }
      }
      b.kiremit = (n ? kirmizi / n > 0.4 : k < 0.6) && b.v.kullanim !== 'ibadet' && b.v.kullanim !== 'diger';
      b.cati = renk((b.kiremit ? KIREMIT : BETON)[Math.floor(k * 5)]);
      if (n && t[0] >= t[1] * 0.98) b.cati.lerp(new THREE.Color(t[0] / n / 255, t[1] / n / 255, t[2] / n / 255).convertSRGBToLinear(), 0.3);
    });
  }

  // ------------------------------------------------------------------- sokaklar

  function yerMalzemesi(sira, ayar) {
    return new THREE.MeshLambertMaterial(Object.assign({ vertexColors: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -sira, polygonOffsetUnits: -4 * sira }, ayar || {}));
  }
  function yerAgi(T, sira, ayar) {
    var m = new THREE.Mesh(T.geometri(), yerMalzemesi(sira, ayar));
    m.renderOrder = 2 + sira; m.receiveShadow = true;
    return m;
  }

  // Çizgi boyunca belirli genişlikte şerit
  function serit(T, pts, yari, r, sag) {
    var n = pts.length, t = T.p.length / 3, k = sag || 0;
    for (var i = 0; i < n; i++) {
      var a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[Math.min(n - 1, i + 1)], L1 = uzunluk(a, b), L2 = uzunluk(b, c);
      var x1 = L1 ? (b[1] - a[1]) / L1 : 0, y1 = L1 ? -(b[0] - a[0]) / L1 : 0, x2 = L2 ? (c[1] - b[1]) / L2 : x1, y2 = L2 ? -(c[0] - b[0]) / L2 : y1;
      if (!L1) { x1 = x2; y1 = y2; }
      var f = 1 / Math.max(0.6, 1 + x1 * x2 + y1 * y2), nx = (x1 + x2) * f, ny = (y1 + y2) * f;
      T.nokta([b[0] + nx * (k + yari), b[1] + ny * (k + yari), 0], 0, 0, 1, 0, 0, r, 1);
      T.nokta([b[0] + nx * (k - yari), b[1] + ny * (k - yari), 0], 0, 0, 1, 0, 0, r, 1);
      if (i) { var q = t + 2 * i; T.i.push(q - 2, q, q - 1, q - 1, q, q + 1); T.sahip.push(0, 0); }
    }
  }
  function disk(T, p, yar, r) {
    var t = T.p.length / 3, n = 18;
    T.nokta([p[0], p[1], 0], 0, 0, 1, 0, 0, r, 1);
    for (var i = 0; i < n; i++) T.nokta([p[0] + yar * Math.cos(i / n * 6.28319), p[1] + yar * Math.sin(i / n * 6.28319), 0], 0, 0, 1, 0, 0, r, 1);
    for (i = 0; i < n; i++) { T.i.push(t, t + 1 + i, t + 1 + (i + 1) % n); T.sahip.push(0); }
  }

  function kaldirimPayi(s) {
    if (/footway|path|steps|pedestrian|cycleway/.test(s.tip)) return -1;      // tümü yaya yolu
    return s.genislik >= 9 ? 1.8 : s.genislik >= 6 ? 1.1 : 0;
  }

  function sokakHazirla(proje, proj) {
    var D = new Izgara(20), uc = {};
    var l = proje.sokaklar.map(function (s, i) {
      var pts = s.geo.map(function (g) { return proj.xy(g[0], g[1]); }).filter(function (p, j, d) { return !j || uzunluk(p, d[j - 1]) > 0.05; });
      if (pts.length < 2) pts = [pts[0], [pts[0][0] + 0.5, pts[0][1]]];
      var o = { i: i, id: s.id, v: s, pts: pts, kum: Geo.kumulatif(pts) };
      for (var j = 1; j < pts.length; j++) {
        var y = s.genislik / 2 + 1, a = pts[j - 1], b = pts[j];
        D.ekle(Math.min(a[0], b[0]) - y, Math.min(a[1], b[1]) - y, Math.max(a[0], b[0]) + y, Math.max(a[1], b[1]) + y, o);
      }
      [[s.a, pts[0]], [s.b, pts[pts.length - 1]]].forEach(function (u) { (uc[u[0]] = uc[u[0]] || { p: u[1], l: [] }).l.push(o); });
      return o;
    });
    return { liste: l, dizin: D, uclar: Object.keys(uc).map(function (k) { return uc[k]; }) };
  }
  // Bir noktaya en yakın sokak (yalnızca yolun üstündeyse)
  function yoldaMi(H, x, y, pay) {
    var en = null;
    H.dizin.al(x, y).forEach(function (o) {
      var q = Geo.cizgiyeYakin(x, y, o.pts, o.kum);
      if (q.d <= o.v.genislik / 2 + (pay || 0) && (!en || q.d < en.d)) en = { d: q.d, o: o, s: q.s };
    });
    return en;
  }

  // renkler(o): null ise asfalt/kaldırım, değilse veri rengi
  function sokakAglari(H, renkler) {
    var K = new Toplayici(), A = new Toplayici(), Z = new Toplayici(), E = new Toplayici(), g = new THREE.Group();
    var rk = renk('#b9b6ad'), ra = renk('#62666b'), ry = renk('#cdbfa3'), beyaz = renk('#f2f2ee');
    // Geçilemez diye işaretlenen yol: koyu kesik çizgi, ortasında kırmızı beyaz bariyer
    function kapaliYol(o) {
      var L = o.kum[o.kum.length - 1], en = o.v.genislik, n = Math.max(3, Math.round(en)), koyu = renk('#111827'), kirmizi = renk('#dc2626');
      function yer(s) { return Geo.cizgiNoktasi(o.pts, o.kum, Math.min(L, s)); }
      for (var m = 0; m < L - 0.5; m += 6) serit(Z, [yer(m), yer(m + 3.6)], en * 0.42, koyu);
      var p = yer(L / 2 - 0.3), q = yer(L / 2 + 0.3), u = uzunluk(p, q) || 1, px = -(q[1] - p[1]) / u, py = (q[0] - p[0]) / u;
      for (var j = 0; j < n; j++) { var t = ((j + 0.5) / n - 0.5) * en; kutu(E, p[0] + px * t, p[1] + py * t, px, py, en / n, 0.16, 0.7, 1.2, j % 2 ? beyaz : kirmizi, 0); }
      [-0.46, 0.46].forEach(function (k) { kutu(E, p[0] + px * en * k, p[1] + py * en * k, px, py, 0.14, 0.6, 0, 1.2, koyu, 0); });
    }
    H.liste.forEach(function (o) {
      var s = o.v, pay = kaldirimPayi(s), vr = renkler ? renkler(o) : null, y = s.genislik / 2;
      if (vr) { serit(A, o.pts, y, renk(vr)); }
      else if (pay < 0) serit(A, o.pts, y, s.yeni ? renk('#8b5cf6') : ry);
      else { serit(K, o.pts, y, rk); serit(A, o.pts, y - pay, ra); }
      if (s.kapali) kapaliYol(o);
      else if (!vr && s.genislik >= 9 && pay > 0) {
        for (var m = 6; m < o.kum[o.kum.length - 1] - 6; m += 7) {
          serit(Z, [Geo.cizgiNoktasi(o.pts, o.kum, m), Geo.cizgiNoktasi(o.pts, o.kum, m + 3)], 0.09, beyaz);
        }
      }
    });
    H.uclar.forEach(function (u) {
      var yol = u.l.filter(function (o) { return kaldirimPayi(o.v) >= 0; });
      if (!yol.length || u.l.length < 2) return;
      var en = yol.reduce(function (a, b) { return a.v.genislik > b.v.genislik ? a : b; }), y = en.v.genislik / 2, vr = renkler ? renkler(en) : null;
      if (vr) disk(A, u.p, y, renk(vr));
      else { disk(K, u.p, y, rk); disk(A, u.p, y - kaldirimPayi(en.v), ra); }
    });
    var ayar = renkler ? { transparent: true, opacity: 0.88 } : {};
    if (K.i.length) g.add(yerAgi(K, 1, ayar));
    g.add(yerAgi(A, 2, ayar));
    if (Z.i.length) g.add(yerAgi(Z, 3));
    if (E.i.length) g.add(new THREE.Mesh(E.geometri(), new THREE.MeshLambertMaterial({ vertexColors: true })));
    return g;
  }

  // Sokak adları: her adın en uzun kesimine, yolun üstüne yazılır
  function sokakAdlari(H) {
    var en = {}, g = new THREE.Group();
    H.liste.forEach(function (o) {
      if (!o.v.ad || o.v.yeni) return;
      for (var j = 1; j < o.pts.length; j++) {
        var L = uzunluk(o.pts[j - 1], o.pts[j]);
        if (!en[o.v.ad] || L > en[o.v.ad].L) en[o.v.ad] = { L: L, a: o.pts[j - 1], b: o.pts[j], gen: o.v.genislik };
      }
    });
    Object.keys(en).forEach(function (ad) {
      var e = en[ad], c = document.createElement('canvas'), x = c.getContext('2d'), yazi = ad.replace(/ (Sokağı|Sokak)$/, ' Sk.').replace(/ Caddesi$/, ' Cd.');
      x.font = '600 44px system-ui, sans-serif';
      var w = Math.ceil(x.measureText(yazi).width) + 20, boy = Math.min(3.4, Math.max(2, e.gen * 0.34)), en2 = boy * w / 60;
      if (en2 > e.L * 1.3) return;                         // kısa sokağa sığmayan ad yazılmaz
      c.width = w; c.height = 60; x.font = '600 44px system-ui, sans-serif'; x.textBaseline = 'middle'; x.textAlign = 'center';
      x.lineWidth = 8; x.lineJoin = 'round'; x.strokeStyle = 'rgba(20,25,30,.75)'; x.strokeText(yazi, w / 2, 32); x.fillStyle = '#fff'; x.fillText(yazi, w / 2, 32);
      var d = new THREE.CanvasTexture(c); d.encoding = THREE.sRGBEncoding; d.anisotropy = keskin(8);
      var m = new THREE.Mesh(new THREE.PlaneGeometry(en2, boy), new THREE.MeshBasicMaterial({ map: d, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -32 }));
      var o = orta(e.a, e.b), aci = Math.atan2(e.b[1] - e.a[1], e.b[0] - e.a[0]);
      m.rotation.set(-Math.PI / 2, 0, aci); m.position.set(o[0], 0.05, -o[1]); m.renderOrder = 7; m.userData.aci = aci;
      g.add(m);
    });
    return g;
  }

  // ------------------------------------------------------------ toplanma alanları

  // Alanın sınırı: haritada çizimi varsa o, yoksa girilen büyüklükte bir daire.
  // Duracak yerler kişi başına düşen alana göre dağıtılır: ilk "kapasite" kadarı alanın
  // içinde, sonrakiler (sığmayanlar) kenardan dışarı doğru sıralanır.
  function parkHazirla(t, i, proj, P, BH) {
    var m = proj.xy(t.lat, t.lng), kap = Math.floor(t.alan / P.kisiBasiAlan), R = Math.sqrt(t.alan / Math.PI), parca, j;
    var cizili = !!(t.poly && t.poly.length);
    if (cizili) parca = t.poly.map(function (h) { return duzelt(h.map(function (g) { return proj.xy(g[0], g[1]); })); });
    else { parca = [[]]; for (j = 0; j < 48; j++) parca[0].push([m[0] + R * Math.cos(j / 24 * Math.PI), m[1] + R * Math.sin(j / 24 * Math.PI)]); }
    var top = parca.reduce(function (a, h) { return a + Math.abs(alan(h)); }, 0), adim = Math.sqrt(Math.max(0.4, top / Math.max(1, kap)) * 0.98);
    var s = sinirlar([].concat.apply([], parca)), pay = 40, yer = [], r = Model.rastgele(101 + i);
    var kapali = parca.map(function (h) { var c = h.concat([h[0]]); return { c: c, k: Geo.kumulatif(c), h: h }; });
    for (var y = s[1] - pay, n = 0; y < s[3] + pay; y += adim * 0.93, n++) for (var x = s[0] - pay + (n % 2) * adim / 2; x < s[2] + pay; x += adim * 1.075) {
      var px = x + (r() - 0.5) * adim * 0.5, py = y + (r() - 0.5) * adim * 0.5;
      var ic = parca.some(function (h) { return icinde(h, px, py); });
      var d = ic ? 0 : Math.min.apply(null, kapali.map(function (k) { return Geo.cizgiyeYakin(px, py, k.c, k.k).d; }));
      if (d > pay || BH.dizin.al(px, py).some(function (b) { return icinde(b.P, px, py); })) continue;
      yer.push({ x: px, y: py, ic: ic, o: d + (ic ? 0 : 1) + r() * (ic ? 0.9 : 2.5) });
    }
    yer.sort(function (a, b) { return a.o - b.o; });
    var icYer = yer.slice(0, kap);                    // alan her yerinden aynı anda dolsun
    for (j = icYer.length - 1; j > 0; j--) { var q = Math.floor(r() * (j + 1)), z = icYer[j]; icYer[j] = icYer[q]; icYer[q] = z; }
    return { id: t.id, i: i, m: m, kapasite: kap, parca: parca, cizili: cizili, tahmin: !!t.alanTahmini, yer: icYer.concat(yer.slice(kap).filter(function (q) { return !q.ic; })) };
  }

  function parkAglari(parklar) {
    var Y = new Toplayici(), C = new Toplayici(), g = new THREE.Group(), ye = renk('#7fb069'), ce = renk('#f7fff2'), dr = renk('#15803d');
    parklar.forEach(function (p) {
      p.parca.forEach(function (h) {
        Y.yatay(h, 0, function () { return [0, 0]; }, ye, p.i);
        var c = h.concat([h[0]]), k = Geo.kumulatif(c), L = k[k.length - 1];
        if (p.cizili) serit(C, c, 0.35, ce);
        else for (var s = 0; s < L; s += 5) {         // sınırı bilinmeyen alan: kesikli çizgi
          var l = [Geo.cizgiNoktasi(c, k, s)];
          for (var j = 1; j < 4; j++) l.push(Geo.cizgiNoktasi(c, k, Math.min(L, s + j)));
          serit(C, l, 0.35, ce);
        }
      });
      var d = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 15, 6), new THREE.MeshLambertMaterial({ color: dr }));
      d.position.set(p.m[0], 7.5, -p.m[1]); g.add(d);
    });
    if (Y.i.length) { g.add(yerAgi(Y, 4, { transparent: true, opacity: 0.72 })); g.add(yerAgi(C, 5, { transparent: true })); }
    return g;
  }

  // ---------------------------------------------------------- ağaçlar ve araçlar

  // Uydu resminde koyu yeşil görünen yerlere ağaç konur (görsel öğe)
  function agacYerleri(zemin, sinir, BH, SH, parklar, enCok) {
    var oku = zemin.renkOkuyucu(), l = [];
    if (!oku) return l;
    var r = Model.rastgele(11), D = new Izgara(4), adim = 2.6;
    for (var x = sinir[0]; x < sinir[2]; x += adim) for (var y = sinir[1]; y < sinir[3]; y += adim) {
      var px = x + (r() - 0.5) * adim, py = y + (r() - 0.5) * adim, c = oku(px, py), z = r();
      if (!c) continue;
      var parlak = (c[0] + c[1] + c[2]) / 3;
      if (!(c[1] > c[0] * 1.06 && c[1] >= c[2] && parlak < 112 && parlak > 24)) continue;
      if (BH.dizin.al(px, py).some(function (b) { return icinde(b.P, px, py) || Geo.cizgiyeYakin(px, py, b.P.concat([b.P[0]]), Geo.kumulatif(b.P.concat([b.P[0]]))).d < 1; })) continue;
      if (yoldaMi(SH, px, py, -0.6) || parklar.some(function (p) { return p.parca.some(function (h) { return icinde(h, px, py); }); })) continue;
      if (D.al(px, py).some(function (q) { return Math.abs(q[0] - px) < 2.6 && Math.abs(q[1] - py) < 2.6; })) continue;
      D.ekle(px - 3, py - 3, px + 3, py + 3, [px, py]);
      l.push({ x: px, y: py, h: 4.5 + 4.5 * z, r: 1.7 + 1.5 * r(), c: c, z: r() });
    }
    if (l.length > enCok) l = l.filter(function (a) { return a.z < enCok / l.length; });
    return l;
  }
  function birlestir(parcalar) {      // [{g, renk, dönüşüm}] → tek geometri
    var p = [], n = [], c = [], idx = [];
    parcalar.forEach(function (o) {
      var g = o.g, t = p.length / 3, a = g.attributes.position, b = g.attributes.normal;
      if (o.m) g.applyMatrix4(o.m);
      for (var i = 0; i < a.count; i++) {
        p.push(a.getX(i), a.getY(i), a.getZ(i)); n.push(b.getX(i), b.getY(i), b.getZ(i));
        var k = o.koyu ? o.koyu(a.getY(i)) : 1; c.push(o.renk.r * k, o.renk.g * k, o.renk.b * k);
      }
      if (g.index) for (i = 0; i < g.index.count; i++) idx.push(t + g.index.getX(i)); else for (i = 0; i < a.count; i++) idx.push(t + i);
    });
    var s = new THREE.BufferGeometry();
    s.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); s.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
    s.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); s.setIndex(idx);
    return s;
  }
  function tasi(x, y, z) { return new THREE.Matrix4().makeTranslation(x, y, z); }

  function agacAgi(yerler) {
    if (!yerler.length) return null;
    // Taç, yamru yumru üç küreden oluşur; aynı noktadaki köşeler aynı miktarda oynatılır
    var r = Model.rastgele(5);
    function top(ayrinti, x, y, z, en, boy) {
      var g = new THREE.IcosahedronGeometry(1, ayrinti), a = g.attributes.position, oy = {};
      for (var i = 0; i < a.count; i++) {
        var k = a.getX(i).toFixed(2) + a.getY(i).toFixed(2) + a.getZ(i).toFixed(2), f = oy[k] || (oy[k] = 0.8 + 0.36 * r());
        g.attributes.normal.setXYZ(i, a.getX(i), a.getY(i), a.getZ(i)); a.setXYZ(i, a.getX(i) * f, a.getY(i) * f, a.getZ(i) * f);
      }
      return { g: g, renk: new THREE.Color(1, 1, 1), m: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(en, boy, en)), koyu: function (h) { return 0.5 + 0.62 * Math.max(0, Math.min(1, (h - 0.3) / 0.65)); } };
    }
    var g = birlestir([{ g: new THREE.CylinderGeometry(0.06, 0.1, 0.5, 5, 1, true), renk: renk('#6b5138'), m: tasi(0, 0.22, 0) },
      top(1, 0, 0.67, 0, 0.43, 0.32), top(0, 0.24, 0.55, 0.12, 0.29, 0.22), top(0, -0.2, 0.58, -0.17, 0.3, 0.23)]);
    var m = new THREE.InstancedMesh(g, malzemeler().duz, yerler.length), M = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
    yerler.forEach(function (t, j) {
      q.setFromAxisAngle(Y, t.z * 6.28);
      M.compose(new THREE.Vector3(t.x, 0, -t.y), q, new THREE.Vector3(t.r * 2, t.h, t.r * 2));
      m.setMatrixAt(j, M);
      var c = new THREE.Color(t.c[0] / 255 * 1.12, t.c[1] / 255 * 1.22, t.c[2] / 255).convertSRGBToLinear();
      m.setColorAt(j, c.lerp(renk(t.z < 0.5 ? '#587a3c' : '#6d8644'), 0.45));
    });
    m.castShadow = true;
    return m;
  }

  var ARAC_RENK = ['#f4f4f2', '#d9dcdf', '#8e959c', '#2b2f34', '#f4f4f2', '#b3bac0', '#7c1f22', '#274b78', '#59636b', '#e9e6df'];
  // Park eden araç sıraları: öğrencinin gözlemlediği sokaklara, bulunduğu taraf sayısı kadar
  function aracYerleri(SH) {
    var l = [];
    SH.liste.forEach(function (o) {
      var s = o.v, sira = Math.round((s.engel || 0) / 2), L = o.kum[o.kum.length - 1];
      if (!sira || L < 14 || kaldirimPayi(s) < 0) return;
      var r = Model.rastgele(1 + Math.floor(karma(s.id) * 1e6));
      for (var t = 0; t < Math.min(2, sira); t++) {
        var yan = (sira > 1 ? (t ? 1 : -1) : (karma(s.id) < 0.5 ? 1 : -1)) * Math.max(0.6, s.genislik / 2 - 1.05);
        for (var m = 7; m < L - 7; m += 5.3 + r() * 1.4) {
          if (r() < 0.14) continue;
          var a = Geo.cizgiNoktasi(o.pts, o.kum, m - 1), b = Geo.cizgiNoktasi(o.pts, o.kum, m + 1), d = uzunluk(a, b) || 1, p = orta(a, b);
          l.push({ x: p[0] + (b[1] - a[1]) / d * yan, y: p[1] - (b[0] - a[0]) / d * yan, aci: Math.atan2(b[1] - a[1], b[0] - a[0]) + (r() < 0.5 ? Math.PI : 0), c: Math.floor(r() * ARAC_RENK.length) });
        }
      }
    });
    return l;
  }
  function aracAgi(yerler) {
    if (!yerler.length) return null;
    var B = THREE.BoxGeometry, ak = new THREE.Color(1, 1, 1), cam = new THREE.Color(0.07, 0.09, 0.11), siyah = new THREE.Color(0.02, 0.02, 0.02), tekerler = [];
    var kabin = new B(2.15, 0.55, 1.5), k = kabin.attributes.position;
    for (var i = 0; i < k.count; i++) if (k.getY(i) > 0) k.setXYZ(i, k.getX(i) * 0.72, k.getY(i), k.getZ(i) * 0.84);
    kabin.computeVertexNormals();
    [[-1.3, 1], [1.3, 1], [-1.3, -1], [1.3, -1]].forEach(function (t) {
      tekerler.push({ g: new THREE.CylinderGeometry(0.31, 0.31, 0.2, 8), renk: siyah, m: new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(t[0], 0.31, t[1] * 0.78) });
    });
    var g = birlestir([{ g: new B(4.2, 0.55, 1.72), renk: ak, m: tasi(0, 0.6, 0) }, { g: kabin, renk: cam, m: tasi(-0.15, 1.14, 0) }, { g: new B(1.5, 0.05, 1.24), renk: ak, m: tasi(-0.15, 1.43, 0) }].concat(tekerler));
    var m = new THREE.InstancedMesh(g, malzemeler().duz, yerler.length), M = new THREE.Matrix4();
    yerler.forEach(function (t, j) {
      M.makeRotationY(t.aci).setPosition(t.x, 0, -t.y);
      m.setMatrixAt(j, M); m.setColorAt(j, renk(ARAC_RENK[t.c]));
    });
    m.castShadow = m.receiveShadow = true;
    return m;
  }

  // Grubu ekran kartı belleğinden siler
  function bosalt(g) {
    if (!g) return;
    g.traverse(function (o) {
      if (o.geometry) o.geometry.dispose();
      if (o.material && o.material.map && o.userData.aci !== undefined) o.material.map.dispose();
    });
    if (g.parent) g.parent.remove(g);
  }

  return {
    ayar: ayar, karma: karma, renk: renk, icinde: icinde, otele: otele, alan: alan, sinirlar: sinirlar, uzunluk: uzunluk, orta: orta,
    Izgara: Izgara, Toplayici: Toplayici, Zemin: Zemin, malzemeler: malzemeler,
    binaHazirla: binaHazirla, binaAglari: binaAglari, cevreAgi: cevreAgi, catilariBelirle: catilariBelirle,
    sokakHazirla: sokakHazirla, sokakAglari: sokakAglari, sokakAdlari: sokakAdlari, yoldaMi: yoldaMi, kaldirimPayi: kaldirimPayi,
    serit: serit, disk: disk, yerAgi: yerAgi, birlestir: birlestir, tasi: tasi,
    parkHazirla: parkHazirla, parkAglari: parkAglari,
    agacYerleri: agacYerleri, agacAgi: agacAgi, aracYerleri: aracYerleri, aracAgi: aracAgi, bosalt: bosalt
  };
})();
