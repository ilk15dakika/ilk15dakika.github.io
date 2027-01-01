/*
 * cizer.js — "Kendi mahalleni çiz" ekranı
 *
 * Boş ve kareli bir sayfaya yol, bina ve park konur. Bitince çizim, programın kullandığı mahalle
 * verisine çevrilir (yollar kesiştikleri yerden bölünür) ve deprem ana ekranda denenir.
 * Koordinatlar metredir; sayfada x sağa, y aşağı doğrudur.
 */
var Cizer = (function () {
  var NS = 'http://www.w3.org/2000/svg', TASLAK = 'tahliye_cizim';
  var EN_COK_KAT = 19;                              // İBB-KRDAE (2019) kat gruplarının üst sınırı
  var BINA = [14, 12], BINA_PAY = 2, PARK_PAY = 1;  // bina boyu ve yola uzaklığı (m)
  var YOL = [[5, 'Dar'], [7, 'Orta'], [9, 'Geniş'], [14, 'Cadde']];
  var PARK = [[500, 'Küçük'], [1500, 'Orta'], [3000, 'Büyük']];
  var YAS = [['1980_oncesi', '1980 öncesi'], ['1980_2000', '1980–2000'], ['2000_sonrasi', '2000 sonrası']];
  var ARAC = [['yol', 'Yol', 'M7 21 L10 3 M17 21 L14 3 M12 5 v3 M12 11 v3 M12 17 v3'], ['bina', 'Bina', 'M5 21 V4 H19 V21 Z M9 8 h2 M13 8 h2 M9 12 h2 M13 12 h2 M9 16 h2 M13 16 h2'],
    ['park', 'Park', 'M12 21 V13 M12 14 C6 14 5 9 8 7 C8 3 16 3 16 7 C19 9 18 14 12 14 Z'], ['sil', 'Sil', 'M5 7 H19 M9 7 V4 H15 V7 M7 7 L8 21 H16 L17 7']];

  var A = null, M = null, eski = null, gecmis = [], arac = 'yol', ayar = { gen: 7, kat: 5, yas: '1980_2000', dukkan: false, park: 1500 };
  var secili = null, ilk = null, basili = null, gor = { x: 0, y: 0, w: 480, h: 300 }, durum = null, odakOnce = null;

  function $(id) { return document.getElementById(id); }
  function bos() { return { yollar: [], binalar: [], parklar: [] }; }
  function bosMu(m) { return !m || !(m.yollar.length || m.binalar.length || m.parklar.length); }
  function kopya(o) { return JSON.parse(JSON.stringify(o)); }

  // ------------------------------------------------------------ geometri

  function dikdortgen(cx, cy, ux, uy, w, h) {      // u: uzun kenarın yönü
    var a = w / 2, b = h / 2;
    return [[-a, -b], [a, -b], [a, b], [-a, b]].map(function (q) { return [cx + ux * q[0] - uy * q[1], cy + uy * q[0] + ux * q[1]]; });
  }
  function yolKutu(y, pay) {
    var L = Geo.mesafe(y.a[0], y.a[1], y.b[0], y.b[1]) || 1;
    return dikdortgen((y.a[0] + y.b[0]) / 2, (y.a[1] + y.b[1]) / 2, (y.b[0] - y.a[0]) / L, (y.b[1] - y.a[1]) / L, L, Math.max(0.2, y.gen - 2 * pay));
  }
  // İki dışbükey çokgen üst üste biniyor mu? (ayıran eksen yöntemi). Kenar kenara değmek sayılmaz.
  function cakisir(P, Q) {
    return ![P, Q].some(function (R) {
      return R.some(function (p, i) {
        var q = R[(i + 1) % R.length], nx = q[1] - p[1], ny = p[0] - q[0], u = Math.sqrt(nx * nx + ny * ny);
        if (u < 1e-6) return false;
        function ara(T) { var l = T.map(function (t) { return (t[0] * nx + t[1] * ny) / u; }); return [Math.min.apply(null, l), Math.max.apply(null, l)]; }
        var a = ara(P), b = ara(Q);
        return a[1] <= b[0] + 0.1 || b[1] <= a[0] + 0.1;
      });
    });
  }
  function icinde(P, x, y) {
    for (var i = 0, j = P.length - 1, ic = false; i < P.length; j = i++) if ((P[i][1] > y) !== (P[j][1] > y) && x < (P[j][0] - P[i][0]) * (y - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) ic = !ic;
    return ic;
  }
  function orta(P) { var s = [0, 0]; P.forEach(function (p) { s[0] += p[0] / P.length; s[1] += p[1] / P.length; }); return s; }
  function yakinYol(x, y) {
    var en = null;
    M.yollar.forEach(function (r, i) { var q = Geo.parcayaYakin(x, y, r.a[0], r.a[1], r.b[0], r.b[1]); if (!en || q.d - r.gen / 2 < en.d - M.yollar[en.i].gen / 2) { en = q; en.i = i; } });
    return en;
  }

  // Yol ucu: yakındaki yol ucuna ya da yolun üstüne, yoksa kareli sayfanın köşesine oturur
  function tut(x, y) {
    var en = null;
    M.yollar.forEach(function (r) { [r.a, r.b].forEach(function (p) { var d = Geo.mesafe(x, y, p[0], p[1]); if (d < 9 && (!en || d < en.d)) en = { d: d, p: p }; }); });
    if (en) return { p: en.p.slice(), bagli: true };
    var q = yakinYol(x, y);
    if (q && q.d < 7) {
      // Dik birleşen yolun karede kalması için önce en yakın kare köşesinin yoldaki karşılığı denenir
      var gx = Math.round(x / 10) * 10, gy = Math.round(y / 10) * 10, r = M.yollar[q.i], k = Geo.parcayaYakin(gx, gy, r.a[0], r.a[1], r.b[0], r.b[1]);
      return { p: k.d < 7 ? [k.x, k.y] : [q.x, q.y], bagli: true };
    }
    var s = [Math.round(x / 10) * 10, Math.round(y / 10) * 10];
    if (ilk) [0, 1].forEach(function (i) { if (Math.abs([x, y][i] - ilk[i]) < 6) s[i] = ilk[i]; });      // dike ve yataya yakın yol tam düz olur
    return { p: s, bagli: false };
  }

  // Yol kenarına yerleştirir. Sığmıyorsa yol boyunca biraz kaydırır. Olmuyorsa neden: metin
  function yanasik(x, y, w, h, pay) {
    var q = yakinYol(x, y);
    if (!q) return { neden: 'Önce bir yol çiz.' };
    var r = M.yollar[q.i], L = Geo.mesafe(r.a[0], r.a[1], r.b[0], r.b[1]), ux = (r.b[0] - r.a[0]) / L, uy = (r.b[1] - r.a[1]) / L;
    if (q.d > h + r.gen / 2 + 20) return { neden: 'Yolun kenarına koy.' };
    var yan = q.taraf, uz = r.gen / 2 + pay + h / 2, t0 = q.t * L, ilkP = null;
    if (L > w) t0 = Math.max(w / 2, Math.min(L - w / 2, t0));
    for (var k = 0; k <= 24; k++) {
      var t = t0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2);
      var P = dikdortgen(r.a[0] + ux * t - uy * yan * uz, r.a[1] + uy * t + ux * yan * uz, ux, uy, w, h);
      if (!ilkP) ilkP = P;
      if (t > -1 && t < L + 1 && !dolu(P)) return { P: P };
    }
    return { P: ilkP, neden: 'Burada yer yok.' };
  }
  function dolu(P) {
    return M.yollar.some(function (r) { return cakisir(P, yolKutu(r, 0)); }) || M.binalar.concat(M.parklar).some(function (b) { return cakisir(P, b.P); }) ||
      P.some(function (p) { return p[0] < gor.x || p[1] < gor.y || p[0] > gor.x + gor.w || p[1] > gor.y + gor.h; });
  }
  function yolNeden(a, b) {
    if (Geo.mesafe(a[0], a[1], b[0], b[1]) < 12) return 'Yol çok kısa.';
    var K = yolKutu({ a: a, b: b, gen: ayar.gen }, 0.2);
    if (M.binalar.some(function (x) { return cakisir(K, x.P); })) return 'Yol bir binanın üstünden geçiyor.';
    if (M.parklar.some(function (x) { return cakisir(K, x.P); })) return 'Yol parkın üstünden geçiyor.';
    var m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (M.yollar.some(function (r) { return [a, m, b].every(function (p) { return Geo.parcayaYakin(p[0], p[1], r.a[0], r.a[1], r.b[0], r.b[1]).d < 3; }); })) return 'Burada zaten yol var.';
    return '';
  }

  // ------------------------------------------------------------ mahalle verisi ↔ çizim

  function prj() { return new Geo.Projeksiyon(39.93, 32.86); }        // örnek mahalleyle aynı başlangıç noktası (gerçek yer değildir)
  function oku(p) {
    var pr = prj(), d = {};
    function n(g) { var q = pr.xy(g[0], g[1]); return [Math.round(q[0] * 100) / 100, -Math.round(q[1] * 100) / 100]; }
    function ek(o, sil) { var e = Object.assign({}, o); sil.concat('id').forEach(function (k) { delete e[k]; }); return e; }
    var m = bos();
    p.sokaklar.forEach(function (s) {
      for (var i = 1; i < s.geo.length; i++) m.yollar.push({ a: n(s.geo[i - 1]), b: n(s.geo[i]), gen: s.genislik, ek: ek(s, ['a', 'b', 'geo', 'genislik']) });
    });
    p.binalar.forEach(function (b) { m.binalar.push({ P: b.poly.map(n), kat: Math.min(EN_COK_KAT, b.kat || 5), yas: b.yasSinifi, dukkan: !!b.yumusakKat, ek: ek(b, ['poly', 'kat', 'yasSinifi', 'yumusakKat']) }); });
    p.toplanma.forEach(function (t) {
      var c = n([t.lat, t.lng]), k = Math.sqrt(t.alan);
      m.parklar.push({ P: t.poly ? t.poly[0].map(n) : dikdortgen(c[0], c[1], 1, 0, k, k), alan: t.alan, ek: ek(t, ['lat', 'lng', 'alan', 'poly']) });
    });
    return m;
  }

  // Yolları kesiştikleri yerlerden böler; ortak uçlar tek kavşak olur
  function bol(yollar) {
    var dugum = [], kenar = [], var_ = {};
    function no(p) {
      for (var i = 0; i < dugum.length; i++) if (Geo.mesafe(p[0], p[1], dugum[i][0], dugum[i][1]) < 1.5) return i;
      dugum.push(p); return dugum.length - 1;
    }
    yollar.forEach(function (r) { no(r.a); no(r.b); });
    yollar.forEach(function (r) {
      var dx = r.b[0] - r.a[0], dy = r.b[1] - r.a[1], L = Math.sqrt(dx * dx + dy * dy), T = [0, 1];
      yollar.forEach(function (s) {
        if (s === r) return;
        [s.a, s.b].forEach(function (p) { var q = Geo.parcayaYakin(p[0], p[1], r.a[0], r.a[1], r.b[0], r.b[1]); if (q.d < 1.5) T.push(q.t); });
        var ex = s.b[0] - s.a[0], ey = s.b[1] - s.a[1], D = dx * ey - dy * ex;
        if (Math.abs(D) < 1e-6) return;
        var t = ((s.a[0] - r.a[0]) * ey - (s.a[1] - r.a[1]) * ex) / D, u = ((s.a[0] - r.a[0]) * dy - (s.a[1] - r.a[1]) * dx) / D;
        if (t > 0 && t < 1 && u > 0 && u < 1) T.push(t);
      });
      T.sort(function (a, b) { return a - b; });
      var once = no(r.a);
      T.forEach(function (t) {
        var n = t === 1 ? no(r.b) : no([r.a[0] + dx * t, r.a[1] + dy * t]), ad = Math.min(once, n) + '-' + Math.max(once, n);
        if (n === once) return;
        if (!var_[ad] && L > 0) { var_[ad] = 1; kenar.push({ a: once, b: n, yol: r }); }
        once = n;
      });
    });
    return { dugum: dugum, kenar: kenar };
  }

  function projeYap() {
    var pr = prj(), p = Veri.yeniProje('Kendi mahallem'), B = bol(M.yollar), kx = [Infinity, Infinity, -Infinity, -Infinity];
    function ll(q) { var g = pr.latlng(q[0], -q[1]); return [+g[0].toFixed(7), +g[1].toFixed(7)]; }
    p.sentetik = true; p.cizilen = true; p.altlik = 'yok'; p.elle = p.veriElle = true;
    var kaynak = eski && eski.sentetik ? eski : null;
    p.parametreler = Veri.kopya((kaynak || Veri.ornekMahalle()).parametreler);
    if (kaynak) {
      p.senaryoAdi = kaynak.senaryoAdi || ''; p.depremAyari = kaynak.depremAyari;
      if (kaynak.cizilen) { p.calismaId = kaynak.calismaId; p.ad = kaynak.ad; }
    }
    B.dugum.forEach(function (d, i) { var g = ll(d); p.dugumler.push({ id: i + 1, lat: g[0], lng: g[1] }); kx = [Math.min(kx[0], d[0]), Math.min(kx[1], d[1]), Math.max(kx[2], d[0]), Math.max(kx[3], d[1])]; });
    B.kenar.forEach(function (k) {
      p.sokaklar.push(Object.assign({ ad: 'Sokak ' + (M.yollar.indexOf(k.yol) + 1), tip: 'residential', engel: 0, olculdu: true, kapali: false }, k.yol.ek,
        { a: k.a + 1, b: k.b + 1, geo: [ll(B.dugum[k.a]), ll(B.dugum[k.b])], genislik: k.yol.gen }));
    });
    M.binalar.forEach(function (b, i) {
      p.binalar.push(Object.assign({ kullanim: 'konut', nufus: null, olculdu: true, not: 'çizilen mahalle' }, b.ek,
        { poly: b.P.map(ll), kat: b.kat, yasSinifi: b.yas, yumusakKat: b.dukkan, alan: Math.round(Geo.poligonAlan(b.P)), _n: i }));
    });
    M.parklar.forEach(function (k, i) {
      var g = ll(orta(k.P));
      p.toplanma.push(Object.assign({ ad: 'Park ' + (i + 1), sinirGiris: true }, k.ek, { lat: g[0], lng: g[1], alan: k.alan, poly: [k.P.map(ll)] }));
    });
    if (isFinite(kx[0])) p.merkez = ll([(kx[0] + kx[2]) / 2, (kx[1] + kx[3]) / 2]);
    Veri.numaralandir(p);
    return p;
  }

  // Eksikleri ve parka yolu olmayan binaları bulur
  function denetle() {
    var d = { eksik: [], kopuk: {}, kopukSay: 0, kisi: 0, yer: 0 }, P = Veri.kopya((eski && eski.sentetik ? eski : Veri.ornekMahalle()).parametreler);
    if (!M.yollar.length) d.eksik.push('yol'); if (!M.binalar.length) d.eksik.push('bina'); if (!M.parklar.length) d.eksik.push('park');
    M.parklar.forEach(function (k) { d.yer += Math.floor(k.alan / P.kisiBasiAlan); });
    P.zaman = 'gece';
    M.binalar.forEach(function (b) { d.kisi += Veri.nufusHesapla(Object.assign({ kullanim: 'konut', nufus: null }, b.ek, { kat: b.kat, alan: Math.round(Geo.poligonAlan(b.P)) }), P); });
    if (!d.eksik.length) {
      var p = projeYap(), ag = Model.hazirla(p), R = new Model.Simulasyon(ag, { tohum: 1, hasarYok: true }).R0;
      ag.binalar.forEach(function (b, i) {
        var g = b.baglanti, ke = g && ag.kenarlar[g.k];
        if (!ke || g.d > 45 || !(isFinite(R.dist[ke.a]) || isFinite(R.dist[ke.b]) || (ag.erisim[g.k] || []).length)) { d.kopuk[p.binalar[i]._n] = 1; d.kopukSay++; }
      });
    }
    return d;
  }

  // "100 depremde kaç kez göçer": örnek mahalle ve çizilen mahalledeki binalarda gösterilir
  function riskYazisi(b, P) {
    var p = Model.hasarOlasiligi(b, P), g = 100 * p * P.cokAgirPayi, a = 100 * p * (1 - P.cokAgirPayi);
    if (P.siddet === 0) return 'Tatbikatta hiç bina yıkılmaz.';
    if (g + a < 1) return 'Ağır hasar alma ihtimali çok düşük: 100 depremde <b>1\'den az</b>.';
    if (g < 1) return 'Her 100 depremde yaklaşık <b>' + Math.round(g + a) + '</b> kez ağır hasar alır. Göçmesi nadirdir: 100 depremde <b>1\'den az</b>.';
    return 'Her 100 depremde yaklaşık <b>' + Math.round(g) + '</b> kez göçer, <b>' + Math.round(a) + '</b> kez ağır hasar alıp ayakta kalır.';
  }

  // ------------------------------------------------------------ çizim

  function el(ad, oz, ic) { var e = document.createElementNS(NS, ad); Object.keys(oz).forEach(function (k) { e.setAttribute(k, oz[k]); }); if (ic !== undefined) e.textContent = ic; return e; }
  function noktalar(P) { return P.map(function (p) { return p[0].toFixed(2) + ',' + p[1].toFixed(2); }).join(' '); }

  function sayfaCiz() {
    var s = $('czSvg'), k = document.createDocumentFragment();
    s.setAttribute('viewBox', gor.x + ' ' + gor.y + ' ' + gor.w + ' ' + gor.h);
    while (s.lastChild && s.lastChild.id !== 'czDesen') s.removeChild(s.lastChild);
    k.appendChild(el('rect', { x: gor.x, y: gor.y, width: gor.w, height: gor.h, fill: 'url(#czKare)', 'class': 'cz-kagit' }));
    M.parklar.forEach(function (p, i) { k.appendChild(el('polygon', { points: noktalar(p.P), 'class': 'cz-park', 'data-n': 'parklar:' + i })); });
    // Önce bütün kenarlar, sonra asfalt: kavşaklar tek parça görünür
    ['cz-yolkenar', 'cz-yol'].forEach(function (sinif, kat) {
      M.yollar.forEach(function (r, i) { k.appendChild(el('line', { x1: r.a[0], y1: r.a[1], x2: r.b[0], y2: r.b[1], 'stroke-width': r.gen + (kat ? 0 : 1.4), 'class': sinif, 'data-n': 'yollar:' + i })); });
    });
    M.binalar.forEach(function (b, i) {
      var c = orta(b.P);
      k.appendChild(el('polygon', { points: noktalar(b.P), 'class': 'cz-bina y' + b.yas + (secili === i ? ' secili' : '') + (durum && durum.kopuk[i] ? ' kopuk' : ''), 'data-n': 'binalar:' + i }));
      k.appendChild(el('text', { x: c[0], y: c[1] + 2.4, 'class': 'cz-kat' }, b.kat));
    });
    M.parklar.forEach(function (p) { var c = orta(p.P); k.appendChild(el('text', { x: c[0], y: c[1] + 2.2, 'class': 'cz-parkyazi' }, A.sayi(Math.floor(p.alan / param().kisiBasiAlan)) + ' kişilik')); });
    k.appendChild(el('g', { id: 'czIz' }));
    s.appendChild(k);
  }

  // Tıklamadan önce ne olacağını gösteren soluk çizim
  function iz(x, y) {
    var g = $('czIz'); if (!g) return;
    g.textContent = '';
    var yazi = '';
    if (x !== undefined) {
      if (arac === 'yol') {
        var t = tut(x, y), n = ilk ? yolNeden(ilk, t.p) : '';
        if (ilk) g.appendChild(el('line', { x1: ilk[0], y1: ilk[1], x2: t.p[0], y2: t.p[1], 'stroke-width': ayar.gen, 'class': 'cz-izyol' + (n ? ' olmaz' : '') }));
        g.appendChild(el('circle', { cx: t.p[0], cy: t.p[1], r: t.bagli ? 4.5 : 3, 'class': 'cz-uc' + (t.bagli ? ' bagli' : '') }));
        yazi = ilk ? n || Math.round(Geo.mesafe(ilk[0], ilk[1], t.p[0], t.p[1])) + ' m' : '';
      } else if (arac === 'bina' || arac === 'park') {
        if (arac === 'bina' && binaBul(x, y) >= 0) yazi = 'Seçmek için tıkla';
        else {
          var y2 = yerBul(x, y);
          if (y2.P) g.appendChild(el('polygon', { points: noktalar(y2.P), 'class': 'cz-iz' + (y2.neden ? ' olmaz' : '') }));
          yazi = y2.neden || '';
        }
      } else {
        var h = altindaki(x, y);
        if (h) g.appendChild(el('polygon', { points: noktalar(h[0] === 'yollar' ? yolKutu(M.yollar[h[1]], 0) : M[h[0]][h[1]].P), 'class': 'cz-iz olmaz' }));
      }
    } else if (ilk) g.appendChild(el('circle', { cx: ilk[0], cy: ilk[1], r: 4.5, 'class': 'cz-uc bagli' }));
    if (yazi) {
      var sag = x > gor.x + gor.w * 0.8;
      g.appendChild(el('text', { x: x + (sag ? -8 : 8), y: y - 8, 'font-size': (gor.w / 480 * 8).toFixed(1), 'text-anchor': sag ? 'end' : 'start', 'class': 'cz-izyazi' }, yazi));
    }
  }

  function yerBul(x, y) { var k = Math.sqrt(ayar.park); return arac === 'park' ? yanasik(x, y, k, k, PARK_PAY) : yanasik(x, y, BINA[0], BINA[1], BINA_PAY); }
  function binaBul(x, y) { for (var i = M.binalar.length - 1; i >= 0; i--) if (icinde(M.binalar[i].P, x, y)) return i; return -1; }
  function altindaki(x, y) {
    var i = binaBul(x, y), q;
    if (i >= 0) return ['binalar', i];
    for (i = M.parklar.length - 1; i >= 0; i--) if (icinde(M.parklar[i].P, x, y)) return ['parklar', i];
    q = yakinYol(x, y);
    return q && q.d <= M.yollar[q.i].gen / 2 + 2 ? ['yollar', q.i] : null;
  }

  // ------------------------------------------------------------ yan panel

  function grup(ad, l, deger) {
    return '<div class="arac-grup">' + l.map(function (x) { return '<button type="button" data-cz="' + ad + ':' + x[0] + '" aria-pressed="' + (x[0] === deger) + '"' + (x[0] === deger ? ' class="aktif"' : '') + '>' + x[1] + '</button>'; }).join('') + '</div>';
  }
  function binaAyari(b) {
    return '<div class="cz-katsec"><span>Kat sayısı</span><button type="button" data-cz="katAz" aria-label="Bir kat azalt"' + (b.kat <= 1 ? ' disabled' : '') + '>−</button><b>' + b.kat + '</b><button type="button" data-cz="katCok" aria-label="Bir kat artır"' + (b.kat >= EN_COK_KAT ? ' disabled' : '') + '>+</button></div>' +
      '<h3>Ne zaman yapıldı?</h3>' + grup('yas', YAS.map(function (y) { return [y[0], '<i class="cz-renk y' + y[0] + '"></i>' + y[1]]; }), b.yas) +
      '<h3>Zemin kat</h3>' + grup('dukkan', [['0', 'Konut'], ['1', 'Dükkân, otopark']], b.dukkan ? '1' : '0') +
      '<p class="cz-risk">' + riskYazisi({ kat: b.kat, yasSinifi: b.yas, yumusakKat: b.dukkan }, param()) + '</p>';
  }
  var parametre = null;
  function param() {                                 // risk her zaman depreme göre yazılır (tatbikat seçiliyken de)
    if (!parametre) { parametre = Veri.kopya((eski && eski.sentetik ? eski : Veri.ornekMahalle()).parametreler); if (!parametre.siddet) parametre.siddet = Veri.ornekMahalle().parametreler.siddet; }
    return parametre;
  }
  function panelCiz() {
    var h = '<div class="cz-araclar">' + ARAC.map(function (a) {
      return '<button type="button" data-cz="arac:' + a[0] + '" aria-pressed="' + (a[0] === arac) + '"' + (a[0] === arac ? ' class="aktif"' : '') + '><svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + a[2] + '"/></svg>' + a[1] + '</button>';
    }).join('') + '</div>';
    if (arac === 'yol') h += '<p class="kisa">' + (ilk ? 'Şimdi yolun biteceği yere tıkla.' : 'Yolun başlayacağı ve biteceği yere tıkla. Var olan bir yola yaklaşınca kendiliğinden birleşir.') + '</p><h3>Yolun genişliği</h3>' + grup('gen', YOL.map(function (y) { return [y[0], y[1] + '<small>' + y[0] + ' m</small>']; }), ayar.gen);
    else if (arac === 'bina') {
      var b = secili !== null ? M.binalar[secili] : null;
      h += b ? '<h2>Seçili bina</h2>' + binaAyari(b) + '<button type="button" class="baglanti" data-cz="birak">Seçimi bırak, yeni bina koy</button>'
        : '<p class="kisa">Yolun kenarına tıkla. Basılı tutup yol boyunca sürüklersen yan yana dizilir. Binayı değiştirmek için üstüne tıkla.</p>' + binaAyari(ayar);
    } else if (arac === 'park') h += '<p class="kisa">Toplanma alanı olacak parkı yolun kenarına koy.</p><h3>Parkın büyüklüğü</h3>' + grup('park', PARK.map(function (y) { return [y[0], y[1] + '<small>' + A.sayi(Math.floor(y[0] / param().kisiBasiAlan)) + ' kişi</small>']; }), ayar.park);
    else h += '<p class="kisa">Silmek istediğin yola, binaya ya da parka tıkla.</p>';
    $('czAyar').innerHTML = h;

    var d = durum = denetle(), m = '';
    if (bosMu(M)) m = '<p class="kisa">Önce yol çiz, sonra kenarına bina ve park koy.</p>';
    else {
      m = '<p class="kisa"><b>' + A.sayi(M.binalar.length) + '</b> bina, <b>' + A.sayi(d.kisi) + '</b> kişi. Parklarda <b>' + A.sayi(d.yer) + '</b> kişilik yer var.' + (d.eksik.length || !d.kisi ? '' : d.yer >= d.kisi ? ' <b class="u">Yer yetiyor.</b>' : ' <b class="m">Yer yetmiyor.</b>') + '</p>';
      if (d.eksik.length) m += '<p class="kisa">Eksik: <b class="m">' + d.eksik.join(', ') + '</b></p>';
      if (d.kopukSay) m += '<p class="kisa"><b class="m">' + d.kopukSay + ' binadan parka yol yok</b> (kırmızı çerçeveli). Yolları birleştirmezsen orada yaşayanlar mahsur kalır.</p>';
    }
    $('czDurum').innerHTML = m;
    $('czDene').disabled = !!d.eksik.length;
    $('czGeri').disabled = !gecmis.length;
    sayfaCiz();
  }
  function soyle(m) { var u = $('czUyari'); u.textContent = m; u.classList.add('goster'); clearTimeout(soyle.z); soyle.z = setTimeout(function () { u.classList.remove('goster'); }, 2600); }

  // ------------------------------------------------------------ işlemler

  function degistir(f) {
    gecmis.push(JSON.stringify(M)); if (gecmis.length > 80) gecmis.shift();
    f(); sakla(); panelCiz();
  }
  function sakla() { try { if (bosMu(M)) localStorage.removeItem(TASLAK); else localStorage.setItem(TASLAK, JSON.stringify({ m: M, kaynak: kaynakNo() })); } catch (e) { /* bellek dolu: çizim yalnızca ekranda kalır */ } }
  function kaynakNo() { return eski && eski.cizilen ? eski.calismaId : ''; }     // taslak hangi çalışmanın devamı
  function geriAl() { if (!gecmis.length) return; M = JSON.parse(gecmis.pop()); secili = ilk = null; sakla(); panelCiz(); }

  function binaKoy(x, y, sessiz) {
    var r = yerBul(x, y);
    if (r.neden) { if (!sessiz) soyle(r.neden); return false; }
    var b = { P: r.P, kat: ayar.kat, yas: ayar.yas, dukkan: ayar.dukkan };
    if (sessiz) { M.binalar.push(b); sayfaCiz(); } else degistir(function () { M.binalar.push(b); });
    return true;
  }
  function yolEkle(a, b) {
    var n = yolNeden(a, b);
    if (n) { soyle(n); return false; }
    degistir(function () { M.yollar.push({ a: a, b: b, gen: ayar.gen }); });
    return true;
  }
  function yer(e) {
    var s = $('czSvg'), m = s.getScreenCTM(), p = s.createSVGPoint(); p.x = e.clientX; p.y = e.clientY;
    p = p.matrixTransform(m.inverse());
    return [Math.max(gor.x, Math.min(gor.x + gor.w, p.x)), Math.max(gor.y, Math.min(gor.y + gor.h, p.y))];
  }
  function bas(e) {
    if (e.button) return;
    e.preventDefault();
    var p = yer(e);
    basili = { p: p, once: ilk, son: null };
    try { $('czSvg').setPointerCapture(e.pointerId); } catch (x) { /* yok */ }
    if (arac === 'yol') { if (!ilk) { ilk = tut(p[0], p[1]).p; basili.yeni = true; panelCiz(); } }
    else if (arac === 'bina') {
      var i = binaBul(p[0], p[1]);
      if (i >= 0) { secili = i; basili = null; panelCiz(); return; }
      if (secili !== null) secili = null;
      if (binaKoy(p[0], p[1])) basili.son = p;
    } else if (arac === 'park') {
      var r = yerBul(p[0], p[1]);
      if (r.neden) soyle(r.neden); else degistir(function () { M.parklar.push({ P: r.P, alan: ayar.park }); });
    } else {
      var h = altindaki(p[0], p[1]);
      if (h) degistir(function () { M[h[0]].splice(h[1], 1); });
    }
    if (arac === 'yol') iz(p[0], p[1]); else iz();              // yeni konan nesnenin üstüne ikinci bir taslak binmesin
  }
  function oynat(e) {
    var p = yer(e);
    if (basili && basili.son && arac === 'bina') {   // sürükleyince yan yana dizer; hepsi tek adımda geri alınır
      var s = basili.son, u = Geo.mesafe(p[0], p[1], s[0], s[1]), ara = BINA[0] + 2;                    // fare hızlı gitse de arada boşluk kalmaz
      for (var k = 1; k * ara <= u; k++) {
        var x = s[0] + (p[0] - s[0]) * k * ara / u, y = s[1] + (p[1] - s[1]) * k * ara / u;
        if (binaBul(x, y) < 0 && binaKoy(x, y, true)) basili.cok = true;
        basili.son = [x, y];
      }
    }
    iz(p[0], p[1]);
  }
  function birak(e) {
    if (!basili) return;
    var p = yer(e), b = basili; basili = null;
    if (arac === 'yol' && ilk) {
      var t = tut(p[0], p[1]).p, uzak = Geo.mesafe(p[0], p[1], b.p[0], b.p[1]) > 12;
      if (!b.yeni || uzak) { if (yolEkle(ilk, t) || uzak) ilk = null; panelCiz(); }     // ikinci tıklama ya da sürükleyip bırakma
    }
    if (b.cok) { sakla(); panelCiz(); }
    if (arac === 'yol') iz(p[0], p[1]);
  }

  function aracDegis(a) { arac = a; ilk = null; secili = null; panelCiz(); }
  function tikla(e) {
    var b = e.target.closest('[data-cz]'); if (!b || b.disabled) return;
    var p = b.dataset.cz.split(':'), i = p[0], v = p[1], s = secili !== null ? M.binalar[secili] : null;
    function bina(ad, d) { if (s) { if (s[ad] !== d) degistir(function () { s = M.binalar[secili]; s[ad] = d; if (ad === 'kat' && s.ek) delete s.ek.daire; }); } else { ayar[ad] = d; panelCiz(); } }
    if (i === 'arac') aracDegis(v);
    else if (i === 'gen') { ayar.gen = +v; panelCiz(); }
    else if (i === 'park') { ayar.park = +v; panelCiz(); }
    else if (i === 'katAz' || i === 'katCok') bina('kat', Math.max(1, Math.min(EN_COK_KAT, (s || ayar).kat + (i === 'katAz' ? -1 : 1))));
    else if (i === 'yas') bina('yas', v);
    else if (i === 'dukkan') bina('dukkan', v === '1');
    else if (i === 'birak') { secili = null; panelCiz(); }
    else if (i === 'geri') geriAl();
    else if (i === 'bosalt') { if (!bosMu(M)) degistir(function () { M = bos(); secili = ilk = null; }); sigdir(); panelCiz(); }
    else if (i === 'ornek') { degistir(function () { M = oku(Veri.ornekMahalle({ bina: 60, parkSayi: 1, parkAlan: 1500 })); secili = ilk = null; sigdir(); }); }
    else if (i === 'buyut') { buyut(); panelCiz(); }
    else if (i === 'kapat') kapat();
    else if (i === 'dene') dene();
    // Aynı düğme yeniden çizildi: klavye odağı yerinde kalsın
    if (!$('ciz').hidden && !document.contains(b)) { var y = $('ciz').querySelector('[data-cz="' + b.dataset.cz + '"]'); if (y && !y.disabled) y.focus({ preventScroll: true }); }
  }
  function tus(e) {
    if ($('ciz').hidden) return;
    if (e.key === 'Escape') { if (ilk || secili !== null) { ilk = secili = null; panelCiz(); } else kapat(); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') geriAl();
    else if (e.key === 'Delete' && secili !== null) degistir(function () { M.binalar.splice(secili, 1); secili = null; });
    else if (e.key === 'Tab') { odakTut(e); return; } else return;
    e.preventDefault(); e.stopPropagation();
  }
  function odakTut(e) {
    var l = [].slice.call($('ciz').querySelectorAll('button:not(:disabled)')).filter(function (b) { return b.offsetParent; }), i = l.indexOf(document.activeElement);
    if (e.shiftKey ? i <= 0 : i === l.length - 1) { l[e.shiftKey ? l.length - 1 : 0].focus(); e.preventDefault(); }
  }

  // Sayfa: çizimin tamamı görünür; boşsa ekranın biçiminde 480 m genişlik (telefonda 240 m)
  function sigdir() {
    var r = $('czSayfa').getBoundingClientRect(), oran = r.height / r.width || 0.6, w = r.width < 600 ? 240 : 480, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    M.yollar.forEach(function (y) { ek(y.a); ek(y.b); }); M.binalar.concat(M.parklar).forEach(function (b) { b.P.forEach(ek); });
    function ek(p) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
    var dolu_ = isFinite(x0), cx = dolu_ ? (x0 + x1) / 2 : 0, cy = dolu_ ? (y0 + y1) / 2 : 0;
    if (dolu_) w = Math.max(w, x1 - x0 + 60, (y1 - y0 + 60) / oran);
    gorAyarla(cx, cy, w, w * oran);
  }
  function gorAyarla(cx, cy, w, h) { gor = { x: Math.round((cx - w / 2) / 10) * 10, y: Math.round((cy - h / 2) / 10) * 10, w: w, h: h }; }
  function buyut() { if (gor.w > 1000) { soyle('Sayfa daha fazla büyümez.'); return; } gorAyarla(gor.x + gor.w / 2, gor.y + gor.h / 2, gor.w * 1.35, gor.h * 1.35); }

  function dene() {
    var p = projeYap(), once = eski;
    p.binalar.forEach(function (b) { delete b._n; });
    try { localStorage.removeItem(TASLAK); } catch (e) { /* yok */ }
    if (!A.cizimiAc(p, once)) { sakla(); return; }
    gizle();
  }
  function gizle() { $('ciz').hidden = true; document.body.classList.remove('ciziliyor'); ilk = secili = basili = null; if (odakOnce && document.contains(odakOnce)) odakOnce.focus({ preventScroll: true }); }
  function kapat() { gizle(); }                    // yarım kalan çizim her değişiklikte zaten saklanır

  // p: ekranda açık olan mahalle. duzenle: açık mahalle çizime alınır (örnek mahalle ya da daha önce çizilen)
  function ac(p, duzenle) {
    var t = null, no = p.cizilen ? p.calismaId : '';
    try { t = JSON.parse(localStorage.getItem(TASLAK)); } catch (e) { t = null; }
    if (!t || bosMu(t.m)) t = null;
    if (t && duzenle && t.kaynak !== no && !confirm('Yarım kalmış başka bir çizimin var. Ona devam etmek için Tamam\'a, onu bırakıp bu mahalleyi çizmek için İptal\'e bas.')) t = null;
    parametre = null; gecmis = []; secili = ilk = basili = null;
    M = t ? t.m : duzenle || p.cizilen ? oku(p) : bos();
    eski = t ? (p.cizilen && t.kaynak === no ? p : null) : duzenle || p.cizilen ? p : null;
    arac = M.yollar.length ? 'bina' : 'yol';
    odakOnce = document.activeElement;
    $('ciz').hidden = false; document.body.classList.add('ciziliyor');
    sigdir(); panelCiz();
    $('czAyar').querySelector('button').focus({ preventScroll: true });
  }

  function kur(api) {
    A = api;
    var s = $('czSvg');
    s.addEventListener('pointerdown', bas); s.addEventListener('pointermove', oynat); s.addEventListener('pointerup', birak);
    s.addEventListener('pointercancel', function () { basili = null; }); s.addEventListener('pointerleave', function () { if (!basili) iz(); });
    s.addEventListener('contextmenu', function (e) { e.preventDefault(); if (ilk) { ilk = null; panelCiz(); } });
    $('ciz').addEventListener('click', tikla);
    window.addEventListener('keydown', tus, true);
    window.addEventListener('resize', function () { if (!$('ciz').hidden) { sigdir(); sayfaCiz(); } });
  }

  return { kur: kur, ac: ac, riskYazisi: riskYazisi, EN_COK_KAT: EN_COK_KAT, oku: function (p) { return oku(p); }, bol: bol, acik: function () { return !!M && !$('ciz').hidden; } };
})();
