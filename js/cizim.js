/*
 * cizim.js — Harita çizimi (Leaflet) ve canlı simülasyon katmanı
 *
 * Binalar, sokaklar ve toplanma alanları Leaflet katmanlarıdır (tıklanabilir).
 * Simülasyon sırasında hareket eden kişiler, enkaz ve kalabalık ise haritanın
 * üstündeki ayrı bir <canvas> üzerine her karede yeniden çizilir.
 * 3B görünüm (gorunum3b.js) renkleri ve değişiklik haberlerini buradan alır.
 */
var Cizim = (function () {
  var harita, renderer, cb;
  var altliklar = {}, aktifAltlik = null;
  var grupBina, grupSokak, grupToplanma, grupGecici, grupAday;
  var binaK = {}, sokakK = {}, toplanmaK = {};
  var proje = null, sonuc = null, sim = null, secili = null;
  var modlar = { '2b': { bina: 'veri', sokak: 'genislik' }, '3b': { bina: 'sade', sokak: 'sade' } };   // her görünümün kendi renk seçimi
  var gorunum = '2b', mod = modlar['2b'], altlikAdi = 'osm';
  var etiketAcik = false;
  var tuval, ctx, lejantDiv;

  // ------------------------------------------------------------ renk ölçekleri

  // Fruin (1971) yaya yolu hizmet düzeyi (kişi/m²)
  var LOS = [
    [0.31, '#1a9850', 'A (serbest)'], [0.43, '#91cf60', 'B'], [0.72, '#d9ef8b', 'C'],
    [1.08, '#fee08b', 'D'], [2.17, '#fc8d59', 'E (sıkışık)'], [Infinity, '#d73027', 'F (tıkanık)']
  ];
  function losRenk(rho) { for (var i = 0; i < LOS.length; i++) if (rho <= LOS[i][0]) return LOS[i][1]; }
  function losAd(rho) { for (var i = 0; i < LOS.length; i++) if (rho <= LOS[i][0]) return LOS[i][2].charAt(0); }

  // Sınıflı renk ölçeği: esikler artan, renkler esik sayısı+1 kadar
  function sinif(v, esikler, renkler) {
    for (var i = 0; i < esikler.length; i++) if (v < esikler[i]) return renkler[i];
    return renkler[renkler.length - 1];
  }
  var SICAK = ['#fff3c4', '#fdd57e', '#f8a145', '#e3632d', '#a6261d'];
  var RISK = ['#ffe9a8', '#fdb863', '#f46d43', '#d73027', '#7f0000'];

  var BINA_MODLARI = {
    veri: { ad: 'Veri durumu' },
    kat: { ad: 'Kat sayısı', esik: [3, 5, 7, 10], renk: SICAK, etiket: ['1–2', '3–4', '5–6', '7–9', '10+'] },
    yas: { ad: 'Yapım dönemi' },
    kullanim: { ad: 'Kullanım' },
    hasar: { ad: 'Ağır/çok ağır hasar olasılığı (model)', esik: [0.02, 0.04, 0.08, 0.15], renk: RISK, etiket: ['< %2', '%2–4', '%4–8', '%8–15', '≥ %15'] },
    sure: { ad: 'Ort. tahliye süresi (deney)', sonuc: true, esik: [5, 10, 15, 20], renk: ['#1a9850', '#a6d96a', '#fee08b', '#f46d43', '#a50026'], etiket: ['< 5 dk', '5–10 dk', '10–15 dk', '15–20 dk', '≥ 20 dk'] },
    mahsur: { ad: 'Mahsur kalma olasılığı (deney)', sonuc: true, esik: [0.001, 0.05, 0.2, 0.5], renk: ['#e5e7eb', '#fdb863', '#f46d43', '#d73027', '#7f0000'], etiket: ['%0', '< %5', '%5–20', '%20–50', '≥ %50'] },
    beyaz: { ad: 'Beyaz maket', yalin: true },
    sade: { ad: 'Sade / gerçekçi', yalin: true }
  };
  var SOKAK_MODLARI = {
    genislik: { ad: 'Kullanılabilir genişlik', esik: [4, 6, 10, 15], renk: ['#d73027', '#fc8d59', '#fee08b', '#91cf60', '#1a9850'], etiket: ['< 4 m', '4–6 m', '6–10 m', '10–15 m', '≥ 15 m'] },
    veri: { ad: 'Veri durumu' },
    kapanma: { ad: 'Enkazla kapanma olasılığı (deney)', sonuc: true, esik: [0.001, 0.1, 0.25, 0.5], renk: ['#cbd2d9', '#fee08b', '#fdae61', '#f46d43', '#a50026'], etiket: ['%0', '< %10', '%10–25', '%25–50', '≥ %50'] },
    kritik: { ad: 'Kritik sokak: beklenen etkilenen kişi (deney)', sonuc: true, esik: [0.5, 5, 20, 50, 100], renk: ['#cbd2d9', '#ffe9a8', '#fdb863', '#f46d43', '#d73027', '#7f0000'], etiket: ['0', '< 5', '5–20', '20–50', '50–100', '≥ 100 kişi'] },
    yogunluk: { ad: 'Kalabalık: en yüksek yoğunluk (deney)', sonuc: true },
    sikisik: { ad: 'Sıkışıklık süresi > 2 kişi/m² (deney)', sonuc: true, esik: [1, 30, 120, 300], renk: ['#cbd2d9', '#fee08b', '#fdae61', '#f46d43', '#a50026'], etiket: ['yok', '< 30 sn', '30 sn–2 dk', '2–5 dk', '≥ 5 dk'] },
    akis: { ad: 'Kullanım: hasarsız durumda geçen kişi (deney)', sonuc: true, esik: [1, 20, 100, 300, 800], renk: ['#e5e7eb', '#c6dbef', '#6baed6', '#2171b5', '#08519c', '#08306b'], etiket: ['0', '1–20', '20–100', '100–300', '300–800', '≥ 800 kişi'] },
    sade: { ad: 'Sade / gerçekçi', yalin: true }
  };
  var YAS_RENK = { '1980_oncesi': '#c0392b', '1980_2000': '#e6a23c', '2000_sonrasi': '#2e86c1', 'bilinmiyor': '#bdbdbd' };
  var KUL_RENK = { konut: '#c9b79c', okul: '#7e57c2', isyeri: '#42a5f5', ibadet: '#26a69a', diger: '#e0e0e0' };

  // ---------------------------------------------------------------- kurulum

  function kur(divId, geriCagir) {
    cb = geriCagir;
    harita = L.map(divId, { maxZoom: 21, minZoom: 3, zoomSnap: 0.5 }).setView([39.93, 32.86], 16);
    renderer = L.canvas({ padding: 0.3, tolerance: 5 });
    harita.attributionControl.setPrefix('Leaflet');
    L.control.scale({ imperial: false, position: 'bottomright', maxWidth: 120 }).addTo(harita);
    var kuzey = L.DomUtil.create('div', 'kuzey-oku', harita.getContainer());       // yalnızca kâğıtta görünür
    kuzey.innerHTML = '<svg viewBox="0 0 20 24" width="20" height="24"><path d="M10 1 L17 22 L10 17 Z" fill="#1f2933"/><path d="M10 1 L3 22 L10 17 Z" fill="#fff" stroke="#1f2933" stroke-width="1.2"/></svg><b>K</b>';
    altliklar = {
      gri: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 21, maxNativeZoom: 16, attribution: 'Altlık &copy; Esri, HERE, Garmin, &copy; OpenStreetMap katkıcıları' }),
      osm: L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 21, maxNativeZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> katkıcıları' }),
      uydu: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 21, maxNativeZoom: 19, attribution: 'Görüntü &copy; Esri, Maxar, Earthstar Geographics' })
    };
    // Kareler 1 piksel büyük çizilir: ekran ölçeği %125 ya da %150 iken aralarında ince çizgi kalmaz
    Object.keys(altliklar).forEach(function (ad) {
      altliklar[ad].on('tileloadstart', function (e) {
        var b = this.getTileSize();                 // çok yaklaşınca kareler 256 pikselden büyüktür
        e.tile.style.width = (b.x + 1) + 'px'; e.tile.style.height = (b.y + 1) + 'px';
      });
    });
    grupBina = L.layerGroup().addTo(harita);
    grupSokak = L.layerGroup().addTo(harita);
    grupToplanma = L.layerGroup().addTo(harita);
    grupGecici = L.layerGroup().addTo(harita);
    grupAday = L.layerGroup().addTo(harita);

    // Kişiler binaların ve yolların üstünde, park adlarının ve numaraların altında çizilir
    harita.createPane('kisiler').style.cssText = 'z-index:450;pointer-events:none;';
    tuval = L.DomUtil.create('canvas', '', harita.getPane('kisiler'));
    tuval.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;';
    ctx = tuval.getContext('2d');
    harita.on('move', ciz);
    harita.on('resize', function () { boyutla(); ciz(); });
    harita.on('zoomstart', function () { tuval.style.display = 'none'; });
    harita.on('zoomend', function () {
      tuval.style.display = '';
      sokakStilleri();
      etiketleriGuncelle();
      ciz();
    });
    harita.on('click', function (e) { cb.tik(e.latlng); });
    boyutla();
    kontrolKur();
    lejantKur();
  }

  function boyutla() {
    var b = harita.getSize(), dpr = window.devicePixelRatio || 1;
    tuval.width = b.x * dpr; tuval.height = b.y * dpr;
    tuval.style.width = b.x + 'px'; tuval.style.height = b.y + 'px';
  }

  function secenekler(modlar, secili) {
    return Object.keys(modlar).map(function (k) {
      return '<option value="' + k + '"' + (k === secili ? ' selected' : '') + '>' + modlar[k].ad + '</option>';
    }).join('');
  }

  // Görünüm ve Lejant kutuları 2B ve 3B için ortaktır. Açılır-kapanır: kapalıyken
  // haritanın üstünde yalnızca küçük birer düğme kalır.
  function kutu(sinifAdi, ad, acik, html) {
    var d = document.createElement('details');
    d.className = sinifAdi; d.innerHTML = html;
    acikDurumu(d, ad, acik);
    harita.getContainer().parentNode.appendChild(d);
    return d;
  }
  function kontrolKur() {
    var d = kutu('harita-kontrol', 'kontrol', false,
      '<summary>Görünüm</summary>' +
      '<label>Zemin <select id="kAltlik">' +
      '<option value="uydu">Uydu görüntüsü</option><option value="osm">OpenStreetMap</option>' +
      '<option value="gri">Açık gri harita</option><option value="yok">Boş zemin</option></select></label>' +
      '<label>Bina rengi <select id="kBina">' + secenekler(BINA_MODLARI, mod.bina) + '</select></label>' +
      '<label>Sokak rengi <select id="kSokak">' + secenekler(SOKAK_MODLARI, mod.sokak) + '</select></label>' +
      '<label class="onay sadece-2b"><input type="checkbox" id="kEtiket"> Numaraları göster</label>' +
      '<button type="button" id="kYazdir" title="Düz haritayı A4 yatay kâğıda yazdırır ya da PDF olarak kaydeder">Haritayı yazdır</button>');
    d.querySelector('#kAltlik').addEventListener('change', function () { cb.altlik(this.value); });
    d.querySelector('#kBina').addEventListener('change', function () { modAyarla('bina', this.value); });
    d.querySelector('#kSokak').addEventListener('change', function () { modAyarla('sokak', this.value); });
    d.querySelector('#kYazdir').addEventListener('click', function () { cb.yazdir(); });
    d.querySelector('#kEtiket').addEventListener('change', function () { etiketAcik = this.checked; etiketleriGuncelle(); });
  }

  function lejantKur() {
    var d = kutu('lejant', 'lejant', true, '<summary>Lejant</summary><div class="lejant-icerik"></div>');
    lejantDiv = d.querySelector('.lejant-icerik');
  }

  // Kullanıcının açık/kapalı seçimi tarayıcıda hatırlanır. Dar ekranda kutular hep kapalı başlar ki haritayı örtmesin
  function acikDurumu(el, ad, varsayilan) {
    var k = 'tahliye_acik_' + ad, dar;
    function ayarla() {
      var v = null;
      dar = window.innerWidth <= 1100;
      try { v = localStorage.getItem(k); } catch (e) { /* yok */ }
      el.open = !dar && (v === null ? varsayilan : v === '1');
    }
    ayarla();
    window.addEventListener('resize', function () { if ((window.innerWidth <= 1100) !== dar) ayarla(); });
    el.querySelector('summary').addEventListener('click', function () {      // tıklama anında kutu henüz eski durumundadır
      if (!dar) try { localStorage.setItem(k, el.open ? '0' : '1'); } catch (e) { /* yok */ }
    });
  }

  function altlikAyarla(ad) {
    if (aktifAltlik) harita.removeLayer(aktifAltlik);
    aktifAltlik = altliklar[ad] || null;
    altlikAdi = aktifAltlik ? ad : 'yok';
    if (aktifAltlik) aktifAltlik.addTo(harita);
    var s = document.getElementById('kAltlik');
    if (s) s.value = altlikAdi;
    kaynakYaz();
    cb.haber('zemin');
  }

  // Bina ve yollar OpenStreetMap'ten gelir: zeminin kendi yazısında OSM yoksa ayrıca belirtilir
  var VERI_KAYNAK = 'Bina ve yollar &copy; OpenStreetMap katkıcıları';
  function kaynakYaz() {
    var k = harita.attributionControl;
    k.removeAttribution(VERI_KAYNAK);
    if (proje && !proje.sentetik && altlikAdi !== 'osm' && altlikAdi !== 'gri') k.addAttribution(VERI_KAYNAK);
  }

  function modAyarla(tur, deger) {
    mod[tur] = deger;
    var s = document.getElementById(tur === 'bina' ? 'kBina' : 'kSokak');
    if (s && s.value !== deger) s.value = deger;
    if (tur === 'bina') binaStilleri(); else sokakStilleri();
    lejantGuncelle();
  }

  // Açılış renkleri: 2B'de veri durumu ve sokak genişliği, 3B'de gerçekçi görünüm
  function renkleriSifirla() {
    modlar['2b'].bina = 'veri'; modlar['2b'].sokak = 'genislik'; modlar['3b'].bina = modlar['3b'].sokak = 'sade';
    gorunumAyarla(gorunum);
  }

  // Deney sonucunu haritada gösterir. 3B'de binalar sokakları örttüğü için aynı anda tek konu
  // renklendirilir: sokak seçilince binalar beyaz, bina seçilince sokaklar sade kalır
  function sonucGoster(tur, deger) {
    modAyarla(tur, deger);
    if (gorunum === '3b') modAyarla(tur === 'sokak' ? 'bina' : 'sokak', tur === 'sokak' ? 'beyaz' : 'sade');
    if (tur === 'sokak') cb.haber('kusbakisi');
  }
  function sonucRenkleri() {
    modlar['2b'].bina = 'sure'; modlar['3b'].bina = 'beyaz'; modlar['2b'].sokak = modlar['3b'].sokak = 'kritik';
    gorunumAyarla(gorunum);
    cb.haber('kusbakisi');
  }

  // Canlı koşu başlarken deney renkleri kapanır; kişiler ve hasar kendi renkleriyle görünür
  function sonucRenginiKapat() {
    var degisti = false;
    ['2b', '3b'].forEach(function (g) {
      var m = modlar[g], b = BINA_MODLARI[m.bina].sonuc, s = SOKAK_MODLARI[m.sokak].sonuc;
      if (!b && !s) return;
      if (b || m.bina === 'beyaz') m.bina = g === '2b' ? 'veri' : 'sade';
      if (s) m.sokak = g === '2b' ? 'genislik' : 'sade';
      degisti = true;
    });
    if (degisti) gorunumAyarla(gorunum);
  }

  // 2B ↔ 3B geçişi: menüler o görünümün renk seçimini gösterir
  function gorunumAyarla(g) {
    gorunum = g; mod = modlar[g];
    document.getElementById('kBina').value = mod.bina;
    document.getElementById('kSokak').value = mod.sokak;
    binaStilleri(); sokakStilleri(); lejantGuncelle(); ciz();
  }

  // ------------------------------------------------------------ katmanlar

  function projeyiCiz(p) {
    proje = p;
    kaynakYaz();
    sonuc = null;
    grupBina.clearLayers(); grupSokak.clearLayers(); grupToplanma.clearLayers(); grupGecici.clearLayers(); grupAday.clearLayers();
    binaK = {}; sokakK = {}; toplanmaK = {};

    p.binalar.forEach(function (b, i) {
      var k = L.polygon(b.poly, { renderer: renderer, bubblingMouseEvents: false });
      k.on('click', function (e) { cb.nesne('bina', b.id, e.latlng); });
      k.addTo(grupBina);
      binaK[b.id] = { k: k, v: b, i: i };
    });
    p.sokaklar.forEach(function (s, i) {
      var k = L.polyline(s.geo, { renderer: renderer, bubblingMouseEvents: false });
      k.on('click', function (e) { cb.nesne('sokak', s.id, e.latlng); });
      k.addTo(grupSokak);
      sokakK[s.id] = { k: k, v: s, i: i };
    });
    p.toplanma.forEach(toplanmaEkle);
    binaStilleri(); sokakStilleri(); etiketleriGuncelle(); lejantGuncelle();
    cb.haber('proje', p);
  }

  // Yer seçme kipi: açık mahallenin çizimi gizlenir, haritanın ortasında denenecek alanın çerçevesi durur
  var arama = null;
  function aramaKipi(acik, haber) {
    if (!!arama === acik) return;
    var k = harita.getContainer();
    k.classList.toggle('yer-sec', acik);
    if (!acik) {
      harita.off('move zoomend', arama.ciz); harita.off('click', arama.tik);
      arama.kat.remove(); arama = null;
      return;
    }
    if (!harita.getPane('cerceve')) harita.createPane('cerceve').style.cssText = 'z-index:460;pointer-events:none;';
    arama = { boy: 500, haber: haber, svg: arama_svg() };
    arama.kat = L.layerGroup().addTo(harita);
    arama.dis = L.polygon([], { renderer: arama.svg, pane: 'cerceve', stroke: false, fillColor: '#1f2933', fillOpacity: 0.28, interactive: false }).addTo(arama.kat);
    arama.ic = L.polygon([], { renderer: arama.svg, pane: 'cerceve', color: '#c2410c', weight: 3, fill: false, interactive: false }).addTo(arama.kat);
    arama.ciz = cerceveCiz;
    arama.tik = function (e) { harita.setView(e.latlng, Math.max(harita.getZoom(), Math.min(cerceveZoom(), harita.getZoom() + 3))); };
    harita.on('move zoomend', arama.ciz); harita.on('click', arama.tik);
    harita.invalidateSize(false);
    // Örnek mahallenin gerçek bir yeri yoktur: arama bütün Türkiye'den başlar
    if (proje.sentetik) harita.setView([39.1, 35.2], harita.getSize().x > 900 ? 6.5 : 5.5, { animate: false });
    cerceveCiz();
  }
  function arama_svg() { return L.svg({ pane: 'cerceve', padding: 0.5 }); }
  function cerceve() {
    var m = harita.getCenter(), a = arama.boy / 2 / 110570, b = arama.boy / 2 / (111320 * Math.cos(m.lat * Math.PI / 180));
    return { g: m.lat - a, k: m.lat + a, b: m.lng - b, d: m.lng + b };
  }
  // Çerçevenin ekrana rahat sığdığı yakınlık
  function cerceveZoom() {
    var c = cerceve(), s = harita.getSize(), p = harita.project([c.k, c.d], 16).x - harita.project([c.k, c.b], 16).x;
    return Math.floor((16 + Math.log(Math.min(s.x, s.y) * 0.8 / p) / Math.LN2) * 2) / 2;
  }
  function cerceveCiz() {
    var c = cerceve(), s = harita.getBounds().pad(0.6), ic = [[c.g, c.b], [c.k, c.b], [c.k, c.d], [c.g, c.d]];
    var px = harita.latLngToContainerPoint([c.k, c.d]).x - harita.latLngToContainerPoint([c.k, c.b]).x, b = harita.getSize();
    // 2: getirilebilir, 1: çerçeve çok küçük ya da ekrandan büyük, 0: çok uzak
    var uygun = px >= 130 && px <= Math.min(b.x, b.y) * 1.02 ? 2 : px >= 12 ? 1 : 0;
    arama.ic.setLatLngs(px >= 12 ? ic : []);
    arama.dis.setLatLngs(px >= 60 ? [[[s.getSouth(), s.getWest()], [s.getNorth(), s.getWest()], [s.getNorth(), s.getEast()], [s.getSouth(), s.getEast()]], ic] : []);
    if (uygun !== arama.uygun) { arama.uygun = uygun; arama.haber(uygun); }
  }
  function cerceveBoyu(m) { arama.boy = m; if (arama.uygun === 2) harita.setZoom(cerceveZoom()); cerceveCiz(); }
  function yereGit(lat, lng) { harita.setView([lat, lng], cerceveZoom(), { animate: false }); cerceveCiz(); }
  function cerceveyeYaklas() { var m = harita.getCenter(); yereGit(m.lat, m.lng); }

  function toplanmaEkle(t) {
    var s = t.poly ? L.polygon(t.poly, { renderer: renderer, color: '#15803d', weight: 2, fillColor: '#7fb069', fillOpacity: 0.35, interactive: false }).addTo(grupToplanma) : null;
    var m = L.marker([t.lat, t.lng], { draggable: true, icon: toplanmaIkon(t, null) });
    m.on('click', function (e) { cb.nesne('toplanma', t.id, e.latlng); });
    m.on('dragend', function () { var ll = m.getLatLng(); cb.tasindi('toplanma', t.id, ll); });
    m.addTo(grupToplanma);
    toplanmaK[t.id] = { k: m, v: t, s: s };
  }

  // Önerilen parklar: 2B haritada kesikli çizgiyle, tıklanınca seçilir. liste null ise kalkar
  function adaylariGoster(liste, secilen, tik) {
    grupAday.clearLayers();
    (liste || []).forEach(function (a, i) {
      if (secilen(i)) return;
      L.polygon(a.poly, { renderer: renderer, color: '#c2410c', weight: 3, dashArray: '7 5', fillColor: '#fdba74', fillOpacity: 0.45, bubblingMouseEvents: false })
        .bindTooltip('Seçmek için tıkla: ' + kisa(a.ad)).on('click', function () { tik(i); }).addTo(grupAday);
    });
  }

  function toplanmaHtml(t, gelen) {
    var kap = Math.floor(t.alan / proje.parametreler.kisiBasiAlan);
    function bin(x) { return x.toLocaleString('tr-TR'); }
    var alt = (gelen === null ? 'kapasite ' : bin(gelen) + ' / ') + (t.alanTahmini ? '~' : '') + bin(kap);   // ~ : alan henüz ölçülmedi
    var dolu = gelen !== null && gelen > kap;
    return '<div class="toplanma-ikon' + (dolu ? ' dolu' : '') + '">' + t.id + ' ' + kisa(t.ad) +
           '<span class="sayi">' + alt + '</span></div>';
  }
  function toplanmaIkon(t, gelen) { return L.divIcon({ className: '', iconSize: null, html: toplanmaHtml(t, gelen) }); }
  function kisa(s) { s = s || ''; return s.length > 22 ? s.slice(0, 21) + '…' : s; }

  function toplanmaYenile(gelenDizi) {
    proje.toplanma.forEach(function (t, i) {
      var o = toplanmaK[t.id];
      if (o && gorunum === '2b') o.k.setIcon(toplanmaIkon(t, gelenDizi ? Math.round(gelenDizi[i]) : null));
    });
    cb.haber('gelen', gelenDizi);
  }

  // Tek bir nesne değiştiğinde onu yeniden çiz
  function nesneYenile(tur, id) {
    if (tur === 'bina' && binaK[id]) binaK[id].k.setStyle(binaStil(binaK[id].v, binaK[id].i));
    if (tur === 'sokak' && sokakK[id]) sokakK[id].k.setStyle(sokakStil(sokakK[id].v, sokakK[id].i));
    if (tur === 'toplanma' && toplanmaK[id]) {
      toplanmaK[id].k.setLatLng([toplanmaK[id].v.lat, toplanmaK[id].v.lng]);
      toplanmaK[id].k.setIcon(toplanmaIkon(toplanmaK[id].v, null));
    }
  }

  function nesneSil(tur, id) {
    var harita2 = tur === 'bina' ? binaK : tur === 'sokak' ? sokakK : toplanmaK;
    var grup = tur === 'bina' ? grupBina : tur === 'sokak' ? grupSokak : grupToplanma;
    if (harita2[id]) { grup.removeLayer(harita2[id].k); if (harita2[id].s) grup.removeLayer(harita2[id].s); delete harita2[id]; }
  }

  function sokakEkle(s) {
    var k = L.polyline(s.geo, { renderer: renderer, bubblingMouseEvents: false });
    k.on('click', function (e) { cb.nesne('sokak', s.id, e.latlng); });
    k.addTo(grupSokak);
    sokakK[s.id] = { k: k, v: s, i: proje.sokaklar.indexOf(s) };
    k.setStyle(sokakStil(s, sokakK[s.id].i));
  }

  // Sokakların ve binaların dizi sırası değiştiyse (silme) indeksleri tazele
  function indeksleriTazele() {
    proje.binalar.forEach(function (b, i) { if (binaK[b.id]) binaK[b.id].i = i; });
    proje.sokaklar.forEach(function (s, i) { if (sokakK[s.id]) sokakK[s.id].i = i; });
  }

  // ---------------------------------------------------------------- stiller

  function metrePiksel() {
    var c = harita.getCenter(), z = harita.getZoom();
    return 40075016.686 * Math.cos(c.lat * Math.PI / 180) / Math.pow(2, z + 8);
  }

  function binaRenk(b, i) {
    var P = proje.parametreler, M = BINA_MODLARI[mod.bina], renk = '#d5dae0';
    switch (mod.bina) {
      case 'veri': renk = b.kontrol ? '#dc2626' : b.olculdu ? '#2e7d32' : b.ibb ? '#a78bfa' : (b.kat ? '#90a4ae' : '#d5dae0'); break;
      case 'kat': renk = sinif(b.kat || P.varsayilanKat, M.esik, M.renk); break;
      case 'yas': renk = YAS_RENK[b.yasSinifi] || '#bdbdbd'; break;
      case 'kullanim': renk = KUL_RENK[b.kullanim] || '#e0e0e0'; break;
      case 'hasar': renk = sinif(Model.hasarOlasiligi(b, P), M.esik, M.renk); break;
      case 'sure':
        if (sonuc) {
          var dk = sonuc.binaOrtSure[i] / 60;
          renk = isFinite(dk) ? sinif(dk, M.esik, M.renk) : '#e5e7eb';
        }
        break;
      case 'mahsur': if (sonuc) renk = sinif(sonuc.binaMahsurOlas[i], M.esik, M.renk); break;
      case 'beyaz': renk = '#eceae4'; break;
    }
    return renk;
  }
  function binaStil(b, i) {
    var s = { renderer: renderer, color: '#6b7280', weight: 0.6, fillColor: binaRenk(b, i), fillOpacity: 0.85, opacity: 1 };
    if (secili && secili.tur === 'bina' && secili.id === b.id) { s.color = '#1d4ed8'; s.weight = 3; }
    return s;
  }

  function sokakRenk(s, i) {
    var M = SOKAK_MODLARI[mod.sokak], renk = '#9aa5b1';
    if (s.kapali) return '#111827';
    if (s.yeni && !M.sonuc) return '#7c3aed';
    var kul = s.genislik - (s.engel || 0);
    switch (mod.sokak) {
      case 'genislik': renk = sinif(kul, M.esik, M.renk); break;
      case 'veri': renk = s.olculdu ? '#2e7d32' : (s.genislikKaynak === 'osm' ? '#1d4ed8' : s.genislikKaynak === 'harita' ? '#0891b2' : '#b0b8c1'); break;
      case 'kapanma': if (sonuc) renk = sinif(sonuc.kenarKapanma[i], M.esik, M.renk); break;
      case 'kritik': if (sonuc) renk = sinif(sonuc.kenarBeklenenEtki[i], M.esik, M.renk); break;
      case 'yogunluk': if (sonuc) renk = sonuc.kenarMaxYog[i] > 0 ? losRenk(sonuc.kenarMaxYog[i]) : '#e5e7eb'; break;
      case 'sikisik': if (sonuc) renk = sinif(sonuc.kenarSikisik[i], M.esik, M.renk); break;
      case 'akis': if (sonuc) renk = sinif(sonuc.kenarRefGecis[i], M.esik, M.renk); break;
      case 'sade': renk = '#c7ccd1'; break;
    }
    return renk;
  }
  function sokakStil(s, i) {
    var M = SOKAK_MODLARI[mod.sokak], mpp = metrePiksel(), genPx = Math.max(2, Math.min(80, s.genislik / mpp));
    var st = { renderer: renderer, color: sokakRenk(s, i), weight: M.sonuc ? Math.max(4, Math.min(genPx, 22)) : genPx,
               opacity: 0.9, dashArray: null, lineCap: 'butt' };
    if (s.kapali) st.dashArray = '6 6';
    else if (s.yeni) st.dashArray = '10 6';
    if (secili && secili.tur === 'sokak' && secili.id === s.id) { st.color = '#1d4ed8'; st.opacity = 1; st.weight = genPx + 4; }
    return st;
  }

  // 3B görünüm açıkken alttaki 2B harita boyanmaz; 3B'ye haber verilir
  function binaStilleri() {
    cb.haber('bina');
    if (gorunum === '2b') Object.keys(binaK).forEach(function (id) { binaK[id].k.setStyle(binaStil(binaK[id].v, binaK[id].i)); });
  }
  function sokakStilleri() {
    cb.haber('sokak');
    if (gorunum === '2b') Object.keys(sokakK).forEach(function (id) { sokakK[id].k.setStyle(sokakStil(sokakK[id].v, sokakK[id].i)); });
  }

  function satir(zemin, ad, yuvarlak) { return '<div class="s"><i' + (yuvarlak ? ' class="yuvarlak"' : '') + ' style="background:' + zemin + '"></i>' + ad + '</div>'; }
  function lejantGuncelle() {
    if (!lejantDiv || !proje) return;
    function blok(modlar, anahtar) {
      var M = modlar[anahtar], h = '<b>' + (modlar === BINA_MODLARI ? 'Bina: ' : 'Sokak: ') + M.ad + '</b>';
      if (M.sonuc && !sonuc) return h + '<div class="s">Önce tekrarlı deneyi çalıştırın.</div>';
      if (M.etiket) h += M.renk.map(function (r, i) { return M.etiket[i] ? satir(r, M.etiket[i]) : ''; }).join('');
      else if (anahtar === 'veri' && modlar === BINA_MODLARI) h += satir('#2e7d32', 'Sahada kontrol edildi') + satir('#dc2626', 'Saha kaydı doğrulanacak') + satir('#a78bfa', 'İBB dağılımından atandı') + satir('#90a4ae', 'Kat sayısı var (OSM)') + satir('#d5dae0', 'Veri yok (varsayılan)');
      else if (anahtar === 'veri') h += satir('#2e7d32', 'Sahada ölçüldü') + satir('#1d4ed8', 'Genişlik OSM\'de var') + satir('#0891b2', 'Haritadan hesaplandı') + satir('#b0b8c1', 'Yol türüne göre tahmin');
      else if (anahtar === 'yas') h += Veri.YAS_SINIFLARI.map(function (y) { return satir(YAS_RENK[y[0]], y[1]); }).join('');
      else if (anahtar === 'kullanim') h += Veri.KULLANIMLAR.map(function (k) { return satir(KUL_RENK[k[0]], k[1]); }).join('');
      else if (anahtar === 'yogunluk') h += LOS.map(function (l) {
        return satir(l[1], l[2] + ' (' + (isFinite(l[0]) ? '≤ ' + String(l[0]).replace('.', ',') : '> 2,17') + ' kişi/m²)');
      }).join('');
      return h;
    }
    var h = '';
    if (!BINA_MODLARI[mod.bina].yalin) h += blok(BINA_MODLARI, mod.bina);
    if (!SOKAK_MODLARI[mod.sokak].yalin) h += blok(SOKAK_MODLARI, mod.sokak);
    if (proje.sokaklar.some(function (s) { return s.kapali; })) h += satir('repeating-linear-gradient(90deg,#111827 0 5px,transparent 5px 9px)', 'Kapalı yol');
    if (proje.sokaklar.some(function (s) { return s.yeni; })) h += satir('repeating-linear-gradient(90deg,#7c3aed 0 7px,transparent 7px 11px)', 'Önerilen yeni geçiş');
    var uc = gorunum === '3b';
    if (sim) {
      var R = uc ? Olay3B.RENK : { yuruyor: '#1d4ed8', rota: '#ea580c' }, var_ = function (d) { return Array.prototype.some.call(d, Boolean); };
      h += '<b>Kişiler</b>' + satir(R.yuruyor, 'Toplanma alanına yürüyor', 1) + satir(R.rota, 'Yolu kapalıydı, yön değiştirdi', 1);
      if (uc) h += satir(R.ulasti, 'Toplanma alanına ulaştı', 1) + satir(R.sigmadi, 'Ulaştı ama alana sığmadı', 1) + satir(R.mahsur, 'Tüm yolları kapalı, mahsur', 1);
      h += satir('linear-gradient(90deg,#91cf60,#fee08b,#d73027)', 'Sokakta kalabalık (az → çok)');
      if (var_(sim.hasar.yikik)) h += satir('#8a5a3c', 'Göçen bina ve enkazı');
      if (var_(sim.hasar.agir)) h += satir('#f08c1c', 'Ağır hasarlı, ayakta bina');
    } else if (uc) h += satir('#a7a59f', 'Çalışma alanı dışı (yüksekliği temsilî)') +
      '<div class="not">Neler gerçek veri, neler temsilî?' + Rehber.bilgi('Bina tabanı, kat sayısı, sokak genişliği ve park etmiş araçlar proje verisidir.\nCephe, çatı ve ağaçlar temsilîdir.' +
      (proje.toplanma.some(function (t) { return !t.poly; }) ? '\nKesikli daire: sınırı bilinmeyen toplanma alanının büyüklüğü.' : '')) + '</div>';
    lejantDiv.parentNode.hidden = !h;
    lejantDiv.innerHTML = h;
  }

  function etiketleriGuncelle() {
    var goster = etiketAcik && harita.getZoom() >= (yazdirOnce ? 16 : 17);         // kâğıtta yazı daha net basılır
    Object.keys(binaK).forEach(function (id) {
      var k = binaK[id].k;
      if (goster && !k.getTooltip()) k.bindTooltip(id, { permanent: true, direction: 'center', className: 'etiket-id' });
      if (!goster && k.getTooltip()) k.unbindTooltip();
    });
    Object.keys(sokakK).forEach(function (id) {
      var k = sokakK[id].k;
      if (goster && !k.getTooltip()) k.bindTooltip(id, { permanent: true, direction: 'center', className: 'etiket-id etiket-sokak' });
      if (!goster && k.getTooltip()) k.unbindTooltip();
    });
  }

  function secimAyarla(yeni) {
    var eski = secili;
    secili = yeni;
    if (eski) nesneYenile(eski.tur, eski.id);
    if (yeni) nesneYenile(yeni.tur, yeni.id);
    cb.haber('secim', yeni);
  }

  function sonucAyarla(s) {
    sonuc = s;
    binaStilleri(); sokakStilleri(); lejantGuncelle();
    toplanmaYenile(s ? s.toplanmaGelen : null);
  }

  function lejantPayi() { return !yazdirOnce && lejantDiv.parentNode.open && harita.getContainer().clientWidth > 700 ? 250 : 0; }   // soldaki lejantın kapladığı en (piksel)
  function sigdir() {
    harita.invalidateSize(false);
    var boyut = harita.getSize();
    if (!boyut.x || !boyut.y) { setTimeout(sigdir, 100); return; }   // sayfa düzeni henüz hazır değil
    var pts = [];
    proje.dugumler.forEach(function (d) { pts.push([d.lat, d.lng]); });
    proje.binalar.forEach(function (b) { pts.push(b.poly[0]); });
    if (proje.bilgi && proje.bilgi.alan) {
      var a = proje.bilgi.alan;
      var s = L.latLngBounds([[a.g, a.b], [a.k, a.d]]);
      proje.binalar.forEach(function (b) { b.poly.forEach(function (p) { s.extend(p); }); });      // kenardaki binalar da tam görünsün
      harita.fitBounds(s.pad(0.03), { paddingTopLeft: [lejantPayi(), 0] });
    } else if (pts.length) harita.fitBounds(L.latLngBounds(pts).pad(0.05), { paddingTopLeft: [lejantPayi(), 0] });
  }

  function odakla(tur, id) {
    if (gorunum === '3b') { cb.haber('odak', tur, id); return; }
    var o = tur === 'bina' ? binaK[id] : tur === 'sokak' ? sokakK[id] : toplanmaK[id];
    if (!o) return;
    if (o.k.getBounds) harita.fitBounds(o.k.getBounds().pad(1.5), { maxZoom: 18 });
    else harita.setView(o.k.getLatLng(), 18);
  }

  // Yazdırma: harita kâğıt boyuna getirilir, ekrandaki bölge kâğıda tam sığdırılır. tumu: mahallenin tamamı sığsın
  var yazdirOnce = null;
  function yazdirHazirla(tumu) {
    var b = harita.getBounds();
    yazdirOnce = { c: harita.getCenter(), z: harita.getZoom(), lejant: lejantDiv.parentNode.open, adim: harita.options.zoomSnap };
    lejantDiv.parentNode.open = true;            // açıklamalar kâğıtta hep görünsün
    harita.options.zoomSnap = 0;                 // ara ölçeklere izin ver ki kâğıtta boş yer kalmasın
    harita.invalidateSize(false);
    if (tumu) sigdir(); else harita.fitBounds(b, { animate: false });
    etiketleriGuncelle(); ciz();
  }
  function yazdirBitti() {
    if (!yazdirOnce) return;
    var o = yazdirOnce; yazdirOnce = null;
    lejantDiv.parentNode.open = o.lejant;
    harita.options.zoomSnap = o.adim;
    harita.invalidateSize(false);
    harita.setView(o.c, o.z, { animate: false });
    etiketleriGuncelle(); ciz();
  }
  // Kâğıdın altındaki kaynak satırı
  function kaynakMetni() {
    var k = harita.attributionControl.getContainer().textContent.replace(/^Leaflet\s*\|?\s*/, '');
    return [k ? 'Kaynak: ' + k : '', proje.sentetik ? (proje.cizilen ? 'Çizilen' : 'Örnek') + ' mahalle (gerçek bir yer değildir)' : ''].filter(Boolean).join(' · ');
  }
  // Zemin kareleri gelince (en çok 5 sn) haber verir
  function zeminHazir(bitti) {
    var bas = Date.now();
    (function bak() {
      if (aktifAltlik && aktifAltlik.isLoading() && Date.now() - bas < 5000) { setTimeout(bak, 100); return; }
      setTimeout(bitti, 350);              // son kareler belirerek açılır
    })();
  }

  function geciciNokta(latlng) {
    grupGecici.clearLayers();
    if (latlng) L.circleMarker(latlng, { radius: 8, color: '#7c3aed', weight: 3, fillOpacity: 0.3 }).addTo(grupGecici);
    cb.haber('gecici', latlng);
  }

  // ------------------------------------------------- canlı simülasyon katmanı

  function simAyarla(s) { sim = s; cb.haber('sim', s); lejantGuncelle(); ciz(); }

  // Yerel metre koordinatlarını ekran pikseline çeviren dönüşüm
  function donusum(proj) {
    var o = harita.latLngToContainerPoint(proj.latlng(0, 0));
    var ex = harita.latLngToContainerPoint(proj.latlng(100, 0));
    var ey = harita.latLngToContainerPoint(proj.latlng(0, 100));
    var ax = (ex.x - o.x) / 100, ay = (ex.y - o.y) / 100, bx = (ey.x - o.x) / 100, by = (ey.y - o.y) / 100;
    return { f: function (x, y) { return [o.x + ax * x + bx * y, o.y + ay * x + by * y]; }, olcek: Math.sqrt(ax * ax + ay * ay) };
  }

  function ciz() {
    if (!ctx || gorunum === '3b') return;
    L.DomUtil.setPosition(tuval, harita.containerPointToLayerPoint([0, 0]));       // tuval hep ekranın sol üst köşesinde durur
    var dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, tuval.width, tuval.height);
    if (!sim) return;
    var ag = sim.ag, h = sim.hasar, P = ag.P;
    var T = donusum(ag.proj), f = T.f, olc = T.olcek;

    // 1) Ağır hasarlı (ayakta) binalar turuncu; göçen binalar ve enkaz yayılma alanı kahverengi
    ctx.lineJoin = 'round';
    ctx.fillStyle = '#f59e0b';
    ag.binalar.forEach(function (b, i) {
      if (!h.agir[i]) return;
      ctx.beginPath();
      b.poly.forEach(function (p, j) { var q = f(p[0], p[1]); j ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); });
      ctx.closePath();
      ctx.fill();
    });
    ag.binalar.forEach(function (b, i) {
      if (!h.yikik[i]) return;
      ctx.beginPath();
      b.poly.forEach(function (p, j) { var q = f(p[0], p[1]); j ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); });
      ctx.closePath();
      ctx.strokeStyle = 'rgba(146,64,14,0.30)';
      ctx.lineWidth = Math.max(2, 2 * P.enkazOrani * b.H * olc);
      ctx.stroke();
      ctx.fillStyle = '#7c2d12';
      ctx.fill();
    });

    // 2) Sokaklardaki anlık kalabalık (hizmet düzeyi rengi)
    ctx.lineCap = 'round';
    ag.kenarlar.forEach(function (ke) {
      var mx = 0;
      for (var c = ke.hucreBas; c < ke.hucreBas + ke.hucreSay; c++) if (sim.hucreYog[c] > mx) mx = sim.hucreYog[c];
      if (mx < 0.31) return;
      ctx.beginPath();
      ke.pts.forEach(function (p, j) { var q = f(p[0], p[1]); j ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); });
      ctx.strokeStyle = losRenk(mx);
      ctx.globalAlpha = 0.75;
      ctx.lineWidth = Math.max(3, ke.genislik * olc);
      ctx.stroke();
      ctx.globalAlpha = 1;
    });

    // 3) Enkazla kapanan noktalar
    ctx.strokeStyle = '#dc2626'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    var r = Math.max(5, Math.min(12, 4 * olc));
    h.bloklar.forEach(function (liste, k) {
      if (!liste) return;
      var ke = ag.kenarlar[k];
      liste.forEach(function (s) {
        var p = Geo.cizgiNoktasi(ke.pts, ke.kum, s), q = f(p[0], p[1]);
        ctx.beginPath();
        ctx.moveTo(q[0] - r, q[1] - r); ctx.lineTo(q[0] + r, q[1] + r);
        ctx.moveTo(q[0] + r, q[1] - r); ctx.lineTo(q[0] - r, q[1] + r);
        ctx.stroke();
      });
    });

    // 4) Kişiler
    var rk = Math.max(1.6, Math.min(3.2, 0.5 * olc));
    var yollar = [new Path2D(), new Path2D()];
    sim.konumlar(function (x, y, tur) {
      var q = f(x, y);
      yollar[tur].moveTo(q[0] + rk, q[1]);
      yollar[tur].arc(q[0], q[1], rk, 0, 6.2832);
    });
    ctx.fillStyle = '#1d4ed8'; ctx.fill(yollar[0]);
    ctx.fillStyle = '#ea580c'; ctx.fill(yollar[1]);
  }

  return {
    kur: kur, projeyiCiz: projeyiCiz, aramaKipi: aramaKipi, cerceve: cerceve, cerceveBoyu: cerceveBoyu, yereGit: yereGit, cerceveyeYaklas: cerceveyeYaklas, altlikAyarla: altlikAyarla, modAyarla: modAyarla,
    nesneYenile: nesneYenile, nesneSil: nesneSil, sokakEkle: sokakEkle, toplanmaEkle: toplanmaEkle,
    indeksleriTazele: indeksleriTazele, toplanmaYenile: toplanmaYenile,
    secimAyarla: secimAyarla, sonucAyarla: sonucAyarla, sigdir: sigdir, odakla: odakla,
    yazdirHazirla: yazdirHazirla, yazdirBitti: yazdirBitti, zeminHazir: zeminHazir, kaynakMetni: kaynakMetni,
    adaylariGoster: adaylariGoster, geciciNokta: geciciNokta, simAyarla: simAyarla, ciz: ciz,
    binaStilleri: binaStilleri, sokakStilleri: sokakStilleri, lejantGuncelle: lejantGuncelle,
    losAd: losAd, losRenk: losRenk, toplanmaHtml: toplanmaHtml, gorunumAyarla: gorunumAyarla, renkleriSifirla: renkleriSifirla, sonucGoster: sonucGoster, sonucRenkleri: sonucRenkleri, sonucRenginiKapat: sonucRenginiKapat, harita: function () { return harita; },
    altlik: function () { return altlikAdi; }, lejantPayi: lejantPayi,
    // 3B için renk işlevleri: 'sade' seçiliyken null döner (gerçekçi görünüm)
    binaRengi: function () { return mod.bina === 'sade' ? null : function (b) { return binaRenk(b.v, b.i); }; },
    sokakRengi: function () { return mod.sokak === 'sade' ? null : function (o) { return sokakRenk(o.v, o.i); }; }
  };
})();
