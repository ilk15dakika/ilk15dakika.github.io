/*
 * olay3b.js — 3B görünümün hareketli parçaları: yürüyen kişiler, kalabalık, göçen binalar, enkaz
 *
 * Kişilerin yeri, yönü ve durumu her adımda modelden (Model.Simulasyon) okunur. Görsel olarak
 * eklenenler: kişinin sokağın ortası yerine eni içinde bir yerde yürümesi ve toplanma alanına
 * girdikten sonra boş bir yere geçmesi. Bunlar sonuçları değiştirmez.
 */
var Olay3B = (function () {
  var RENK = { yuruyor: '#2563eb', rota: '#f97316', ulasti: '#22a35a', sigmadi: '#dc2626', mahsur: '#7e22ce' };
  var CIKIYOR = 1, YOLDA = 2, ULASTI = 3, MAHSUR = 4;

  // ------------------------------------------------------------- insan modeli

  // bolge = (parça, renk türü). Parça: 0 gövde/baş · 1-2 bacak · 3-4 kol. Renk: 0 durum rengi · 1 pantolon · 2 ten · 3 saç
  function insanAgi(ayrintili) {
    var p = [], n = [], b = [], c = [];
    function ekle(g, parca, tur, koyu) {
      g = g.index ? g.toNonIndexed() : g;
      var a = g.attributes.position, m = g.attributes.normal;
      for (var i = 0; i < a.count; i++) { p.push(a.getX(i), a.getY(i), a.getZ(i)); n.push(m.getX(i), m.getY(i), m.getZ(i)); b.push(parca, tur); c.push(koyu, koyu, koyu); }
    }
    function kutu(ex, ey, ez, x, y, z, ust) {           // ust: üst yüzün genişlik çarpanı
      var g = new THREE.BoxGeometry(ex, ey, ez), a = g.attributes.position;
      if (ust) for (var i = 0; i < a.count; i++) if (a.getY(i) > 0) a.setZ(i, a.getZ(i) * ust);
      g.translate(x, y, z); return g;
    }
    if (ayrintili) {
      ekle(kutu(0.24, 0.58, 0.36, 0, 1.13, 0, 1.18), 0, 0, 1);
      ekle(kutu(0.15, 0.84, 0.15, 0, 0.43, 0.1), 1, 1, 1); ekle(kutu(0.15, 0.84, 0.15, 0, 0.43, -0.1), 2, 1, 1);
      ekle(kutu(0.24, 0.07, 0.14, 0.05, 0.035, 0.1), 1, 1, 0.35); ekle(kutu(0.24, 0.07, 0.14, 0.05, 0.035, -0.1), 2, 1, 0.35);
      ekle(kutu(0.11, 0.56, 0.1, 0, 1.12, 0.265), 3, 0, 0.86); ekle(kutu(0.11, 0.56, 0.1, 0, 1.12, -0.265), 4, 0, 0.86);
      var bas = new THREE.IcosahedronGeometry(0.125, 1); bas.translate(0.01, 1.575, 0); ekle(bas, 0, 2, 1);
      var sac = new THREE.SphereGeometry(0.14, 7, 4, 0, Math.PI * 2, 0, Math.PI * 0.5); sac.translate(-0.015, 1.59, 0); ekle(sac, 0, 3, 1);
    } else {
      ekle(kutu(0.26, 0.64, 0.46, 0, 1.1, 0), 0, 0, 1); ekle(kutu(0.2, 0.8, 0.3, 0, 0.4, 0), 0, 1, 1); ekle(kutu(0.22, 0.26, 0.22, 0, 1.56, 0), 0, 2, 0.85);
    }
    var g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('bolge', new THREE.Float32BufferAttribute(b, 2));
    return g;
  }

  var ORTAK = 'attribute vec4 yer;\nattribute vec4 hal;\nattribute vec3 ton;\nattribute vec2 bolge;\nuniform float uOran, uZaman, uTempo, uBuyut;\nvec2 kisiYeri() { return mix(yer.xy, yer.zw, uOran); }\n' +
    'float kisiBoyu() { vec2 k = kisiYeri(); float uz = -(viewMatrix * vec4(k.x, 0.0, k.y, 1.0)).z; return clamp(uz * uBuyut, 1.0, 4.5) * (0.9 + 0.2 * fract(hal.z * 7.31)); }\n';
  function malzemeler(U) {
    function bagla(m, f) { m.onBeforeCompile = function (s) { Object.assign(s.uniforms, U); f(s); }; return m; }
    var kisi = bagla(new THREE.MeshLambertMaterial({ vertexColors: true }), function (s) {
      s.vertexShader = ORTAK + s.vertexShader
        .replace('#include <color_vertex>', '#include <color_vertex>\n' +
          'if (bolge.y < 0.5) vColor.xyz *= ton * (0.8 + 0.4 * fract(hal.z * 3.7));\n' +
          'else if (bolge.y < 1.5) vColor.xyz *= mix(vec3(0.02, 0.03, 0.06), vec3(0.2, 0.18, 0.15), fract(hal.z * 5.1));\n' +
          'else if (bolge.y < 2.5) vColor.xyz *= mix(vec3(0.78, 0.5, 0.34), vec3(0.42, 0.23, 0.13), fract(hal.z * 11.3));\n' +
          'else vColor.xyz *= mix(vec3(0.012, 0.01, 0.008), vec3(0.16, 0.12, 0.09), pow(fract(hal.z * 13.7), 2.0));')
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' +
          'float aci = mix(hal.x, hal.y, uOran), ca = cos(aci), sa = sin(aci);\n' +
          'objectNormal = vec3(objectNormal.x * ca + objectNormal.z * sa, objectNormal.y, -objectNormal.x * sa + objectNormal.z * ca);')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n' +
          'float evre = uZaman * uTempo + hal.z * 6.2832, sal = 0.0;\n' +
          'if (hal.w > 0.5 && bolge.x > 0.5) {\n' +
          '  float yan = (bolge.x < 1.5 || bolge.x > 3.5) ? 1.0 : -1.0, kalca = bolge.x < 2.5 ? 0.85 : 1.38;\n' +
          '  sal = sin(evre) * yan * (bolge.x < 2.5 ? 0.52 : 0.42);\n' +
          '  float h = transformed.y - kalca; transformed = vec3(transformed.x * cos(sal) - h * sin(sal), kalca + transformed.x * sin(sal) + h * cos(sal), transformed.z);\n' +
          '}\n' +
          'if (hal.w > 0.5) transformed.y += 0.035 * abs(cos(evre));\n' +
          'transformed *= kisiBoyu();\n' +
          'transformed = vec3(transformed.x * ca + transformed.z * sa, transformed.y, -transformed.x * sa + transformed.z * ca);\n' +
          'vec2 ky = kisiYeri(); transformed += vec3(ky.x, 0.0, ky.y);');
    });
    var golge = bagla(new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -7, polygonOffsetUnits: -28 }), function (s) {
      s.vertexShader = ORTAK + 'varying vec2 vG;\n' + s.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nvG = position.xz; vec2 ky = kisiYeri(); float kb = kisiBoyu(); transformed = vec3(ky.x + position.x * 0.52 * kb - 0.1 * kb, 0.0, ky.y + position.z * 0.42 * kb - 0.16 * kb);');
      s.fragmentShader = 'varying vec2 vG;\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= 0.42 * smoothstep(1.0, 0.25, length(vG));');
    });
    return { kisi: kisi, golge: golge };
  }

  // ----------------------------------------------------------------- kişiler

  function Kalabalik(sahne, sim, parklar, sade) {
    var N = sim.N, r = Model.rastgele(sim.tohum + 5000), i, self = this;
    this.sahne = sahne; this.sim = sim; this.sade = sade; this.t = sim.t; this.parklar = parklar;
    this.gelen = parklar.map(function () { return 0; });
    this.x = new Float32Array(N).fill(NaN); this.y = new Float32Array(N); this.aci = new Float32Array(N);
    this.ox = new Float32Array(N); this.oy = new Float32Array(N); this.oaci = new Float32Array(N);
    this.kx = new Float32Array(N); this.ky = new Float32Array(N);             // sokak eni içindeki kayma (yumuşatılmış)
    this.u = new Float32Array(N); this.z = new Float32Array(N);
    this.mx = new Float32Array(N); this.my = new Float32Array(N); this.mahsurSay = {};   // yolu kapananların bekleme yeri
    this.yeri = new Int32Array(N).fill(-1); this.yuruyor = new Uint8Array(N); this.tasan = new Uint8Array(N);
    for (i = 0; i < N; i++) { this.u[i] = r() * 2 - 1; this.z[i] = r(); }
    this.kayma = sim.ag.kenarlar.map(function (ke) {                          // tek yana park edilmişse kişiler öbür yana kayar
      var e = ke.genislik - ke.gecilebilir;
      return Math.round(e / 2) === 1 ? -(Kent3B.karma(ke.id) < 0.5 ? 1 : -1) * e / 2 : 0;
    });
    this.renkler = Object.keys(RENK).map(function (k) { return Kent3B.renk(RENK[k]); });       // sıra: yürüyor, rota, ulaştı, sığmadı, mahsur

    this.U = { uOran: { value: 1 }, uZaman: { value: 0 }, uTempo: { value: 9 }, uBuyut: { value: 0.003 } };
    var M = malzemeler(this.U);
    // İki takım: yakındakiler ayrıntılı, uzaktakiler sade çizilir; ekranda olmayanlar hiç çizilmez
    this.takim = [true, false].map(function (yakin) {
      var d = {}, yer = new THREE.InstancedBufferGeometry();
      [['yer', 4], ['hal', 4], ['ton', 3]].forEach(function (a) { d[a[0]] = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, N) * a[1]), a[1]); d[a[0]].setUsage(THREE.DynamicDrawUsage); });
      yer.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, -1, 0, 1, 1, 0, 1, 1, 0, -1], 3)); yer.setIndex([0, 1, 2, 0, 2, 3]);
      var ag = [new THREE.Mesh(insanAgi(yakin), M.kisi), new THREE.Mesh(yer, M.golge)];
      ag.forEach(function (m) { Object.keys(d).forEach(function (k) { m.geometry.setAttribute(k, d[k]); }); m.geometry.instanceCount = 0; m.frustumCulled = false; sahne.add(m); });
      ag[1].renderOrder = 8;
      return { d: d, ag: ag, n: 0 };
    });
    this.liste = new Int32Array(N); this.n = 0; this.tur = new Uint8Array(N); this.yeni = true; this.bakis = '';
    this.seritKur();
    this.konumAl(0);
  }

  // Sokaktaki anlık kalabalık: her 20 m'lik hücre kendi yoğunluğunun renginde
  Kalabalik.prototype.seritKur = function () {
    var T = new Kent3B.Toplayici(), beyaz = new THREE.Color(1, 1, 1), hb = this.hucreBas = [];
    this.sim.ag.kenarlar.forEach(function (ke) {
      for (var c = 0; c < ke.hucreSay; c++) {
        var s0 = c * ke.hucreUz, s1 = s0 + ke.hucreUz, l = [Geo.cizgiNoktasi(ke.pts, ke.kum, s0)];
        ke.kum.forEach(function (k, j) { if (k > s0 + 0.1 && k < s1 - 0.1) l.push(ke.pts[j]); });
        l.push(Geo.cizgiNoktasi(ke.pts, ke.kum, s1));
        hb.push(T.p.length / 3);
        Kent3B.serit(T, l, Math.max(0.6, ke.genislik / 2 - 0.1), beyaz);
      }
    });
    hb.push(T.p.length / 3);
    var g = T.geometri();
    this.los = new THREE.Float32BufferAttribute(new Float32Array(T.p.length / 3 * 4), 4); this.los.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('color', this.los);
    this.serit = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -24 }));
    this.serit.renderOrder = 6; this.serit.frustumCulled = false; this.sahne.add(this.serit);
  };
  Kalabalik.prototype.seritBoya = function () {
    var hy = this.sim.hucreYog, a = this.los.array, hb = this.hucreBas;
    for (var c = 0; c < hy.length; c++) {
      var r = hy[c] >= 0.31 ? (this['los' + Cizim.losAd(hy[c])] = this['los' + Cizim.losAd(hy[c])] || Kent3B.renk(Cizim.losRenk(hy[c]))) : null;
      for (var j = hb[c] * 4; j < hb[c + 1] * 4; j += 4) {
        if (r) { a[j] = r.r; a[j + 1] = r.g; a[j + 2] = r.b; }
        a[j + 3] = r ? 0.62 : 0;
      }
    }
    this.los.needsUpdate = true;
  };

  var O = { x: 0, y: 0, dx: 1, dy: 0 };
  function kenarNoktasi(ke, s) {
    var p = ke.pts, m = ke.kum, n = p.length, i = 1;
    while (i < n - 1 && m[i] < s) i++;
    var L = m[i] - m[i - 1], t = L > 0 ? Math.max(0, Math.min(1, (s - m[i - 1]) / L)) : 0, a = p[i - 1], b = p[i];
    O.x = a[0] + t * (b[0] - a[0]); O.y = a[1] + t * (b[1] - a[1]);
    if (L > 0) { O.dx = (b[0] - a[0]) / L; O.dy = (b[1] - a[1]) / L; }
  }

  // Modelin son adımından sonra herkesin yerini okur. gecen: önceki okumadan bu yana geçen adım (sn)
  Kalabalik.prototype.konumAl = function (gecen) {
    var sim = this.sim, ag = sim.ag, N = sim.N, d = sim.durum, f = 1 - Math.pow(0.6, Math.max(1, gecen)), n = 0, yur = 0;
    this.ox.set(this.x); this.oy.set(this.y); this.oaci.set(this.aci);
    for (var i = 0; i < N; i++) {
      var s = d[i], x, z, dx = 0, dy = 0, yuru = 0, r;
      if (s === 0) continue;
      if (s === CIKIYOR || s === YOLDA) {
        var ilk = this.x[i] !== this.x[i], ke, hx, hy, b = ag.binalar[sim.bina[i]];
        if (s === CIKIYOR) {
          ke = ag.kenarlar[b.baglanti.k]; kenarNoktasi(ke, b.baglanti.s);
          var o = b.baglanti.d > 0 ? 1 - Math.max(0, sim.bagKalan[i]) / b.baglanti.d : 1;
          dx = O.x - b.merkez[0]; dy = O.y - b.merkez[1]; x = b.merkez[0] + dx * o; z = b.merkez[1] + dy * o; hx = hy = 0;
          var L = Math.sqrt(dx * dx + dy * dy) || 1; hx = dy / L * this.u[i] * 0.9; hy = -dx / L * this.u[i] * 0.9;
        } else {
          ke = ag.kenarlar[sim.kenar[i]]; kenarNoktasi(ke, sim.s[i]);
          var yari = Math.max(0.2, ke.gecilebilir / 2 - 0.4), k = this.u[i] * yari * sim.yon[i] + this.kayma[ke.k], ileri = (this.z[i] - 0.5) * 1.6;
          hx = O.dy * k + O.dx * ileri; hy = -O.dx * k + O.dy * ileri; x = O.x; z = O.y; dx = O.dx * sim.yon[i]; dy = O.dy * sim.yon[i];
        }
        if (ilk) { this.kx[i] = hx; this.ky[i] = hy; } else { this.kx[i] += (hx - this.kx[i]) * f; this.ky[i] += (hy - this.ky[i]) * f; }
        x += this.kx[i]; z += this.ky[i];
        r = sim.bilgili[i] ? 1 : 0; yuru = 1;
        if (ilk) { this.ox[i] = x; this.oy[i] = z; this.oaci[i] = Math.atan2(dy, dx); }
      } else {                                          // alana ulaşan ya da yolu kapalı kalan: yerine yürür, orada durur
        var q;
        if (s === ULASTI) {
          var p = this.parklar[sim.hedef[i]];
          if (!p || !p.yer.length) continue;
          if (this.yeri[i] < 0) { this.yeri[i] = this.gelen[p.i]++; this.tasan[i] = this.yeri[i] >= p.kapasite ? 1 : 0; }
          q = p.yer[this.yeri[i] % p.yer.length]; r = this.tasan[i] ? 3 : 2;
        } else { q = this.mahsurYeri(i); r = 4; }
        if (this.x[i] !== this.x[i]) { x = q.x; z = q.y; this.ox[i] = x; this.oy[i] = z; }
        else {
          dx = q.x - this.x[i]; dy = q.y - this.y[i]; var u = Math.sqrt(dx * dx + dy * dy), a = sim.hiz[i] * gecen;
          if (u <= a || u < 0.05) { x = q.x; z = q.y; if (u < 0.4) dx = dy = 0; } else { x = this.x[i] + dx / u * a; z = this.y[i] + dy / u * a; yuru = 1; yur++; }
        }
      }
      if (dx || dy) { var hed = Math.atan2(dy, dx), e = this.oaci[i]; while (hed - e > Math.PI) hed -= 6.283185; while (hed - e < -Math.PI) hed += 6.283185; this.aci[i] = e + (hed - e) * Math.max(0.5, f); }
      this.x[i] = x; this.y[i] = z; this.yuruyor[i] = yuru && (Math.abs(x - this.ox[i]) + Math.abs(z - this.oy[i]) > 0.12 * Math.min(1, gecen) || gecen === 0) ? 1 : 0;
      this.tur[i] = r; this.liste[n++] = i;
    }
    this.n = n; this.parkaGiden = yur; this.yeni = true;
    this.seritBoya();
  };

  // Tüm yolları kapalı kişi, çıkabildiği yerde kendi binasından olanlarla yan yana bekler
  var MY = { x: 0, y: 0 };
  Kalabalik.prototype.mahsurYeri = function (i) {
    if (this.yeri[i] < 0) {
      var bi = this.sim.bina[i], b = this.sim.ag.binalar[bi], n = this.yeri[i] = this.mahsurSay[bi] = (this.mahsurSay[bi] || 0) + 1, x = this.x[i], y = this.y[i];
      if (x !== x) {
        if (b.baglanti) { kenarNoktasi(this.sim.ag.kenarlar[b.baglanti.k], b.baglanti.s); x = O.x; y = O.y; } else { x = b.merkez[0]; y = b.merkez[1] - Math.sqrt(b.alan || 100) / 2 - 3; }
      }
      this.mx[i] = x + 0.55 * Math.sqrt(n) * Math.cos(n * 2.4); this.my[i] = y + 0.55 * Math.sqrt(n) * Math.sin(n * 2.4);
    }
    MY.x = this.mx[i]; MY.y = this.my[i];
    return MY;
  };

  // Kişileri kameraya göre iki takıma dağıtır
  Kalabalik.prototype.dagit = function (kamera, tan) {
    var e = kamera.matrixWorld.elements, p = kamera.position, b = [p.x, p.y, p.z, e[0], e[2], e[8], e[9], e[10]].map(function (v) { return Math.round(v * 50); }).join();
    if (!this.yeni && b === this.bakis) return;
    this.yeni = false; this.bakis = b;
    var yatay = tan * kamera.aspect * 1.12, dik = tan * 1.12, T = this.takim, sinir = this.sade ? 0 : 85, i, j, k;
    T[0].n = T[1].n = 0;
    for (k = 0; k < this.n; k++) {
      i = this.liste[k];
      var dx = this.x[i] - p.x, dy = -p.y, dz = -this.y[i] - p.z, w = -(dx * e[8] + dy * e[9] + dz * e[10]);
      if (w < -3) continue;
      var sag = dx * e[0] + dy * e[1] + dz * e[2], ust = dx * e[4] + dy * e[5] + dz * e[6];
      if (Math.abs(sag) > w * yatay + 5 || Math.abs(ust) > w * dik + 6) continue;
      var t = T[w < sinir ? 0 : 1], y = t.d.yer.array, h = t.d.hal.array, c = t.d.ton.array, r = this.renkler[this.tur[i]];
      j = t.n * 4;
      y[j] = this.ox[i]; y[j + 1] = -this.oy[i]; y[j + 2] = this.x[i]; y[j + 3] = -this.y[i];
      h[j] = this.oaci[i]; h[j + 1] = this.aci[i]; h[j + 2] = this.z[i]; h[j + 3] = this.yuruyor[i];
      j = t.n * 3; c[j] = r.r; c[j + 1] = r.g; c[j + 2] = r.b;
      t.n++;
    }
    T.forEach(function (t) {
      t.ag.forEach(function (m) { m.geometry.instanceCount = t.n; m.visible = t.n > 0; });
      Object.keys(t.d).forEach(function (k) { var a = t.d[k]; a.updateRange.count = t.n * a.itemSize; if (t.n) a.needsUpdate = true; });
    });
  };

  // Her karede: iki adım arasındaki oran, yürüyüş temposu ve uzaktan görünürlük
  Kalabalik.prototype.kare = function (oran, zaman, hiz, pikselMetre) {
    this.U.uOran.value = Math.max(0, Math.min(1, oran)); this.U.uZaman.value = zaman % 1000;
    this.U.uTempo.value = 11.5 * Math.max(0.9, Math.min(1.7, hiz)); this.U.uBuyut.value = pikselMetre * 6 / 1.7;   // kişi ekranda en az ~6 piksel
  };
  Kalabalik.prototype.yuruyenVar = function () { return this.parkaGiden > 0; };
  Kalabalik.prototype.gez = function (f) { for (var i = 0; i < this.sim.N; i++) if (this.sim.durum[i] !== 0 && this.x[i] === this.x[i]) f(i, this.x[i], this.y[i]); };
  Kalabalik.prototype.yer = function (i, o) {
    if (i < 0 || i >= this.sim.N || this.x[i] !== this.x[i]) return null;
    return { x: this.ox[i] + (this.x[i] - this.ox[i]) * o, y: this.oy[i] + (this.y[i] - this.oy[i]) * o, aci: this.oaci[i] + (this.aci[i] - this.oaci[i]) * o, yuruyor: this.yuruyor[i] };
  };
  Kalabalik.prototype.sil = function () {
    var s = this.sahne;
    this.takim[0].ag.concat(this.takim[1].ag, this.serit).forEach(function (m) { s.remove(m); m.geometry.dispose(); m.material.dispose(); });
  };

  // ------------------------------------------------------------ hasar ve enkaz

  var MOLOZ = ['#a7a096', '#8f8980', '#bdb5a8', '#7d776f', '#a4694f', '#8c5642', '#c7bfb2', '#6e6a64'];

  // Göçen bina: taban üstünde yığın + enkaz yayılma mesafesine (model: enkazOrani × yükseklik) kadar moloz
  function enkaz(b, menzil) {
    var T = new Kent3B.Toplayici(), r = Model.rastgele(1 + Math.floor(Kent3B.karma(b.id) * 1e6)), tepe = Math.max(1.4, Math.min(5.5, b.H * 0.24)), m = b.merkez;
    var halka = [[Kent3B.otele(b.P, Math.min(menzil, 4) * 0.75), 0.02], [b.P, tepe * 0.5]].concat([0.6, 0.25].map(function (k, i) {
      return [b.P.map(function (p) { return [m[0] + (p[0] - m[0]) * k, m[1] + (p[1] - m[1]) * k]; }), tepe * (i ? 0.95 : 0.8)];
    }));
    var U = [[0, 0], [0, 0], [0, 0], [0, 0]], ty = Kent3B.renk('#8b8378'), t;
    for (var h = 0; h < 3; h++) for (var j = 0; j < b.P.length; j++) {
      var s = (j + 1) % b.P.length, A = halka[h], B = halka[h + 1];
      T.yuz([[A[0][j][0], A[0][j][1], A[1]], [A[0][s][0], A[0][s][1], A[1]], [B[0][s][0], B[0][s][1], B[1]], [B[0][j][0], B[0][j][1], B[1]]], U, ty, b.i);
    }
    T.yatay(halka[3][0], halka[3][1], function () { return [0, 0]; }, ty, b.i);
    // Üst üste çökmüş kat döşemeleri: taban biçiminde, eğik plakalar
    var plaka = Math.min(6, b.kat), beton = [Kent3B.renk('#a59f94'), Kent3B.renk('#918b81'), Kent3B.renk('#b0aa9e')];
    for (t = 0; t < plaka; t++) {
      var olc = 0.92 - 0.3 * t / plaka - 0.1 * r(), ex = (r() - 0.5) * 0.16, ey = (r() - 0.5) * 0.16, kx = (r() - 0.5) * 3, ky = (r() - 0.5) * 3, tb = 0.5 + tepe * (0.3 + 0.95 * t / plaka), renkP = beton[t % 3];
      var L = b.P.map(function (p) { var dx = (p[0] - m[0]) * olc, dy = (p[1] - m[1]) * olc; return [m[0] + dx + kx, m[1] + dy + ky, Math.max(0.3, tb + dx * ex + dy * ey)]; });
      L.forEach(function (p, j) { var q = L[(j + 1) % L.length]; T.yuz([[p[0], p[1], p[2] - 0.38], [q[0], q[1], q[2] - 0.38], q, p], U, renkP, b.i, [0.55, 0.55, 0.75, 0.75]); });
      var ilk = T.p.length / 3;
      T.yatay(L, 0, function () { return [0, 0]; }, renkP, b.i);
      L.forEach(function (p, j) { T.p[(ilk + j) * 3 + 1] = p[2]; });      // yatay plakayı eğ
    }
    var g = new THREE.Group(), yigin = new THREE.Mesh(T.geometri(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    yigin.castShadow = yigin.receiveShadow = true; g.add(yigin);

    var sn = Kent3B.sinirlar(Kent3B.otele(b.P, menzil)), c = b.P.concat([b.P[0]]), k = Geo.kumulatif(c), parca = [], adet = Math.max(120, Math.min(520, b.alan * 0.9 + k[k.length - 1] * menzil * 0.5));
    for (t = 0; t < 9000 && parca.length < adet; t++) {
      var x = sn[0] + r() * (sn[2] - sn[0]), y = sn[1] + r() * (sn[3] - sn[1]), d = Geo.cizgiyeYakin(x, y, c, k).d, ic = Kent3B.icinde(b.P, x, y);
      if (!ic && (d > menzil || r() > Math.pow(1 - d / menzil, 1.4))) continue;
      parca.push({ x: x, y: y, h: ic ? tepe * (0.5 + 0.55 * Math.min(1, d / 4)) * (0.75 + 0.5 * r()) : tepe * 0.45 * Math.pow(1 - d / menzil, 2), b: (ic ? 1 : 0.35 + 0.65 * (1 - d / menzil)) });
    }
    var I = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial(), Math.max(1, parca.length)), M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    parca.forEach(function (o, i) {
      e.set((r() - 0.5) * 1.2, r() * 6.28, (r() - 0.5) * 1.2); q.setFromEuler(e);
      M.compose(new THREE.Vector3(o.x, o.h, -o.y), q, new THREE.Vector3((0.5 + 2.4 * r()) * o.b, (0.16 + 0.5 * r()) * o.b, (0.5 + 1.7 * r()) * o.b));
      I.setMatrixAt(i, M); I.setColorAt(i, r() < 0.12 ? b.cephe : Kent3B.renk(MOLOZ[Math.floor(r() * MOLOZ.length)]));
    });
    I.castShadow = I.receiveShadow = true; I.frustumCulled = false; g.add(I);
    return g;
  }

  var CARPI = null, TOZ = null;                 // dokular bir kez üretilir, her koşuda yeniden kullanılır
  function carpiDokusu() {
    if (CARPI) return CARPI;
    var c = document.createElement('canvas'), x = c.getContext('2d'); c.width = c.height = 96;
    x.lineCap = 'round';
    [['#ffffff', 26], ['#dc2626', 15]].forEach(function (s) { x.strokeStyle = s[0]; x.lineWidth = s[1]; x.beginPath(); x.moveTo(22, 22); x.lineTo(74, 74); x.moveTo(74, 22); x.lineTo(22, 74); x.stroke(); });
    return (CARPI = new THREE.CanvasTexture(c));
  }
  function tozDokusu() {
    if (TOZ) return TOZ;
    var c = document.createElement('canvas'), x = c.getContext('2d'); c.width = c.height = 64;
    var g = x.createRadialGradient(32, 32, 2, 32, 32, 32); g.addColorStop(0, 'rgba(200,188,170,.9)'); g.addColorStop(1, 'rgba(200,188,170,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    return (TOZ = new THREE.CanvasTexture(c));
  }

  // Göçen binaları, enkazı ve kapanan yolları gösterir. canli: göçme anı da oynatılsın mı?
  function Hasar(sahne, sim, BH, SH, canli) {
    var self = this, P = sim.ag.P, g = this.g = new THREE.Group(), YAY = new Kent3B.Toplayici(), kahve = Kent3B.renk('#8a5a3c');
    sahne.add(g); this.sahne = sahne; this.yikilan = []; this.sure = canli ? 0 : 99;
    BH.bina.forEach(function (b) {
      if (!sim.hasar.yikik[b.i]) return;
      var menzil = P.enkazOrani * b.H, e = enkaz(b, menzil), o = { enkaz: e, bas: Kent3B.karma(b.id + 'z') * 0.7 };
      YAY.yatay(Kent3B.otele(b.P, menzil), 0, function () { return [0, 0]; }, kahve, b.i);
      g.add(e);
      if (canli) {
        o.bina = Kent3B.binaAglari([b], null, true); g.add(o.bina); e.scale.y = 0.001;
        var n = 46, p = [], r = Model.rastgele(b.i + 3), s = Kent3B.sinirlar(b.P);
        for (var i = 0; i < n; i++) p.push(s[0] - 3 + r() * (s[2] - s[0] + 6), 1 + r() * b.H * 0.7, -(s[1] - 3 + r() * (s[3] - s[1] + 6)));
        var tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
        o.toz = new THREE.Points(tg, new THREE.PointsMaterial({ map: tozDokusu(), size: 16, transparent: true, opacity: 0, depthWrite: false })); g.add(o.toz);
      }
      self.yikilan.push(o);
    });
    if (YAY.i.length) g.add(Kent3B.yerAgi(YAY, 4, { transparent: true, opacity: 0.38 }));

    // Yolun kapandığı noktalar: kırmızı çarpı; enkaz varsa yolun enine moloz
    var moloz = [], isaret = [], r = Model.rastgele(17);
    this.uzakIsaret = new THREE.Group(); g.add(this.uzakIsaret);
    sim.hasar.bloklar.forEach(function (l, k) {
      if (!l) return;
      var ke = sim.ag.kenarlar[k];
      l.forEach(function (s) {
        kenarNoktasi(ke, s);
        if (!ke.kapali) for (var i = 0; i < 26; i++) { var e = (r() - 0.5) * ke.genislik, u = (r() - 0.5) * 5; moloz.push([O.x + O.dy * e + O.dx * u, O.y - O.dx * e + O.dy * u, r()]); }
        if (isaret.some(function (q) { return Math.hypot(q[0] - O.x, q[1] - O.y) < 9; })) return;     // aynı yerde tek işaret
        isaret.push([O.x, O.y]);
        var boy = Math.max(5, Math.min(9, ke.genislik)), y = new THREE.Mesh(new THREE.PlaneGeometry(boy, boy), new THREE.MeshBasicMaterial({ map: carpiDokusu(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -9, polygonOffsetUnits: -36 }));
        y.rotation.set(-Math.PI / 2, 0, Math.atan2(O.dy, O.dx)); y.position.set(O.x, 0.9, -O.y); y.renderOrder = 9; g.add(y);
        var c = new THREE.Sprite(new THREE.SpriteMaterial({ map: carpiDokusu(), depthTest: false, sizeAttenuation: false, transparent: true }));
        c.scale.set(0.034, 0.034, 1); c.position.set(O.x, 2, -O.y); c.renderOrder = 30; self.uzakIsaret.add(c);
      });
    });
    if (moloz.length) {
      var I = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial(), moloz.length), M = new THREE.Matrix4(), q = new THREE.Quaternion();
      moloz.forEach(function (o, i) {
        q.setFromEuler(new THREE.Euler((r() - 0.5) * 0.9, r() * 6.28, (r() - 0.5) * 0.9));
        M.compose(new THREE.Vector3(o[0], 0.25 + 0.5 * o[2], -o[1]), q, new THREE.Vector3(0.5 + 1.5 * r(), 0.25 + 0.6 * r(), 0.5 + 1.2 * r()));
        I.setMatrixAt(i, M); I.setColorAt(i, Kent3B.renk(MOLOZ[Math.floor(r() * MOLOZ.length)]));
      });
      I.castShadow = I.receiveShadow = true; I.frustumCulled = false; g.add(I);
    }
  }

  // Göçme anını ilerletir; sürüyorsa true döner
  Hasar.prototype.ilerle = function (dt) {
    if (this.sure > 9 || !this.yikilan.length) return false;
    this.sure += dt;
    var s = this.sure, g = this.g;
    this.yikilan.forEach(function (o) {
      var t = Math.max(0, Math.min(1, (s - 0.35 - o.bas) / 1.7)), d = t * t;
      if (o.bina) { o.bina.scale.y = 1 - 0.93 * d; o.bina.visible = t < 1; }
      o.enkaz.scale.y = Math.max(0.001, Math.min(1, (t - 0.45) / 0.55));
      if (o.toz) { var u = (s - 0.5 - o.bas) / 5; o.toz.visible = u > 0 && u < 1; o.toz.material.opacity = u < 0.2 ? u * 3.6 : 0.72 * (1 - (u - 0.2) / 0.8); o.toz.material.size = 13 + 22 * Math.max(0, u); o.toz.position.y = 5 * Math.max(0, u); }
    });
    if (s > 9) this.yikilan.forEach(function (o) { if (o.bina) Kent3B.bosalt(o.bina); if (o.toz) g.remove(o.toz); });
    return true;
  };
  // Yakındayken yola çizilen çarpı yeter; uzaktan bakınca sabit boyda işaret gösterilir
  Hasar.prototype.uzaklik = function (d) { this.uzakIsaret.visible = d > 230; };
  Hasar.prototype.sil = function () { Kent3B.bosalt(this.g); };

  return { Kalabalik: Kalabalik, Hasar: Hasar, RENK: RENK };
})();
