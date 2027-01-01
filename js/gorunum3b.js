/*
 * gorunum3b.js — 3B görünüm: kamera, ışık, tıklama, etiketler ve resim kaydetme
 *
 * Mahallenin sabit parçalarını kent3b.js, kişileri ve hasarı olay3b.js çizer.
 * Bu dosya yalnızca gösterir; hesapların tamamı model.js'tedir. 3B görünüm kapalıyken
 * hiçbir şey çizmez, açıkken de ekranda bir şey değişmedikçe yeni kare üretmez.
 */
var Gorunum3B = (function () {
  var FOV = 42, TAN = Math.tan(FOV * Math.PI / 360), EGIM_EN = 1.44, UZAK_EN = 2600;
  var kap, tuval, etiketKap, kaynakYazi, pusula, cb;
  var R = null, sahne, kamera, gunes, kubbe, isin, duzlem;
  var gorunur = false, istendi = false, sonKare = 0, genislik = 0, yukseklik = 0;
  var proje = null, proj = null, sinir = null, BH = null, SH = null, zemin = null, parklar = [], araclar = [];
  var G = {}, kirli = {}, etiketler = [], balon = null, secili = null, zeminAnahtar = '';
  var sim = null, kalabalik = null, hasar = null, oran = 1, calisiyor = false, hizK = 1;
  var K = { x: 0, y: 0, h: 0, d: 700, e: 0.85, a: 0 }, H = Object.assign({}, K);   // kameranın şimdiki / gideceği durumu
  var kip = 'serbest', izlenen = -1, izleAci = 0, sarsinti = 0;                     // kip: serbest | don | izle
  var kalite = 0, kareTop = 0, kareSay = 0, yavasHaber = false;
  var beklet = false;            // açılış ekranı sürerken mahalle kurulur ama çizilmez (bkz. hazirOl)
  var zayif = false;             // ekran kartı hızlandırması yok: kenar yumuşatma ve keskin doku kapalı, zemin yarı ayrıntıda

  // ----------------------------------------------------------------- kurulum

  function kur(kapEl, geriCagir) {
    cb = geriCagir; kap = kapEl;
    tuval = kap.querySelector('canvas'); etiketKap = kap.querySelector('.uc-etiketler'); kaynakYazi = kap.querySelector('.uc-kaynak'); pusula = kap.querySelector('#ucKuzey svg');
    fareKur();
    if (window.ResizeObserver) new ResizeObserver(boyutla).observe(kap); else window.addEventListener('resize', boyutla);
  }

  // İlk açılışta çizim motorunu hazırlar; tarayıcı 3B desteklemiyorsa false döner
  function hazirla() {
    if (R) return true;
    if (typeof THREE === 'undefined') return false;
    zayif = hizlandirmaYok(); Kent3B.ayar.zayif = zayif;
    try { R = new THREE.WebGLRenderer({ canvas: tuval, antialias: !zayif, powerPreference: 'high-performance' }); } catch (e) { R = null; return false; }
    R.outputEncoding = THREE.sRGBEncoding;
    R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap; R.shadowMap.autoUpdate = false;
    sahne = new THREE.Scene();
    sahne.background = Kent3B.renk('#cfdbe4');
    sahne.fog = new THREE.Fog(Kent3B.renk('#cfdbe4'), 1200, 5200);
    kamera = new THREE.PerspectiveCamera(FOV, 1, 1, 12000);
    isin = new THREE.Raycaster(); duzlem = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    sahne.add(new THREE.HemisphereLight(0xe4eefa, 0xa59a86, 0.66));
    gunes = new THREE.DirectionalLight(0xfff0d8, 0.86);
    gunes.castShadow = true; gunes.shadow.mapSize.set(4096, 4096);
    gunes.shadow.bias = -0.0006; gunes.shadow.normalBias = 0.25;
    sahne.add(gunes); sahne.add(gunes.target);
    kubbe = gokyuzu(); sahne.add(kubbe);
    tuval.addEventListener('webglcontextlost', function (e) { e.preventDefault(); cb.hata('Ekran kartı 3B çizimi durdurdu; 2B haritaya geçildi.'); });
    tuval.addEventListener('webglcontextrestored', function () { kirli = { hepsi: true }; iste(); });
    boyutla();
    return true;
  }

  // Tarayıcı 3B'yi ekran kartıyla mı, yoksa işlemciyle (çok yavaş) mi çiziyor?
  function hizlandirmaYok() {
    try {
      var g = document.createElement('canvas').getContext('webgl', { failIfMajorPerformanceCaveat: true });
      if (!g) return true;
      var b = g.getExtension('WEBGL_debug_renderer_info'), ad = String(g.getParameter(b ? b.UNMASKED_RENDERER_WEBGL : g.RENDERER)), k = g.getExtension('WEBGL_lose_context');
      if (k) k.loseContext();
      return /swiftshader|llvmpipe|software|basic render/i.test(ad);
    } catch (e) { return false; }
  }

  // Kalite düzeyi: 0 en iyi, 3 en hızlı. 2'de gölge yarı ayrıntıda, 3'te kapalı
  function kaliteUygula() {
    var m = kalite > 1 ? 2048 : 4096;
    if (gunes.shadow.mapSize.x !== m) { gunes.shadow.mapSize.set(m, m); if (gunes.shadow.map) { gunes.shadow.map.dispose(); gunes.shadow.map = null; } }
    gunes.castShadow = kalite < 3; R.shadowMap.needsUpdate = true;
    if (kalabalik) kalabalik.sade = kalite > 1;
    boyutla();
  }
  // Bir karenin gerçek çizim süresi (ms). Piksel okumak ekran kartının işi bitirmesini bekletir
  function kareSuresi() {
    var g = R.getContext(), bas = performance.now();
    R.render(sahne, kamera); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array(4));
    return performance.now() - bas;
  }
  // Açılış ekranının sonunda çağrılır: ilk kareyi çizer, bilgisayarın hızını ölçer, kaliteyi ona göre seçer.
  // En düşük kalitede bile akıcı değilse false döner (program 2B haritayla açılır)
  function hazirOl() {
    beklet = false;
    if (!gorunur || !R) return true;
    if (zayif) { kalite = 3; kaliteUygula(); }
    kare(performance.now());
    if (!proj) return true;
    var t = kareSuresi();
    while (t > 40 && kalite < 3) {
      kalite = t > 120 ? 3 : kalite + 1; kaliteUygula();
      kareSuresi(); t = kareSuresi();                        // ilki yeni ayarın hazırlığıdır, sayılmaz
    }
    return t < 120;
  }

  function gokyuzu() {
    var g = new THREE.SphereGeometry(8000, 24, 16), p = g.attributes.position, c = [], ust = Kent3B.renk('#7fa9cf'), alt = Kent3B.renk('#cfdbe4');
    for (var i = 0; i < p.count; i++) { var r = alt.clone().lerp(ust, Math.max(0, Math.min(1, p.getY(i) / 8000 * 1.9))); c.push(r.r, r.g, r.b); }
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    var m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
    m.renderOrder = 1.5; m.frustumCulled = false;
    return m;
  }

  function boyutla() {
    if (!R || !gorunur) return;
    var w = kap.clientWidth, h = kap.clientHeight;
    if (!w || !h) return;
    genislik = w; yukseklik = h;
    R.setPixelRatio(Math.min(window.devicePixelRatio || 1, [1.75, 1.2, 1, 0.7][kalite]));
    R.setSize(w, h, false);
    kamera.aspect = w / h; kamera.updateProjectionMatrix();
    iste();
  }

  function goster(acik) {
    if (acik && !hazirla()) return false;
    gorunur = acik; kap.hidden = !acik;
    if (acik) { boyutla(); sonKare = 0; iste(); }
    return true;
  }
  function iste() { if (gorunur && !istendi) { istendi = true; requestAnimationFrame(kare); } }

  // -------------------------------------------------------------- proje → sahne

  function projeAyarla(p) {
    proje = p; secili = null; balonKapat(); kipAyarla('serbest');
    kirli = { hepsi: true }; iste();
  }
  function kirlet(ne) { kirli[ne] = true; iste(); }

  // İstenen değişiklikleri sahneye işler (yalnızca değişen parçalar yeniden kurulur)
  function tazele() {
    if (!proje) return;
    var k = kirli; kirli = {};
    if (k.hepsi) { mahalleKur(); return; }
    if (k.zemin) zeminKur();
    if (k.nesne) { k.bina = k.sokak = k.park = true; BH = Kent3B.binaHazirla(proje, proj); SH = Kent3B.sokakHazirla(proje, proj); Kent3B.catilariBelirle(BH, zemin); araclariKur(); }
    if (k.sokak) sokaklariKur();
    if (k.bina) binalariKur();
    if (k.park) parklariKur();
    if (k.secim || k.nesne) secimiCiz();
  }

  function koy(ad, nesne) {
    if (G[ad]) Kent3B.bosalt(G[ad]);
    G[ad] = nesne || null;
    if (nesne) sahne.add(nesne);
  }

  function mahalleKur() {
    var P = proje.parametreler, e = 0, b = 0, n = proje.dugumler.length;
    proje.dugumler.forEach(function (d) { e += d.lat; b += d.lng; });
    proj = n ? new Geo.Projeksiyon(e / n, b / n) : new Geo.Projeksiyon(proje.merkez[0], proje.merkez[1]);   // model.js ile aynı merkez
    BH = Kent3B.binaHazirla(proje, proj); SH = Kent3B.sokakHazirla(proje, proj); Kent3B.catilariBelirle(BH, null);
    var N = [];
    BH.bina.forEach(function (o) { N = N.concat(o.P); });
    proje.toplanma.forEach(function (t) { N.push(proj.xy(t.lat, t.lng)); });
    if (N.length < 3) SH.liste.forEach(function (o) { N = N.concat(o.pts); });
    if (!N.length) N = [[-250, -250], [250, 250]];
    sinir = Kent3B.sinirlar(N);
    sinir = [sinir[0] - 45, sinir[1] - 45, sinir[2] + 45, sinir[3] + 45];

    // Güneş güneydoğudan gelir (uydu görüntüsündeki gölgelerle uyumlu)
    var cx = (sinir[0] + sinir[2]) / 2, cy = (sinir[1] + sinir[3]) / 2, r = Math.max(sinir[2] - sinir[0], sinir[3] - sinir[1]) * 0.72;
    gunes.position.set(cx + 0.36 * 900, 0.74 * 900, -cy + 0.57 * 900); gunes.target.position.set(cx, 0, -cy); gunes.target.updateMatrixWorld();
    var s = gunes.shadow.camera; s.left = s.bottom = -r; s.right = s.top = r; s.near = 100; s.far = 1800; s.updateProjectionMatrix();

    koy('cevre', BH.cevre.length ? Kent3B.cevreAgi(BH.cevre) : null);
    koy('agac', null);
    zeminAnahtar = ''; zeminKur();
    araclariKur(); sokaklariKur(); binalariKur(); parklariKur(); secimiCiz();
    genelBakis(true);
  }

  function zeminKur() {
    var altlik = cb.altlik(), a = altlik + proj.lat0 + sinir.join();
    if (a === zeminAnahtar) return;
    zeminAnahtar = a;
    if (zemin) zemin.sil();
    koy('zemin', new THREE.Group()); koy('agac', null);
    cb.yukleniyor(altlik !== 'yok');
    zemin = new Kent3B.Zemin(G.zemin, proj, sinir, altlik, iste, function (tamam) {
      cb.yukleniyor(false, tamam);
      if (altlik !== 'uydu' || !tamam) return;
      Kent3B.catilariBelirle(BH, zemin);
      koy('agac', Kent3B.agacAgi(Kent3B.agacYerleri(zemin, sinir, BH, SH, parklar, zayif ? 500 : 1600)));
      kirlet('bina');
    });
    kaynakYazi.textContent = [zemin.kaynak, proje.sentetik ? (proje.cizilen ? 'Çizilen' : 'Örnek') + ' mahalle (gerçek bir yer değildir)' : altlik === 'osm' ? '' : 'Bina ve yollar © OpenStreetMap katkıcıları'].filter(Boolean).join(' · ');
    kirli.bina = true;
  }

  function sokaklariKur() {
    koy('sokak', Kent3B.sokakAglari(SH, cb.sokakRengi()));
    koy('ad', Kent3B.sokakAdlari(SH));
    adlariCevir();
  }
  function araclariKur() { araclar = Kent3B.aracYerleri(SH); koy('arac', Kent3B.aracAgi(araclar)); }

  function binalariKur() {
    var renk = cb.binaRengi(), h = sim && sim.hasar, saglam = BH.bina, agir = [];
    if (h) {
      saglam = BH.bina.filter(function (b) { return !h.yikik[b.i] && !h.agir[b.i]; });
      agir = BH.bina.filter(function (b) { return h.agir[b.i]; });
    }
    koy('bina', Kent3B.binaAglari(saglam, renk, false));
    koy('agirBina', agir.length ? Kent3B.binaAglari(agir, renk ? function () { return '#f59e0b'; } : null, true) : null);
    if (R) R.shadowMap.needsUpdate = true;
  }

  function parklariKur() {
    parklar = proje.toplanma.map(function (t, i) { return Kent3B.parkHazirla(t, i, proj, proje.parametreler, BH); });
    koy('park', Kent3B.parkAglari(parklar));
    etiketKap.querySelectorAll('.uc-park').forEach(function (e) { e.remove(); });
    etiketler = parklar.map(function (p) {
      var d = document.createElement('button');
      d.className = 'uc-park'; d.type = 'button';
      d.onclick = function () { cb.nesne('toplanma', p.id, latlng(p.m), [p.m[0], p.m[1], 26]); };
      etiketKap.appendChild(d);
      return { el: d, x: p.m[0], y: p.m[1], h: 15, p: p };
    });
    parkYazilari(null);
  }
  var parkGelen = null;
  function parkYazilari(gelen) {
    parkGelen = gelen;
    // 3B kapalıyken mahalle değişmişse eski etiketler henüz silinmemiştir; 3B açılınca yeniden kurulur
    etiketler.forEach(function (e, i) { if (proje.toplanma[i]) e.el.innerHTML = cb.toplanmaHtml(proje.toplanma[i], gelen ? Math.round(gelen[i]) : null); });
    iste();
  }

  function secimiCiz() {
    var T = new Kent3B.Toplayici(), r = Kent3B.renk('#2563eb'), o = null, U = [[0, 0], [0, 0], [0, 0], [0, 0]];
    if (secili && secili.tur === 'bina') o = BH.bina.filter(function (b) { return b.id === secili.id; })[0];
    if (secili && secili.tur === 'sokak') o = SH.liste.filter(function (s) { return s.id === secili.id; })[0];
    if (!o) { koy('secim', null); return; }
    var m;
    if (secili.tur === 'bina') {
      var P = Kent3B.otele(o.P, 0.35), y = o.H + 1;
      P.forEach(function (p, j) { var q = P[(j + 1) % P.length]; T.yuz([[p[0], p[1], 0], [q[0], q[1], 0], [q[0], q[1], y], [p[0], p[1], y]], U, r, -1); });
      T.yatay(P, y, function () { return [0, 0]; }, r, -1);
      m = new THREE.Mesh(T.geometri(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.45, depthWrite: false }));
      m.renderOrder = 20;
    } else {
      Kent3B.serit(T, o.pts, o.v.genislik / 2 + 0.6, r);
      m = Kent3B.yerAgi(T, 6, { transparent: true, opacity: 0.6 });
    }
    koy('secim', m);
  }

  // Yeni geçiş eklenirken seçilen ilk kavşak: mor halka ve direk
  function geciciIsaret(ll) {
    if (!R || !proj) return;
    var g = null;
    if (ll) {
      var q = proj.xy(ll[0], ll[1]), m = new THREE.MeshBasicMaterial({ color: Kent3B.renk('#7c3aed'), side: THREE.DoubleSide, depthTest: false });
      var h = new THREE.Mesh(new THREE.RingGeometry(3.2, 5, 36), m), d = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 18, 8), m);
      g = new THREE.Group(); h.rotation.x = -Math.PI / 2; h.position.y = 0.4; d.position.y = 9; h.renderOrder = d.renderOrder = 25;
      g.add(h); g.add(d); g.position.set(q[0], 0, -q[1]);
    }
    koy('gecici', g); iste();
  }

  // ------------------------------------------------------------------- kamera

  function genelBakis(hemen) {
    if (!sinir) return;
    kipAyarla('serbest');
    var w = sinir[2] - sinir[0] - 40, h = sinir[3] - sinir[1] - 40, en = genislik / Math.max(1, yukseklik) || 1.4;
    H = { x: (sinir[0] + sinir[2]) / 2, y: (sinir[1] + sinir[3]) / 2, h: 0, d: Math.max(w / en * 1.02, h * 0.84) * (proje.sentetik ? 1.15 : 1) / (2 * TAN), e: 0.82, a: yakinAci(-0.32, K.a) };
    lejantKaydir(w);
    if (hemen) K = Object.assign({}, H);
    iste();
  }
  // Yanda boşluk varsa görüntüyü sağa alır; soldaki lejant mahalleyi örtmesin
  function lejantKaydir(w) {
    var m = 2 * TAN * H.d / Math.max(1, yukseklik), k = Math.min(cb.lejantPayi() / 2, Math.max(0, (genislik - w / m) / 2)) * m;
    H.x -= k * Math.cos(H.a); H.y -= k * Math.sin(H.a);
  }
  // Tepeden bakış, kuzey yukarıda: binalar sokakları örtmesin (sokak sonuçları için)
  function kusbakisi() {
    if (!sinir) return;
    genelBakis();
    H.e = 0.36; H.a = yakinAci(0, K.a); H.d = Math.max((sinir[2] - sinir[0]) / (genislik / Math.max(1, yukseklik)), sinir[3] - sinir[1]) * 0.98 / (2 * TAN);
    lejantKaydir(sinir[2] - sinir[0]);
    iste();
  }
  function yakinAci(a, b) { while (a - b > Math.PI) a -= 2 * Math.PI; while (b - a > Math.PI) a += 2 * Math.PI; return a; }
  function sinirla() {
    H.d = Math.max(14, Math.min(UZAK_EN, H.d)); H.e = Math.max(0.02, Math.min(EGIM_EN, H.e));
    if (sinir) { H.x = Math.max(sinir[0] - 500, Math.min(sinir[2] + 500, H.x)); H.y = Math.max(sinir[1] - 500, Math.min(sinir[3] + 500, H.y)); }
  }
  function kameraYerlestir(zaman) {
    var s = Math.sin(K.e), sx = 0, sy = 0;
    if (sarsinti > 0) { var g = sarsinti * K.d * 0.006; sx = g * Math.sin(zaman * 0.061); sy = g * Math.sin(zaman * 0.083 + 1); }
    kamera.position.set(K.x + sx + K.d * s * Math.sin(K.a), K.h + sy + K.d * Math.cos(K.e), -K.y + K.d * s * Math.cos(K.a));
    kamera.lookAt(K.x + sx, K.h + sy, -K.y);
    kamera.near = Math.max(0.4, K.d * 0.04); kamera.far = K.d + 14000; kamera.updateProjectionMatrix(); kamera.updateMatrixWorld();
    kubbe.position.copy(kamera.position);
    sahne.fog.near = 900 + K.d; sahne.fog.far = 4200 + K.d * 1.6;
  }
  function isinAt(ex, ey) { isin.setFromCamera(new THREE.Vector2(2 * ex / genislik - 1, 1 - 2 * ey / yukseklik), kamera); return isin.ray; }
  function yerNoktasi(ex, ey) { var p = isinAt(ex, ey).intersectPlane(duzlem, new THREE.Vector3()); return p ? [p.x, -p.z] : null; }
  function latlng(q) { var g = proj.latlng(q[0], q[1]); return { lat: g[0], lng: g[1] }; }
  function ekran(x, y, h) {
    var v = new THREE.Vector3(x, h, -y).project(kamera);
    return { x: (v.x + 1) / 2 * genislik, y: (1 - v.y) / 2 * yukseklik, on: v.z < 1 };
  }
  function yaklas(k, ex, ey) {
    var d0 = H.d; H.d *= k; sinirla();
    if (ex !== undefined && kip !== 'izle') {
      var g = yerNoktasi(ex, ey);                   // imlecin altındaki yer sabit kalsın
      if (g && Kent3B.uzunluk(g, [H.x, H.y]) < 1500) { var f = 1 - H.d / d0; H.x += (g[0] - H.x) * f; H.y += (g[1] - H.y) * f; sinirla(); }
    }
    iste();
  }
  function kaydir(dx, dy) {
    if (kip === 'izle') kipAyarla('serbest');
    var m = 2 * TAN * H.d / yukseklik, ile = Math.min(3, 1 / Math.max(0.05, Math.cos(H.e)));
    var c = Math.cos(H.a), s = Math.sin(H.a);
    H.x += (-dx * c - dy * ile * s) * m; H.y += (-dx * s + dy * ile * c) * m;
    sinirla(); iste();
  }
  function cevir(dx, dy) {
    if (kip === 'don') kipAyarla('serbest');
    if (kip === 'izle') izleAci -= dx * 0.006; else H.a -= dx * 0.006;
    H.e -= dy * 0.005; sinirla(); iste();
  }

  function fareKur() {
    var F = {}, ilk = null, gezdi = 0;
    function yer(e) { var b = tuval.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; }
    tuval.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    tuval.addEventListener('pointerdown', function (e) {
      tuval.focus({ preventScroll: true });
      F[e.pointerId] = yer(e); gezdi = Object.keys(F).length > 1 ? 99 : 0; ilk = { d: e.button, m: e.ctrlKey || e.shiftKey };
      try { tuval.setPointerCapture(e.pointerId); } catch (h) { /* yok */ }
    });
    tuval.addEventListener('pointermove', function (e) {
      var o = F[e.pointerId]; if (!o) return;
      var n = yer(e), dx = n.x - o.x, dy = n.y - o.y, k = Object.keys(F);
      gezdi += Math.abs(dx) + Math.abs(dy);
      if (k.length === 1) { if (gezdi > 4) { if (ilk.d === 2 || ilk.d === 1 || ilk.m) cevir(dx, dy); else kaydir(dx, dy); } }
      else {                                        // iki parmak: yakınlaş, döndür, eğ
        var d = F[k[0] === String(e.pointerId) ? k[1] : k[0]], a0 = Math.atan2(o.y - d.y, o.x - d.x), a1 = Math.atan2(n.y - d.y, n.x - d.x);
        yaklas(Math.hypot(o.x - d.x, o.y - d.y) / Math.max(20, Math.hypot(n.x - d.x, n.y - d.y)));
        H.a += Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0)); H.e -= dy * 0.0025; sinirla();
      }
      F[e.pointerId] = n;
    });
    function birak(e) {
      if (!F[e.pointerId]) return;
      delete F[e.pointerId];
      if (e.type === 'pointerup' && gezdi <= 4 && ilk.d === 0) { var n = yer(e); tikla(n.x, n.y); }
    }
    tuval.addEventListener('pointerup', birak); tuval.addEventListener('pointercancel', birak);
    tuval.addEventListener('wheel', function (e) {
      e.preventDefault(); var n = yer(e);
      yaklas(Math.exp(Math.max(-120, Math.min(120, e.deltaY * (e.deltaMode ? 30 : 1))) * 0.0018), n.x, n.y);
    }, { passive: false });
    tuval.addEventListener('keydown', function (e) {
      var t = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] }[e.key];
      if (t) { if (e.shiftKey) cevir(t[0], t[1]); else kaydir(t[0], t[1]); }
      else if (e.key === '+' || e.key === '=') yaklas(0.8); else if (e.key === '-') yaklas(1.25);
      else return;
      e.preventDefault();
    });
  }

  // Tıklanan yerde ne var? Sıra: kişi (yakından bakarken), bina, toplanma alanı, sokak, boş yer
  function tikla(ex, ey) {
    if (!proj) return;
    if (kalabalik && K.d < 260 && cb.kisiSecilir()) {
      var en = -1, enD = 12;
      kalabalik.gez(function (i, x, y) { var q = ekran(x, y, 1); var d = Math.hypot(q.x - ex, q.y - ey); if (q.on && d < enD) { enD = d; en = i; } });
      if (en >= 0) { cb.izle(en); return; }
    }
    isinAt(ex, ey);
    var l = isin.intersectObjects([G.bina, G.agirBina].filter(Boolean), true), g = yerNoktasi(ex, ey);
    if (l.length) { var b = BH.bina[l[0].object.userData.sahip[l[0].faceIndex]]; if (b) { cb.nesne('bina', b.id, latlng(b.merkez), [b.merkez[0], b.merkez[1], b.H]); return; } }
    if (!g) return;
    var y = Kent3B.yoldaMi(SH, g[0], g[1], 0.3);
    if (y) { cb.nesne('sokak', y.o.id, latlng(g), [g[0], g[1], 1]); return; }
    var p = parklar.filter(function (q) { return q.parca.some(function (h) { return Kent3B.icinde(h, g[0], g[1]); }); })[0];
    if (p) cb.nesne('toplanma', p.id, latlng(g), [p.m[0], p.m[1], 26]); else cb.tik(latlng(g));
  }

  function odakla(tur, id) {
    var o, d = 90;
    if (!proj) return;
    if (tur === 'bina') o = BH.bina.filter(function (b) { return b.id === id; }).map(function (b) { return b.merkez; })[0];
    if (tur === 'sokak') o = SH.liste.filter(function (s) { return s.id === id; }).map(function (s) { d = Math.max(110, s.kum[s.kum.length - 1] * 1.3); return Geo.cizgiNoktasi(s.pts, s.kum, s.kum[s.kum.length - 1] / 2); })[0];
    if (tur === 'toplanma') { o = parklar.filter(function (p) { return p.id === id; }).map(function (p) { return p.m; })[0]; d = 190; }
    if (!o) return;
    kipAyarla('serbest');
    H.x = o[0]; H.y = o[1]; H.h = 0; H.d = d; H.e = Math.min(H.e, tur === 'sokak' ? 0.5 : 0.75); iste();
  }

  function kipAyarla(yeni) {
    if (kip === yeni) return;
    var eski = kip; kip = yeni;
    if (eski === 'izle') { izlenen = -1; H.h = 0; }
    if (cb) cb.kip(kip); iste();
  }

  // Kişiyi arkasından izler; araya bina girerse kamera yükselir
  function izle(i) {
    if (!kalabalik) return;
    izlenen = i; izleAci = 0; H.d = 34; H.e = 1.02;
    kipAyarla('izle'); iste();
  }
  function izleKamera(dt) {
    var q = kalabalik && kalabalik.yer(izlenen, oran);
    if (!q) { kipAyarla('serbest'); return; }
    H.x = q.x; H.y = q.y; H.h = 1.4;
    if (q.yuruyor) { var a = yakinAci(Math.atan2(-Math.cos(q.aci), Math.sin(q.aci)) + izleAci, H.a); H.a += (a - H.a) * Math.min(1, dt * 2.2); }
    var e = H.e;
    for (var n = 0; n < 12 && engelVar(q.x, q.y, H.d, e, H.a); n++) e -= 0.09;
    H.g = Math.max(0.12, e);
  }
  // İzlenen kişinin altında sarı halka, üstünde küçük ok
  function izIsareti(zaman) {
    var q = kip === 'izle' && kalabalik ? kalabalik.yer(izlenen, oran) : null;
    if (q && !G.iz) {
      var g = new THREE.Group(), m = new THREE.MeshBasicMaterial({ color: Kent3B.renk('#facc15'), side: THREE.DoubleSide });
      var h = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.8, 28), m), o = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.5, 4), m);
      h.rotation.x = -Math.PI / 2; h.position.y = 0.06; o.rotation.x = Math.PI; o.position.y = 2.6; g.add(h); g.add(o); koy('iz', g);
    }
    if (G.iz) { G.iz.visible = !!q; if (q) { G.iz.position.set(q.x, 0, -q.y); G.iz.children[1].position.y = 2.5 + 0.12 * Math.sin(zaman / 260); } }
  }
  function engelVar(x, y, d, e, a) {
    for (var t = 2; t < d; t += 2.5) {
      var r = t * Math.sin(e), h = 1.4 + t * Math.cos(e), px = x + r * Math.sin(a), py = y - r * Math.cos(a);
      if (BH.dizin.al(px, py).some(function (b) { return b.H > h - 0.8 && !(sim && b.i >= 0 && sim.hasar.yikik[b.i]) && Kent3B.icinde(b.P, px, py); })) return true;
    }
    return false;
  }

  // -------------------------------------------------------------------- kare

  function kare(simdi) {
    istendi = false;
    if (!gorunur || !R) return;
    if (beklet) { tazele(); return; }
    var dt = sonKare ? Math.min(0.1, (simdi - sonKare) / 1000) : 0.016, suren = calisiyor; sonKare = simdi;
    tazele();
    if (!proj) return;
    if (kip === 'don') { H.a += dt * 0.11; suren = true; }
    if (kip === 'izle') { izleKamera(dt); suren = true; }
    var f = 1 - Math.exp(-dt * (kip === 'izle' ? 5 : 12)), fark = 0, he = kip === 'izle' ? H.g : H.e;
    [['x', K.d], ['y', K.d], ['h', K.d], ['d', K.d], ['e', 1], ['a', 1]].forEach(function (k) {
      var g = (k[0] === 'e' ? he : H[k[0]]) - K[k[0]]; K[k[0]] += g * f; fark = Math.max(fark, Math.abs(g) / k[1]);
    });
    if (fark > 0.0006) suren = true; else { K = { x: H.x, y: H.y, h: H.h, d: H.d, e: he, a: H.a }; }
    sarsinti = Math.max(0, sarsinti - dt * 0.6); if (sarsinti) suren = true;
    if (hasar && hasar.ilerle(dt)) { suren = true; if (hasar.sure < 3.4) R.shadowMap.needsUpdate = true; }     // gölge yalnızca bina göçerken değişir
    if (kalabalik) {
      if (!calisiyor && sim.bitti && kalabalik.yuruyenVar()) { oran += dt * Math.min(hizK, 30); while (oran >= 1) { kalabalik.konumAl(1); oran -= 1; } suren = true; }
      kalabalik.kare(oran, simdi / 1000, hizK, 2 * TAN / yukseklik);
    }
    if (hasar) hasar.uzaklik(K.d);
    izIsareti(simdi);
    kameraYerlestir(simdi);
    if (kalabalik) kalabalik.dagit(kamera, TAN);
    adlariCevir(); pusula.style.transform = 'rotate(' + K.a.toFixed(3) + 'rad)';
    R.render(sahne, kamera);
    etiketleriYerlestir();
    if (suren) { kaliteOlc(dt); iste(); }
  }

  // Yavaş bilgisayarda görüntü kalitesini kendiliğinden düşürür
  function kaliteOlc(dt) {
    kareTop += dt; kareSay++;
    if (kareSay < 45 && (kareTop < 1.5 || kareSay < 6)) return;
    var ort = kareTop / kareSay; kareTop = kareSay = 0;
    if (ort <= 0.036 || !zemin) return;
    if (kalite < 3) { kalite = ort > 0.08 ? 3 : kalite + 1; kaliteUygula(); }
    else if (ort > 0.085 && !yavasHaber) { yavasHaber = true; cb.yavas(); }
  }

  function adlariCevir() {
    if (!G.ad) return;
    G.ad.children.forEach(function (m) { m.rotation.z = m.userData.aci + (Math.cos(m.userData.aci - K.a) < 0 ? Math.PI : 0); });
    G.ad.visible = K.d < 900;
  }
  function etiketleriYerlestir() {
    etiketler.concat(balon || []).forEach(function (e) {
      var q = ekran(e.x, e.y, e.h), ic = q.on && q.x > -80 && q.y > -60 && q.x < genislik + 80 && q.y < yukseklik + 60;
      e.el.style.display = ic ? '' : 'none';
      if (ic) e.el.style.transform = 'translate(-50%,-100%) translate(' + q.x.toFixed(1) + 'px,' + q.y.toFixed(1) + 'px)';
    });
  }

  // Tıklanan nesnenin sonuçlarını gösteren küçük kutu
  function balonAc(q, html) {
    balonKapat();
    var d = document.createElement('div');
    d.className = 'uc-balon'; d.innerHTML = '<button type="button" title="Kapat">✕</button>' + html;
    d.querySelector('button').onclick = balonKapat;
    etiketKap.appendChild(d); balon = { el: d, x: q[0], y: q[1], h: q[2] }; iste();
  }
  function balonKapat() { if (balon) { balon.el.remove(); balon = null; } }

  // Görüntüyü rapor/poster için büyük boyda çizer; altına başlık, durum ve kaynak yazar
  function resim(baslik, bilgi, bitti) {
    if (!R || !gorunur) { bitti(null); return; }
    var w = genislik, h = yukseklik, k = Math.min(4, Math.max(1, 2600 / w)), c = document.createElement('canvas'), x = c.getContext('2d'), alt = 58;
    R.setPixelRatio(k); R.setSize(w, h, false); R.render(sahne, kamera);
    c.width = tuval.width; c.height = tuval.height + Math.round(alt * k);
    x.drawImage(tuval, 0, 0); x.scale(k, k);
    etiketler.forEach(function (e) {
      var q = ekran(e.x, e.y, e.h), s = e.el.innerText.split('\n').filter(Boolean), dolu = e.el.querySelector('.dolu');
      if (!q.on) return;
      x.font = '700 11px system-ui, sans-serif';
      var g = Math.max.apply(null, s.map(function (t) { return x.measureText(t).width; })) + 14, y = 14 * s.length + 6;
      x.fillStyle = '#fff'; x.fillRect(q.x - g / 2 - 2, q.y - y - 2, g + 4, y + 4); x.fillStyle = dolu ? '#b91c1c' : '#15803d'; x.fillRect(q.x - g / 2, q.y - y, g, y);
      x.fillStyle = '#fff'; x.textAlign = 'center';
      s.forEach(function (t, i) { x.font = (i ? '400 10.5px' : '700 11px') + ' system-ui, sans-serif'; x.fillText(t, q.x, q.y - y + 13 + 14 * i); });
    });
    x.fillStyle = '#fff'; x.fillRect(0, h, w, alt); x.textAlign = 'left';
    [['700 13px', '#1f2933', baslik, 18], ['400 11.5px', '#334155', bilgi, 34], ['400 10px', '#64748b', kaynakYazi.textContent + ' · Cephe, çatı ve ağaçlar temsilîdir', 50]].forEach(function (s) {
      x.font = s[0] + ' system-ui, sans-serif'; x.fillStyle = s[1]; x.fillText(s[2], 12, h + s[3], w - 24);
    });
    boyutla();
    c.toBlob(bitti, 'image/png');
  }

  // -------------------------------------------------------------- simülasyon

  function simAyarla(s) {
    sim = s; oran = 1; calisiyor = false; hizK = 1;
    if (kip === 'izle') kipAyarla('serbest');
    if (kalabalik) { kalabalik.sil(); kalabalik = null; }
    if (hasar) { hasar.sil(); hasar = null; }
    kirli.bina = true; iste();
    if (!s || !R || !gorunur) return;
    olayKur();
  }
  function olayKur() {
    tazele();
    kalabalik = new Olay3B.Kalabalik(sahne, sim, parklar, kalite > 1);
    hasar = new Olay3B.Hasar(sahne, sim, BH, SH, sim.t < 2);
    if (sim.t < 2 && !sim.hasarYok && !matchMedia('(prefers-reduced-motion: reduce)').matches) sarsinti = 1;
    R.shadowMap.needsUpdate = true;
  }
  // Model bir adım ilerledi: kişilerin yeni yerini al. n: bu arada geçen adım
  function adim(n) { if (gorunur && sim) { if (!kalabalik) olayKur(); kalabalik.konumAl(n); } }
  function ilerlet(o, calis, hiz) { oran = o; calisiyor = calis; hizK = hiz; iste(); }

  return {
    beklet: function () { beklet = true; }, zayifMi: function () { return zayif; }, hazirOl: hazirOl,
    kur: kur, goster: goster, projeAyarla: projeAyarla, kirlet: kirlet, parkYazilari: parkYazilari,
    secimAyarla: function (s) { secili = s; kirlet('secim'); }, odakla: odakla, genelBakis: genelBakis, kusbakisi: kusbakisi, yaklas: yaklas,
    kuzey: function () { kipAyarla('serbest'); H.a = yakinAci(0, H.a); H.e = Math.min(H.e, 0.82); iste(); },
    kip: function () { return kip; }, kipAyarla: kipAyarla, izle: izle, izlenen: function () { return izlenen; }, kalabalik: function () { return kalabalik; },
    balonAc: balonAc, resim: resim, balonKapat: balonKapat, geciciIsaret: geciciIsaret, simAyarla: simAyarla, adim: adim, ilerlet: ilerlet, acikMi: function () { return gorunur; },
    _durum: function () { return { R: R, sahne: sahne, kamera: kamera, K: K, H: H, G: G, BH: BH, SH: SH, zemin: zemin, parklar: parklar, kalite: kalite, kare: kare, sinir: sinir }; }
  };
})();
