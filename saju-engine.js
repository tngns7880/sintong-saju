/*!
 * saju-engine.js — 오프라인 사주 계산 엔진 (saju_engine.py 포팅 + 길일/신년운세/궁합 확장)
 * · 외부 네트워크 호출 0건. data/saju-bundle.js(SAJU_DATA)만 사용한다.
 * · 만세력·절기·표준시(서머타임 포함)·명리표·해석 데이터는 saju-app-data(검증 85/85 통과)를 그대로 쓴다.
 */
(function (global, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(global);
  else global.Saju = factory(global);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (global) {
  'use strict';

  const GAN = '甲乙丙丁戊己庚辛壬癸';
  const GAN_H = '갑을병정무기경신임계';
  const ZHI = '子丑寅卯辰巳午未申酉戌亥';
  const ZHI_H = '자축인묘진사오미신유술해';
  const OHANG = ['목', '화', '토', '금', '수'];
  const OHANG_HANJA = { 목: '木', 화: '火', 토: '土', 금: '金', 수: '水' };
  const WEEKDAY_NAMES = ['일', '월', '화', '수', '목', '금', '토'];
  const POS_KR = { year: '년주', month: '월주', day: '일주', hour: '시주' };
  const POS_SHORT = { year: '년', month: '월', day: '일', hour: '시' };

  const DAY_MS = 86400000;

  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function mod(a, n) { return ((a % n) + n) % n; }
  function round(x, digits) {
    const f = Math.pow(10, digits || 0);
    const s = x < 0 ? -1 : 1;
    return Math.round(x * f + s * 1e-9) / f;
  }

  // ---- civil date helpers (UTC 기반이라 기기 시간대와 무관) ----
  function ymdToDay(y, m, d) { return Math.floor(Date.UTC(y, m - 1, d) / DAY_MS); }
  function dayToYmd(n) {
    const t = new Date(n * DAY_MS);
    return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
  }
  function daysInMonth(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
  function weekdayIdx(dayN) { return new Date(dayN * DAY_MS).getUTCDay(); } // 0=일 … 6=토
  function weekdayName(dayN) { return WEEKDAY_NAMES[weekdayIdx(dayN)]; }
  function isoOfDay(dayN) {
    const t = dayToYmd(dayN);
    return t.y + '-' + pad2(t.m) + '-' + pad2(t.d);
  }
  function parseIsoToMin(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}(?:\.\d+)?))?$/.exec(s);
    if (!m) throw new SajuError('잘못된 날짜 형식: ' + s);
    return ymdToDay(+m[1], +m[2], +m[3]) * 1440 + (+m[4]) * 60 + (+m[5]) + (m[6] ? parseFloat(m[6]) / 60 : 0);
  }
  function fmtMin(min, withTime) {
    // Python strftime처럼 초 이하는 버린다.
    const totalSec = Math.floor(min * 60 + 1e-6);
    const day = Math.floor(totalSec / 86400);
    let rem = totalSec - day * 86400;
    const h = Math.floor(rem / 3600); rem -= h * 3600;
    const mi = Math.floor(rem / 60);
    const t = dayToYmd(day);
    return t.y + '-' + pad2(t.m) + '-' + pad2(t.d) + (withTime ? ' ' + pad2(h) + ':' + pad2(mi) : '');
  }
  function hourOfMin(min) { return Math.floor(mod(min, 1440) / 60); }
  function fmtHm(min) {
    const hm = fmtMin(min, true);
    return hm.slice(5).replace('-', '/');
  }

  class SajuError extends Error {
    constructor(msg) { super(msg); this.name = 'SajuError'; }
  }

  // ======================================================================
  //  SajuEngine — saju_engine.py 포팅
  // ======================================================================
  class SajuEngine {
    constructor(data) {
      const D = data || global.SAJU_DATA;
      if (!D) throw new SajuError('사주 데이터(SAJU_DATA)가 로드되지 않았습니다.');
      this.man = D.manseryeok || D.manseryeok_1900_2050;
      this.st = D.solarTerms || D.solar_terms_1900_2050;
      this.tc = D.timeCorrections || D.korea_time_corrections;
      this.mt = D.myeongriTables || D.myeongri_tables;
      this.interp = D.interpretations || D.saju_interpretations;
      if (!this.man || !this.st || !this.tc || !this.mt || !this.interp) throw new SajuError('사주 데이터 5종이 모두 필요합니다.');

      this.minDay = ymdToDay(1900, 1, 1);
      this.maxDay = ymdToDay(2050, 12, 31);
      this.months = this.man.months;
      this.monthStarts = this.months.map(function (m) { return m[0]; });
      this._monthKey = new Map();
      for (let i = 0; i < this.months.length; i++) {
        const m = this.months[i];
        this._monthKey.set(m[1] + '-' + m[2] + '-' + m[3], i);
      }
      this.anchorDay = ymdToDay(2000, 1, 1);
      this.anchorIdx = 54; // 戊午

      this.termsMeta = this.st.terms;
      this.jieIdx = this.termsMeta.filter(function (t) { return t.is_jie; }).map(function (t) { return t.chrono_index; });
      this._termMinCache = new Map();
      this._jieCache = new Map();

      this.g60 = this.mt.gabja60;
      this.ssMatrix = this.mt.sipseong_matrix.array;
      this.usMatrix = this.mt.unsung12_matrix.array;
      this.jjj = this.mt.jijanggan;
      this.cheonganT = this.mt.cheongan;
      this.jijiT = this.mt.jiji;
      this.relT = this.mt.relations;
      this.sinsalT = this.mt.sinsal;

      this.cities = {};
      const self = this;
      this.tc.cities.forEach(function (c) { self.cities[c.name] = c; });
      this.cityList = this.tc.cities.map(function (c) { return c.name; });

      this.trans = this.tc.transitions.map(function (t) {
        return {
          lb: parseIsoToMin(t.local_before), la: parseIsoToMin(t.local_after),
          offBefore: t.offset_before_min, offAfter: t.offset_after_min, type: t.type
        };
      });
      this.era0 = this.tc.offset_eras[0].offset_min;
      this.eotDaily = this.tc.equation_of_time.daily_minutes_day1_to_366;

      // 자주 쓰는 표 파생
      this.sipseongInfo = {};
      this.interp.sipseong.forEach(function (s) { self.sipseongInfo[s.name] = s; });
      this.sipseongHanja = {};
      this.mt.sipseong.forEach(function (s) { self.sipseongHanja[s.name] = s.hanja; });
      this.sipseongGroup = {};
      this.mt.sipseong.forEach(function (s) { self.sipseongGroup[s.name] = s.group; });
    }

    // ---------------------------------------------------------------- calendar
    _checkDay(dayN) {
      if (dayN < this.minDay || dayN > this.maxDay) throw new SajuError('지원 범위를 벗어난 날짜입니다 (지원 1900-01-01 ~ 2050-12-31)');
    }
    _intToDay(n) { return ymdToDay(Math.floor(n / 10000), Math.floor(n / 100) % 100, n % 100); }

    solarToLunar(y, m, d) {
      const dayN = ymdToDay(y, m, d);
      this._checkDay(dayN);
      const n = y * 10000 + m * 100 + d;
      let lo = 0, hi = this.monthStarts.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (this.monthStarts[mid] <= n) lo = mid + 1; else hi = mid; }
      const i = lo - 1;
      const m0 = this.months[i];
      const ld = (dayN - this._intToDay(m0[0])) + 1;
      return {
        year: m0[1], month: m0[2], day: ld, is_leap: !!m0[3],
        text: m0[1] + '년 ' + (m0[3] ? '윤' : '') + m0[2] + '월 ' + ld + '일',
        lunar_days_in_month: i < this.months.length - 1 ? m0[4] : null
      };
    }
    lunarToSolar(y, m, d, isLeap) {
      const key = y + '-' + m + '-' + (isLeap ? 1 : 0);
      if (!this._monthKey.has(key)) throw new SajuError('해당 음력 월이 없습니다(범위 밖이거나 윤달 아님): ' + y + '-' + (isLeap ? '윤' : '') + m);
      const i = this._monthKey.get(key);
      const m0 = this.months[i];
      if (!(d >= 1 && d <= m0[4])) throw new SajuError('음력 일이 범위를 벗어났습니다: ' + y + '년 ' + (isLeap ? '윤' : '') + m + '월 ' + d + '일 (그 달 ' + m0[4] + '일까지)');
      const dayN = this._intToDay(m0[0]) + (d - 1);
      this._checkDay(dayN);
      return dayToYmd(dayN);
    }
    isLunarLeapMonth(y, m) { return this._monthKey.has(y + '-' + m + '-1'); }
    lunarMonthsOfYear(y) {
      const out = [];
      for (let i = 0; i < this.months.length; i++) {
        const m0 = this.months[i];
        if (m0[1] === y) out.push({ month: m0[2], is_leap: !!m0[3], length: m0[4] });
      }
      return out;
    }

    dayPillarIndex(dayN) {
      this._checkDay(dayN);
      return mod(this.anchorIdx + (dayN - this.anchorDay), 60);
    }

    // ---------------------------------------------------------------- solar terms
    _termMin(year, ci) {
      const key = year + ':' + ci;
      if (this._termMinCache.has(key)) return this._termMinCache.get(key);
      const yrec = this.st.years[String(year)];
      if (!yrec) throw new SajuError('절기 데이터 범위 밖: ' + year);
      const v = parseIsoToMin(yrec.kst[ci]);
      this._termMinCache.set(key, v);
      return v;
    }
    _termMeta(idOrKo) {
      for (const t of this.termsMeta) if (t.id === idOrKo || t.ko === idOrKo) return t;
      throw new SajuError('알 수 없는 절기: ' + idOrKo);
    }
    termTimeMin(year, termId) { return this._termMin(year, this._termMeta(termId).chrono_index); }

    solarTerms(year) {
      const yrec = this.st.years[String(year)];
      if (!yrec) throw new SajuError('절기 데이터 범위 밖: ' + year);
      const out = [];
      for (const t of this.termsMeta) {
        out.push({
          id: t.id, ko: t.ko, hanja: t.hanja, lon: t.lon, kind: t.kind, is_jie: t.is_jie,
          month_branch: t.month_branch, chrono_index: t.chrono_index,
          kst: yrec.kst[t.chrono_index].replace('T', ' '),
          utc: yrec.utc[t.chrono_index].replace('T', ' '),
          kstRaw: yrec.kst[t.chrono_index]
        });
      }
      return out;
    }

    /** 하루(dayN) 기준 직전 절기·다음 절기 정보 */
    termInfoForDay(dayN) {
      const t = dayToYmd(dayN);
      const events = [];
      for (let yy = t.y - 1; yy <= t.y + 1; yy++) {
        if (!this.st.years[String(yy)]) continue;
        for (const meta of this.termsMeta) {
          events.push({ meta: meta, min: this._termMin(yy, meta.chrono_index) });
        }
      }
      events.sort(function (a, b) { return a.min - b.min; });
      const startMin = dayN * 1440, endMin = startMin + 1439;
      let prev = null, next = null;
      for (const e of events) {
        if (e.min <= endMin) prev = e;
        if (e.min > endMin) { next = e; break; }
      }
      const onDay = !!(prev && prev.min >= startMin);
      return { prev: prev, next: next, onDay: onDay };
    }

    _jieEvents(aroundYear) {
      if (this._jieCache.has(aroundYear)) return this._jieCache.get(aroundYear);
      const ev = [];
      for (let y = aroundYear - 1; y <= aroundYear + 1; y++) {
        if (!this.st.years[String(y)]) continue;
        for (const i of this.jieIdx) ev.push({ min: this._termMin(y, i), meta: this.termsMeta[i] });
      }
      ev.sort(function (a, b) { return a.min - b.min; });
      this._jieCache.set(aroundYear, ev);
      return ev;
    }

    // ---------------------------------------------------------------- time zone
    offsetForLocalMin(localMin) {
      let off = this.era0;
      for (const tr of this.trans) {
        if (localMin >= tr.lb) off = tr.offAfter;
      }
      return off;
    }
    localToUtcMin(localMin) { const off = this.offsetForLocalMin(localMin); return { utc: localMin - off, off: off }; }
    equationOfTime(dayN) {
      const t = dayToYmd(dayN);
      const n = dayN - ymdToDay(t.y, 1, 1) + 1;
      return this.eotDaily[Math.min(n, this.eotDaily.length) - 1];
    }
    longitudeOf(city, longitude) {
      if (longitude !== null && longitude !== undefined) {
        const lon = +longitude;
        return { lon: lon, lonCorr: (lon - 135.0) * 4.0, name: '직접 지정(' + lon + '°E)' };
      }
      if (!city) city = '서울';
      const c = this.cities[city];
      if (!c) throw new SajuError('도시를 찾을 수 없습니다: ' + city);
      return { lon: c.lon, lonCorr: c.longitude_correction_min_vs_135E, name: c.name };
    }
    _fmtOff(minutes) {
      const sign = minutes >= 0 ? '+' : '-';
      const m = Math.abs(minutes);
      const h = Math.floor(m / 60);
      const mm = m - h * 60;
      if (Math.abs(mm - Math.round(mm)) < 1e-9) return sign + pad2(h) + ':' + pad2(Math.round(mm));
      const sec = Math.round((mm - Math.floor(mm)) * 60);
      return sign + pad2(h) + ':' + pad2(Math.floor(mm)) + ':' + pad2(sec);
    }

    // ---------------------------------------------------------------- pillars
    _yearPillarIndex(usedMin) {
      const t = dayToYmd(Math.floor(usedMin / 1440));
      let ipchun;
      if (this.st.years[String(t.y)]) ipchun = this._termMin(t.y, this._termMeta('ipchun').chrono_index);
      else ipchun = ymdToDay(t.y, 2, 4) * 1440 + 720;
      const gy = usedMin >= ipchun ? t.y : t.y - 1;
      if (gy < 1899 || gy > 2050) throw new SajuError('연주 범위 밖: ' + gy);
      return mod(gy - 4, 60);
    }
    _monthPillarIndex(usedMin, yearIdx) {
      const t = dayToYmd(Math.floor(usedMin / 1440));
      const events = this._jieEvents(t.y);
      let meta = null;
      for (const e of events) { if (e.min <= usedMin) meta = e.meta; else break; }
      const branch = meta ? meta.month_branch : '자'; // 1900-01-01~01-05: 직전 절(1899 대설) → 자월 처리
      const b = ZHI_H.indexOf(branch);
      const ohho = this.mt.rules.month_pillar.ohho_dun;
      const ystem = GAN[yearIdx % 10];
      const inStem = GAN.indexOf(ohho[ystem]);
      const mStem = mod(inStem + mod(b - 2, 12), 10);
      return this._gzIndex(mStem, b);
    }
    _gzIndex(stem, branch) {
      for (let i = 0; i < 60; i++) if (i % 10 === stem && i % 12 === branch) return i;
      throw new SajuError('invalid gan/zhi');
    }
    _hourPillarIndex(hourBranch, dayStem) {
      const osaeng = this.mt.rules.hour_pillar.osaeng_dun;
      const zStem = GAN.indexOf(osaeng[GAN[dayStem]]);
      const hStem = (zStem + hourBranch) % 10;
      return this._gzIndex(hStem, hourBranch);
    }

    // ---------------------------------------------------------------- main compute
    compute(year, month, day, hour, minute, opts) {
      opts = opts || {};
      if (hour === undefined || hour === '') hour = null;
      if (minute === undefined || minute === null || minute === '') minute = 0;
      const calendar = opts.calendar || 'solar';
      const lunarLeap = !!opts.lunarLeap;
      const city = opts.city === undefined || opts.city === null ? '서울' : opts.city;
      const longitude = opts.longitude === undefined ? null : opts.longitude;
      const timeMode = opts.timeMode || 'standard';
      let dayChange = opts.dayChange || this.mt.rules.day_pillar.default || 'jasi23';
      const sewoonYear = opts.sewoonYear === undefined || opts.sewoonYear === null ? null : opts.sewoonYear;

      if (calendar !== 'solar' && calendar !== 'lunar') throw new SajuError("calendar는 'solar' 또는 'lunar'");
      if (timeMode !== 'standard' && timeMode !== 'true_solar' && timeMode !== 'longitude_only') throw new SajuError('time_mode는 standard / true_solar / longitude_only');
      if (dayChange !== 'jasi23' && dayChange !== 'midnight' && dayChange !== 'split_jasi') throw new SajuError('day_change는 jasi23 / midnight / split_jasi');

      let genderN = null;
      if (opts.gender !== undefined && opts.gender !== null && opts.gender !== '') {
        const g = String(opts.gender).toUpperCase();
        if (g === 'M' || g === '남' || g === '남자' || g === 'MALE') genderN = 'M';
        else if (g === 'F' || g === '여' || g === '여자' || g === 'FEMALE') genderN = 'F';
        else throw new SajuError("gender는 'M'/'F' 또는 '남'/'여'");
      }

      let solarY, solarM, solarD, lunar;
      if (calendar === 'lunar') {
        const sd = this.lunarToSolar(year, month, day, lunarLeap);
        solarY = sd.y; solarM = sd.m; solarD = sd.d;
        const mk = this._monthKey.get(year + '-' + month + '-' + (lunarLeap ? 1 : 0));
        lunar = {
          year: year, month: month, day: day, is_leap: lunarLeap,
          text: year + '년 ' + (lunarLeap ? '윤' : '') + month + '월 ' + day + '일',
          lunar_days_in_month: this.months[mk][4]
        };
      } else {
        solarY = year; solarM = month; solarD = day;
        if (!(solarM >= 1 && solarM <= 12 && solarD >= 1 && solarD <= daysInMonth(solarY, solarM))) throw new SajuError('없는 날짜입니다: ' + year + '-' + month + '-' + day);
        const dayN0 = ymdToDay(solarY, solarM, solarD);
        this._checkDay(dayN0);
        lunar = this.solarToLunar(solarY, solarM, solarD);
      }
      const solarDayN = ymdToDay(solarY, solarM, solarD);
      this._checkDay(solarDayN);

      if (hour !== null) {
        hour = +hour; minute = +minute;
        if (!(hour >= 0 && hour <= 23) || !(minute >= 0 && minute <= 59)) throw new SajuError('hour는 0~23, minute은 0~59');
      }

      // ---- time conversion ----
      const lc = this.longitudeOf(city, longitude);
      let kstMin, utcMin, usedMin, offsetUsed, timeCase, dstApplied, eotMin = null;
      if (hour === null) {
        kstMin = solarDayN * 1440 + 720;
        utcMin = kstMin - 540;
        offsetUsed = 540;
        timeCase = '시각 미상(정오 가정으로 연·월·일주만 산출)';
        dstApplied = false;
        usedMin = kstMin;
        if (timeMode !== 'standard') {
          const corr = timeMode === 'longitude_only' ? lc.lonCorr : lc.lonCorr + this.equationOfTime(solarDayN);
          usedMin = kstMin + corr;
        }
      } else {
        const localMin = solarDayN * 1440 + hour * 60 + minute;
        const lu = this.localToUtcMin(localMin);
        utcMin = lu.utc; offsetUsed = lu.off;
        kstMin = utcMin + 540;
        dstApplied = Math.abs(offsetUsed - 540) > 1e-6;
        eotMin = this.equationOfTime(Math.floor(kstMin / 1440));
        if (timeMode === 'standard') { usedMin = kstMin; timeCase = '한국표준시(UTC+9) 기준'; }
        else if (timeMode === 'longitude_only') { usedMin = kstMin + lc.lonCorr; timeCase = '경도 보정만 적용'; }
        else { usedMin = kstMin + lc.lonCorr + eotMin; timeCase = '진태양시(경도 보정 + 균시차) 적용'; }
      }

      // ---- day pillar (day-change rule) ----
      let effDay = Math.floor(usedMin / 1440);
      let dayShifted = false;
      const usedHour = hourOfMin(usedMin);
      if (hour !== null && dayChange === 'jasi23' && usedHour >= 23) { effDay += 1; dayShifted = true; }
      const dayIdx = mod(this.anchorIdx + (effDay - this.anchorDay), 60);

      const yearIdx = this._yearPillarIndex(usedMin);
      const monthIdx = this._monthPillarIndex(usedMin, yearIdx);

      let hourIdx = null;
      if (hour !== null) {
        const hb = mod(Math.floor((usedHour + 1) / 2), 12);
        hourIdx = this._hourPillarIndex(hb, dayIdx % 10);
      }

      const self = this;
      const dmIdx = dayIdx % 10;
      function makePillar(gzIdx, pos) {
        const g = self.g60[gzIdx];
        const s = g.stem_index, b = g.branch_index;
        const hidden = self.jjj[ZHI[b]];
        const jeong = hidden[hidden.length - 1];
        const jIdx = GAN.indexOf(jeong.stem);
        return {
          position: pos,
          index: gzIdx,
          ganzhi: g.ganzhi,
          hangul: g.hangul,
          stem: g.stem_hanja, stem_hangul: g.stem_hangul,
          stem_index: s, stem_ohang: g.stem_ohang, stem_yinyang: g.stem_yinyang,
          branch: g.branch_hanja, branch_hangul: g.branch_hangul,
          branch_index: b, branch_ohang: g.branch_ohang, branch_yinyang: g.branch_yinyang,
          stem_sipseong: self.ssMatrix[dmIdx][s],
          branch_sipseong: self.ssMatrix[dmIdx][jIdx],
          branch_jeonggi_stem: jeong.stem,
          unsung: self.usMatrix[dmIdx][b],
          hidden: hidden.map(function (h) {
            return {
              stem: h.stem, stem_hangul: h.stem_hangul, role: h.role, days: h.days,
              sipseong: self.ssMatrix[dmIdx][GAN.indexOf(h.stem)]
            };
          }),
          naeum: g.naeum,
          gongmang: g.gongmang
        };
      }

      const pillars = {
        year: makePillar(yearIdx, 'year'),
        month: makePillar(monthIdx, 'month'),
        day: makePillar(dayIdx, 'day'),
        hour: hourIdx !== null ? makePillar(hourIdx, 'hour') : null
      };
      pillars.day.stem_sipseong = '비견';
      pillars.day.branch_sipseong = this.ssMatrix[dmIdx][GAN.indexOf(pillars.day.branch_jeonggi_stem)];

      const dayMaster = {
        stem: GAN[dmIdx], hangul: GAN_H[dmIdx],
        ohang: this.cheonganT[dmIdx].ohang, yinyang: this.cheonganT[dmIdx].yinyang,
        image: this.interp.cheongan[dmIdx].image
      };

      // ---- 오행 분포 ----
      const present = [pillars.year, pillars.month, pillars.day].concat(pillars.hour ? [pillars.hour] : []);
      const stemCounts = {}, branchCounts = {}, hiddenCounts = {}, weighted = {};
      OHANG.forEach(function (o) { stemCounts[o] = 0; branchCounts[o] = 0; hiddenCounts[o] = 0; weighted[o] = 0; });
      const roleW = { '정기': 1.0, '중기': 0.5, '여기': 0.3 };
      for (const p of present) {
        stemCounts[p.stem_ohang] += 1;
        branchCounts[p.branch_ohang] += 1;
        weighted[p.stem_ohang] += 1.0;
        for (const h of p.hidden) {
          const o = this.cheonganT[GAN.indexOf(h.stem)].ohang;
          hiddenCounts[o] += 1;
          weighted[o] += roleW[h.role];
        }
      }
      let totalW = 0; OHANG.forEach(function (o) { totalW += weighted[o]; });
      if (!totalW) totalW = 1.0;
      const percent = {}, state = {}, weightedOut = {};
      OHANG.forEach(function (o) {
        percent[o] = round(weighted[o] / totalW * 100, 1);
        weightedOut[o] = round(weighted[o], 2);
        state[o] = percent[o] >= 28.0 ? '과다' : (percent[o] <= 12.0 ? '부족' : '균형');
      });
      const ohang = {
        weights_rule: { '천간': 1.0, '지지_정기': 1.0, '지지_중기': 0.5, '지지_여기': 0.3 },
        stem_counts: stemCounts, branch_counts: branchCounts, hidden_counts: hiddenCounts,
        weighted: weightedOut, percent: percent, state: state,
        state_rule: '가중 점유율 ≥28% 과다, ≤12% 부족, 그 외 균형'
      };

      const relations = this._relations(present);
      const sinsal = this._sinsal(present, dayIdx);
      const daewoon = this._daewoon(usedMin, monthIdx, yearIdx, genderN, hour !== null, dmIdx);

      const sewoon = sewoonYear !== null ? this._sewoon(dmIdx, +sewoonYear) : null;

      // ---- 조합형 해석 ----
      const interp = this.interp;
      const ilju = interp.ilju60[dayIdx];
      const ilgan = interp.cheongan[dmIdx];
      const ssNames = [];
      for (const p of present) {
        if (p.position !== 'day') ssNames.push(p.stem_sipseong);
        ssNames.push(p.branch_sipseong);
      }
      const counts = new Map();
      for (const n of ssNames) counts.set(n, (counts.get(n) || 0) + 1);
      const sipseongInterp = Array.from(counts.entries()).sort(function (a, b) { return b[1] - a[1]; }).map(function (en) {
        const base = self.sipseongInfo[en[0]];
        return {
          name: en[0], hanja: base.hanja, count: en[1], keywords: base.keywords, meaning: base.meaning,
          strength: base.strength, caution: base.caution, advice: base.advice
        };
      });
      const ohangInterp = OHANG.map(function (o) {
        const item = interp.ohang_states.find(function (x) { return x.ohang === o && x.state === state[o]; });
        return { ohang: o, state: state[o], percent: percent[o], keywords: item.keywords, description: item.description, remedy: item.remedy };
      });
      const unsungInterp = interp.unsung12.find(function (u) { return u.name === pillars.day.unsung; });
      let strongest = OHANG[0], weakest = OHANG[0];
      OHANG.forEach(function (o) {
        if (percent[o] > percent[strongest]) strongest = o;
        if (percent[o] < percent[weakest]) weakest = o;
      });
      const summary =
        pillars.day.ganzhi + '(' + pillars.day.hangul + ') 일주, 일간 ' + dayMaster.stem + dayMaster.ohang + '(' + dayMaster.yinyang + ') — ' +
        '키워드: ' + ilju.keywords.join(', ') + '. ' +
        '일지 ' + pillars.day.branch + '는 ' + pillars.day.branch_sipseong + '·' + pillars.day.unsung + ' — ' + unsungInterp.keywords[0] + '의 기운. ' +
        '오행은 ' + strongest + ' ' + percent[strongest].toFixed(1) + '%(' + state[strongest] + '), ' + weakest + ' ' + percent[weakest].toFixed(1) + '%(' + state[weakest] + ') 흐름. ' +
        ilju.personality;

      return {
        input: {
          calendar: calendar, solar_date: isoOfDay(solarDayN), lunar: lunar,
          hour: hour, minute: hour !== null ? minute : null,
          gender: genderN, city: lc.name, longitude: lc.lon,
          time_mode: timeMode, day_change: dayChange
        },
        time: {
          given_local: hour !== null ? isoOfDay(solarDayN) + ' ' + pad2(hour) + ':' + pad2(minute) : null,
          utc_offset_at_birth_min: round(offsetUsed, 2),
          utc_offset_at_birth: this._fmtOff(offsetUsed),
          utc: fmtMin(utcMin, true),
          kst: fmtMin(kstMin, true),
          dst_or_historical_applied: dstApplied,
          used_time: hour !== null ? fmtMin(usedMin, true) : null,
          longitude_correction_min: lc.lonCorr,
          equation_of_time_min: hour !== null ? eotMin : null,
          time_case: timeCase,
          day_shifted_to_next_by_jasi23: dayShifted,
          effective_day_date: hour !== null ? isoOfDay(effDay) : null
        },
        pillars: pillars,
        day_master: dayMaster,
        ohang: ohang,
        relations: relations,
        sinsal: sinsal,
        daewoon: daewoon,
        sewoon: sewoon,
        interpretation: {
          summary: summary,
          ilju: ilju,
          ilgan: ilgan,
          sipseong: sipseongInterp,
          ohang: ohangInterp,
          unsung_day: unsungInterp
        }
      };
    }

    /** 앱 프로필 객체 → compute() */
    computeProfile(profile) {
      const p = profile || {};
      return this.compute(+p.y, +p.m, +p.d,
        p.timeKnown ? +p.hour : null, p.timeKnown ? +p.minute : 0,
        {
          calendar: p.calendar === 'lunar' ? 'lunar' : 'solar',
          lunarLeap: !!p.leap,
          gender: p.gender || null,
          city: p.city || '서울',
          timeMode: p.timeMode || 'standard',
          dayChange: p.dayChange || 'jasi23'
        });
    }

    // ---------------------------------------------------------------- relations
    _relations(present) {
      const rel = this.relT;
      const out = { '천간합': [], '천간충': [], '지지육합': [], '삼합': [], '방합': [], '육충': [], '형': [], '자형': [], '육파': [], '육해': [], '원진': [], '암합': [] };
      function pair2(a, b, x, y) { return (a === x && b === y) || (a === y && b === x); }
      for (let i = 0; i < present.length; i++) {
        for (let j = i + 1; j < present.length; j++) {
          const a = present[i], b = present[j];
          for (const r of rel.cheongan_hap) {
            if (pair2(a.stem, b.stem, r.pair[1], r.pair[2])) out['천간합'].push({ positions: [a.position, b.position], pair: r.pair[0], result_ohang: r.result_ohang });
          }
          for (const r of rel.cheongan_chung) {
            if (pair2(a.stem, b.stem, r.pair[0], r.pair[1])) out['천간충'].push({ positions: [a.position, b.position], pair: r.pair });
          }
          for (const r of rel.jiji_yukhap) {
            if (pair2(a.branch, b.branch, r.pair[0], r.pair[1])) out['지지육합'].push({ positions: [a.position, b.position], pair: r.pair, result_ohang: r.result_ohang });
          }
          const pairs = [['yukchung', '육충'], ['yukpa', '육파'], ['yukhae', '육해'], ['wonjin', '원진'], ['amhap', '암합']];
          for (const pr of pairs) {
            for (const r of rel[pr[0]]) {
              if (pair2(a.branch, b.branch, r.pair[0], r.pair[1])) out[pr[1]].push({ positions: [a.position, b.position], pair: r.pair });
            }
          }
        }
      }
      const branches = present.map(function (p) { return p.branch; });
      const bset = new Set(branches);
      for (const r of rel.samhap) {
        const inter = r.branches.filter(function (x) { return bset.has(x); });
        if (inter.length === 3) out['삼합'].push({ ohang: r.ohang, branches: r.branches, complete: true });
        else if (inter.length >= 2) out['삼합'].push({ ohang: r.ohang, branches: r.branches, complete: false, note: '반합(2글자)' });
      }
      for (const r of rel.banghap) {
        if (r.branches.every(function (x) { return bset.has(x); })) out['방합'].push({ ohang: r.ohang, branches: r.branches });
      }
      for (const r of rel.samhyeong) {
        const inter = r.branches.filter(function (x) { return branches.indexOf(x) >= 0; });
        if (inter.length === 3) out['형'].push({ type: r.type, branches: inter, note: '삼형' });
        else if (inter.length === 2) out['형'].push({ type: r.type, branches: inter, note: '형(2글자)' });
      }
      for (const r of rel.jahyeong) {
        if (branches.filter(function (x) { return x === r.branch; }).length >= 2) out['자형'].push({ branch: r.branch });
      }
      return out;
    }

    // ---------------------------------------------------------------- sinsal
    _sinsal(present, dayIdx) {
      const sn = this.sinsalT;
      const g = this.g60[dayIdx];
      const dm = GAN[dayIdx % 10];
      const yb = present[0].branch;
      const rb = g.branch_hanja;
      const self = this;
      const branches = present.map(function (p) { return { pos: p.position, b: p.branch }; });
      const res = {};
      ['도화살', '역마살', '화개살'].forEach(function (key) {
        const rule = sn[key].rule;
        const yTarget = rule[self.jijiT[ZHI.indexOf(yb)].sinsal12_group];
        const dTarget = rule[self.jijiT[ZHI.indexOf(rb)].sinsal12_group];
        res[key] = {
          rule: rule,
          by_year_branch: branches.filter(function (x) { return x.b === yTarget; }).map(function (x) { return x.pos; }),
          by_day_branch: branches.filter(function (x) { return x.b === dTarget; }).map(function (x) { return x.pos; })
        };
      });
      res['천을귀인'] = {
        targets: sn['천을귀인'].rule[dm] || [],
        found: branches.filter(function (x) { return (sn['천을귀인'].rule[dm] || []).indexOf(x.b) >= 0; }).map(function (x) { return { position: x.pos, branch: x.b }; })
      };
      ['문창귀인', '문곡귀인', '건록'].forEach(function (key) {
        const target = sn[key].rule[dm];
        res[key] = { target: target, found: branches.filter(function (x) { return x.b === target; }).map(function (x) { return x.pos; }) };
      });
      const yangTarget = sn['양인살'].rule_yang_stems_only[dm];
      res['양인살'] = { target: yangTarget, found: branches.filter(function (x) { return x.b === yangTarget; }).map(function (x) { return x.pos; }) };
      res['공망'] = { xun: g.xun, targets: g.gongmang, found: branches.filter(function (x) { return g.gongmang.indexOf(x.b) >= 0; }).map(function (x) { return x.pos; }) };

      function sinsal12(baseBranch) {
        const grp = self.jijiT[ZHI.indexOf(baseBranch)].sinsal12_group;
        const table = sn['십이신살'].table[grp]; // {신살명: 지지}
        const inv = {};
        Object.keys(table).forEach(function (k) { inv[table[k]] = k; });
        const positions = {};
        branches.forEach(function (x) { positions[x.pos] = inv[x.b] || null; });
        return { group: grp, positions: positions };
      }
      res['십이신살'] = { by_year_branch: sinsal12(yb), by_day_branch: sinsal12(rb) };
      return res;
    }

    // ---------------------------------------------------------------- daewoon
    _daewoon(usedMin, monthIdx, yearIdx, gender, hourKnown, dmIdx) {
      const isYangYear = (yearIdx % 10) % 2 === 0;
      if (!gender) {
        return { direction: null, note: 'gender 미지정으로 순역 방향 생략', daewoon_su: null, list: [] };
      }
      const forward = (isYangYear && gender === 'M') || ((!isYangYear) && gender === 'F');
      const direction = forward ? '순행' : '역행';
      const usedYear = dayToYmd(Math.floor(usedMin / 1440)).y;
      const events = this._jieEvents(usedYear);
      let delta = null;
      if (forward) {
        let nxt = null;
        for (const e of events) { if (e.min > usedMin) { nxt = e.min; break; } }
        if (nxt !== null) delta = nxt - usedMin;
      } else {
        let prv = null;
        for (const e of events) { if (e.min <= usedMin) prv = e.min; else break; }
        if (prv !== null) delta = usedMin - prv;
      }
      let su = null, exactYears = null, remMonths = null;
      if (hourKnown && delta !== null) {
        const days = delta / 1440.0;
        exactYears = days / 3.0;
        su = Math.floor(exactYears + 0.5);
        remMonths = round((exactYears - Math.floor(exactYears)) * 12, 1);
      }
      const list = [];
      if (su !== null) {
        for (let i = 1; i <= 10; i++) {
          const idx = forward ? mod(monthIdx + i, 60) : mod(monthIdx - i, 60);
          const g = this.g60[idx];
          const startYear = usedYear + su + 10 * (i - 1);
          const jeong = this.jjj[g.branch_hanja][this.jjj[g.branch_hanja].length - 1];
          list.push({
            index: i, ganzhi: g.ganzhi, hangul: g.hangul,
            start_age: su + 10 * (i - 1), end_age: su + 10 * i - 1,
            start_year: startYear, end_year: startYear + 9,
            stem: g.stem_hanja, branch: g.branch_hanja,
            naeum: g.naeum,
            stem_sipseong: this.ssMatrix[dmIdx][g.stem_index],
            branch_sipseong: this.ssMatrix[dmIdx][GAN.indexOf(jeong.stem)],
            unsung: this.usMatrix[dmIdx][g.branch_index]
          });
        }
      }
      return {
        direction: direction,
        yang_year: isYangYear,
        daewoon_su: su,
        exact_years_after_birth: exactYears !== null ? round(exactYears, 3) : null,
        remainder_months: remMonths,
        basis: '대운수 = 절입까지의 일수 ÷ 3 (3일=1년), 반올림. 첫 대운 = 월주 다음(순행)/이전(역행) 간지.',
        list: list
      };
    }

    // ---------------------------------------------------------------- sewoon
    _sewoon(dmStemIdx, sy) {
      if (sy < 1900 || sy > 2050) throw new SajuError('신년운세는 1900~2050년만 계산할 수 있습니다: ' + sy);
      const syIdx = mod(sy - 4, 60);
      const syG = this.g60[syIdx];
      const months = [];
      for (let mo = 1; mo <= 12; mo++) {
        const dt = ymdToDay(sy, mo, 15) * 1440 + 720;
        const yIdx = this._yearPillarIndex(dt);
        const mIdx = this._monthPillarIndex(dt, yIdx);
        const mg = this.g60[mIdx];
        const mjeong = this.jjj[mg.branch_hanja][this.jjj[mg.branch_hanja].length - 1];
        months.push({
          month: mo, ganzhi: mg.ganzhi, hangul: mg.hangul,
          stem_sipseong: this.ssMatrix[dmStemIdx][mg.stem_index],
          branch_sipseong: this.ssMatrix[dmStemIdx][GAN.indexOf(mjeong.stem)],
          unsung: this.usMatrix[dmStemIdx][mg.branch_index]
        });
      }
      const jeong = this.jjj[syG.branch_hanja][this.jjj[syG.branch_hanja].length - 1];
      return {
        year: sy, ganzhi: syG.ganzhi, hangul: syG.hangul,
        stem: syG.stem_hanja, branch: syG.branch_hanja,
        stem_sipseong: this.ssMatrix[dmStemIdx][syG.stem_index],
        branch_sipseong: this.ssMatrix[dmStemIdx][GAN.indexOf(jeong.stem)],
        unsung: this.usMatrix[dmStemIdx][syG.branch_index],
        months: months
      };
    }

    sewoonFor(result, year) {
      return this._sewoon(result.pillars.day.stem_index, +year);
    }

    // ======================================================================
    //  확장: 일진 길일·흉일 판정 / 월간 달력 / 신년운세 / 궁합
    // ======================================================================
    _fortuneContext(result) {
      const day = result.pillars.day;
      const dmIdx = day.stem_index;
      const sn = this.sinsalT;
      const dmHanja = GAN[dmIdx];
      const dayInGroup = this.jijiT[ZHI.indexOf(day.branch)].sinsal12_group;
      return {
        dmIdx: dmIdx,
        dmStem: dmHanja,
        dmBranch: day.branch,
        dmBranchIdx: day.branch_index,
        yearBranch: result.pillars.year.branch,
        yearBranchIdx: result.pillars.year.branch_index,
        gongmang: day.gongmang || [],
        cheoneul: sn['천을귀인'].rule[dmHanja] || [],
        문창: sn['문창귀인'].rule[dmHanja],
        문곡: sn['문곡귀인'].rule[dmHanja],
        건록: sn['건록'].rule[dmHanja],
        양인: sn['양인살'].rule_yang_stems_only[dmHanja],
        도화: sn['도화살'].rule[dayInGroup],
        역마: sn['역마살'].rule[dayInGroup],
        화개: sn['화개살'].rule[dayInGroup],
        공망: sn['공망']
      };
    }

    /** 두 지지 사이의 관계 목록 (합·충·형·파·해·원진·암합) */
    branchRelations(a, b) {
      const rel = this.relT;
      const out = [];
      function pair2(x, y, p) { return (x === p[0] && y === p[1]) || (x === p[1] && y === p[0]); }
      for (const r of rel.jiji_yukhap) if (pair2(a, b, r.pair)) out.push({ type: '육합', detail: a + b + ' 육합(→' + r.result_ohang + ')', tone: 'good' });
      if (a !== b) {
        for (const r of rel.samhap) if (r.branches.indexOf(a) >= 0 && r.branches.indexOf(b) >= 0) out.push({ type: '삼합', detail: a + b + ' 삼합·반합(' + r.ohang + '局)', tone: 'good' });
        for (const r of rel.banghap) if (r.branches.indexOf(a) >= 0 && r.branches.indexOf(b) >= 0) out.push({ type: '방합', detail: a + b + ' 방합(' + r.ohang + ')', tone: 'good' });
      }
      for (const r of rel.yukchung) if (pair2(a, b, r.pair)) out.push({ type: '충', detail: a + b + ' 충', tone: 'bad' });
      for (const r of rel.samhyeong) {
        if (a !== b && r.branches.indexOf(a) >= 0 && r.branches.indexOf(b) >= 0) out.push({ type: '형', detail: a + b + ' ' + r.type, tone: 'bad' });
      }
      if (a === b) {
        for (const r of rel.jahyeong) if (r.branch === a) out.push({ type: '자형', detail: a + a + ' 자형', tone: 'bad' });
      }
      for (const r of rel.yukpa) if (pair2(a, b, r.pair)) out.push({ type: '파', detail: a + b + ' 육파', tone: 'bad' });
      for (const r of rel.yukhae) if (pair2(a, b, r.pair)) out.push({ type: '해', detail: a + b + ' 육해', tone: 'bad' });
      for (const r of rel.wonjin) if (pair2(a, b, r.pair)) out.push({ type: '원진', detail: a + b + ' 원진', tone: 'bad' });
      for (const r of rel.amhap) if (pair2(a, b, r.pair)) out.push({ type: '암합', detail: a + b + ' 암합', tone: 'good' });
      return out;
    }

    stemRelations(a, b) {
      const rel = this.relT;
      const out = [];
      function pair2(x, y, p) { return (x === p[0] && y === p[1]) || (x === p[1] && y === p[0]); }
      for (const r of rel.cheongan_hap) if (pair2(a, b, [r.pair[1], r.pair[2]])) out.push({ type: '천간합', detail: a + b + ' 천간합(→' + r.result_ohang + ')', tone: 'good' });
      for (const r of rel.cheongan_chung) if (pair2(a, b, r.pair)) out.push({ type: '천간충', detail: a + b + ' 천간충', tone: 'bad' });
      if (a === b) out.push({ type: '동일', detail: a + b + ' 같은 천간', tone: 'neutral' });
      return out;
    }

    _sipseongStem(dmIdx, stemIdx) { return this.ssMatrix[dmIdx][stemIdx]; }
    _sipseongBranch(dmIdx, branchIdx) {
      const h = this.jjj[ZHI[branchIdx]];
      return this.ssMatrix[dmIdx][GAN.indexOf(h[h.length - 1].stem)];
    }

    /** 일진(하나의 간지)이 내 사주에 어떤 날인지 점수화 */
    _scorePillar(result, stemIdx, branchIdx) {
      const ctx = this._fortuneContext(result);
      const dmIdx = ctx.dmIdx;
      const stemHanja = GAN[stemIdx], branchHanja = ZHI[branchIdx];
      const ssStem = this._sipseongStem(dmIdx, stemIdx);
      const ssBranch = this._sipseongBranch(dmIdx, branchIdx);
      const unsung = this.usMatrix[dmIdx][branchIdx];

      const BASE = {
        '비견': { wealth: -5, work: 5, social: 0, condition: 2 },
        '겁재': { wealth: -30, work: -5, social: -10, condition: -5 },
        '식신': { wealth: 10, work: 12, social: 10, condition: 8 },
        '상관': { wealth: 6, work: 8, social: -6, condition: 0 },
        '편재': { wealth: 22, work: 8, social: 8, condition: 0 },
        '정재': { wealth: 25, work: 10, social: 4, condition: 2 },
        '편관': { wealth: -4, work: 14, social: -4, condition: -4 },
        '정관': { wealth: 4, work: 18, social: 10, condition: 0 },
        '편인': { wealth: -2, work: 4, social: -6, condition: 2 },
        '정인': { wealth: 2, work: 10, social: 8, condition: 6 }
      };
      const UNSUNG_D = {
        '장생': { condition: 8, work: 4 }, '관대': { condition: 7, work: 4 }, '임관': { condition: 8, work: 5 },
        '제왕': { condition: 9, work: 5 }, '양': { condition: 5, work: 3 },
        '쇠': { condition: -3 }, '병': { condition: -5 },
        '사': { condition: -8, work: -4 }, '묘': { condition: -8, work: -4 }, '절': { condition: -9, work: -5 },
        '태': { condition: -2 }, '목욕': { condition: -3, social: 2 }
      };
      const REL_D = {
        '육합': { wealth: 6, work: 6, social: 15, condition: 4 },
        '삼합': { wealth: 6, work: 8, social: 10, condition: 4 },
        '방합': { wealth: 3, work: 4, social: 6, condition: 3 },
        '암합': { wealth: 2, work: 0, social: 5, condition: 0 },
        '충': { wealth: -12, work: -10, social: -15, condition: -8 },
        '형': { wealth: -4, work: -6, social: -10, condition: -6 },
        '자형': { wealth: -2, work: -4, social: -6, condition: -4 },
        '파': { wealth: -4, work: -4, social: -8, condition: -3 },
        '해': { wealth: -3, work: -3, social: -6, condition: -3 },
        '원진': { wealth: -4, work: -5, social: -12, condition: -4 }
      };

      const sc = { wealth: 50, work: 50, social: 50, condition: 50 };
      const reasons = [];
      function add(d, k) {
        const keys = ['wealth', 'work', 'social', 'condition'];
        for (const kk of keys) { let v = (d[kk] || 0); if (k !== undefined && k !== 1) v = v * k; sc[kk] += v; }
      }

      add(BASE[ssStem]);
      reasons.push({
        label: '천간 십성', text: ssStem + '(' + this.sipseongHanja[ssStem] + ') — ' + this.sipseongInfo[ssStem].keywords.join('·'),
        tone: this.sipseongGroup[ssStem] === '재성' ? 'good' : (ssStem === '겁재' ? 'bad' : 'info')
      });
      add(BASE[ssBranch], 0.5);
      reasons.push({
        label: '지지 십성', text: ssBranch + '(' + this.sipseongHanja[ssBranch] + ') — ' + this.sipseongInfo[ssBranch].keywords.join('·'),
        tone: this.sipseongGroup[ssBranch] === '재성' ? 'good' : (ssBranch === '겁재' ? 'bad' : 'info')
      });
      add(UNSUNG_D[unsung] || {});
      const unsungInfo = this.interp.unsung12.find(function (u) { return u.name === unsung; });
      reasons.push({
        label: '12운성', text: unsung + '(' + (unsungInfo ? unsungInfo.hanja : '') + ') — ' + (unsungInfo ? unsungInfo.keywords.join('·') : ''),
        tone: (UNSUNG_D[unsung] || {}).condition >= 5 ? 'good' : ((UNSUNG_D[unsung] || {}).condition <= -5 ? 'bad' : 'info')
      });

      // 오늘 지지 ↔ 내 일지(1.0), 연지(0.5)
      const relDay = this.branchRelations(branchHanja, ctx.dmBranch);
      const relYear = this.branchRelations(branchHanja, ctx.yearBranch);
      const seenRel = {};
      relDay.forEach(function (r) {
        add(REL_D[r.type] || {});
        seenRel[r.type] = true;
        reasons.push({ label: '일지 ' + r.type, text: r.detail + ' (내 일지 ' + ctx.dmBranch + ')', tone: r.tone === 'good' ? 'good' : 'bad' });
      });
      relYear.forEach(function (r) {
        if (seenRel[r.type]) return;
        add(REL_D[r.type] || {}, 0.5);
        reasons.push({ label: '연지 ' + r.type, text: r.detail + ' (내 연지 ' + ctx.yearBranch + ')', tone: r.tone === 'good' ? 'good' : 'bad' });
      });

      // 천간 ↔ 내 일간
      const stemRel = this.stemRelations(stemHanja, ctx.dmStem);
      stemRel.forEach(function (r) {
        if (r.type === '천간합') { add({ social: 6, work: 4 }); reasons.push({ label: '천간합', text: r.detail + ' (내 일간 ' + ctx.dmStem + ')', tone: 'good' }); }
        else if (r.type === '천간충') { add({ work: -8, social: -6, condition: -4 }); reasons.push({ label: '천간충', text: r.detail + ' (내 일간 ' + ctx.dmStem + ')', tone: 'bad' }); }
      });

      // 신살·공망
      if (ctx.cheoneul.indexOf(branchHanja) >= 0) {
        add({ social: 8, work: 6, condition: 2 });
        reasons.push({ label: '천을귀인', text: '지지 ' + branchHanja + '이 천을귀인 — 어려울 때 돕는 사람이 나타난다', tone: 'good' });
      }
      if (ctx.문창 === branchHanja || ctx.문곡 === branchHanja) {
        add({ work: 5, condition: 2 });
        reasons.push({ label: ctx.문창 === branchHanja ? '문창귀인' : '문곡귀인', text: '지지 ' + branchHanja + '이 ' + (ctx.문창 === branchHanja ? '문창귀인' : '문곡귀인') + ' — 글·표현·학습에 힘이 실린다', tone: 'good' });
      }
      if (ctx.도화 === branchHanja) { add({ social: 6 }); reasons.push({ label: '도화살', text: '지지 ' + branchHanja + '이 도화살 — 인기·표현·인연의 기운', tone: 'good' }); }
      if (ctx.역마 === branchHanja) { add({ work: 4, wealth: 2 }); reasons.push({ label: '역마살', text: '지지 ' + branchHanja + '이 역마살 — 이동·외근·거래에 기운이 실린다', tone: 'info' }); }
      if (ctx.화개 === branchHanja) { add({ work: 4, condition: 2 }); reasons.push({ label: '화개살', text: '지지 ' + branchHanja + '이 화개살 — 공부·몰입·내면 정리에 좋다', tone: 'info' }); }
      if (ctx.gongmang.indexOf(branchHanja) >= 0) {
        add({ wealth: -6, work: -6, social: -2 });
        reasons.push({ label: '공망', text: '지지 ' + branchHanja + '이 내 일주 공망(' + ctx.gongmang.join('') + ') — 기대가 비거나 허해지기 쉬움', tone: 'bad' });
      }

      ['wealth', 'work', 'social', 'condition'].forEach(function (k) { sc[k] = Math.max(0, Math.min(100, Math.round(sc[k]))); });
      const total = Math.round(sc.wealth * 0.4 + sc.work * 0.25 + sc.social * 0.2 + sc.condition * 0.15);
      let verdict;
      if (total >= 60) verdict = '길일';
      else if (total <= 42) verdict = '주의';
      else verdict = '평길';
      // 겁재일은 길일로 판정되지 않게(지출·손실 주의 원칙) 최대 평길
      if (ssStem === '겁재' && verdict === '길일') verdict = '평길';

      return {
        stemIdx: stemIdx, branchIdx: branchIdx, stem: stemHanja, branch: branchHanja,
        sipseongStem: ssStem, sipseongBranch: ssBranch, unsung: unsung,
        scores: sc, total: total, verdict: verdict, tag: verdict === '길일' ? '吉' : (verdict === '주의' ? '慎' : '平'),
        reasons: reasons
      };
    }

    _headline(ssStem, verdict) {
      const H = {
        '편재': { '길일': '돈이 잘 도는 길일입니다', '평길': '기회를 골라 잡아야 하는 무난한 날입니다', '주의': '지출이 새기 쉬워 조심할 날이에요' },
        '정재': { '길일': '계약·정산·수입에 좋은 길일입니다', '평길': '꼼꼼한 정산이 힘을 발휘할 날입니다', '주의': '돈 문제는 한 번 더 확인할 날이에요' },
        '겁재': { '주의': '큰 지출·손실을 조심할 날이에요', '평길': '지출을 한 번 더 점검할 날입니다', '길일': '동료와 힘을 모으면 뜻밖의 소득이 있는 날입니다' },
        '비견': { '길일': '동료와 힘을 모으기 좋은 길일입니다', '평길': '내 페이스대로 가는 무난한 날입니다', '주의': '고집·경쟁을 피할 날이에요' },
        '식신': { '길일': '먹거리·표현·생산에 좋은 길일입니다', '평길': '편안하게 즐기기 좋은 무난한 날입니다', '주의': '과식·나태를 조심할 날이에요' },
        '상관': { '길일': '재주와 표현으로 성과를 내기 좋은 길일입니다', '평길': '재주가 빛나되 말조심할 날입니다', '주의': '말과 감정이 날카로워지기 쉬운 날이에요' },
        '편관': { '길일': '강한 추진력으로 이기기 좋은 길일입니다', '평길': '압박을 기회로 바꾸는 날입니다', '주의': '무리한 승부는 피할 날이에요' },
        '정관': { '길일': '계약·품위·신뢰에 좋은 길일입니다', '평길': '반듯하게 처리하는 무난한 날입니다', '주의': '서류·규칙을 꼼꼼히 챙길 날이에요' },
        '편인': { '길일': '공부·문서·아이디어에 좋은 길일입니다', '평길': '생각이 깊어지고 문서에 힘이 실리는 날입니다', '주의': '생각이 많아져 지치기 쉬운 날이에요' },
        '정인': { '길일': '귀인·문서·학습에 좋은 길일입니다', '평길': '배움과 문서가 도와주는 무난한 날입니다', '주의': '의존과 미루기를 조심할 날이에요' }
      };
      return '오늘은 ' + ssStem + '(' + this.sipseongHanja[ssStem] + ')일 · ' + H[ssStem][verdict];
    }

    _actions(ssStem, verdict) {
      const A = {
        '정재': { doWell: ['계약·정산·미수금 정리', '영업·제안·판매 활동', '수입·지출 계획 점검'], avoid: ['충동구매·큰 지출', '도박·무리한 투자'], care: ['결제 내역 한 번 더 확인', '작은 정리부터 시작'] },
        '편재': { doWell: ['거래처 연락·영업·제안', '수입원 점검·새 기회 탐색', '외근·이동하며 일하기'], avoid: ['충동구매·과소비', '도박·무리한 투자'], care: ['쓸 돈은 먼저 정해두기', '들어오는 돈은 바로 기록'] },
        '겁재': { doWell: ['지출 내역 점검·가계부 정리', '보증·대여금 서류 재확인'], avoid: ['큰 지출·투자', '동업·보증·대여금'], care: ['현금 흐름 점검', '충동 결제 하루 미루기'] },
        '비견': { doWell: ['동료·친구와 협업', '운동·자기 관리', '함께하는 모임'], avoid: ['비교·과열 경쟁', '보증·공동 지출'], care: ['내 페이스 유지', '지출은 나눠서'] },
        '식신': { doWell: ['맛있는 한 끼·식사 자리', '콘텐츠 제작·표현 활동', '기획·취미'], avoid: ['과식·과음', '게으름·미루기'], care: ['천천히 즐기기', '작은 창작 하나'] },
        '상관': { doWell: ['창작·발표·기획', '문제 해결 제안', '기술·재주 발휘'], avoid: ['윗사람과의 언쟁', '말실수·감정적 표현'], care: ['말 한 번 더 생각하기', '메모로 남기기'] },
        '정관': { doWell: ['공식 일정·계약 처리', '보고서·문서 제출', '약속·예절 챙기기'], avoid: ['무리한 승부·과로', '즉흥적 결정'], care: ['해야 할 일 목록 정리', '규칙대로 차분히'] },
        '편관': { doWell: ['어려운 일 정면 돌파', '체력·정신 관리', '책임감 있게 마무리'], avoid: ['감정적 대응', '과로·다툼'], care: ['우선순위 정리', '호흡·휴식 챙기기'] },
        '편인': { doWell: ['공부·독서·자격 준비', '문서·자료 정리', '혼자만의 몰입'], avoid: ['미루기·생각에만 머물기', '오해·의심'], care: ['생각을 메모로 정리', '작게라도 실행'] },
        '정인': { doWell: ['공부·독서·자격 준비', '문서·계약 확인', '어른·귀인과 연락'], avoid: ['의존·미루기', '과한 걱정'], care: ['도움을 한 번 요청', '문서 꼼꼼히'] }
      };
      const a = A[ssStem];
      if (verdict === '길일') return { recommend: a.doWell, avoid: a.avoid };
      if (verdict === '주의') return { recommend: a.care, avoid: a.avoid };
      return { recommend: a.care, avoid: a.avoid };
    }

    /** 오늘(지정일)의 길일·흉일 운세 — result는 내 사주 compute() 결과 */
    dayFortune(result, dayN) {
      this._checkDay(dayN);
      const idx = this.dayPillarIndex(dayN);
      const g = this.g60[idx];
      const sc = this._scorePillar(result, g.stem_index, g.branch_index);
      const noon = dayN * 1440 + 720;
      const yIdx = this._yearPillarIndex(noon);
      const mIdx = this._monthPillarIndex(noon, yIdx);
      const yg = this.g60[yIdx], mg = this.g60[mIdx];
      const t = dayToYmd(dayN);
      const lunar = this.solarToLunar(t.y, t.m, t.d);
      const act = this._actions(sc.sipseongStem, sc.verdict);
      const termInfo = this.termInfoForDay(dayN);
      const dayPillar = {
        index: idx, ganzhi: g.ganzhi, hangul: g.hangul, stem: g.stem_hanja, stem_hangul: g.stem_hangul,
        branch: g.branch_hanja, branch_hangul: g.branch_hangul, naeum: g.naeum,
        stem_ohang: g.stem_ohang, branch_ohang: g.branch_ohang, gongmang: g.gongmang, xun: g.xun
      };
      return {
        day: dayN, y: t.y, m: t.m, d: t.d, iso: isoOfDay(dayN),
        weekdayIdx: weekdayIdx(dayN), weekday: weekdayName(dayN),
        lunar: lunar, iljin: dayPillar,
        yearPillar: { ganzhi: yg.ganzhi, hangul: yg.hangul, stem: yg.stem_hanja, branch: yg.branch_hanja, stem_ohang: yg.stem_ohang, branch_ohang: yg.branch_ohang },
        monthPillar: { ganzhi: mg.ganzhi, hangul: mg.hangul, stem: mg.stem_hanja, branch: mg.branch_hanja, stem_ohang: mg.stem_ohang, branch_ohang: mg.branch_ohang },
        sipseongStem: sc.sipseongStem, sipseongBranch: sc.sipseongBranch, unsung: sc.unsung,
        scores: sc.scores, total: sc.total, verdict: sc.verdict, tag: sc.tag,
        headline: this._headline(sc.sipseongStem, sc.verdict),
        reasons: sc.reasons, recommend: act.recommend, avoid: act.avoid,
        termInfo: termInfo
      };
    }

    /** 한 달 전체의 길일·흉일 달력 */
    monthFortunes(result, y, m) {
      const dim = daysInMonth(y, m);
      const out = [];
      for (let d = 1; d <= dim; d++) out.push(this.dayFortune(result, ymdToDay(y, m, d)));
      return out;
    }

    /** 신년운세 (세운+12개월 월운) */
    newYearFortune(result, year) {
      const sy = +year;
      const sw = this.sewoonFor(result, sy);
      const self = this;
      const dm = result.pillars.day;
      const sInfo = this.sipseongInfo;
      const ssStem = sInfo[sw.stem_sipseong];
      const ssBranch = sInfo[sw.branch_sipseong];
      const unsungInfo = this.interp.unsung12.find(function (u) { return u.name === sw.unsung; });
      const gS = this.sipseongGroup[sw.stem_sipseong];
      const gB = this.sipseongGroup[sw.branch_sipseong];

      const summary = [
        sy + '년은 ' + sw.ganzhi + '(' + sw.hangul + ')년. 일간 ' + dm.stem + dm.stem_hangul + '(' + dm.stem_ohang + ') 위로 ' +
          sw.stem_sipseong + '(' + ssStem.hanja + ')의 기운이 들어오는 해입니다. ' + ssStem.meaning,
        '지지는 ' + sw.branch + '(' + sw.branch_hangul + ')로 ' + sw.branch_sipseong + '(' + ssBranch.hanja + ')의 기운을 받칩니다. ' + ssBranch.meaning,
        '한 해의 자리(12운성)는 ' + sw.unsung + '(' + (unsungInfo ? unsungInfo.hanja : '') + ') — ' + (unsungInfo ? unsungInfo.core : '') +
          ' 강점: ' + (ssStem.strength || '') + ' 주의: ' + (ssStem.caution || '')
      ];

      const WEALTH = {
        '재성': { keyword: '들어오는 재물', text: '재성의 해 — 수입·거래·보상이 구체적으로 모습을 드러냅니다. 실적과 정산을 꼼꼼히 챙길수록 돈이 남습니다.' },
        '식상': { keyword: '만들어 버는 해', text: '식상의 해 — 재주와 표현이 소득으로 이어집니다. 만들고 보여주는 일을 늘리면 수입도 따라옵니다.' },
        '비겁': { keyword: '나눠 쓰는 해', text: '비겁의 해 — 들어오는 만큼 나가는 지출도 늘기 쉽습니다. 큰 투자·동업·보증은 신중하게, 고정 지출부터 점검하세요.' },
        '관성': { keyword: '안정·승진으로 버는 해', text: '관성의 해 — 직책·자격·신뢰가 소득의 바탕이 됩니다. 규칙과 절차를 지킬수록 안정적으로 쌓입니다.' },
        '인성': { keyword: '문서·자산으로 쌓는 해', text: '인성의 해 — 배움과 문서, 계약·자산 정리가 재물의 씨앗이 됩니다. 공부·자격에 쓰는 돈은 아끼지 마세요.' }
      };
      const WORK = {
        '관성': { keyword: '책임과 승진', text: '관성의 해 — 맡은 일이 커지고 직책·평가가 따라옵니다. 보고·문서·약속을 반듯하게 챙기면 좋습니다.' },
        '식상': { keyword: '성과와 표현', text: '식상의 해 — 기획·제작·영업에서 성과가 드러납니다. 다만 말과 감정의 날은 다듬으세요.' },
        '재성': { keyword: '실무·영업', text: '재성의 해 — 거래와 실무 성과가 빛납니다. 목표를 숫자로 잡고 움직일 때 가장 잘 굴러갑니다.' },
        '인성': { keyword: '배움·자격', text: '인성의 해 — 공부·자격·연구에서 힘이 나옵니다. 문서와 자료를 정리하며 기반을 다지는 한 해입니다.' },
        '비겁': { keyword: '독립·경쟁', text: '비겁의 해 — 동료와 함께하거나 독립을 준비하기 좋습니다. 경쟁심이 과해지지 않게 페이스를 지키세요.' }
      };
      const SOCIAL = {
        '인성': { keyword: '귀인과 윗사람', text: '인성의 해 — 어른·선배·귀인의 도움이 따릅니다. 도움을 부탁하고, 문서로 남기면 관계가 오래갑니다.' },
        '비겁': { keyword: '동료와 경쟁', text: '비겁의 해 — 동료·친구와의 관계가 힘이 되지만, 비교와 금전 거래는 선을 지키세요.' },
        '식상': { keyword: '표현과 인기', text: '식상의 해 — 표현력과 인기가 높아집니다. 말조심·약속을 지키는 것으로 신뢰를 쌓으세요.' },
        '재성': { keyword: '현실적인 인연', text: '재성의 해 — 생활과 밀착된 인연이 늘어납니다. 거래처·고객·가정과의 관계를 챙기기 좋습니다.' },
        '관성': { keyword: '신뢰와 규율', text: '관성의 해 — 공적인 자리에서 신뢰가 쌓입니다. 예절과 약속을 지키는 것이 곧 인맥입니다.' }
      };
      const HEALTH_BY_UNSUNG = {
        '장생': '기운이 새로 오르는 해 — 컨디션 회복이 빠르고 활동량이 늘어납니다. 수면 리듬만 지키세요.',
        '관대': '몸과 마음이 자라는 해 — 배우고 움직이는 일에 체력이 따라줍니다. 무리한 다이어트는 피하세요.',
        '임관': '활동이 왕성한 해 — 일이 많아지니 식사·수면 시간을 고정하세요.',
        '제왕': '기운이 정점인 해 — 에너지가 넘치지만 과로·고혈압·화에 주의하세요.',
        '양': '기운이 오르는 해 — 회복이 빠르나 과신은 금물, 정기 검진을 챙기세요.',
        '쇠': '페이스 조절이 필요한 해 — 무리한 일정은 나눠서, 정기 검진을 챙기세요.',
        '병': '몸이 신호를 보내는 해 — 작은 피곤도 넘기지 말고 쉬어가세요.',
        '사': '에너지가 안으로 모이는 해 — 과로·수면 부족을 피하고 회복 시간을 확보하세요.',
        '묘': '기운이 움츠러드는 해 — 컨디션 기복이 있으니 무리한 운동·술을 줄이세요.',
        '절': '에너지가 끊기는 해 — 무리한 도전보다 체력 관리와 휴식을 우선하세요.',
        '태': '새로 잉태하는 해 — 생활 리듬이 흔들리기 쉬워 식사·수면 시간을 고정하세요.',
        '목욕': '변동이 많은 해 — 이동·환경 변화에 컨디션이 흔들리지 않게 루틴을 지키세요.'
      };
      const weakestOhang = result.interpretation.ohang.slice().sort(function (a, b) { return a.percent - b.percent; })[0];
      const health = {
        keyword: sw.unsung + '의 해',
        text: (HEALTH_BY_UNSUNG[sw.unsung] || '컨디션을 살피며 무리하지 마세요.') + ' 오행 중 ' + weakestOhang.ohang + '(' + weakestOhang.percent + '%)이 가장 약하니 ' + weakestOhang.remedy
      };

      const keywords = {
        wealth: Object.assign({ label: '재물운' }, WEALTH[gS], gS !== gB ? { note: '지지 기운: ' + gB + ' — ' + ssBranch.keywords.join('·') } : {}),
        work: Object.assign({ label: '일·사업운' }, WORK[gS]),
        social: Object.assign({ label: '대인운' }, SOCIAL[gS]),
        health: Object.assign({ label: '건강운' }, health)
      };

      const ctxResult = result;
      const months = sw.months.map(function (m) {
        const g = self.g60.find(function (x) { return x.ganzhi === m.ganzhi; });
        const sc = self._scorePillar(ctxResult, g.stem_index, g.branch_index);
        let line;
        if (sc.verdict === '길일') line = m.stem_sipseong + '·' + m.branch_sipseong + ' — 수입·성과가 따르는 달';
        else if (sc.verdict === '주의') line = m.stem_sipseong + '·' + m.branch_sipseong + ' — 지출·마찰을 조심할 달';
        else line = m.stem_sipseong + '·' + m.branch_sipseong + ' — 무난하게 흐르는 달';
        return {
          month: m.month, ganzhi: m.ganzhi, hangul: m.hangul,
          stem_sipseong: m.stem_sipseong, branch_sipseong: m.branch_sipseong, unsung: m.unsung,
          mark: sc.verdict, tag: sc.tag, total: sc.total, line: line,
          reasons: sc.reasons.filter(function (r) { return r.tone !== 'info'; }).slice(0, 2).map(function (r) { return r.text; })
        };
      });

      return {
        year: sy, title: newYearTitle(sy), ganzhi: sw.ganzhi, hangul: sw.hangul,
        stem: sw.stem, branch: sw.branch, unsung: sw.unsung,
        stem_sipseong: sw.stem_sipseong, branch_sipseong: sw.branch_sipseong,
        summary: summary, keywords: keywords, months: months
      };
    }

    /** 궁합 — 두 사람의 계산 결과(compute) 비교, 100점 만점 근거 투명 공개 */
    compatibility(a, b) {
      const self = this;
      const dayA = a.pillars.day, dayB = b.pillars.day;
      const yearA = a.pillars.year, yearB = b.pillars.year;
      const items = [];

      // 1) 오행 보완도 (30점)
      const pa = a.ohang.percent, pb = b.ohang.percent;
      let compRaw = 0, diffSum = 0;
      const ohangRows = OHANG.map(function (o) {
        const surA = Math.max(0, pa[o] - 20), defA = Math.max(0, 20 - pa[o]);
        const surB = Math.max(0, pb[o] - 20), defB = Math.max(0, 20 - pb[o]);
        const c = Math.min(surA, defB) + Math.min(surB, defA);
        compRaw += c; diffSum += Math.abs(pa[o] - pb[o]);
        return { ohang: o, a: pa[o], b: pb[o], contribute: round(c, 1), stateA: a.ohang.state[o], stateB: b.ohang.state[o] };
      });
      const compScore = Math.min(20, Math.round(compRaw * 20 / 30));
      const balanceScore = Math.max(0, Math.round(10 - diffSum * 10 / 60));
      const ohangScore = Math.min(30, compScore + balanceScore);
      items.push({
        key: 'ohang', label: '오행 보완도', score: ohangScore, max: 30,
        detail: '서로 부족한 오행을 채워주는 정도 ' + compScore + '/20 (과잉·부족이 30%p 넘게 맞물리면 만점) + 두 사람 오행이 고루 닮은 정도 ' + balanceScore + '/10 (차이 0이면 10점)',
        rows: ohangRows
      });

      // 2) 일간 관계 (25점)
      const sAB = this.ssMatrix[dayA.stem_index][dayB.stem_index];
      const sBA = this.ssMatrix[dayB.stem_index][dayA.stem_index];
      const stemRels = this.stemRelations(dayA.stem, dayB.stem);
      const stemRelTypes = stemRels.map(function (r) { return r.type; });
      let stemScore, stemDetail;
      if (stemRelTypes.indexOf('천간합') >= 0) {
        const r = stemRels.find(function (x) { return x.type === '천간합'; });
        stemScore = 25;
        stemDetail = r.detail + ' — 서로 끌어당기는 결합. 생각과 감정이 자연스럽게 통합니다.';
      } else if (stemRelTypes.indexOf('천간충') >= 0) {
        stemScore = 7;
        stemDetail = dayA.stem + dayB.stem + ' 천간충 — 생각과 표현 방식이 정면으로 부딪힙니다. 다름을 인정하는 대화가 필요합니다.';
      } else if (stemRelTypes.indexOf('동일') >= 0) {
        stemScore = 14;
        stemDetail = '같은 일간(' + dayA.stem + ') — 닮은 만큼 이해가 빠르고, 고집도 함께 세집니다.';
      } else {
        const MAP = { '정재': 22, '정관': 21, '정인': 20, '식신': 19, '편재': 18, '상관': 16, '편관': 15, '편인': 14, '비견': 14, '겁재': 9 };
        stemScore = MAP[sAB];
        stemDetail = '일간 ' + dayA.stem + '(' + dayA.stem_hangul + ')이 ' + dayB.stem + '(' + dayB.stem_hangul + ')을 ' + sAB + '(' + this.sipseongHanja[sAB] + ')로 봅니다 · 상대는 나를 ' + sBA + '로 봅니다';
      }
      items.push({ key: 'stem', label: '일간 관계', score: stemScore, max: 25, detail: stemDetail, sAB: sAB, sBA: sBA, relations: stemRels });

      // 3) 일지 관계 (25점)
      const brDay = this.branchRelations(dayA.branch, dayB.branch);
      const DELTA = { '육합': 10, '삼합': 8, '방합': 4, '암합': 3, '충': -12, '형': -8, '자형': -5, '원진': -7, '파': -5, '해': -4 };
      let brDayScore = 15;
      brDay.forEach(function (r) { brDayScore += DELTA[r.type] || 0; });
      brDayScore = Math.max(0, Math.min(25, brDayScore));
      let dayBranchDetail;
      if (brDay.length) dayBranchDetail = brDay.map(function (r) { return r.detail; }).join(' · ');
      else dayBranchDetail = dayA.branch + dayB.branch + ' — 특별한 합·충 없이 담백한 관계';
      items.push({ key: 'dayBranch', label: '일지(배우자궁) 관계', score: brDayScore, max: 25, detail: dayBranchDetail, relations: brDay });

      // 4) 연지(띠) 관계 (10점)
      const brYear = this.branchRelations(yearA.branch, yearB.branch);
      let brYearRaw = 15;
      brYear.forEach(function (r) { brYearRaw += DELTA[r.type] || 0; });
      brYearRaw = Math.max(0, Math.min(25, brYearRaw));
      const yearScore = Math.round(brYearRaw * 10 / 25);
      const yearDetail = brYear.length ? brYear.map(function (r) { return r.detail; }).join(' · ') : yearA.branch + '(' + yearA.branch_hangul + ')' + yearB.branch + '(' + yearB.branch_hangul + ') — 띠 사이 특별한 합·충 없음';
      items.push({ key: 'yearBranch', label: '연지(띠) 관계', score: yearScore, max: 10, detail: yearDetail, relations: brYear });

      // 5) 십성 조화 (10점)
      const gAB = this.sipseongGroup[sAB], gBA = this.sipseongGroup[sBA];
      let harmony, harmonyDetail;
      if ((gAB === '재성' && gBA === '관성') || (gAB === '관성' && gBA === '재성')) {
        harmony = 10; harmonyDetail = '재관(財官)의 짝 — 재성과 관성이 서로 마주 봅니다. 역할 분담과 생활력이 자연스럽습니다.';
      } else if (gAB === '비겁' || gBA === '비겁') {
        harmony = 5; harmonyDetail = '한쪽이 ' + (gAB === '비겁' ? sAB : sBA) + '로 봅니다 — 친구·동료 같은 편안함이 크지만 경쟁심·고집이 부딪히면 조율이 필요합니다.';
      } else if (gAB === gBA) {
        harmony = 8; harmonyDetail = '서로 ' + gAB + ' 그룹으로 봅니다 — 같은 언어로 소통하지만 같은 약점도 함께 드러납니다.';
      } else if ((gAB === '식상' && gBA === '인성') || (gAB === '인성' && gBA === '식상')) {
        harmony = 8; harmonyDetail = '식상과 인성의 짝 — 한쪽은 표현하고 한쪽은 받쳐줍니다. 서로의 속도를 맞추면 오래갑니다.';
      } else {
        harmony = 7; harmonyDetail = sAB + '·' + sBA + '의 관계 — 서로 다른 기운을 배우며 맞춰가는 짝입니다.';
      }
      items.push({ key: 'harmony', label: '십성 조화', score: harmony, max: 10, detail: harmonyDetail, sAB: sAB, sBA: sBA });

      const total = items.reduce(function (s, it) { return s + it.score; }, 0);
      let grade;
      if (total >= 85) grade = '천생연분급';
      else if (total >= 70) grade = '잘 맞는 궁합';
      else if (total >= 55) grade = '노력하면 채워지는 궁합';
      else grade = '다른 점이 많은 궁합';

      const good = [], tune = [];
      ohangRows.forEach(function (r) {
        if (r.contribute >= 3) good.push(r.ohang + ' 기운을 서로 채워줍니다 (' + r.a + '% ↔ ' + r.b + '%)');
        if (Math.abs(r.a - r.b) >= 20) tune.push(r.ohang + ' 기운 차이가 큽니다 (' + r.a + '% ↔ ' + r.b + '%)');
      });
      stemRels.forEach(function (r) {
        if (r.tone === 'good') good.push(r.detail);
        else if (r.tone === 'bad') tune.push(r.detail);
      });
      brDay.forEach(function (r) { (r.tone === 'good' ? good : tune).push('일지: ' + r.detail); });
      brYear.forEach(function (r) { (r.tone === 'good' ? good : tune).push('연지: ' + r.detail); });
      if (gAB === '재성' || gBA === '재성') good.push('재물·생활 감각이 맞물리는 짝 — 살림과 돈 관리에 서로 힘이 됩니다');
      if (harmony <= 5) tune.push('십성 조화가 낮음 — 각자의 페이스와 고집을 존중하는 규칙이 필요합니다');
      if (brDayScore <= 8) tune.push('일지가 충·형·원진으로 부딪힘 — 생활 리듬과 갈등 해결 방식을 미리 정해 두세요');
      if (!good.length) good.push('서로 다른 오행과 기운을 가져 새로운 시각을 만나게 합니다');
      if (!tune.length) tune.push('큰 충돌은 없으나 서로의 공간과 휴식 시간은 챙겨주세요');

      return {
        total: total, grade: grade, items: items,
        ohangRows: ohangRows, good: good, tune: tune,
        a: { name: a.input && a.input.name, day: dayA, year: yearA, chartTitle: dayA.ganzhi + '(' + dayA.hangul + ') 일주' },
        b: { name: b.input && b.input.name, day: dayB, year: yearB, chartTitle: dayB.ganzhi + '(' + dayB.hangul + ') 일주' }
      };
    }
  }

  // ======================================================================
  //  helpers (공용)
  // ======================================================================
  function newYearDefaultYear() { return new Date().getFullYear(); }
  function newYearTitle(year) { return year + '년 신년운세'; }
  function createEngine(data) { return new SajuEngine(data); }

  return {
    SajuEngine: SajuEngine,
    SajuError: SajuError,
    createEngine: createEngine,
    newYearDefaultYear: newYearDefaultYear,
    newYearTitle: newYearTitle,
    GAN: GAN, GAN_H: GAN_H, ZHI: ZHI, ZHI_H: ZHI_H,
    OHANG: OHANG, OHANG_HANJA: OHANG_HANJA, WEEKDAY_NAMES: WEEKDAY_NAMES,
    POS_KR: POS_KR, POS_SHORT: POS_SHORT,
    util: {
      pad2: pad2, mod: mod, round: round,
      ymdToDay: ymdToDay, dayToYmd: dayToYmd, daysInMonth: daysInMonth,
      weekdayIdx: weekdayIdx, weekdayName: weekdayName, isoOfDay: isoOfDay,
      parseIsoToMin: parseIsoToMin, fmtMin: fmtMin, fmtHm: fmtHm, hourOfMin: hourOfMin
    }
  };
});
