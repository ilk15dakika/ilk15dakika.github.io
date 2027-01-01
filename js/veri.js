/*
 * veri.js — Proje verisi: parametreler, OpenStreetMap'ten indirme, örnek mahalle,
 * kaydet/aç, saha verisi CSV alış-verişi.
 *
 * Proje dosyası (JSON) yapısı:
 *   dugumler : kavşaklar            {id, lat, lng}
 *   sokaklar : iki kavşak arası yol  {id, a, b, geo[[lat,lng]..], ad, tip, genislik, engel, olculdu, kapali, yeni}
 *   binalar  : bina tabanları        {id, poly[[lat,lng]..], alan, kat, yasSinifi, kullanim, yumusakKat, daire, nufus, olculdu, not}
 *   toplanma : toplanma alanları     {id, lat, lng, ad, alan, tekGiris}
 *   parametreler : senaryo ayarları
 */
var Veri = (function () {

  var VARSAYILAN_PARAM = {
    // Nüfus
    zaman: 'gece',
    haneBuyuklugu: 3.08,
    daireBasinaM2: 100,
    gunduzEvdeOrani: 0.40,
    okulToplanma: 'bahce',
    varsayilanKat: 3,
    // Deprem ve hasar
    siddet: 1.0,
    kalibrasyonHedefi: null,
    p_1980_oncesi: 0.075,
    p_1980_2000: 0.05,
    p_2000_sonrasi: 0.0075,
    p_bilinmiyor: 0.041,
    cokAgirPayi: 0.28,
    katEtkisi: 0.05,
    yumusakKatCarpani: 1.5,
    enkazOrani: 0.5,
    katYuksekligi: 3.0,
    minGecis: 1.0,
    enkazHizCarpani: 0.5,
    // Yürüme ve davranış
    serbestHiz: 1.34,
    hizSapma: 0.26,
    yasliOrani: 0.111,
    yasliHizCarpani: 0.75,
    merdivenHizCarpani: 0.43,
    tepkiMin: 60,
    tepkiMax: 300,
    cikisDagilimi: 'varsayim',
    rotaBilgisi: 'kesfederek',
    // Toplanma alanı
    kisiBasiAlan: 1.5,
    // Simülasyon
    tekrar: 100,
    tohum: 2027,
    maxSure: 3600,
    hucreBoyu: 20
  };

  // Parametre formu bu tablodan otomatik oluşturulur. kisa: hep görünen satır, aciklama: üstüne gelince açılan kaynak.
  var PARAM_TANIM = [
    { grup: 'Nüfus' },
    { ad: 'zaman', etiket: 'Deprem anı', kisa: 'Gece herkes evde, gündüz bir bölümü evde', tip: 'secim', secenekler: [['gece', 'Gece (herkes evde)'], ['gunduz', 'Gündüz (okul/iş saatleri)']],
      aciklama: 'Gece senaryosunda konutlar dolu, okul ve işyerleri boştur. Gündüz senaryosunda konutlarda daha az, okul/işyerlerinde daha çok kişi bulunur.' },
    { ad: 'haneBuyuklugu', etiket: 'Ortalama hane büyüklüğü', kisa: 'Bir evde yaşayan kişi sayısı', birim: 'kişi', min: 1, max: 8, adim: 0.01,
      aciklama: 'Bir dairede yaşayan ortalama kişi sayısı. Türkiye 2025 ortalaması 3,08 (TÜİK, İstatistiklerle Aile 2025). İlinizin değerini TÜİK\'ten alın.' },
    { ad: 'daireBasinaM2', etiket: 'Daire taban alanı', kisa: 'Daire sayısı bilinmeyen binalar için', birim: 'm²', min: 40, max: 300, adim: 5,
      aciklama: 'Daire sayısı bilinmeyen konutlar için: kattaki daire sayısı = bina taban alanı ÷ bu değer. Sahada kapıdaki zil sayısından daire sayısını girerseniz bu tahmin kullanılmaz.' },
    { ad: 'gunduzEvdeOrani', etiket: 'Gündüz evde olanların oranı', kisa: 'Gündüz evinde olanların payı', birim: '0–1', min: 0, max: 1, adim: 0.05,
      aciklama: 'Gündüz senaryosunda konutlarda bulunan nüfus oranı. 0,40: İBB-KRDAE (2019) İstanbul kayıp tahmini raporu, GSM baz istasyonu verisinden.' },
    { ad: 'okulToplanma', etiket: 'Gündüz okuldakiler', kisa: 'Deprem okul saatindeyse nerede toplanırlar?', tip: 'secim',
      secenekler: [['bahce', 'Kendi okulunun toplanma alanında (parklara yürümez)'], ['parka', 'Mahalledeki toplanma alanlarına yürür']],
      aciklama: 'Okulların kendi toplanma alanı vardır; öğrenciler orada toplanır. Bu yüzden okuldakiler yürüyen nüfusa, sürelere ve parkların doluluğuna katılmaz. İkinci seçenek karşılaştırma içindir. Gece okul boştur, sonuç değişmez.' },
    { ad: 'varsayilanKat', etiket: 'Kat sayısı bilinmeyen binalar', kisa: 'Kat sayısı girilmemiş binalara verilir', birim: 'kat', min: 1, max: 20, adim: 1,
      aciklama: 'Sahada kat sayısı girilmemiş binalar için kullanılır. Ne kadar çok bina ölçülürse model o kadar gerçekçi olur.' },

    { grup: 'Deprem ve hasar' },
    { ad: 'siddet', etiket: 'Deprem şiddeti çarpanı', kisa: 'Bütün hasar olasılıklarını çarpar', birim: '×', min: 0, max: 50, adim: 0.01,
      aciklama: 'Tüm hasar olasılıklarını çarpar. Elle girmek yerine yukarıdaki "Deprem ne kadar güçlü?" bölümünden mahallenizin resmî tahminine göre ayarlayın.' },
    { ad: 'p_1980_oncesi', etiket: 'Ağır/çok ağır hasar olasılığı: 1980 öncesi', kisa: 'En eski binalar', birim: '0–1', min: 0, max: 1, adim: 0.001,
      aciklama: 'Yapım dönemi sınıfları İBB-KRDAE (2019) ile aynıdır: 1979 öncesi binalar depreme dayanıklı tasarlanmamış kabul edilir. Varsayılanlar İstanbul ortalamasını (%4,1) verecek şekilde ölçeklenmiştir; dönemler arası oranlar varsayımdır.' },
    { ad: 'p_1980_2000', etiket: 'Ağır/çok ağır hasar olasılığı: 1980–2000', kisa: '1975 yönetmeliğine göre yapılanlar', birim: '0–1', min: 0, max: 1, adim: 0.001,
      aciklama: '1975 deprem yönetmeliğine göre tasarlandığı varsayılan binalar (İBB-KRDAE, 2019).' },
    { ad: 'p_2000_sonrasi', etiket: 'Ağır/çok ağır hasar olasılığı: 2000 sonrası', kisa: '1998 yönetmeliğine göre yapılanlar', birim: '0–1', min: 0, max: 1, adim: 0.001,
      aciklama: '1998 deprem yönetmeliğine göre tasarlandığı varsayılan binalar (İBB-KRDAE, 2019). Kahramanmaraş 2023 incelemelerinde yıkılan binaların büyük çoğunluğunun 2000 öncesi olduğu bildirilmiştir.' },
    { ad: 'p_bilinmiyor', etiket: 'Ağır/çok ağır hasar olasılığı: yaşı bilinmeyen', kisa: 'İstanbul ortalaması', birim: '0–1', min: 0, max: 1, adim: 0.001,
      aciklama: '0,041: Mw 7,5 senaryosunda İstanbul geneli ağır (%2,9) + çok ağır (%1,2) hasarlı bina oranı (İBB-KRDAE, 2019).' },
    { ad: 'cokAgirPayi', etiket: 'Çok ağır hasar (göçme) payı', kisa: 'Ağır hasarlı binaların ne kadarı göçer', birim: '0–1', min: 0, max: 1, adim: 0.01,
      aciklama: 'Ağır hasarlı binaların ne kadarının göçüp enkazının yola taşacağı. 0,28 = 13.495 çok ağır ÷ (13.495 + 34.345) ağır+çok ağır (İBB-KRDAE 2019, Mw 7,5). İBB yol kapanma analizinde de yalnızca çok ağır hasarlı binalar yolu kapatır.' },
    { ad: 'katEtkisi', etiket: 'Kat etkisi', kisa: 'Varsayım · yüksek binanın ek riski', birim: 'kat başına', min: 0, max: 0.5, adim: 0.01,
      aciklama: 'VARSAYIM. 3 kattan sonraki her kat için hasar olasılığına eklenen oran. 0,05 → 7 katlı bina için olasılık ×1,2. Duyarlılık analizi yapın.' },
    { ad: 'yumusakKatCarpani', etiket: 'Yumuşak kat çarpanı', kisa: 'Varsayım · zemin katı dükkân, otopark olanlar', birim: '×', min: 1, max: 3, adim: 0.1,
      aciklama: 'VARSAYIM. Zemin katı dükkân/otopark gibi geniş açıklıklı (yumuşak kat) binaların hasar olasılığı çarpanı. Duyarlılık analizi yapın.' },
    { ad: 'enkazOrani', etiket: 'Enkaz yayılma oranı', kisa: 'Enkazın saçıldığı uzaklık', birim: '× bina yüksekliği', min: 0.1, max: 1.5, adim: 0.05,
      aciklama: 'Enkaz mesafesi = oran × bina yüksekliği. 0,5 değeri İBB-KRDAE (2019) yol kapanma kuralıyla uyumludur (1–4 katlı göçen bina tek şeridi, 5–8 katlı iki şeridi tümüyle kapatabilir; şerit ≈ 3,5 m). 0,3–0,7 arası deneyin.' },
    { ad: 'katYuksekligi', etiket: 'Kat yüksekliği', kisa: 'Varsayım · sahada ölçülebilir', birim: 'm', min: 2.5, max: 5, adim: 0.1,
      aciklama: 'VARSAYIM; sahada birkaç binanın yüksekliğini ölçerek doğrulayın.' },
    { ad: 'minGecis', etiket: 'En dar geçilebilir genişlik', kisa: 'Bundan dar kalan yol kapalı sayılır', birim: 'm', min: 0.5, max: 3, adim: 0.1,
      aciklama: 'Kalan genişlik bundan darsa yol kapanmış sayılır. 1 m, bir yetişkinin omuz genişliğini (Fruin 1971 beden elipsi ≈ 0,6 m) payla aşan bir değerdir. 0,6–1,5 arası deneyin.' },
    { ad: 'enkazHizCarpani', etiket: 'Enkazlı yolda hız çarpanı', kisa: 'Varsayım · enkazlı yolda yavaşlama', birim: '×', min: 0.1, max: 1, adim: 0.05,
      aciklama: 'VARSAYIM. Kısmen enkazla kaplı (ama kapanmamış) yol parçasında yürüme hızı bu oranla düşer.' },

    { grup: 'Yürüme ve davranış' },
    { ad: 'serbestHiz', etiket: 'Ortalama yürüme hızı', kisa: 'Kalabalık olmayan yolda hız', birim: 'm/sn', min: 0.5, max: 2.5, adim: 0.01,
      aciklama: 'Kalabalık olmayan yolda yetişkin yürüme hızı. Weidmann (1993): 1,34 m/sn. Sahada kronometreyle ölçüp doğrulayın!' },
    { ad: 'hizSapma', etiket: 'Hız standart sapması', kisa: 'Kişiden kişiye hız farkı', birim: 'm/sn', min: 0, max: 1, adim: 0.01,
      aciklama: 'Weidmann (1993): 0,26 m/sn.' },
    { ad: 'yasliOrani', etiket: 'Yaşlı/hareket kısıtlı oranı', kisa: '65 yaş ve üstü nüfusun payı', birim: '0–1', min: 0, max: 1, adim: 0.001,
      aciklama: '0,111: Türkiye 2025 65 yaş ve üzeri nüfus oranı (TÜİK, İstatistiklerle Yaşlılar 2025). İlinizin değerini TÜİK\'ten alın.' },
    { ad: 'yasliHizCarpani', etiket: 'Yaşlı hız çarpanı', kisa: 'Yaşlıların yavaşlama oranı', birim: '×', min: 0.2, max: 1, adim: 0.01,
      aciklama: '0,75 ≈ 0,91 ÷ 1,22: 65 yaş üstü ve altı yayalar için önerilen tasarım yürüme hızlarının oranı (Knoblauch, Pietrucha ve Nitzburg, 1996).' },
    { ad: 'merdivenHizCarpani', etiket: 'Merdivenli yolda hız çarpanı', kisa: 'Merdivende yavaşlama oranı', birim: '×', min: 0.2, max: 1, adim: 0.01,
      aciklama: '0,43 ≈ 0,57 ÷ 1,34: Fruin (1971) dış mekân merdiveninde (27°) ölçülen yatay hızın düz yol hızına oranı.' },
    { ad: 'tepkiMin', etiket: 'Tepki süresi (en az)', kisa: 'Varsayım · binadan ilk çıkanlar', birim: 'sn', min: 0, max: 1800, adim: 10,
      aciklama: 'VARSAYIM. Sarsıntıdan sonra binadan çıkmaya başlamadan önce geçen süre. 2011 Japonya depremi sonrası tsunami tahliyesi anketlerinde çok daha uzun gecikmeler (ortalama ~19 dk) bildirilmiştir; 600 ve 1200 sn ile de deneyin.' },
    { ad: 'tepkiMax', etiket: 'Tepki süresi (en çok)', kisa: 'Varsayım · binadan son çıkanlar', birim: 'sn', min: 0, max: 3600, adim: 10 },
    { ad: 'cikisDagilimi', etiket: 'Binadan çıkış', kisa: 'Gerçek deprem seçilirse yukarıdaki iki süre kullanılmaz', tip: 'secim',
      secenekler: [['varsayim', 'Yukarıdaki süreler arasında'], ['gercek', 'Gerçek depremdeki gibi (Japonya, 2011)']],
      aciklama: '2011 Tohoku depreminde insanların %14\'ü hemen, %66\'sı ilk 20 dakikada yola çıktı (Yun ve Hamada, 2015; aktaran Chen vd., 2022). Kalanların 20–60. dakikalar arasında çıktığı varsayılır.' },
    { ad: 'rotaBilgisi', etiket: 'Rota bilgisi', kisa: 'İnsanlar kapalı yolları önceden biliyor mu?', tip: 'secim',
      secenekler: [['kesfederek', 'Keşfederek (kapalı yolu görünce rota değiştirir)'], ['tam', 'Tam bilgi (tüm kapalı yolları bilir)']],
      aciklama: 'Tam bilgi: halkın alternatif güzergâhları önceden bildiği ideal durum. Keşfederek: kişiler alışık oldukları yolu kullanır, kapalı yolu kavşakta görünce yön değiştirir.' },

    { grup: 'Toplanma alanı' },
    { ad: 'kisiBasiAlan', etiket: 'Kişi başına alan', kisa: 'Bir kişinin kapladığı yer', birim: 'm²/kişi', min: 0.5, max: 10, adim: 0.1,
      aciklama: 'Kapasite = alan ÷ bu değer. 1,5 m²/kişi (brüt): JICA (2002) İstanbul raporu, Türkiye\'deki toplanma alanı çalışmalarında yaygın kullanılır. AFAD açıklamalarında 2 m²/kişi hedef olarak geçer; ikisini de deneyin.' },

    { grup: 'Simülasyon' },
    { ad: 'tekrar', etiket: 'Tekrarlı deney koşu sayısı', kisa: 'Kaç farklı deprem denensin?', birim: 'koşu', min: 1, max: 500, adim: 1,
      aciklama: 'Hasar rastgele olduğu için her koşu farklıdır. Ortalama ve standart sapma için en az 30 koşu önerilir.' },
    { ad: 'tohum', etiket: 'Rastgelelik tohumu', kisa: 'Aynı sayı aynı depremleri verir', birim: '', min: 1, max: 999999, adim: 1,
      aciklama: 'Aynı tohum aynı sonucu verir; bu sayede deneyleriniz tekrarlanabilir.' },
    { ad: 'maxSure', etiket: 'En uzun simülasyon süresi', kisa: 'Bu süre dolunca koşu biter', birim: 'sn', min: 300, max: 14400, adim: 60 },
    { ad: 'hucreBoyu', etiket: 'Yoğunluk hücresi uzunluğu', kisa: 'Kalabalık hesabının adımı', birim: 'm', min: 5, max: 100, adim: 1,
      aciklama: 'Sokaklar yoğunluk hesabı için bu uzunlukta parçalara bölünür.' }
  ];

  // OSM yol türleri: Türkçe ad ve ölçülmemiş yollar için varsayılan genişlik (m)
  var YOL_TIPLERI = {
    trunk: ['Ana yol', 18], trunk_link: ['Ana yol bağlantısı', 9],
    primary: ['Ana cadde', 16], primary_link: ['Cadde bağlantısı', 9],
    secondary: ['Cadde', 13], secondary_link: ['Cadde bağlantısı', 8],
    tertiary: ['Cadde/geniş sokak', 10], tertiary_link: ['Bağlantı yolu', 7],
    unclassified: ['Sokak', 7], residential: ['Sokak', 7], road: ['Yol', 6],
    living_street: ['Yaşam sokağı', 5], service: ['Servis yolu', 4.5],
    pedestrian: ['Yaya alanı', 6], footway: ['Yaya yolu', 2.5], path: ['Patika', 2],
    cycleway: ['Bisiklet yolu', 2.5], steps: ['Merdiven', 2.5], track: ['Toprak yol', 3]
  };

  // Yapım dönemi sınıfları İBB-KRDAE (2019) kayıp tahmini çalışmasıyla aynıdır
  var YAS_SINIFLARI = [
    ['1980_oncesi', '1980 öncesi'], ['1980_2000', '1980–2000'],
    ['2000_sonrasi', '2000 sonrası'], ['bilinmiyor', 'Bilinmiyor']
  ];
  // Önceki sürümün kodları
  var ESKI_YAS = { '2000_oncesi': '1980_2000', '2000_2018': '2000_sonrasi', '2018_sonrasi': '2000_sonrasi' };
  var KULLANIMLAR = [
    ['konut', 'Konut'], ['okul', 'Okul'], ['isyeri', 'İşyeri'],
    ['ibadet', 'İbadethane'], ['diger', 'Diğer (depo, garaj, boş)']
  ];

  function kopya(o) { return JSON.parse(JSON.stringify(o)); }

  function yeniProje(ad) {
    return {
      surum: 1, ad: ad || 'Yeni proje', olusturma: new Date().toISOString(),
      altlik: 'osm', sentetik: false,
      dugumler: [], sokaklar: [], binalar: [], toplanma: [],
      parametreler: kopya(VARSAYILAN_PARAM)
    };
  }

  // ------------------------------------------------------------------ nüfus

  // Konut için girilen nüfus = binada yaşayan kişi sayısı. Nüfus bilinmiyor ama daire
  // sayısı (kapıdaki zil sayısı) biliniyorsa: nüfus = daire × hane büyüklüğü.
  // Okul/işyeri için girilen nüfus = gündüz bulunan kişi sayısı.
  function nufusHesapla(b, P) {
    var gunduz = P.zaman === 'gunduz';
    var elle = b.nufus !== null && b.nufus !== undefined && b.nufus !== '';
    var kat = b.kat || P.varsayilanKat;
    var alan = b.alan || 0;
    var n;
    if (b.kullanim === 'konut') {
      var daire = b.daire > 0 ? b.daire : kat * Math.max(1, Math.round(alan / P.daireBasinaM2));
      n = elle ? +b.nufus : daire * P.haneBuyuklugu;
      if (gunduz) n *= P.gunduzEvdeOrani;
    } else if (b.kullanim === 'okul') {
      // Okulun kendi toplanma alanı var: okuldakiler parklara yürümez, sayıya girmez. 'parka' seçilirse:
      // İBB-KRDAE (2019): az / orta / yüksek katlı okul binası başına 300 / 700 / 1000 kişi
      n = gunduz && P.okulToplanma === 'parka' ? (elle ? +b.nufus : (kat <= 4 ? 300 : kat <= 8 ? 700 : 1000)) : 0;
    } else if (b.kullanim === 'isyeri') {
      // Varsayım: kat alanında 25 m² başına bir kişi (sahada kişi sayısı girilmesi önerilir)
      n = gunduz ? (elle ? +b.nufus : kat * alan / 25) : 0;
    } else {
      n = elle ? +b.nufus : 0;
    }
    return Math.max(0, Math.round(n));
  }

  function binaAlani(poly) {
    var lat0 = poly[0][0], lng0 = poly[0][1];
    var pr = new Geo.Projeksiyon(lat0, lng0);
    return Geo.poligonAlan(poly.map(function (g) { return pr.xy(g[0], g[1]); }));
  }

  // ------------------------------------------------------- numaralandırma

  // Binalar ve sokaklar kuzeyden güneye, batıdan doğuya numaralanır
  // (sahada haritadan bulmayı kolaylaştırır).
  function numaralandir(proje) {
    var bant = 60 / 111320;
    function sirala(liste, merkezFn, onEk) {
      liste.forEach(function (o) { o._m = merkezFn(o); });
      liste.sort(function (a, b) {
        var ba = Math.floor(-a._m[0] / bant), bb = Math.floor(-b._m[0] / bant);
        return ba - bb || a._m[1] - b._m[1];
      });
      liste.forEach(function (o, i) { o.id = onEk + (i + 1); delete o._m; });
    }
    sirala(proje.binalar, function (b) {
      var s = [0, 0];
      b.poly.forEach(function (p) { s[0] += p[0]; s[1] += p[1]; });
      return [s[0] / b.poly.length, s[1] / b.poly.length];
    }, 'B');
    sirala(proje.sokaklar, function (s) { return s.geo[Math.floor(s.geo.length / 2)]; }, 'S');
    proje.toplanma.forEach(function (t, i) { t.id = 'T' + (i + 1); });
  }

  // Sadece en büyük bağlı yol ağını tutar (kopuk küçük parçalar tahliyede hata yaratır)
  function enBuyukBilesen(proje) {
    var ebeveyn = {};
    function bul(x) { while (ebeveyn[x] !== x) { ebeveyn[x] = ebeveyn[ebeveyn[x]]; x = ebeveyn[x]; } return x; }
    proje.dugumler.forEach(function (d) { ebeveyn[d.id] = d.id; });
    proje.sokaklar.forEach(function (s) { var a = bul(s.a), b = bul(s.b); if (a !== b) ebeveyn[a] = b; });
    var boy = {};
    proje.dugumler.forEach(function (d) { var r = bul(d.id); boy[r] = (boy[r] || 0) + 1; });
    var enKok = null;
    Object.keys(boy).forEach(function (r) { if (enKok === null || boy[r] > boy[enKok]) enKok = r; });
    var once = proje.sokaklar.length;
    proje.sokaklar = proje.sokaklar.filter(function (s) { return String(bul(s.a)) === String(enKok); });
    var kullanilan = {};
    proje.sokaklar.forEach(function (s) { kullanilan[s.a] = 1; kullanilan[s.b] = 1; });
    proje.dugumler = proje.dugumler.filter(function (d) { return kullanilan[d.id]; });
    return once - proje.sokaklar.length;
  }

  // ------------------------------------------------------------ OSM indirme

  // Önce OpenStreetMap'in kendi API'si (openstreetmap.org "Dışa aktar" düğmesinin kullandığı
  // servis) denenir; olmazsa Overpass sunucuları denenir.
  var OSM_API = 'https://api.openstreetmap.org/api/0.6/map.json?bbox=';
  var OVERPASS = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
    'https://maps.mail.ru/osm/tools/overpass/api/interpreter'
  ];

  function zamanAsimli(url, ayar, ms) {
    var ac = new AbortController();
    var z = setTimeout(function () { ac.abort(); }, ms);
    ayar = ayar || {};
    ayar.signal = ac.signal;
    return fetch(url, ayar).then(function (r) {
      clearTimeout(z);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }, function (e) { clearTimeout(z); throw e; });
  }

  function osmIndir(g, b, k, d, durum) {
    var bbox = { g: g, b: b, k: k, d: d };
    var bb = g + ',' + b + ',' + k + ',' + d;
    var q = '[out:json][timeout:90];(' +
      'way["highway"](' + bb + ');' +
      'way["building"](' + bb + ');' +
      'node["emergency"="assembly_point"](' + bb + ');' +
      'way["emergency"="assembly_point"](' + bb + ');' +
      'way["leisure"~"^(park|playground)$"](' + bb + ');relation["leisure"="park"](' + bb + ');way["place"="square"](' + bb + ');' +
      ');out body;>;out skel qt;';
    var i = 0;
    function overpass() {
      if (i >= OVERPASS.length) {
        return Promise.reject(new Error('OpenStreetMap sunucularına ulaşılamadı. Biraz sonra tekrar deneyin ya da openstreetmap.org\'da ' +
          'alanı seçip "Dışa aktar" ile map.osm dosyasını indirin ve "Mahalle → Dosyadan aç" ile yükleyin.'));
      }
      var url = OVERPASS[i++];
      durum('Yedek sunucu deneniyor (' + url.split('/')[2] + ')…');
      return zamanAsimli(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'data=' + encodeURIComponent(q)
      }, 60000).catch(overpass);
    }
    durum('OpenStreetMap\'ten indiriliyor…');
    return zamanAsimli(OSM_API + [b, g, d, k].map(function (x) { return x.toFixed(6); }).join(','), {}, 60000)
      .catch(overpass)
      .then(function (json) {
        durum('Yol ağı ve binalar işleniyor…');
        return osmdenProje(json, bbox);
      });
  }

  // Yer adı arama (OpenStreetMap Nominatim). Yalnızca kullanıcı "Ara"ya basınca, yazdığı metinle çağrılır.
  function yerAra(metin) {
    return zamanAsimli('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=10&countrycodes=tr&accept-language=tr&q=' + encodeURIComponent(metin), {}, 15000)
      .then(function (l) {
        // Mahalle, ilçe ve iller önce; durak, dükkân gibi yerler sonra
        function yerlesim(y) { return y.category === 'boundary' || y.category === 'place' ? 0 : 1; }
        return l.sort(function (a, b) { return yerlesim(a) - yerlesim(b); }).slice(0, 5).map(function (y) {
          var p = String(y.display_name).split(', ').filter(function (x) { return x !== 'Türkiye' && !/^\d{5}$/.test(x) && !/ Bölgesi$/.test(x); });
          return { ad: y.name || p[0], yer: p.slice(1).filter(function (x) { return x !== y.name; }).slice(0, 3).join(', '), lat: +y.lat, lng: +y.lon };
        });
      });
  }

  // Elle indirilmiş OSM verisi: openstreetmap.org "Dışa aktar" (.osm XML) ya da Overpass/OSM JSON
  function osmDosyasiOku(metin) {
    var json, bbox = null;
    if (/^\s*</.test(metin)) {
      var doc = new DOMParser().parseFromString(metin, 'application/xml');
      if (doc.getElementsByTagName('parsererror').length) throw new Error('OSM dosyası okunamadı.');
      var etiket = function (el) {
        var t = null;
        Array.prototype.forEach.call(el.getElementsByTagName('tag'), function (x) { (t = t || {})[x.getAttribute('k')] = x.getAttribute('v'); });
        return t;
      };
      var el = [];
      Array.prototype.forEach.call(doc.getElementsByTagName('node'), function (n) {
        var e = { type: 'node', id: +n.getAttribute('id'), lat: +n.getAttribute('lat'), lon: +n.getAttribute('lon') };
        var t = etiket(n); if (t) e.tags = t;
        el.push(e);
      });
      Array.prototype.forEach.call(doc.getElementsByTagName('way'), function (w) {
        el.push({ type: 'way', id: +w.getAttribute('id'), tags: etiket(w) || {},
          nodes: Array.prototype.map.call(w.getElementsByTagName('nd'), function (nd) { return +nd.getAttribute('ref'); }) });
      });
      Array.prototype.forEach.call(doc.getElementsByTagName('relation'), function (r) {
        el.push({ type: 'relation', id: +r.getAttribute('id'), tags: etiket(r) || {},
          members: Array.prototype.map.call(r.getElementsByTagName('member'), function (m) { return { type: m.getAttribute('type'), ref: +m.getAttribute('ref'), role: m.getAttribute('role') }; }) });
      });
      json = { elements: el };
      var bd = doc.getElementsByTagName('bounds')[0];
      if (bd) bbox = { g: +bd.getAttribute('minlat'), b: +bd.getAttribute('minlon'), k: +bd.getAttribute('maxlat'), d: +bd.getAttribute('maxlon') };
    } else {
      json = JSON.parse(metin);
      if (json.bounds) bbox = { g: json.bounds.minlat, b: json.bounds.minlon, k: json.bounds.maxlat, d: json.bounds.maxlon };
    }
    if (!json.elements || !json.elements.length) throw new Error('Dosyada OSM verisi bulunamadı.');
    if (!bbox) {
      bbox = { g: 90, b: 180, k: -90, d: -180 };
      json.elements.forEach(function (e) {
        if (e.type !== 'node') return;
        bbox.g = Math.min(bbox.g, e.lat); bbox.k = Math.max(bbox.k, e.lat);
        bbox.b = Math.min(bbox.b, e.lon); bbox.d = Math.max(bbox.d, e.lon);
      });
    }
    return osmdenProje(json, bbox);
  }

  function genislikEtiketi(tags) {
    var w = tags.width || tags['est_width'];
    if (!w) return null;
    var v = parseFloat(String(w).replace(',', '.'));
    return isFinite(v) && v > 0.5 && v < 60 ? v : null;
  }

  function kullanimBul(tags) {
    var b = tags.building, a = tags.amenity;
    if (a === 'school' || a === 'kindergarten' || a === 'college' || a === 'university' ||
        b === 'school' || b === 'kindergarten' || b === 'university' || b === 'college') return 'okul';
    if (a === 'place_of_worship' || b === 'mosque' || b === 'church' || b === 'synagogue' ||
        b === 'religious' || b === 'chapel') return 'ibadet';
    if (['commercial', 'retail', 'office', 'industrial', 'supermarket', 'kiosk', 'hotel'].indexOf(b) >= 0) return 'isyeri';
    if (['garage', 'garages', 'shed', 'roof', 'hut', 'carport', 'construction', 'ruins', 'service',
         'greenhouse', 'barn', 'transformer_tower', 'warehouse', 'parking', 'storage_tank'].indexOf(b) >= 0) return 'diger';
    return 'konut';
  }

  // Haritadaki park, oyun alanı ve meydanlar "olası toplanma alanı" olarak önerilir. Bunlar RESMÎ toplanma
  // alanı değildir; kullanıcı seçmeden hesaba girmez. Yalnızca indirilen alanın içinde kalan bölüm alınır.
  var ADAY_TURU = { park: 'Park', playground: 'Oyun alanı', square: 'Meydan' };
  var ADAY_EN_KUCUK = 300;   // m²
  function kirp(poly, bbox) {
    [[0, bbox.g, 1], [0, bbox.k, -1], [1, bbox.b, 1], [1, bbox.d, -1]].forEach(function (s) {
      var e = s[0], sinir = s[1], yon = s[2], cikti = [];
      poly.forEach(function (p, i) {
        var o = poly[(i + poly.length - 1) % poly.length], pi = (p[e] - sinir) * yon >= 0, oi = (o[e] - sinir) * yon >= 0;
        if (pi !== oi) { var t = (sinir - o[e]) / (p[e] - o[e]); cikti.push([o[0] + t * (p[0] - o[0]), o[1] + t * (p[1] - o[1])]); }
        if (pi) cikti.push(p);
      });
      poly = cikti;
    });
    return poly;
  }
  // İlişki (relation) üyesi yolları uç uca ekleyip kapalı halkalar yapar; eksik parçalı halka atılır
  function halkalar(yollar) {
    var kalan = yollar.map(function (w) { return w.slice(); }), sonuc = [];
    while (kalan.length) {
      var h = kalan.pop(), buldu = true;
      while (h[0] !== h[h.length - 1] && buldu) {
        buldu = false;
        for (var i = 0; i < kalan.length; i++) {
          var w = kalan[i], son = h[h.length - 1];
          if (w[0] !== son && w[w.length - 1] !== son) continue;
          if (w[0] !== son) w.reverse();
          h = h.concat(w.slice(1)); kalan.splice(i, 1); buldu = true;
          break;
        }
      }
      if (h.length >= 4 && h[0] === h[h.length - 1]) sonuc.push(h);
    }
    return sonuc;
  }
  function adaylariBul(json, nodes, bbox, icindeMi) {
    var yol = {}, liste = [];
    json.elements.forEach(function (e) { if (e.type === 'way') yol[e.id] = e; });
    json.elements.forEach(function (e) {
      var t = e.tags, tur = t && (t.leisure === 'park' || t.leisure === 'playground' ? t.leisure : t.place === 'square' ? 'square' : null);
      if (!tur || t.access === 'private' || t.access === 'no' || t.building || t.emergency === 'assembly_point') return;
      function uyeler(ic) { return (e.members || []).filter(function (m) { return m.type === 'way' && (m.role === 'inner') === ic && yol[m.ref]; }).map(function (m) { return yol[m.ref].nodes; }); }
      var dis = e.type === 'way' ? [e.nodes] : e.type === 'relation' ? halkalar(uyeler(false)) : [];
      function cevir(h) { return h[0] !== h[h.length - 1] ? [] : kirp(h.slice(0, -1).map(function (id) { return nodes[id]; }).filter(Boolean), bbox); }
      dis = dis.map(cevir).filter(function (p) { return p.length >= 3; });
      if (!dis.length) return;
      var alan = 0, buyuk = null, enB = -1;
      dis.forEach(function (p) { var a = binaAlani(p); alan += a; if (a > enB) { enB = a; buyuk = p; } });
      if (e.type === 'relation') halkalar(uyeler(true)).map(cevir).forEach(function (p) { if (p.length >= 3) alan -= binaAlani(p); });
      if (alan < ADAY_EN_KUCUK) return;
      var m = [0, 0];
      buyuk.forEach(function (p) { m[0] += p[0] / buyuk.length; m[1] += p[1] / buyuk.length; });
      liste.push({ ad: t.name || 'Adsız ' + ADAY_TURU[tur].toLocaleLowerCase('tr'), tur: ADAY_TURU[tur], lat: +m[0].toFixed(7), lng: +m[1].toFixed(7), alan: Math.round(alan),
        poly: dis.map(function (h) { return h.map(function (p) { return [+p[0].toFixed(7), +p[1].toFixed(7)]; }); }) });
    });
    liste.sort(function (a, b) { return b.alan - a.alan; });
    // Parkın içindeki oyun alanı ayrıca önerilmez (yer iki kez sayılmasın)
    var sonuc = [];
    liste.forEach(function (a) {
      if (!sonuc.some(function (b) { return b.poly.some(function (h) { return icindeMi([a.lat, a.lng], h); }); })) sonuc.push(a);
    });
    return sonuc.slice(0, 12);
  }

  function osmdenProje(json, bbox) {
    var nodes = {};
    json.elements.forEach(function (e) { if (e.type === 'node') nodes[e.id] = [e.lat, e.lon]; });

    var marj = 0.002; // ~200 m: çalışma alanının biraz dışındaki yolları da tut
    function icerde(p, m) {
      return p[0] >= bbox.g - m && p[0] <= bbox.k + m && p[1] >= bbox.b - m && p[1] <= bbox.d + m;
    }

    var proje = yeniProje('OSM alanı');
    var yollar = [], binaYollari = [], toplanmaListe = [];
    // Okul kampüsü, cami avlusu gibi alanlar: içindeki "building=yes" binalar bu alanın kullanımını alır
    var ALAN_KULLANIM = { school: 'okul', kindergarten: 'okul', college: 'okul', university: 'okul', place_of_worship: 'ibadet' };
    var kullanimAlanlari = [];
    json.elements.forEach(function (e) {
      if (e.type === 'way' && e.tags && ALAN_KULLANIM[e.tags.amenity] && !e.tags.building &&
          e.nodes.length >= 4 && e.nodes[0] === e.nodes[e.nodes.length - 1]) {
        var pp = e.nodes.map(function (id) { return nodes[id]; }).filter(Boolean);
        if (pp.length >= 3) kullanimAlanlari.push({ poly: pp, kullanim: ALAN_KULLANIM[e.tags.amenity] });
      }
    });
    function poligonIcinde(p, poly) {
      var ic = false;
      for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        if ((poly[i][0] > p[0]) !== (poly[j][0] > p[0]) &&
            p[1] < (poly[j][1] - poly[i][1]) * (p[0] - poly[i][0]) / (poly[j][0] - poly[i][0]) + poly[i][1]) ic = !ic;
      }
      return ic;
    }
    json.elements.forEach(function (e) {
      if (e.type === 'node' && e.tags && e.tags.emergency === 'assembly_point') {
        toplanmaListe.push({ lat: e.lat, lng: e.lon, ad: e.tags.name || 'Toplanma alanı (OSM)', alan: 1000, alanTahmini: true });
      }
      if (e.type !== 'way' || !e.tags) return;
      var t = e.tags;
      if (t.highway && YOL_TIPLERI[t.highway] && t.area !== 'yes' && t.foot !== 'no') yollar.push(e);
      else if (t.building && e.nodes.length >= 4 && e.nodes[0] === e.nodes[e.nodes.length - 1]) binaYollari.push(e);
      if (t.emergency === 'assembly_point') {
        var pts = e.nodes.map(function (id) { return nodes[id]; }).filter(Boolean);
        if (pts.length >= 3) {
          var m = [0, 0];
          pts.forEach(function (p) { m[0] += p[0]; m[1] += p[1]; });
          toplanmaListe.push({ lat: m[0] / pts.length, lng: m[1] / pts.length,
            ad: t.name || 'Toplanma alanı (OSM)', alan: Math.round(binaAlani(pts)), alanTahmini: false });
        }
      }
    });

    // Bir düğüm birden fazla yolda geçiyorsa kavşaktır → yol orada bölünür
    var kullanim = {};
    yollar.forEach(function (w) { w.nodes.forEach(function (n) { kullanim[n] = (kullanim[n] || 0) + 1; }); });

    var dugumNo = {}, sonraki = 1;
    function dugum(osmId) {
      if (!(osmId in dugumNo)) {
        dugumNo[osmId] = sonraki++;
        proje.dugumler.push({ id: dugumNo[osmId], lat: nodes[osmId][0], lng: nodes[osmId][1] });
      }
      return dugumNo[osmId];
    }

    yollar.forEach(function (w) {
      var tip = w.tags.highway;
      var osmGen = genislikEtiketi(w.tags);
      var ids = w.nodes.filter(function (id) { return nodes[id]; });
      var bas = 0;
      for (var i = 1; i < ids.length; i++) {
        if (i === ids.length - 1 || kullanim[ids[i]] > 1) {
          var parca = ids.slice(bas, i + 1);
          bas = i;
          if (parca.length < 2 || parca[0] === parca[parca.length - 1]) continue;
          var geo = parca.map(function (id) { return nodes[id]; });
          if (!geo.some(function (p) { return icerde(p, marj); })) continue;
          proje.sokaklar.push({
            a: dugum(parca[0]), b: dugum(parca[parca.length - 1]), geo: geo,
            ad: w.tags.name || '', tip: tip,
            genislik: osmGen || YOL_TIPLERI[tip][1],
            genislikKaynak: osmGen ? 'osm' : 'tahmin',
            engel: 0, olculdu: false, kapali: false
          });
        }
      }
    });
    var silinen = enBuyukBilesen(proje);

    binaYollari.forEach(function (w) {
      var poly = w.nodes.slice(0, -1).map(function (id) { return nodes[id]; }).filter(Boolean);
      if (poly.length < 3) return;
      var m = [0, 0];
      poly.forEach(function (p) { m[0] += p[0]; m[1] += p[1]; });
      m = [m[0] / poly.length, m[1] / poly.length];
      if (!icerde(m, 0)) return;
      var t = w.tags, kat = null;
      if (t['building:levels']) kat = parseInt(t['building:levels'], 10);
      else if (t.height) kat = Math.round(parseFloat(t.height) / 3);
      var kullanimTuru = kullanimBul(t);
      if (kullanimTuru === 'konut' && (!t.building || t.building === 'yes')) {
        kullanimAlanlari.forEach(function (a) { if (poligonIcinde(m, a.poly)) kullanimTuru = a.kullanim; });
      }
      if (!(kat > 0 && kat < 80)) kat = (kullanimTuru === 'diger') ? 1 : null;
      proje.binalar.push({
        poly: poly.map(function (p) { return [+p[0].toFixed(7), +p[1].toFixed(7)]; }),
        alan: Math.round(binaAlani(poly)),
        kat: kat, katKaynak: kat ? 'osm' : 'tahmin',
        yasSinifi: 'bilinmiyor', kullanim: kullanimTuru,
        yumusakKat: false, nufus: null, olculdu: false, not: ''
      });
    });

    proje.toplanma = toplanmaListe;
    proje.adaylar = adaylariBul(json, nodes, bbox, poligonIcinde);
    proje.deneme = true;               // sahada toplanmış veri yok: ekranda "yaklaşık deneme" notu çıkar
    numaralandir(proje);
    proje.merkez = [(bbox.g + bbox.k) / 2, (bbox.b + bbox.d) / 2];
    proje.bilgi = {
      kaynak: 'OpenStreetMap katkıcıları (ODbL)',
      indirme: new Date().toISOString(),
      alan: bbox, silinenKopukYol: silinen
    };
    return proje;
  }

  // ------------------------------------------------------- örnek mahalle

  // Gerçek olmayan, ayarları değiştirilebilen bir mahalle üretir ("örnek" olarak işaretlidir).
  // Yapım dönemi ve kat payları İBB'nin bina sayılarından, hane büyüklüğü TÜİK'ten, zemini açık
  // bina payı saha gözleminden gelir. Sokak düzeni ve genişlikler varsayımdır.
  // Her özelliğin kendi rastgele dizisi vardır: bir ayar değişince diğerleri aynı kalır.
  var ORNEK_AYAR = { bina: 200, parkSayi: 2, parkAlan: 2500, parkSekil: 'kare', parkYer: 'orta', yas: 'ist', kat: 'ist', sokak: 'orta', arac: 'yok' };
  var ORNEK_SINIR = { bina: [50, 400, 10], parkAlan: [500, 8000, 250], hane: [2.49, 4.84] };   // hane: TÜİK 2025, en küçük (Tunceli) ve en büyük (Şırnak) il ortalaması
  var ORNEK_SOKAK = { dar: [4, 6], orta: [6, 8], genis: [8, 10.5] };                             // m
  var ORNEK_ZEMIN = 80 / 130;      // sahada bakılan 130 konutun 80'inde zemin kat açık (dükkân, otopark)
  var ornekSiddet = null;

  // İBB verisinden üç bina dokusu: İstanbul'un tamamı ve iki uçtaki mahalle çeyrekleri
  var ornekPay = null;
  function ornekPaylari() {
    if (ornekPay) return ornekPay;
    function pay(liste, bas) {
      var s = [0, 0, 0];
      liste.forEach(function (r) { for (var i = 0; i < 3; i++) s[i] += r[bas + i]; });
      var t = s[0] + s[1] + s[2];
      return t ? s.map(function (v) { return v / t; }) : [1 / 3, 1 / 3, 1 / 3];
    }
    var L = IBB.filter(function (r) { return r[3] + r[4] + r[5] >= 100 && r[6] + r[7] + r[8] >= 100; }), q = Math.floor(L.length / 4);
    function dizili(olcu) { return L.slice().sort(function (a, b) { return olcu(a) - olcu(b); }); }
    var y = dizili(function (r) { return r[5] / (r[3] + r[4] + r[5]); }), k = dizili(function (r) { return (r[7] + r[8]) / (r[6] + r[7] + r[8]); });
    ornekPay = {
      yas: { eski: pay(y.slice(0, q), 3), ist: pay(IBB, 3), yeni: pay(y.slice(-q), 3) },
      kat: { alcak: pay(k.slice(0, q), 6), ist: pay(IBB, 6), yuksek: pay(k.slice(-q), 6) }
    };
    return ornekPay;
  }

  function karistir(l, r) { for (var i = l.length - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)), t = l[i]; l[i] = l[j]; l[j] = t; } return l; }
  // n binaya payları tam tutacak biçimde değer dağıtır, sırası rastgeledir
  function deste(n, paylar, r) {
    var l = [], top = 0;
    paylar.forEach(function (p, i) { top += p; while (l.length < Math.round(top * n)) l.push(i); });
    while (l.length < n) l.push(paylar.length - 1);
    return karistir(l, r);
  }

  function ornekMahalle(ayar) {
    var A = Object.assign({}, ORNEK_AYAR, ayar || {});
    var IZGARA = [[3, 3], [4, 3], [4, 4], [5, 4], [6, 4], [6, 5], [7, 5], [7, 6], [8, 6], [9, 6], [9, 7]], y;
    for (var i = 0; i < IZGARA.length; i++) {
      y = ornekYerlesim(A, IZGARA[i][0], IZGARA[i][1]);
      if (y && y.binalar.length >= A.bina) break;
    }
    var proje = y.proje, liste = y.binalar;
    // Fazla yerler boş arsa kalır
    var fazla = liste.length - A.bina, sil = {};
    karistir(liste.map(function (b, n) { return n; }).filter(function (n) { return liste[n].kullanim !== 'okul'; }), Model.rastgele(5)).slice(0, Math.max(0, fazla)).forEach(function (n) { sil[n] = 1; });
    liste = liste.filter(function (b, n) { return !sil[n]; });
    var konut = liste.filter(function (b) { return b.kullanim === 'konut'; }), pay = ornekPaylari(), n = konut.length;
    var yas = deste(n, pay.yas[A.yas], Model.rastgele(11)), kat = deste(n, pay.kat[A.kat], Model.rastgele(12)), zemin = deste(n, [ORNEK_ZEMIN, 1 - ORNEK_ZEMIN], Model.rastgele(13)), rk = Model.rastgele(14);
    konut.forEach(function (b, k) {
      var g = IBB_KAT[kat[k]];
      b.yasSinifi = IBB_YAS[yas[k]];
      b.kat = g[0] + Math.floor(rk() * (g[1] - g[0] + 1));
      b.yumusakKat = zemin[k] === 0;
    });
    proje.binalar = liste;
    enBuyukBilesen(proje);
    numaralandir(proje);
    proje.ornekAyar = A;
    // Deprem: İstanbul ortalaması dokuda binaların %4,1'i ağır hasar alacak biçimde bir kez ayarlanır
    // (İBB-KRDAE 2019, Mw 7,5). Yaş ya da kat değişince çarpan sabit kalır, hasar buna göre değişir.
    if (ornekSiddet === null) {
      ornekSiddet = 1;
      ornekSiddet = Math.round((Model.siddetKalibre(ornekMahalle().binalar, proje.parametreler, 0.041) || 1) * 1000) / 1000;
    }
    proje.parametreler.siddet = ornekSiddet;
    return proje;
  }

  // Sokaklar, parklar ve bina yerleri. nc × nr: ada sayısı
  function ornekYerlesim(A, nc, nr) {
    var pr = new Geo.Projeksiyon(39.93, 32.86), proje = yeniProje('Örnek mahalle');
    proje.sentetik = true; proje.altlik = 'yok';
    var EN = [85, 85, 80], BOY = [65, 65, 60], xs = [0], ys = [0], i, j, w;
    for (i = 0; i < nc; i++) xs.push(xs[i] + EN[i % 3]);
    for (j = 0; j < nr; j++) ys.push(ys[j] + BOY[j % 3]);
    var gen = xs[nc], yuk = ys[nr], anaI = Math.round(nc / 2), anaJ = Math.round(nr / 2);
    var satirAd = ['Lale Sokak', 'Menekşe Sokak', 'Gül Sokak', 'Papatya Sokak', 'Zambak Sokak', 'Nergis Sokak', 'Sümbül Sokak', 'Karanfil Sokak'];
    var sutunAd = ['Çınar Sokak', 'Meşe Sokak', 'Ihlamur Sokak', 'Kavak Sokak', 'Söğüt Sokak', 'Akasya Sokak', 'Ladin Sokak', 'Servi Sokak', 'Kestane Sokak', 'Çam Sokak'];
    function did(i, j) { return j * (nc + 1) + i + 1; }
    function ll(x, y) { var p = pr.latlng(x - gen / 2, y - yuk / 2); return [+p[0].toFixed(7), +p[1].toFixed(7)]; }
    function genislik(yon, i, j) {
      if (yon === 'h' && j === anaJ) return 14;
      if (yon === 'v' && i === anaI) return 10;
      var s = ORNEK_SOKAK[A.sokak], r = Model.rastgele(1000 + i * 37 + j * 101 + (yon === 'v' ? 5003 : 0));
      return Math.round((s[0] + r() * (s[1] - s[0])) * 2) / 2;
    }

    // Parklar: adanın mahalle ortasına yakın köşesinde, iki kenarı sokağa bakar. Bir adaya sığmayan park yan yana adaları kaplar, aradaki sokak kalkar.
    // Ana caddeler hiç kesilmez. Izgarada yer yoksa null döner, bir büyük ızgara denenir.
    var YER = { orta: [[[0.5, 0.5]], [[0.2, 0.5], [0.8, 0.5]], [[0.15, 0.25], [0.85, 0.25], [0.5, 0.85]]],
      kenar: [[[0, 0]], [[0, 0], [1, 1]], [[0, 0], [1, 1], [1, 0]]] }[A.parkYer][A.parkSayi - 1];
    var parkAda = {}, kalkan = {};      // parkın kapladığı adalar ve kalkan sokak kesimleri
    function enGenis(yon, sabit, bas, adet) { for (var g = 0, t = 0; t < adet; t++) g = Math.max(g, yon === 'v' ? genislik('v', sabit, bas + t) : genislik('h', bas + t, sabit)); return g; }
    function parkYeri(k, W, H) {
      var BOYLAR = [[1, 1], [2, 1], [1, 2], [3, 1], [2, 2], [3, 2]], en = null;
      for (var b = 0; b < BOYLAR.length && !en; b++) for (var bi = 0, mx = BOYLAR[b][0], my = BOYLAR[b][1]; bi + mx <= nc; bi++) for (var bj = 0; bj + my <= nr; bj++) {
        if ((bi < anaI && anaI < bi + mx) || (bj < anaJ && anaJ < bj + my)) continue;
        for (var dolu = false, p = bi; p < bi + mx; p++) for (var q = bj; q < bj + my; q++) if (parkAda[p + ',' + q]) dolu = true;
        var x0 = xs[bi] + enGenis('v', bi, bj, my) / 2 + 2, x1 = xs[bi + mx] - enGenis('v', bi + mx, bj, my) / 2 - 2;
        var y0 = ys[bj] + enGenis('h', bj, bi, mx) / 2 + 2, y1 = ys[bj + my] - enGenis('h', bj + my, bi, mx) / 2 - 2;
        if (dolu || x1 - x0 < W || y1 - y0 < H) continue;
        var u = Math.hypot((xs[bi] + xs[bi + mx]) / 2 - xs[1] / 2 - k[0] * (gen - xs[1]), (ys[bj] + ys[bj + my]) / 2 - ys[1] / 2 - k[1] * (yuk - ys[1]));
        if (!en || u < en.u - 0.01) en = { u: u, bi: bi, bj: bj, mx: mx, my: my, cx: xs[bi] + xs[bi + mx] < gen ? x1 - W / 2 : x0 + W / 2, cy: ys[bj] + ys[bj + my] < yuk ? y1 - H / 2 : y0 + H / 2 };
      }
      if (!en) return null;
      for (var c = en.bi; c < en.bi + en.mx; c++) for (var d = en.bj; d < en.bj + en.my; d++) {
        parkAda[c + ',' + d] = true;
        if (c > en.bi) kalkan['v' + c + ',' + d] = true;
        if (d > en.bj) kalkan['h' + c + ',' + d] = true;
      }
      return en;
    }
    var parklar = YER.map(function (k, n) {
      var a = A.parkAlan, W, H, P = [], t;
      if (A.parkSekil === 'uzun') { W = Math.min(150, Math.sqrt(4 * a)); H = a / W; } else if (A.parkSekil === 'kare') W = H = Math.sqrt(a);
      else W = H = 2 * Math.sqrt(2 * a / (36 * Math.sin(2 * Math.PI / 36)));
      var yer = parkYeri(k, W, H);
      if (!yer) return null;
      var cx = yer.cx, cy = yer.cy;
      if (A.parkSekil === 'daire') for (t = 0; t < 36; t++) P.push([cx + W / 2 * Math.cos(t / 18 * Math.PI), cy + H / 2 * Math.sin(t / 18 * Math.PI)]);
      else P = [[cx - W / 2, cy - H / 2], [cx + W / 2, cy - H / 2], [cx + W / 2, cy + H / 2], [cx - W / 2, cy + H / 2]];
      return { cx: cx, cy: cy, W: W, H: H, P: P, ad: ['Çınarlı Park', 'Ihlamur Parkı', 'Gül Parkı'][n] };
    });
    if (parklar.indexOf(null) >= 0) return null;
    function parkta(x0, y0, x1, y1, pay) {     // dikdörtgen bir parka pay metreden yakın mı?
      return parklar.some(function (p) {
        var dx = Math.max(x0 - p.cx, 0, p.cx - x1), dy = Math.max(y0 - p.cy, 0, p.cy - y1);
        return A.parkSekil === 'daire' ? dx * dx + dy * dy < Math.pow(p.W / 2 + pay, 2) : dx < p.W / 2 + pay && dy < p.H / 2 + pay;
      });
    }
    parklar.forEach(function (p) {
      var m = ll(p.cx, p.cy);
      proje.toplanma.push({ lat: m[0], lng: m[1], ad: p.ad, alan: A.parkAlan, poly: [p.P.map(function (q) { return ll(q[0], q[1]); })], sinirGiris: true });
    });

    for (j = 0; j <= nr; j++) for (i = 0; i <= nc; i++) { w = ll(xs[i], ys[j]); proje.dugumler.push({ id: did(i, j), lat: w[0], lng: w[1] }); }
    function sokak(yon, i, j) {
      var x2 = yon === 'h' ? i + 1 : i, y2 = yon === 'h' ? j : j + 1, ana = yon === 'h' ? j === anaJ : i === anaI;
      if (nr >= 4 && ((yon === 'v' && i === 1 && j === nr - 1) || (yon === 'h' && i === nc - 2 && j === 1))) return;     // çıkmaz sokaklar
      if (kalkan[yon + i + ',' + j]) return;
      var g = genislik(yon, i, j);
      proje.sokaklar.push({ a: did(i, j), b: did(x2, y2), geo: [ll(xs[i], ys[j]), ll(xs[x2], ys[y2])],
        ad: yon === 'h' ? (ana ? 'İstasyon Caddesi' : satirAd[j]) : ana ? 'Okul Caddesi' : sutunAd[i],
        tip: !ana ? 'residential' : yon === 'h' ? 'secondary' : 'tertiary', genislik: g, engel: A.arac === 'var' && !ana ? 2 : 0, olculdu: true, kapali: false });
    }
    for (j = 0; j <= nr; j++) for (i = 0; i < nc; i++) sokak('h', i, j);
    for (i = 0; i <= nc; i++) for (j = 0; j < nr; j++) sokak('v', i, j);

    var binalar = [];
    function bina(x0, y0, x1, y1, ozellik) {
      if (parkta(x0, y0, x1, y1, 4)) return;
      binalar.push(Object.assign({ poly: [ll(x0, y0), ll(x1, y0), ll(x1, y1), ll(x0, y1)], alan: Math.round((x1 - x0) * (y1 - y0)),
        kat: 3, yasSinifi: 'bilinmiyor', kullanim: 'konut', yumusakKat: false, nufus: null, olculdu: true, not: 'örnek mahalle' }, ozellik));
    }
    // Okul: parklara en uzak adada
    var okul = null, enU = -Infinity;
    for (i = 0; i < nc; i++) for (j = 0; j < nr; j++) {
      var u = Math.min.apply(null, parklar.map(function (p) { return Math.hypot((xs[i] + xs[i + 1]) / 2 - p.cx, (ys[j] + ys[j + 1]) / 2 - p.cy); })) - 60 * Math.hypot(i - (nc - 1) / 2, j - (nr - 1) / 2);
      if (!parkAda[i + ',' + j] && u > enU) { enU = u; okul = i + ',' + j; }
    }
    for (i = 0; i < nc; i++) for (j = 0; j < nr; j++) {
      var x0 = xs[i] + genislik('v', i, j) / 2, x1 = xs[i + 1] - genislik('v', i + 1, j) / 2, y0 = ys[j] + genislik('h', i, j) / 2, y1 = ys[j + 1] - genislik('h', i, j + 1) / 2;
      if (okul === i + ',' + j) { bina(x0 + 8, y1 - 22, x1 - 8, y1 - 6, { kullanim: 'okul', kat: 3, yasSinifi: '2000_sonrasi' }); continue; }
      var r = Model.rastgele(3000 + i * 53 + j * 211), cekme = 1 + r() * 3, der = 12 + r() * 2;
      [[y0 + cekme, y0 + cekme + der], [y1 - cekme - der, y1 - cekme]].forEach(function (s, ust) {
        if (kalkan['h' + i + ',' + (j + ust)]) return;      // önündeki sokak kalktıysa oraya bina yapılmaz
        for (var x = x0 + cekme; x < x1 - cekme - 10;) {
          var cephe = Math.min(12 + r() * 7, x1 - cekme - x);
          bina(x, s[0], x + cephe, s[1], {});
          x += cephe + (r() < 0.5 ? 0 : 2 + r() * 3);
        }
      });
    }
    proje.merkez = ll(gen / 2, yuk / 2);
    return { proje: proje, binalar: binalar };
  }

  // ---------------------------------------------------------- kaydet / aç

  function dosyaIndir(ad, icerik, tur) {
    var blob = new Blob([icerik], { type: tur });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = ad;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  function dosyaAdi(proje, ek) {
    var ad = (proje.ad || 'proje').toLocaleLowerCase('tr')
      .replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ş/g, 's').replace(/ü/g, 'u')
      .replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    return (ad || 'proje') + ek;
  }

  function kaydetJSON(proje) {
    dosyaIndir(dosyaAdi(proje, '.json'), JSON.stringify(proje), 'application/json');
  }

  function projeDogrula(p) {
    if (!p || !Array.isArray(p.dugumler) || !Array.isArray(p.sokaklar) || !Array.isArray(p.binalar)) {
      throw new Error('Bu dosya bir tahliye projesi değil.');
    }
    p.toplanma = p.toplanma || [];
    if (p.elle && p.veriElle === undefined) p.veriElle = true;      // önceki sürümde verinin mi ayarın mı değiştiği yazılmıyordu
    var P = p.parametreler || {};
    Object.keys(VARSAYILAN_PARAM).forEach(function (k) { if (P[k] === undefined) P[k] = VARSAYILAN_PARAM[k]; });
    p.parametreler = P;
    p.binalar.forEach(function (b) {
      if (!b.alan) b.alan = Math.round(binaAlani(b.poly));
      if (ESKI_YAS[b.yasSinifi]) b.yasSinifi = ESKI_YAS[b.yasSinifi];
    });
    // Önceki sürümün hasar parametreleri yeni dönem sınıflarıyla uyumsuz: varsayılana dön
    if ('p_2000_oncesi' in P) {
      ['p_2000_oncesi', 'p_2000_2018', 'p_2018_sonrasi'].forEach(function (k) { delete P[k]; });
      P.p_bilinmiyor = VARSAYILAN_PARAM.p_bilinmiyor;
    }
    return p;
  }

  function jsonOku(metin) { return projeDogrula(JSON.parse(metin)); }

  var YEREL_ANAHTAR = 'tahliye_simulatoru_proje';
  function yerelKaydet(proje) {
    try { localStorage.setItem(YEREL_ANAHTAR, JSON.stringify(proje)); return true; } catch (e) { return false; }
  }
  // Kapanan çalışmalar tarayıcıda saklanır (en çok 5). Mahalle verisi değiştirilmiş olanlar korunur;
  // yalnızca senaryo ayarı değişmiş olanların sonuncusu tutulur. Değişmemiş proje saklanmaz.
  var CALISMA_ANAHTAR = 'tahliye_simulatoru_calismalar';
  function calismalar() {
    try { return JSON.parse(localStorage.getItem(CALISMA_ANAHTAR)) || []; } catch (e) { return []; }
  }
  function calismaSakla(p) {
    if (p.elle === false || (p.sentetik && !p.elle)) return true;
    var veri = p.veriElle !== false, simdi = new Date().toISOString();
    if (!p.calismaId) p.calismaId = simdi + Math.random().toString(36).slice(2, 6);
    var l = calismalar().filter(function (k) { return k.id !== p.calismaId && (veri || k.veri); });
    l.unshift({ id: p.calismaId, ad: p.ad || 'Adsız', tarih: simdi, veri: veri, proje: p });
    while (l.length > 5) {
      var j = l.length - 1;
      for (var i = j; i > 0; i--) if (!l[i].veri) { j = i; break; }
      l.splice(j, 1);
    }
    try { localStorage.setItem(CALISMA_ANAHTAR, JSON.stringify(l)); return true; } catch (e) { return false; }
  }
  function yerelYukle() {
    try {
      var s = localStorage.getItem(YEREL_ANAHTAR);
      return s ? projeDogrula(JSON.parse(s)) : null;
    } catch (e) { return null; }
  }

  // ------------------------------------------------------------------- CSV

  // Türkçe Excel için: ";" ayırıcı, ondalık virgül, UTF-8 BOM
  function sayiTR(x, b) {
    if (x === null || x === undefined || x === '' || (typeof x === 'number' && !isFinite(x))) return '';
    if (typeof x !== 'number') return String(x);
    return (b === undefined ? String(x) : x.toFixed(b)).replace('.', ',');
  }
  function csvHucre(v) {
    var s = String(v === null || v === undefined ? '' : v);
    return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function csvMetni(satirlar) {
    return '﻿' + satirlar.map(function (s) { return s.map(csvHucre).join(';'); }).join('\r\n');
  }
  function csvIndir(ad, satirlar) { dosyaIndir(ad, csvMetni(satirlar), 'text/csv;charset=utf-8'); }

  function binaSahaCSV(proje) {
    var s = [['bina_id', 'kat', 'yas_sinifi', 'kullanim', 'yumusak_kat', 'daire_sayisi', 'nufus', 'olculdu', 'not',
              'taban_alani_m2', 'enlem', 'boylam', 'ibb_dagilimindan_atandi', 'kat_kaynagi', 'yas_kaynagi', 'bekleyen_saha_kaydi']];
    proje.binalar.forEach(function (b) {
      var m = [0, 0];
      b.poly.forEach(function (p) { m[0] += p[0]; m[1] += p[1]; });
      s.push([b.id, b.kat || '', b.yasSinifi, b.kullanim, b.yumusakKat ? 1 : 0, b.daire || '',
              b.nufus === null || b.nufus === undefined ? '' : b.nufus, b.olculdu ? 1 : 0, b.not || '',
              b.alan, sayiTR(m[0] / b.poly.length, 6), sayiTR(m[1] / b.poly.length, 6), b.ibb ? 1 : 0,
              katKaynagi(b), b.ibbYas ? 'ibb' : '', b.kontrol ? b.kontrol.kat + ' kat: ' + b.kontrol.neden : '']);
    });
    return s;
  }

  function sokakSahaCSV(proje) {
    var s = [['sokak_id', 'ad', 'tip', 'genislik_m', 'engel_m', 'olculdu', 'kapali', 'uzunluk_m', 'genislik_kaynagi', 'haritadan_genislik_m', 'cepheler_arasi_m']];
    proje.sokaklar.forEach(function (k) {
      var L = 0;
      var pr = new Geo.Projeksiyon(k.geo[0][0], k.geo[0][1]);
      var pts = k.geo.map(function (g) { return pr.xy(g[0], g[1]); });
      var kum = Geo.kumulatif(pts);
      L = kum[kum.length - 1];
      s.push([k.id, k.ad || '', k.tip, sayiTR(k.genislik), sayiTR(k.engel || 0), k.olculdu ? 1 : 0, k.kapali ? 1 : 0, sayiTR(L, 1),
              genislikKaynagi(k), sayiTR(k.haritaGenislik), sayiTR(k.cepheArasi)]);
    });
    return s;
  }

  function csvAyristir(metin) {
    metin = metin.replace(/^﻿/, '');
    var ilk = metin.split(/\r?\n/)[0];
    var ayr = (ilk.split(';').length >= ilk.split(',').length) ? ';' : ',';
    var satirlar = [], satir = [], hucre = '', tirnak = false;
    for (var i = 0; i < metin.length; i++) {
      var c = metin[i];
      if (tirnak) {
        if (c === '"' && metin[i + 1] === '"') { hucre += '"'; i++; }
        else if (c === '"') tirnak = false;
        else hucre += c;
      } else if (c === '"') tirnak = true;
      else if (c === ayr) { satir.push(hucre); hucre = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && metin[i + 1] === '\n') i++;
        satir.push(hucre); satirlar.push(satir); satir = []; hucre = '';
      } else hucre += c;
    }
    if (hucre !== '' || satir.length) { satir.push(hucre); satirlar.push(satir); }
    return satirlar.filter(function (s) { return s.some(function (h) { return h.trim() !== ''; }); });
  }

  function sayiOku(s) {
    if (s === undefined || s === null) return null;
    s = String(s).trim().replace(',', '.');
    if (s === '' || s === '?') return null;   // "?" = sahada göremedim
    var v = parseFloat(s);
    return isFinite(v) ? v : NaN;
  }
  function evetMi(s) { s = String(s || '').trim().toLocaleLowerCase('tr'); return s === '1' || s === 'evet' || s === 'e' || s === 'true' || s === 'x'; }

  // Sahada doldurulan CSV'yi projeye aktarır (bina_id veya sokak_id sütununa göre)
  function sahaCSVIceAktar(proje, metin) {
    var satirlar = csvAyristir(metin);
    if (satirlar.length < 2) throw new Error('CSV dosyası boş görünüyor.');
    var bas = satirlar[0].map(function (h) { return h.trim().toLowerCase(); });
    var sut = {};
    bas.forEach(function (h, i) { sut[h] = i; });
    var guncel = 0, bekleyen = 0, hatalar = [];
    if (sut.kayit !== undefined) return olcumIceAktar(proje, satirlar.slice(1), sut);
    var yasOk = {}, kulOk = {}, tipOk = YOL_TIPLERI;
    YAS_SINIFLARI.forEach(function (y) { yasOk[y[0]] = 1; });
    KULLANIMLAR.forEach(function (k) { kulOk[k[0]] = 1; });

    if (sut.bina_id !== undefined) {
      var harita = {};
      proje.binalar.forEach(function (b) { harita[b.id] = b; });
      satirlar.slice(1).forEach(function (s, n) {
        var b = harita[(s[sut.bina_id] || '').trim()];
        if (!b) { hatalar.push('Satır ' + (n + 2) + ': bina bulunamadı (' + s[sut.bina_id] + ')'); return; }
        var kat = sayiOku(s[sut.kat]);
        var katOk = kat !== null && kat >= 1 && kat <= (proje.sentetik ? 19 : 80);
        // "kontrol" sütunu doluysa kayıt şüphelidir: saklanır ama doğrulanana kadar kullanılmaz
        var neden = sut.kontrol !== undefined ? (s[sut.kontrol] || '').trim() : '';
        if (neden) {
          b.kontrol = { kat: katOk ? Math.round(kat) : null, zemin: (s[sut.acik_zemin_kat] || '').trim(), neden: neden };
          bekleyen++;
          return;
        }
        
        // Programdan indirilen listede "olculdu = 0" ve değer aynıysa kaynak değişmez (geri yüklemede saha sayılmaz)
        var ayniKat = sut.olculdu !== undefined && !evetMi(s[sut.olculdu]) && b.kat === kat;
        if (katOk && !ayniKat) delete b.kontrol;
        if (kat !== null) { if (katOk) b.kat = Math.round(kat); else hatalar.push(b.id + ': kat geçersiz'); }
        if (katOk && !ayniKat) { b.katKaynak = 'saha'; delete b.ibb; }
        if (sut.yas_sinifi !== undefined && s[sut.yas_sinifi]) {
          var y = s[sut.yas_sinifi].trim();
          if (ESKI_YAS[y]) y = ESKI_YAS[y];
          if (yasOk[y]) { if (y !== b.yasSinifi) delete b.ibbYas; b.yasSinifi = y; } else hatalar.push(b.id + ': yaş sınıfı geçersiz (' + y + ')');
        }
        if (sut.kullanim !== undefined && s[sut.kullanim]) {
          var k = s[sut.kullanim].trim();
          if (kulOk[k]) b.kullanim = k; else hatalar.push(b.id + ': kullanım geçersiz (' + k + ')');
        }
        if (sut.yumusak_kat !== undefined) b.yumusakKat = evetMi(s[sut.yumusak_kat]);
        // Öğrenci tablosu: acik_zemin_kat E/H/? ("?" ya da boş ise mevcut değer korunur)
        var zm = sut.acik_zemin_kat !== undefined ? (s[sut.acik_zemin_kat] || '').trim() : '';
        if (zm && zm !== '?') { b.yumusakKat = evetMi(zm); b.zeminKaynak = 'saha'; }
        if (sut.daire_sayisi !== undefined) {
          var ds = sayiOku(s[sut.daire_sayisi]);
          if (ds === null) b.daire = null;
          else if (ds >= 1 && ds <= 1000) b.daire = Math.round(ds);
          else hatalar.push(b.id + ': daire sayısı geçersiz');
        }
        if (sut.nufus !== undefined) {
          var nf = sayiOku(s[sut.nufus]);
          b.nufus = (nf === null) ? null : (nf >= 0 ? Math.round(nf) : b.nufus);
        }
        if (sut.olculdu !== undefined) b.olculdu = evetMi(s[sut.olculdu]);
        else if (katOk) b.olculdu = true;
        if (sut.not !== undefined) b.not = s[sut.not] || '';
        guncel++;
      });
      return { tur: 'bina', guncel: guncel, bekleyen: bekleyen, hatalar: hatalar };
    }
    if (sut.sokak_id !== undefined) {
      var hs = {};
      proje.sokaklar.forEach(function (k) { hs[k.id] = k; });
      satirlar.slice(1).forEach(function (s, n) {
        // Öğrenci tablosunda bir satır bir sokağın tüm kesimlerini kapsayabilir: "S3 S7 S9"
        var idler = (s[sut.sokak_id] || '').split(/[\s,]+/).filter(Boolean);
        if (!idler.length) { hatalar.push('Satır ' + (n + 2) + ': sokak numarası yok'); return; }
        idler.forEach(function (id) {
          var k = hs[id];
          if (!k) { hatalar.push('Satır ' + (n + 2) + ': sokak bulunamadı (' + id + ')'); return; }
          var g = sayiOku(s[sut.genislik_m]);
          var gOk = g !== null && g > 0.5 && g < 80;
          if (g !== null) { if (gOk) {
            if (!(sut.olculdu !== undefined && !evetMi(s[sut.olculdu]) && k.genislik === g)) k.genislikKaynak = 'saha';
            k.genislik = g;
          } else hatalar.push(k.id + ': genişlik geçersiz'); }
          var e = sayiOku(s[sut.engel_m]);
          if (e !== null) { if (e >= 0 && e < 40) k.engel = e; else hatalar.push(k.id + ': engel geçersiz'); }
          // park: 0 = araç yok, 1 = tek taraf (≈ 2 m), 2 = iki taraf (≈ 4 m)
          if (sut.park !== undefined && sut.engel_m === undefined) {
            var pk = sayiOku(s[sut.park]);
            if (pk !== null) { if (pk === 0 || pk === 1 || pk === 2) { k.engel = pk * 2; k.engelKaynak = 'saha'; } else hatalar.push(k.id + ': park değeri 0, 1 ya da 2 olmalı'); }
          }
          // Merdiven tek kesimli satırda doğrudan işlenir; çok kesimli sokakta hangi kesim olduğu bilinmez
          if (sut.merdiven !== undefined && evetMi(s[sut.merdiven])) {
            if (idler.length === 1) k.tip = 'steps';
            else if (id === idler[0]) hatalar.push(idler.join(' ') + ': merdiven var; merdivenli kesimi haritada seçip türünü elle değiştirin');
          }
          if (sut.ad !== undefined && s[sut.ad]) k.ad = s[sut.ad];
          if (sut.tip !== undefined && tipOk[(s[sut.tip] || '').trim()]) k.tip = s[sut.tip].trim();
          if (sut.olculdu !== undefined) k.olculdu = evetMi(s[sut.olculdu]);
          else if (gOk) k.olculdu = true;
          if (sut.kapali !== undefined) k.kapali = evetMi(s[sut.kapali]);
          if (sut.gecilmez !== undefined) k.kapali = evetMi(s[sut.gecilmez]);
          guncel++;
        });
      });
      return { tur: 'sokak', guncel: guncel, hatalar: hatalar };
    }
    throw new Error('CSV\'de "bina_id", "sokak_id" veya "kayit" sütunu bulunamadı.');
  }

  // "3:45", "3 dk 45 sn" → saniye. Okunamazsa null.
  function sureOku(x) {
    var m = String(x || '').match(/(\d+)\s*(?::|dk|dakika|['’])\s*(\d{1,2})?/i);
    return m ? +m[1] * 60 + (+m[2] || 0) : null;
  }

  // Yürüme hızı, rota süreleri ve park ölçümleri (yurume_ve_park_tablosu.csv)
  function olcumIceAktar(proje, satirlar, sut) {
    var o = proje.olcum = proje.olcum || { mesafe: null, hiz: [], rota: {} }, guncel = 0, hatalar = [];
    satirlar.forEach(function (s) {
      var id = (s[sut.kayit] || '').trim(), deger = (s[sut.deger] || '').trim(), birim = (s[sut.birim] || '').toLocaleLowerCase('tr');
      if (!deger || deger === '?') return;
      var t = proje.toplanma.filter(function (x) { return x.id === id; })[0], v = sayiOku(deger);
      if (t) {
        t.saha = t.saha || {};
        if (birim.indexOf('alan') === 0) {
          v = sayiOku(deger.replace(/\s*m(2|²)?$/i, '').replace(/\.(?=\d{3}(\D|$))/g, ''));   // "4.350 m²" → 4350
          if (!(v >= 10)) { hatalar.push(id + ': alan geçersiz'); return; }
          t.alan = v; t.alanTahmini = false; t.alanKaynak = 'saha';
        } else if (birim.indexOf('giriş') === 0) { t.saha.giris = deger; if (v === 1) t.tekGiris = true; }
        else if (birim.indexOf('kullan') === 0) t.saha.kullanilamayan = deger;
        else if (birim.indexOf('engel') === 0) t.saha.engeller = deger;
        else t.saha.tabela = deger;
      } else if (id === 'mesafe' && v > 0) o.mesafe = v;
      else if (/^hiz\d$/.test(id) && v > 0) o.hiz[+id.slice(3) - 1] = v;
      else if (/^rota\d+$/.test(id) && sureOku(deger)) {
        o.rota[id] = { sure: sureOku(deger), bekleme: (sut.bekleme_sn !== undefined && sayiOku(s[sut.bekleme_sn])) || 0 };
      } else { hatalar.push(id + ': "' + deger + '" okunamadı'); return; }
      guncel++;
    });
    return { tur: 'olcum', guncel: guncel, hatalar: hatalar };
  }

  // ------------------------------------------- haritadan sokak genişliği hesabı

  var ON_BAHCE = 5;   // m — Planlı Alanlar İmar Yönetmeliği md. 23: ön bahçe en az 5,00 m

  // Sokak boyunca her 2 m'de bir, sokağa dik iki ışın gönderilir ve karşılıklı ilk bina
  // cephelerinin arası ölçülür. Kesimin "en dar" değeri için ölçümlerin %10'luk dilimi alınır.
  // Cephe arası, yol türünün olağan genişliğinden büyükse iki yanda ön bahçe olduğu kabul edilir.
  function cepheGenislikHesapla(proje) {
    if (!proje.sokaklar.length) return 0;
    var g0 = proje.sokaklar[0].geo[0], pr = new Geo.Projeksiyon(g0[0], g0[1]), kenar = [], n = 0, MENZIL = 30;
    proje.binalar.concat(proje.cevre || []).forEach(function (b) {
      var P = b.poly.map(function (g) { return pr.xy(g[0], g[1]); });
      P.forEach(function (a, i) { var c = P[(i + 1) % P.length]; kenar.push([a[0], a[1], c[0], c[1]]); });
    });
    function isin(x, y, dx, dy) {
      var en = Infinity;
      for (var i = 0; i < kenar.length; i++) {
        var k = kenar[i];
        if (Math.min(k[0], k[2]) > x + MENZIL || Math.max(k[0], k[2]) < x - MENZIL ||
            Math.min(k[1], k[3]) > y + MENZIL || Math.max(k[1], k[3]) < y - MENZIL) continue;
        var ex = k[2] - k[0], ey = k[3] - k[1], D = dx * ey - dy * ex;
        if (Math.abs(D) < 1e-9) continue;
        var t = ((k[0] - x) * ey - (k[1] - y) * ex) / D, u = ((k[0] - x) * dy - (k[1] - y) * dx) / D;
        if (t >= 0 && t < en && u >= 0 && u <= 1) en = t;
      }
      return en;
    }
    proje.sokaklar.forEach(function (s) {
      delete s.cepheArasi; delete s.haritaGenislik;
      if (s.yeni) return;
      var pts = s.geo.map(function (g) { return pr.xy(g[0], g[1]); }), kum = Geo.kumulatif(pts), L = kum[kum.length - 1];
      var w = [], nokta = 0, uc = Math.min(8, L * 0.15);   // kavşak ağızları ölçülmez
      for (var m = uc; m <= L - uc; m += 2) {
        var A = Geo.cizgiNoktasi(pts, kum, Math.max(0, m - 1)), B = Geo.cizgiNoktasi(pts, kum, Math.min(L, m + 1));
        var C = Geo.cizgiNoktasi(pts, kum, m), d = Geo.mesafe(A[0], A[1], B[0], B[1]);
        if (!d) continue;
        nokta++;
        var nx = -(B[1] - A[1]) / d, ny = (B[0] - A[0]) / d;
        var ara = isin(C[0], C[1], nx, ny) + isin(C[0], C[1], -nx, -ny);
        if (ara <= 40) w.push(ara);
      }
      if (w.length < 5 || w.length < 0.2 * nokta) return;   // yeterli karşılıklı bina yok
      w.sort(function (a, b) { return a - b; });
      var ara10 = w[Math.floor(0.1 * w.length)], taban = (YOL_TIPLERI[s.tip] || ['', 7])[1];
      var bahceli = taban >= 7 ? Math.max(taban, Math.min(ara10 - 2 * ON_BAHCE, 1.5 * taban)) : taban;
      s.cepheArasi = Math.round(ara10 * 10) / 10;
      s.haritaGenislik = Math.round((ara10 <= taban ? ara10 : bahceli) * 10) / 10;
      if (s.genislikKaynak !== 'saha' && s.genislikKaynak !== 'osm' && !s.olculdu) {
        s.genislik = s.haritaGenislik; s.genislikKaynak = 'harita'; n++;
      }
    });
    return n;
  }

  // ------------------------------------------------------- kaynaklar ve sağlama

  function kaynakSay(liste, fn) {
    var o = {};
    liste.forEach(function (x) { var k = fn(x); o[k] = (o[k] || 0) + 1; });
    return o;
  }
  function katKaynagi(b) { return !b.kat ? 'tahmin' : b.katKaynak === 'saha' || b.olculdu ? 'saha' : b.katKaynak || 'osm'; }
  function genislikKaynagi(s) { return s.olculdu ? 'saha' : s.genislikKaynak || 'tahmin'; }

  // Her veri türünün kaç tanesi hangi kaynaktan geliyor + sahadaki genişliklerin haritayla farkı
  function kaynakOzeti(proje) {
    var ev = proje.binalar.filter(function (b) { return b.kullanim !== 'diger'; });
    var cift = proje.sokaklar.filter(function (s) { return s.olculdu && s.haritaGenislik; });
    var fark = cift.map(function (s) { return s.genislik - s.haritaGenislik; });
    function ort(d) { return d.length ? d.reduce(function (a, b) { return a + b; }, 0) / d.length : null; }
    return {
      kat: kaynakSay(proje.binalar, katKaynagi),
      yas: kaynakSay(ev, function (b) { return b.ibbYas ? 'ibb' : b.yasSinifi === 'bilinmiyor' || !b.yasSinifi ? 'tahmin' : 'saha'; }),
      zemin: kaynakSay(ev, function (b) { return b.zeminKaynak === 'saha' ? 'saha' : b.zeminKaynak === 'oran' ? 'oran' : 'tahmin'; }),
      genislik: kaynakSay(proje.sokaklar.filter(function (s) { return !s.yeni; }), genislikKaynagi),
      park: kaynakSay(proje.sokaklar.filter(function (s) { return !s.yeni; }), function (s) { return s.engelKaynak === 'saha' ? 'saha' : 'tahmin'; }),
      alan: kaynakSay(proje.toplanma, function (t) { return t.alanTahmini ? 'tahmin' : t.alanKaynak || 'saha'; }),
      kontrol: proje.binalar.filter(function (b) { return b.kontrol; }),
      genislikFark: { n: fark.length, ort: ort(fark), mutlak: ort(fark.map(Math.abs)) }
    };
  }

  // Öğrencinin yürüdüğü rotaların modeldeki uzunluğu ve süresi (model doğrulama tablosu)
  function rotaKontrol(proje) {
    var o = proje.olcum || { hiz: [], rota: {} };
    var h = (o.hiz || []).filter(function (x) { return x > 0; });
    var hiz = o.mesafe && h.length ? o.mesafe * h.length / h.reduce(function (a, b) { return a + b; }, 0) : null;
    return { hiz: hiz, rotalar: (proje.rotalar || []).map(function (r) {
      var i = proje.binalar.findIndex(function (b) { return b.id === r.bina; });
      var hedef = proje.toplanma.filter(function (t) { return t.id === r.hedef; });
      var sonuc = { id: r.id, bina: r.bina, hedef: hedef.length ? hedef[0].ad : r.hedef, mesafe: null, model: null, olcum: null, bekleme: 0 };
      var m = (o.rota || {})[r.id];
      if (m) { sonuc.olcum = m.sure - (m.bekleme || 0); sonuc.bekleme = m.bekleme || 0; }
      if (i < 0 || !hedef.length) return sonuc;
      var ag = Model.hazirla(Object.assign({}, proje, { toplanma: hedef }));
      var R0 = new Model.Simulasyon(ag, { tohum: 1, hasarYok: true }).R0, bg = ag.binalar[i].baglanti, ke = ag.kenarlar[bg.k];
      var d = Math.min(bg.s + R0.dist[ke.a], ke.len - bg.s + R0.dist[ke.b]);
      (ag.erisim[bg.k] || []).forEach(function (e) { d = Math.min(d, Math.abs(e.s - bg.s)); });
      if (isFinite(d)) { sonuc.mesafe = d; sonuc.model = d / (hiz || proje.parametreler.serbestHiz); }
      return sonuc;
    }) };
  }

  // ------------------------------------------------- İBB mahalle bina verisi

  // İBB Açık Veri "Mahalle Bazlı Bina Sayıları" (2017): her mahalle için yapım dönemi ve
  // kat grubu dağılımı. Satır: [ilçe, mahalle, uavt, 1980 öncesi, 1980-2000, 2000 sonrası, 1-4, 5-9, 9-19]
  var IBB = (typeof IBB_MAHALLE_BINA !== 'undefined') ? IBB_MAHALLE_BINA : [];
  var IBB_YAS = ['1980_oncesi', '1980_2000', '2000_sonrasi'];
  var IBB_KAT = [[1, 4], [5, 8], [9, 19]];   // İBB-KRDAE (2019) kat grupları

  function ibbIlceler() {
    var s = {};
    IBB.forEach(function (r) { s[r[0]] = 1; });
    return Object.keys(s).sort(function (a, b) { return a.localeCompare(b, 'tr'); });
  }
  function ibbMahalleler(ilce) {
    return IBB.filter(function (r) { return r[0] === ilce; })
      .sort(function (a, b) { return a[1].localeCompare(b[1], 'tr'); });
  }
  function ibbBul(ilce, mahalle) {
    for (var i = 0; i < IBB.length; i++) if (IBB[i][0] === ilce && IBB[i][1] === mahalle) return IBB[i];
    return null;
  }
  function katGrubu(kat) { return kat <= 4 ? 0 : kat <= 8 ? 1 : 2; }

  function agirlikliSec(r, agirlik) {
    var top = agirlik.reduce(function (a, b) { return a + b; }, 0), u = r() * top;
    for (var i = 0; i < agirlik.length; i++) { u -= agirlik[i]; if (u < 0) return i; }
    return agirlik.length - 1;
  }

  // İstatistik mod: sahada ölçülmemiş binalara, mahallenin İBB dağılımına uygun yapım dönemi
  // ve (OSM'de yoksa) kat sayısı rastgele atanır. Ölçülmüş binalara dokunulmaz.
  // Yapım dönemi sahada görülemediği için ölçülmüş binalara da İBB dağılımından verilir.
  // Zemin katı bilinmeyen konutlara, sahada görülen "zemin açık" oranı kadar rastgele atanır.
  function ibbDagilimUygula(proje, satir, tohum) {
    var r = Model.rastgele(tohum), yas = satir.slice(3, 6), kat = satir.slice(6, 9), n = 0;
    var rz = Model.rastgele(tohum + 7919);
    var zs = proje.binalar.filter(function (b) { return b.zeminKaynak === 'saha' && b.kullanim === 'konut'; });
    var zOran = zs.length >= 30 ? zs.filter(function (b) { return b.yumusakKat; }).length / zs.length : null;
    proje.binalar.forEach(function (b) {
      if (b.kullanim === 'diger') return;
      if (zOran !== null && b.kullanim === 'konut' && !b.zeminKaynak && !b.olculdu && !b.yumusakKat) {
        b.yumusakKat = rz() < zOran; b.zeminKaynak = 'oran';
      }
      var atandi = false;
      if (!b.yasSinifi || b.yasSinifi === 'bilinmiyor') {
        b.yasSinifi = IBB_YAS[agirlikliSec(r, yas)];
        b.ibbYas = true; atandi = true;
      }
      if (!b.kat) {
        var g = IBB_KAT[agirlikliSec(r, kat)];
        b.kat = g[0] + Math.floor(r() * (g[1] - g[0] + 1));
        b.katKaynak = 'ibb'; atandi = true;
      }
      if (atandi && !b.olculdu) { b.ibb = true; n++; }
    });
    proje.ibb = { ilce: satir[0], mahalle: satir[1], uavt: satir[2], tohum: tohum, atanan: n, tarih: new Date().toISOString() };
    return n;
  }

  function ibbAtamaKaldir(proje) {
    var n = 0;
    proje.binalar.forEach(function (b) {
      if (b.zeminKaynak === 'oran') { b.yumusakKat = false; delete b.zeminKaynak; }
      if (!b.ibb && !b.ibbYas) return;
      if (b.ibbYas) b.yasSinifi = 'bilinmiyor';
      if (b.katKaynak === 'ibb') { b.kat = null; b.katKaynak = 'tahmin'; }
      delete b.ibb; delete b.ibbYas;
      n++;
    });
    if (proje.ibb) proje.ibb.atanan = 0;
    return n;
  }

  // Sahada ölçülen binaların dağılımı ile İBB dağılımının karşılaştırması (yüzde)
  function ibbKarsilastir(proje, satir) {
    var yas = [0, 0, 0], kat = [0, 0, 0];
    proje.binalar.forEach(function (b) {
      if (!b.olculdu || b.kullanim === 'diger') return;
      var i = IBB_YAS.indexOf(b.yasSinifi);
      if (i >= 0 && !b.ibbYas) yas[i]++;   // İBB'den atanan yaş, İBB ile karşılaştırılmaz
      if (b.kat) kat[katGrubu(b.kat)]++;
    });
    function yuzde(d) { var t = d.reduce(function (a, b) { return a + b; }, 0); return { n: t, p: d.map(function (x) { return t ? 100 * x / t : null; }) }; }
    return { sahaYas: yuzde(yas), sahaKat: yuzde(kat), ibbYas: yuzde(satir.slice(3, 6)), ibbKat: yuzde(satir.slice(6, 9)) };
  }

  // Gündüz okulu olan ve okuldakileri kendi bahçesinde toplanan proje mi?
  function okulAyri(proje) {
    var P = proje.parametreler;
    return P.zaman === 'gunduz' && P.okulToplanma !== 'parka' && proje.binalar.some(function (b) { return b.kullanim === 'okul'; });
  }

  // Veri tamlığı özeti (Veri sekmesi için)
  function ozet(proje) {
    var P = proje.parametreler;
    var o = { bina: proje.binalar.length, binaOlculdu: 0, binaKatVar: 0, sokak: proje.sokaklar.length,
              sokakOlculdu: 0, nufus: 0, toplanma: proje.toplanma.length, kapasite: 0 };
    proje.binalar.forEach(function (b) {
      if (b.olculdu) o.binaOlculdu++;
      if (b.kat) o.binaKatVar++;
      o.nufus += nufusHesapla(b, P);
    });
    proje.sokaklar.forEach(function (s) { if (s.olculdu) o.sokakOlculdu++; });
    proje.toplanma.forEach(function (t) { o.kapasite += Math.floor(t.alan / P.kisiBasiAlan); });
    return o;
  }

  return {
    VARSAYILAN_PARAM: VARSAYILAN_PARAM, PARAM_TANIM: PARAM_TANIM,
    YOL_TIPLERI: YOL_TIPLERI, YAS_SINIFLARI: YAS_SINIFLARI, KULLANIMLAR: KULLANIMLAR,
    kopya: kopya, yeniProje: yeniProje, nufusHesapla: nufusHesapla, okulAyri: okulAyri, binaAlani: binaAlani,
    numaralandir: numaralandir, osmIndir: osmIndir, yerAra: yerAra, osmDosyasiOku: osmDosyasiOku, ornekMahalle: ornekMahalle, ornekPaylari: ornekPaylari, ORNEK_AYAR: ORNEK_AYAR, ORNEK_SINIR: ORNEK_SINIR, ORNEK_SOKAK: ORNEK_SOKAK,
    kaydetJSON: kaydetJSON, jsonOku: jsonOku, yerelKaydet: yerelKaydet, yerelYukle: yerelYukle, calismalar: calismalar, calismaSakla: calismaSakla,
    dosyaIndir: dosyaIndir, dosyaAdi: dosyaAdi, csvIndir: csvIndir, sayiTR: sayiTR,
    binaSahaCSV: binaSahaCSV, sokakSahaCSV: sokakSahaCSV, sahaCSVIceAktar: sahaCSVIceAktar,
    ibbIlceler: ibbIlceler, ibbMahalleler: ibbMahalleler, ibbBul: ibbBul,
    ibbDagilimUygula: ibbDagilimUygula, ibbAtamaKaldir: ibbAtamaKaldir, ibbKarsilastir: ibbKarsilastir,
    cepheGenislikHesapla: cepheGenislikHesapla, kaynakOzeti: kaynakOzeti, rotaKontrol: rotaKontrol,
    katKaynagi: katKaynagi, genislikKaynagi: genislikKaynagi, csvMetni: csvMetni,
    ozet: ozet
  };
})();
