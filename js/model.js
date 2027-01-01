/*
 * model.js — Tahliye modeli (simülasyonun "beyni")
 *
 * Model 4 adımda çalışır (ayrıntılar: belgeler/MODEL_ACIKLAMASI.md):
 *   1) HASAR   : Her bina için ağır hasar olasılığı hesaplanır, zar atılır. Ağır hasarlıların
 *                bir kısmı (çok ağır payı) göçer.
 *   2) ENKAZ   : Göçen binanın enkazı yola taşar; geçiş genişliği "minGecis"
 *                değerinin altına düşen sokak kesimi KAPANIR.
 *   3) ROTA    : Her kavşaktan en yakın toplanma alanına giden en kısa yol
 *                (Dijkstra algoritması) hesaplanır.
 *   4) HAREKET : Her kişi (ajan) tepki süresi kadar bekler, sonra yürür. Yürüme
 *                hızı kalabalık arttıkça Weidmann (1993) bağıntısıyla düşer.
 *
 * Aynı "tohum" sayısıyla çalıştırılan simülasyon her zaman aynı sonucu verir
 * (tekrarlanabilirlik). Farklı tohumlarla çok sayıda koşu = Monte Carlo deneyi.
 */
var Model = (function () {

  // ---------------------------------------------------------------- yardımcılar

  // Tohumlu rastgele sayı üreteci (mulberry32). Aynı tohum → aynı sayı dizisi.
  function rastgele(tohum) {
    var a = (tohum >>> 0) || 1;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Normal (Gauss) dağılımlı sayı — Box-Muller yöntemi
  function normal(r, ort, ss) {
    var u = Math.max(r(), 1e-12), v = r();
    return ort + ss * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  // Weidmann (1993) temel diyagramı: yoğunluk (kişi/m²) → hız oranı (0..1)
  var GAMMA = 1.913, RHO_MAX = 5.4, MIN_HIZ_ORANI = 0.05;
  var RHO_DUR = 3.5;   // aynı yönde yürüyenlerin bu yoğunluğu aşamaz; kuyruk geriye doğru uzar

  // Kalabalık hücreye giriş kuralı (bkz. _hucreyeGir). Aynı yöndeki kalabalık RHO_DUR'u, toplam
  // kalabalık RHO_MAX'ı aşamaz. Yönler ayrı sayıldığı için karşı yönden gelenlere her zaman yer
  // kalır; böylece karşılıklı akışta iki grup birbirini sonsuza dek beklemez.
  function weidmann(rho) {
    if (rho < 0.05) return 1;
    if (rho >= RHO_MAX) return MIN_HIZ_ORANI;
    var f = 1 - Math.exp(-GAMMA * (1 / rho - 1 / RHO_MAX));
    return Math.max(MIN_HIZ_ORANI, f);
  }

  // Bir binanın ağır hasar görme olasılığı (senaryo varsayımı)
  function hasarOlasiligi(b, P) {
    var taban = P['p_' + (b.yasSinifi || 'bilinmiyor')];
    if (taban == null) taban = P.p_bilinmiyor;
    var kat = b.kat || P.varsayilanKat;
    var p = taban * P.siddet * (1 + P.katEtkisi * Math.max(0, kat - 3));
    if (b.yumusakKat) p *= P.yumusakKatCarpani;
    return Math.min(0.95, Math.max(0, p));
  }

  // İBB ilçe kitapçığındaki mahalle "ağır + çok ağır hasarlı bina oranı"nı (0–1) tutturan
  // şiddet çarpanını ikiye bölme yöntemiyle bulur. Ulaşılamazsa null döner.
  function siddetKalibre(binalar, P, hedef) {
    if (!binalar.length) return null;
    function beklenen(s) {
      var Q = Object.assign({}, P, { siddet: s }), t = 0;
      binalar.forEach(function (b) { t += hasarOlasiligi(b, Q); });
      return t / binalar.length;
    }
    var lo = 0, hi = 50;
    if (beklenen(hi) < hedef) return null;
    for (var i = 0; i < 60; i++) {
      var m = (lo + hi) / 2;
      if (beklenen(m) < hedef) lo = m; else hi = m;
    }
    return (lo + hi) / 2;
  }

  // ------------------------------------------------------------ ağ hazırlığı

  // Proje verisini (enlem/boylam) hesaplamaya uygun ağ yapısına çevirir.
  function hazirla(proje) {
    var P = proje.parametreler;
    var sx = 0, sy = 0;
    proje.dugumler.forEach(function (d) { sx += d.lat; sy += d.lng; });
    var nD = proje.dugumler.length;
    var proj = new Geo.Projeksiyon(sx / nD, sy / nD);

    var ag = {
      proj: proj, P: P,
      dugumler: [], dugumIndeks: {}, komsu: [],
      kenarlar: [], binalar: [], toplanma: [],
      hucreSayisi: 0, erisim: []
    };

    proje.dugumler.forEach(function (d, i) {
      ag.dugumIndeks[d.id] = i;
      ag.dugumler.push({ id: d.id, xy: proj.xy(d.lat, d.lng) });
      ag.komsu.push([]);
    });

    // Sokak kesimleri (kenarlar) ve yoğunluk hücreleri
    var hucreBoy = P.hucreBoyu;
    proje.sokaklar.forEach(function (s, k) {
      var pts = s.geo.map(function (g) { return proj.xy(g[0], g[1]); });
      var kum = Geo.kumulatif(pts);
      var len = Math.max(kum[kum.length - 1], 0.5);
      var hs = Math.max(1, Math.round(len / hucreBoy));
      var ke = {
        id: s.id, k: k, a: ag.dugumIndeks[s.a], b: ag.dugumIndeks[s.b],
        pts: pts, kum: kum, len: len,
        genislik: s.genislik,
        gecilebilir: Math.max(0.5, s.genislik - (s.engel || 0)),
        hizK: s.tip === 'steps' ? P.merdivenHizCarpani : 1,
        kapali: !!s.kapali,
        hucreBas: ag.hucreSayisi, hucreSay: hs, hucreUz: len / hs
      };
      ag.hucreSayisi += hs;
      ag.kenarlar.push(ke);
      ag.erisim.push(null);
      if (ke.a !== ke.b) {
        ag.komsu[ke.a].push({ k: k, m: ke.b });
        ag.komsu[ke.b].push({ k: k, m: ke.a });
      }
    });

    // Kenarlar için basit ızgara indeksi (yakın sokak aramasını hızlandırır)
    var IZ = 50, izgara = {};
    ag.kenarlar.forEach(function (ke) {
      var minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
      ke.pts.forEach(function (p) {
        minx = Math.min(minx, p[0]); maxx = Math.max(maxx, p[0]);
        miny = Math.min(miny, p[1]); maxy = Math.max(maxy, p[1]);
      });
      for (var gx = Math.floor(minx / IZ); gx <= Math.floor(maxx / IZ); gx++) {
        for (var gy = Math.floor(miny / IZ); gy <= Math.floor(maxy / IZ); gy++) {
          var key = gx + ',' + gy;
          (izgara[key] = izgara[key] || []).push(ke.k);
        }
      }
    });
    function yakinKenarlar(x, y, r) {
      var sonuc = {}, liste = [];
      for (var gx = Math.floor((x - r) / IZ); gx <= Math.floor((x + r) / IZ); gx++) {
        for (var gy = Math.floor((y - r) / IZ); gy <= Math.floor((y + r) / IZ); gy++) {
          (izgara[gx + ',' + gy] || []).forEach(function (k) {
            if (!sonuc[k]) { sonuc[k] = 1; liste.push(k); }
          });
        }
      }
      return liste;
    }
    function enYakinKenar(x, y, kosul) {
      var en = null;
      for (var r = 60; r <= 3000 && !en; r *= 2) {
        yakinKenarlar(x, y, r).forEach(function (k) {
          var ke = ag.kenarlar[k];
          if (kosul && !kosul(ke)) return;
          var y2 = Geo.cizgiyeYakin(x, y, ke.pts, ke.kum);
          if (!en || y2.d < en.d) { en = y2; en.k = k; }
        });
      }
      return en;
    }
    ag.enYakinKenar = enYakinKenar;

    // Binalar
    proje.binalar.forEach(function (b, i) {
      var poly = b.poly.map(function (g) { return proj.xy(g[0], g[1]); });
      var merkez = Geo.poligonMerkez(poly);
      var kat = b.kat || P.varsayilanKat;
      var H = kat * P.katYuksekligi;
      var bg = enYakinKenar(merkez[0], merkez[1]);
      var bina = {
        id: b.id, i: i, poly: poly, merkez: merkez, kat: kat, H: H,
        nufus: Veri.nufusHesapla(b, P),
        pHasar: hasarOlasiligi(b, P),
        baglanti: bg ? { k: bg.k, s: bg.s, d: bg.d } : null,
        yakin: []
      };
      // Enkazın ulaşabileceği sokak kesimleri: cephe-yol ekseni uzaklığı (f)
      var menzil = P.enkazOrani * H + 20;
      yakinKenarlar(merkez[0], merkez[1], menzil + 40).forEach(function (k) {
        var ke = ag.kenarlar[k], en = null;
        poly.forEach(function (p) {
          var y2 = Geo.cizgiyeYakin(p[0], p[1], ke.pts, ke.kum);
          if (!en || y2.d < en.d) en = y2;
        });
        if (en && en.d <= menzil) {
          // taraf: binanın sokak ekseninin hangi yanında olduğu (merkeze göre)
          var ym = Geo.cizgiyeYakin(merkez[0], merkez[1], ke.pts, ke.kum);
          bina.yakin.push({ k: k, f: en.d, s: en.s, taraf: ym.taraf });
        }
      });
      ag.binalar.push(bina);
    });

    // Örnek mahallede parkın şekli bellidir: kenarı hangi sokaklara bakıyorsa oradan girilir.
    // Uzun bir park daha çok sokağa değer. Hiçbir sokağa değmiyorsa yukarıdaki genel kural kalır.
    function sinirGirisleri(t, xy, genel, acik) {
      var h = t.poly[0].map(function (g) { return proj.xy(g[0], g[1]); }), c = h.concat([h[0]]), kum = Geo.kumulatif(c), R = 0, l = [];
      h.forEach(function (p) { R = Math.max(R, Geo.mesafe(p[0], p[1], xy[0], xy[1])); });
      function icinde(x, y) {
        for (var i = 0, j = h.length - 1, ic = false; i < h.length; j = i++) if ((h[i][1] > y) !== (h[j][1] > y) && x < (h[j][0] - h[i][0]) * (y - h[i][1]) / (h[j][1] - h[i][1]) + h[i][0]) ic = !ic;
        return ic;
      }
      yakinKenarlar(xy[0], xy[1], R + 20).forEach(function (k) {
        var ke = ag.kenarlar[k], S = [];
        if (!acik(ke)) return;
        for (var s = 1; s < ke.len; s += 2) {
          var p = Geo.cizgiNoktasi(ke.pts, ke.kum, s);
          if (icinde(p[0], p[1]) || Geo.cizgiyeYakin(p[0], p[1], c, kum).d <= ke.genislik / 2 + 4) S.push(s);
        }
        if (S.length) l.push({ k: k, s: S[Math.floor(S.length / 2)], d: 0 });
      });
      return l.length ? l : genel;
    }

    // Toplanma alanları: açık alanlara (park, meydan) çevredeki tüm sokaklardan
    // girilebilir; "tek giriş" işaretliyse yalnızca en yakın sokaktan girilir.
    proje.toplanma.forEach(function (t, i) {
      var xy = proj.xy(t.lat, t.lng);
      var acik = function (ke) { return ke.a !== ke.b; };
      var en = enYakinKenar(xy[0], xy[1], acik);
      var girisler = en ? [{ k: en.k, s: en.s, d: en.d }] : [];
      var r = t.tekGiris ? 0 : Math.sqrt(t.alan) * 0.6 + 15;   // alanın çevresini kapsayan yarıçap
      if (en && r > 0) {
        yakinKenarlar(xy[0], xy[1], r).forEach(function (k) {
          var ke = ag.kenarlar[k];
          if (k === en.k || !acik(ke)) return;
          var y2 = Geo.cizgiyeYakin(xy[0], xy[1], ke.pts, ke.kum);
          if (y2.d <= r) girisler.push({ k: k, s: y2.s, d: y2.d });
        });
      }
      if (t.sinirGiris && t.poly && !t.tekGiris) girisler = sinirGirisleri(t, xy, girisler, acik);
      ag.toplanma.push({
        id: t.id, ad: t.ad, i: i, xy: xy, alan: t.alan,
        kapasite: Math.floor(t.alan / P.kisiBasiAlan),
        girisler: girisler
      });
      girisler.forEach(function (g) { (ag.erisim[g.k] = ag.erisim[g.k] || []).push({ hedef: i, s: g.s }); });
    });

    // Sık kullanılan kenar bilgileri hız için düz dizilerde de tutulur
    var nK = ag.kenarlar.length;
    ag.kBas = new Int32Array(nK); ag.kSay = new Int32Array(nK);
    ag.kUz = new Float64Array(nK); ag.kLen = new Float64Array(nK);
    ag.kA = new Int32Array(nK); ag.kB = new Int32Array(nK);
    ag.kenarlar.forEach(function (ke, k) {
      ag.kBas[k] = ke.hucreBas; ag.kSay[k] = ke.hucreSay; ag.kUz[k] = ke.hucreUz;
      ag.kLen[k] = ke.len; ag.kA[k] = ke.a; ag.kB[k] = ke.b;
    });

    ag.toplamNufus = ag.binalar.reduce(function (t, b) { return t + b.nufus; }, 0);
    return ag;
  }

  // ------------------------------------------------------ hasar ve enkaz örneği

  function hasarOrnekle(ag, r, hasarYok) {
    var P = ag.P, nB = ag.binalar.length, nK = ag.kenarlar.length;
    var yikik = new Uint8Array(nB);    // çok ağır hasar: bina göçer, enkaz yola taşar
    var agir = new Uint8Array(nB);     // ağır hasar: bina ayakta kalır, içindekiler tahliye olur
    var hucreGen = new Float32Array(ag.hucreSayisi);
    var hucreHiz = new Float32Array(ag.hucreSayisi);
    var bloklar = new Array(nK);       // kenar → kapanma noktaları (m)
    var kenarKapali = new Uint8Array(nK);
    var kenarEnkazli = new Uint8Array(nK);

    ag.kenarlar.forEach(function (ke) {
      for (var c = 0; c < ke.hucreSay; c++) {
        hucreGen[ke.hucreBas + c] = ke.gecilebilir;
        hucreHiz[ke.hucreBas + c] = ke.hizK;
      }
      if (ke.kapali) { bloklar[ke.k] = [ke.len / 2]; kenarKapali[ke.k] = 1; }
    });

    if (!hasarYok) {
      // Tek zar: u < p × pay → çok ağır (göçme); u < p → ağır. (İBB-KRDAE 2019'da yalnızca
      // çok ağır hasarlı binaların yolu kapatacağı kabul edilir.)
      ag.binalar.forEach(function (b, i) {
        var u = r();
        if (u < b.pHasar * P.cokAgirPayi) yikik[i] = 1;
        else if (u < b.pHasar) agir[i] = 1;
      });

      // Her kenar için enkaz taşma kayıtları: {s, taşma, taraf}
      var kayit = new Array(nK);
      ag.binalar.forEach(function (b, i) {
        if (!yikik[i]) return;
        var menzil = P.enkazOrani * b.H;  // enkaz yayılma mesafesi
        b.yakin.forEach(function (y) {
          var ke = ag.kenarlar[y.k];
          var cekme = Math.max(0, y.f - ke.genislik / 2); // cephe ile yol kenarı arası
          var tasma = Math.min(menzil - cekme, ke.genislik);
          if (tasma > 0) (kayit[y.k] = kayit[y.k] || []).push({ s: y.s, t: tasma, taraf: y.taraf });
        });
      });

      kayit.forEach(function (liste, k) {
        if (!liste) return;
        var ke = ag.kenarlar[k];
        kenarEnkazli[k] = 1;
        liste.forEach(function (a) {
          // Aynı noktada karşı taraftan gelen en büyük taşma (±15 m içinde)
          var karsi = 0;
          liste.forEach(function (b2) {
            if (b2.taraf !== a.taraf && Math.abs(b2.s - a.s) < 15) karsi = Math.max(karsi, b2.t);
          });
          var kalan = ke.gecilebilir - a.t - karsi;   // enkazdan sonra kalan geçiş genişliği
          var c = ke.hucreBas + Math.min(ke.hucreSay - 1, Math.floor(a.s / ke.hucreUz));
          hucreHiz[c] = ke.hizK * P.enkazHizCarpani;
          hucreGen[c] = Math.max(0.5, Math.min(hucreGen[c], kalan));
          if (kalan < P.minGecis) {
            (bloklar[k] = bloklar[k] || []).push(a.s);
            kenarKapali[k] = 1;
          }
        });
      });
    }
    return {
      yikik: yikik, agir: agir, hucreGen: hucreGen, hucreHiz: hucreHiz,
      bloklar: bloklar, kenarKapali: kenarKapali, kenarEnkazli: kenarEnkazli
    };
  }

  // Kenar üzerinde s1 ile s2 arasında kapanma noktası var mı?
  function arasiKapali(bloklar, k, s1, s2) {
    var l = bloklar[k];
    if (!l) return false;
    var lo = Math.min(s1, s2), hi = Math.max(s1, s2);
    for (var i = 0; i < l.length; i++) if (l[i] >= lo && l[i] <= hi) return true;
    return false;
  }

  // ---------------------------------------------------------------- Dijkstra

  // Tüm kavşaklardan en yakın toplanma alanına uzaklık + "sonraki adım" tablosu.
  // hasar=null ise sağlam ağ (deprem öncesi bilinen yollar) kullanılır.
  function rotaTablosu(ag, hasar) {
    var n = ag.dugumler.length;
    var dist = new Float64Array(n).fill(Infinity);
    var viaK = new Int32Array(n).fill(-1);     // izlenecek kenar
    var viaY = new Int8Array(n);               // +1: a→b, -1: b→a
    var viaH = new Int32Array(n).fill(-1);     // bu kenar son kenarsa hedef alan
    var viaS = new Float32Array(n);            // hedefin kenar üzerindeki konumu
    var P = ag.P;

    function maliyet(k) {
      var ke = ag.kenarlar[k];
      var c = ke.len / ke.hizK;
      if (hasar && hasar.kenarEnkazli[k]) c = ke.len / (ke.hizK * P.enkazHizCarpani);
      return c;
    }
    function kapali(k, s1, s2) {
      if (hasar) return arasiKapali(hasar.bloklar, k, s1, s2);
      return ag.kenarlar[k].kapali;
    }

    // İkili yığın (öncelik kuyruğu)
    var yigin = [], yd = [];
    function ekle(d, v) {
      yigin.push(v); yd.push(d);
      var i = yigin.length - 1;
      while (i > 0) {
        var p = (i - 1) >> 1;
        if (yd[p] <= yd[i]) break;
        var t = yigin[p]; yigin[p] = yigin[i]; yigin[i] = t;
        t = yd[p]; yd[p] = yd[i]; yd[i] = t; i = p;
      }
    }
    function al() {
      var v = yigin[0], d = yd[0];
      var sv = yigin.pop(), sd = yd.pop();
      if (yigin.length) {
        yigin[0] = sv; yd[0] = sd;
        var i = 0, L = yigin.length;
        for (;;) {
          var l = 2 * i + 1, r = l + 1, m = i;
          if (l < L && yd[l] < yd[m]) m = l;
          if (r < L && yd[r] < yd[m]) m = r;
          if (m === i) break;
          var t = yigin[m]; yigin[m] = yigin[i]; yigin[i] = t;
          t = yd[m]; yd[m] = yd[i]; yd[i] = t; i = m;
        }
      }
      return [d, v];
    }

    // Kaynaklar: toplanma alanı girişlerinin bulunduğu kenarların iki ucu
    ag.toplanma.forEach(function (t) {
      t.girisler.forEach(function (g) {
        var ke = ag.kenarlar[g.k], s = g.s;
        var oran = maliyet(ke.k) / ke.len;
        if (!kapali(ke.k, 0, s) && s * oran < dist[ke.a]) {
          dist[ke.a] = s * oran; viaK[ke.a] = ke.k; viaY[ke.a] = 1; viaH[ke.a] = t.i; viaS[ke.a] = s;
          ekle(dist[ke.a], ke.a);
        }
        if (!kapali(ke.k, s, ke.len) && (ke.len - s) * oran < dist[ke.b]) {
          dist[ke.b] = (ke.len - s) * oran; viaK[ke.b] = ke.k; viaY[ke.b] = -1; viaH[ke.b] = t.i; viaS[ke.b] = s;
          ekle(dist[ke.b], ke.b);
        }
      });
    });

    while (yigin.length) {
      var it = al(), d = it[0], u = it[1];
      if (d > dist[u]) continue;
      var kl = ag.komsu[u];
      for (var j = 0; j < kl.length; j++) {
        var k = kl[j].k, m = kl[j].m;
        if (hasar ? hasar.kenarKapali[k] : ag.kenarlar[k].kapali) continue;
        var nd = d + maliyet(k);
        if (nd < dist[m]) {
          dist[m] = nd; viaK[m] = k;
          viaY[m] = (ag.kenarlar[k].a === m) ? 1 : -1;
          viaH[m] = -1;
          ekle(nd, m);
        }
      }
    }
    return { dist: dist, viaK: viaK, viaY: viaY, viaH: viaH, viaS: viaS };
  }

  // Gerçek depremde binadan çıkış: 2011 Tohoku depreminde (Japonya) insanların %14'ü hemen, %66'sı ilk
  // 20 dakikada yola çıktı (Yun ve Hamada, 2015; aktaran Chen vd., 2022). Kalan %34'ün 20–60. dakikalar
  // arasında çıktığı ve ara değerlerin doğrusal olduğu varsayılır.
  // u: 0–1 arası rastgele sayı → saniye
  function gercekCikis(u) {
    if (u < 0.14) return 0;
    if (u < 0.66) return 1200 * (u - 0.14) / 0.52;
    return 1200 + 2400 * (u - 0.66) / 0.34;
  }

  // ------------------------------------------------------------- simülasyon

  var BEKLIYOR = 0, CIKIYOR = 1, YOLDA = 2, ULASTI = 3, MAHSUR = 4;

  function Simulasyon(ag, ayar) {
    var P = ag.P;
    this.ag = ag;
    this.P = P;
    this.t = 0;
    this.tohum = ayar.tohum;
    var r = this.r = rastgele(ayar.tohum);
    this.hasarYok = !!ayar.hasarYok;
    this.hasar = hasarOrnekle(ag, r, this.hasarYok);
    this.R0 = rotaTablosu(ag, null);         // deprem öncesi bilinen yollar
    this.R1 = rotaTablosu(ag, this.hasar);   // depremden sonraki gerçek durum

    // Ajanları (kişileri) oluştur
    var say = 0, enkazAlti = 0, yikik = this.hasar.yikik;
    ag.binalar.forEach(function (b, i) {
      if (yikik[i]) enkazAlti += b.nufus; else say += b.nufus;
    });
    this.N = say;
    this.enkazAlti = enkazAlti;
    this.durum = new Uint8Array(say);
    this.bina = new Int32Array(say);
    this.tepki = new Float32Array(say);
    this.hiz = new Float32Array(say);
    this.kenar = new Int32Array(say).fill(-1);
    this.yon = new Int8Array(say);
    this.s = new Float64Array(say);          // kenar üzerindeki konum (m) — hücre sınırları için tam hassasiyet gerekir
    this.hedef = new Int32Array(say).fill(-1);
    this.hedefS = new Float64Array(say);
    this.bilgili = new Uint8Array(say);
    this.bagKalan = new Float32Array(say);
    this.varis = new Float32Array(say).fill(-1);
    this.yurunen = new Float32Array(say);

    var a = 0, self = this, gercek = P.cikisDagilimi === 'gercek';
    this.maxSure = gercek ? Math.max(P.maxSure, 5400) : P.maxSure;
    ag.binalar.forEach(function (b, i) {
      if (yikik[i]) return;
      for (var j = 0; j < b.nufus; j++, a++) {
        self.bina[a] = i;
        var u = r();
        self.tepki[a] = gercek ? gercekCikis(u) : P.tepkiMin + u * (P.tepkiMax - P.tepkiMin);
        var v = r() < P.yasliOrani ? P.serbestHiz * P.yasliHizCarpani
                                   : normal(r, P.serbestHiz, P.hizSapma);
        self.hiz[a] = Math.max(0.4, Math.min(2.2, v));
        self.bagKalan[a] = b.baglanti ? b.baglanti.d : 0;
        if (!b.baglanti) self.durum[a] = MAHSUR;
      }
    });
    this.tamBilgi = P.rotaBilgisi === 'tam';

    // İstatistikler
    var nK = ag.kenarlar.length;
    this.hkA = new Int32Array(ag.hucreSayisi);     // hücredeki kişi: a→b yönünde yürüyen
    this.hkE = new Int32Array(ag.hucreSayisi);     // hücredeki kişi: b→a yönünde yürüyen
    this.hucreOran = new Float32Array(ag.hucreSayisi).fill(1);
    this.hucreYog = new Float32Array(ag.hucreSayisi);
    this.kenarMaxYog = new Float32Array(nK);
    this.kenarGecis = new Int32Array(nK);
    this.kenarSikisik = new Float32Array(nK);      // yoğunluk > 2 kişi/m² süresi (sn)
    this.toplanmaGelen = new Int32Array(ag.toplanma.length);
    this.binaVarisTop = new Float64Array(ag.binalar.length);
    this.binaVarisSay = new Int32Array(ag.binalar.length);
    this.binaMahsur = new Int32Array(ag.binalar.length);
    this.ulasan = 0;
    this.mahsur = 0;
    this.egri = [0];               // her 10 sn'de tahliye yüzdesi

    // Hız için (sonucu değiştirmez): önü dolu olduğu için duran kişinin durumu her saniye baştan
    // hesaplanmaz; yalnızca beklediği hücrede yer açılıp açılmadığına bakılır.
    this.bekler = new Int32Array(say).fill(-1);    // yer açılmasını beklediği hücre (-1: beklemiyor)
    this.bekYon = new Int8Array(say);              // beklediği hücreye hangi yönde gireceği
    // Hücre içinde yürüyen kişinin hücresi, önündeki hücre ve hücre sınırı da akılda tutulur.
    this.buHucre = new Int32Array(say).fill(-1);   // -1: baştan hesaplanacak
    this.onHucre = new Int32Array(say);
    this.hucreSon = new Float64Array(say);
    this.ayrilan = [];                             // bu saniye yoldan ayrılanlar; sonraki saniyenin başında hücreden düşülür
    this.bekMesafe = new Float64Array(say);        // beklerken her saniye yürünen yola eklenen pay
    this.enCokAyni = new Int32Array(ag.hucreSayisi);    // hücreye giriş sınırı: aynı yöndeki kişi
    this.enCokToplam = new Int32Array(ag.hucreSayisi);  // hücreye giriş sınırı: toplam kişi
    for (var kk = 0; kk < nK; kk++) {
      for (var h = ag.kBas[kk]; h < ag.kBas[kk] + ag.kSay[kk]; h++) {
        var alan = (ag.kUz[kk] > 3 ? ag.kUz[kk] : 3) * this.hasar.hucreGen[h];
        this.enCokAyni[h] = kisiSiniri(alan, RHO_DUR);
        this.enCokToplam[h] = kisiSiniri(alan, RHO_MAX);
      }
    }
    this.ilkSecim = [];            // bina başına ilk yön seçimi (o binadaki herkes için aynıdır)

    // Bekleyenler tepki sürelerine göre sıralanır; süresi dolan "aktif" listesine geçer
    this.aktif = [];
    // Kişiler yola çıkış sırasına göre numaralanır (bellekte yan yana dururlar, hesap hızlanır).
    var sira = [], tepki = this.tepki, kalanlar = [];
    for (var i = 0; i < say; i++) {
      if (this.durum[i] === MAHSUR) { this._mahsurYap(i); kalanlar.push(i); } else sira.push(i);
    }
    sira.sort(function (x, y) { return tepki[x] - tepki[y]; });
    this.siraSay = sira.length;
    var yeniSira = Int32Array.from(sira.concat(kalanlar));
    ['durum', 'bina', 'tepki', 'hiz', 'bagKalan'].forEach(function (ad) {
      var eski = self[ad], yeni = new eski.constructor(say);
      for (var y = 0; y < say; y++) yeni[y] = eski[yeniSira[y]];
      self[ad] = yeni;
    });
    this.yeniNo = new Int32Array(say);             // bina sırasındaki kişi → numarası
    for (i = 0; i < say; i++) this.yeniNo[yeniSira[i]] = i;
    this.siraPos = 0;
    this.bitti = this.siraSay === 0;
    this.kapananSokak = 0;
    for (var k = 0; k < nK; k++) if (this.hasar.kenarKapali[k] && !ag.kenarlar[k].kapali) this.kapananSokak++;
  }

  // n / alan < sinir koşulunu sağlamayan en küçük kişi sayısı: hücrede bundan az kişi varsa girilebilir
  function kisiSiniri(alan, sinir) {
    if (!(alan > 0)) return 0;
    var n = Math.ceil(sinir * alan);
    while (n > 0 && !((n - 1) / alan < sinir)) n--;
    while (n / alan < sinir) n++;
    return n;
  }

  Simulasyon.prototype._mahsurYap = function (i) {
    this.durum[i] = MAHSUR;
    this.mahsur++;
    this.binaMahsur[this.bina[i]]++;
  };

  Simulasyon.prototype._ulas = function (i, t) {
    this.durum[i] = ULASTI;
    this.varis[i] = t;
    this.ulasan++;
    this.toplanmaGelen[this.hedef[i]]++;
    this.binaVarisTop[this.bina[i]] += t;
    this.binaVarisSay[this.bina[i]]++;
  };

  // i kişisi yon yönünde c hücresine girebilir mi? Girebilirse hücre sayaçları güncellenir.
  // Kural: aynı yöndeki yoğunluk < RHO_DUR ve toplam yoğunluk < RHO_MAX (sınırlar kişi sayısına çevrilmiştir).
  Simulasyon.prototype._hucreyeGir = function (i, c, yon) {
    if ((yon > 0 ? this.hkA[c] : this.hkE[c]) >= this.enCokAyni[c] ||
        this.hkA[c] + this.hkE[c] >= this.enCokToplam[c]) return false;
    if (yon > 0) this.hkA[c]++; else this.hkE[c]++;
    return true;
  };
  Simulasyon.prototype._hucredenCik = function (c, yon) {
    if (yon > 0) this.hkA[c]--; else this.hkE[c]--;
  };

  // Kişiyi bir kenara yerleştirir. Sokak girişi aşırı kalabalıksa kişi kavşakta bekler.
  Simulasyon.prototype._kenaraGir = function (i, k, yon, hedef, hedefS, kontrol) {
    var ke = this.ag.kenarlar[k];
    if (kontrol) {
      var c = ke.hucreBas + (yon > 0 ? 0 : ke.hucreSay - 1);
      if (!this._hucreyeGir(i, c, yon)) { this.bekler[i] = c; this.bekYon[i] = yon; return false; }
    }
    this.kenar[i] = k; this.yon[i] = yon;
    this.s[i] = yon > 0 ? 0 : ke.len;
    this.hedef[i] = hedef; this.hedefS[i] = hedefS;
    this.kenarGecis[k]++;
    return true;
  };

  // Kavşaktaki karar: hangi sokağa girilecek?
  Simulasyon.prototype._dugumKarari = function (i, n) {
    var R = (this.tamBilgi || this.bilgili[i]) ? this.R1 : this.R0;
    var k = R.viaK[n];
    if (!this.tamBilgi && !this.bilgili[i]) {
      // Bilinen yol kapalıysa kişi bunu kavşakta görür ve yeni rota bulur
      var kapali = k < 0;
      if (!kapali) {
        var ke = this.ag.kenarlar[k];
        var son = R.viaH[n] >= 0 ? R.viaS[n] : (R.viaY[n] > 0 ? ke.len : 0);
        kapali = arasiKapali(this.hasar.bloklar, k, R.viaY[n] > 0 ? 0 : ke.len, son);
      }
      if (kapali) { this.bilgili[i] = 1; R = this.R1; k = R.viaK[n]; }
    }
    if (k < 0) { this._mahsurYap(i); return 'mahsur'; }
    var ok = this._kenaraGir(i, k, R.viaY[n], R.viaH[n], R.viaH[n] >= 0 ? R.viaS[n] : -1, true);
    return ok ? 'tamam' : 'bekle';
  };

  // Binadan çıkıp sokağa ulaşanların ilk yön seçimi. Aynı binadaki herkes için aynıdır, bir kez hesaplanır.
  Simulasyon.prototype._ilkSecim = function (bi) {
    if (this.ilkSecim[bi]) return this.ilkSecim[bi];
    var b = this.ag.binalar[bi], bilgili = 0;
    var k = b.baglanti.k, s0 = b.baglanti.s, ke = this.ag.kenarlar[k];
    var bl = this.hasar.bloklar, erisim = this.ag.erisim[k] || [];

    // Seçenekler: kesimin a ucuna, b ucuna ya da doğrudan bu kesimdeki toplanma alanına git.
    // engelGor=true ise kişinin kendi sokağındaki enkaz (gözle görülen) hesaba katılır.
    function adaylar(R2, engelGor) {
      var l = [];
      if (isFinite(R2.dist[ke.a]) && !(engelGor && arasiKapali(bl, k, 0, s0)))
        l.push({ c: s0 + R2.dist[ke.a], yon: -1, hedef: -1 });
      if (isFinite(R2.dist[ke.b]) && !(engelGor && arasiKapali(bl, k, s0, ke.len)))
        l.push({ c: ke.len - s0 + R2.dist[ke.b], yon: 1, hedef: -1 });
      erisim.forEach(function (e) {
        if (!(engelGor && arasiKapali(bl, k, s0, e.s)))
          l.push({ c: Math.abs(e.s - s0), yon: e.s >= s0 ? 1 : -1, hedef: e.hedef, hs: e.s });
      });
      l.sort(function (x, y) { return x.c - y.c; });
      return l;
    }

    var sec;
    if (this.tamBilgi) {
      sec = adaylar(this.R1, true)[0];
    } else {
      // Kişi deprem öncesi bildiği yolu seçer; o yön enkazla kapalıysa bunu görür
      // ve gerçek duruma göre (R1) yeni rota belirler.
      var tercih = adaylar(this.R0, false)[0];
      var acik = adaylar(this.R0, true)[0];
      if (tercih && acik && tercih.yon === acik.yon && tercih.hedef === acik.hedef && tercih.c === acik.c) {
        sec = tercih;
      } else {
        bilgili = 1;
        sec = adaylar(this.R1, true)[0];
      }
    }
    var c = ke.hucreBas + Math.min(ke.hucreSay - 1, Math.floor(s0 / ke.hucreUz));
    return (this.ilkSecim[bi] = { sec: sec, bilgili: bilgili, c: c });
  };

  // Binadan çıkıp sokağa ulaşan kişi yola katılır
  Simulasyon.prototype._baslangic = function (i) {
    var bi = this.bina[i], b = this.ag.binalar[bi], ilk = this._ilkSecim(bi), sec = ilk.sec;
    var k = b.baglanti.k, s0 = b.baglanti.s;
    if (ilk.bilgili) this.bilgili[i] = 1;
    if (!sec) { this._mahsurYap(i); return; }
    // Kapının önündeki yol parçası çok kalabalıksa kişi binanın girişinde bekler
    if (!this._hucreyeGir(i, ilk.c, sec.yon)) return;
    this.yurunen[i] += b.baglanti.d;
    this.kenar[i] = k; this.yon[i] = sec.yon; this.s[i] = s0;
    this.hedef[i] = sec.hedef; this.hedefS[i] = sec.hedef >= 0 ? sec.hs : -1;
    this.kenarGecis[k]++;
    this.durum[i] = YOLDA;
  };

  // Simülasyonu dt saniye ilerletir
  Simulasyon.prototype.adim = function () {
    if (this.bitti) return true;
    var ag = this.ag, P = this.P, dt = 1, t = this.t;
    var hkA = this.hkA, hkE = this.hkE, ho = this.hucreOran, hy = this.hucreYog;
    var hg = this.hasar.hucreGen, hh = this.hasar.hucreHiz;
    var kBas = ag.kBas, kSay = ag.kSay, kUz = ag.kUz, kLen = ag.kLen, kA = ag.kA, kB = ag.kB;
    var durum = this.durum, kenar = this.kenar, yon = this.yon, s = this.s, hiz = this.hiz;
    var hedef = this.hedef, hedefS = this.hedefS, yurunen = this.yurunen;
    var bekler = this.bekler, bekYon = this.bekYon, bekMesafe = this.bekMesafe;
    var buHucre = this.buHucre, onHucre = this.onHucre, hucreSon = this.hucreSon, ayrilan = this.ayrilan, h, v, m;
    var enCokAyni = this.enCokAyni, enCokToplam = this.enCokToplam;
    var siraSay = this.siraSay, tepki = this.tepki, aktif = this.aktif, i, j, k, c;

    // 0) Tepki süresi dolanlar binadan çıkmaya başlar
    while (this.siraPos < siraSay && tepki[this.siraPos] <= t + dt) {
      i = this.siraPos++;
      durum[i] = CIKIYOR;
      aktif.push(i);
    }

    // 1) Hücre yoğunlukları (kişi/m²) ve Weidmann hız oranları
    for (j = 0; j < ayrilan.length; j += 2) this._hucredenCik(ayrilan[j], ayrilan[j + 1]);
    ayrilan.length = 0;
    for (k = 0; k < kBas.length; k++) {
      var mx = 0, bitis = kBas[k] + kSay[k], uz = kUz[k] > 3 ? kUz[k] : 3;
      for (c = kBas[k]; c < bitis; c++) {
        var n = hkA[c] + hkE[c];
        if (n === 0) { ho[c] = 1; hy[c] = 0; continue; }
        var rho = n / (uz * hg[c]);
        hy[c] = rho;
        ho[c] = weidmann(rho);
        if (rho > mx) mx = rho;
      }
      if (mx > this.kenarMaxYog[k]) this.kenarMaxYog[k] = mx;
      if (mx > 2) this.kenarSikisik[k] += dt;
    }

    // 2) Kişileri hareket ettir
    var kalan = 0;                 // aktif listesi yerinde kısaltılır, sıra değişmez
    for (j = 0; j < aktif.length; j++) {
      i = aktif[j];
      if (durum[i] === CIKIYOR) {
        this.bagKalan[i] -= hiz[i] * dt;
        if (this.bagKalan[i] <= 0) this._baslangic(i);
        if (durum[i] === CIKIYOR || durum[i] === YOLDA) aktif[kalan++] = i;
        continue;
      }
      if (durum[i] !== YOLDA) continue;

      // Beklediği hücre hâlâ doluysa yerinde kalır
      c = bekler[i];
      if (c >= 0) {
        if ((bekYon[i] > 0 ? hkA[c] : hkE[c]) >= enCokAyni[c] || hkA[c] + hkE[c] >= enCokToplam[c]) {
          yurunen[i] += bekMesafe[i];
          aktif[kalan++] = i;
          continue;
        }
        bekler[i] = -1;
      }

      // Bu saniyede hücresinin dışına çıkmayacaksa yalnızca konumu değişir
      h = buHucre[i];
      if (h >= 0) {
        k = onHucre[i];
        v = hiz[i] * (ho[h] < ho[k] ? ho[h] : ho[k]) * hh[h] * dt;
        m = Math.abs(hucreSon[i] - s[i]);
        if (v < m) {
          s[i] += yon[i] * v;
          yurunen[i] += v;
          if (m - v < 1e-6) buHucre[i] = -1;
          aktif[kalan++] = i;
          continue;
        }
        buHucre[i] = -1;
      }

      // Kişi hücre hücre ilerler. Önündeki hücre dolmuşsa (≥ RHO_DUR) hücre sınırında durur;
      // böylece kuyruk kavşakta yığılmak yerine sokak boyunca geriye doğru uzar.
      var kalanZaman = dt, dongu = 0;
      while (kalanZaman > 1e-6 && dongu++ < 24) {
        k = kenar[i];
        var ilk = kBas[k], hs = kSay[k], uzc = kUz[k];
        c = (s[i] / uzc) | 0;
        if (c >= hs) c = hs - 1;
        var cn = yon[i] > 0 ? (c + 1 < hs ? c + 1 : c) : (c > 0 ? c - 1 : 0);
        // Hız: bulunduğu hücre ile önündeki hücreden hangisi daha kalabalıksa ona göre (Weidmann)
        var oran = ho[ilk + c] < ho[ilk + cn] ? ho[ilk + c] : ho[ilk + cn];
        v = hiz[i] * oran * hh[ilk + c];
        var son = hedef[i] >= 0 ? hedefS[i] : (yon[i] > 0 ? kLen[k] : 0);
        var sinir = yon[i] > 0 ? (c + 1 < hs ? Math.min((c + 1) * uzc, son) : son)
                               : (c > 0 ? Math.max(c * uzc, son) : son);
        var mesafe = sinir > s[i] ? sinir - s[i] : s[i] - sinir;
        var gidilebilir = v * kalanZaman;
        if (gidilebilir < mesafe) {
          s[i] += yon[i] * gidilebilir;
          yurunen[i] += gidilebilir;
          if (mesafe - gidilebilir > 1e-6) { buHucre[i] = ilk + c; onHucre[i] = ilk + cn; hucreSon[i] = sinir; }
          break;
        }
        s[i] = sinir;
        yurunen[i] += mesafe;
        kalanZaman -= mesafe / v;
        if (sinir === son) {
          // Kesimin sonuna ya da toplanma alanı girişine ulaşıldı
          if (hedef[i] >= 0) { this._ulas(i, t + dt - kalanZaman); ayrilan.push(ilk + c, yon[i]); break; }
          var eskiYon = yon[i];
          if (this._dugumKarari(i, eskiYon > 0 ? kB[k] : kA[k]) !== 'tamam') {
            if (bekler[i] >= 0) bekMesafe[i] = 0; else ayrilan.push(ilk + c, eskiYon);   // sokak dolu ya da gidecek yol yok
            break;
          }
          this._hucredenCik(ilk + c, eskiYon);
          continue;
        }
        // Sonraki hücreye geçiş: hücre doluysa sınırda bekle
        if (!this._hucreyeGir(i, ilk + cn, yon[i])) {
          s[i] = yon[i] > 0 ? sinir - 1e-3 : sinir + 1e-3;
          bekler[i] = ilk + cn; bekYon[i] = yon[i];
          bekMesafe[i] = sinir > s[i] ? sinir - s[i] : s[i] - sinir;
          break;
        }
        this._hucredenCik(ilk + c, yon[i]);
        s[i] = yon[i] > 0 ? sinir + 1e-6 : sinir - 1e-6;
      }
      if (durum[i] === YOLDA) aktif[kalan++] = i;
    }
    aktif.length = kalan;
    this.t = t + dt;
    if (this.t % 10 === 0) this.egri.push(this.N ? 100 * this.ulasan / this.N : 100);
    if ((kalan === 0 && this.siraPos >= siraSay) || this.t >= this.maxSure) {
      this.bitti = true;
      if (this.t % 10 !== 0) this.egri.push(this.N ? 100 * this.ulasan / this.N : 100);
    }
    return this.bitti;
  };

  // Belirli bir yüzdeye ulaşma süresi (sn); ulaşılamadıysa null
  Simulasyon.prototype.yuzdeSuresi = function (yuzde) {
    if (!this.N) return null;
    var hedef = Math.ceil(this.N * yuzde / 100);
    if (this.ulasan < hedef) return null;
    var v = [];
    for (var i = 0; i < this.N; i++) if (this.varis[i] >= 0) v.push(this.varis[i]);
    v.sort(function (a, b) { return a - b; });
    return v[hedef - 1];
  };

  Simulasyon.prototype.ozet = function () {
    var topV = 0;
    for (var i, m = 0; m < this.N; m++) { i = this.yeniNo[m]; if (this.varis[i] >= 0) topV += this.varis[i]; }
    var topYol = 0, ulYol = 0, onBes = 0;
    for (var n = 0; n < this.N; n++) {
      i = this.yeniNo[n];
      if (this.varis[i] < 0) continue;
      topYol += this.yurunen[i]; ulYol++;
      if (this.varis[i] <= 900) onBes++;      // AFAD ölçütü: toplanma alanına en çok 15 dk
    }
    var yikikBina = 0, agirBina = 0, maxYog = 0;
    for (i = 0; i < this.hasar.yikik.length; i++) { yikikBina += this.hasar.yikik[i]; agirBina += this.hasar.agir[i]; }
    for (i = 0; i < this.kenarMaxYog.length; i++) maxYog = Math.max(maxYog, this.kenarMaxYog[i]);
    return {
      tohum: this.tohum,
      toplamNufus: this.N + this.enkazAlti,
      tahliyeEdilebilir: this.N,
      enkazAlti: this.enkazAlti,
      yikikBina: yikikBina,
      agirBina: agirBina,
      ulasan: this.ulasan,
      ulasan15: this.N ? 100 * onBes / this.N : null,
      mahsur: this.mahsur,
      yetisemeyen: this.N - this.ulasan - this.mahsur,
      T50: this.yuzdeSuresi(50),
      T90: this.yuzdeSuresi(90),
      T100: this.yuzdeSuresi(100),
      ortSure: this.ulasan ? topV / this.ulasan : null,
      ortYol: ulYol ? topYol / ulYol : null,
      kapananSokak: this.kapananSokak,
      maxYog: maxYog,
      sure: this.t,
      egri: this.egri.slice()
    };
  };

  // Ekranda çizim için kişilerin konumları (yerel x,y)
  Simulasyon.prototype.konumlar = function (cb) {
    var ag = this.ag;
    for (var j = 0; j < this.aktif.length; j++) {
      var i = this.aktif[j], d = this.durum[i];
      if (d === CIKIYOR) {
        var b = ag.binalar[this.bina[i]], bg = b.baglanti;
        var ke0 = ag.kenarlar[bg.k];
        var hedefNokta = Geo.cizgiNoktasi(ke0.pts, ke0.kum, bg.s);
        var oran = bg.d > 0 ? 1 - Math.max(0, this.bagKalan[i]) / bg.d : 1;
        cb(b.merkez[0] + (hedefNokta[0] - b.merkez[0]) * oran,
           b.merkez[1] + (hedefNokta[1] - b.merkez[1]) * oran, 0);
      } else if (d === YOLDA) {
        var ke = ag.kenarlar[this.kenar[i]];
        var p = Geo.cizgiNoktasi(ke.pts, ke.kum, this.s[i]);
        cb(p[0], p[1], this.bilgili[i] ? 1 : 0);
      }
    }
  };

  // ---------------------------------------------- tekrarlı deney (Monte Carlo)

  // N kez farklı tohumla çalıştırır. ilerleme(oran) ve bitti(sonuc) geri çağrılır.
  // Koşular birbirinden bağımsızdır; bilgisayarın çekirdekleri arasında paylaştırılır (deney_isci.js).
  // Sonuçlar koşu sırasına göre birleştirildiği için çekirdek sayısı sonucu değiştirmez. Tarayıcı arka
  // plan işçisine izin vermezse (ör. index.html'e çift tıklanınca) aynı hesap sayfanın içinde yapılır.
  function tekrarliDeney(ag, N, tohum0, ilerleme, bitti) {
    var isciler = [], yerel = null, iptal = false, siradaki = -1, biten = 0, parca = [], ara = {}, sonOran = 0, sessiz = 0, nobet = null;
    function kapat() { clearInterval(nobet); isciler.forEach(function (w) { w.terminate(); }); isciler = []; }
    // Süren koşuların payı da sayılır: yavaş bilgisayarda çubuk bir koşu bitene kadar donmuş görünmez
    function bildir() {
      var t = biten; Object.keys(ara).forEach(function (k) { t += ara[k]; });
      sonOran = Math.max(sonOran, Math.min(1, t / (N + 1)));
      ilerleme(sonOran, biten);
    }
    function sayfada() {
      kapat();
      if (!iptal && !yerel) yerel = deneyHesapla(ag, N, tohum0, ilerleme, bitti);
    }
    function isVer(w) { if (siradaki < N) w.postMessage({ kosu: siradaki++, tohum0: tohum0 }); }
    try {
      var veri = {};                                   // işlevler arka plana gönderilemez; hesap da onları kullanmaz
      Object.keys(ag).forEach(function (k) { if (typeof ag[k] !== 'function') veri[k] = ag[k]; });
      // Ekran takılmasın diye iki çekirdek boş bırakılır
      var cekirdek = navigator.hardwareConcurrency || 2, say = Math.min(N + 1, 8, Math.max(1, cekirdek > 4 ? cekirdek - 2 : cekirdek - 1));
      for (var n = 0; n < say; n++) {
        var isci = new Worker('js/deney_isci.js');
        isciler.push(isci);
        isci.onmessage = function (e) {
          if (iptal || yerel || !isciler.length) return;
          sessiz = 0;
          if (e.data.ara !== undefined) { ara[e.data.kosu] = e.data.ara; bildir(); return; }
          delete ara[e.data.kosu];
          parca[e.data.kosu + 1] = e.data.sonuc;
          biten++; bildir();
          if (biten <= N) { isVer(this); return; }
          kapat();
          var t = toplayici(ag, N, tohum0);
          parca.forEach(function (p, i) { t.ekle(i - 1, p); });
          bitti(t.sonlandir());
        };
        isci.onerror = function (e) { if (e.preventDefault) e.preventDefault(); sayfada(); };
        isci.postMessage({ ag: veri });
        isVer(isci);
      }
      // Arka plan işçileri 15 sn hiç ses vermezse (ör. güvenlik yazılımı engellediyse) hesap sayfada sürer
      nobet = setInterval(function () { if (++sessiz >= 15) sayfada(); }, 1000);
    } catch (e) { sayfada(); }
    return { iptal: function () { iptal = true; kapat(); if (yerel) yerel.iptal(); } };
  }

  // Tek koşu. kosu = -1: hasarsız referans koşu; 0, 1, 2…: farklı depremler
  function kosuAc(ag, kosu, tohum0) {
    return new Simulasyon(ag, { tohum: kosu < 0 ? tohum0 : tohum0 + kosu + 1, hasarYok: kosu < 0 });
  }
  function kosuSonucu(sim) {
    return {
      ozet: sim.ozet(), yikik: sim.hasar.yikik, kenarKapali: sim.hasar.kenarKapali,
      kenarGecis: sim.kenarGecis, kenarMaxYog: sim.kenarMaxYog, kenarSikisik: sim.kenarSikisik,
      binaMahsur: sim.binaMahsur, binaVarisSay: sim.binaVarisSay, binaVarisTop: sim.binaVarisTop,
      toplanmaGelen: sim.toplanmaGelen
    };
  }
  // ara(oran): isteğe bağlı, koşu sürerken saniyede birkaç kez çağrılır (hesabı değiştirmez)
  function kosuHesapla(ag, kosu, tohum0, ara) {
    var sim = kosuAc(ag, kosu, tohum0), son = Date.now(), n = 0;
    while (!sim.bitti) {
      sim.adim();
      if (ara && ++n % 8 === 0 && Date.now() - son > 200) { son = Date.now(); ara(sim.N ? (sim.ulasan + sim.mahsur) / sim.N : 0); }
    }
    return kosuSonucu(sim);
  }

  // Koşu sonuçlarını toplar, sonunda ortalamaları alır
  function toplayici(ag, N, tohum0) {
    var nK = ag.kenarlar.length, nB = ag.binalar.length, nT = ag.toplanma.length;
    var sonuc = {
      N: N, tohum0: tohum0, kosular: [], referans: null,
      kenarKapanma: new Float64Array(nK), kenarMaxYog: new Float64Array(nK),
      kenarGecis: new Float64Array(nK), kenarRefGecis: new Float64Array(nK),
      kenarSikisik: new Float64Array(nK),
      binaSureTop: new Float64Array(nB), binaSureSay: new Float64Array(nB),
      binaMahsur: new Float64Array(nB), binaYikik: new Float64Array(nB),
      binaKisiTop: new Float64Array(nB),
      toplanmaGelen: new Float64Array(nT)
    };

    function ekle(kosu, r) {
      if (kosu < 0) {
        sonuc.referans = r.ozet;
        for (var k = 0; k < nK; k++) sonuc.kenarRefGecis[k] = r.kenarGecis[k];
        return;
      }
      sonuc.kosular.push(r.ozet);
      for (k = 0; k < nK; k++) {
        if (r.kenarKapali[k] && !ag.kenarlar[k].kapali) sonuc.kenarKapanma[k]++;
        sonuc.kenarMaxYog[k] += r.kenarMaxYog[k];
        sonuc.kenarGecis[k] += r.kenarGecis[k];
        sonuc.kenarSikisik[k] += r.kenarSikisik[k];
      }
      for (var b = 0; b < nB; b++) {
        if (r.yikik[b]) { sonuc.binaYikik[b]++; continue; }
        sonuc.binaKisiTop[b] += ag.binalar[b].nufus;
        sonuc.binaMahsur[b] += r.binaMahsur[b];
        if (r.binaVarisSay[b]) {
          sonuc.binaSureTop[b] += r.binaVarisTop[b] / r.binaVarisSay[b];
          sonuc.binaSureSay[b]++;
        }
      }
      for (var t = 0; t < nT; t++) sonuc.toplanmaGelen[t] += r.toplanmaGelen[t];
    }

    function sonlandir() {
      var n = sonuc.kosular.length || 1;
      for (var k = 0; k < nK; k++) {
        sonuc.kenarKapanma[k] /= n; sonuc.kenarMaxYog[k] /= n;
        sonuc.kenarGecis[k] /= n; sonuc.kenarSikisik[k] /= n;
      }
      sonuc.kenarBeklenenEtki = new Float64Array(nK);
      for (k = 0; k < nK; k++) sonuc.kenarBeklenenEtki[k] = sonuc.kenarKapanma[k] * sonuc.kenarRefGecis[k];
      sonuc.binaOrtSure = new Float64Array(nB).fill(NaN);
      sonuc.binaMahsurOlas = new Float64Array(nB);
      sonuc.binaYikikOlas = new Float64Array(nB);
      for (var b = 0; b < nB; b++) {
        if (sonuc.binaSureSay[b]) sonuc.binaOrtSure[b] = sonuc.binaSureTop[b] / sonuc.binaSureSay[b];
        if (sonuc.binaKisiTop[b]) sonuc.binaMahsurOlas[b] = sonuc.binaMahsur[b] / sonuc.binaKisiTop[b];
        sonuc.binaYikikOlas[b] = sonuc.binaYikik[b] / n;
      }
      for (var t = 0; t < nT; t++) sonuc.toplanmaGelen[t] /= n;
      sonuc.istatistik = istatistik(sonuc.kosular);
      sonuc.ortEgri = ortalamaEgri(sonuc.kosular);
      return sonuc;
    }
    return { ekle: ekle, sonlandir: sonlandir };
  }

  // Aynı deney tek çekirdekte, sayfayı kilitlemeden
  function deneyHesapla(ag, N, tohum0, ilerleme, bitti) {
    var top = toplayici(ag, N, tohum0), kosu = -1, iptal = false, sim = null;
    function devam() {
      if (iptal) return;
      var bas = performance.now();
      while (performance.now() - bas < 24) {
        if (!sim) sim = kosuAc(ag, kosu, tohum0);
        for (var j = 0; j < 10 && !sim.bitti; j++) sim.adim();
        if (sim.bitti) {
          top.ekle(kosu, kosuSonucu(sim));
          sim = null;
          kosu++;
          ilerleme((kosu + 1) / (N + 1));
          if (kosu >= N) { bitti(top.sonlandir()); return; }
        }
      }
      setTimeout(devam, 0);
    }
    setTimeout(devam, 0);
    return { iptal: function () { iptal = true; } };
  }

  function ortSS(dizi) {
    var v = dizi.filter(function (x) { return x != null && isFinite(x); });
    if (!v.length) return { ort: null, ss: null, n: 0, min: null, max: null };
    var o = v.reduce(function (a, b) { return a + b; }, 0) / v.length;
    var ss = v.length > 1 ? Math.sqrt(v.reduce(function (a, b) { return a + (b - o) * (b - o); }, 0) / (v.length - 1)) : 0;
    return { ort: o, ss: ss, n: v.length, min: Math.min.apply(null, v), max: Math.max.apply(null, v) };
  }

  function istatistik(kosular) {
    var alanlar = ['toplamNufus', 'tahliyeEdilebilir', 'enkazAlti', 'yikikBina', 'agirBina', 'ulasan', 'ulasan15', 'mahsur',
                   'yetisemeyen', 'T50', 'T90', 'T100', 'ortSure', 'ortYol', 'kapananSokak', 'maxYog'];
    var s = {};
    alanlar.forEach(function (a) {
      s[a] = ortSS(kosular.map(function (k) { return k[a]; }));
      s[a].ulasilamayan = kosular.filter(function (k) { return k[a] == null; }).length;
    });
    return s;
  }

  // Koşuların tahliye eğrilerinin ortalaması ve %10–%90 bandı
  function ortalamaEgri(kosular) {
    var L = 0;
    kosular.forEach(function (k) { L = Math.max(L, k.egri.length); });
    var ort = [], alt = [], ust = [];
    for (var i = 0; i < L; i++) {
      var v = kosular.map(function (k) { return i < k.egri.length ? k.egri[i] : k.egri[k.egri.length - 1]; });
      v.sort(function (a, b) { return a - b; });
      ort.push(v.reduce(function (a, b) { return a + b; }, 0) / v.length);
      alt.push(v[Math.floor(0.1 * (v.length - 1))]);
      ust.push(v[Math.ceil(0.9 * (v.length - 1))]);
    }
    return { ort: ort, alt: alt, ust: ust };
  }

  return {
    rastgele: rastgele,
    weidmann: weidmann,
    hasarOlasiligi: hasarOlasiligi,
    siddetKalibre: siddetKalibre,
    hazirla: hazirla,
    Simulasyon: Simulasyon,
    tekrarliDeney: tekrarliDeney,
    deneyHesapla: deneyHesapla,
    kosuHesapla: kosuHesapla,
    DURUM: { BEKLIYOR: BEKLIYOR, CIKIYOR: CIKIYOR, YOLDA: YOLDA, ULASTI: ULASTI, MAHSUR: MAHSUR }
  };
})();
