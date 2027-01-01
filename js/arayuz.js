/*
 * arayuz.js — Düğmeler, formlar, sekmeler ve sonuç tabloları
 */
var Arayuz = (function () {
  var proje = null, ag = null, sim = null, sonuc = null, deney = null;
  var calisiyor = false, animId = null, sonZaman = 0, birikim = 0, kareSay = 0;
  var secili = null, arac = 'sec', baglantiIlk = null, aktifSekme = '', sonSekme = 'veri';    // aktifSekme: adım adım ekranda boştur
  var kayitZamanlayici = null, kayitUyarildi = false;
  var gorunum = '2b', izleBekle = false, izleOncekiHiz = null;
  var KARS_ANAHTAR = 'tahliye_simulatoru_karsilastirma', karsBellek = [];

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function sayi(x, b) {
    if (x === null || x === undefined || !isFinite(x)) return '–';
    return Number(x).toLocaleString('tr-TR', { minimumFractionDigits: b || 0, maximumFractionDigits: b || 0 });
  }
  function dk(sn, b) { return sn === null || sn === undefined || !isFinite(sn) ? '–' : sayi(sn / 60, b === undefined ? 1 : b); }
  function yuzde(x, b) { return x === null || !isFinite(x) ? '–' : '%' + sayi(100 * x, b || 0); }
  function sure(sn) { var m = Math.floor(sn / 60), s = Math.floor(sn % 60); return m + ':' + (s < 10 ? '0' : '') + s; }

  var bildirimZ = null;
  function bildir(mesaj, hata, kalici) {
    var d = $('bildirim');
    d.textContent = mesaj;
    d.className = 'goster' + (hata ? ' hata' : '');
    clearTimeout(bildirimZ);
    if (!kalici) bildirimZ = setTimeout(function () { d.className = ''; }, hata ? 6000 : 3000);
  }

  // Sağ paneli gizler/gösterir; harita boşalan yeri kaplar
  function panelGoster(acik) {
    document.body.classList.toggle('panel-kapali', !acik);
    $('btnPanel').textContent = acik ? 'Paneli gizle' : 'Paneli göster';
    try { localStorage.setItem('tahliye_panel', acik ? '1' : '0'); } catch (e) { /* yok */ }
    window.dispatchEvent(new Event('resize'));   // Leaflet harita boyutunu yeniler
  }

  // ---------------------------------------------------------------- başlangıç

  function baslat() {
    if (typeof L === 'undefined') {
      if ($('acilis')) $('acilis').remove();
      $('harita').innerHTML = '<div class="acilmadi"><b>Program açılamadı: bazı dosyalar yüklenemedi.</b><br>Bağlantıyı kontrol edip sayfayı yenileyin (F5).</div>';
      return;
    }
    Cizim.kur('harita', { tik: haritaTik, nesne: nesneTik, tasindi: nesneTasindi, altlik: altlikDegisti, haber: haberAl, yazdir: yazdir });
    Gorunum3B.kur($('uc'), {
      tik: haritaTik, nesne: nesneTik, izle: function (i) { kisiIzle(i); }, kip: kipDegisti, kisiSecilir: function () { return arac === 'sec'; },
      altlik: Cizim.altlik, binaRengi: Cizim.binaRengi, sokakRengi: Cizim.sokakRengi, toplanmaHtml: Cizim.toplanmaHtml, lejantPayi: Cizim.lejantPayi,
      yukleniyor: function (acik, tamam) { $('uc').classList.toggle('yukleniyor', acik); if (tamam === false) bildir('Uydu görüntüsü yüklenemedi (internet yok olabilir). 3B görünüm boş zeminle sürüyor.', true); },
      hata: function (m) { bildir(m, true); gorunumSec('2b'); },
      yavas: function () { bildir('3B görünüm bu bilgisayarda yavaş çalışıyor. Alttaki 2B düğmesi daha akıcıdır, sonuçlar aynıdır.', true); }
    });
    // Tarayıcı menüsünden yazdırılırsa harita kâğıda göre hazırlanamaz; yerine doğru düğmeyi söyleyen bir not basılır
    window.addEventListener('beforeprint', function () { if (!yazdirilan) document.body.classList.add('yazdir-not'); });
    window.addEventListener('afterprint', function () { document.body.classList.remove('yazdir-not'); yazdirBitti(); });
    window.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'p') { e.preventDefault(); yazdir(); }
    });
    sekmeKur();
    butonKur();
    paramFormKur();
    var panelAcik = true;
    try { panelAcik = localStorage.getItem('tahliye_panel') !== '0'; } catch (e) { /* yok */ }
    if (!panelAcik) panelGoster(false);
    var son = null;
    try { son = localStorage.getItem('tahliye_gorunum'); } catch (e) { /* yok */ }
    if ($('acilis')) Gorunum3B.beklet();
    gorunumSec(son === '2b' ? '2b' : '3b', true);
    document.body.classList.toggle('zayif', Gorunum3B.zayifMi());      // açılışta harita büyütme hareketi yapılmaz
    try { karsBellek = JSON.parse(localStorage.getItem(KARS_ANAHTAR)) || []; } catch (e) { karsBellek = []; }
    // Program hep okul çevresiyle açılır. Son çalışma silinmez: "Kayıtlı çalışmalar" listesine geçer
    var kayitli = Veri.yerelYukle(), okul = okulProjesi();
    if (okul && kayitli && !Veri.calismaSakla(kayitli)) okul = null;         // bellek doluysa son çalışma açık kalsın
    Rehber.kur({
      proje: function () { return proje; }, sim: function () { return sim; }, sonuc: function () { return sonuc; }, deney: function () { return deney; }, calisiyor: function () { return calisiyor; },
      sayi: sayi, dk: dk, sekmeAc: sekmeAc, sonSekme: function () { return sonSekme; }, sekmeKapandi: function () { aktifSekme = ''; }, panelGoster: function (acik) { if (acik === document.body.classList.contains('panel-kapali')) panelGoster(acik); },
      gorunumSec: function (g, sessiz) { if (g !== gorunum) gorunumSec(g, sessiz); }, simBaslat: simBaslat, simDurdur: function () { if (calisiyor) simDurdur(); }, simSifirla: simSifirla, baskaDeprem: baskaDeprem,
      deneyBaslat: deneyBaslat, deneyIptal: deneyIptal, duzeySec: duzeySec, tatbikat: tatbikatMi, tatbikatSec: tatbikatSec, depremeDon: depremeDon,
      paramAyarla: function (ad, v) { proje.parametreler[ad] = v; paramFormDoldur(); parametreDegisti(ad); },
      hasarsiz: function () { return $('hasarsiz').checked; }, hasarsizKapat: function () { $('hasarsiz').checked = false; },
      gorunum: function () { return gorunum; }, cizerAc: cizerAc,
      // Yer seçerken yol haritası gerekir ve açık mahalle gizlenir; çıkınca ikisi de geri gelir
      aramaKipi: function (acik, haber) {
        document.body.classList.toggle('yer-seciliyor', acik);
        $('projeBaslik').textContent = acik ? 'Yer seçiliyor' : '';
        if (acik) Cizim.altlikAyarla('osm'); else { indirmeBirak(); if (Cizim.altlik() !== (proje.altlik || 'osm')) Cizim.altlikAyarla(proje.altlik === 'carto' ? 'osm' : proje.altlik || 'osm'); }
        Cizim.aramaKipi(acik, haber);
        if (!acik) { baslikGuncelle(); Cizim.sigdir(); }
      },
      cerceveBoyu: Cizim.cerceveBoyu, yereGit: Cizim.yereGit, cerceveyeYaklas: Cizim.cerceveyeYaklas, cerceve: Cizim.cerceve, indirmeBirak: indirmeBirak, ornekUygula: ornekUygula,
      adaySecili: adaySecili, adaySec: adaySec, adaylariGoster: function (acik) { Cizim.adaylariGoster(acik ? proje.adaylar : null, adaySecili, adaySec); },
      aracSec: aracSec, osmIndir: osmIndir, okulAc: okulAc, ornekAc: ornekAc, kayitlilar: Veri.calismalar, kayitAc: kayitAc,
      git: function (tur, id) { sec(tur, id); Cizim.odakla(tur, id); }
    });
    Cizer.kur({ sayi: sayi, cizimiAc: cizimiAc });
    projeYukle(okul || kayitli || Veri.ornekMahalle());
    Rehber.kartAc();
    acilisKur();
  }

  // Açılış ekranı: çubuk dolunca (ya da tıklanınca) ilk 3B kare çizilir, ancak ondan sonra ekran açılır.
  // Ağır iş çubuk dururken yapıldığı için yavaş bilgisayarda da takılma görünmez
  function acilisKur() {
    var e = $('acilis'), basladi = false;
    if (!e) { Gorunum3B.hazirOl(); return; }
    function ac() {
      if (basladi) return;
      basladi = true; clearInterval(bak);
      requestAnimationFrame(function () { setTimeout(function () {
        var akici = true;
        try { akici = Gorunum3B.hazirOl(); } catch (h) { akici = false; }
        if (!akici && gorunum === '3b') {
          gorunumSec('2b', true);
          bildir('Bu bilgisayarda 3B yavaş çalıştığı için 2B harita açıldı. Sonuçlar aynıdır; alttaki 3B düğmesiyle yine de deneyebilirsin.', false, true);
          bildirimZ = setTimeout(function () { $('bildirim').className = ''; }, 9000);
        }
        requestAnimationFrame(function () { e.classList.add('bitti'); });
        setTimeout(function () { e.remove(); }, 1500);         // animasyon bitti haberi gelmezse
      }, 0); });
    }
    var bas = Date.now(), bak = setInterval(function () { if (e.dataset.doldu || !document.contains(e) || Date.now() - bas > 6000) ac(); }, 50);
    e.addEventListener('click', ac);
  }

  // ------------------------------------------------------------ mahalle değiştirme

  // Açık çalışma listeye saklanır; saklanamazsa kullanıcıya sorulur
  function birakilabilir() {
    return !proje || Veri.calismaSakla(proje) || confirm('Açık çalışma tarayıcı belleğine sığmadı ve kapanacak. Önce "Projeyi kaydet" ile dosyaya kaydedin. Yine de devam edilsin mi?');
  }
  function okulAc() { if (!birakilabilir()) return; projeYukle(okulProjesi()); bildir('Okul çevresi açıldı.'); }
  function ornekAc() {
    if (!birakilabilir()) return;
    var p = Veri.ornekMahalle(); p.elle = false;
    projeYukle(p); Rehber.sekilAc();
  }
  // Örnek mahalleyi yeni ayarla baştan kurar; deprem, saat ve davranış seçimleri korunur. hane: daire başına kişi
  function ornekUygula(ayar, hane) {
    if (proje.veriElle && !confirm('Örnek mahallede elle yaptığın değişiklikler (eklenen alan, geçiş vb.) silinecek. Devam edilsin mi?')) return false;
    var p = Veri.ornekMahalle(ayar), P = Veri.kopya(proje.parametreler);
    if (proje.ornekAyar) p.parametreler = P;
    if (hane) p.parametreler.haneBuyuklugu = hane;
    p.senaryoAdi = proje.senaryoAdi || ''; p.depremAyari = proje.depremAyari; p.calismaId = proje.calismaId;
    p.elle = true; p.veriElle = false;
    projeYukle(p);
    return true;
  }
  // Çizim ekranı (cizer.js). duzenle: açık olan örnek ya da çizilmiş mahalle çizime alınır
  function cizerAc(duzenle) {
    if (calisiyor) simDurdur();
    Cizer.ac(proje, duzenle);
  }
  function cizimiAc(p) {
    if (!birakilabilir()) return false;
    if (!p.calismaId) p.calismaId = new Date().toISOString() + Math.random().toString(36).slice(2, 6);
    projeYukle(p); otoKaydet();
    gorunumSec('3b'); panelGoster(true);
    bildir('Mahallen hazır. Şimdi depremi seç ve başlat.');
    return true;
  }
  function kayitAc(i) {
    var k = Veri.calismalar()[i];
    if (!k) return;
    if (proje.calismaId === k.id) { bildir('Bu çalışma zaten açık.'); return; }
    if (!birakilabilir()) return;
    try { projeYukle(Veri.jsonOku(JSON.stringify(k.proje))); Rehber.sekilAc(); bildir('"' + proje.ad + '" açıldı.'); } catch (e) { bildir('Çalışma açılamadı: ' + e.message, true); }
  }
  function kayitListesi() {
    var l = Veri.calismalar();
    $('kayitliListe').innerHTML = l.length ? '<small>Kayıtlı çalışmalar</small>' + l.map(function (k, i) {
      return '<button type="button" data-kayit="' + i + '">' + esc(k.ad) + '<span>' + new Date(k.tarih).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + '</span></button>';
    }).join('') : '';
  }

  // 2B harita ile 3B mahalle arasında geçiş. sessiz: açılışta mesaj verme
  function gorunumSec(g, sessiz) {
    if (g === '3b' && !Gorunum3B.goster(true)) {
      if (!sessiz) bildir('Bu bilgisayarın tarayıcısı 3B görünümü açamıyor. 2B harita aynı sonuçları gösterir.', true);
      g = '2b';
    }
    if (g === '2b') Gorunum3B.goster(false);
    gorunum = g;
    document.body.classList.toggle('uc-acik', g === '3b');
    $('g2b').classList.toggle('aktif', g === '2b'); $('g3b').classList.toggle('aktif', g === '3b');
    Cizim.gorunumAyarla(g);
    if (proje) {
      if (g === '3b') Gorunum3B.simAyarla(sim);
      Cizim.toplanmaYenile(sim ? sim.toplanmaGelen : sonuc ? sonuc.toplanmaGelen : null);      // park adlarının altındaki sayılar
      ucKare();
    }
    if (!sessiz) try { localStorage.setItem('tahliye_gorunum', g); } catch (e) { /* yok */ }
  }

  // ------------------------------------------------------------ yazdırma
  // Kâğıda hep 2B harita çıkar (3B görüntü için Resim düğmesi var). Harita önce kâğıt boyuna
  // getirilir, uydu kareleri gelince yazdırma penceresi açılır
  var yazdirilan = null;               // yazdırmadan önceki görünüm
  function yazdirHazirla() {
    if (yazdirilan) return;
    yazdirilan = gorunum;
    if (gorunum === '3b') gorunumSec('2b', true);
    var k = kunye();
    $('baski').innerHTML = '<b>' + esc(k.baslik) + '</b>' + (sim ? ' <span>' + esc(k.bilgi) + '</span>' : '');
    $('baskiKaynak').textContent = Cizim.kaynakMetni();
    document.body.classList.add('yazdir');
    Cizim.yazdirHazirla(yazdirilan === '3b');
  }
  function yazdirBitti() {
    if (!yazdirilan) return;
    var g = yazdirilan; yazdirilan = null;
    document.body.classList.remove('yazdir');
    Cizim.yazdirBitti();
    if (g === '3b') gorunumSec('3b', true);
  }
  function yazdir() {
    if (yazdirilan) return;
    if (calisiyor) simDurdur();
    bildir('Harita yazdırmaya hazırlanıyor…');
    yazdirHazirla();
    Cizim.zeminHazir(function () {
      window.print();
      // Bazı tarayıcılar yazdırmanın bittiğini bildirmez: sayfaya dokununca ekran yine de eski hâline döner
      if (yazdirilan) window.addEventListener('pointerdown', yazdirBitti, { once: true, capture: true });
    });
  }

  // 2B haritadaki değişiklikleri 3B görünüme iletir
  function haberAl(ne, a, b) {
    if (ne === 'proje') Gorunum3B.projeAyarla(a);
    else if (ne === 'sim') Gorunum3B.simAyarla(a);
    else if (ne === 'gelen') Gorunum3B.parkYazilari(a);
    else if (ne === 'secim') Gorunum3B.secimAyarla(a);
    else if (ne === 'odak') Gorunum3B.odakla(a, b);
    else if (ne === 'gecici') Gorunum3B.geciciIsaret(a);
    else if (ne === 'kusbakisi') { if (gorunum === '3b') Gorunum3B.kusbakisi(); }
    else Gorunum3B.kirlet(ne);
  }
  function ucKare() { Gorunum3B.ilerlet(sim && !sim.bitti ? birikim : 1, calisiyor, parseFloat($('hiz').value)); }

  // Programla birlikte gelen okul çevresi projesi (veri/okul_projesi.js)
  function okulProjesi() {
    if (typeof OKUL_PROJESI === 'undefined') return null;
    var p = Veri.jsonOku(JSON.stringify(OKUL_PROJESI));
    p.elle = false;                    // elle değiştirilmediyse yeni veri gelince kendiliğinden yenilenir
    return p;
  }

  function projeYukle(p) {
    simSifirla();
    if (deney) { deney.iptal(); deneyBitti(); }
    proje = p; ag = null; sonuc = null; secili = null; baglantiIlk = null;
    Cizim.projeyiCiz(p);
    Cizim.renkleriSifirla();           // önceki deneyin renkleri kalmasın
    Cizim.altlikAyarla(p.altlik === 'carto' ? 'osm' : (p.altlik || 'osm'));
    Cizim.secimAyarla(null);
    Cizim.sigdir();
    $('projeAd').value = p.ad || '';
    $('senaryoAd').value = p.senaryoAdi || '';
    $('kosuTohum').value = p.parametreler.tohum;
    $('sentetikUyari').hidden = !p.sentetik;
    paramFormDoldur();
    kalibreYazisi();
    ibbFormDoldur();
    secimFormu();
    veriOzeti();
    kaynakCiz();
    canliGuncelle();
    sonucCiz();
    karsCiz();
    baslikGuncelle();
    otoKaydet();
    Rehber.olay('proje');
  }

  // Mahalle menüsü: zaten okul çevresindeyken seçenek kapalıdır; verisi değiştirildiyse ilk hâline döndürür
  function menuGuncelle() {
    if (typeof OKUL_PROJESI === 'undefined' || !proje) return;
    var b = $('btnOkul'), orada = !proje.sentetik && !proje.deneme && proje.ad === OKUL_PROJESI.ad, degisti = orada && !!proje.veriElle;
    b.disabled = orada && !degisti;
    b.innerHTML = degisti ? 'Okul çevresini baştan aç<span>Değişikliklerden önceki hâline döner</span>' : 'Okul çevresi<span>' + (orada ? 'Şu an buradasın' : 'Asıl çalışma alanımız') + '</span>';
  }

  function baslikGuncelle() {
    $('projeBaslik').textContent = (proje.ad || '') + (proje.senaryoAdi ? ' — ' + proje.senaryoAdi : '');
  }

  // Veri veya parametre değişince önceki sonuçlar geçersiz olur
  // yalnizAyar: senaryo ayarı değişti, mahalle verisi aynı kaldı
  function degisti(yalnizAyar) {
    ag = null; proje.elle = true;
    proje.veriElle = !yalnizAyar || !!proje.veriElle;
    if (sim) simSifirla();
    Gorunum3B.kirlet('nesne');
    if (sonuc) { sonuc = null; Cizim.sonucAyarla(null); Cizim.sonucRenginiKapat(); sonucCiz(); }
    Cizim.lejantGuncelle();
    veriOzeti();
    kaynakCiz();
    kalibreYazisi();
    ibbTabloCiz();
    otoKaydet();
    Rehber.olay('degisti');
  }

  // Bina verisi değişince İBB hasar oranı bozulmasın diye şiddet çarpanı yeniden ayarlanır
  function yenidenKalibre() {
    var P = proje.parametreler;
    if (!P.kalibrasyonHedefi) return '';
    var s = Model.siddetKalibre(proje.binalar, P, P.kalibrasyonHedefi / 100);
    if (s === null) return '';
    s = Math.round(s * 1000) / 1000;
    if (s === P.siddet) return '';
    P.siddet = s;
    paramFormDoldur();
    return ' Hasar oranı %' + sayi(P.kalibrasyonHedefi, 2) + ' hedefine göre yeniden ayarlandı.';
  }

  function agHazirla() {
    if (!ag) ag = Model.hazirla(proje);
    return ag;
  }

  function otoKaydet() {
    clearTimeout(kayitZamanlayici);
    kayitZamanlayici = setTimeout(function () {
      if (!Veri.yerelKaydet(proje) && !kayitUyarildi) {
        kayitUyarildi = true;
        bildir('Proje tarayıcı belleğine sığmadı; "Projeyi kaydet" ile dosyaya kaydedin.', true);
      }
    }, 600);
  }

  // ------------------------------------------------------------------ sekmeler

  function sekmeKur() {
    document.querySelectorAll('.sekmeler button').forEach(function (b) {
      b.addEventListener('click', function () { sekmeAc(b.dataset.sekme); });
    });
  }
  function sekmeAc(ad) {
    Rehber.ac(false);                    // sekmeler ayrıntılı görünümdedir
    aktifSekme = sonSekme = ad;
    document.querySelectorAll('.sekmeler button').forEach(function (b) { b.classList.toggle('aktif', b.dataset.sekme === ad); });
    document.querySelectorAll('.sekme').forEach(function (s) { s.classList.toggle('aktif', s.id === 's-' + ad); });
    if (ad === 'sonuc') sonucCiz();
    if (ad === 'kars') karsCiz();
    if (ad === 'sim') canliGuncelle();
  }

  // ------------------------------------------------------------------ düğmeler

  function butonKur() {
    $('btnOkul').hidden = !okulProjesi();
    $('btnOkul').onclick = okulAc;
    $('btnOrnek').onclick = ornekAc;
    $('btnCiz').onclick = function () { cizerAc(false); };
    $('btnOsm').onclick = Rehber.mahalleKur;
    // Açılır menü: açılınca kayıtlılar yenilenir; seçim yapınca ya da dışarı tıklayınca kapanır
    var menu = $('mahalleMenu');
    menu.addEventListener('toggle', menuGuncelle);
    menu.addEventListener('toggle', function () { if (menu.open) kayitListesi(); });
    menu.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      menu.open = false;
      if (b.dataset.kayit !== undefined) kayitAc(+b.dataset.kayit);
    });
    document.addEventListener('pointerdown', function (e) { if (menu.open && !menu.contains(e.target)) menu.open = false; }, true);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') menu.open = false; });
    // Haritadaki bilgi kutusundan düzenleme formuna geçiş
    document.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-duzenle]'); if (!b) return;
      var p = b.dataset.duzenle.split(':');
      Gorunum3B.balonKapat(); Cizim.harita().closePopup();
      sec(p[0], p[1]); formaGit();
    }, true);
    $('btnAc').onclick = function () { $('dosyaAc').click(); };
    $('dosyaAc').onchange = function () {
      var f = this.files[0]; this.value = '';
      if (!f) return;
      f.text().then(function (m) {
        try {
          // .osm (XML) ya da OSM/Overpass JSON ise yeni proje oluştur; değilse kayıtlı proje dosyasıdır
          var osm = /^\s*</.test(m) || /"elements"\s*:/.test(m.slice(0, 2000));
          var p = osm ? Veri.osmDosyasiOku(m) : Veri.jsonOku(m);
          if (osm) { p.ad = f.name.replace(/\.[^.]+$/, ''); p.elle = p.veriElle = true; }
          delete p.calismaId;
          if (!birakilabilir()) return;
          projeYukle(p);
          bildir(osm ? p.binalar.length + ' bina, ' + p.sokaklar.length + ' sokak kesimi OSM dosyasından yüklendi.' : '"' + proje.ad + '" açıldı.');
        } catch (e) { bildir('Dosya açılamadı: ' + e.message, true); }
      });
    };
    $('btnKaydet').onclick = function () { Veri.kaydetJSON(proje); bildir('Proje dosyası indirildi.'); };
    $('btnPanel').onclick = function () { panelGoster(document.body.classList.contains('panel-kapali')); };

    $('projeAd').oninput = function () { proje.ad = this.value; baslikGuncelle(); otoKaydet(); };
    $('senaryoAd').oninput = function () { proje.senaryoAdi = this.value; baslikGuncelle(); otoKaydet(); };

    document.querySelectorAll('[data-arac]').forEach(function (b) {
      b.addEventListener('click', function () { aracSec(b.dataset.arac); });
    });
    aracSec('sec');

    $('btnBinaCSV').onclick = function () { Veri.csvIndir(Veri.dosyaAdi(proje, '_binalar.csv'), Veri.binaSahaCSV(proje)); };
    $('btnSokakCSV').onclick = function () { Veri.csvIndir(Veri.dosyaAdi(proje, '_sokaklar.csv'), Veri.sokakSahaCSV(proje)); };
    $('btnCSVYukle').onclick = function () { $('csvDosya').click(); };
    $('csvDosya').onchange = function () {
      var f = this.files[0]; this.value = '';
      if (!f) return;
      f.arrayBuffer().then(function (buf) {
        var metin = new TextDecoder('utf-8').decode(buf);
        // Excel "CSV (virgülle ayrılmış)" seçeneği Türkçe Windows'ta 1254 kodlamasıyla kaydeder
        if (metin.indexOf('�') >= 0) metin = new TextDecoder('windows-1254').decode(buf);
        try {
          var r = Veri.sahaCSVIceAktar(proje, metin);
          var ek = r.tur === 'bina' ? yenidenKalibre() : '';
          Cizim.binaStilleri(); Cizim.sokakStilleri(); Cizim.toplanmaYenile(null);
          degisti(); secimFormu();
          var m = r.guncel + { bina: ' bina', sokak: ' sokak kesimi', olcum: ' ölçüm' }[r.tur] + ' güncellendi.' +
            (r.bekleyen ? ' ' + r.bekleyen + ' kayıt doğrulanmak üzere bekletildi.' : '') + ek;
          if (r.hatalar.length) m += ' ' + r.hatalar.length + ' uyarı: ' + r.hatalar.slice(0, 3).join(' | ') + (r.hatalar.length > 3 ? ' …' : '');
          bildir(m, r.hatalar.length > 0);
        } catch (e) { bildir('CSV okunamadı: ' + e.message, true); }
      });
    };

    // İBB mahalle bina verisi
    $('ibbIlce').innerHTML = '<option value="">— seçin —</option>' +
      Veri.ibbIlceler().map(function (i) { return '<option>' + esc(i) + '</option>'; }).join('');
    $('ibbIlce').onchange = function () {
      ibbMahalleListesi(this.value, '');
      proje.ibb = this.value ? { ilce: this.value, mahalle: '' } : null;
      ibbTabloCiz(); otoKaydet();
    };
    $('ibbMahalle').onchange = function () {
      var r = Veri.ibbBul($('ibbIlce').value, this.value);
      proje.ibb = r ? Object.assign({}, proje.ibb || {}, { ilce: r[0], mahalle: r[1], uavt: r[2] }) : proje.ibb;
      ibbTabloCiz(); otoKaydet();
    };
    $('btnIbbUygula').onclick = function () {
      var r = proje.ibb && Veri.ibbBul(proje.ibb.ilce, proje.ibb.mahalle);
      if (!r) { bildir('Önce ilçe ve mahalleyi seçin.', true); return; }
      Veri.ibbAtamaKaldir(proje);
      var n = Veri.ibbDagilimUygula(proje, r, parseInt($('ibbTohum').value, 10) || 1);
      var ek = yenidenKalibre();
      Cizim.binaStilleri(); degisti(); secimFormu();
      bildir(n + ' binaya ' + r[1] + ' Mahallesi\'nin İBB dağılımına göre özellik atandı (istatistik mod).' + ek);
    };
    $('btnIbbKaldir').onclick = function () {
      var n = Veri.ibbAtamaKaldir(proje);
      yenidenKalibre();
      Cizim.binaStilleri(); degisti(); secimFormu();
      bildir(n ? n + ' binadaki İBB ataması kaldırıldı.' : 'Kaldırılacak atama yok.');
    };

    $('btnVarsayilan').onclick = function () {
      if (!confirm('Tüm senaryo parametreleri varsayılan değerlere dönecek. Emin misiniz?')) return;
      proje.parametreler = Veri.kopya(Veri.VARSAYILAN_PARAM);
      paramFormDoldur(); parametreDegisti('tohum');
    };

    $('btnKalibre').onclick = function () {
      kalibreEt(parseFloat(String($('kalibreHedef').value).replace(',', '.')));
    };
    // Projede kaynağıyla kayıtlı hasar düzeyleri (ör. mahalle değeri, İstanbul ortalaması)
    $('hasarDuzeyleri').onclick = function (e) { var d = e.target.dataset.duzey; if (d === 'tatbikat') tatbikatSec(); else if (d === 'deprem') depremeDon(); else if (d !== undefined) duzeySec(+d); };

    $('btnBaslat').onclick = function () { if (calisiyor) simDurdur(); else simBaslat(); };
    $('btnSifirla').onclick = function () { simSifirla(); canliGuncelle(); Rehber.olay('sifirla'); };
    $('btnBaskaDeprem').onclick = baskaDeprem;
    $('hiz').onchange = function () { izleOncekiHiz = null; hizOnce = null; ucKare(); };

    $('g2b').onclick = function () { gorunumSec('2b'); };
    $('g3b').onclick = function () { gorunumSec('3b'); };
    $('ucArti').onclick = function () { Gorunum3B.yaklas(0.7); };
    $('ucEksi').onclick = function () { Gorunum3B.yaklas(1.4); };
    $('ucKuzey').onclick = Gorunum3B.kuzey;
    $('ucGenel').onclick = function () { Gorunum3B.genelBakis(); };
    $('ucDon').onclick = function () { Gorunum3B.kipAyarla(Gorunum3B.kip() === 'don' ? 'serbest' : 'don'); };
    $('ucIzle').onclick = function () { if (izleBekle || Gorunum3B.kip() === 'izle') izleBirak(); else kisiIzle(); };
    $('ucResim').onclick = resimKaydet;
    $('hasarsiz').onchange = function () { simSifirla(); canliGuncelle(); };
    $('kosuTohum').onchange = function () { simSifirla(); canliGuncelle(); };

    $('btnDeney').onclick = deneyBaslat;
    $('btnDeneyIptal').onclick = deneyIptal;
  }

  function baskaDeprem() { $('kosuTohum').value = (parseInt($('kosuTohum').value, 10) || 1) + 1; simSifirla(); simBaslat(); }

  // Deprem şiddetini, binaların ortalama h yüzdesi ağır hasar alacak biçimde ayarlar
  function kalibreEt(h) {
    if (!(h > 0 && h < 95)) { bildir('Hedef oranı yüzde olarak girin (ör. 9).', true); return; }
    var s = Model.siddetKalibre(proje.binalar, proje.parametreler, h / 100);
    if (s === null) { bildir('Bu oran bu binalarla elde edilemiyor.', true); return; }
    proje.parametreler.siddet = Math.round(s * 1000) / 1000;
    proje.parametreler.kalibrasyonHedefi = h;
    paramFormDoldur();
    parametreDegisti('siddet');
    kalibreYazisi();
    if (!Rehber.rehberli()) bildir('Deprem şiddeti çarpanı ' + sayi(proje.parametreler.siddet, 3) + ' olarak ayarlandı.');
  }
  function duzeySec(i) {
    var d = proje.hasarDuzeyleri[i];
    if (!d) return;
    proje.senaryoAdi = d.ad; $('senaryoAd').value = d.ad; baslikGuncelle();
    kalibreEt(d.hedef);
  }

  // Tatbikat: şiddet çarpanı 0 olur, hiçbir bina hasar görmez. Önceki deprem ayarı geri dönmek için saklanır.
  var TATBIKAT_AD = 'Tatbikat: hiç bina yıkılmaz';
  function tatbikatMi() { return proje.parametreler.siddet === 0; }
  function tatbikatSec() {
    if (tatbikatMi()) return;
    var P = proje.parametreler;
    proje.depremAyari = { siddet: P.siddet, hedef: P.kalibrasyonHedefi, ad: proje.senaryoAdi || '' };
    P.siddet = 0; P.kalibrasyonHedefi = null; $('hasarsiz').checked = false;
    proje.senaryoAdi = TATBIKAT_AD;
    paramFormDoldur(); parametreDegisti('siddet');
  }
  function depremeDon() {
    if (!tatbikatMi()) return;
    var P = proje.parametreler, d = proje.depremAyari || { siddet: Veri.VARSAYILAN_PARAM.siddet, hedef: null };
    P.siddet = d.siddet; P.kalibrasyonHedefi = d.hedef;
    paramFormDoldur(); parametreDegisti('siddet');
  }

  function aracSec(a) {
    arac = a;
    baglantiIlk = null;
    Cizim.geciciNokta(null);
    document.querySelectorAll('[data-arac]').forEach(function (b) { b.classList.toggle('aktif', b.dataset.arac === a); });
    $('aracIpucu').textContent = {
      sec: 'Bir nesneye tıklayıp özelliklerini düzenleyin. Toplanma alanı işaretçileri 2B haritada sürüklenebilir.',
      toplanma: 'Haritada toplanma alanının girişine tıklayın. Sonra adını ve alanını (m²) girin.',
      baglanti: 'Çözüm önerisi olarak yeni bir yaya geçişi ekleyin: önce bir kavşağa, sonra bağlanacak ikinci kavşağa tıklayın.'
    }[a];
    Rehber.olay('arac');
  }

  // ------------------------------------------------------------- OSM indirme

  // Çerçevedeki alanı indirir. durum(yazı): ilerleme; bitti(hata yazısı): yalnızca olmadıysa. Vazgeçilirse gelen harita açılmaz.
  var indirmeNo = 0;
  function osmIndir(ad, durum, bitti) {
    var c = Cizim.cerceve(), no = ++indirmeNo;
    Veri.osmIndir(c.g, c.b, c.k, c.d, function (m) { if (no === indirmeNo) durum(m); })
      .then(function (p) {
        if (no !== indirmeNo) return;
        if (!p.sokaklar.length || !p.binalar.length) {        // boş mahallede simülasyon çalışmaz: açık proje kalsın
          bitti('Bu alanın haritasında ' + (p.sokaklar.length ? 'bina' : 'yol') + ' çizilmemiş, simülasyon çalışmaz. Çerçeveyi başka bir yere getir.');
          return;
        }
        p.ad = (ad || 'Seçilen yer') + ' (yaklaşık deneme)'; p.elle = p.veriElle = true;
        if (!birakilabilir()) { bitti(''); return; }
        projeYukle(p);
        bildir(sayi(p.binalar.length) + ' bina ve ' + sayi(p.sokaklar.length) + ' sokak parçası geldi.');
        Cizim.modAyarla('bina', 'veri');
      })
      .catch(function (e) { if (no === indirmeNo) bitti(e.message); });
  }
  function indirmeBirak() { indirmeNo++; }

  // ------------------------------------------------------------ harita olayları

  function yeniToplanmaNo() {
    var no = 1;
    proje.toplanma.forEach(function (t) { no = Math.max(no, parseInt(t.id.slice(1), 10) + 1 || no); });
    return no;
  }

  // Haritadan önerilen park seçildi ya da seçimi kaldırıldı
  function adaySecili(i) { return proje.toplanma.some(function (t) { return t.aday === i; }); }
  function adaySec(i) {
    var a = proje.adaylar[i], t = proje.toplanma.filter(function (x) { return x.aday === i; })[0];
    if (!a) return;
    if (arac !== 'sec') aracSec('sec');
    if (t) {
      if (secili && secili.tur === 'toplanma' && secili.id === t.id) sec(null);
      proje.toplanma.splice(proje.toplanma.indexOf(t), 1);
      Cizim.nesneSil('toplanma', t.id);
    } else {
      t = { id: 'T' + yeniToplanmaNo(), lat: a.lat, lng: a.lng, ad: a.ad, alan: a.alan, alanTahmini: true, poly: a.poly, aday: i, not: 'Haritadaki park; resmî toplanma alanı olup olmadığı e-Devlet\'ten kontrol edilmeli.' };
      proje.toplanma.push(t);
      Cizim.toplanmaEkle(t);
    }
    degisti();
  }

  function haritaTik(latlng) {
    if (arac === 'toplanma') {
      var no = yeniToplanmaNo();
      var t = { id: 'T' + no, lat: +latlng.lat.toFixed(7), lng: +latlng.lng.toFixed(7), ad: 'Toplanma alanı ' + no, alan: 1000, alanTahmini: true };
      proje.toplanma.push(t);
      Cizim.toplanmaEkle(t);
      aracSec('sec');
      sec('toplanma', t.id);
      degisti(); formaGit();
      bildir('Toplanma alanı eklendi. Adını ve gerçek alanını girin.');
      return;
    }
    if (arac === 'baglanti') {
      var d = enYakinDugum(latlng, 80);
      if (!d) { bildir('Yakında kavşak bulunamadı; bir yol kesişimine daha yakın tıklayın.', true); return; }
      if (!baglantiIlk) {
        baglantiIlk = d;
        Cizim.geciciNokta([d.lat, d.lng]);
        $('aracIpucu').textContent = 'Şimdi bağlanacak ikinci kavşağa tıklayın.';
        Rehber.olay('arac');
        return;
      }
      if (d.id === baglantiIlk.id) return;
      var no2 = proje.sokaklar.filter(function (s) { return s.yeni; }).length + 1;
      while (proje.sokaklar.some(function (s) { return s.id === 'Y' + no2; })) no2++;
      var s = {
        id: 'Y' + no2, a: baglantiIlk.id, b: d.id,
        geo: [[baglantiIlk.lat, baglantiIlk.lng], [d.lat, d.lng]],
        ad: 'Önerilen geçiş ' + no2, tip: 'footway', genislik: 3, engel: 0,
        olculdu: false, kapali: false, yeni: true
      };
      proje.sokaklar.push(s);
      Cizim.sokakEkle(s);
      aracSec('sec');
      sec('sokak', s.id);
      degisti(); formaGit();
      var engel = binadanGecen(s);
      if (engel.length) bildir('Yeni geçiş eklendi, ama çizgi ' + engel.join(', ') + ' binasının içinden geçiyor. Gerçekte açılamaz; başka iki kavşak seçin.', true);
      else bildir('Yeni geçiş eklendi. Genişliğini girin.');
      return;
    }
    if (secili) sec(null);
    Gorunum3B.balonKapat();
  }

  // Önerilen geçişin içinden geçtiği binalar (öneri gerçekte açılabilir olmalı)
  function binadanGecen(s) {
    var p = new Geo.Projeksiyon(s.geo[0][0], s.geo[0][1]), a = p.xy(s.geo[0][0], s.geo[0][1]), b = p.xy(s.geo[1][0], s.geo[1][1]), L = Geo.mesafe(a[0], a[1], b[0], b[1]);
    return proje.binalar.filter(function (bn) {
      var P = bn.poly.map(function (g) { return p.xy(g[0], g[1]); });
      for (var t = 0.5; t < L; t += 0.5) if (Kent3B.icinde(P, a[0] + (b[0] - a[0]) * t / L, a[1] + (b[1] - a[1]) * t / L)) return true;
      return false;
    }).map(function (bn) { return bn.id; });
  }

  function enYakinDugum(latlng, maxM) {
    var en = null, enD = Infinity, kx = 111320 * Math.cos(latlng.lat * Math.PI / 180);
    proje.dugumler.forEach(function (d) {
      var dx = (d.lng - latlng.lng) * kx, dy = (d.lat - latlng.lat) * 110540;
      var m = Math.sqrt(dx * dx + dy * dy);
      if (m < enD) { enD = m; en = d; }
    });
    return enD <= maxM ? en : null;
  }

  // yer: 3B görünümde kutunun açılacağı nokta [x, y, yükseklik]
  function nesneTik(tur, id, latlng, yer) {
    if (arac !== 'sec') { haritaTik(latlng); return; }
    if (Rehber.rehberli()) { bilgiBalonu(tur, id, latlng, yer); return; }
    if (aktifSekme === 'sonuc' && sonuc && tur !== 'toplanma') { sonucPopup(tur, id, latlng, yer); return; }
    sec(tur, id);
    formaGit();
  }

  // Seçilen nesnenin formu görünsün
  function formaGit() { sekmeAc('veri'); $('secimKutu').scrollIntoView({ block: 'start', behavior: 'smooth' }); }

  function nesneTasindi(tur, id, ll) {
    var t = bul(tur, id);
    if (!t) return;
    t.lat = +ll.lat.toFixed(7); t.lng = +ll.lng.toFixed(7);
    degisti();
  }

  function altlikDegisti(v) { proje.altlik = v; Cizim.altlikAyarla(v); otoKaydet(); }

  // ------------------------------------------------------ seçim ve düzenleme

  function liste(tur) { return tur === 'bina' ? proje.binalar : tur === 'sokak' ? proje.sokaklar : proje.toplanma; }
  function bul(tur, id) {
    var l = liste(tur);
    for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i];
    return null;
  }

  function sec(tur, id) {
    secili = tur ? { tur: tur, id: id } : null;
    Cizim.secimAyarla(secili);
    secimFormu();
    if (secili && document.body.classList.contains('panel-kapali')) panelGoster(true);   // seçilen nesnenin formu görünsün
  }

  function alanNum(etiket, alan, deger, min, max, adim, ipucu) {
    return '<label>' + etiket + '<input type="number" data-alan="' + alan + '" min="' + min + '" max="' + max + '" step="' + adim + '"' +
      ' value="' + (deger === null || deger === undefined ? '' : deger) + '"' + (ipucu ? ' placeholder="' + esc(ipucu) + '"' : '') + '></label>';
  }
  function alanSec(etiket, alan, deger, secenek) {
    return '<label>' + etiket + '<select data-alan="' + alan + '">' + secenek.map(function (s) {
      return '<option value="' + s[0] + '"' + (s[0] === deger ? ' selected' : '') + '>' + esc(s[1]) + '</option>';
    }).join('') + '</select></label>';
  }
  function alanOnay(etiket, alan, deger) {
    return '<label class="onay"><input type="checkbox" data-alan="' + alan + '"' + (deger ? ' checked' : '') + '> ' + etiket + '</label>';
  }
  function alanMetin(etiket, alan, deger) {
    return '<label>' + etiket + '<input type="text" data-alan="' + alan + '" value="' + esc(deger || '') + '"></label>';
  }

  function sokakUzunlugu(s) {
    var pr = new Geo.Projeksiyon(s.geo[0][0], s.geo[0][1]);
    var k = Geo.kumulatif(s.geo.map(function (g) { return pr.xy(g[0], g[1]); }));
    return k[k.length - 1];
  }

  function secimFormu() {
    var d = $('secimForm');
    var o = secili ? bul(secili.tur, secili.id) : null;
    if (!o) { secili = null; d.innerHTML = '<p class="ipucu">Haritada bir binaya, sokağa veya toplanma alanına tıklayın.</p>'; return; }
    var P = proje.parametreler, h = '';
    if (secili.tur === 'bina') {
      h = '<div class="form-baslik">Bina <b>' + o.id + '</b> <span class="etiket">' + sayi(o.alan) + ' m² taban</span></div>' +
        (o.kontrol ? '<div class="uyari"><b>Doğrulanacak saha kaydı:</b> ' + (o.kontrol.kat || '?') + ' kat' +
          (/^[EH]$/i.test(o.kontrol.zemin) ? ', zemin kat ' + (/^E$/i.test(o.kontrol.zemin) ? 'açık' : 'kapalı') : '') + '. ' + esc(o.kontrol.neden) +
          '<div class="satir"><button data-islem="kontrolOnay">Doğru, kullan</button><button data-islem="kontrolSil">Yanlış, sil</button></div></div>' : '') +
        alanNum('Kat sayısı (zemin dahil, bodrum hariç)', 'kat', o.kat, 1, proje.sentetik ? Cizer.EN_COK_KAT : 80, 1, 'boş = varsayılan (' + P.varsayilanKat + ')') +
        alanSec('Yapım dönemi', 'yasSinifi', o.yasSinifi, Veri.YAS_SINIFLARI) +
        alanSec('Kullanım', 'kullanim', o.kullanim, Veri.KULLANIMLAR) +
        alanOnay('Yumuşak kat (zemin katta dükkân, otopark gibi geniş açıklık)', 'yumusakKat', o.yumusakKat) +
        (o.kullanim === 'konut' ? alanNum('Daire sayısı (kapıdaki zil sayısı)', 'daire', o.daire, 1, 1000, 1, 'boş = taban alanından tahmin') : '') +
        alanNum(o.kullanim === 'konut' ? 'Binada yaşayan kişi sayısı (biliniyorsa)' : 'Gündüz binada bulunan kişi sayısı', 'nufus', o.nufus, 0, 10000, 1, 'boş = otomatik tahmin') +
        alanOnay('Sahada kontrol edildi', 'olculdu', o.olculdu) +
        alanMetin('Not', 'not', o.not) +
        '<div class="bilgi-satir" id="nesneBilgi"></div>' +
        '<div class="satir"><button data-islem="binaSil" class="tehlike">Binayı sil (yıkılmış / hatalı)</button></div>';
    } else if (secili.tur === 'sokak') {
      var tipler = Object.keys(Veri.YOL_TIPLERI).map(function (k) { return [k, Veri.YOL_TIPLERI[k][0] + ' (' + k + ')']; });
      h = '<div class="form-baslik">Sokak kesimi <b>' + o.id + '</b> <span class="etiket">' + sayi(sokakUzunlugu(o)) + ' m uzunluk</span></div>' +
        alanMetin('Sokak adı', 'ad', o.ad) +
        alanSec('Yol türü', 'tip', o.tip, tipler) +
        alanNum('Genişlik — kaldırımlar dahil (m)', 'genislik', o.genislik, 0.5, 80, 0.1) +
        alanNum('Engel payı — park eden araç, direk vb. (m)', 'engel', o.engel || 0, 0, 40, 0.1) +
        alanOnay('Sahada ölçüldü', 'olculdu', o.olculdu) +
        alanOnay('Geçilemez (duvar, kilitli kapı, inşaat…)', 'kapali', o.kapali) +
        '<div class="bilgi-satir" id="nesneBilgi"></div>' +
        '<div class="satir">' +
        (o.ad ? '<button data-islem="ayniAd">Genişlik/engeli aynı adlı tüm kesimlere uygula</button>' : '') +
        (o.yeni ? '<button data-islem="sokakSil" class="tehlike">Bu öneri geçişi sil</button>' : '') + '</div>';
    } else {
      h = '<div class="form-baslik">Toplanma alanı <b>' + o.id + '</b></div>' +
        alanMetin('Adı', 'ad', o.ad) +
        alanNum('Kullanılabilir alan (m²)', 'alan', o.alan, 10, 1000000, 10) +
        alanOnay('Tek giriş (duvarla çevrili, yalnızca kapıdan girilen alan)', 'tekGiris', o.tekGiris) +
        '<div class="bilgi-satir" id="nesneBilgi"></div>' +
        '<p class="ipucu">İşaretçi nereye konur?' + Rehber.bilgi('Açık alanlara (park, meydan) çevredeki tüm sokaklardan girilebilir; işaretçiyi alanın ortasına koyun.\nTek girişli alanlarda işaretçiyi kapıya sürükleyin.') + '</p>' +
        '<div class="satir"><button data-islem="toplanmaSil" class="tehlike">Toplanma alanını sil</button></div>';
    }
    d.innerHTML = h;
    nesneBilgi(o);

    d.querySelectorAll('[data-alan]').forEach(function (el) {
      el.addEventListener('change', function () {
        var alan = el.dataset.alan, v;
        if (el.type === 'checkbox') v = el.checked;
        else if (el.type === 'number') {
          v = el.value.trim() === '' ? null : parseFloat(el.value.replace(',', '.'));
          if (v !== null && !isFinite(v)) return;
          if (v !== null) v = Math.min(+el.max, Math.max(+el.min, v));
          if ((alan === 'kat' || alan === 'daire' || alan === 'nufus') && v !== null) v = Math.round(v);
          if ((alan === 'genislik' || alan === 'alan') && v === null) { el.value = o[alan]; return; }
          if (alan === 'engel' && v === null) v = 0;
        } else v = el.value;
        if (alan === 'kat' && proje.sentetik && v !== null && +el.value !== v) { el.value = v; bildir('Kat sayısı 1 ile ' + Cizer.EN_COK_KAT + ' arasında olabilir.'); }
        o[alan] = v;
        if (alan === 'alan') o.alanTahmini = false;
        if (alan === 'genislik') o.genislikKaynak = 'saha';
        if (alan === 'kat') o.katKaynak = 'saha';
        if (alan === 'yumusakKat') o.zeminKaynak = 'saha';
        if (alan === 'engel') o.engelKaynak = 'saha';
        if (alan === 'yasSinifi') delete o.ibbYas;
        if (alan === 'kat' || alan === 'yasSinifi' || alan === 'olculdu') delete o.ibb;
        Cizim.nesneYenile(secili.tur, o.id);
        degisti();
        if (el.tagName === 'SELECT') secimFormu(); else nesneBilgi(o);
      });
    });
    d.querySelectorAll('[data-islem]').forEach(function (b) {
      b.addEventListener('click', function () { nesneIslem(b.dataset.islem, o); });
    });
  }

  function nesneBilgi(o) {
    var el = $('nesneBilgi'); if (!el) return;
    var P = proje.parametreler;
    if (secili.tur === 'bina') {
      var kat = o.kat || P.varsayilanKat;
      var oto = Veri.nufusHesapla(Object.assign({}, o, { nufus: null, daire: null }), P);
      var kaynak = (o.nufus !== null && o.nufus !== undefined && o.nufus !== '') ? 'sahada girilen kişi sayısı'
        : o.kullanim === 'okul' ? 'okul binası başına kabul edilen sayı' : (o.kullanim === 'konut' && o.daire > 0 ? 'daire sayısı × hane büyüklüğü' : 'taban alanından tahmin');
      el.innerHTML = (o.ibb ? '<b>Bu binanın yapım dönemi/kat sayısı İBB mahalle dağılımından rastgele atandı (sahada ölçülmedi).</b><br>'
          : o.ibbYas ? 'Yapım dönemi İBB mahalle dağılımından rastgele atandı.<br>' : '') +
        (o.zeminKaynak === 'oran' ? 'Zemin katın açık olup olmadığı, sahada sayılan binalardaki orana göre rastgele atandı.<br>' : '') +
        'Bu senaryoda nüfus: <b>' + Veri.nufusHesapla(o, P) + ' kişi</b> (' + (o.kullanim === 'okul' && P.zaman === 'gunduz' && P.okulToplanma !== 'parka' ? 'okuldakiler kendi okulunun toplanma alanında kalır, parklara yürümez' : kaynak) + ')' +
        (kaynak !== 'taban alanından tahmin' ? '<br>Yalnızca taban alanından tahmin edilseydi: ' + oto + ' kişi' : '') +
        (proje.sentetik ? '<br>' + Cizer.riskYazisi(o, P) : '') +
        '<br>Ağır/çok ağır hasar olasılığı: <b>' + yuzde(Model.hasarOlasiligi(o, P), 1) + '</b> (göçme: ' +
        yuzde(Model.hasarOlasiligi(o, P) * P.cokAgirPayi, 1) + ') · Yükseklik ≈ ' + sayi(kat * P.katYuksekligi) +
        ' m · Enkaz yayılımı ≈ ' + sayi(kat * P.katYuksekligi * P.enkazOrani, 1) + ' m';
    } else if (secili.tur === 'sokak') {
      var kul = o.genislik - (o.engel || 0);
      el.innerHTML = 'Kullanılabilir genişlik: <b>' + sayi(kul, 1) + ' m</b>' +
        (!o.olculdu && o.genislikKaynak !== 'saha' && !o.yeni ? '<br>Genişlik ' + (o.genislikKaynak === 'osm' ? 'OSM etiketinden alındı' : o.genislikKaynak === 'harita' ? 'haritadaki binaların arasından hesaplandı' : 'yol türüne göre tahmin edildi') + '; sahada ölçün.' : '') +
        (o.cepheArasi ? '<br>Karşılıklı bina cephelerinin arası en dar yerde yaklaşık ' + sayi(o.cepheArasi, 1) + ' m (ön bahçeler dahil).' : '') +
        (o.olculdu && o.haritaGenislik ? '<br>Haritadan hesaplanan: ' + sayi(o.haritaGenislik, 1) + ' m' : '');
      var engel = o.yeni ? binadanGecen(o) : [];
      if (engel.length) el.innerHTML += '<br><b>Dikkat: çizgi ' + engel.join(', ') + ' binasının içinden geçiyor; gerçekte açılamaz.</b>';
    } else {
      el.innerHTML = 'Kapasite: <b>' + sayi(Math.floor(o.alan / P.kisiBasiAlan)) + ' kişi</b> (' + sayi(P.kisiBasiAlan, 1) + ' m²/kişi)' +
        (o.alanTahmini ? '<br>Alan henüz ölçülmedi; tahmini değer kullanılıyor.' : '') + (o.not && o.alanKaynak !== 'saha' ? '<br>' + esc(o.not) : '');
    }
  }

  function nesneIslem(islem, o) {
    if (islem === 'kontrolOnay' || islem === 'kontrolSil') {
      if (islem === 'kontrolOnay') {
        if (o.kontrol.kat) { o.kat = o.kontrol.kat; o.katKaynak = 'saha'; o.olculdu = true; delete o.ibb; }
        if (/^[EH]$/i.test(o.kontrol.zemin)) { o.yumusakKat = /^E$/i.test(o.kontrol.zemin); o.zeminKaynak = 'saha'; }
      }
      delete o.kontrol;
      yenidenKalibre();
      Cizim.binaStilleri(); degisti(); secimFormu();
      return;
    }
    if (islem === 'binaSil') {
      if (!confirm(o.id + ' binası silinsin mi? (Sahada artık olmayan veya haritada hatalı çizilmiş binalar için)')) return;
      proje.binalar.splice(proje.binalar.indexOf(o), 1);
      Cizim.nesneSil('bina', o.id); Cizim.indeksleriTazele();
      sec(null); degisti();
    } else if (islem === 'sokakSil') {
      proje.sokaklar.splice(proje.sokaklar.indexOf(o), 1);
      Cizim.nesneSil('sokak', o.id); Cizim.indeksleriTazele();
      sec(null); degisti();
    } else if (islem === 'toplanmaSil') {
      if (!confirm(o.id + ' toplanma alanı silinsin mi?')) return;
      proje.toplanma.splice(proje.toplanma.indexOf(o), 1);
      Cizim.nesneSil('toplanma', o.id);
      sec(null); degisti();
    } else if (islem === 'ayniAd') {
      var n = 0;
      proje.sokaklar.forEach(function (s) {
        if (s !== o && s.ad === o.ad) {
          s.genislik = o.genislik; s.engel = o.engel; s.olculdu = o.olculdu; s.genislikKaynak = o.genislikKaynak;
          Cizim.nesneYenile('sokak', s.id); n++;
        }
      });
      degisti();
      bildir(n + ' kesim daha güncellendi.');
    }
  }

  function veriOzeti() {
    var o = Veri.ozet(proje), P = proje.parametreler;
    function k(deger, ad, sinif) { return '<div class="k ' + (sinif || '') + '"><b>' + deger + '</b><span>' + ad + '</span></div>'; }
    $('veriOzet').innerHTML =
      k(sayi(o.bina), 'bina') +
      k(o.bina && !proje.sentetik ? yuzde(o.binaOlculdu / o.bina) : '–', 'sahada kontrol edilen bina', proje.sentetik ? '' : o.bina && o.binaOlculdu / o.bina < 0.5 ? 'kotu' : 'iyi') +
      k(sayi(o.sokak), 'sokak kesimi') +
      k(o.sokak && !proje.sentetik ? yuzde(o.sokakOlculdu / o.sokak) : '–', 'genişliği ölçülen sokak', proje.sentetik ? '' : o.sokak && o.sokakOlculdu / o.sokak < 0.5 ? 'kotu' : 'iyi') +
      k(sayi(o.nufus), 'tahmini nüfus (' + (P.zaman === 'gece' ? 'gece' : 'gündüz' + (Veri.okulAyri(proje) ? ', okul hariç' : '')) + ')') +
      k(sayi(o.toplanma), 'toplanma alanı', o.toplanma ? '' : 'kotu') +
      k(sayi(o.kapasite) + ' kişi', 'toplanma alanı kapasitesi · nüfusa oranı ' + (o.nufus ? yuzde(o.kapasite / o.nufus) : '–'), o.kapasite < o.nufus ? 'kotu tam' : 'iyi tam');
  }

  // --------------------------------------------- veri kaynakları ve sağlama

  function kaynakCiz() {
    var d = $('kaynakTablo'), o = Veri.kaynakOzeti(proje);
    var AD = { saha: 'Saha', belediye: 'Belediye', harita: 'Harita', osm: 'OSM', ibb: 'İBB', oran: 'Saha oranı', tahmin: 'Tahmin' };
    var RENK = { saha: '#2e7d32', belediye: '#0f766e', harita: '#0891b2', osm: '#1d4ed8', ibb: '#a78bfa', oran: '#65a30d', tahmin: '#9aa5b1' };
    var kullanilan = {};
    function cubuk(ad, s) {
      var t = 0, p = '', y = [];
      Object.keys(s).forEach(function (k) { t += s[k]; });
      Object.keys(AD).forEach(function (k) {
        if (!s[k]) return;
        kullanilan[k] = 1;
        p += '<i style="width:' + (100 * s[k] / t) + '%;background:' + RENK[k] + '"></i>';
        y.push(AD[k] + ' ' + sayi(s[k]));
      });
      return t ? '<div class="kaynak"><span>' + ad + '</span><small>' + y.join(' · ') + '</small><div class="cubuk">' + p + '</div></div>' : '';
    }
    var h = cubuk('Kat sayısı (bina)', o.kat) + cubuk('Yapım dönemi (bina)', o.yas) + cubuk('Zemin kat (bina)', o.zemin) +
      cubuk('Sokak genişliği (kesim)', o.genislik) + cubuk('Park eden araç (kesim)', o.park) + cubuk('Toplanma alanı büyüklüğü', o.alan);
    var ACIKLAMA = {
      saha: 'öğrencinin sahada ya da haritada ölçtüğü değer', belediye: 'belediyenin açıkladığı değer', harita: 'OpenStreetMap çizimlerinden hesap', osm: 'OpenStreetMap kaydı',
      ibb: 'mahallenin İBB dağılımından rastgele atama', oran: 'sayılan binalardaki orana göre rastgele atama', tahmin: 'program varsayımı'
    };
    h += '<ul class="kaynak-anahtar">' + Object.keys(kullanilan).map(function (k) {
      return '<li><i style="background:' + RENK[k] + '"></i><span><b>' + AD[k] + ':</b> ' + ACIKLAMA[k] + '</span></li>';
    }).join('') + '</ul>';
    if (proje.sokaklar.length) h += '<div class="satir"><button id="btnCephe">Ölçülmemiş genişlikleri haritadan hesapla</button></div>';

    if (o.kontrol.length) {
      h += '<h4>Doğrulanacak saha kayıtları (' + o.kontrol.length + ')</h4><p class="ipucu">Bu kayıtlar hesaba katılmıyor. Binaya tıklayıp onaylayın ya da silin.</p>' +
        '<table><tr><th>Bina</th><th class="s">Yazılan kat</th><th>Neden</th></tr>' + o.kontrol.map(function (b) {
          return '<tr class="tikla" data-kontrol="' + b.id + '"><td>' + b.id + '</td><td class="s">' + (b.kontrol.kat || '?') + '</td><td>' + esc(b.kontrol.neden) + '</td></tr>';
        }).join('') + '</table>';
    }
    if (proje.rotalar && proje.rotalar.length) {
      var r = Veri.rotaKontrol(proje);
      h += '<h4>Sağlama: yürüme süresi</h4><table><tr><th>Rota</th><th class="s">Mesafe</th><th class="s">Model</th><th class="s">Ölçülen</th><th class="s">Fark</th></tr>' +
        r.rotalar.map(function (x) {
          return '<tr><td>' + esc(x.bina + ' → ' + x.hedef) + '</td><td class="s">' + (x.mesafe === null ? '–' : sayi(x.mesafe) + ' m') + '</td><td class="s">' + (x.model === null ? '–' : sure(Math.round(x.model))) +
            '</td><td class="s">' + (x.olcum ? sure(x.olcum) : 'bekleniyor') + '</td><td class="s">' + (x.olcum && x.model ? (x.model > x.olcum ? '+' : '') + sayi(100 * (x.model - x.olcum) / x.olcum) + '%' : '–') + '</td></tr>';
        }).join('') + '</table><p class="ipucu">Yürüme hızı: ' + (r.hiz ? sayi(r.hiz, 2) + ' m/sn (öğrencinin ölçümü)' : sayi(proje.parametreler.serbestHiz, 2) + ' m/sn (senaryo değeri; öğrencinin ölçümü bekleniyor)') +
        '. Süreler dakika:saniye; ışıkta bekleme düşülür.</p>';
    }
    if (o.genislikFark.n) {
      h += '<h4>Sağlama: sokak genişliği</h4><p class="ipucu">Hem ölçülen hem haritadan hesaplanan ' + o.genislikFark.n + ' kesimde ölçüm, hesaptan ortalama <b>' +
        sayi(Math.abs(o.genislikFark.ort), 1) + ' m ' + (o.genislikFark.ort < 0 ? 'dar' : 'geniş') + '</b>. Farkların ortalama büyüklüğü ' + sayi(o.genislikFark.mutlak, 1) + ' m.</p>';
    }
    d.innerHTML = h;
    d.querySelectorAll('[data-kontrol]').forEach(function (t) {
      t.onclick = function () { sec('bina', t.dataset.kontrol); Cizim.odakla('bina', t.dataset.kontrol); $('secimKutu').scrollIntoView({ block: 'nearest' }); };
    });
    if ($('btnCephe')) $('btnCephe').onclick = function () {
      var n = Veri.cepheGenislikHesapla(proje);
      Cizim.sokakStilleri(); degisti(); secimFormu();
      bildir(n + ' sokak kesiminin genişliği haritadan hesaplandı.');
    };
  }

  // ------------------------------------------------------ İBB mahalle verisi

  function ibbMahalleListesi(ilce, secili) {
    $('ibbMahalle').innerHTML = '<option value="">— seçin —</option>' + (ilce ? Veri.ibbMahalleler(ilce).map(function (r) {
      return '<option' + (r[1] === secili ? ' selected' : '') + '>' + esc(r[1]) + '</option>';
    }).join('') : '');
  }

  function ibbFormDoldur() {
    var i = proje.ibb || {};
    $('ibbIlce').value = i.ilce || '';
    ibbMahalleListesi(i.ilce || '', i.mahalle || '');
    if (i.tohum) $('ibbTohum').value = i.tohum;
    ibbTabloCiz();
  }

  function ibbTabloCiz() {
    var d = $('ibbTablo');
    var r = proje.ibb && Veri.ibbBul(proje.ibb.ilce, proje.ibb.mahalle);
    if (!r) { d.innerHTML = ''; return; }
    var k = Veri.ibbKarsilastir(proje, r);
    var atanan = proje.binalar.filter(function (b) { return b.ibb; }).length;
    function satir(ad, ibb, saha) {
      var fark = (saha === null || ibb === null) ? '–' : (saha - ibb > 0 ? '+' : '') + sayi(saha - ibb, 0);
      return '<tr><td>' + ad + '</td><td class="s">' + (ibb === null ? '–' : '%' + sayi(ibb, 0)) + '</td><td class="s">' +
        (saha === null ? '–' : '%' + sayi(saha, 0)) + '</td><td class="s">' + fark + '</td></tr>';
    }
    var h = '<table><tr><th></th><th class="s">İBB (' + sayi(k.ibbYas.n) + ' bina)</th><th class="s">Saha (' + sayi(k.sahaYas.n) + ' / ' + sayi(k.sahaKat.n) + ')</th><th class="s">Fark (puan)</th></tr>';
    ['1980 öncesi', '1980–2000', '2000 sonrası'].forEach(function (ad, j) { h += satir(ad, k.ibbYas.p[j], k.sahaYas.p[j]); });
    ['1–4 kat', '5–8 kat', '9+ kat'].forEach(function (ad, j) { h += satir(ad, k.ibbKat.p[j], k.sahaKat.p[j]); });
    h += '</table><p class="ipucu">Küçük farklar normaldir.' + Rehber.bilgi('Saha sütunu yalnızca "sahada kontrol edildi" işaretli binaları içerir. İBB verisi tüm mahalleyi, sizin çalışma alanınız mahallenin bir bölümünü kapsar.\nİBB kat grupları 1–4 / 5–9 / 9–19 olarak yayımlanmıştır; burada 5–8 / 9+ ayrımı kullanılır.') + '</p>';
    if (atanan) h += '<div class="uyari">İstatistik mod açık: ' + atanan + ' binanın özellikleri İBB dağılımından atandı (atama tohumu ' + (proje.ibb.tohum || '–') + ').</div>';
    d.innerHTML = h;
  }

  // ------------------------------------------------------------ parametreler

  function paramFormKur() {
    var html = '', acik = false;
    var GRUP_KISA = { 'Nüfus': 'Saat, hane büyüklüğü, kat sayısı', 'Deprem ve hasar': 'Hasar olasılıkları, enkaz, yol kapanması', 'Yürüme ve davranış': 'Hız, yaşlılar, binadan çıkış süresi', 'Toplanma alanı': 'Kişi başına düşen yer', 'Simülasyon': 'Deneme sayısı, süre' };
    Veri.PARAM_TANIM.forEach(function (t) {
      if (t.grup) {
        if (acik) html += '</details></div>';
        html += '<div class="kutu"><details class="param-grup"><summary><h3>' + t.grup + '</h3><span>' + GRUP_KISA[t.grup] + '</span></summary>';
        acik = true;
        return;
      }
      var giris = t.tip === 'secim'
        ? '<select data-param="' + t.ad + '">' + t.secenekler.map(function (o) { return '<option value="' + o[0] + '">' + esc(o[1]) + '</option>'; }).join('') + '</select>'
        : '<input type="number" data-param="' + t.ad + '" min="' + t.min + '" max="' + t.max + '" step="' + t.adim + '">';
      html += '<div class="param' + (t.tip === 'secim' ? ' genis' : '') + '"' + (t.aciklama ? ' data-ipucu="' + esc(t.aciklama) + '"' : '') + '>' +
        '<div class="ad" data-ad="' + t.ad + '"><span>' + esc(t.etiket) + (t.birim ? ' <i>(' + esc(t.birim) + ')</i>' : '') + '</span>' +
        (t.aciklama ? Rehber.bilgi(t.aciklama) : '') + '<small>' + esc(t.kisa) + '</small></div>' + giris + '</div>';
    });
    html += '</details></div>';
    $('paramForm').innerHTML = html;
    document.querySelectorAll('[data-param]').forEach(function (el) {
      el.addEventListener('change', function () {
        var ad = el.dataset.param, t = Veri.PARAM_TANIM.filter(function (x) { return x.ad === ad; })[0];
        var v = el.value;
        if (t.tip !== 'secim') {
          v = parseFloat(String(v).replace(',', '.'));
          if (!isFinite(v)) { el.value = proje.parametreler[ad]; return; }
          v = Math.min(t.max, Math.max(t.min, v));
          if (t.adim >= 1) v = Math.round(v);
          el.value = v;
        }
        proje.parametreler[ad] = v;
        if (ad === 'tepkiMin' && proje.parametreler.tepkiMax < v) proje.parametreler.tepkiMax = v;
        if (ad === 'tepkiMax' && proje.parametreler.tepkiMin > v) proje.parametreler.tepkiMin = v;
        paramFormDoldur();
        parametreDegisti(ad);
      });
    });
  }

  function paramFormDoldur() {
    var P = proje.parametreler, V = Veri.VARSAYILAN_PARAM;
    document.querySelectorAll('[data-param]').forEach(function (el) {
      el.value = P[el.dataset.param];
      var ad = document.querySelector('.ad[data-ad="' + el.dataset.param + '"]');
      if (ad) ad.classList.toggle('degisti', P[el.dataset.param] !== V[el.dataset.param]);
    });
  }

  // Kalibrasyonun güncel olup olmadığını ve haritadaki binaların beklenen hasar oranını gösterir
  function kalibreYazisi() {
    var P = proje.parametreler, n = proje.binalar.length, t = 0;
    proje.binalar.forEach(function (b) { t += Model.hasarOlasiligi(b, P); });
    $('kalibreHedef').value = P.kalibrasyonHedefi || '';
    $('hasarDuzeyleri').innerHTML = (proje.hasarDuzeyleri || []).map(function (d, i) {
      return '<div class="duzey"><button data-duzey="' + i + '"' + (d.hedef === P.kalibrasyonHedefi ? ' class="ana"' : '') + '>' + esc(d.ad) + ' (%' + sayi(d.hedef, 2) + ')</button>' + Rehber.bilgi(d.kaynak) + '</div>';
    }).join('') + (tatbikatMi() && !(proje.hasarDuzeyleri || []).length ? '<div class="duzey"><button data-duzey="deprem">Depreme dön</button></div>' : '') +
      '<div class="duzey"><button data-duzey="tatbikat"' + (tatbikatMi() ? ' class="ana"' : '') + '>' + TATBIKAT_AD + '</button>' + Rehber.bilgi(Rehber.tatbikatYazisi(P)) + '</div>';
    $('kalibreSonuc').innerHTML = n ? 'Şu anki ayarlarla beklenen ağır + çok ağır hasarlı bina oranı: <b>' + yuzde(t / n, 2) +
      '</b> (göçme: ' + yuzde(P.cokAgirPayi * t / n, 2) + ')' +
      (P.kalibrasyonHedefi ? ' · hedef: %' + sayi(P.kalibrasyonHedefi, 2) : tatbikatMi() ? ' · tatbikat' : ' · henüz kalibre edilmedi') : '';
  }

  function parametreDegisti(ad) {
    if (ad === 'tohum') $('kosuTohum').value = proje.parametreler.tohum;
    if (proje.senaryoAdi === TATBIKAT_AD && !tatbikatMi()) proje.senaryoAdi = (proje.depremAyari || {}).ad || '';      // şiddet yeniden verildi: ad tatbikat kalmasın
    $('senaryoAd').value = proje.senaryoAdi || ''; baslikGuncelle();
    kalibreYazisi();
    degisti(true);
    canliGuncelle();
    Cizim.binaStilleri();
    Cizim.toplanmaYenile(null);
    secimFormu();
  }

  // ---------------------------------------------------------- tek koşu (canlı)

  function hazirMi() {
    if (!proje.sokaklar.length) { bildir('Projede yol yok. Önce OSM\'den bir alan indirin veya örnek mahalleyi açın.', true); return false; }
    if (!proje.toplanma.length) { bildir('Önce en az bir toplanma alanı ekleyin (Veri sekmesi → + Toplanma alanı).', true); return false; }
    return true;
  }

  function simBaslat() {
    if (!hazirMi()) return;
    if (deney) { bildir('Tekrarlı deney sürerken canlı koşu başlatılamaz.', true); return; }
    if (!sim || sim.bitti) {
      if (secili) sec(null);           // mavi seçim rengi koşudaki renklerle karışmasın
      Cizim.sonucRenginiKapat();
      agHazirla();
      sim = new Model.Simulasyon(ag, { tohum: parseInt($('kosuTohum').value, 10) || proje.parametreler.tohum, hasarYok: $('hasarsiz').checked || tatbikatMi() });
      Cizim.simAyarla(sim);
      hizGeri();
    }
    if (calisiyor) return;
    calisiyor = true;
    sonZaman = performance.now();
    animId = requestAnimationFrame(dongu);
    canliGuncelle();
    Rehber.olay('basladi');
  }
  function simDurdur() {
    calisiyor = false;
    if (animId) cancelAnimationFrame(animId);
    ucKare(); canliGuncelle();
    if (sim) Cizim.toplanmaYenile(sim.toplanmaGelen);            // park adlarındaki sayı alt çubukla aynı olsun
  }

  // Projenin sorusu ilk 15 dakika: o ana gelince durum kısaca yazılır, süre kırmızıya döner
  var ILK15 = 900, hizOnce = null;
  function onbesYaz() {
    var hizli = !sim.bitti && izleOncekiHiz === null && $('hiz').value === '30';
    if (hizli) { hizOnce = '30'; $('hiz').value = '120'; }       // ilk 15 dakikadan sonrası uzun sürebilir, bekletmesin
    bildir('15 dakika doldu: ' + sayi(sim.ulasan) + ' kişi (' + yuzde(sim.ulasan / sim.N) + ') toplanma alanında.' + (hizli ? ' Kalanı hızlı.' : ''), false, true);
    bildirimZ = setTimeout(function () { $('bildirim').className = ''; }, 7000);
  }

  function hizGeri() { if (hizOnce !== null) { $('hiz').value = hizOnce; hizOnce = null; } }

  function dongu(simdi) {
    if (!calisiyor || !sim) return;
    var gecen = Math.min(0.1, (simdi - sonZaman) / 1000);
    sonZaman = simdi;
    birikim += gecen * parseFloat($('hiz').value);
    var n = Math.floor(birikim), bas = performance.now();
    birikim -= n;
    for (var i = 0; i < n; i++) {
      if (i && i === n - 1) Gorunum3B.adim(i);        // 3B, son iki adımın arasını akıcı gösterir
      if (sim.adim()) break;
      if (sim.t === ILK15) onbesYaz();
      if (performance.now() - bas > 35) { birikim = 0; break; }
    }
    if (n) Gorunum3B.adim(n > 1 && i >= n - 1 ? 1 : Math.max(1, Math.min(n, i + 1)));
    if (izleBekle) kisiIzle();
    ucKare();
    Cizim.ciz();
    kareSay++;
    if (kareSay % 4 === 0 || sim.bitti) canliGuncelle();
    if (kareSay % 15 === 0) Cizim.toplanmaYenile(sim.toplanmaGelen);
    if (sim.bitti) {
      calisiyor = false;
      Cizim.toplanmaYenile(sim.toplanmaGelen);
      canliGuncelle();
      ucKare();
      Rehber.olay('bitti');
      if (Rehber.rehberli()) return;                 // sonuç ve sıradaki adım sağdaki ekranda yazar
      bildir('Koşu bitti (' + sure(sim.t) + '): ' + sayi(sim.ulasan) + ' kişi ulaştı' + (sim.mahsur ? ', ' + sayi(sim.mahsur) + ' kişi mahsur kaldı' : '') + '. Tek koşu yetmez; tekrarlı deney Sonuçlar sekmesinde.', false, true);
      bildirimZ = setTimeout(function () { $('bildirim').className = ''; }, 7000);
      return;
    }
    animId = requestAnimationFrame(dongu);
  }

  function simSifirla() {
    calisiyor = false;
    if (animId) cancelAnimationFrame(animId);
    sim = null; birikim = 0;
    izleBirak(); hizGeri();
    Cizim.simAyarla(null);
    if (proje) Cizim.toplanmaYenile(sonuc ? sonuc.toplanmaGelen : null);
  }

  // Haritanın altındaki çubuk: süre, ulaşan ve yoldaki kişi oranı
  function oynatGuncelle(yolda) {
    $('btnBaslat').textContent = calisiyor ? '⏸ Duraklat' : sim && !sim.bitti ? '▶ Devam et' : sim ? '▶ Yeniden başlat' : '▶ Başlat';
    $('btnSifirla').disabled = !sim;
    $('oySure').textContent = sure(sim ? sim.t : 0);
    $('oySure').classList.toggle('gec', !!sim && sim.t > ILK15);
    var N = sim ? sim.N : 0;
    $('oyUlasan').style.width = (N ? 100 * sim.ulasan / N : 0) + '%';
    $('oyYolda').style.width = (N ? 100 * yolda / N : 0) + '%';
    $('oyYazi').innerHTML = !sim ? (tatbikatMi() ? 'Tatbikat' : 'Deprem anı') + ' · Başlat\'a basıp izleyin'
      : '<b class="u">' + yuzde(N ? sim.ulasan / N : 1) + '</b> ulaştı (' + sayi(sim.ulasan) + ') · <b class="y">' + sayi(yolda) + '</b> yolda' + (sim.mahsur ? ' · <b class="m">' + sayi(sim.mahsur) + '</b> mahsur' : '');
    kisiKartYaz();
  }

  // ------------------------------------------------------------ 3B: kişi izleme

  // i verilmezse yoldakilerden, toplanma alanına en uzak olanlardan biri seçilir
  function kisiIzle(i) {
    if (!sim || sim.bitti) { simBaslat(); if (!sim) return; }
    if (!calisiyor) simBaslat();
    if (i === undefined) {
      var enD = -1, a = sim.aktif;
      for (var j = 0; j < 40 && a.length; j++) {
        var k = a[Math.floor(Math.random() * a.length)], m = sim.ag.binalar[sim.bina[k]].merkez;
        var d = Math.min.apply(null, sim.ag.toplanma.map(function (t) { return Geo.mesafe(t.xy[0], t.xy[1], m[0], m[1]); }));
        if (sim.durum[k] === 1) d += 1000;                             // evinden yeni çıkan önceliklidir
        if (d > enD) { enD = d; i = k; }
      }
      if (i === undefined) { izleBekle = true; kisiKartYaz(); izleDugmesi(); return; }
    }
    izleBekle = false;
    if (izleOncekiHiz === null && parseFloat($('hiz').value) > 5) { izleOncekiHiz = $('hiz').value; $('hiz').value = '5'; }
    Gorunum3B.izle(i); izleDugmesi(); kisiKartYaz();
  }
  function izleBirak() { izleBekle = false; if (Gorunum3B.kip() === 'izle') Gorunum3B.kipAyarla('serbest'); else kipDegisti(Gorunum3B.kip()); }
  function izleDugmesi() {
    var ac = izleBekle || Gorunum3B.kip() === 'izle';
    $('ucIzle').textContent = ac ? 'İzlemeyi bırak' : 'Kişi izle';
    $('ucIzle').classList.toggle('aktif', ac); $('ucDon').classList.toggle('aktif', Gorunum3B.kip() === 'don');
  }
  function kipDegisti(k) {
    if (k !== 'izle' && izleOncekiHiz !== null) { $('hiz').value = izleOncekiHiz; izleOncekiHiz = null; }
    izleDugmesi(); kisiKartYaz();
  }
  function kisiKartYaz() {
    var d = $('kisiKart'), i = Gorunum3B.izlenen(), acik = sim && (izleBekle || (Gorunum3B.kip() === 'izle' && i >= 0));
    d.hidden = !acik;
    if (!acik) return;
    if (izleBekle) { d.innerHTML = 'İlk kişinin evden çıkması bekleniyor…'; return; }
    var b = sim.ag.binalar[sim.bina[i]], s = sim.durum[i], t = s === 3 ? sim.varis[i] : sim.t, h = sim.hedef[i], T = h >= 0 ? sim.ag.toplanma[h] : null, K = Gorunum3B.kalabalik();
    d.innerHTML = '<b>' + b.id + '</b> binasından çıkan kişi<br>' +
      (s === 3 ? (K && K.tasan[i] ? '<span class="m">' + esc(T.ad) + ' dolu, yer bulamadı</span>' : '<span class="u">' + esc(T.ad) + ' alanına ulaştı</span>')
        : s === 4 ? '<span class="m">Yolu kapalı, mahsur kaldı</span>' : sim.bilgili[i] ? '<span class="y">Yolu kapalıydı, yeni rotada</span>' : 'Toplanma alanına yürüyor') +
      '<br><small>Evden çıkış ' + sure(sim.tepki[i]) + (s === 3 ? ' · varış ' : ' · şu an ') + sure(t) + ' · ' + sayi(sim.yurunen[i]) + ' m</small>';
  }

  // Resmin ve kâğıdın üstüne yazılan başlık ve durum
  function kunye() {
    return { baslik: (proje.ad || '') + (proje.senaryoAdi ? ' — ' + proje.senaryoAdi : ''), bilgi: sim ? (tatbikatMi() ? 'Tatbikat başladıktan ' : 'Depremden ') + sure(sim.t) + ' dk sonra · ' + sayi(sim.ulasan) + ' / ' + sayi(sim.N) + ' kişi toplanma alanında · koşu tohumu ' + sim.tohum : 'Simülasyon başlamadan önceki durum' };
  }
  // 3B görüntüyü künyesiyle birlikte resim dosyası olarak indirir
  function resimKaydet() {
    var k = kunye();
    Gorunum3B.resim(k.baslik, k.bilgi, function (blob) {
      if (!blob) { bildir('Resim oluşturulamadı.', true); return; }
      Veri.dosyaIndir(Veri.dosyaAdi(proje, '_3b' + (sim ? '_' + Math.round(sim.t) + 'sn' : '') + '.png'), blob, 'image/png');
      bildir('Resim indirildi.');
    });
  }

  function canliGuncelle() {
    var d = $('canliOzet');
    function k(deger, ad, sinif) { return '<div class="k ' + (sinif || '') + '"><b>' + deger + '</b><span>' + ad + '</span></div>'; }
    if (!sim) {
      oynatGuncelle(0);
      d.innerHTML = '<div class="k tam"><span>▶ Başlat\'a basın. Kişiler binalardan çıkıp en yakın toplanma alanına yürür.</span></div>';
      Grafik.cizgi($('canliGrafik'), []);
      return;
    }
    var bek = 0, yol = 0;
    for (var i = 0; i < sim.N; i++) {
      var s = sim.durum[i];
      if (s === 0) bek++; else if (s === 1 || s === 2) yol++;
    }
    oynatGuncelle(yol);
    Rehber.olay('canli');
    if (aktifSekme !== 'sim' && !sim.bitti) return;       // açık olmayan sekme için hesap yapma
    var oz = sim.ozet();
    var h = k(sure(sim.t), 'geçen süre (dk:sn)') +
      k(sayi(sim.ulasan) + ' <small>(' + yuzde(sim.N ? sim.ulasan / sim.N : 1) + ')</small>', 'toplanma alanına ulaşan') +
      k(sayi(yol), 'yolda') +
      k(sayi(bek), 'binada hazırlanıyor (tepki süresi)') +
      k(sayi(sim.mahsur), 'mahsur (yolu kapalı)', sim.mahsur ? 'kotu' : '') +
      k(sayi(oz.yikikBina) + ' <small>(' + sayi(sim.enkazAlti) + ' kişi)</small>', 'göçen (çok ağır hasarlı) bina', oz.yikikBina ? 'kotu' : '') +
      k(sayi(oz.agirBina), 'ağır hasarlı, ayakta kalan bina') +
      k(sayi(sim.kapananSokak), 'enkazla kapanan sokak kesimi', sim.kapananSokak ? 'kotu' : '');
    if (sim.bitti) {
      h += k(dk(oz.T50) + ' / ' + dk(oz.T90) + ' dk', 'T50 / T90 (%50 / %90 tahliye süresi)', 'tam');
      var asim = [];
      sim.ag.toplanma.forEach(function (t, j) { if (sim.toplanmaGelen[j] > t.kapasite) asim.push(t.id + ' ' + t.ad); });
      if (asim.length) h += k('Kapasite aşıldı', asim.join(', '), 'kotu tam');
      if (oz.yetisemeyen > 0) h += k(sayi(oz.yetisemeyen), 'süre bitiminde hâlâ yolda (en uzun süreyi artırın)', 'kotu tam');
    }
    d.innerHTML = h;
    Grafik.cizgi($('canliGrafik'), [{ ad: 'Tahliye edilen (%)', renk: '#c2410c', veri: sim.egri }]);
  }

  // --------------------------------------------------- tekrarlı deney

  function deneyBaslat() {
    if (!hazirMi() || deney) return;
    simSifirla(); canliGuncelle();
    agHazirla();
    if (!ag.toplamNufus) { bildir('Senaryoda nüfus 0 görünüyor (gece senaryosunda konut yoksa ya da kullanım türleri yanlışsa).', true); return; }
    var P = proje.parametreler, N = P.tekrar, bas = performance.now();
    $('btnDeney').disabled = true;
    $('btnDeneyIptal').hidden = false;
    document.querySelector('.ilerleme').hidden = false;
    $('ilerlemeCubuk').style.width = '0%';
    $('ilerlemeYazi').textContent = 'Hazırlanıyor…';
    deney = Model.tekrarliDeney(ag, N, P.tohum, function (oran, biten) {
      $('ilerlemeCubuk').style.width = (100 * oran).toFixed(1) + '%';
      var kosu = biten === undefined ? Math.round(oran * (N + 1)) : biten;
      $('ilerlemeYazi').textContent = kosu <= 1 ? 'Hasarsız referans koşu tamam' : (kosu - 1) + ' / ' + N + ' koşu';
      $('oyYazi').textContent = N + (tatbikatMi() ? ' tatbikat' : ' deprem') + ' deneniyor: ' + Math.max(0, kosu - 1) + ' / ' + N;
      $('oyYolda').style.width = (100 * oran).toFixed(1) + '%';
      Rehber.olay('deneyIlerle', oran, kosu);
    }, function (s) {
      s.tarih = new Date().toISOString();
      s.sureSn = (performance.now() - bas) / 1000;
      s.senaryo = proje.senaryoAdi || 'Adsız senaryo';
      s.parametreler = Veri.kopya(proje.parametreler);
      s.ibbAtanan = proje.binalar.filter(function (b) { return b.ibb; }).length;
      s.ibb = proje.ibb ? Veri.kopya(proje.ibb) : null;
      sonuc = s;
      deneyBitti();
      Cizim.sonucAyarla(s);
      Cizim.sonucRenkleri();
      sonucCiz(); canliGuncelle();
      Rehber.olay('deneyBitti', s);
      if (!Rehber.rehberli()) bildir('Deney tamamlandı: ' + N + ' koşu, ' + sayi(s.sureSn, 1) + ' sn.');
    });
    $('btnBaslat').disabled = true;
    Rehber.olay('deneyBasladi');
  }
  function deneyIptal() {
    if (!deney) return;
    deney.iptal(); deneyBitti(); canliGuncelle();
    Rehber.olay('deneyIptal');
    bildir('Deneme durduruldu.');
  }

  function deneyBitti() {
    deney = null;
    $('btnDeney').disabled = false; $('btnBaslat').disabled = false;
    $('btnDeneyIptal').hidden = true;
    document.querySelector('.ilerleme').hidden = true;
  }

  // ---------------------------------------------------------------- sonuçlar

  var GOSTERGELER = [
    ['Toplam nüfus', 'toplamNufus', 'kisi'],
    ['Göçen (çok ağır hasarlı) bina', 'yikikBina', 'adet'],
    ['Ağır hasarlı (ayakta kalan) bina', 'agirBina', 'adet'],
    ['Göçen binalardaki kişi*', 'enkazAlti', 'kisi'],
    ['Tahliye edilebilir kişi', 'tahliyeEdilebilir', 'kisi'],
    ['Toplanma alanına ulaşan', 'ulasan', 'kisi'],
    ['15 dk içinde ulaşanlar (%)**', 'ulasan15', 'yuzde'],
    ['Mahsur kalan (yolu kapalı)', 'mahsur', 'kisi'],
    ['Süre sonunda hâlâ yolda', 'yetisemeyen', 'kisi'],
    ['T50 – %50 tahliye süresi', 'T50', 'dk'],
    ['T90 – %90 tahliye süresi', 'T90', 'dk'],
    ['Ortalama ulaşma süresi', 'ortSure', 'dk'],
    ['Ortalama yürüme mesafesi', 'ortYol', 'm'],
    ['Enkazla kapanan sokak kesimi', 'kapananSokak', 'adet'],
    ['En yüksek yoğunluk (kişi/m²)', 'maxYog', 'yog']
  ];
  function gDeger(v, birim) {
    if (v === null || v === undefined || !isFinite(v)) return '–';
    if (birim === 'dk') return dk(v);
    if (birim === 'yog') return sayi(v, 2);
    if (birim === 'yuzde') return '%' + sayi(v, 1);
    if (birim === 'adet' || birim === 'kisi' || birim === 'm') return sayi(v, v < 10 && v % 1 ? 1 : 0);
    return sayi(v, 1);
  }

  function sonucCiz() {
    var d = $('sonucIcerik');
    if (!sonuc) {
      d.innerHTML = '<div class="kutu"><p class="ipucu">Henüz deney yapılmadı (veya veriler/parametreler değiştiği için önceki sonuç silindi). "Deneyi başlat"a basın.</p></div>';
      return;
    }
    var S = sonuc.istatistik, R = sonuc.referans, h = '';

    if (sonuc.ibbAtanan) {
      h += '<div class="uyari"><b>İstatistik mod:</b> tek tek bina sonuçlarını yorumlamayın.' + Rehber.bilgi(sonuc.ibbAtanan + ' binanın yapım dönemi/kat sayısı İBB mahalle dağılımından rastgele atandı. Bina bazlı sonuçlar (bina haritası, "tahliyesi en zor binalar") yorumlanmamalı; mahalle düzeyindeki sonuçları kullanın.') + '</div>';
    }
    h += '<div class="kutu"><h3>Özet — ' + esc(sonuc.senaryo) + '</h3>' +
      '<p class="ipucu">' + sonuc.N + ' koşu · tohum ' + sonuc.tohum0 + '–' + (sonuc.tohum0 + sonuc.N) + ' · ' +
      new Date(sonuc.tarih).toLocaleString('tr-TR') + '</p>' +
      '<table><tr><th>Gösterge</th><th class="s">Ort. ± SS</th><th class="s">En az–en çok</th><th class="s">Hasarsız</th></tr>';
    GOSTERGELER.forEach(function (g) {
      var s = S[g[1]];
      var not = s.ulasilamayan ? '<br><small>' + s.ulasilamayan + ' koşuda ulaşılamadı</small>' : '';
      h += '<tr><td>' + g[0] + (g[2] === 'dk' ? ' (dk)' : '') + '</td>' +
        '<td class="s">' + gDeger(s.ort, g[2]) + (s.n > 1 ? ' ± ' + gDeger(s.ss, g[2]) : '') + not + '</td>' +
        '<td class="s">' + gDeger(s.min, g[2]) + '–' + gDeger(s.max, g[2]) + '</td>' +
        '<td class="s">' + gDeger(R[g[1]], g[2]) + '</td></tr>';
    });
    h += '</table><p class="ipucu">Tablo nasıl okunur?' + Rehber.bilgi('Ort. ± SS: koşuların ortalaması ve standart sapması.\nHasarsız: hiç bina yıkılmasaydı (yalnızca kalabalık etkisi) elde edilecek değer.\n* Göçen binalardaki kişiler tahliyeye katılamaz varsayılır; bu sayı arama-kurtarma ihtiyacını gösterir.\n** AFAD toplanma alanı ölçütlerinde en fazla 500 m / 15 dakika yürüme mesafesi önerilir.\nT50 / T90: tahliye edilebilir nüfusun %50\'sinin / %90\'ının ulaştığı süre.\nMahsur: çevresindeki bütün yollar kapandığı için hiçbir alana ulaşamayan kişi.') + '</p></div>';

    h += '<div class="kutu"><h3>Tahliye eğrisi</h3><canvas id="sonucGrafik" class="grafik"></canvas>' +
      '<p class="ipucu">Grafik nasıl okunur?' + Rehber.bilgi('Çizgi: koşuların ortalaması.\nGölge: koşuların %80\'inin düştüğü aralık.\nKesikli çizgi: hasarsız durum.') + '</p></div>';

    h += '<div class="kutu"><h3>Haritada göster</h3><div class="satir">' +
      '<button data-harita="sokak:kritik">Kritik sokaklar</button>' +
      '<button data-harita="sokak:kapanma">Kapanma olasılığı</button>' +
      '<button data-harita="sokak:yogunluk">Kalabalık</button>' +
      '<button data-harita="bina:sure">Bina tahliye süresi</button>' +
      '<button data-harita="bina:mahsur">Mahsur kalma</button></div>' +
      '<p class="ipucu">Haritada bir sokağa ya da binaya tıklayınca sonuçları görünür.</p></div>';

    var nK = proje.sokaklar.length, idx = [];
    for (var k = 0; k < nK; k++) idx.push(k);

    var kritik = idx.filter(function (k) { return sonuc.kenarBeklenenEtki[k] >= 0.5; })
      .sort(function (a, b) { return sonuc.kenarBeklenenEtki[b] - sonuc.kenarBeklenenEtki[a]; }).slice(0, 10);
    h += '<details class="kutu"><summary><h3>En kritik 10 sokak kesimi</h3><span>Kapanınca en çok kişinin yolunu değiştirenler</span></summary>' +
      '<p class="ipucu">Nasıl hesaplanır?' + Rehber.bilgi('Beklenen etkilenen kişi = kapanma olasılığı × hasarsız durumda o kesimden geçen kişi.') + '</p>';
    if (kritik.length) {
      h += '<table><tr><th>Kesim</th><th>Ad</th><th class="s">Kapanma</th><th class="s">Geçen kişi</th><th class="s">Beklenen etkilenen</th></tr>';
      kritik.forEach(function (k) {
        var s = proje.sokaklar[k];
        h += '<tr class="tikla" data-odak="sokak:' + s.id + '"><td>' + s.id + '</td><td>' + esc(s.ad || '–') + '</td><td class="s">' +
          yuzde(sonuc.kenarKapanma[k]) + '</td><td class="s">' + sayi(sonuc.kenarRefGecis[k]) + '</td><td class="s"><b>' +
          sayi(sonuc.kenarBeklenenEtki[k]) + '</b></td></tr>';
      });
      h += '</table>';
    } else h += '<p class="ipucu">Bu senaryoda kritik sokak bulunmadı.</p>';
    h += '</details>';

    var kalabalik = idx.filter(function (k) { return sonuc.kenarMaxYog[k] > 0.72; })
      .sort(function (a, b) { return sonuc.kenarMaxYog[b] - sonuc.kenarMaxYog[a]; }).slice(0, 10);
    h += '<details class="kutu"><summary><h3>En kalabalık 10 sokak kesimi</h3><span>İnsanların en çok sıkıştığı yerler</span></summary>' +
      '<p class="ipucu">Düzey ne demek?' + Rehber.bilgi('Hizmet düzeyi Fruin (1971) sınıflarıdır: A serbest … E sıkışık, F tıkanık.') + '</p>';
    if (kalabalik.length) {
      h += '<table><tr><th>Kesim</th><th>Ad</th><th class="s">Ort. en yüksek yoğ.</th><th class="s">Düzey</th><th class="s">&gt;2 kişi/m² süresi</th></tr>';
      kalabalik.forEach(function (k) {
        var s = proje.sokaklar[k];
        h += '<tr class="tikla" data-odak="sokak:' + s.id + '"><td>' + s.id + '</td><td>' + esc(s.ad || '–') + '</td><td class="s">' +
          sayi(sonuc.kenarMaxYog[k], 2) + '</td><td class="s">' + Cizim.losAd(sonuc.kenarMaxYog[k]) + '</td><td class="s">' +
          sayi(sonuc.kenarSikisik[k]) + ' sn</td></tr>';
      });
      h += '</table>';
    } else h += '<p class="ipucu">Hiçbir sokakta yoğunluk C düzeyini aşmadı.</p>';
    h += '</details>';

    var bIdx = [];
    proje.binalar.forEach(function (b, i) { if (isFinite(sonuc.binaOrtSure[i]) || sonuc.binaMahsurOlas[i] > 0) bIdx.push(i); });
    var gec = bIdx.slice().sort(function (a, b) {
      return (sonuc.binaMahsurOlas[b] - sonuc.binaMahsurOlas[a]) || ((sonuc.binaOrtSure[b] || 0) - (sonuc.binaOrtSure[a] || 0));
    }).slice(0, 10);
    h += '<details class="kutu"><summary><h3>Tahliyesi en zor 10 bina</h3><span>Mahsur kalma olasılığına ve süreye göre</span></summary>' +
      '<table><tr><th>Bina</th><th class="s">Kat</th><th class="s">Nüfus</th><th class="s">Mahsur olas.</th><th class="s">Ort. süre (dk)</th></tr>';
    gec.forEach(function (i) {
      var b = proje.binalar[i];
      h += '<tr class="tikla" data-odak="bina:' + b.id + '"><td>' + b.id + '</td><td class="s">' + (b.kat || proje.parametreler.varsayilanKat) +
        '</td><td class="s">' + Veri.nufusHesapla(b, proje.parametreler) + '</td><td class="s">' + yuzde(sonuc.binaMahsurOlas[i]) +
        '</td><td class="s">' + dk(sonuc.binaOrtSure[i]) + '</td></tr>';
    });
    h += '</table></details>';

    h += '<details class="kutu"><summary><h3>Toplanma alanları</h3><span>Kaç kişi geliyor, kaç kişi sığıyor?</span></summary><table><tr><th>Alan</th><th class="s">Kapasite</th><th class="s">Ort. gelen</th><th class="s">Doluluk</th></tr>';
    proje.toplanma.forEach(function (t, i) {
      var kap = Math.floor(t.alan / proje.parametreler.kisiBasiAlan), gelen = sonuc.toplanmaGelen[i];
      h += '<tr class="tikla" data-odak="toplanma:' + t.id + '"><td>' + t.id + ' ' + esc(t.ad) + '</td><td class="s">' + sayi(kap) +
        '</td><td class="s">' + sayi(gelen) + '</td><td class="s"' + (gelen > kap ? ' style="color:#b91c1c;font-weight:700"' : '') + '>' +
        (kap ? yuzde(gelen / kap) : '–') + '</td></tr>';
    });
    h += '</table></details>';

    h += '<div class="kutu"><h3>Kaydet ve karşılaştır</h3>' +
      '<label>Karşılaştırmadaki adı <input type="text" id="karsAd" value="' + esc(sonuc.senaryo) + '"></label>' +
      '<div class="satir"><button id="btnKarsEkle" class="ana">Karşılaştırmaya ekle</button></div>' +
      '<h4>Excel için dışa aktar (CSV)</h4><div class="satir">' +
      '<button data-csv="ozet">Özet + parametreler</button><button data-csv="kosular">Tüm koşular</button>' +
      '<button data-csv="egri">Tahliye eğrisi</button><button data-csv="sokaklar">Sokak sonuçları</button>' +
      '<button data-csv="binalar">Bina sonuçları</button><button data-csv="toplanma">Toplanma alanları</button></div></div>';

    d.innerHTML = h;

    var oe = sonuc.ortEgri;
    Grafik.cizgi($('sonucGrafik'), [
      { ad: 'Ortalama', renk: '#c2410c', veri: oe.ort, alt: oe.alt, ust: oe.ust },
      { ad: 'Hasarsız', renk: '#1d4ed8', veri: R.egri, kesikli: true }
    ]);
    d.querySelectorAll('[data-harita]').forEach(function (b) {
      b.onclick = function () { var p = b.dataset.harita.split(':'); Cizim.sonucGoster(p[0], p[1]); };
    });
    d.querySelectorAll('[data-odak]').forEach(function (r) {
      r.onclick = function () { var p = r.dataset.odak.split(':'); sec(p[0], p[1]); Cizim.odakla(p[0], p[1]); };
    });
    d.querySelectorAll('[data-csv]').forEach(function (b) { b.onclick = function () { sonucCSV(b.dataset.csv); }; });
    $('btnKarsEkle').onclick = karsEkle;
  }

  // Adım adım ekranda tıklanan nesnenin kısa bilgisi. Binalar için yıkılma olasılığı bilerek yazılmaz
  function bilgiBalonu(tur, id, latlng, yer) {
    var o = bul(tur, id), P = proje.parametreler, i = liste(tur).indexOf(o), h;
    if (!o) return;
    if (tur === 'bina') {
      h = '<b>Bina ' + o.id + '</b><br>' + (o.kat || P.varsayilanKat) + ' kat · ' + (P.zaman === 'gece' ? 'gece ' : 'gündüz ') + (Veri.nufusHesapla(o, P) ? 'yaklaşık ' + sayi(Veri.nufusHesapla(o, P)) + ' kişi' : Veri.okulAyri(proje) && o.kullanim === 'okul' ? 'kendi toplanma alanında kalır' : 'boş') +
        (sonuc && isFinite(sonuc.binaOrtSure[i]) ? '<br>Toplanma alanına ortalama ' + dk(sonuc.binaOrtSure[i]) + ' dakikada ulaşılıyor' : '') + (proje.sentetik ? '<br>' + Cizer.riskYazisi(o, P) : '');
    } else if (tur === 'sokak') {
      h = '<b>' + esc(o.ad || 'Adsız sokak') + '</b> ' + o.id + '<br>Yürünebilen genişlik: ' + sayi(o.genislik - (o.engel || 0), 1) + ' m' +
        (sonuc ? '<br>' + sonuc.N + ' depremin ' + Math.round(sonuc.kenarKapanma[i] * sonuc.N) + ' tanesinde kapandı' + (sonuc.kenarRefGecis[i] ? '<br>Normalde ' + sayi(sonuc.kenarRefGecis[i]) + ' kişi buradan geçiyor' : '') : '');
    } else {
      h = '<b>' + esc(o.ad) + '</b><br>' + sayi(o.alan) + ' m²' + (o.alanTahmini ? ' (tahmin)' : '') + ' · ' + sayi(Math.floor(o.alan / P.kisiBasiAlan)) + ' kişi sığar' +
        (sonuc ? '<br>Ortalama ' + sayi(sonuc.toplanmaGelen[i]) + ' kişi geliyor' : '');
    }
    h += '<br><button type="button" class="baglanti" data-duzenle="' + tur + ':' + o.id + '">Bilgileri gör, düzenle</button>';
    if (gorunum === '3b') Gorunum3B.balonAc(yer, h);
    else L.popup().setLatLng(latlng).setContent(h).openOn(Cizim.harita());
  }

  function sonucPopup(tur, id, latlng, yer) {
    var i, h;
    if (tur === 'sokak') {
      i = proje.sokaklar.findIndex(function (s) { return s.id === id; });
      var s = proje.sokaklar[i];
      h = '<b>' + s.id + ' ' + esc(s.ad || '') + '</b><br>Kullanılabilir genişlik: ' + sayi(s.genislik - (s.engel || 0), 1) + ' m' +
        '<br>Kapanma olasılığı: <b>' + yuzde(sonuc.kenarKapanma[i]) + '</b>' +
        '<br>Hasarsız durumda geçen: ' + sayi(sonuc.kenarRefGecis[i]) + ' kişi' +
        '<br>Beklenen etkilenen: <b>' + sayi(sonuc.kenarBeklenenEtki[i]) + ' kişi</b>' +
        '<br>Ort. en yüksek yoğunluk: ' + sayi(sonuc.kenarMaxYog[i], 2) + ' kişi/m² (' + Cizim.losAd(sonuc.kenarMaxYog[i]) + ')' +
        '<br>Sıkışıklık süresi: ' + sayi(sonuc.kenarSikisik[i]) + ' sn';
    } else {
      i = proje.binalar.findIndex(function (b) { return b.id === id; });
      var b = proje.binalar[i];
      h = '<b>Bina ' + b.id + '</b> · ' + (b.kat || proje.parametreler.varsayilanKat) + ' kat · ' + Veri.nufusHesapla(b, proje.parametreler) + ' kişi' +
        '<br>Ağır hasar olasılığı (model): ' + yuzde(Model.hasarOlasiligi(b, proje.parametreler), 1) +
        '<br>Deneyde yıkılma oranı: ' + yuzde(sonuc.binaYikikOlas[i]) +
        '<br>Ort. toplanma alanına ulaşma: <b>' + dk(sonuc.binaOrtSure[i]) + ' dk</b>' +
        '<br>Mahsur kalma olasılığı: <b>' + yuzde(sonuc.binaMahsurOlas[i]) + '</b>';
    }
    if (gorunum === '3b') Gorunum3B.balonAc(yer, h);
    else L.popup().setLatLng(latlng).setContent(h).openOn(Cizim.harita());
  }

  function sonucCSV(tur) {
    var S = sonuc, P = S.parametreler, satir = [], ad = Veri.dosyaAdi(proje, '_' + tur + '.csv'), T = Veri.sayiTR;
    if (tur === 'ozet') {
      satir.push(['senaryo', S.senaryo], ['tarih', S.tarih], ['kosu_sayisi', S.N], ['tohum_baslangic', S.tohum0],
                 ['ibb_dagilimindan_atanan_bina', S.ibbAtanan || 0],
                 ['ibb_mahalle', S.ibb ? S.ibb.ilce + ' / ' + S.ibb.mahalle : ''], []);
      satir.push(['gosterge', 'birim', 'ortalama', 'std_sapma', 'en_az', 'en_cok', 'gecerli_kosu', 'ulasilamayan_kosu', 'hasarsiz_referans']);
      GOSTERGELER.forEach(function (g) {
        var s = S.istatistik[g[1]], b = g[2] === 'dk' ? 'sn' : g[2];
        satir.push([g[0].replace('*', ''), b, T(s.ort, 2), T(s.ss, 2), T(s.min, 2), T(s.max, 2), s.n, s.ulasilamayan, T(S.referans[g[1]], 2)]);
      });
      satir.push([], ['parametre', 'deger']);
      Object.keys(P).forEach(function (k) { satir.push([k, T(P[k])]); });
    } else if (tur === 'kosular') {
      var alan = ['tohum', 'toplamNufus', 'yikikBina', 'agirBina', 'enkazAlti', 'tahliyeEdilebilir', 'ulasan', 'ulasan15', 'mahsur', 'yetisemeyen', 'T50', 'T90', 'T100', 'ortSure', 'ortYol', 'kapananSokak', 'maxYog', 'sure'];
      satir.push(['kosu'].concat(alan));
      satir.push(['hasarsiz'].concat(alan.map(function (a) { return T(S.referans[a], 2); })));
      S.kosular.forEach(function (k, i) { satir.push([i + 1].concat(alan.map(function (a) { return T(k[a], 2); }))); });
    } else if (tur === 'egri') {
      satir.push(['dakika', 'ortalama_yuzde', 'alt_yuzde_p10', 'ust_yuzde_p90', 'hasarsiz_yuzde']);
      var L2 = Math.max(S.ortEgri.ort.length, S.referans.egri.length);
      for (var i = 0; i < L2; i++) {
        var r = S.referans.egri;
        satir.push([T(i / 6, 2), T(S.ortEgri.ort[Math.min(i, S.ortEgri.ort.length - 1)], 2), T(S.ortEgri.alt[Math.min(i, S.ortEgri.alt.length - 1)], 2),
                    T(S.ortEgri.ust[Math.min(i, S.ortEgri.ust.length - 1)], 2), T(r[Math.min(i, r.length - 1)], 2)]);
      }
    } else if (tur === 'sokaklar') {
      satir.push(['sokak_id', 'ad', 'tip', 'genislik_m', 'engel_m', 'olculdu', 'yeni_gecis', 'kapanma_olasiligi', 'hasarsiz_gecen_kisi',
                  'beklenen_etkilenen_kisi', 'ort_en_yuksek_yogunluk', 'hizmet_duzeyi', 'ort_sikisiklik_sn', 'ort_gecen_kisi_depremde']);
      proje.sokaklar.forEach(function (s, k) {
        satir.push([s.id, s.ad || '', s.tip, T(s.genislik), T(s.engel || 0), s.olculdu ? 1 : 0, s.yeni ? 1 : 0, T(S.kenarKapanma[k], 3),
                    T(S.kenarRefGecis[k], 0), T(S.kenarBeklenenEtki[k], 1), T(S.kenarMaxYog[k], 3), Cizim.losAd(S.kenarMaxYog[k]),
                    T(S.kenarSikisik[k], 1), T(S.kenarGecis[k], 1)]);
      });
    } else if (tur === 'binalar') {
      satir.push(['bina_id', 'kat', 'yas_sinifi', 'kullanim', 'yumusak_kat', 'nufus', 'model_hasar_olasiligi', 'deneyde_yikilma_orani',
                  'ort_ulasma_suresi_dk', 'mahsur_olasiligi']);
      proje.binalar.forEach(function (b, i) {
        satir.push([b.id, b.kat || '', b.yasSinifi, b.kullanim, b.yumusakKat ? 1 : 0, Veri.nufusHesapla(b, P), T(Model.hasarOlasiligi(b, P), 3),
                    T(S.binaYikikOlas[i], 3), T(S.binaOrtSure[i] / 60, 2), T(S.binaMahsurOlas[i], 3)]);
      });
    } else if (tur === 'toplanma') {
      satir.push(['toplanma_id', 'ad', 'alan_m2', 'kapasite_kisi', 'ort_gelen_kisi', 'doluluk_yuzde']);
      proje.toplanma.forEach(function (t, i) {
        var kap = Math.floor(t.alan / P.kisiBasiAlan);
        satir.push([t.id, t.ad, t.alan, kap, T(S.toplanmaGelen[i], 1), T(kap ? 100 * S.toplanmaGelen[i] / kap : null, 1)]);
      });
    }
    Veri.csvIndir(ad, satir);
  }

  // ------------------------------------------------------------ karşılaştırma

  function karsKaydet() {
    try { localStorage.setItem(KARS_ANAHTAR, JSON.stringify(karsBellek)); } catch (e) { /* bellek doluysa yalnızca bu oturumda kalır */ }
  }

  function karsEkle() {
    var S = sonuc, I = S.istatistik;
    var kap = 0;
    proje.toplanma.forEach(function (t) { kap += Math.floor(t.alan / S.parametreler.kisiBasiAlan); });
    var e = {
      ad: $('karsAd').value || S.senaryo, tarih: S.tarih, proje: proje.ad, N: S.N,
      ist: {}, ref: { T50: S.referans.T50, T90: S.referans.T90 },
      egri: S.ortEgri.ort.map(function (v) { return Math.round(v * 10) / 10; }),
      param: S.parametreler,
      veri: {
        toplanma: proje.toplanma.length, kapasite: kap,
        yeniGecis: proje.sokaklar.filter(function (s) { return s.yeni; }).length,
        kapaliYol: proje.sokaklar.filter(function (s) { return s.kapali; }).length,
        engelToplam: Math.round(proje.sokaklar.reduce(function (t, s) { return t + (s.engel || 0); }, 0)),
        ibbAtanan: S.ibbAtanan || 0
      }
    };
    ['toplamNufus', 'tahliyeEdilebilir', 'enkazAlti', 'ulasan', 'ulasan15', 'mahsur', 'T50', 'T90', 'ortSure', 'kapananSokak', 'maxYog'].forEach(function (a) {
      e.ist[a] = { ort: I[a].ort, ss: I[a].ss, ulasilamayan: I[a].ulasilamayan };
    });
    karsBellek.push(e);
    karsKaydet();
    bildir('"' + e.ad + '" karşılaştırmaya eklendi.');
    sekmeAc('kars');
  }

  // Karşılaştırmada değişen ayar, ekrandaki adıyla yazılır
  var VERI_ADI = { toplanma: 'Toplanma alanı sayısı', kapasite: 'Toplam kapasite (kişi)', yeniGecis: 'Önerilen yeni geçiş', kapaliYol: 'Kapalı yol', engelToplam: 'Engel payı toplamı (m)',
    ibbAtanan: 'İBB dağılımından atanan bina', kalibrasyonHedefi: 'İBB ağır hasar oranı (%)' };
  function ayarFarki(k, eski, yeni) {
    var t = Veri.PARAM_TANIM.filter(function (x) { return x.ad === k; })[0];
    function yaz(v) {
      var s = t && t.secenekler && t.secenekler.filter(function (x) { return x[0] === v; })[0];
      return s ? s[1] : typeof v === 'number' ? v.toLocaleString('tr-TR', { maximumFractionDigits: 3 }) : v === null || v === undefined ? 'yok' : String(v);
    }
    return (VERI_ADI[k] || (t ? t.etiket : k)) + ': ' + yaz(eski) + ' → ' + yaz(yeni);
  }

  function karsCiz() {
    var d = $('karsIcerik'), l = karsBellek;
    if (!l.length) {
      d.innerHTML = '<div class="kutu"><h3>Senaryo karşılaştırması</h3><p class="ipucu">Sonuçlar sekmesinde bir deney yapıp "Karşılaştırmaya ekle"ye basın. ' +
        'Önerilen çözümleri (yeni geçiş, park yasağı, yeni toplanma alanı, rota eğitimi…) ayrı senaryolar olarak ekleyip mevcut durumla karşılaştırın.</p></div>';
      return;
    }
    var ilk = l[0];
    // Birinci senaryodan fark. tur: 'yuzde' oransal, 'puan' yüzde puanı, 'kisi' kişi sayısı. artisIyi: artış iyileşme mi?
    function fark(v, v0, tur, artisIyi) {
      if (v === null || v0 === null || !isFinite(v) || !isFinite(v0) || (tur === 'yuzde' && !v0)) return '';
      var f = tur === 'yuzde' ? 100 * (v - v0) / v0 : v - v0, y = sayi(Math.abs(f), 1);
      if (y === '0,0') return '<br><small>aynı</small>';
      return '<br><small style="color:' + ((f > 0) === !!artisIyi ? '#15803d' : '#b91c1c') + '">' + (f > 0 ? '+' : '−') + (tur === 'yuzde' ? '%' : '') + y + (tur === 'puan' ? ' puan' : '') + '</small>';
    }
    var h = '<div class="kutu"><h3>Senaryo karşılaştırması</h3><p class="ipucu">Küçük yazılar 1. senaryodan farktır: yeşil iyileşme, kırmızı kötüleşme.</p>' +
      '<table class="kars"><tr><th class="s">T50 (dk)</th><th class="s">T90 (dk)</th><th class="s">Ulaşan</th><th class="s">15 dk\'da ulaşan</th><th class="s">Mahsur kişi</th><th class="s">Kapanan sokak</th></tr>';
    l.forEach(function (e, i) {
      var I = e.ist, I0 = ilk.ist;
      function oran(x) { return x.tahliyeEdilebilir.ort ? 100 * x.ulasan.ort / x.tahliyeEdilebilir.ort : null; }
      function f(a, tur, artisIyi) { return i && I[a] && I0[a] ? fark(I[a].ort, I0[a].ort, tur, artisIyi) : ''; }
      h += '<tr class="ad"><td colspan="6"><button data-sil="' + i + '" title="Bu senaryoyu listeden sil">✕</button>' +
        '<i style="background:' + Grafik.RENKLER[i % 8] + '"></i><b>' + (i + 1) + '. ' + esc(e.ad) + '</b><br><small>' + esc(e.proje) + ' · ' + e.N + ' koşu' +
        (I.T90.ulasilamayan ? ' · ' + I.T90.ulasilamayan + ' koşuda %90\'a ulaşılamadı' : '') + '</small></td></tr>' +
        '<tr><td class="s">' + dk(I.T50.ort) + f('T50', 'yuzde') + '</td>' +
        '<td class="s">' + dk(I.T90.ort) + f('T90', 'yuzde') + '</td>' +
        '<td class="s">%' + sayi(oran(I), 1) + (i ? fark(oran(I), oran(I0), 'puan', true) : '') + '</td>' +
        '<td class="s">' + (I.ulasan15 ? '%' + sayi(I.ulasan15.ort, 1) : '–') + f('ulasan15', 'puan', true) + '</td>' +
        '<td class="s">' + sayi(I.mahsur.ort, 1) + f('mahsur', 'kisi') + '</td>' +
        '<td class="s">' + sayi(I.kapananSokak.ort, 1) + f('kapananSokak', 'kisi') + '</td></tr>';
    });
    h += '</table><canvas id="karsGrafik" class="grafik" style="height:240px"></canvas>';

    if (l.length > 1) h += '<h4>Ayarlarda ne değişti? (1. senaryoya göre)</h4>';
    h += '<ul style="padding-left:18px;margin:4px 0">';
    l.slice(1).forEach(function (e, j) {
      var f = [];
      Object.keys(e.param).forEach(function (k) { if (ilk.param[k] !== e.param[k]) f.push(ayarFarki(k, ilk.param[k], e.param[k])); });
      Object.keys(e.veri).forEach(function (k) { if (ilk.veri[k] !== e.veri[k]) f.push(ayarFarki(k, ilk.veri[k], e.veri[k])); });
      h += '<li><b>' + (j + 2) + '. ' + esc(e.ad) + '</b>' + (f.length ? '<br>' + f.map(esc).join('<br>') : ': ayar farkı yok') + '</li>';
    });
    h += '</ul><p class="ipucu">Her seferinde yalnızca bir şeyi değiştirin.' + Rehber.bilgi('Adil karşılaştırma için senaryolar arasında yalnızca test ettiğiniz değişkeni değiştirin; tohum ve koşu sayısını aynı tutun.') + '</p>' +
      '<div class="satir"><button id="btnKarsCSV">CSV indir</button><button id="btnKarsTemizle" class="tehlike">Tümünü temizle</button></div></div>';
    d.innerHTML = h;

    Grafik.cizgi($('karsGrafik'), l.map(function (e, i) { return { ad: String(i + 1), renk: Grafik.RENKLER[i % 8], veri: e.egri }; }));
    d.querySelectorAll('[data-sil]').forEach(function (b) {
      b.onclick = function () { karsBellek.splice(+b.dataset.sil, 1); karsKaydet(); karsCiz(); };
    });
    $('btnKarsTemizle').onclick = function () {
      if (!confirm('Tüm karşılaştırma kayıtları silinsin mi?')) return;
      karsBellek = []; karsKaydet(); karsCiz();
    };
    $('btnKarsCSV').onclick = function () {
      var T = Veri.sayiTR, s = [['no', 'senaryo', 'proje', 'kosu', 'T50_dk_ort', 'T50_dk_ss', 'T90_dk_ort', 'T90_dk_ss', 'T90_ulasilamayan_kosu',
        'ort_ulasma_dk', 'ulasan_ort', 'tahliye_edilebilir_ort', 'mahsur_ort', 'enkaz_alti_ort', 'kapanan_sokak_ort', 'hasarsiz_T50_dk', 'hasarsiz_T90_dk',
        'toplanma_sayisi', 'kapasite', 'yeni_gecis', 'kapali_yol']];
      l.forEach(function (e, i) {
        var I = e.ist;
        s.push([i + 1, e.ad, e.proje, e.N, T(I.T50.ort / 60, 2), T(I.T50.ss / 60, 2), T(I.T90.ort / 60, 2), T(I.T90.ss / 60, 2), I.T90.ulasilamayan,
                T(I.ortSure.ort / 60, 2), T(I.ulasan.ort, 1), T(I.tahliyeEdilebilir.ort, 1), T(I.mahsur.ort, 1), T(I.enkazAlti.ort, 1),
                T(I.kapananSokak.ort, 1), T(e.ref.T50 / 60, 2), T(e.ref.T90 / 60, 2), e.veri.toplanma, e.veri.kapasite, e.veri.yeniGecis, e.veri.kapaliYol]);
      });
      Veri.csvIndir('senaryo_karsilastirma.csv', s);
    };
  }

  return { baslat: baslat };
})();

window.addEventListener('DOMContentLoaded', Arayuz.baslat);
