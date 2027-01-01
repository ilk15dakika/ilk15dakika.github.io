/*
 * rehber.js — Adım adım akış, açılış kartı, ekran tanıtımı ve açıklama kutuları
 *
 * Akış: 1 Seç → 2 İzle → 3 Tekrarla → 4 Sonuç. Hesap yapmaz; arayuz.js'in verdiği
 * işlevleri (A) çağırır ve olup biteni Rehber.olay(...) ile öğrenir.
 * Bütün ayarlar "Ayrıntılı ayarlar" görünümündeki sekmelerde durur.
 */
var Rehber = (function () {
  var A = null, adim = 'sec', gorus = null;      // gorus: adımın yerine açılan ara ekran ('mahalle' | 'alan' | 'sekil' | 'cozum' | null)
  var sayac = null, kalan = 0, tekrarBas = 0, denemeler = [], sonDeneme = null;
  var SAYAC_SN = 6;

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function bilgi(metin) { return ' <button type="button" class="bilgi" aria-label="Açıklama" data-ipucu="' + esc(metin) + '">i</button>'; }
  function rehberli() { return document.body.classList.contains('rehberli'); }

  // ------------------------------------------------------------ adımlar

  function adimAc(a) { sayacDur(); gorus = null; adim = a; ciz(); }

  // Adım adım ekran ile ayrıntılı sekmeler arasında geçiş
  function ac(acik) {
    if (rehberli() === acik) return;
    document.body.classList.toggle('rehberli', acik);
    $('btnAyrinti').textContent = acik ? 'Ayrıntılı ayarlar' : 'Adım adım ekran';
    if (!acik) { sayacDur(); A.adaylariGoster(false); aramaDuzenle(); return; }
    A.sekmeKapandi();
    gorus = null;
    adim = A.deney() ? 'tekrar' : A.sim() ? 'izle' : A.sonuc() ? 'sonuc' : 'sec';
    ciz();
  }

  function adimlariCiz() {
    var s = { sec: 1, izle: 1, tekrar: 1, sonuc: 1 }, sira = Object.keys(s), simdi = sira.indexOf(adim);
    var ulasilir = { sec: !A.deney(), izle: !!A.sim(), tekrar: !!A.deney(), sonuc: !!A.sonuc() && !A.deney() };
    document.querySelectorAll('#adimlar button').forEach(function (b, i) {
      var ad = b.dataset.adim;
      b.classList.toggle('aktif', ad === adim);
      b.classList.toggle('gecti', i < simdi);
      b.disabled = ad !== adim && !ulasilir[ad];
      if (ad === adim) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
    });
  }

  function dugme(id, ad, ana) { return '<button type="button" data-is="' + id + '"' + (ana ? ' class="ana"' : '') + '>' + ad + '</button>'; }

  // Yer seçme ekranı açılıp kapandıkça haritayı ona uydurur
  function aramaDuzenle() {
    var ara = rehberli() && gorus === 'mahalle';
    if (ara && !aramaAcik) { aramaAcik = true; yerIniyor = false; yerSecilen = null; A.aramaKipi(true, yerDugmesi); A.cerceveBoyu(yerBoyu); }
    else if (!ara && aramaAcik) { aramaAcik = false; A.aramaKipi(false); }
    if (!ara && uceDon && gorus !== 'alan') { uceDon = false; A.gorunumSec('3b', true); }
  }

  var sonEkran = '';
  function ciz() {
    if (!A || !A.proje()) return;
    A.adaylariGoster(rehberli() && gorus === 'alan');
    aramaDuzenle();
    if (!rehberli()) return;
    adimlariCiz();
    document.body.classList.toggle('izleniyor', adim === 'izle' && !gorus && !!A.sim());
    var e = gorus === 'mahalle' ? mahalleEkrani() : gorus === 'alan' ? alanEkrani() : gorus === 'cozum' ? cozumEkrani() : gorus === 'sekil' ? sekilEkrani()
      : adim === 'sec' ? secEkrani() : adim === 'izle' ? izleEkrani() : adim === 'tekrar' ? tekrarEkrani() : sonucEkrani();
    // Aynı ekran yenileniyorsa kaydırma yeri ve klavye odağı korunur
    var ekran = gorus || adim, ic = $('rehberIcerik'), kay = ekran === 'sekil' && sonEkran === ekran ? ic.scrollTop : 0, f = kay || sonEkran === ekran ? document.activeElement : null;
    var odak = f && ic.contains(f) ? (f.dataset.surgu ? '[data-surgu="' + f.dataset.surgu + '"]' : f.dataset.sekil ? '[data-sekil="' + f.dataset.sekil + '"]' : '') : '';
    sonEkran = ekran;
    ic.innerHTML = e.icerik;
    $('rehberAlt').innerHTML = e.alt;
    ic.scrollTop = kay;
    if (odak && ic.querySelector(odak)) ic.querySelector(odak).focus({ preventScroll: true });
    if (gorus === 'mahalle') yerDugmesi();
    if (gorus) return;
    if (adim === 'izle') canli();
    if (adim === 'sonuc') sonucGrafigi();
  }

  // Tatbikat seçiliyken yazılardaki "deprem" sözcüğünün yerine geçer
  function olayAdi() { return A.tatbikat() ? 'tatbikat' : 'deprem'; }
  function tatbikatYazisi(P) {
    return 'Deprem olmaz: hiç bina yıkılmaz, bütün yollar açıktır. Yine de herkes toplanma alanına yürür.\nDepremli sonuçla farkı, yıkımın etkisini gösterir.\nVarsayım: insanlar binadan depremdeki kadar sürede (' + (P.cikisDagilimi === 'gercek' ? 'gerçek depremdeki gibi, 0–60' : A.sayi(P.tepkiMin / 60, P.tepkiMin % 60 ? 1 : 0) + '–' + A.sayi(P.tepkiMax / 60, P.tepkiMax % 60 ? 1 : 0)) + ' dakika) çıkar. Önceden duyurulan tatbikatta daha hızlı çıkabilirler.';
  }

  // ------------------------------------------------------------ 1. Seç

  function secenek(ad, deger, simdi, yazi, ipucu) {
    return '<button type="button" data-ayar="' + ad + ':' + deger + '"' + (deger === simdi ? ' class="aktif" aria-pressed="true"' : ' aria-pressed="false"') +
      (ipucu ? ' data-ipucu="' + esc(ipucu) + '"' : '') + '>' + yazi + '</button>';
  }

  // İndirilen mahallede neyin haritadan geldiği, neyin tahmin olduğu
  function denemeNotu(p) {
    if (!p.deneme) return '';
    var P = p.parametreler, b = p.binalar.length, s = p.sokaklar.filter(function (x) { return !x.yeni; });
    var kat = p.binalar.filter(function (x) { return !x.kat; }).length, gen = s.filter(function (x) { return !x.olculdu && x.genislikKaynak !== 'osm'; }).length;
    var yas = p.binalar.filter(function (x) { return !x.yasSinifi || x.yasSinifi === 'bilinmiyor'; }).length;
    return '<div class="uyari"><b>Yaklaşık deneme.</b> Burada sahada veri toplanmadı, birçok bilgi tahmin. Projenin sonuçları yalnızca okul çevresi içindir.' +
      '<details class="neye"><summary>Neye göre hesaplanıyor?</summary><ul>' +
      '<li><b>Yollar ve binalar:</b> OpenStreetMap haritası</li>' +
      '<li><b>Kat sayısı:</b> ' + (kat ? A.sayi(b) + ' binanın ' + A.sayi(kat) + ' tanesinde yazmıyor, ' + A.sayi(P.varsayilanKat) + ' kat sayıldı' : 'bütün binalarda var') + '</li>' +
      '<li><b>Sokak genişliği:</b> ' + (gen ? A.sayi(s.length) + ' sokak parçasının ' + A.sayi(gen) + ' tanesinde yazmıyor, sokağın türüne göre tahmin edildi' : 'bütün sokaklarda var') + '</li>' +
      '<li><b>Nüfus:</b> bina büyüklüğünden tahmin. Her ' + A.sayi(P.daireBasinaM2) + ' m² bir daire, her dairede ' + A.sayi(P.haneBuyuklugu, 2) + ' kişi (TÜİK Türkiye ortalaması)</li>' +
      (yas ? '<li><b>Hasar:</b> yaşı bilinmeyen binalarda İstanbul ortalaması (İBB, 7,5 büyüklüğünde deprem). Başka illerde gerçek oran farklıdır</li>' : '') +
      '<li><b>Toplanma alanı:</b> haritadaki parklar ya da senin eklediklerin. Resmî liste e-Devlet\'tedir</li></ul></details></div>';
  }

  function secEkrani() {
    var p = A.proje(), P = p.parametreler, o = Veri.ozet(p), tat = A.tatbikat(), h = '<h2>Depremi seç</h2>';
    if (!p.toplanma.length) {
      h += '<div class="uyari">Bu mahallede toplanma alanı yok. Önce haritaya bir toplanma alanı ekle.</div>';
      return { icerik: h + denemeNotu(p), alt: (p.adaylar && p.adaylar.length ? dugme('alanSec', 'Haritadaki parklardan seç', true) : '') + dugme('alanEkle', '+ Toplanma alanı ekle', !(p.adaylar && p.adaylar.length)) };
    }
    if (p.ornekAyar) h += '<p class="kisa">Örnek mahalle: ' + A.sayi(o.bina) + ' bina, ' + A.sayi(p.toplanma.length) + ' toplanma alanı. <button type="button" class="baglanti" data-is="sekil">Mahalleyi değiştir</button></p>';
    if (p.cizilen) h += '<p class="kisa">Çizdiğin mahalle: ' + A.sayi(o.bina) + ' bina, ' + A.sayi(p.toplanma.length) + ' park. <button type="button" class="baglanti" data-is="cizDuzenle">Çizimi değiştir</button></p>';
    h += denemeNotu(p);
    h += '<h3>Deprem ne kadar güçlü?</h3>';
    var d = p.hasarDuzeyleri || [];
    h += '<div class="secim-kart">';
    if (d.length) h += d.map(function (x, i) {
      var n = Math.max(1, Math.round(x.hedef / 100 * o.bina)), ad = x.ad.split(':')[0], agir = i > 0;
      return '<button type="button" data-duzeysec="' + i + '" aria-pressed="' + (x.hedef === P.kalibrasyonHedefi) + '"' + (x.hedef === P.kalibrasyonHedefi ? ' class="aktif"' : '') +
        ' data-ipucu="' + esc(x.ad + ' (%' + A.sayi(x.hedef, 2) + ')\n' + x.kaynak) + '">' +
        '<b>' + esc(ad) + '</b><span>' + (agir ? 'Beklenenden kötü: ' : 'Beklenen durum: ') + 'ortalama ' + n + ' bina ağır hasar alır</span></button>';
    }).join('');
    else {
      var t = 0, Q = tat ? Object.assign({}, P, { siddet: (p.depremAyari || Veri.VARSAYILAN_PARAM).siddet }) : P;
      p.binalar.forEach(function (b) { t += Model.hasarOlasiligi(b, Q); });
      h += '<button type="button" data-is="depremeDon" aria-pressed="' + !tat + '"' + (tat ? '' : ' class="aktif"') + ' data-ipucu="' + (p.sentetik ? 'İstanbul için 7,5 büyüklüğünde deprem tahmini (İBB, 2019). Binaların yaşına ve katına göre oran değişir.' : 'Bu mahalle için hazır bir deprem düzeyi yok; programın varsayılan hasar olasılıkları kullanılıyor.') + ' Değiştirmek için: Ayrıntılı ayarlar → Senaryo."><b>Deprem</b><span>Ortalama ' + A.sayi(t, 0) + ' bina ağır hasar alır</span></button>';
    }
    h += '<button type="button" data-is="tatbikat" aria-pressed="' + tat + '"' + (tat ? ' class="aktif"' : '') + ' data-ipucu="' + esc(tatbikatYazisi(P)) + '"><b>Tatbikat</b><span>Hiç bina yıkılmaz, bütün yollar açıktır</span></button></div>';
    h += '<h3>Saat kaç?</h3><div class="arac-grup">' +
      secenek('zaman', 'gece', P.zaman, 'Gece', 'Herkes evde kabul edilir. Okul ve işyerleri boştur.') +
      secenek('zaman', 'gunduz', P.zaman, 'Gündüz', 'Halkın %' + A.sayi(100 * P.gunduzEvdeOrani) + '\'ı evdedir, işyerleri doludur. Okuldakiler kendi okulunun toplanma alanında kalır.') + '</div>' +
      '<p class="kisa">Mahallede <b>' + A.sayi(o.nufus) + '</b> kişi, toplanma alanlarında <b>' + A.sayi(o.kapasite) + '</b> kişilik yer var.' + okulNotu(p) + (p.adaylar && p.adaylar.length ? ' <button type="button" class="baglanti" data-is="alanSec">Toplanma alanlarını değiştir</button>' : '') + '</p>';
    if (!tat) h += '<h3>İnsanlar kapanan yolları biliyor mu?</h3><div class="arac-grup">' +
      secenek('rotaBilgisi', 'kesfederek', P.rotaBilgisi, 'Bilmiyor', 'Alıştığı yoldan gider. Yolun kapalı olduğunu oraya varınca görür ve yön değiştirir.') +
      secenek('rotaBilgisi', 'tam', P.rotaBilgisi, 'Biliyor', 'Baştan açık olan yolu seçer. Halkın önceden bilgilendirildiği ideal durum.') + '</div>';
    if (A.hasarsiz()) h += '<div class="uyari">Hasarsız koşu açık: izleyeceğin depremde hiç bina yıkılmaz. ' + dugme('hasarsizKapat', 'Kapat') + '</div>';
    h += '<button type="button" class="baglanti" data-is="senaryo">Diğer değişkenler</button>';
    return { icerik: h, alt: '<p class="kisa">Önce 1 ' + olayAdi() + ' izlenir, sonra ' + A.sayi(P.tekrar) + ' ' + olayAdi() + ' denenir.</p>' + dugme('basla', '▶ Simülasyonu başlat', true) };
  }

  // Gündüz okuldakiler parklara yürümez: sayılara neden girmedikleri açıkça yazılır
  function okulNotu(p) {
    return Veri.okulAyri(p) ? ' Okuldakiler hesaba katılmaz, kendi okulunun toplanma alanında toplanır.' : '';
  }

  // ------------------------------------------------------------ 2. İzle

  function izleEkrani() {
    var s = A.sim();
    if (s && s.bitti) return bittiEkrani(s);
    var uc = document.body.classList.contains('uc-acik'), R = uc ? Olay3B.RENK : { yuruyor: '#1d4ed8', rota: '#ea580c' };
    function var_(d) { return Array.prototype.some.call(d, Boolean); }
    function r(renk, ad) { return '<li><span class="nokta" style="background:' + renk + '"></span>' + ad + '</li>'; }
    var h = '<h2>' + (A.tatbikat() ? 'Tatbikatı' : 'Depremi') + ' izle</h2><p class="kisa" id="rhDurum"></p><div class="ozet-izgara" id="rhCanli"></div>' +
      '<h3>Renkler</h3><ul class="isaretler">' + r(R.yuruyor, 'Toplanma alanına yürüyor') + (A.tatbikat() ? '' : r(R.rota, 'Yolu kapalıydı, yön değiştirdi')) +
      (uc ? r(R.ulasti, 'Toplanma alanına ulaştı') + r(R.sigmadi, 'Ulaştı ama alana sığmadı') + (A.tatbikat() ? '' : r(R.mahsur, 'Bütün yolları kapalı, mahsur')) : '') +
      (A.tatbikat() ? '' : '<li><span class="carpi">✕</span>Enkazla kapanan yol</li>') + (s && var_(s.hasar.yikik) ? r('#8a5a3c', 'Göçen bina ve enkazı') : '') + (s && var_(s.hasar.agir) ? r('#f08c1c', 'Ağır hasarlı, ayakta bina') : '') +
      '<li><span class="cizgi los"></span>Sokakta kalabalık (az → çok)</li></ul>';
    if (uc) h += '<p class="kisa">Tekerlekle yaklaş. Alttaki <b>Kişi izle</b> bir kişiyi evinden toplanma alanına kadar takip eder.</p>';
    return { icerik: h, alt: dugme('tekrarla', 'İzlemeyi atla, ' + A.sayi(A.proje().parametreler.tekrar) + (A.tatbikat() ? ' tatbikata geç' : ' depreme geç')) };
  }

  function kutu(deger, ad, sinif, ipucu) {
    return '<div class="k ' + (sinif || '') + '"' + (ipucu ? ' data-ipucu="' + esc(ipucu) + '"' : '') + '><b>' + deger + '</b><span>' + ad + (ipucu ? ' <i class="bilgi">i</i>' : '') + '</span></div>';
  }

  // Canlı sayılar: ekran yeniden kurulmaz, yalnızca değerler değişir
  function canli() {
    var s = A.sim(), d = $('rhCanli');
    if (!d || !s || adim !== 'izle' || gorus) return;
    var yol = 0;
    for (var i = 0; i < s.N; i++) if (s.durum[i] === 1 || s.durum[i] === 2) yol++;
    d.innerHTML = kutu(A.sayi(s.ulasan), 'ulaştı', 'iyi') + kutu(A.sayi(yol), 'yolda') +
      kutu(A.sayi(s.mahsur), 'mahsur', s.mahsur ? 'kotu' : '') + kutu(A.sayi(s.kapananSokak), 'kapanan sokak', s.kapananSokak ? 'kotu' : '');
    $('rhDurum').textContent = !A.calisiyor() ? 'Duraklatıldı. Alttaki Devam et ile sürdür.'
      : s.t < A.proje().parametreler.tepkiMin ? (A.tatbikat() ? 'Tatbikat başladı' : 'Deprem oldu') + '. İnsanlar binalardan çıkmaya hazırlanıyor.'
      : s.t <= 900 ? 'İnsanlar en yakın toplanma alanına yürüyor.' : 'İlk 15 dakika doldu. Son kişiler yürüyor.';
  }

  function bittiEkrani(s) {
    var tat = A.tatbikat(), oz = s.ozet(), n = A.sayi(A.proje().parametreler.tekrar);
    var h = '<h2>' + (tat ? 'Tatbikat' : 'Deprem') + ' bitti</h2><div class="buyuk"><b>' + yuzdeYaz(oz.ulasan15) + '</b><span>ilk 15 dakikada toplanma alanına ulaştı</span></div>' +
      '<div class="ozet-izgara">' + kutu(A.sayi(oz.yikikBina), 'göçen bina', oz.yikikBina ? 'kotu' : '') + kutu(A.sayi(s.kapananSokak), 'kapanan sokak', s.kapananSokak ? 'kotu' : '') +
      kutu(A.sayi(s.mahsur), 'mahsur kişi', s.mahsur ? 'kotu' : '') + kutu(A.dk(oz.T90) + ' dk', 'her 10 kişiden 9\'unun ulaştığı süre') + '</div>' +
      '<div class="siradaki">' + (tat ? '<b>Bu yalnızca bir tatbikattı.</b> Her tatbikatta insanların binadan çıkış süresi değişir. Gerçekçi sonuç için ' : '<b>Bu yalnızca bir depremdi.</b> Her depremde başka binalar hasar görür. Gerçekçi sonuç için ') + n + ' ' + olayAdi() + ' denenir ve ortalaması alınır.' +
      (sayac ? '<div class="ilerleme"><div class="geri-sayim" style="animation-duration:' + SAYAC_SN + 's"></div><span id="rhSayac"></span></div>' : '') + '</div>';
    return { icerik: h, alt: dugme('tekrarla', sayac ? 'Şimdi başlat' : n + (tat ? ' tatbikatı dene' : ' depremi dene'), true) + dugme('baska', 'Başka bir ' + olayAdi() + ' izle') + (sayac ? dugme('bekle', 'Bekle') : '') };
  }

  function sayacBaslat() {
    sayacDur();
    kalan = SAYAC_SN;
    sayac = setInterval(function () {
      if (document.hidden || turAcik() || !$('kart').hidden) return;
      if (--kalan <= 0) { sayacDur(); A.deneyBaslat(); return; }
      sayacYaz();
    }, 1000);
  }
  function sayacYaz() { var e = $('rhSayac'); if (e) e.textContent = A.sayi(A.proje().parametreler.tekrar) + ' ' + olayAdi() + ' ' + kalan + ' saniye sonra başlıyor'; }
  function sayacDur() { if (sayac) clearInterval(sayac); sayac = null; }

  // ------------------------------------------------------------ 3. Tekrarla

  function tekrarEkrani() {
    var n = A.sayi(A.proje().parametreler.tekrar);
    return { icerik: '<h2>' + n + ' ' + olayAdi() + ' deneniyor</h2><p class="kisa">' + (A.tatbikat() ? 'Her denemede insanların binadan çıkış süresi değişir.' : 'Her denemede başka binalar hasar görür.') + ' Sonunda hepsinin ortalaması gösterilir.' +
        bilgi('Bu yönteme Monte Carlo (tekrarlı deney) denir. Önce hiç bina yıkılmayan bir referans koşu yapılır, sonra her deneme farklı bir rastgelelik tohumuyla çalışır. Sonuçlar ortalama ± standart sapma olarak verilir.') +
        '</p><div class="buyuk"><b id="rhSay">0</b><span>/ ' + n + ' ' + olayAdi() + '</span></div><div class="ilerleme"><div class="dolu" id="rhCubuk"></div></div><p class="kisa" id="rhKalan"></p>',
      alt: dugme('iptal', 'İptal') };
  }
  function ilerle(oran, kosu) {
    if ($('rhCubuk')) $('rhCubuk').style.width = (100 * oran).toFixed(1) + '%';
    if ($('rhSay')) $('rhSay').textContent = Math.max(0, kosu - 1);
    var gecen = (performance.now() - tekrarBas) / 1000, kal = Math.ceil(gecen * (1 - oran) / oran / 5) * 5;
    if ($('rhKalan') && gecen > 3) $('rhKalan').textContent = oran >= 1 ? '' : 'Yaklaşık ' + (kal < 90 ? kal + ' saniye' : Math.round(kal / 60) + ' dakika') + ' kaldı';
  }

  // ------------------------------------------------------------ 4. Sonuç

  // Yuvarlama %100 gibi göstermesin: 99,96 → %99,9
  function yuzdeYaz(v) { return v === null || !isFinite(v) ? '–' : '%' + A.sayi(v < 100 && v > 99.9 ? 99.9 : v, v === 100 ? 0 : 1); }

  function denemeAdi(p) {
    return (p.senaryoAdi ? p.senaryoAdi.split(':')[0] : 'Deneme') + ' · ' + (p.parametreler.zaman === 'gece' ? 'gece' : 'gündüz') + (A.tatbikat() ? '' : ' · yolları ' + (p.parametreler.rotaBilgisi === 'tam' ? 'biliyor' : 'bilmiyor'));
  }
  function denemeEkle(S) {
    var I = S.istatistik, p = A.proje();
    sonDeneme = { ad: denemeAdi(p), proje: p.ad, u15: I.ulasan15.ort, T90: I.T90.ort, mahsur: I.mahsur.ort, kapasite: Veri.ozet(p).kapasite, gecis: p.sokaklar.filter(function (s) { return s.yeni; }).length,
      sekil: p.ornekAyar ? ' · ' + A.sayi(p.binalar.length) + ' bina, ' + A.sayi(Veri.ozet(p).nufus) + ' kişi, ' + p.toplanma.length + ' alan (' + { kare: 'kare', uzun: 'uzun', daire: 'yuvarlak' }[p.ornekAyar.parkSekil] + ')' + sekilFarki(p.ornekAyar) : '' };
    denemeler.push(sonDeneme);
    if (denemeler.length > 8) denemeler.shift();
  }

  // Toplanma alanlarına gelen kişi ve kapasite: sonuç ekranı ile karnede aynı sayılar kullanılır
  function parkDurumu() {
    var S = A.sonuc(), p = A.proje(), d = { gelen: 0, yer: 0, tasan: 0 };
    d.liste = p.toplanma.map(function (t, i) {
      var kap = Math.floor(t.alan / p.parametreler.kisiBasiAlan), g = S.toplanmaGelen[i], dolu = g > kap;
      d.yer += kap; d.gelen += g; if (dolu) d.tasan++;
      return { t: t, kap: kap, g: g, dolu: dolu, yazi: A.sayi(g) + ' kişi geldi, ' + (t.alanTahmini ? 'yaklaşık ' : '') + A.sayi(kap) + ' kişilik' };
    });
    d.cevap = d.gelen > d.yer ? '<b class="m">Hayır.</b> ' + A.sayi(d.gelen) + ' kişi geliyor, ' + A.sayi(d.yer) + ' kişilik yer var.'
      : d.tasan ? '<b class="m">Kısmen.</b> Toplam yer yetiyor ama ' + d.tasan + ' alan taşıyor.' : '<b class="u">Evet.</b> Gelen herkese yer var.';
    return d;
  }
  function onbesOrani(p, v) { return p.deneme ? '≈ %' + A.sayi(v > 99 && v < 100 ? 99 : v) : yuzdeYaz(v); }
  function ortYaz(x) { return A.sayi(x.ort, x.ort && x.ort < 10 ? 1 : 0); }

  function sonucEkrani() {
    var S = A.sonuc(), p = A.proje(), I = S.istatistik, pd = parkDurumu();
    var parklar = pd.liste.map(function (x) {
      var t = x.t, kap = x.kap, g = x.g, dolu = x.dolu;
      return '<button type="button" class="park" data-git="toplanma:' + esc(t.id) + '"><span>' + esc(t.ad) + '</span><small' + (dolu ? ' class="m"' : '') + '>' + x.yazi + '</small>' +
        '<div class="oy-cubuk"><i style="width:' + Math.min(100, kap ? 100 * g / kap : 100) + '%;background:' + (dolu ? '#dc2626' : '#22a35a') + '"></i></div></button>';
    }).join('');
    var h = '<h2>Sonuç: ' + A.sayi(S.N) + (A.tatbikat() ? ' tatbikatın' : ' depremin') + ' ortalaması</h2><p class="kisa">' + esc(denemeAdi(p)) + '<br><button type="button" class="baglanti" data-is="karne">Karneyi aç</button></p>' +
      denemeNotu(p) + (p.sentetik ? '<div class="uyari"><b>' + (p.cizilen ? 'Çizdiğin' : 'Örnek') + ' mahalle gerçek bir yer değildir.</b> Bu sonuç, seçtiğin ayarların etkisini gösterir.</div>' : '') + '<div class="buyuk" data-ipucu="Binasından çıkabilen kişilerin yüzdesidir. Göçen binalardaki kişiler bu orana girmez. 15 dakika, AFAD\'ın toplanma alanı ölçütündeki en uzun yürüme süresidir."><b>' + onbesOrani(p, I.ulasan15.ort) + '</b><span>ilk 15 dakikada toplanma alanına ulaştı <i class="bilgi">i</i></span></div>' +
      (Veri.okulAyri(p) ? '<p class="kisa">' + okulNotu(p).trim() + '</p>' : '') +
      (A.tatbikat() ? '' : '<p class="kisa">Göçen binalardaki kişiler (ortalama ' + A.sayi(I.enkazAlti.ort, I.enkazAlti.ort && I.enkazAlti.ort < 10 ? 1 : 0) + ') hesaptan düşüldü. Binasından çıkabilen herkes yürür.' +
        bilgi('Göçen bina oranı İBB\'nin deprem kayıp tahmininden gelir. Göçen binadaki herkes yürüyemez kabul edilir.\nVarsayım: ayakta kalan binalardaki herkes toplanma alanına gider. Gerçekte evde kalan ya da kurtarmaya katılan olur; bu yüzden toplanma alanlarının doluluğu en kalabalık durumu gösterir.') + '</p>') +
      '<div class="ozet-izgara">' +
      kutu(A.dk(I.T50.ort) + ' dk', 'halkın yarısı ulaştı', '', 'T50: tahliye edilebilir nüfusun %50\'sinin toplanma alanına ulaştığı süre.\nOrtalama ± standart sapma: ' + A.dk(I.T50.ort) + ' ± ' + A.dk(I.T50.ss) + ' dk') +
      kutu(A.dk(I.T90.ort) + ' dk', '10 kişiden 9\'u ulaştı', '', 'T90: tahliye edilebilir nüfusun %90\'ının toplanma alanına ulaştığı süre.\nOrtalama ± standart sapma: ' + A.dk(I.T90.ort) + ' ± ' + A.dk(I.T90.ss) + ' dk' + (I.T90.ulasilamayan ? '\n' + I.T90.ulasilamayan + ' denemede %90\'a ulaşılamadı.' : '')) +
      kutu(A.sayi(I.mahsur.ort, I.mahsur.ort && I.mahsur.ort < 10 ? 1 : 0), 'mahsur kişi', I.mahsur.ort >= 1 ? 'kotu' : '', 'Çevresindeki bütün yollar enkazla kapandığı için hiçbir toplanma alanına ulaşamayan kişi.\nEn az–en çok: ' + A.sayi(I.mahsur.min) + '–' + A.sayi(I.mahsur.max)) +
      kutu(A.sayi(I.kapananSokak.ort, I.kapananSokak.ort && I.kapananSokak.ort < 10 ? 1 : 0), 'kapanan sokak', I.kapananSokak.ort >= 1 ? 'kotu' : '', 'Enkazla kapanan sokak kesimi sayısı (deprem başına ortalama).\nEn az–en çok: ' + A.sayi(I.kapananSokak.min) + '–' + A.sayi(I.kapananSokak.max)) + '</div>';
    h += '<h3>Toplanma alanları yetiyor mu?</h3><p class="kisa">' + pd.cevap + '</p>' + parklar;

    var kritik = p.sokaklar.map(function (s, k) { return k; }).filter(function (k) { return S.kenarBeklenenEtki[k] >= 0.5; })
      .sort(function (a, b) { return S.kenarBeklenenEtki[b] - S.kenarBeklenenEtki[a]; }).slice(0, 3);
    if (!A.tatbikat()) {
    h += '<h3>Kapanırsa en çok kişiyi etkileyen sokaklar' + bilgi('Beklenen etkilenen kişi = kapanma olasılığı × hasarsız durumda o sokaktan geçen kişi sayısı. Haritada kırmızıya yaklaşan sokaklar bunlardır.') + '</h3>';
    h += kritik.length ? '<ol class="kritik">' + kritik.map(function (k) {
      var s = p.sokaklar[k];
      return '<li><button type="button" data-git="sokak:' + esc(s.id) + '"><span>' + esc(s.ad || 'Adsız sokak') + ' <small>' + esc(s.id) + '</small></span><b>' + A.sayi(S.kenarBeklenenEtki[k]) + ' kişi</b></button></li>';
    }).join('') + '</ol>' : '<p class="kisa">Bu depremde öne çıkan bir sokak yok.</p>';
    }

    var ayni = denemeler.filter(function (d) { return d.proje === p.ad; });
    if (ayni.length > 1) {
      h += '<h3>Denemelerin' + bilgi('Program açık kaldığı sürece bu mahallede yaptığın denemeler. Kalıcı ve ayrıntılı karşılaştırma: Tablolar ve indirme → Karşılaştırmaya ekle.') + '</h3>' +
        '<table class="denemeler"><tr><th>Deneme</th><th class="s">15 dk</th><th class="s">10 kişiden 9\'u</th><th class="s">Mahsur</th></tr>' + ayni.map(function (d) {
          var ek = d.sekil + (d.gecis ? ' · ' + d.gecis + ' yeni geçiş' : '') + (d.kapasite !== ayni[0].kapasite ? ' · ' + A.sayi(d.kapasite) + ' kişilik yer' : '');
          return '<tr' + (d === sonDeneme ? ' class="son"' : '') + '><td>' + esc(d.ad + ek) + '</td><td class="s">' + yuzdeYaz(d.u15) + '</td><td class="s">' + A.dk(d.T90) + ' dk</td><td class="s">' + A.sayi(d.mahsur, d.mahsur && d.mahsur < 10 ? 1 : 0) + '</td></tr>';
        }).join('') + '</table>';
    }
    h += '<h3>Kaç dakikada ne kadarı ulaştı?</h3><canvas id="rhGrafik" class="grafik"></canvas>' +
      '<button type="button" class="baglanti" data-is="tablolar">Bütün tablolar, Excel dosyaları ve karşılaştırma</button>';
    h += '<h3 id="rhSirada">Başka ne deneyebilirsin?</h3><div class="secim-kart">' +
      isKart('cozum', 'Çözüm dene', 'Yeni toplanma alanı ya da yaya geçişi ekle') +
      (p.ornekAyar ? isKart('sekil', 'Örnek mahalleyi değiştir', 'Bina, nüfus ya da parkı değiştir, sonucu öncekiyle karşılaştır') : '') +
      (p.cizilen ? isKart('cizDuzenle', 'Çizimi değiştir', 'Yol, bina ya da park ekle, sonucu öncekiyle karşılaştır') : '') +
      (p.sentetik || p.deneme ? isKart('okul', 'Okul çevresine dön', 'Asıl çalışma alanımız') : '') +
      (p.sentetik ? '' : isKart('ornek', 'Örnek mahalleyi şekillendir', 'Binaları, nüfusu ve parkları sen belirle')) +
      isKart('mahalle', 'Başka bir mahallede dene', 'Haritadan gerçek bir yer seç (yaklaşık sonuç)') + '</div>';
    return { icerik: h, alt: '<button type="button" class="ana ince" data-is="degistir" data-ipucu="Değişkenleri değiştir, simülasyonu yeniden başlat">↺ Tekrar oyna</button><button type="button" class="ince" data-is="sirada">Başka ne var?</button>' };
  }

  // Sonuç karnesi: 100 deneme bitince ekranın ortasında açılır, en önemli sonuçları özetler
  function karneAc() {
    var S = A.sonuc(), p = A.proje(), k = $('kart');
    if (!S || turAcik()) return;
    var I = S.istatistik, tat = A.tatbikat(), v = I.ulasan15.ort, d = parkDurumu(), cevre = 2 * Math.PI * 52, EN_COK = 4;
    var liste = d.liste.slice().sort(function (a, b) { return (b.g - b.kap) - (a.g - a.kap); }), kalan = liste.length - EN_COK;
    var kutular = kutu(A.dk(I.T90.ort) + ' dk', '10 kişiden 9\'u bu sürede ulaştı') +
      (tat ? kutu(A.dk(I.T50.ort) + ' dk', 'halkın yarısı bu sürede ulaştı')
        : kutu(ortYaz(I.mahsur), 'mahsur kişi', I.mahsur.ort >= 1 ? 'kotu' : '') + kutu(ortYaz(I.kapananSokak), 'kapanan sokak', I.kapananSokak.ort >= 1 ? 'kotu' : ''));
    var notlar = (p.sentetik ? '<b>' + (p.cizilen ? 'Çizdiğin' : 'Örnek') + ' mahalle gerçek bir yer değildir.</b> ' : p.deneme ? '<b>Yaklaşık sonuç:</b> burada saha verisi yok. ' : '') +
      (tat ? '' : 'Göçen binalardaki kişiler (ortalama ' + ortYaz(I.enkazAlti) + ') bu orana girmez.') + okulNotu(p);
    k.innerHTML = '<div class="kart-ic karne" role="dialog" aria-modal="true" aria-labelledby="karneBaslik">' +
      '<div class="karne-ust"><div><small>Sonuç karnesi</small><h1 id="karneBaslik">' + A.sayi(S.N) + (tat ? ' tatbikatın' : ' depremin') + ' ortalaması</h1><span>' + esc(p.ad || '') + ' · ' + esc(denemeAdi(p)) + '</span></div>' +
      '<button type="button" class="karne-x" data-kart="karne" aria-label="Karneyi kapat">✕</button></div>' +
      '<div class="karne-ic"><div class="karne-ana"><div class="karne-oran"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="52"/><circle class="d" cx="60" cy="60" r="52" stroke-dasharray="' + (cevre * Math.max(0, Math.min(100, v || 0)) / 100).toFixed(1) + ' ' + cevre.toFixed(1) + '"/></svg><b>' + onbesOrani(p, v) + '</b></div>' +
      '<div class="karne-yan"><p class="karne-soz"><b>İlk 15 dakikada</b> toplanma alanına ulaşanların, binasından çıkabilenler içindeki oranı.</p><div class="ozet-izgara">' + kutular + '</div></div></div>' +
      (notlar.trim() ? '<p class="kisa">' + notlar.trim() + '</p>' : '') +
      '<h2>Toplanma alanları yetiyor mu?</h2><p class="kisa">' + d.cevap + '</p><ul class="karne-park">' + liste.slice(0, EN_COK).map(function (x) {
        var tum = Math.max(x.g, x.kap) || 1;
        return '<li><div><b>' + esc(x.t.ad) + '</b><i class="' + (x.dolu ? 'm">Taşıyor' : 'u">Yetiyor') + '</i></div><small>' + x.yazi + '</small><div class="oy-cubuk"><i style="width:' + 100 * Math.min(x.g, x.kap) / tum + '%;background:#22a35a"></i>' + (x.dolu ? '<i style="width:' + 100 * (x.g - x.kap) / tum + '%;background:#dc2626"></i>' : '') + '</div></li>';
      }).join('') + '</ul>' + (kalan > 0 ? '<p class="kisa">ve ' + kalan + ' alan daha</p>' : '') +
      '<div class="karne-alt"><p>Daha detaylı sonuçlar için <span class="genis">sağ taraftaki</span><span class="dar">alttaki</span> menüyü kullanın.</p><button type="button" class="ana" data-kart="karne">Kapat</button></div></div></div>';
    A.panelGoster(true);
    k.hidden = false; k.scrollTop = 0;
    k.querySelector('button.ana').focus({ preventScroll: true });
  }
  function karneAcik() { return !$('kart').hidden && !!$('kart').querySelector('.karne'); }
  function karneKapat() {
    kartKapat();
    var b = document.querySelector('#rehberIcerik [data-is="karne"]');
    if (rehberli() && b) b.focus({ preventScroll: true });
  }
  function isKart(is, ad, yazi) { return '<button type="button" data-is="' + is + '"><b>' + ad + '</b><span>' + yazi + '</span></button>'; }
  function sonucGrafigi() {
    var S = A.sonuc(), oe = S && S.ortEgri;
    if (!oe || !$('rhGrafik')) return;
    // Eğri düzleşince gerisi boş görünür: herkes erken ulaştıysa ilk 20 dakika çizilir
    var son = oe.ort.length - 1, k = son > 120 && oe.ort[son] - oe.ort[120] < 0.5 ? 121 : son + 1;
    function kes(v) { return v.slice(0, k); }
    Grafik.cizgi($('rhGrafik'), [{ ad: 'Ortalama', renk: '#c2410c', veri: kes(oe.ort), alt: kes(oe.alt), ust: kes(oe.ust) }].concat(A.tatbikat() ? [] : [{ ad: 'Hiç yıkım olmasaydı', renk: '#1d4ed8', veri: kes(S.referans.egri), kesikli: true }]));
  }

  // ------------------------------------------------------------ ara ekranlar

  // Başka mahallede denemenin üç adımı, ekranın üstünde
  function adimSatiri(n) {
    return '<ol class="mini-adim">' + ['Yeri seç', 'Toplanma alanını seç', 'Depremi başlat'].map(function (a, k) { return '<li' + (k + 1 === n ? ' class="aktif" aria-current="step"' : k + 1 < n ? ' class="gecti"' : '') + '>' + a + '</li>'; }).join('') + '</ol>';
  }

  var yerBoyu = 500, yerSecilen = null, yerIniyor = false, yerUygun = 0, aramaAcik = false, uceDon = false;
  function mahalleEkrani() {
    return { icerik: '<h2>Başka bir mahallede dene</h2>' + adimSatiri(1) +
        '<p class="kisa">Gerçek bir yerin haritası gelir, deprem orada denenir.</p>' +
        '<form id="yerAra" class="yer-ara"><input type="search" id="yerMetin" placeholder="Mahalle, ilçe ya da il yaz" aria-label="Yer adı" autocomplete="off" maxlength="80"><button type="submit">Ara</button></form><div id="yerSonuc" class="secim-kart" aria-live="polite"></div>' +
        '<p class="kisa">Ya da haritayı sürükle, istediğin yere tıkla. <b>Turuncu çerçevenin içi denenir.</b></p>' +
        '<h3>Çerçevenin büyüklüğü</h3><div class="arac-grup">' + [300, 500, 800].map(function (m) {
          return '<button type="button" data-boy="' + m + '" aria-pressed="' + (m === yerBoyu) + '"' + (m === yerBoyu ? ' class="aktif"' : '') + '>' + m + ' m</button>';
        }).join('') + '</div><p class="kisa">Okul çevresi de 500 m × 500 m. Büyük alanda hesap uzun sürer.</p>' +
        '<div class="uyari"><b>Sonuç yaklaşıktır.</b> Orada saha verimiz yok. Kat sayısı, sokak genişliği ve nüfusun çoğu tahmin edilir.</div>' +
        '<details class="neye"><summary>Harita gelmiyor mu?</summary><p class="kisa">openstreetmap.org\'da alanı seçip "Dışa aktar" ile .osm dosyasını indir. Sonra Mahalle → Dosyadan aç ile yükle.</p></details>',
      alt: '<p class="kisa" id="yerDurum" role="status"></p>' + dugme('indir', '', true) + dugme('vazgec', 'Vazgeç') };
  }
  function yerDugmesi(uygun) {
    if (uygun !== undefined) yerUygun = uygun;
    var b = document.querySelector('#rehberAlt [data-is="indir"]');
    if (!b) return;
    b.textContent = yerIniyor ? 'Harita geliyor…' : yerUygun === 1 ? 'Çerçeveye yaklaş' : 'Bu alanı getir';
    b.disabled = yerIniyor || !yerUygun;
    if (!yerIniyor && !$('yerDurum').classList.contains('hata')) $('yerDurum').textContent = yerUygun ? '' : 'Önce yerin adını ara ya da haritada tıklayarak yaklaş.';
  }
  function yerYaz(m, hata) { var d = $('yerDurum'); if (d) { d.textContent = m || ''; d.classList.toggle('hata', !!hata); } }
  function yerBul() {
    var m = $('yerMetin').value.trim(), d = $('yerSonuc');
    if (m.length < 2) return;
    d.innerHTML = '<p class="kisa">Aranıyor…</p>';
    Veri.yerAra(m).then(function (l) {
      if (!d.isConnected) return;
      d.innerHTML = l.length ? '' : '<p class="kisa">Bulunamadı. İlçe ya da il adını da ekle (ör. Caferağa Kadıköy).</p>';
      l.forEach(function (y) {
        var b = document.createElement('button');
        b.type = 'button'; b.innerHTML = '<b>' + esc(y.ad) + '</b><span>' + esc(y.yer) + '</span>';
        b.onclick = function () {
          yerSecilen = y; yerYaz(''); A.yereGit(y.lat, y.lng);
          d.querySelectorAll('button').forEach(function (x) { x.classList.toggle('aktif', x === b); });
        };
        d.appendChild(b);
      });
    }, function () { if (d.isConnected) d.innerHTML = '<p class="kisa">Arama şu an çalışmıyor. Haritada kaydırarak bulabilirsin.</p>'; });
  }
  function yerIndir() {
    if (yerIniyor) return;
    yerYaz('');
    if (yerUygun !== 2) { A.cerceveyeYaklas(); return; }
    var c = A.cerceve(), y = yerSecilen, icinde = y && y.lat > c.g && y.lat < c.k && y.lng > c.b && y.lng < c.d;
    yerIniyor = true; yerDugmesi();
    A.osmIndir(icinde ? y.ad : '', function (m) { yerYaz(m); }, function (h) { yerIniyor = false; yerYaz(h, true); yerDugmesi(); });
  }

  // ------------------------------------------------------------ örnek mahalleyi şekillendirme

  var sekilAyrinti = false;
  function sekilSecenek(ad, l) {
    var v = A.proje().ornekAyar[ad];
    return '<div class="arac-grup">' + l.map(function (x) {
      return '<button type="button" data-sekil="' + ad + ':' + x[0] + '" aria-pressed="' + (x[0] === v) + '"' + (x[0] === v ? ' class="aktif"' : '') + (x[2] ? ' data-ipucu="' + esc(x[2]) + '"' : '') + '>' + x[1] + '</button>';
    }).join('') + '</div>';
  }
  function surgu(ad, baslik, birim, v, s) {
    return '<label class="surgu"><span>' + baslik + '</span><b>' + A.sayi(v) + ' ' + birim + '</b><input type="range" data-surgu="' + ad + '" data-birim="' + birim + '" min="' + s[0] + '" max="' + s[1] + '" step="' + s[2] + '" value="' + v + '"></label>';
  }
  // Konutlardaki daire sayısı ve gece nüfusu
  function ornekNufus() {
    var p = A.proje(), P = Object.assign({}, p.parametreler, { zaman: 'gece' }), T = Object.assign({}, P, { haneBuyuklugu: 100 }), n = 0, d = 0;
    p.binalar.forEach(function (b) { n += Veri.nufusHesapla(b, P); if (b.kullanim === 'konut') d += Veri.nufusHesapla(b, T) / 100; });
    return { kisi: n, daire: Math.round(d) };
  }
  function payYaz(l, adlar) { return l.map(function (v, i) { return '%' + Math.round(100 * v) + ' ' + adlar[i]; }).join(', '); }
  function sekilEkrani() {
    var p = A.proje(), P = p.parametreler, a = p.ornekAyar, S = Veri.ORNEK_SINIR, o = Veri.ozet(p), N = ornekNufus(), pay = Veri.ornekPaylari();
    var Y = ['1980 öncesi', '1980–2000', '2000 sonrası'], K = ['1–4 kat', '5–8 kat', '9 ve üstü kat'];
    function g(l) { return A.sayi(l[0], l[0] % 1 ? 1 : 0) + '–' + A.sayi(l[1], l[1] % 1 ? 1 : 0) + ' m'; }
    var h = '<h2>Örnek mahalleyi şekillendir</h2><p class="kisa">Gerçek bir yer değildir. Bir ayarı değiştir, mahalle hemen yenilenir. <button type="button" class="baglanti" data-is="cizDuzenle">Yolları ve binaları kendin çiz</button></p>' +
      surgu('bina', 'Bina sayısı', 'bina', a.bina, S.bina) +
      surgu('nufus', 'Nüfus (gece)', 'kişi', N.kisi, [Math.ceil(N.daire * S.hane[0]), Math.floor(N.daire * S.hane[1]), 1]) +
      '<p class="kisa surgu-alt">Her dairede ortalama ' + A.sayi(P.haneBuyuklugu, 1) + ' kişi. Türkiye ortalaması 3,1.' + bilgi('Nüfusun en azı ve en çoğu gerçek değerlere bağlıdır: hane büyüklüğü illerde 2,49 (Tunceli) ile 4,84 (Şırnak) kişi arasında değişir (TÜİK, 2025). Daha kalabalık bir mahalle için bina sayısını ya da katları artır.') + '</p>' +
      '<h3>Toplanma alanı</h3>' + sekilSecenek('parkSayi', [[1, '1 tane'], [2, '2 tane'], [3, '3 tane']]) +
      surgu('parkAlan', a.parkSayi > 1 ? 'Her birinin büyüklüğü' : 'Büyüklüğü', 'm²', a.parkAlan, S.parkAlan) +
      sekilSecenek('parkSekil', [['kare', 'Kare'], ['uzun', 'Uzun', 'Aynı büyüklükte ama dar ve uzun. Kapıları, kenarının baktığı sokaklardadır.'], ['daire', 'Yuvarlak']]) +
      '<h3>Saat kaç?</h3><div class="arac-grup">' + secenek('zaman', 'gece', P.zaman, 'Gece', 'Herkes evde kabul edilir. Okul boştur.') + secenek('zaman', 'gunduz', P.zaman, 'Gündüz', 'Halkın %40\'ı evdedir. Okuldakiler kendi okulunun toplanma alanında kalır.') + '</div>' +
      '<details class="ayrintili" id="sekilAyrinti"' + (sekilAyrinti ? ' open' : '') + '><summary>Daha ayrıntılı ayarlar</summary>' +
      '<h3>Binaların yaşı' + bilgi('Paylar İBB\'nin mahalle bina sayılarından (2017) hesaplanır.\nEski: yeni binası en az olan mahalleler. ' + payYaz(pay.yas.eski, Y) + '.\nİstanbul: ' + payYaz(pay.yas.ist, Y) + '.\nYeni: yeni binası en çok olan mahalleler. ' + payYaz(pay.yas.yeni, Y) + '.') + '</h3>' +
      sekilSecenek('yas', [['eski', 'Eski'], ['ist', 'İstanbul gibi'], ['yeni', 'Yeni']]) +
      '<h3>Kat sayısı' + bilgi('Paylar İBB\'nin mahalle bina sayılarından (2017) hesaplanır. Kat artınca nüfus da artar.\nAlçak: ' + payYaz(pay.kat.alcak, K) + '.\nİstanbul: ' + payYaz(pay.kat.ist, K) + '.\nYüksek: ' + payYaz(pay.kat.yuksek, K) + '.') + '</h3>' +
      sekilSecenek('kat', [['alcak', 'Alçak'], ['ist', 'İstanbul gibi'], ['yuksek', 'Yüksek']]) +
      '<h3>Toplanma alanının yeri</h3>' + sekilSecenek('parkYer', [['orta', 'İçeride'], ['kenar', 'Köşede']]) +
      '<h3>Sokaklar' + bilgi('Genişlikler varsayımdır. Dar: ' + g(Veri.ORNEK_SOKAK.dar) + ', orta: ' + g(Veri.ORNEK_SOKAK.orta) + ', geniş: ' + g(Veri.ORNEK_SOKAK.genis) + '. İki ana cadde 10 ve 14 m kalır. Okul çevresindeki sokakların çoğu 7 m\'dir.') + '</h3>' +
      sekilSecenek('sokak', [['dar', 'Dar'], ['orta', 'Orta'], ['genis', 'Geniş']]) +
      '<h3>Sokakta park etmiş araç' + bilgi('Varsa ara sokakların hepsinde 2 m yer kaplar.') + '</h3>' + sekilSecenek('arac', [['yok', 'Yok'], ['var', 'Var']]) + '</details>' +
      '<details class="neye"><summary>Neye göre hesaplanıyor?</summary><ul>' +
      '<li><b>Hesap:</b> okul çevresiyle aynı program ve aynı kurallar</li>' +
      '<li><b>Deprem:</b> İstanbul için 7,5 büyüklüğünde deprem tahmini (İBB, 2019). İstanbul gibi bir mahallede binaların %4,1\'i ağır hasar alır; eski ve yüksek binalarda oran artar</li>' +
      '<li><b>Bina yaşı ve kat:</b> İBB bina sayıları (2017)</li><li><b>Nüfus:</b> TÜİK hane büyüklüğü (2025)</li>' +
      '<li><b>Zemini açık bina:</b> her 10 konuttan 6\'sı, okul çevresinde sahada gördüğümüz oran</li>' +
      '<li><b>Sokak düzeni, sokak genişliği ve parkların yeri:</b> varsayım</li></ul></details>';
    return { icerik: h, alt: '<p class="kisa">' + A.sayi(o.nufus) + ' kişi' + (Veri.okulAyri(p) ? ' (okuldakiler hariç)' : '') + ', toplanma alanlarında ' + A.sayi(o.kapasite) + ' kişilik yer. ' + (o.kapasite >= o.nufus ? '<b class="u">Yer yetiyor.</b>' : '<b class="m">' + A.sayi(o.nufus - o.kapasite) + ' kişiye yer yok.</b>') + ' Ölçüt: kişi başına ' + A.sayi(P.kisiBasiAlan, 1) + ' m².</p>' +
      (o.nufus > 15000 ? '<p class="kisa">Çok kalabalık: 100 deneme 1–2 dakika sürebilir.</p>' : '') +
      dugme('sekilTamam', 'Devam: depremi seç', true) + dugme('sekilSifirla', 'Başlangıç ayarları') };
  }
  // Denemeler tablosunda, başlangıçtan farklı seçilen ayrıntılar
  function sekilFarki(a) {
    var B = Veri.ORNEK_AYAR, AD = { yas: { eski: 'eski binalar', yeni: 'yeni binalar' }, kat: { alcak: 'alçak binalar', yuksek: 'yüksek binalar' }, sokak: { dar: 'dar sokak', genis: 'geniş sokak' }, parkYer: { kenar: 'alan köşede' }, arac: { 'var': 'park etmiş araç var' } };
    return (a.parkAlan !== B.parkAlan ? ', ' + A.sayi(a.parkAlan) + ' m²' : '') + Object.keys(AD).map(function (k) { return AD[k][a[k]] ? ', ' + AD[k][a[k]] : ''; }).join('');
  }
  function sekilUygula(ad, v) {
    var a = Object.assign({}, A.proje().ornekAyar), hane = 0;
    if (ad === 'nufus') { var s = Veri.ORNEK_SINIR.hane; hane = Math.max(s[0], Math.min(s[1], v / ornekNufus().daire)); } else a[ad] = v;
    if (!A.ornekUygula(a, hane)) ciz();
  }
  function sekilAc() { if (!A || !A.proje().ornekAyar) return; ac(true); A.panelGoster(true); gorus = 'sekil'; ciz(); }

  // İndirilen mahallede toplanma alanı seçimi: haritadaki parklar önerilir
  function alanEkrani() {
    var p = A.proje(), P = p.parametreler, o = Veri.ozet(p), n = p.toplanma.length;
    return { icerik: '<h2>Toplanma alanını seç</h2>' + adimSatiri(2) + '<div class="uyari"><b>Bunlar haritadaki parklardır, resmî liste değildir.</b> Resmî toplanma alanlarına e-Devlet\'teki "Acil Toplanma Alanı Sorgulama"dan bakılır.</div>' +
        '<p class="kisa">Listeden ya da haritadan (turuncu) bir veya daha çok yer seç.</p><div class="secim-kart aday">' +
        p.adaylar.map(function (a, i) {
          var s = A.adaySecili(i);
          return '<button type="button" data-aday="' + i + '" aria-pressed="' + s + '"' + (s ? ' class="aktif"' : '') + '><b>' + (s ? '✓ ' : '') + esc(a.ad) + '</b><span>' + (a.ad.indexOf('Adsız') ? esc(a.tur) + ' · ' : '') + 'yaklaşık ' + A.sayi(a.alan) + ' m², ' + A.sayi(Math.floor(a.alan / P.kisiBasiAlan)) + ' kişilik</span></button>';
        }).join('') + '</div><p class="kisa">Büyüklük haritadaki sınırdan hesaplandı. Ağaçlar ve yapılar düşülmedi; gerçekte daha az kişi sığar.</p>',
      alt: '<p class="kisa">Mahallede ' + A.sayi(o.nufus) + ' kişi, seçilen yerlerde ' + A.sayi(o.kapasite) + ' kişilik yer var.</p>' + (n ? dugme('alanTamam', 'Devam', true) : '') + (p.adaylar.length > 1 && !p.adaylar.every(function (x, i) { return A.adaySecili(i); }) ? dugme('alanHepsi', 'Hepsini seç') : '') + dugme('alanEkle', 'Listede yok, ben ekleyeyim') };
  }
  function cozumEkrani() {
    return { icerik: '<h2>Çözüm dene</h2><p class="kisa">Birini ekle, sonra simülasyonu yeniden başlat ve sonucu öncekiyle karşılaştır.</p><div class="secim-kart">' +
        isKart('alanEkle', '+ Toplanma alanı', 'Haritada alanın girişine tıkla, sonra büyüklüğünü yaz') +
        isKart('gecisEkle', '+ Yeni yaya geçişi', 'Önce bir kavşağa, sonra bağlanacak kavşağa tıkla') + '</div><p class="siradaki" id="rhArac" hidden></p>',
      alt: dugme('vazgec', 'Geri') };
  }
  function mahalleKur() { sayacDur(); ac(true); A.simDurdur(); if (A.gorunum() === '3b') uceDon = true; A.panelGoster(true); A.gorunumSec('2b', true); gorus = 'mahalle'; ciz(); }

  // ------------------------------------------------------------ düğmeler

  var ISLER = {
    basla: function () { A.simSifirla(); A.simBaslat(); },
    cizDuzenle: function () { sayacDur(); A.cizerAc(true); },
    tekrarla: function () { sayacDur(); A.deneyBaslat(); },
    bekle: function () { sayacDur(); ciz(); },
    baska: function () { sayacDur(); A.baskaDeprem(); },
    iptal: function () { A.deneyIptal(); },
    degistir: function () { adimAc('sec'); },
    sirada: function () { $('rhSirada').scrollIntoView({ block: 'start', behavior: 'smooth' }); },
    senaryo: function () { A.sekmeAc('senaryo'); },
    tablolar: function () { A.sekmeAc('sonuc'); },
    hasarsizKapat: function () { A.hasarsizKapat(); ciz(); },
    tatbikat: function () { A.tatbikatSec(); },
    depremeDon: function () { A.depremeDon(); },
    cozum: function () { gorus = 'cozum'; ciz(); },
    alanSec: function () { gorus = 'alan'; ciz(); },
    alanTamam: function () { gorus = null; ciz(); },
    alanEkle: function () { if (gorus === 'alan') gorus = null; aracYaz('toplanma'); },
    gecisEkle: function () { aracYaz('baglanti'); },
    okul: function () { A.okulAc(); },
    ornek: function () { A.ornekAc(); },
    mahalle: mahalleKur,
    indir: yerIndir,
    karne: karneAc,
    sekil: sekilAc,
    sekilTamam: function () { gorus = null; ciz(); },
    sekilSifirla: function () { A.ornekUygula({}, Veri.VARSAYILAN_PARAM.haneBuyuklugu); },
    alanHepsi: function () { A.proje().adaylar.forEach(function (x, i) { if (!A.adaySecili(i)) A.adaySec(i); }); },
    vazgec: function () { A.aracSec('sec'); gorus = null; ciz(); }
  };
  function aracYaz(a) {
    A.aracSec(a);
    if (!$('rhArac')) { gorus = 'cozum'; ciz(); }
    $('rhArac').hidden = false;
    aracMetni();
  }
  function aracMetni() { if ($('rhArac')) $('rhArac').textContent = $('aracIpucu').textContent; }

  function tikla(e) {
    var b = e.target.closest('button');
    if (!b || b.disabled) return;
    var d = b.dataset, p;
    if (d.is) ISLER[d.is]();
    else if (d.sekil) { p = d.sekil.split(':'); var v = p[0] === 'parkSayi' ? +p[1] : p[1]; if (A.proje().ornekAyar[p[0]] !== v) sekilUygula(p[0], v); }
    else if (d.boy) { yerBoyu = +d.boy; b.parentNode.querySelectorAll('button').forEach(function (x) { x.classList.toggle('aktif', x === b); x.setAttribute('aria-pressed', x === b); }); A.cerceveBoyu(yerBoyu); }
    else if (d.aday !== undefined) { var y = $('rehberIcerik').scrollTop; A.adaySec(+d.aday); $('rehberIcerik').scrollTop = y; }
    else if (d.duzeysec !== undefined) A.duzeySec(+d.duzeysec);
    else if (d.ayar) { p = d.ayar.split(':'); if (A.proje().parametreler[p[0]] !== p[1]) A.paramAyarla(p[0], p[1]); }
    else if (d.git) { p = d.git.split(':'); A.git(p[0], p[1]); }
  }

  // ------------------------------------------------------------ haberler

  function olay(ne, a, b) {
    if (!A) return;
    if (ne === 'proje') { sayacDur(); adim = 'sec'; gorus = A.proje().ornekAyar ? 'sekil' : !A.proje().toplanma.length && (A.proje().adaylar || []).length ? 'alan' : null; }
    else if (ne === 'degisti') { sayacDur(); adim = 'sec'; }
    else if (ne === 'basladi') { sayacDur(); gorus = null; adim = 'izle'; }
    else if (ne === 'canli') { canli(); return; }
    else if (ne === 'bitti') { gorus = null; adim = 'izle'; if (rehberli()) { A.panelGoster(true); sayacBaslat(); } }
    else if (ne === 'sifirla') { sayacDur(); if (adim === 'izle') adim = A.sonuc() ? 'sonuc' : 'sec'; }
    else if (ne === 'deneyBasladi') { sayacDur(); gorus = null; adim = 'tekrar'; tekrarBas = performance.now(); }
    else if (ne === 'deneyIlerle') { ilerle(a, b); return; }
    else if (ne === 'deneyBitti') { denemeEkle(a); adim = 'sonuc'; if (rehberli()) A.panelGoster(true); }
    else if (ne === 'deneyIptal') adim = A.sonuc() ? 'sonuc' : 'sec';
    else if (ne === 'arac') { aracMetni(); return; }
    ciz();
    if (sayac) sayacYaz();
    if (ne === 'deneyBitti') karneAc();
  }

  // ------------------------------------------------------------ açılış kartı

  function kartAc() {
    var k = $('kart'), p = A.proje(), l = A.kayitlilar(), no = l.findIndex(function (x) { return x.veri; }), kayit = l[no];      // yalnızca mahalle verisi değiştirilmiş çalışma önerilir
    k.innerHTML = '<div class="kart-ic" role="dialog" aria-modal="true" aria-labelledby="kartBaslik"><h1 id="kartBaslik">Deprem oldu. İlk 15 dakikada ne olur?</h1>' +
      '<p>' + (p.cizilen ? 'Çizdiğin mahalledeki' : p.sentetik ? 'Örnek mahalledeki' : 'Okulun çevresindeki') + ' ' + A.sayi(Veri.ozet(p).nufus) + ' kişi toplanma alanlarına yürüyor. Herkes zamanında ulaşabilir mi, yer yeter mi?</p>' +
      '<div class="uyari"><b>Bu bir simülasyondur, hangi binanın yıkılacağını göstermez.</b> Hasar gören binalar her denemede yeniden, rastgele seçilir.</div>' +
      '<div class="kart-dugme"><button type="button" class="ana" data-kart="tur">Ekranı tanıt (30 saniye)</button><button type="button" data-kart="gec">Doğrudan başla</button></div>' +
      (kayit ? '<button type="button" class="baglanti" data-kart="kayit" data-no="' + no + '">Kayıtlı çalışmanı aç: ' + esc(kayit.ad) + ' (' + new Date(kayit.tarih).toLocaleString('tr-TR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) + ')</button>' : '') + '</div>';
    k.hidden = false;
    k.querySelector('.ana').focus();
  }
  function kartKapat() { $('kart').hidden = true; }

  // ------------------------------------------------------------ ekran tanıtımı

  var TUR = [
    { sec: '#haritaKap', ad: 'Mahalle', yazi: function () { return document.body.classList.contains('uc-acik') ? turYer() + ' Sol tuşla kaydır, sağ tuşla döndür, tekerlekle yaklaş.' : turYer() + ' Sürükleyerek kaydır, tekerlekle yaklaş.'; } },
    { sec: '.toplanma-ikon', ad: 'Toplanma alanları', yazi: 'Yeşil tabelalar toplanma alanlarıdır. Altındaki sayı, kaç kişinin sığdığını gösterir.' },
    { sec: '#panel', ad: 'Adımlar', yazi: 'Buradan depremi seçersin. Sonuçlar da burada çıkar. Sırayı üstteki 1-2-3-4 gösterir.' },
    { sec: '#oynat', ad: 'Oynatma çubuğu', yazi: 'Başlat, duraklat ve hızı ayarla. Süre ile ulaşan kişi sayısı da burada.' },
    { sec: '.gorunum-sec', ad: '2B ve 3B', yazi: 'Düz harita ile üç boyutlu mahalle arasında geçiş yapar.' },
    { sec: '.ust-butonlar', ad: 'Diğer her şey', yazi: 'Başka mahalleler ve bütün ayarlar burada. İlk denemede gerekmez.' }
  ], turNo = -1;
  function turYer() { var p = A.proje(); return p.cizilen ? 'Çizdiğin mahalle.' : p.sentetik ? 'Örnek mahalle.' : p.deneme ? 'Seçtiğin yer.' : 'Okulun çevresi.'; }
  function turAcik() { return turNo >= 0; }
  function turHedef(t) {
    return [].slice.call(document.querySelectorAll(t.sec)).filter(function (e) {
      var r = e.getBoundingClientRect();
      return getComputedStyle(e).visibility !== 'hidden' && r.width && r.height && r.left >= 0 && r.top >= 0 && r.right <= window.innerWidth + 1 && r.bottom <= window.innerHeight + 1;
    })[0];
  }
  function turBaslat() {
    kartKapat(); sayacDur();
    if (A.calisiyor()) A.simDurdur();
    A.panelGoster(true); ac(true);
    document.querySelectorAll('details.acilir[open]').forEach(function (d) { d.open = false; });
    $('tur').hidden = false;
    turGit(0, 1);
  }
  function turGit(n, yon) {
    while (n >= 0 && n < TUR.length && !turHedef(TUR[n])) n += yon;      // ekranda görünmeyen parça atlanır
    if (n < 0) n = turNo;
    if (n >= TUR.length) { turBitir(); return; }
    turNo = n; turCiz();
  }
  function turCiz() {
    if (!turAcik()) return;
    var t = TUR[turNo], el = turHedef(t), k = $('turKart'), v = $('turVurgu'), son = turNo === TUR.length - 1;
    if (!el) { turBitir(); return; }
    k.innerHTML = '<small>' + (turNo + 1) + ' / ' + TUR.length + '</small><b>' + t.ad + '</b><p>' + (typeof t.yazi === 'function' ? t.yazi() : t.yazi) + '</p>' +
      '<div class="kart-dugme"><button type="button" class="ana" data-tur="1">' + (son ? 'Başlayalım' : 'İleri') + '</button>' + (turNo ? '<button type="button" data-tur="-1">Geri</button>' : '') + (son ? '' : '<button type="button" class="baglanti" data-tur="0">Atla</button>') + '</div>';
    var r = el.getBoundingClientRect(), pay = 5, W = window.innerWidth, H = window.innerHeight;
    var x0 = Math.max(3, r.left - pay), y0 = Math.max(3, r.top - pay), x1 = Math.min(W - 3, r.right + pay), y1 = Math.min(H - 3, r.bottom + pay);
    v.style.cssText = 'left:' + x0 + 'px;top:' + y0 + 'px;width:' + (x1 - x0) + 'px;height:' + (y1 - y0) + 'px';
    var w = k.offsetWidth, h = k.offsetHeight, x, y, b = 14;
    if ((x1 - x0) * (y1 - y0) > W * H * 0.4) { x = (x0 + x1 - w) / 2; y = (y0 + y1 - h) / 2; }          // büyük alan: kart ortasında
    else if (x0 - b - w > 0 && y1 - y0 > h) { x = x0 - b - w; y = y0 + 60; }                              // panel: kart solunda
    else { x = (x0 + x1 - w) / 2; y = y1 + b + h < H ? y1 + b : y0 - b - h; }
    k.style.left = Math.max(10, Math.min(W - w - 10, x)) + 'px'; k.style.top = Math.max(10, Math.min(H - h - 10, y)) + 'px';
    k.querySelector('.ana').focus({ preventScroll: true });
  }
  function turBitir() {
    turNo = -1; $('tur').hidden = true;
    if (adim === 'sec' && !gorus) { var b = document.querySelector('#rehberAlt .ana'); if (b) { b.classList.add('nabiz'); b.focus({ preventScroll: true }); } }
  }

  // ------------------------------------------------------------ açıklama kutuları
  // data-ipucu="metin" ya da data-ipucu-el="öge kimliği" (bağlantılı metinler için) taşıyan her öge

  var ipucuEl = null, ipucuZ = null;
  function ipucuKur() {
    var K = $('ipucuKutu');
    function hedef(e) { return e.target && e.target.closest ? e.target.closest('[data-ipucu],[data-ipucu-el]') : null; }
    function ac(el) {
      ipucuEl = el;
      if (el.dataset.ipucuEl) K.innerHTML = $(el.dataset.ipucuEl).innerHTML; else K.textContent = el.dataset.ipucu;
      K.hidden = false;
      var r = el.getBoundingClientRect(), w = K.offsetWidth, h = K.offsetHeight, x, y;
      var p = el.closest('#panel'), pr = p && p.getBoundingClientRect();
      if (pr && pr.left > w + 20) { x = pr.left - w - 8; y = r.top - 4; }                                  // panelin solunda açılır: düğmeleri örtmez
      else { x = r.left; y = r.bottom + 6; if (y + h > window.innerHeight - 8) y = r.top - h - 6; }
      K.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, x)) + 'px'; K.style.top = Math.max(8, Math.min(window.innerHeight - h - 8, y)) + 'px';
    }
    function kapat() { clearTimeout(ipucuZ); ipucuEl = null; K.hidden = true; }
    document.addEventListener('mouseover', function (e) {
      if (K.contains(e.target)) { clearTimeout(ipucuZ); return; }                                          // kutunun içindeki bağlantıya gidilebilsin
      var el = hedef(e);
      if (el && el === ipucuEl) { clearTimeout(ipucuZ); return; }
      clearTimeout(ipucuZ);
      if (el) ipucuZ = setTimeout(function () { if (document.contains(el)) ac(el); }, ipucuEl ? 80 : 250);
      else if (ipucuEl) ipucuZ = setTimeout(kapat, 250);
    });
    document.addEventListener('focusin', function (e) { var el = hedef(e); if (el && el.classList.contains('bilgi') && el.matches(':focus-visible')) ac(el); });
    document.addEventListener('focusout', function (e) { if (ipucuEl && e.target === ipucuEl) kapat(); });
    document.addEventListener('click', function (e) {
      if (K.contains(e.target)) return;
      var i = e.target.closest && e.target.closest('.bilgi');
      if (i) { e.preventDefault(); ac(hedef(e)); clearTimeout(ipucuZ); } else if (ipucuEl) kapat();
    });
    document.addEventListener('scroll', function (e) { if (ipucuEl && !K.contains(e.target)) kapat(); }, true);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && ipucuEl) kapat(); });
    // Açıklaması sayfadan kalkan ögenin kutusu da kalksın
    setInterval(function () { if (ipucuEl && !document.contains(ipucuEl)) kapat(); }, 400);
  }

  // ------------------------------------------------------------ kurulum

  function kur(api) {
    A = api;
    ipucuKur();
    $('rehber').addEventListener('click', tikla);
    $('rehber').addEventListener('submit', function (e) { e.preventDefault(); if (e.target.id === 'yerAra') yerBul(); });
    // Sürgü çekilirken yalnızca sayı değişir, bırakılınca mahalle yenilenir
    $('rehber').addEventListener('input', function (e) { var d = e.target.dataset; if (d.surgu) e.target.parentNode.querySelector('b').textContent = A.sayi(+e.target.value) + ' ' + d.birim; });
    $('rehber').addEventListener('change', function (e) { if (e.target.dataset.surgu) sekilUygula(e.target.dataset.surgu, +e.target.value); });
    $('rehber').addEventListener('toggle', function (e) { if (e.target.id === 'sekilAyrinti') sekilAyrinti = e.target.open; }, true);
    document.querySelectorAll('#adimlar button').forEach(function (b) { b.onclick = function (e) { e.stopPropagation(); adimAc(b.dataset.adim); }; });
    $('btnAyrinti').onclick = function () { A.panelGoster(true); if (rehberli()) A.sekmeAc(A.sonSekme()); else ac(true); };
    $('btnAdimlar').onclick = function () { ac(true); };
    $('btnTanit').onclick = turBaslat;
    $('kart').addEventListener('click', function (e) {
      var k = e.target.closest('[data-kart]');
      if (!k) { if (e.target === this && karneAcik()) karneKapat(); return; }
      if (k.dataset.kart === 'karne') karneKapat();
      else if (k.dataset.kart === 'tur') turBaslat();
      else { kartKapat(); if (k.dataset.kart === 'kayit') A.kayitAc(+k.dataset.no); else turBitir(); }
    });
    $('tur').addEventListener('click', function (e) {
      var k = e.target.closest('[data-tur]'); if (!k) return;
      var y = +k.dataset.tur; if (y) turGit(turNo + y, y); else turBitir();
    });
    window.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && karneAcik()) { karneKapat(); return; }
      if (!turAcik()) return;
      if (e.key === 'Escape') turBitir(); else if (e.key === 'ArrowRight') turGit(turNo + 1, 1); else if (e.key === 'ArrowLeft') turGit(turNo - 1, -1); else return;
      e.preventDefault(); e.stopPropagation();
    }, true);
    // Kart ya da tanıtım açıkken sekme tuşu arkadaki ekrana kaçmasın
    window.addEventListener('focusin', function (e) {
      var k = turAcik() ? $('turKart') : !$('kart').hidden ? $('kart') : null;
      if (k && !k.contains(e.target)) k.querySelector('button.ana').focus({ preventScroll: true });
    });
    window.addEventListener('resize', function () { if (turAcik()) setTimeout(turCiz, 60); if (rehberli() && adim === 'sonuc' && !gorus) sonucGrafigi(); });
  }

  return { kur: kur, ac: ac, olay: olay, kartAc: kartAc, mahalleKur: mahalleKur, sekilAc: sekilAc, rehberli: rehberli, bilgi: bilgi, tatbikatYazisi: tatbikatYazisi, yenile: ciz };
})();
