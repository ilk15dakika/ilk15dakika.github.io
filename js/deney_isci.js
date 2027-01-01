/*
 * deney_isci.js — Tekrarlı deneyin (100 deprem) koşularını arka planda hesaplar
 * Hesabın kendisi model.js'tedir; bu dosya yalnızca onu ayrı bir iş parçacığında çalıştırır.
 * Önce sokak ağı, sonra sırayla koşu numaraları gelir; her koşunun sonucu ayrı geri gönderilir.
 */
importScripts('geo.js', 'model.js');
var ag = null;
onmessage = function (e) {
  var d = e.data;
  if (d.ag) ag = d.ag;
  else postMessage({ kosu: d.kosu, sonuc: Model.kosuHesapla(ag, d.kosu, d.tohum0, function (o) { postMessage({ kosu: d.kosu, ara: o }); }) });
};
