/*
 * geo.js — Coğrafi yardımcı fonksiyonlar
 *
 * Harita koordinatları (enlem/boylam, derece) mahalle ölçeğinde metre cinsinden
 * düz bir düzleme (x: doğu, y: kuzey) çevrilir. Birkaç km'lik alanda bu
 * "eşdikdörtgen" yaklaşımın hatası santimetreler düzeyindedir.
 */
var Geo = (function () {
  var R = 6371000;            // Dünya'nın ortalama yarıçapı (m)
  var D2R = Math.PI / 180;

  // Yerel düzlem projeksiyonu: (lat0, lng0) noktası (0, 0) kabul edilir.
  function Projeksiyon(lat0, lng0) {
    this.lat0 = lat0;
    this.lng0 = lng0;
    this.kx = R * D2R * Math.cos(lat0 * D2R); // 1 derece boylamın metre karşılığı
    this.ky = R * D2R;                        // 1 derece enlemin metre karşılığı
  }
  Projeksiyon.prototype.xy = function (lat, lng) {
    return [(lng - this.lng0) * this.kx, (lat - this.lat0) * this.ky];
  };
  Projeksiyon.prototype.latlng = function (x, y) {
    return [this.lat0 + y / this.ky, this.lng0 + x / this.kx];
  };

  function mesafe(ax, ay, bx, by) {
    var dx = bx - ax, dy = by - ay;
    return Math.sqrt(dx * dx + dy * dy);
  }

  // P noktasının AB doğru parçası üzerindeki en yakın noktası.
  // taraf: P, A'dan B'ye bakan birinin solundaysa +1, sağındaysa -1.
  function parcayaYakin(px, py, ax, ay, bx, by) {
    var dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy, t = 0;
    if (L2 > 0) {
      t = ((px - ax) * dx + (py - ay) * dy) / L2;
      t = Math.max(0, Math.min(1, t));
    }
    var qx = ax + t * dx, qy = ay + t * dy;
    var capraz = dx * (py - ay) - dy * (px - ax);
    return { d: mesafe(px, py, qx, qy), t: t, x: qx, y: qy, taraf: capraz >= 0 ? 1 : -1 };
  }

  // Bir çizginin (nokta dizisi) başından itibaren birikimli uzunlukları
  function kumulatif(pts) {
    var k = [0];
    for (var i = 1; i < pts.length; i++) {
      k.push(k[i - 1] + mesafe(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]));
    }
    return k;
  }

  // P noktasının çizgiye en yakın noktası. s: çizginin başından uzaklık (m)
  function cizgiyeYakin(px, py, pts, kum) {
    var en = null;
    for (var i = 0; i < pts.length - 1; i++) {
      var r = parcayaYakin(px, py, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
      if (!en || r.d < en.d) {
        en = r;
        en.s = kum[i] + r.t * (kum[i + 1] - kum[i]);
      }
    }
    return en;
  }

  // Çizgi üzerinde, başından s metre uzaktaki noktanın koordinatı
  function cizgiNoktasi(pts, kum, s) {
    var n = pts.length;
    if (s <= 0) return pts[0];
    if (s >= kum[n - 1]) return pts[n - 1];
    var i = 1;
    while (i < n - 1 && kum[i] < s) i++;
    var L = kum[i] - kum[i - 1];
    var t = L > 0 ? (s - kum[i - 1]) / L : 0;
    return [pts[i - 1][0] + t * (pts[i][0] - pts[i - 1][0]),
            pts[i - 1][1] + t * (pts[i][1] - pts[i - 1][1])];
  }

  // Çokgen alanı (m²) — "ayakkabı bağı" (shoelace) formülü
  function poligonAlan(pts) {
    var a = 0;
    for (var i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      a += (pts[j][0] + pts[i][0]) * (pts[j][1] - pts[i][1]);
    }
    return Math.abs(a / 2);
  }

  // Çokgenin ağırlık merkezi
  function poligonMerkez(pts) {
    var a = 0, cx = 0, cy = 0;
    for (var i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      var f = pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
      a += f;
      cx += (pts[j][0] + pts[i][0]) * f;
      cy += (pts[j][1] + pts[i][1]) * f;
    }
    if (Math.abs(a) < 1e-9) {
      var sx = 0, sy = 0;
      pts.forEach(function (p) { sx += p[0]; sy += p[1]; });
      return [sx / pts.length, sy / pts.length];
    }
    return [cx / (3 * a), cy / (3 * a)];
  }

  return {
    Projeksiyon: Projeksiyon,
    mesafe: mesafe,
    parcayaYakin: parcayaYakin,
    kumulatif: kumulatif,
    cizgiyeYakin: cizgiyeYakin,
    cizgiNoktasi: cizgiNoktasi,
    poligonAlan: poligonAlan,
    poligonMerkez: poligonMerkez
  };
})();
