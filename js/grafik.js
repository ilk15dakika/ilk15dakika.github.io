/*
 * grafik.js — Tahliye eğrisi çizgi grafiği (harici kütüphane kullanmadan)
 *
 * seriler: [{ ad, renk, veri: [yüzde...], adimSn: 10, alt: [...], ust: [...], kesikli: bool }]
 */
var Grafik = (function () {

  function cizgi(canvas, seriler, ayar) {
    ayar = ayar || {};
    var dpr = window.devicePixelRatio || 1;
    var W = canvas.clientWidth || 360, H = canvas.clientHeight || 200;
    canvas.width = W * dpr; canvas.height = H * dpr;
    var ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    var sol = 38, sag = 10, ust = 24, alt = 30;
    var gw = W - sol - sag, gh = H - ust - alt;

    var maxDk = ayar.maxDk || 0;
    seriler.forEach(function (s) { maxDk = Math.max(maxDk, (s.veri.length - 1) * (s.adimSn || 10) / 60); });
    maxDk = Math.max(5, Math.ceil(maxDk / 5) * 5);
    function X(dk) { return sol + gw * dk / maxDk; }
    function Y(y) { return ust + gh * (1 - y / 100); }

    // Izgara ve eksenler
    ctx.font = '11px system-ui, sans-serif';
    ctx.fillStyle = '#616e7c';
    ctx.strokeStyle = '#e4e7eb';
    ctx.lineWidth = 1;
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    [0, 25, 50, 75, 100].forEach(function (y) {
      ctx.beginPath(); ctx.moveTo(sol, Y(y)); ctx.lineTo(sol + gw, Y(y)); ctx.stroke();
      ctx.fillText('%' + y, sol - 4, Y(y));
    });
    var adim = maxDk <= 15 ? 1 : maxDk <= 40 ? 5 : 10;
    if (maxDk / adim > 12) adim *= 2;
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    for (var dk = 0; dk <= maxDk; dk += adim) {
      ctx.beginPath(); ctx.moveTo(X(dk), ust); ctx.lineTo(X(dk), ust + gh); ctx.stroke();
      ctx.fillText(dk, X(dk), ust + gh + 4);
    }
    ctx.fillText('dakika', sol + gw / 2, ust + gh + 16);

    // Seriler
    seriler.forEach(function (s) {
      var dt = (s.adimSn || 10) / 60;
      if (s.alt && s.ust) {
        ctx.fillStyle = s.renk; ctx.globalAlpha = 0.15;
        ctx.beginPath();
        s.ust.forEach(function (v, i) { var x = X(i * dt), y = Y(v); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
        for (var i = s.alt.length - 1; i >= 0; i--) ctx.lineTo(X(i * dt), Y(s.alt[i]));
        ctx.closePath(); ctx.fill();
        ctx.globalAlpha = 1;
      }
      ctx.strokeStyle = s.renk; ctx.lineWidth = 2;
      ctx.setLineDash(s.kesikli ? [5, 4] : []);
      ctx.beginPath();
      s.veri.forEach(function (v, i) { var x = X(i * dt), y = Y(v); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
      ctx.stroke();
      ctx.setLineDash([]);
    });

    // Gösterge
    var lx = sol + 4;
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.font = '11.5px system-ui, sans-serif';
    seriler.forEach(function (s) {
      if (!s.ad) return;
      ctx.strokeStyle = s.renk; ctx.lineWidth = 2;
      ctx.setLineDash(s.kesikli ? [5, 4] : []);
      ctx.beginPath(); ctx.moveTo(lx, 10); ctx.lineTo(lx + 16, 10); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#1f2933';
      ctx.fillText(s.ad, lx + 20, 10);
      lx += 28 + ctx.measureText(s.ad).width;
    });
  }

  var RENKLER = ['#c2410c', '#1d4ed8', '#15803d', '#7c3aed', '#0e7490', '#be185d', '#a16207', '#334155'];

  return { cizgi: cizgi, RENKLER: RENKLER };
})();
