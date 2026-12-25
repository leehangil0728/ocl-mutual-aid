/* 현장 날씨 예보. 노르웨이 기상청(MET Norway, CC BY 4.0) 공개 자료를 받음. 보내는 값은 현장 동네 좌표뿐
   풍속은 순간풍속이 아니라 평균풍속 예보라서, 기준을 낮게 잡고 '현장 풍속계 확인'으로만 안내함 */
(function () {
  const URL_ = 'https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=37.44&lon=126.65', KEY = 'ocl_wx1', FRESH = 30 * 60000;
  const NAME = [[/thunder/, '천둥번개'], [/sleet/, '진눈깨비'], [/snow/, '눈'], [/rain/, '비'], [/fog/, '안개'], [/^cloudy/, '흐림'], [/partlycloudy/, '구름 조금'], [/fair/, '대체로 맑음'], [/clearsky/, '맑음']];
  const name = s => (NAME.find(([r]) => r.test(s || '')) || [0, ''])[1];

  /* 기상청 체감온도 식: 겨울(10도 이하)은 바람, 여름(5~9월)은 습도로 계산 */
  function feels(t, rh, ms, month) {
    if (t <= 10 && ms >= 1.3) { const v = Math.pow(ms * 3.6, .16); return Math.min(t, 13.12 + .6215 * t - 11.37 * v + .3965 * v * t); }
    if (month >= 5 && month <= 9) {
      const w = t * Math.atan(.151977 * Math.sqrt(rh + 8.313659)) + Math.atan(t + rh) - Math.atan(rh - 1.67633) + .00391838 * Math.pow(rh, 1.5) * Math.atan(.023101 * rh) - 4.686035;
      return -.2442 + .55399 * w + .45535 * t - .0022 * w * w + .00278 * w * t + 3;
    }
    return t;
  }
  function parse(j) {
    return j.properties.timeseries.filter(x => x.data.next_1_hours).map(x => {
      const d = x.data.instant.details, n = x.data.next_1_hours, at = new Date(x.time);
      return { at: +at, day: at.toLocaleDateString('sv-SE'), h: at.getHours(), t: d.air_temperature, f: feels(d.air_temperature, d.relative_humidity, d.wind_speed, at.getMonth() + 1), w: d.wind_speed, r: n.details.precipitation_amount || 0, s: name(n.summary.symbol_code) };
    });
  }
  let busy = null, last = 0, hours = null;
  window.WX = {
    /* 아직 지나지 않은 시간만 */
    hours: () => hours && hours.filter(x => x.at > Date.now() - 3600000),
    failed: false,
    load(done) {
      if (busy || Date.now() - last < FRESH) return;
      try { const c = JSON.parse(localStorage.getItem(KEY)); if (c && Date.now() - c.at < FRESH) { hours = c.hours; last = c.at; return done(); } } catch (_) { /* 저장분이 깨졌으면 새로 받음 */ }
      busy = fetch(URL_).then(r => { if (!r.ok) throw new Error('날씨 ' + r.status); return r.json(); }).then(j => {
        hours = parse(j); last = Date.now(); WX.failed = false;
        try { localStorage.setItem(KEY, JSON.stringify({ at: last, hours })); } catch (_) { /* 저장 못 해도 됨 */ }
      }).catch(e => { console.warn(e); WX.failed = true; last = Date.now() - FRESH + 5 * 60000; }).finally(() => { busy = null; done(); });
    },
  };
})();
