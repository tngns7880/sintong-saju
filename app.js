/* saju-app.js — 신통선생방통사주 미니앱의 화면·상태·저장(localStorage) */
(function () {
  'use strict';

  var S = window.Saju;
  var U = S.util;
  var eng = new S.SajuEngine(window.SAJU_DATA);

  var OH_CLASS = { '목': 'mok', '화': 'hwa', '토': 'to', '금': 'geum', '수': 'su' };
  var POS_KR = { year: '연주', month: '월주', day: '일주', hour: '시주' };
  var POS_HANJA = { year: '年柱', month: '月柱', day: '日柱', hour: '時柱' };
  var POS_SHORT = { year: '연', month: '월', day: '일', hour: '시' };
  var VERDICT_CLASS = { '길일': 'good', '평길': 'mid', '주의': 'care' };
  var WEEK = ['일', '월', '화', '수', '목', '금', '토'];

  var GAN_OH = {}; eng.cheonganT.forEach(function (c) { GAN_OH[c.hanja] = c.ohang; });
  var ZHI_OH = {}; eng.jijiT.forEach(function (j) { ZHI_OH[j.hanja] = j.ohang; });

  // ---- localStorage 키 (항목별 개별 키 · 로드 시에는 절대 쓰지 않는다) ----
  var LS = {
    name: 'saju_profile_name', calendar: 'saju_profile_calendar', y: 'saju_profile_y', m: 'saju_profile_m', d: 'saju_profile_d', leap: 'saju_profile_leap',
    timeKnown: 'saju_profile_time_known', hour: 'saju_profile_hour', minute: 'saju_profile_minute',
    gender: 'saju_profile_gender', city: 'saju_profile_city', timeMode: 'saju_profile_time_mode', dayChange: 'saju_profile_day_change',
    weight: 'saju_ohang_weighted',
    pName: 'saju_partner_name', pCalendar: 'saju_partner_calendar', pY: 'saju_partner_y', pM: 'saju_partner_m', pD: 'saju_partner_d', pLeap: 'saju_partner_leap',
    pTimeKnown: 'saju_partner_time_known', pHour: 'saju_partner_hour', pMinute: 'saju_partner_minute', pCity: 'saju_partner_city',
    pTimeMode: 'saju_partner_time_mode', pDayChange: 'saju_partner_day_change', pPersonId: 'saju_partner_person_id',
    // 지인 사주: 한 사람당 개별 키 하나 (saju_person_<id>) · 현재 선택된 사람 ID는 전환할 때만 저장
    personPrefix: 'saju_person_', activeId: 'saju_active_person_id'
  };
  var SESSION_TAB = 'saju_session_tab';
  var RELATIONS = ['', '가족', '친구', '연인', '지인', '동료', '본인', '기타'];
  var RELATION_LABELS = ['관계 선택 안 함', '가족', '친구', '연인', '지인', '동료', '본인', '기타'];

  var DEFAULT_PROFILE = {
    name: '김민수', calendar: 'solar', y: 1990, m: 5, d: 15, leap: false,
    timeKnown: false, hour: 12, minute: 0, gender: '', city: '서울', timeMode: 'standard', dayChange: 'jasi23'
  };
  var DEFAULT_GUEST = {
    name: '', relation: '', calendar: 'solar', y: 1990, m: 1, d: 1, leap: false,
    timeKnown: false, hour: 12, minute: 0, gender: '', city: '서울', timeMode: 'standard', dayChange: 'jasi23'
  };
  var DEFAULT_PARTNER = {
    name: '', calendar: 'solar', y: 1990, m: 1, d: 1, leap: false,
    timeKnown: false, hour: 12, minute: 0, city: '서울'
  };

  function esc(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function lsGet(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { window.localStorage.setItem(k, String(v)); } catch (e) { /* 저장소를 못 쓰는 환경이면 무시 */ } }
  function lsRemove(k) { try { window.localStorage.removeItem(k); } catch (e) { /* ignore */ } }
  function lsKeys() {
    var out = [];
    try { for (var i = 0; i < window.localStorage.length; i++) { var k = window.localStorage.key(i); if (k) out.push(k); } } catch (e) { /* ignore */ }
    return out;
  }
  function ssGet(k) { try { return window.sessionStorage.getItem(k); } catch (e) { return null; } }
  function ssSet(k, v) { try { window.sessionStorage.setItem(k, String(v)); } catch (e) { /* ignore */ } }

  function toInt(v, min, max, fb) {
    var n = parseInt(v, 10);
    if (isNaN(n) || n < min || n > max) return fb;
    return n;
  }
  function pickEnum(v, list, fb) { return list.indexOf(v) >= 0 ? v : fb; }

  function loadProfile() {
    var d = DEFAULT_PROFILE;
    var p = {
      name: lsGet(LS.name) !== null ? String(lsGet(LS.name)) : d.name,
      calendar: pickEnum(lsGet(LS.calendar), ['solar', 'lunar'], d.calendar),
      y: toInt(lsGet(LS.y), 1900, 2050, d.y),
      m: toInt(lsGet(LS.m), 1, 12, d.m),
      d: toInt(lsGet(LS.d), 1, 31, d.d),
      leap: lsGet(LS.leap) === '1',
      timeKnown: lsGet(LS.timeKnown) === '1',
      hour: toInt(lsGet(LS.hour), 0, 23, d.hour),
      minute: toInt(lsGet(LS.minute), 0, 59, d.minute),
      gender: pickEnum(lsGet(LS.gender), ['M', 'F', ''], d.gender),
      city: eng.cities[lsGet(LS.city)] ? lsGet(LS.city) : d.city,
      timeMode: pickEnum(lsGet(LS.timeMode), ['standard', 'longitude_only', 'true_solar'], d.timeMode),
      dayChange: pickEnum(lsGet(LS.dayChange), ['jasi23', 'midnight', 'split_jasi'], d.dayChange)
    };
    if (lsGet(LS.timeKnown) === null) p.timeKnown = d.timeKnown; // 저장값이 없으면 기본(시 미상)
    if (lsGet(LS.leap) === null && p.calendar !== 'lunar') p.leap = d.leap;
    return p;
  }

  function loadPartner() {
    if (lsGet(LS.pY) === null) return null; // 저장된 상대가 없으면 null (기본값을 저장하지 않는다)
    var d = DEFAULT_PARTNER;
    return {
      name: lsGet(LS.pName) !== null ? String(lsGet(LS.pName)) : '',
      calendar: pickEnum(lsGet(LS.pCalendar), ['solar', 'lunar'], d.calendar),
      y: toInt(lsGet(LS.pY), 1900, 2050, d.y),
      m: toInt(lsGet(LS.pM), 1, 12, d.m),
      d: toInt(lsGet(LS.pD), 1, 31, d.d),
      leap: lsGet(LS.pLeap) === '1',
      timeKnown: lsGet(LS.pTimeKnown) === '1',
      hour: toInt(lsGet(LS.pHour), 0, 23, d.hour),
      minute: toInt(lsGet(LS.pMinute), 0, 59, d.minute),
      city: eng.cities[lsGet(LS.pCity)] ? lsGet(LS.pCity) : d.city,
      timeMode: pickEnum(lsGet(LS.pTimeMode), ['', 'standard', 'longitude_only', 'true_solar'], ''),
      dayChange: pickEnum(lsGet(LS.pDayChange), ['', 'jasi23', 'midnight', 'split_jasi'], ''),
      personId: lsGet(LS.pPersonId) || ''
    };
  }

  // ---- 지인 사주 저장소: 사람 한 명당 개별 키 saju_person_<id> (읽기만 하고 로드 시 쓰지 않는다) ----
  function normalizeGuest(raw) {
    raw = raw || {};
    var y = parseInt(raw.y, 10), m = parseInt(raw.m, 10), d = parseInt(raw.d, 10);
    if (isNaN(y) || y < 1900 || y > 2050 || isNaN(m) || m < 1 || m > 12 || isNaN(d) || d < 1 || d > 31) return null;
    var g = {
      name: typeof raw.name === 'string' ? raw.name.slice(0, 24) : '',
      relation: pickEnum(raw.relation, RELATIONS, ''),
      calendar: pickEnum(raw.calendar, ['solar', 'lunar'], 'solar'),
      y: y, m: m, d: d,
      leap: raw.leap === true || raw.leap === '1',
      timeKnown: raw.timeKnown === true || raw.timeKnown === '1',
      hour: toInt(raw.hour, 0, 23, 12),
      minute: toInt(raw.minute, 0, 59, 0),
      gender: pickEnum(raw.gender, ['M', 'F', ''], ''),
      city: eng.cities[raw.city] ? raw.city : '서울',
      timeMode: pickEnum(raw.timeMode, ['standard', 'longitude_only', 'true_solar'], 'standard'),
      dayChange: pickEnum(raw.dayChange, ['jasi23', 'midnight', 'split_jasi'], 'jasi23'),
      createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : 0,
      updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : 0
    };
    return g;
  }

  function loadPeople() {
    var list = [];
    lsKeys().forEach(function (k) {
      if (k.indexOf(LS.personPrefix) !== 0) return;
      var id = k.slice(LS.personPrefix.length);
      if (!/^[a-z0-9]{1,40}$/i.test(id)) return;
      var obj = null;
      try { obj = JSON.parse(lsGet(k)); } catch (e) { obj = null; }
      var g = normalizeGuest(obj);
      if (!g) return;
      g.id = id;
      list.push(g);
    });
    list.sort(function (a, b) { return (a.createdAt - b.createdAt) || (a.name < b.name ? -1 : (a.name > b.name ? 1 : 0)); });
    return list;
  }

  function findPerson(people, id) {
    for (var i = 0; i < people.length; i++) { if (people[i].id === id) return people[i]; }
    return null;
  }
  function personProfile(g) {
    return {
      name: g.name, calendar: g.calendar, y: g.y, m: g.m, d: g.d, leap: g.leap,
      timeKnown: g.timeKnown, hour: g.hour, minute: g.minute, gender: g.gender,
      city: g.city, timeMode: g.timeMode, dayChange: g.dayChange
    };
  }
  function newPersonId() {
    var id;
    do {
      id = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    } while (findPerson(state.people, id) || lsGet(LS.personPrefix + id) !== null);
    return id;
  }
  function savePersonRecord(rec) {
    var out = {
      name: rec.name, relation: rec.relation || '', calendar: rec.calendar, y: rec.y, m: rec.m, d: rec.d, leap: !!rec.leap,
      timeKnown: !!rec.timeKnown, hour: rec.hour, minute: rec.minute, gender: rec.gender, city: rec.city,
      timeMode: rec.timeMode, dayChange: rec.dayChange,
      createdAt: rec.createdAt || Date.now(), updatedAt: Date.now()
    };
    lsSet(LS.personPrefix + rec.id, JSON.stringify(out));
  }

  // ---------------------------------------------------------------- 상태
  var nowDate = new Date();
  var TODAY = U.ymdToDay(nowDate.getFullYear(), nowDate.getMonth() + 1, nowDate.getDate());
  var SYSTEM_YEAR = S.newYearDefaultYear();

  var state = {
    profile: null,
    result: null,
    selfProfile: null,
    people: [],
    activeId: 'self',
    editing: null,
    pendingDelete: null,
    partner: null,
    partnerResult: null,
    compatibility: null,
    tab: 'today',
    viewDay: TODAY,
    yearView: SYSTEM_YEAR,
    weight: lsGet(LS.weight) !== '0',
    calMonth: null,
    calSelected: null,
    sheet: null
  };

  function safeCompute(profile) {
    try { return { result: eng.computeProfile(profile) }; }
    catch (e) { return { error: e }; }
  }

  function initState() {
    // 1) 기존 단일 프로필(saju_profile_*) = "내 사주(본인)"로 그대로 복원
    var loadedSelf = loadProfile();
    var cs = safeCompute(loadedSelf);
    if (cs.error) { // 저장값이 범위 밖 등으로 계산 불가하면 메모리에서만 기본값으로
      loadedSelf = Object.assign({}, DEFAULT_PROFILE);
      cs = safeCompute(loadedSelf);
    }
    state.selfProfile = loadedSelf;
    // 2) 저장된 지인 목록(개별 키)과 마지막으로 보던 사람 복원
    state.people = loadPeople();
    var aid = lsGet(LS.activeId) || 'self';
    var guest = aid !== 'self' ? findPerson(state.people, aid) : null;
    if (guest) {
      var cg = safeCompute(personProfile(guest));
      if (!cg.error) {
        state.activeId = guest.id;
        state.profile = personProfile(guest);
        state.result = cg.result;
      }
    }
    if (!state.profile) {
      state.activeId = 'self';
      state.profile = Object.assign({}, state.selfProfile);
      state.result = cs.result;
    }
    state.partner = loadPartner();
    recomputePartner();
    var t = ssGet(SESSION_TAB);
    state.tab = ['today', 'chart', 'ohang', 'year', 'match'].indexOf(t) >= 0 ? t : 'today';
    state.yearView = S.newYearDefaultYear();
    var cy = state.yearView;
    if (cy < 1900 || cy > 2050) state.yearView = 2026;
  }

  function recomputeProfileOnly() {
    state.result = eng.computeProfile(state.profile);
    recomputePartner();
  }

  function recomputePartner() {
    state.partnerResult = null; state.compatibility = null;
    if (!state.partner) return;
    try {
      var pf = Object.assign({}, state.partner, {
        gender: null,
        timeMode: state.partner.timeMode || state.profile.timeMode,
        dayChange: state.partner.dayChange || state.profile.dayChange
      });
      state.partnerResult = eng.computeProfile(pf);
      state.compatibility = eng.compatibility(state.result, state.partnerResult);
    } catch (e) {
      state.partnerResult = null; state.compatibility = null;
    }
  }

  // ---------------------------------------------------------------- 작은 조각들
  function oh(char) {
    var o = GAN_OH[char] || ZHI_OH[char] || '';
    return '<span class="oh oh-' + (OH_CLASS[o] || '') + '">' + esc(char) + '</span>';
  }
  function fmtTerm(min) {
    var s = U.fmtMin(min, true); // "2026-12-22 05:50"
    var m = /^\d{4}-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(s);
    return m ? (parseInt(m[1], 10) + '/' + parseInt(m[2], 10) + ' ' + m[3] + ':' + m[4]) : s;
  }
  function tagHtml(tag, cls) {
    var c = cls || '';
    return '<span class="seal seal-sm ' + c + '" aria-hidden="true">' + esc(tag) + '</span>';
  }
  function verdictSeal(f, big) {
    var cls = f.verdict === '주의' ? 'seal-care' : (f.verdict === '평길' ? 'seal-mid' : '');
    return '<span class="seal ' + (big ? 'seal-lg ' : '') + cls + '" aria-hidden="true">' + esc(f.tag) + '</span>';
  }

  function headlineOf(f) {
    if (f.day === TODAY) return f.headline;
    return f.headline.replace(/^오늘은 /, f.m + '월 ' + f.d + '일은 ');
  }

  function renderWho() {
    var p = state.profile;
    var dateTxt = (p.calendar === 'lunar' ? '음력 ' : '') + p.y + '.' + pad2(p.m) + '.' + pad2(p.d);
    var timeTxt = p.timeKnown ? (pad2(p.hour) + ':' + pad2(p.minute)) : '시 미상';
    document.getElementById('whoName').textContent = p.name || '이름 없음';
    document.getElementById('whoSub').textContent = dateTxt + ' · ' + timeTxt;
    var wb = document.getElementById('btnProfile');
    if (wb) wb.setAttribute('aria-label', (p.name || '내') + ' 사주 명단 열기 — 저장된 사람 전환·관리');
  }

  function renderBanner() {
    var f = eng.dayFortune(state.result, state.viewDay);
    var el = document.getElementById('dayBanner');
    var cls = VERDICT_CLASS[f.verdict];
    el.className = 'notice notice--' + cls;
    el.innerHTML =
      '<span class="notice-seal" aria-hidden="true">' + esc(f.tag) + '</span>' +
      '<span class="notice-text">' +
        '<span class="notice-head">' + esc(headlineOf(f)) + '</span>' +
        '<span class="notice-sub">' + f.m + '월 ' + f.d + '일 ' + f.weekday + '요일 · 일진 ' + esc(f.iljin.ganzhi) + '(' + esc(f.iljin.hangul) + ') · 이달의 길일·흉일 달력 보기</span>' +
      '</span>' +
      '<span class="notice-arrow" aria-hidden="true">›</span>';
    el.setAttribute('aria-label', headlineOf(f) + ' — 탭하면 이달의 길일·흉일 달력을 엽니다');
  }

  function renderTabs() {
    document.querySelectorAll('.tab').forEach(function (b) {
      var on = b.dataset.tab === state.tab;
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
  }

  // ---------------------------------------------------------------- 오늘 탭
  function scoreRow(label, v) {
    var cls = v >= 60 ? 's-high' : (v <= 42 ? 's-low' : 's-mid');
    return '<div class="score-row ' + cls + '">' +
      '<span class="score-label">' + esc(label) + '</span>' +
      '<div class="score-track" role="img" aria-label="' + esc(label) + ' ' + v + '점"><span class="score-fill" style="width:' + v + '%"></span></div>' +
      '<span class="score-num">' + v + '</span></div>';
  }

  function panelToday() {
    var f = eng.dayFortune(state.result, state.viewDay);
    var isToday = f.day === TODAY;
    var t = f.termInfo;
    var termTxt;
    if (t.onDay && t.prev) termTxt = (isToday ? '오늘' : '이 날') + ' 절기 <b>' + esc(t.prev.meta.ko) + '</b>(' + esc(t.prev.meta.hanja) + ') ' + fmtTerm(t.prev.min);
    else termTxt = '직전 절기 <b>' + esc(t.prev.meta.ko) + '</b> ' + fmtTerm(t.prev.min) + ' · 다음 절기 <b>' + esc(t.next.meta.ko) + '</b> ' + fmtTerm(t.next.min);

    var reasons = f.reasons.map(function (r) {
      return '<li class="tone-' + r.tone + '"><span class="r-label">' + esc(r.label) + '</span><span>' + esc(r.text) + '</span></li>';
    }).join('');

    return '' +
      '<div class="today-grid">' +
        '<div class="today-col-a">' +
          '<div class="date-nav">' +
            '<button type="button" class="nav-dot" data-action="prev-day" aria-label="이전 날">‹</button>' +
            '<div class="date-mid">' +
              '<div class="date-main">' + f.y + '년 ' + f.m + '월 ' + f.d + '일 <span class="dow">' + f.weekday + '요일</span>' + (isToday ? '<span class="today-mark">오늘</span>' : '') + '</div>' +
              '<div class="date-lunar">음력 ' + esc(f.lunar.text.replace(/^\d+년 /, '')) + ' · ' + esc(f.yearPillar.ganzhi) + '년 ' + esc(f.monthPillar.ganzhi) + '월 ' + esc(f.iljin.ganzhi) + '일</div>' +
            '</div>' +
            '<button type="button" class="nav-dot" data-action="next-day" aria-label="다음 날">›</button>' +
          '</div>' +
          '<p class="term-line">' + termTxt + '</p>' +
          (isToday ? '' : '<div style="text-align:center;margin:-4px 0 8px"><button type="button" class="link-btn" data-action="goto-today">오늘로 돌아가기</button></div>') +
          '<div class="almanac">' +
            '<div class="almanac-head">' + verdictSeal(f, true) +
              '<div class="almanac-headtext">' +
                '<div class="kicker">' + esc(f.verdict) + ' · 종합 ' + f.total + '점</div>' +
                '<h2 class="headline">' + esc(headlineOf(f)) + '</h2>' +
              '</div>' +
            '</div>' +
            '<div class="iljin-band">' +
              '<span class="iljin-char">' + oh(f.iljin.stem) + '</span>' +
              '<span class="iljin-char">' + oh(f.iljin.branch) + '</span>' +
              '<div class="iljin-info">' +
                '<div><b>' + esc(f.iljin.ganzhi) + '일</b>(' + esc(f.iljin.hangul) + ') · 납음 ' + esc(f.iljin.naeum.hangul) + '</div>' +
                '<div>천간 <b>' + esc(f.sipseongStem) + '</b> · 지지 <b>' + esc(f.sipseongBranch) + '</b> · 12운성 <b>' + esc(f.unsung) + '</b></div>' +
              '</div>' +
            '</div>' +
          '</div>' +
          '<section class="block">' +
            '<h3 class="block-title"><span class="bt-hanja">故</span>왜 이런 날인가</h3>' +
            '<ul class="reason-list">' + reasons + '</ul>' +
          '</section>' +
        '</div>' +
        '<div class="today-col-b">' +
          '<section class="block" style="margin-top:14px">' +
            '<h3 class="block-title"><span class="bt-hanja">運</span>오늘의 점수</h3>' +
            '<div class="score-grid">' +
              scoreRow('재물운', f.scores.wealth) + scoreRow('일·사업운', f.scores.work) + scoreRow('대인운', f.scores.social) + scoreRow('컨디션', f.scores.condition) +
            '</div>' +
          '</section>' +
          '<section class="block">' +
            '<h3 class="block-title"><span class="bt-hanja">行</span>추천 행동 · 피할 행동</h3>' +
            '<div class="two-col">' +
              '<div class="act-card"><h4><span class="act-mark">吉</span>추천 행동</h4><ul>' + f.recommend.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>' +
              '<div class="act-card avoid"><h4><span class="act-mark">慎</span>피할 행동</h4><ul>' + f.avoid.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>' +
            '</div>' +
          '</section>' +
          '<button type="button" class="wide-btn" data-action="open-calendar"><span class="wb-hanja">吉凶曆</span>이달의 길일·흉일 달력 보기</button>' +
        '</div>' +
      '</div>';
  }

  // ---------------------------------------------------------------- 만세력 탭
  function pillarGrid(r) {
    var keys = ['year', 'month', 'day', 'hour'];
    var ps = keys.map(function (k) { return r.pillars[k]; });
    var rows = [
      { label: '천간 십성', fn: function (p) { return p.position === 'day' ? '<span class="lbl-day">일간</span>' : esc(p.stem_sipseong); } },
      { label: '천간', fn: function (p) { return '<div class="pc-char">' + oh(p.stem) + '<span class="pc-hangul">' + esc(p.stem_hangul) + ' · ' + esc(p.stem_ohang) + '</span></div>'; } },
      { label: '지지', fn: function (p) { return '<div class="pc-char">' + oh(p.branch) + '<span class="pc-hangul">' + esc(p.branch_hangul) + ' · ' + esc(p.branch_ohang) + '</span></div>'; } },
      { label: '지지 십성', fn: function (p) { return esc(p.branch_sipseong); } },
      { label: '지장간', fn: function (p) {
          return p.hidden.map(function (h) {
            return '<div class="hj"><span class="hj-role">' + esc(h.role) + '</span><b class="oh oh-' + (OH_CLASS[GAN_OH[h.stem]] || '') + '">' + esc(h.stem) + '</b> ' + esc(h.sipseong) + '</div>';
          }).join('');
        } },
      { label: '12운성', fn: function (p) { return esc(p.unsung); } },
      { label: '납음', fn: function (p) { return esc(p.naeum.hangul) + '<span class="pc-hangul">' + esc(p.naeum.hanja) + '</span>'; } }
    ];
    var html = '<div class="pillar-grid" role="table" aria-label="사주팔자 네 기둥">';
    html += '<div class="pg-corner" style="grid-column:1;grid-row:1"></div>';
    keys.forEach(function (k, ci) {
      html += '<div class="pg-head" style="grid-column:' + (ci + 2) + ';grid-row:1" role="columnheader">' + POS_KR[k] + '<small>' + POS_HANJA[k] + '</small></div>';
    });
    rows.forEach(function (row, ri) {
      var last = ri === rows.length - 1 ? ' last-row' : '';
      html += '<div class="pg-label' + last + '" style="grid-column:1;grid-row:' + (ri + 2) + '">' + row.label + '</div>';
      ps.forEach(function (p, ci) {
        if (!p) return;
        html += '<div class="pg-cell' + last + '" style="grid-column:' + (ci + 2) + ';grid-row:' + (ri + 2) + '">' + row.fn(p) + '</div>';
      });
    });
    if (!ps[3]) {
      html += '<div class="pc-missing" style="grid-column:5;grid-row:2 / span 7"><span>시 미상<br>연·월·일 3주</span><button type="button" class="mini-btn" data-action="open-profile">시간 입력</button></div>';
    }
    html += '</div>';
    return html;
  }

  function relationsHtml(r) {
    var rel = r.relations;
    var groups = [];
    function posStr(arr) { return arr.map(function (p) { return POS_SHORT[p] || p; }).join('·'); }
    function push(title, items, tone) {
      if (!items.length) return;
      groups.push('<div class="rel-group"><div class="hint" style="margin-bottom:4px">' + title + '</div>' +
        items.map(function (t) { return '<span class="rel-chip rel-' + (tone || 'good') + '">' + t + '</span>'; }).join('') + '</div>');
    }
    push('천간합', rel['천간합'].map(function (x) { return '<b>' + esc(x.pair) + '</b> 합 → ' + esc(x.result_ohang) + ' <span class="rel-where">' + posStr(x.positions) + '</span>'; }), 'good');
    push('천간충', rel['천간충'].map(function (x) { return '<b>' + esc(x.pair) + '</b> 충 <span class="rel-where">' + posStr(x.positions) + '</span>'; }), 'bad');
    push('지지 육합', rel['지지육합'].map(function (x) { return '<b>' + esc(x.pair) + '</b> 합 → ' + esc(x.result_ohang) + ' <span class="rel-where">' + posStr(x.positions) + '</span>'; }), 'good');
    push('삼합', rel['삼합'].map(function (x) { return '<b>' + esc(x.ohang) + '局</b> ' + esc(x.branches.join('')) + ' <span class="rel-where">' + (x.complete ? '삼합 완성' : '반합') + '</span>'; }), 'good');
    push('방합', rel['방합'].map(function (x) { return '<b>' + esc(x.ohang) + '</b> ' + esc(x.branches.join('')); }), 'good');
    push('육충', rel['육충'].map(function (x) { return '<b>' + esc(x.pair) + '</b> 충 <span class="rel-where">' + posStr(x.positions) + '</span>'; }), 'bad');
    push('형', rel['형'].map(function (x) { return '<b>' + esc(x.type) + '</b> ' + esc(x.branches.join('')) + ' <span class="rel-where">' + esc(x.note) + '</span>'; }), 'bad');
    push('자형', rel['자형'].map(function (x) { return '<b>' + esc(x.branch + x.branch) + '</b> 자형'; }), 'bad');
    push('육파', rel['육파'].map(function (x) { return '<b>' + esc(x.pair) + '</b> 파 <span class="rel-where">' + posStr(x.positions) + '</span>'; }), 'bad');
    push('육해', rel['육해'].map(function (x) { return '<b>' + esc(x.pair) + '</b> 해 <span class="rel-where">' + posStr(x.positions) + '</span>'; }), 'bad');
    push('원진', rel['원진'].map(function (x) { return '<b>' + esc(x.pair) + '</b> 원진 <span class="rel-where">' + posStr(x.positions) + '</span>'; }), 'bad');
    push('암합', rel['암합'].map(function (x) { return '<b>' + esc(x.pair) + '</b> 암합 <span class="rel-where">' + posStr(x.positions) + '</span>'; }), 'good');
    if (!groups.length) return '<p class="muted">사주 안에 두드러진 합·충 관계가 없습니다 — 담백하고 독립적인 구조입니다.</p>';
    return groups.join('');
  }

  function sinsalHtml(r) {
    var sn = r.sinsal, mtSn = eng.sinsalT;
    var items = [];
    function where(arr) { return Array.from(new Set(arr)).map(function (p) { return POS_KR[p] || p; }).join('·'); }
    ['도화살', '역마살', '화개살'].forEach(function (k) {
      var found = sn[k].by_year_branch.concat(sn[k].by_day_branch);
      if (found.length) items.push({ name: k, hanja: (mtSn[k].alias || [''])[0], where: where(found), meaning: mtSn[k].meaning });
    });
    if (sn.천을귀인.found.length) items.push({ name: '천을귀인', hanja: '天乙貴人', where: sn.천을귀인.found.map(function (x) { return POS_KR[x.position] + ' ' + x.branch; }).join(' · '), meaning: mtSn.천을귀인.meaning });
    if (sn.문창귀인.found.length) items.push({ name: '문창귀인', hanja: '文昌貴人', where: where(sn.문창귀인.found), meaning: mtSn.문창귀인.meaning });
    if (sn.문곡귀인.found.length) items.push({ name: '문곡귀인', hanja: '文曲貴人', where: where(sn.문곡귀인.found), meaning: mtSn.문곡귀인.meaning });
    if (sn.건록.found.length) items.push({ name: '건록', hanja: '建祿', where: where(sn.건록.found), meaning: mtSn.건록.meaning });
    if (sn.양인살.found.length) items.push({ name: '양인살', hanja: '羊刃', where: where(sn.양인살.found), meaning: mtSn.양인살.meaning });
    if (sn.공망.found.length) items.push({ name: '공망', hanja: '空亡', where: where(sn.공망.found), meaning: mtSn.공망.meaning + ' (' + sn.공망.xun + ' ' + sn.공망.targets.join('') + ' 공망)' });

    var itemHtml = items.map(function (it) {
      return '<div class="sinsal-item"><div class="si-top"><span class="si-name">' + esc(it.name) + '</span><span class="si-where">' + esc(it.where) + '</span></div>' +
        '<div class="si-meaning">' + esc(it.meaning) + '</div></div>';
    }).join('');

    var s12 = sn.십이신살.by_day_branch.positions;
    var s12chips = ['year', 'month', 'day', 'hour'].filter(function (p) { return s12[p]; }).map(function (p) {
      return '<span class="chip-tag">' + POS_SHORT[p] + ' ' + esc(s12[p]) + '</span>';
    }).join('');
    var s12Html = '<div class="sinsal-12"><div class="s12-title">십이신살 — 일지 ' + esc(r.pillars.day.branch) + ' 기준 (' + esc(sn.십이신살.by_day_branch.group) + ' 그룹)</div><div class="chips">' + s12chips + '</div></div>';

    if (!itemHtml) return '<p class="muted">두드러진 신살이 없습니다 — 평온한 사주 구성입니다.</p>' + s12Html;
    return '<div class="sinsal-grid">' + itemHtml + '</div>' + s12Html;
  }

  function genderPickHtml(g) {
    return '<div class="gender-pick">' +
      '<span class="gp-label">성별</span>' +
      '<div class="seg" data-gender-pick>' +
        '<button type="button" class="seg-btn' + (g === 'M' ? ' is-active' : '') + '" data-action="set-gender" data-gender="M" aria-pressed="' + (g === 'M') + '">남성</button>' +
        '<button type="button" class="seg-btn' + (g === 'F' ? ' is-active' : '') + '" data-action="set-gender" data-gender="F" aria-pressed="' + (g === 'F') + '">여성</button>' +
      '</div>' +
    '</div>';
  }

  function daewoonHtml(r) {
    var dw = r.daewoon, g = r.input.gender, p = state.profile;
    if (!g) {
      return '<div class="guide-card">' +
        '<p>대운(大運)은 태어난 해의 음양과 성별에 따라 <b>순행(順行)</b>과 <b>역행(逆行)</b>이 갈립니다. 성별을 선택하면 바로 계산해 저장합니다.</p>' +
        '<p class="guide-small">' + (p.timeKnown ? '' : '지금은 태어난 시간이 비어 있어 대운수(첫 대운 시작 나이)는 시간을 입력한 뒤 계산됩니다.') + '</p>' +
        genderPickHtml('') +
        (p.timeKnown ? '' : '<div style="margin-top:6px"><button type="button" class="btn-outline" data-action="open-profile">태어난 시간 입력하기</button></div>') +
      '</div>';
    }
    var dirTxt = dw.direction + ' (' + (dw.yang_year ? '양년생' : '음년생') + ' · ' + (g === 'M' ? '남성' : '여성') + ')';
    if (!dw.daewoon_su) {
      return '<div class="guide-card">' +
        '<p><b>' + dirTxt + '</b> — 대운의 방향은 정해졌습니다.</p>' +
        '<p class="guide-small">태어난 시간이 비어 있어 대운수와 10개 대운의 시작 나이·연도를 계산할 수 없습니다. 시간을 입력하면 절입까지의 일수로 대운수를 계산합니다.</p>' +
        '<div style="margin-top:8px"><button type="button" class="btn-outline" data-action="open-profile">태어난 시간 입력하기</button></div>' +
        genderPickHtml(g) +
      '</div>';
    }
    var curY = new Date().getFullYear();
    var hasCurrent = dw.list.some(function (d) { return curY >= d.start_year && curY <= d.end_year; });
    var cards = dw.list.map(function (d) {
      var cur = curY >= d.start_year && curY <= d.end_year;
      return '<div class="dw-card' + (cur ? ' is-current' : '') + '">' +
        (cur ? '<span class="dw-now">현재</span>' : '') +
        '<div class="dw-age">' + d.start_age + '~' + d.end_age + '세</div>' +
        '<div class="dw-years">' + d.start_year + '~' + d.end_year + '</div>' +
        '<div class="dw-gz">' + oh(d.stem) + oh(d.branch) + '</div>' +
        '<div class="dw-hangul">' + esc(d.hangul) + ' · ' + esc(d.naeum.hangul) + '</div>' +
        '<div class="dw-ss">' + esc(d.stem_sipseong) + ' · ' + esc(d.branch_sipseong) + '</div>' +
        '<div class="dw-unsung">' + esc(d.unsung) + '</div>' +
      '</div>';
    }).join('');
    var first = dw.list[0];
    return '<div class="dw-summary">' +
        '<span class="dw-stat">' + dirTxt + '</span>' +
        '<span class="dw-stat">대운수 <b class="dw-big">' + dw.daewoon_su + '세</b></span>' +
        '<span class="dw-stat">첫 대운 <b>' + first.start_year + '년</b> (' + first.start_age + '세)</span>' +
      '</div>' +
      (hasCurrent ? '' : '<p class="dw-note">현재(' + curY + '년)는 표시된 대운 구간 밖입니다.</p>') +
      genderPickHtml(g) +
      '<div class="daewoon-scroll" role="list" aria-label="대운 타임라인 10개">' + cards + '</div>' +
      '<p class="dw-note">' + esc(dw.basis) + ' · 나이는 세는나이 기준.</p>';
  }

  function iljuHtml(r) {
    var it = r.interpretation;
    var il = it.ilju, ig = it.ilgan, ud = it.unsung_day;
    var ssList = it.sipseong.map(function (s) {
      return '<div class="ss-item">' +
        '<div class="ss-top"><span class="ss-name">' + esc(s.name) + ' <span style="font-size:12px;color:var(--ink-3)">' + esc(s.hanja) + '</span></span>' +
          '<span class="ss-count">×' + s.count + '</span>' +
          '<span class="ss-keywords">' + esc(s.keywords.join(' · ')) + '</span></div>' +
        '<p>' + esc(s.meaning) + '</p>' +
        '<p><b>강점</b> ' + esc(s.strength) + '</p>' +
        '<p><b>주의</b> ' + esc(s.caution) + '</p>' +
        '<p><b>조언</b> ' + esc(s.advice) + '</p>' +
      '</div>';
    }).join('');

    return '' +
      '<div class="ilju-head"><span class="ilju-title">' + esc(il.ganzhi) + '(' + esc(il.hangul) + ') 일주</span>' +
        '<span class="chips">' + il.keywords.map(function (k) { return '<span class="chip-tag">' + esc(k) + '</span>'; }).join('') + '</span></div>' +
      '<p class="ilju-meta">일간 ' + esc(il.day_stem) + esc(il.day_stem_hangul) + '(' + esc(il.day_stem_ohang) + '·' + esc(il.day_stem_yinyang) + ') · 일지 ' + esc(il.day_branch) + esc(il.day_branch_hangul) + '(' + esc(il.day_branch_ohang) + ') · 일지 정기 십성 ' + esc(il.branch_jeonggi_sipseong) + ' · 12운성 ' + esc(il.unsung_of_branch) + ' · 납음 ' + esc(il.naeum.hangul) + '(' + esc(il.naeum.hanja) + ') · 공망 ' + esc(il.gongmang.join(' ')) + '</p>' +
      '<div class="read-grid">' +
        '<div class="read-card rc-key"><h4>성격</h4><p>' + esc(il.personality) + '</p></div>' +
        '<div class="read-card"><h4>강점</h4><p>' + esc(il.strength) + '</p></div>' +
        '<div class="read-card"><h4>주의점</h4><p>' + esc(il.caution) + '</p></div>' +
        '<div class="read-card"><h4>대인·연애</h4><p>' + esc(il.relationship) + '</p></div>' +
        '<div class="read-card"><h4>일·재물</h4><p>' + esc(il.work_wealth) + '</p></div>' +
      '</div>' +
      '<details class="fold"><summary>일간 성향 — ' + esc(ig.hanja) + esc(ig.hangul) + ' · ' + esc(ig.image) + '</summary><div class="fold-body">' +
        '<div class="chips" style="margin-bottom:7px">' + ig.keywords.map(function (k) { return '<span class="chip-tag">' + esc(k) + '</span>'; }).join('') + '</div>' +
        '<p>' + esc(ig.personality) + '</p>' +
        '<p><b>강점</b> ' + esc(ig.strength) + '</p>' +
        '<p><b>주의</b> ' + esc(ig.caution) + '</p>' +
        '<p><b>어울리는 일</b> ' + esc(ig.fit) + '</p>' +
      '</div></details>' +
      '<details class="fold"><summary>사주에 들어온 십성 — ' + it.sipseong.map(function (s) { return s.name; }).join(' · ') + '</summary><div class="fold-body">' + ssList + '</div></details>' +
      '<details class="fold"><summary>일지 12운성 — ' + esc(ud.name) + '(' + esc(ud.hanja) + ')</summary><div class="fold-body">' +
        '<div class="chips" style="margin-bottom:7px">' + ud.keywords.map(function (k) { return '<span class="chip-tag">' + esc(k) + '</span>'; }).join('') + '</div>' +
        '<p>' + esc(ud.core) + '</p>' +
        '<p><b>강점</b> ' + esc(ud.strength) + '</p>' +
        '<p><b>주의</b> ' + esc(ud.caution) + '</p>' +
      '</div></details>';
  }

  function panelChart() {
    var r = state.result, p = state.profile, i = r.input;
    var gTxt = i.gender === 'M' ? '남성' : (i.gender === 'F' ? '여성' : '성별 미선택');
    var tTxt = p.timeKnown ? (pad2(p.hour) + ':' + pad2(p.minute)) : '시 미상';
    var calTxt = p.calendar === 'lunar'
      ? ('음력 ' + p.y + '.' + pad2(p.m) + '.' + pad2(p.d) + (p.leap ? ' 윤달' : '') + ' → 양력 ' + i.solar_date.replace(/-/g, '.'))
      : ('양력 ' + i.solar_date.replace(/-/g, '.'));
    var dm = r.day_master;
    var dp = r.pillars.day;
    var timeModeTxt = { standard: '표준시', longitude_only: '경도 보정', true_solar: '진태양시' }[i.time_mode];
    var dayChangeTxt = i.day_change === 'jasi23' ? '조자시' : (i.day_change === 'midnight' ? '야자시' : '분리형 자시');
    var dstNote = r.time.dst_or_historical_applied ? ' · 서머타임/역사 표준시 반영' : '';
    return '' +
      '<div class="chart-head">' +
        '<div><h2>' + esc(p.name || '이름 없음') + '<span class="who-meta">' + esc(calTxt) + ' · ' + esc(tTxt) + ' · ' + esc(gTxt) + ' · ' + esc(i.city) + '</span></h2></div>' +
        '<button type="button" class="btn-outline" data-action="open-profile">출생정보 수정</button>' +
      '</div>' +
      '<p class="chart-sub">일간 <b>' + oh(dm.stem) + esc(dm.hangul) + '</b>(' + esc(dm.ohang) + '·' + esc(dm.yinyang) + ') — <b>' + esc(dp.ganzhi) + '(' + esc(dp.hangul) + ')</b> 일주 · ' + esc(dm.image) + '</p>' +
      pillarGrid(r) +
      '<p class="table-note">천간·지지 글자 색: <span class="oh-mok">목</span> <span class="oh-hwa">화</span> <span class="oh-to">토</span> <span class="oh-geum">금</span> <span class="oh-su">수</span> · ' + esc(timeModeTxt) + ' · ' + esc(dayChangeTxt) + dstNote +
        (r.time.equation_of_time_min !== null && i.time_mode !== 'standard' ? ' · 경도 ' + r.time.longitude_correction_min + '분' + (i.time_mode === 'true_solar' ? ' + 균시차 ' + r.time.equation_of_time_min + '분' : '') : '') + '</p>' +
      '<section class="block"><h3 class="block-title"><span class="bt-hanja">合</span>합 · 충 · 형 · 파 · 해 · 원진</h3>' + relationsHtml(r) + '</section>' +
      '<section class="block"><h3 class="block-title"><span class="bt-hanja">神</span>신살</h3>' + sinsalHtml(r) + '</section>' +
      '<section class="block"><h3 class="block-title"><span class="bt-hanja">運</span>대운 타임라인 <small>10년 단위 · 현재 대운 강조</small></h3>' + daewoonHtml(r) + '</section>' +
      '<section class="block"><h3 class="block-title"><span class="bt-hanja">柱</span>일주 상세 풀이</h3>' + iljuHtml(r) + '</section>';
  }

  // ---------------------------------------------------------------- 오행 탭
  function panelOhang() {
    var r = state.result, w = state.weight;
    var perc = {}, counts = null, weighted = r.ohang.weighted;
    if (w) {
      S.OHANG.forEach(function (o) { perc[o] = r.ohang.percent[o]; });
    } else {
      counts = {};
      var tot = 0;
      S.OHANG.forEach(function (o) { counts[o] = r.ohang.stem_counts[o] + r.ohang.branch_counts[o]; tot += counts[o]; });
      tot = tot || 1;
      S.OHANG.forEach(function (o) { perc[o] = Math.round(counts[o] / tot * 1000) / 10; });
    }
    var states = {};
    S.OHANG.forEach(function (o) { states[o] = perc[o] >= 28 ? '과다' : (perc[o] <= 12 ? '부족' : '균형'); });

    var R = 62, C = 2 * Math.PI * R, off = 0;
    var segs = S.OHANG.map(function (o) {
      var len = (perc[o] / 100) * C;
      var gap = Math.min(3, len / 2);
      var dash = Math.max(0, len - gap);
      var el = dash > 0.05 ? '<circle class="donut-seg" cx="90" cy="90" r="' + R + '" stroke-dasharray="' + dash.toFixed(2) + ' ' + (C - dash).toFixed(2) + '" stroke-dashoffset="' + (-off).toFixed(2) + '" transform="rotate(-90 90 90)" style="stroke:var(--oh-' + OH_CLASS[o] + ')"/>' : '';
      off += len;
      return el;
    }).join('');

    var bars = S.OHANG.map(function (o) {
      return '<div class="bar-row">' +
        '<span class="bar-name oh-' + OH_CLASS[o] + '">' + o + ' ' + S.OHANG_HANJA[o] + '</span>' +
        '<div class="bar-track" role="img" aria-label="' + o + ' ' + perc[o] + '%"><span class="bar-fill" style="width:' + Math.max(1.5, Math.min(100, perc[o])) + '%;background:var(--oh-' + OH_CLASS[o] + ')"></span></div>' +
        '<span class="bar-num">' + Number(perc[o]).toFixed(1) + '%</span>' +
        '<span class="state-badge state-' + states[o] + '">' + states[o] + '</span>' +
      '</div>';
    }).join('');

    var cards = S.OHANG.map(function (o) {
      var item = eng.interp.ohang_states.find(function (x) { return x.ohang === o && x.state === states[o]; });
      var numTxt = w ? (weighted[o].toFixed(2) + '점') : (counts[o] + '개');
      return '<div class="ohang-card">' +
        '<div class="oc-head"><span class="oc-name oh-' + OH_CLASS[o] + '">' + o + ' <span class="oc-hanja">' + S.OHANG_HANJA[o] + '</span></span>' +
          '<span class="state-badge state-' + states[o] + '">' + states[o] + '</span>' +
          '<span class="oc-pct">' + Number(perc[o]).toFixed(1) + '% <small style="font-family:var(--font-body);font-size:11.5px;font-weight:500;color:var(--ink-3)">' + numTxt + '</small></span></div>' +
        '<div class="chips" style="margin-top:6px">' + item.keywords.map(function (k) { return '<span class="chip-tag">' + esc(k) + '</span>'; }).join('') + '</div>' +
        '<p class="oc-desc">' + esc(item.description) + '</p>' +
        '<div class="oc-row"><span class="oc-k">강점</span><span>' + esc(item.strength) + '</span></div>' +
        '<div class="oc-row"><span class="oc-k">주의</span><span>' + esc(item.caution) + '</span></div>' +
        '<div class="oc-row oc-remedy"><span class="oc-k">보완</span><span>' + esc(item.remedy) + '</span></div>' +
      '</div>';
    }).join('');

    var allStates = S.OHANG.map(function (o) {
      return eng.interp.ohang_states.filter(function (x) { return x.ohang === o; }).map(function (x) {
        return '<div class="ss-item">' +
          '<div class="ss-top"><span class="ss-name oh-' + OH_CLASS[o] + '">' + esc(o) + ' ' + S.OHANG_HANJA[o] + ' — ' + esc(x.state) + '</span>' +
            '<span class="ss-keywords">' + esc(x.keywords.join(' · ')) + '</span></div>' +
          '<p>' + esc(x.description) + '</p>' +
          '<p><b>강점</b> ' + esc(x.strength) + '</p>' +
          '<p><b>주의</b> ' + esc(x.caution) + '</p>' +
          '<p><b>보완</b> ' + esc(x.remedy) + '</p>' +
        '</div>';
      }).join('');
    }).join('');

    return '' +
      '<div class="ohang-head"><h2>오행 분포</h2>' +
        '<label class="switch"><input type="checkbox" data-change="toggle-weight"' + (w ? ' checked' : '') + '><span class="switch-ui"></span><span>지장간 가중치 포함</span></label>' +
      '</div>' +
      '<p class="hint">' + (w
        ? '가중치: 천간 1.0 · 지지 정기 1.0 · 중기 0.5 · 여기 0.3. 막대·도넛은 가중 점유율(%)입니다.'
        : '지금은 천간·지지 글자 수만 셉니다. 스위치를 켜면 지장간 가중치(천간 1.0 · 정기 1.0 · 중기 0.5 · 여기 0.3)로 계산합니다.') +
        ' 상태 기준: 점유율 ≥28% 과다 · ≤12% 부족 · 그 외 균형.</p>' +
      '<div class="ohang-vis">' +
        '<div class="donut-wrap"><svg class="donut" viewBox="0 0 180 180" role="img" aria-label="오행 비율 도넛 차트">' +
          '<circle class="donut-bg" cx="90" cy="90" r="' + R + '"/>' + segs +
          '<text x="90" y="86" text-anchor="middle" class="donut-title">오행</text>' +
          '<text x="90" y="104" text-anchor="middle" class="donut-sub">' + (w ? '지장간 가중치' : '글자 수') + '</text>' +
        '</svg></div>' +
        '<div class="bar-list">' + bars + '</div>' +
      '</div>' +
      '<section class="block"><h3 class="block-title"><span class="bt-hanja">五行</span>오행별 해석 <small>과다·균형·부족 15가지 상태 중 지금 상태</small></h3><div class="ohang-cards">' + cards + '</div>' +
        '<details class="fold"><summary>15가지 상태 해석 전체 보기 — 과다 · 균형 · 부족</summary><div class="fold-body">' + allStates + '</div></details></section>';
  }

  // ---------------------------------------------------------------- 신년운세 탭
  function yearOptions(sel, cy) {
    var from = Math.max(1900, Math.min(cy - 5, sel));
    var to = Math.min(2050, Math.max(cy + 8, sel));
    var opts = '<option value="" disabled' + (sel === cy || sel === cy + 1 ? ' selected' : '') + '>다른 연도 선택</option>';
    for (var y = from; y <= to; y++) opts += '<option value="' + y + '"' + (y === sel ? ' selected' : '') + '>' + y + '년</option>';
    return opts;
  }

  function panelYear() {
    var cy = S.newYearDefaultYear();
    var y = state.yearView;
    if (y < 1900 || y > 2050) y = cy;
    var ny = eng.newYearFortune(state.result, y);
    var now = new Date();
    var isDec = now.getMonth() === 11;
    var badge = '';
    if (y === cy + 1) badge = '<span class="mini-badge">내년 미리보기</span>';
    else if (y !== cy) badge = '<span class="mini-badge is-soft">' + y + '년</span>';

    var decNotice = '';
    if (isDec && y === cy && cy < 2050) {
      decNotice = '<div class="year-badge"><span class="yb-tag">연말</span><span>곧 ' + (cy + 1) + '년 — 내년 운세를 미리 볼 수 있어요.</span>' +
        '<button type="button" class="link-btn" data-action="set-year" data-year="' + (cy + 1) + '">' + (cy + 1) + '년 미리보기</button></div>';
    }

    var kw = ny.keywords;
    var kwCards = ['wealth', 'work', 'social', 'health'].map(function (k) {
      var o = kw[k];
      return '<div class="kw-card"><div class="kw-label">' + esc(o.label) + '</div><div class="kw-title">' + esc(o.keyword) + '</div>' +
        '<p class="kw-text">' + esc(o.text) + '</p>' + (o.note ? '<p class="kw-note">' + esc(o.note) + '</p>' : '') + '</div>';
    }).join('');

    var months = ny.months.map(function (m) {
      return '<div class="month-card mark-' + m.mark + '">' +
        '<div class="mc-top"><span class="mc-month">' + m.month + '월</span><span class="mc-tag" aria-hidden="true">' + esc(m.tag) + '</span></div>' +
        '<div class="mc-gz">' + esc(m.ganzhi) + '<span>' + esc(m.hangul) + '</span></div>' +
        '<div class="mc-line">' + esc(m.mark) + ' · ' + esc(m.line) + '</div>' +
      '</div>';
    }).join('');

    return '' +
      '<div class="year-bar">' +
        '<button type="button" class="year-arrow" data-action="year-step" data-delta="-1" aria-label="이전 해">‹</button>' +
        '<button type="button" class="year-chip' + (y === cy ? ' is-active' : '') + '" data-action="set-year" data-year="' + cy + '">올해</button>' +
        (cy < 2050 ? '<button type="button" class="year-chip' + (y === cy + 1 ? ' is-active' : '') + '" data-action="set-year" data-year="' + (cy + 1) + '">내년</button>' : '') +
        '<span class="year-select-wrap select-wrap"><select data-change="year-select" aria-label="다른 연도 선택">' + yearOptions(y, cy) + '</select></span>' +
        '<button type="button" class="year-arrow" data-action="year-step" data-delta="1" aria-label="다음 해">›</button>' +
      '</div>' +
      '<div class="year-kicker-row"><span class="kicker">' + esc(ny.ganzhi) + '(' + esc(ny.hangul) + ')년 · ' + esc(state.profile.name || '내') + ' 사주 기준</span>' + badge + '</div>' +
      '<h2 class="year-title">' + esc(ny.title) + '</h2>' +
      decNotice +
      '<div class="year-hero">' +
        '<div class="year-gz">' + oh(ny.stem) + oh(ny.branch) + '</div>' +
        '<div class="year-gz-h">' + esc(ny.hangul) + '년 · ' + y + '년 세운</div>' +
        '<div class="year-meta">천간 <b>' + esc(ny.stem_sipseong) + '</b>(' + esc(eng.sipseongHanja[ny.stem_sipseong]) + ') · 지지 <b>' + esc(ny.branch_sipseong) + '</b> · 12운성 <b>' + esc(ny.unsung) + '</b></div>' +
      '</div>' +
      '<section class="block"><h3 class="block-title"><span class="bt-hanja">評</span>' + y + '년 연운 총평</h3>' +
        ny.summary.map(function (p) { return '<p class="summary-p">' + esc(p) + '</p>'; }).join('') + '</section>' +
      '<section class="block"><h3 class="block-title"><span class="bt-hanja">運</span>재물 · 일/사업 · 대인 · 건강 키워드</h3><div class="kw-grid">' + kwCards + '</div></section>' +
      '<section class="block"><h3 class="block-title"><span class="bt-hanja">月</span>12개월 월운 <small>절기(월주) 기준 · 카드의 달은 양력 달</small></h3><div class="month-grid">' + months + '</div>' +
        '<p class="dw-note">월운은 각 양력 달 15일 정오의 절기 월주로 계산했습니다. 길일(수입·성과) · 평길(무난) · 주의(지출·마찰) 표시는 내 일간·일지와 그 달 간지의 십성·합충·12운성으로 판정합니다.</p></section>';
  }

  // ---------------------------------------------------------------- 궁합 탭
  function iljuShort(p) {
    try { return eng.computeProfile(p).pillars.day.ganzhi + ' 일주'; } catch (e) { return '일주 계산 불가'; }
  }
  function partnerPickHtml() {
    var guests = state.people.filter(function (g) { return g.id !== state.activeId; });
    var selId = state.partner ? state.partner.personId : '';
    var chips = guests.map(function (g) {
      var on = g.id === selId;
      return '<button type="button" class="guest-chip' + (on ? ' is-active' : '') + '" data-action="pick-partner-person" data-person-id="' + esc(g.id) + '" aria-pressed="' + on + '">' +
        '<span class="gc-name">' + esc(g.name || '이름 없음') + '</span>' +
        '<span class="gc-sub">' + esc((g.relation ? g.relation + ' · ' : '') + iljuShort(g)) + '</span></button>';
    }).join('');
    return '<section class="guest-pick" aria-label="저장된 지인에서 상대 선택">' +
      '<div class="gp-head"><span class="gp-title">저장된 지인에서 선택</span><span class="gp-count">' + guests.length + '명</span></div>' +
      (guests.length ? '<div class="guest-chips">' + chips + '</div>'
        : '<p class="hint">아직 저장된 지인이 없습니다. 상단 이름 칩을 누르면 열리는 사주 명단에서 「새 사주 추가」로 지인을 저장해 보세요.</p>') +
    '</section>';
  }

  function partnerFromGuest(g) {
    return {
      name: g.name, calendar: g.calendar, y: g.y, m: g.m, d: g.d, leap: g.leap,
      timeKnown: g.timeKnown, hour: g.hour, minute: g.minute, city: g.city,
      timeMode: g.timeMode, dayChange: g.dayChange, personId: g.id
    };
  }
  function writePartnerStorage(pt, fromGuest) {
    lsSet(LS.pName, pt.name); lsSet(LS.pCalendar, pt.calendar); lsSet(LS.pY, pt.y); lsSet(LS.pM, pt.m); lsSet(LS.pD, pt.d);
    lsSet(LS.pLeap, pt.leap ? '1' : '0'); lsSet(LS.pTimeKnown, pt.timeKnown ? '1' : '0'); lsSet(LS.pHour, pt.hour); lsSet(LS.pMinute, pt.minute); lsSet(LS.pCity, pt.city);
    if (fromGuest) {
      lsSet(LS.pTimeMode, pt.timeMode || 'standard'); lsSet(LS.pDayChange, pt.dayChange || 'jasi23'); lsSet(LS.pPersonId, pt.personId || '');
    } else {
      lsRemove(LS.pTimeMode); lsRemove(LS.pDayChange); lsRemove(LS.pPersonId);
    }
  }
  function clearPartnerStorage() {
    [LS.pName, LS.pCalendar, LS.pY, LS.pM, LS.pD, LS.pLeap, LS.pTimeKnown, LS.pHour, LS.pMinute, LS.pCity, LS.pTimeMode, LS.pDayChange, LS.pPersonId].forEach(lsRemove);
  }

  function selectPartnerGuest(id) {
    var g = findPerson(state.people, id);
    if (!g || g.id === state.activeId) return;
    var pt = partnerFromGuest(g);
    var c = safeCompute(Object.assign({}, pt, { gender: null, timeMode: pt.timeMode || state.profile.timeMode, dayChange: pt.dayChange || state.profile.dayChange }));
    if (c.error) return;
    state.partner = pt;
    writePartnerStorage(pt, true);
    recomputePartner();
    if (state.tab !== 'match') { state.tab = 'match'; ssSet(SESSION_TAB, 'match'); renderAll(); }
    else { renderTabs(); renderPanels(); }
  }

  function panelMatch() {
    var p = state.profile;
    var picker = partnerPickHtml();
    if (!state.partner || !state.compatibility) {
      return picker + '<div class="empty-card">' +
        '<span class="seal seal-lg" aria-hidden="true">合</span>' +
        '<h2>궁합 보기</h2>' +
        '<p>상대방의 이름과 생년월일을 입력하면 두 사람의 만세력을 비교해 100점 만점 궁합을 계산합니다. 오행 보완도, 일간·일지·연지 관계, 십성 조화를 근거와 함께 투명하게 보여드립니다.</p>' +
        '<button type="button" class="btn-primary" data-action="open-partner">상대방 정보 직접 입력</button>' +
      '</div>';
    }
    var comp = state.compatibility, pt = state.partner, pr = state.partnerResult;
    var itemsHtml = comp.items.map(function (it) {
      var extra = '';
      if (it.key === 'ohang') {
        var rows = '<div class="cmp-table">' +
          '<div class="cmp-head"><span></span><span>' + esc(p.name || '나') + '</span><span>' + esc(pt.name || '상대') + '</span><span style="text-align:right">채움</span></div>' +
          it.rows.map(function (r) {
            return '<div class="cmp-row">' +
              '<span class="cmp-oh oh-' + OH_CLASS[r.ohang] + '">' + r.ohang + '</span>' +
              '<span class="cmp-bar"><span class="cmp-track"><span class="cmp-fill" style="width:' + Math.max(1.5, r.a) + '%;background:var(--oh-' + OH_CLASS[r.ohang] + ')"></span></span><span class="cmp-pct">' + Number(r.a).toFixed(1) + '%</span></span>' +
              '<span class="cmp-bar"><span class="cmp-track"><span class="cmp-fill" style="width:' + Math.max(1.5, r.b) + '%;background:var(--oh-' + OH_CLASS[r.ohang] + ')"></span></span><span class="cmp-pct">' + Number(r.b).toFixed(1) + '%</span></span>' +
              '<span class="cmp-add' + (r.contribute > 0 ? '' : ' is-zero') + '">' + (r.contribute > 0 ? '+' + Number(r.contribute).toFixed(1) : '−') + '</span>' +
            '</div>';
          }).join('') + '</div>';
        extra = rows;
      }
      return '<div class="bd-item">' +
        '<div class="bd-top"><span class="bd-label">' + esc(it.label) + '</span><span class="bd-score">' + it.score + ' <small>/ ' + it.max + '점</small></span></div>' +
        '<p class="bd-detail">' + esc(it.detail) + '</p>' + extra + '</div>';
    }).join('');

    var aMeta = pr ? '' : '';
    return picker +
      '<div class="match-head">' +
        '<div><h2>' + esc(p.name || '나') + ' × ' + esc(pt.name || '상대') + '<span class="who-meta">' + esc(p.calendar === 'lunar' ? '음력' : '양력') + ' ' + p.y + '.' + pad2(p.m) + '.' + pad2(p.d) + ' (' + esc(state.result.pillars.day.ganzhi) + '일주) × ' +
          esc(pt.calendar === 'lunar' ? '음력' : '양력') + ' ' + pt.y + '.' + pad2(pt.m) + '.' + pad2(pt.d) + ' (' + esc(pr.pillars.day.ganzhi) + '일주) · 시각 ' + (pt.timeKnown ? '반영' : '미상(3주 기준)') + '</span></h2></div>' +
        '<button type="button" class="btn-outline" data-action="open-partner">상대방 수정</button>' +
      '</div>' +
      '<div class="score-hero">' +
        '<div class="score-line"><span class="score-big">' + comp.total + '</span><span class="score-of">/ 100점</span></div>' +
        '<div class="score-grade">' + esc(comp.grade) + '</div>' +
        '<div class="score-sub">오행 보완 30 · 일간 25 · 일지 25 · 연지 10 · 십성 조화 10</div>' +
      '</div>' +
      '<section class="block"><h3 class="block-title"><span class="bt-hanja">算</span>점수 근거 (투명 공개)</h3>' + itemsHtml +
        '<div class="bd-total"><span>합계</span><span>' + comp.total + ' / 100점</span></div></section>' +
      '<section class="block"><h3 class="block-title"><span class="bt-hanja">評</span>종합 해설</h3>' +
        '<p class="summary-p">두 사람의 궁합은 <b>' + comp.total + '점 · ' + esc(comp.grade) + '</b>입니다. ' +
          esc(comp.items[1].detail) + ' ' + esc(comp.items[2].detail) + ' ' + esc(comp.items[3].detail) + '</p>' +
        '<p class="summary-p">' + esc(comp.items[4].detail) + '</p></section>' +
      '<section class="block"><h3 class="block-title"><span class="bt-hanja">吉</span>잘 맞는 점</h3><ul class="point-list good">' +
        comp.good.map(function (g) { return '<li>' + esc(g) + '</li>'; }).join('') + '</ul></section>' +
      '<section class="block"><h3 class="block-title"><span class="bt-hanja">調</span>조율할 점</h3><ul class="point-list tune">' +
        comp.tune.map(function (g) { return '<li>' + esc(g) + '</li>'; }).join('') + '</ul></section>' +
      '<p class="dw-note">궁합은 두 사람의 오행 점유율과 일간·일지·연지의 관계, 십성 조화를 점수화한 참고용 풀이입니다.</p>';
  }

  function panelHtml(tab) {
    if (tab === 'today') return panelToday();
    if (tab === 'chart') return panelChart();
    if (tab === 'ohang') return panelOhang();
    if (tab === 'year') return panelYear();
    if (tab === 'match') return panelMatch();
    return '';
  }

  function renderPanels() {
    document.querySelectorAll('.panel').forEach(function (p) { p.hidden = p.dataset.panel !== state.tab; });
    var el = document.querySelector('.panel[data-panel="' + state.tab + '"]');
    if (el) el.innerHTML = panelHtml(state.tab);
  }

  function renderCurrentPanel() {
    var el = document.querySelector('.panel[data-panel="' + state.tab + '"]');
    if (el) el.innerHTML = panelHtml(state.tab);
  }

  function renderAll() {
    renderWho(); renderBanner(); renderTabs(); renderPanels();
  }

  // ---------------------------------------------------------------- 시트 열기/닫기
  var SHEETS = ['people', 'profile', 'partner', 'calendar'];
  var lastFocus = null;
  function editorMode() {
    if (state.editing) return state.editing.mode;
    return state.activeId === 'self' ? 'self' : 'guest';
  }
  function editorProfile() {
    var mode = editorMode();
    if (mode === 'self') return Object.assign({}, state.selfProfile, { relation: '' });
    if (mode === 'guest') {
      var id = state.editing && state.editing.id ? state.editing.id : state.activeId;
      var g = findPerson(state.people, id);
      if (g) return Object.assign({}, g);
    }
    return Object.assign({}, DEFAULT_GUEST);
  }
  function openProfileEditor(mode, id, returnTo) {
    state.editing = { mode: mode, id: id || null, returnTo: returnTo || null };
    openSheet('profile');
  }
  function openSheet(name) {
    state.sheet = name;
    lastFocus = document.activeElement;
    if (name === 'people') state.pendingDelete = null;
    document.getElementById('scrim').hidden = false;
    SHEETS.forEach(function (n) {
      var el = document.getElementById('sheet-' + n);
      if (el) el.hidden = n !== name;
    });
    if (name === 'people') document.getElementById('sheet-people').innerHTML = peopleSheetHtml();
    if (name === 'profile') document.getElementById('sheet-profile').innerHTML = profileSheetHtml(editorProfile(), editorMode());
    if (name === 'partner') document.getElementById('sheet-partner').innerHTML = partnerSheetHtml(state.partner || DEFAULT_PARTNER);
    if (name === 'calendar') document.getElementById('sheet-calendar').innerHTML = calendarSheetHtml();
    document.documentElement.style.overflow = 'hidden';
    var closeBtn = document.querySelector('#sheet-' + name + ' .sheet-close');
    if (closeBtn) closeBtn.focus();
  }
  function closeSheet() {
    if (!state.sheet) return;
    state.sheet = null;
    state.editing = null;
    state.pendingDelete = null;
    document.getElementById('scrim').hidden = true;
    SHEETS.forEach(function (n) { var el = document.getElementById('sheet-' + n); if (el) el.hidden = true; });
    document.documentElement.style.overflow = '';
    if (lastFocus && lastFocus.focus) { try { lastFocus.focus(); } catch (e) { /* ignore */ } }
  }
  function showFormError(msg) {
    var el = document.getElementById(state.sheet === 'partner' ? 'ptError' : 'pfError');
    if (el) { el.textContent = msg; el.hidden = false; el.scrollIntoView({ block: 'nearest' }); }
  }

  // ---------------------------------------------------------------- 출생정보 시트
  function segBtn(group, value, label, active) {
    return '<button type="button" class="seg-btn' + (active ? ' is-active' : '') + '" data-action="seg" data-value="' + esc(value) + '" aria-pressed="' + (active ? 'true' : 'false') + '">' + esc(label) + '</button>';
  }
  function selectHtml(id, values, labels, sel) {
    return '<span class="select-wrap"><select id="' + id + '">' + values.map(function (v, i) {
      return '<option value="' + v + '"' + (String(v) === String(sel) ? ' selected' : '') + '>' + esc(labels[i]) + '</option>';
    }).join('') + '</select></span>';
  }
  function yearSel(id, sel) { var v = [], l = []; for (var y = 1900; y <= 2050; y++) { v.push(y); l.push(y + '년'); } return selectHtml(id, v, l, sel); }
  function monthSel(id, sel) { var v = [], l = []; for (var m = 1; m <= 12; m++) { v.push(m); l.push(m + '월'); } return selectHtml(id, v, l, sel); }
  function daySel(id, sel) { var v = [], l = []; for (var d = 1; d <= 31; d++) { v.push(d); l.push(d + '일'); } return selectHtml(id, v, l, sel); }
  function hourSel(id, sel) { var v = [], l = []; for (var h = 0; h <= 23; h++) { v.push(h); l.push(pad2(h) + '시'); } return selectHtml(id, v, l, sel); }
  function minuteSel(id, sel) { var v = [], l = []; for (var m = 0; m <= 59; m++) { v.push(m); l.push(pad2(m) + '분'); } return selectHtml(id, v, l, sel); }
  function citySel(id, sel) {
    return '<span class="select-wrap"><select id="' + id + '">' + eng.cityList.map(function (c) {
      return '<option value="' + esc(c) + '"' + (c === sel ? ' selected' : '') + '>' + esc(c) + '</option>';
    }).join('') + '</select></span>';
  }

  function profileSheetHtml(p, mode) {
    mode = mode || 'self';
    var title = mode === 'new' ? '새 사주 추가' : (mode === 'guest' ? '지인 사주 수정' : '출생정보');
    var sub = mode === 'new' ? '저장하면 그 사람 사주로 바로 바뀝니다' : (mode === 'guest' ? '고친 내용은 저장된 지인 사주에 바로 반영됩니다' : '내 사주 — 만세력·오늘 운세·신년운세·궁합에 바로 반영됩니다');
    var relField = mode === 'self' ? '' :
      '<div class="field"><span class="field-label">관계 <span class="field-hint">— 선택</span></span>' + selectHtml('pfRelation', RELATIONS, RELATION_LABELS, p.relation || '') + '</div>';
    var saveLabel = mode === 'new' ? '저장하고 추가하기' : '저장하고 계산하기';
    return '' +
      '<div class="sheet-head"><div><h2 id="sheetProfileTitle">' + esc(title) + '</h2><span class="sh-sub">' + esc(sub) + '</span></div>' +
        '<button type="button" class="sheet-close" data-action="close-sheet" aria-label="닫기">×</button></div>' +
      '<form class="form-grid" id="profileForm" novalidate>' +
        '<label class="field"><span class="field-label">이름</span><input type="text" id="pfName" maxlength="24" value="' + esc(p.name) + '" placeholder="이름" autocomplete="name"></label>' +
        relField +
        '<div class="field"><span class="field-label">달력</span><div class="seg" data-seg="calendar">' + segBtn('calendar', 'solar', '양력', p.calendar === 'solar') + segBtn('calendar', 'lunar', '음력', p.calendar === 'lunar') + '</div></div>' +
        '<div class="field"><span class="field-label">생년월일 <span class="field-hint">— 1900 ~ 2050년</span></span>' +
          '<div class="field-row date-selects">' + yearSel('pfY', p.y) + monthSel('pfM', p.m) + daySel('pfD', p.d) + '</div></div>' +
        '<div class="field" id="pfLeapRow"' + (p.calendar === 'lunar' ? '' : ' hidden') + '>' +
          '<label class="check-row"><input type="checkbox" id="pfLeap"' + (p.leap ? ' checked' : '') + '> 윤달(閏月)에 태어났습니다</label>' +
          '<span class="field-hint">음력은 1899년 12월 ~ 2050년 11월 범위를 양력으로 변환합니다.</span></div>' +
        '<div class="field"><span class="field-label">태어난 시간</span>' +
          '<label class="check-row"><input type="checkbox" id="pfTimeUnknown"' + (p.timeKnown ? '' : ' checked') + '> 시 모름 (연·월·일 3주만 계산)</label>' +
          '<div class="field-row time-selects" id="pfTimeRow">' + hourSel('pfHour', p.hour) + minuteSel('pfMinute', p.minute) + '</div></div>' +
        '<div class="field"><span class="field-label">성별 <span class="field-hint">— 대운 순행/역행 계산에 필요</span></span>' +
          '<div class="seg" data-seg="gender">' + segBtn('gender', 'M', '남성', p.gender === 'M') + segBtn('gender', 'F', '여성', p.gender === 'F') + segBtn('gender', '', '선택 안 함', p.gender === '') + '</div></div>' +
        '<div class="field"><span class="field-label">출생 지역 <span class="field-hint">— 경도 보정에 사용</span></span>' + citySel('pfCity', p.city) + '</div>' +
        '<div class="field"><span class="field-label">시간 보정</span>' +
          '<div class="seg" data-seg="timeMode">' + segBtn('timeMode', 'standard', '표준시', p.timeMode === 'standard') + segBtn('timeMode', 'longitude_only', '경도 보정', p.timeMode === 'longitude_only') + segBtn('timeMode', 'true_solar', '진태양시', p.timeMode === 'true_solar') + '</div>' +
          '<span class="field-hint">표준시 = 한국표준시(UTC+9, 역사 표준시·서머타임 자동 반영) · 경도 보정 = 출생지 경도 · 진태양시 = 경도 + 균시차</span></div>' +
        '<div class="field"><span class="field-label">자시(子時) 기준</span>' +
          '<div class="seg" data-seg="dayChange">' + segBtn('dayChange', 'jasi23', '조자시 (23시~)', p.dayChange === 'jasi23') + segBtn('dayChange', 'midnight', '야자시 (자정~)', p.dayChange === 'midnight') + '</div>' +
          '<span class="field-hint">조자시: 23:00부터 다음 날 일주로 봅니다 · 야자시: 00:00부터 다음 날 일주로 봅니다</span></div>' +
        '<p class="form-error" id="pfError" role="alert" hidden></p>' +
        '<div class="sheet-actions"><button type="button" class="btn-primary" data-action="save-profile">' + esc(saveLabel) + '</button><button type="button" class="btn-ghost" data-action="close-sheet">취소</button></div>' +
      '</form>';
  }

  // ---------------------------------------------------------------- 사주 명단 시트
  function personSummary(p) {
    var cal = p.calendar === 'lunar'
      ? ('음력 ' + p.y + '.' + pad2(p.m) + '.' + pad2(p.d) + (p.leap ? ' 윤달' : ''))
      : ('양력 ' + p.y + '.' + pad2(p.m) + '.' + pad2(p.d));
    var time = p.timeKnown ? (pad2(p.hour) + ':' + pad2(p.minute)) : '시 미상';
    var g = p.gender === 'M' ? '남성' : (p.gender === 'F' ? '여성' : '성별 미선택');
    return cal + ' (' + time + ') · ' + g;
  }
  function iljuFull(p) {
    try {
      var r = eng.computeProfile(p);
      return r.pillars.day.ganzhi + '(' + r.pillars.day.hangul + ') 일주';
    } catch (e) { return '일주 계산 불가'; }
  }
  function personItemHtml(id, p, relLabel, kind) {
    var active = state.activeId === id;
    var pending = state.pendingDelete === id;
    var isSelf = kind === 'self';
    var relTxt = isSelf ? '내 사주 · 본인' : (relLabel || '관계 미지정');
    var actions = '';
    if (pending) {
      var extra = (!isSelf && state.partner && state.partner.personId === id) ? ' 이 사람을 궁합 상대로 불러온 정보도 함께 지워집니다.' : '';
      actions = '<div class="person-confirm" role="group" aria-label="삭제 확인">' +
        '<span class="pc-text">「' + esc(p.name || '이름 없음') + '」 사주를 정말 삭제할까요? 되돌릴 수 없습니다.' + esc(extra) + '</span>' +
        '<div class="pc-btns">' +
          '<button type="button" class="btn-danger" data-action="confirm-delete-person" data-person-id="' + esc(id) + '">삭제 확인</button>' +
          '<button type="button" class="btn-ghost" data-action="cancel-delete-person">취소</button>' +
        '</div></div>';
    } else {
      actions = '<div class="person-actions">' +
        '<button type="button" class="btn-outline" data-action="edit-person" data-person-id="' + esc(id) + '">수정</button>' +
        (isSelf ? '' : '<button type="button" class="btn-danger" data-action="ask-delete-person" data-person-id="' + esc(id) + '" aria-expanded="false">삭제</button>') +
      '</div>';
    }
    return '<li class="person-item' + (active ? ' is-active' : '') + '" data-person-id="' + esc(id) + '">' +
      '<button type="button" class="person-main" data-action="switch-person" data-person-id="' + esc(id) + '" aria-pressed="' + active + '" aria-label="' + esc((p.name || '이름 없음') + ' 사주 보기') + '">' +
        '<span class="person-top">' +
          '<span class="person-name">' + esc(p.name || '이름 없음') + '</span>' +
          '<span class="person-rel">' + esc(relTxt) + '</span>' +
          (active ? '<span class="person-now">지금 보는 중</span>' : '') +
        '</span>' +
        '<span class="person-meta">' + esc(personSummary(p)) + '</span>' +
        '<span class="person-meta">' + esc(iljuFull(p)) + '</span>' +
      '</button>' +
      actions +
    '</li>';
  }
  function peopleSheetHtml() {
    var p = state.profile;
    var curIsSelf = state.activeId === 'self';
    var curG = curIsSelf ? null : findPerson(state.people, state.activeId);
    var curRel = curIsSelf ? '내 사주(본인)' : ((curG && curG.relation) ? curG.relation : '지인');
    var items = personItemHtml('self', state.selfProfile, 'self', 'self');
    state.people.forEach(function (g) { items += personItemHtml(g.id, g, g.relation || '관계 미지정', 'guest'); });
    return '' +
      '<div class="sheet-head"><div><h2 id="sheetPeopleTitle">사주 명단</h2><span class="sh-sub">사람을 탭하면 바로 그 사람 사주로 바뀝니다</span></div>' +
        '<button type="button" class="sheet-close" data-action="close-sheet" aria-label="닫기">×</button></div>' +
      '<div class="people-current">' +
        '<span class="seal seal-sm" aria-hidden="true">現</span>' +
        '<div><span class="pc-label">지금 보고 있는 사주</span>' +
          '<span class="pc-name">' + esc(p.name || '이름 없음') + '</span>' +
          '<span class="pc-meta">' + esc(curRel) + ' · ' + esc(personSummary(p)) + '</span>' +
          '<span class="pc-meta">' + esc(iljuFull(p)) + '</span></div>' +
      '</div>' +
      '<div class="people-list-head"><h3>저장된 사주</h3><span>내 사주 + 지인 ' + state.people.length + '명</span></div>' +
      '<ul class="people-list">' + items + '</ul>' +
      '<button type="button" class="wide-btn people-add" data-action="add-person"><span class="wb-hanja">加</span>새 사주 추가</button>' +
      '<p class="people-note">지인 사주는 한 사람당 개별 항목으로 이 기기에만 저장됩니다. 내 사주는 기존 저장값을 그대로 이어서 씁니다.</p>';
  }

  function partnerSheetHtml(p) {
    return '' +
      '<div class="sheet-head"><div><h2 id="sheetPartnerTitle">상대방 정보</h2><span class="sh-sub">궁합은 두 사람의 만세력과 오행 분포를 비교합니다</span></div>' +
        '<button type="button" class="sheet-close" data-action="close-sheet" aria-label="닫기">×</button></div>' +
      '<form class="form-grid" id="partnerForm" novalidate>' +
        '<label class="field"><span class="field-label">이름</span><input type="text" id="ptName" maxlength="24" value="' + esc(p.name) + '" placeholder="상대방 이름" autocomplete="off"></label>' +
        '<div class="field"><span class="field-label">달력</span><div class="seg" data-seg="ptCalendar">' + segBtn('ptCalendar', 'solar', '양력', p.calendar === 'solar') + segBtn('ptCalendar', 'lunar', '음력', p.calendar === 'lunar') + '</div></div>' +
        '<div class="field"><span class="field-label">생년월일</span><div class="field-row date-selects">' + yearSel('ptY', p.y) + monthSel('ptM', p.m) + daySel('ptD', p.d) + '</div></div>' +
        '<div class="field" id="ptLeapRow"' + (p.calendar === 'lunar' ? '' : ' hidden') + '>' +
          '<label class="check-row"><input type="checkbox" id="ptLeap"' + (p.leap ? ' checked' : '') + '> 윤달(閏月)에 태어났습니다</label></div>' +
        '<div class="field"><span class="field-label">태어난 시간</span>' +
          '<label class="check-row"><input type="checkbox" id="ptTimeUnknown"' + (p.timeKnown ? '' : ' checked') + '> 시 모름 (연·월·일 3주 기준)</label>' +
          '<div class="field-row time-selects" id="ptTimeRow">' + hourSel('ptHour', p.hour) + minuteSel('ptMinute', p.minute) + '</div></div>' +
        '<div class="field"><span class="field-label">출생 지역 <span class="field-hint">— 경도 보정에 사용</span></span>' + citySel('ptCity', p.city) + '</div>' +
        '<p class="form-error" id="ptError" role="alert" hidden></p>' +
        '<div class="sheet-actions"><button type="button" class="btn-primary" data-action="save-partner">저장하고 궁합 보기</button><button type="button" class="btn-ghost" data-action="close-sheet">취소</button></div>' +
      '</form>';
  }

  function segValue(group) {
    var b = document.querySelector('[data-seg="' + group + '"] .seg-btn.is-active');
    return b ? b.dataset.value : '';
  }
  function readProfileForm() {
    var relEl = document.getElementById('pfRelation');
    return {
      name: (document.getElementById('pfName').value || '').trim(),
      relation: relEl ? relEl.value : '',
      calendar: segValue('calendar'),
      y: parseInt(document.getElementById('pfY').value, 10),
      m: parseInt(document.getElementById('pfM').value, 10),
      d: parseInt(document.getElementById('pfD').value, 10),
      leap: document.getElementById('pfLeap').checked,
      timeKnown: !document.getElementById('pfTimeUnknown').checked,
      hour: parseInt(document.getElementById('pfHour').value, 10),
      minute: parseInt(document.getElementById('pfMinute').value, 10),
      gender: segValue('gender'),
      city: document.getElementById('pfCity').value,
      timeMode: segValue('timeMode'),
      dayChange: segValue('dayChange')
    };
  }
  function readPartnerForm() {
    return {
      name: (document.getElementById('ptName').value || '').trim(),
      calendar: segValue('ptCalendar'),
      y: parseInt(document.getElementById('ptY').value, 10),
      m: parseInt(document.getElementById('ptM').value, 10),
      d: parseInt(document.getElementById('ptD').value, 10),
      leap: document.getElementById('ptLeap').checked,
      timeKnown: !document.getElementById('ptTimeUnknown').checked,
      hour: parseInt(document.getElementById('ptHour').value, 10),
      minute: parseInt(document.getElementById('ptMinute').value, 10),
      city: document.getElementById('ptCity').value
    };
  }

  function finishProfileSave(returnTo) {
    state.editing = null;
    if (returnTo === 'people') { renderAll(); openSheet('people'); }
    else { closeSheet(); renderAll(); }
  }

  function refreshPartnerFromGuest(g) {
    if (!state.partner || state.partner.personId !== g.id) return;
    var pt = partnerFromGuest(g);
    state.partner = pt;
    writePartnerStorage(pt, true);
    recomputePartner();
  }

  function saveProfile() {
    var ed = state.editing || { mode: editorMode(), id: state.activeId === 'self' ? null : state.activeId, returnTo: null };
    var mode = ed.mode;
    var form = readProfileForm();
    if (mode === 'new' && !form.name) { showFormError('이름을 입력해 주세요.'); return; }
    var c = safeCompute(form);
    if (c.error) { showFormError(c.error.message || '입력값을 확인해 주세요.'); return; }

    if (mode === 'self') {
      // 기존 단일 프로필 = "내 사주(본인)" · 항목별 개별 키로 저장 (사용자가 저장을 눌렀을 때만)
      lsSet(LS.name, form.name);
      lsSet(LS.calendar, form.calendar);
      lsSet(LS.y, form.y);
      lsSet(LS.m, form.m);
      lsSet(LS.d, form.d);
      lsSet(LS.leap, form.leap ? '1' : '0');
      lsSet(LS.timeKnown, form.timeKnown ? '1' : '0');
      lsSet(LS.hour, form.hour);
      lsSet(LS.minute, form.minute);
      lsSet(LS.gender, form.gender);
      lsSet(LS.city, form.city);
      lsSet(LS.timeMode, form.timeMode);
      lsSet(LS.dayChange, form.dayChange);
      var selfForm = Object.assign({}, form);
      delete selfForm.relation;
      state.selfProfile = selfForm;
      if (state.activeId === 'self') {
        state.profile = Object.assign({}, selfForm);
        state.result = c.result;
        recomputePartner();
      }
      finishProfileSave(ed.returnTo);
      return;
    }

    if (mode === 'new') {
      var rec = Object.assign({}, form, { id: newPersonId(), createdAt: Date.now(), updatedAt: Date.now() });
      savePersonRecord(rec);
      state.people.push(rec);
      // 새로 추가한 사람으로 전환 (전환할 때만 현재 사람 ID 저장)
      lsSet(LS.activeId, rec.id);
      state.activeId = rec.id;
      state.profile = personProfile(rec);
      state.result = c.result;
      recomputePartner();
      state.editing = null;
      closeSheet();
      renderAll();
      window.scrollTo(0, 0);
      return;
    }

    // mode === 'guest' : 저장된 지인 사주 수정
    var g = findPerson(state.people, ed.id);
    if (!g) { state.editing = null; closeSheet(); renderAll(); return; }
    var upd = Object.assign({}, g, form, { id: g.id, createdAt: g.createdAt, updatedAt: Date.now() });
    savePersonRecord(upd);
    for (var i = 0; i < state.people.length; i++) { if (state.people[i].id === upd.id) state.people[i] = upd; }
    if (state.activeId === upd.id) {
      state.profile = personProfile(upd);
      state.result = c.result;
      recomputePartner();
    }
    refreshPartnerFromGuest(upd);
    finishProfileSave(ed.returnTo);
  }

  function savePartner() {
    var form = readPartnerForm();
    var c = safeCompute(Object.assign({}, form, { gender: null, timeMode: state.profile.timeMode, dayChange: state.profile.dayChange }));
    if (c.error) { showFormError(c.error.message || '입력값을 확인해 주세요.'); return; }
    state.partner = Object.assign({}, form, { timeMode: '', dayChange: '', personId: '' });
    writePartnerStorage(state.partner, false);
    recomputePartner();
    closeSheet();
    if (state.tab !== 'match') { state.tab = 'match'; ssSet(SESSION_TAB, 'match'); renderAll(); }
    else { renderTabs(); renderPanels(); }
  }

  // ---------------------------------------------------------------- 사람 전환·삭제
  function switchPerson(id) {
    if (id !== 'self' && !findPerson(state.people, id)) return;
    if (state.activeId === id) { closeSheet(); return; }
    if (id === 'self') {
      var cs = safeCompute(state.selfProfile);
      if (cs.error) return;
      state.activeId = 'self';
      state.profile = Object.assign({}, state.selfProfile);
      state.result = cs.result;
    } else {
      var g = findPerson(state.people, id);
      var p = personProfile(g);
      var cg = safeCompute(p);
      if (cg.error) return;
      state.activeId = id;
      state.profile = p;
      state.result = cg.result;
    }
    lsSet(LS.activeId, state.activeId); // 전환할 때만 현재 사람 ID 저장
    recomputePartner();
    closeSheet();
    renderAll();
    window.scrollTo(0, 0);
  }

  function confirmDeletePerson() {
    var id = state.pendingDelete;
    if (!id || id === 'self') return;
    var g = findPerson(state.people, id);
    if (!g) { state.pendingDelete = null; renderSheetBody('people'); return; }
    var activeDeleted = state.activeId === id;
    var wasPartner = state.partner && state.partner.personId === id;
    lsRemove(LS.personPrefix + id);
    state.people = state.people.filter(function (x) { return x.id !== id; });
    state.pendingDelete = null;
    if (wasPartner) { clearPartnerStorage(); state.partner = null; recomputePartner(); }
    if (activeDeleted) {
      state.activeId = 'self';
      lsSet(LS.activeId, 'self');
      var cs = safeCompute(state.selfProfile);
      if (cs.error) { state.selfProfile = Object.assign({}, DEFAULT_PROFILE); cs = safeCompute(state.selfProfile); }
      state.profile = Object.assign({}, state.selfProfile);
      state.result = cs.result;
      recomputePartner();
    }
    renderAll();
    renderSheetBody('people');
  }

  function updateActiveGender(g) {
    state.profile.gender = g;
    if (state.activeId === 'self') {
      state.selfProfile.gender = g;
      lsSet(LS.gender, g);
    } else {
      var rec = findPerson(state.people, state.activeId);
      if (rec) { rec.gender = g; savePersonRecord(rec); }
    }
    state.result = eng.computeProfile(state.profile);
    recomputePartner();
    renderCurrentPanel();
  }

  // ---------------------------------------------------------------- 달력 시트
  function calendarSheetHtml() {
    var cm = state.calMonth;
    var mf = eng.monthFortunes(state.result, cm.y, cm.m);
    var sel = mf.find(function (x) { return x.day === state.calSelected; });
    if (!sel) {
      sel = mf.find(function (x) { return x.day === state.viewDay; }) || mf[0];
      state.calSelected = sel.day;
    }
    var lead = U.weekdayIdx(mf[0].day);
    var cells = '';
    for (var i = 0; i < lead; i++) cells += '<span class="cal-cell is-empty" aria-hidden="true"></span>';
    mf.forEach(function (f) {
      var cls = f.verdict === '길일' ? ' is-good' : (f.verdict === '주의' ? ' is-care' : '');
      if (f.day === TODAY) cls += ' is-today';
      if (f.day === state.calSelected) cls += ' is-selected';
      cells += '<button type="button" class="cal-cell' + cls + '" data-action="cal-pick" data-day="' + f.d + '" aria-label="' + f.m + '월 ' + f.d + '일 ' + f.verdict + '" aria-pressed="' + (f.day === state.calSelected) + '">' +
        '<span class="cal-d">' + f.d + '</span><span class="cal-lunar">' + f.lunar.day + '</span><span class="cal-tag">' + (f.verdict === '평길' ? '' : esc(f.tag)) + '</span></button>';
    });

    var selCls = sel.verdict === '주의' ? 'seal-care' : (sel.verdict === '평길' ? 'seal-mid' : '');
    var reasonTxt = sel.reasons.filter(function (r) { return r.tone !== 'info'; }).slice(0, 2).map(function (r) { return r.text; }).join(' · ');
    return '' +
      '<div class="sheet-head"><div><h2 id="sheetCalendarTitle">길일·흉일 달력</h2><span class="sh-sub">' + esc(state.profile.name || '내') + ' 사주(일간 ' + esc(state.result.day_master.stem) + ' · 일지 ' + esc(state.result.pillars.day.branch) + ') 기준</span></div>' +
        '<button type="button" class="sheet-close" data-action="close-sheet" aria-label="닫기">×</button></div>' +
      '<div class="cal-nav">' +
        '<button type="button" class="year-arrow" data-action="cal-prev" aria-label="이전 달">‹</button>' +
        '<span class="cal-month">' + cm.y + '년 ' + cm.m + '월</span>' +
        '<button type="button" class="year-arrow" data-action="cal-next" aria-label="다음 달">›</button>' +
      '</div>' +
      '<div class="cal-legend">' +
        '<span><span class="lg-mark lg-good">吉</span>길일 — 재물·수입에 좋은 날</span>' +
        '<span><span class="lg-mark lg-mid">平</span>평길 — 무난한 날</span>' +
        '<span><span class="lg-mark lg-care">慎</span>주의 — 지출·손실 조심</span>' +
      '</div>' +
      '<div class="cal-weekdays">' + WEEK.map(function (w, i) { return '<span' + (i === 0 ? ' class="sun"' : '') + '>' + w + '</span>'; }).join('') + '</div>' +
      '<div class="cal-grid">' + cells + '</div>' +
      '<div class="cal-detail">' +
        '<div class="cd-date">' + sel.y + '년 ' + sel.m + '월 ' + sel.d + '일 ' + sel.weekday + '요일 · 음력 ' + esc(sel.lunar.text) + ' · 일진 ' + esc(sel.iljin.ganzhi) + '(' + esc(sel.iljin.hangul) + ')</div>' +
        '<div class="cd-head"><span class="seal ' + selCls + '" aria-hidden="true">' + esc(sel.tag) + '</span><div class="cd-headline">' + esc(sel.headline) + '</div></div>' +
        '<div class="cd-scores">종합 ' + sel.total + '점 · 재물 ' + sel.scores.wealth + ' · 일·사업 ' + sel.scores.work + ' · 대인 ' + sel.scores.social + ' · 컨디션 ' + sel.scores.condition + '</div>' +
        (reasonTxt ? '<div class="cd-reasons">' + esc(reasonTxt) + '</div>' : '') +
        '<button type="button" class="wide-btn" data-action="cal-goto" data-day="' + sel.d + '">이 날 운세 자세히 보기</button>' +
      '</div>' +
      '<p class="cal-note">판정 기준: 오늘 일진의 천간·지지 십성(내 일간 기준) + 내 일지·연지와의 합·충·형·파·해·원진 + 12운성 + 천을귀인·문창·도화·역마·화개·공망을 점수화했습니다. 재물·수입에 좋으면 吉, 지출·손실을 조심하면 慎, 나머지는 平입니다.</p>';
  }

  // ---------------------------------------------------------------- 동작 처리
  function setTab(tab) {
    state.tab = tab;
    ssSet(SESSION_TAB, tab);
    renderTabs();
    renderPanels();
    window.scrollTo(0, 0);
  }

  function openCalendar() {
    var t = U.dayToYmd(state.viewDay);
    state.calMonth = { y: t.y, m: t.m };
    state.calSelected = state.viewDay;
    openSheet('calendar');
  }

  function onSegClick(btn) {
    var seg = btn.closest('[data-seg]');
    if (!seg) return;
    seg.querySelectorAll('.seg-btn').forEach(function (b) {
      var on = b === btn;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    var name = seg.getAttribute('data-seg');
    if (name === 'calendar' || name === 'ptCalendar') {
      var row = document.getElementById(name === 'calendar' ? 'pfLeapRow' : 'ptLeapRow');
      if (row) row.hidden = btn.dataset.value !== 'lunar';
    }
  }

  function findAction(el) {
    while (el && el !== document) {
      if (el.getAttribute && el.getAttribute('data-action')) return el;
      el = el.parentElement;
    }
    return null;
  }

  document.addEventListener('click', function (e) {
    var btn = findAction(e.target);
    if (!btn) return;
    var act = btn.getAttribute('data-action');
    switch (act) {
      case 'seg': onSegClick(btn); break;
      case 'set-tab': setTab(btn.dataset.tab); break;
      case 'open-people': openSheet('people'); break;
      case 'open-profile':
        if (state.activeId === 'self') openProfileEditor('self', null, null);
        else openProfileEditor('guest', state.activeId, null);
        break;
      case 'add-person': openProfileEditor('new', null, null); break;
      case 'edit-person': {
        var eid = btn.dataset.personId;
        if (eid === 'self') openProfileEditor('self', null, 'people');
        else if (findPerson(state.people, eid)) openProfileEditor('guest', eid, 'people');
        break;
      }
      case 'switch-person': switchPerson(btn.dataset.personId); break;
      case 'ask-delete-person':
        state.pendingDelete = btn.dataset.personId;
        renderSheetBody('people');
        break;
      case 'cancel-delete-person':
        state.pendingDelete = null;
        renderSheetBody('people');
        break;
      case 'confirm-delete-person': confirmDeletePerson(); break;
      case 'pick-partner-person': selectPartnerGuest(btn.dataset.personId); break;
      case 'open-partner': openSheet('partner'); break;
      case 'close-sheet': closeSheet(); break;
      case 'save-profile': saveProfile(); break;
      case 'save-partner': savePartner(); break;
      case 'prev-day':
        if (state.viewDay > eng.minDay) { state.viewDay -= 1; renderBanner(); if (state.tab === 'today') renderCurrentPanel(); }
        break;
      case 'next-day':
        if (state.viewDay < eng.maxDay) { state.viewDay += 1; renderBanner(); if (state.tab === 'today') renderCurrentPanel(); }
        break;
      case 'goto-today':
        state.viewDay = TODAY; renderBanner(); if (state.tab === 'today') renderCurrentPanel();
        break;
      case 'open-calendar': openCalendar(); break;
      case 'cal-prev':
        if (state.calMonth) {
          var pm = state.calMonth.m - 1, py = state.calMonth.y;
          if (pm < 1) { pm = 12; py -= 1; }
          if (py >= 1900) { state.calMonth = { y: py, m: pm }; state.calSelected = U.ymdToDay(py, pm, 1); renderSheetBody('calendar'); }
        }
        break;
      case 'cal-next':
        if (state.calMonth) {
          var nm = state.calMonth.m + 1, ny = state.calMonth.y;
          if (nm > 12) { nm = 1; ny += 1; }
          if (ny <= 2050) { state.calMonth = { y: ny, m: nm }; state.calSelected = U.ymdToDay(ny, nm, 1); renderSheetBody('calendar'); }
        }
        break;
      case 'cal-pick':
        state.calSelected = U.ymdToDay(state.calMonth.y, state.calMonth.m, parseInt(btn.dataset.day, 10));
        renderSheetBody('calendar');
        break;
      case 'cal-goto':
        state.viewDay = U.ymdToDay(state.calMonth.y, state.calMonth.m, parseInt(btn.dataset.day, 10));
        closeSheet();
        state.tab = 'today'; ssSet(SESSION_TAB, 'today');
        renderAll();
        window.scrollTo(0, 0);
        break;
      case 'set-gender':
        updateActiveGender(btn.dataset.gender);
        break;
      case 'year-step': {
        var yy = state.yearView + parseInt(btn.dataset.delta, 10);
        if (yy >= 1900 && yy <= 2050) { state.yearView = yy; renderCurrentPanel(); }
        break;
      }
      case 'set-year': {
        var yv = parseInt(btn.dataset.year, 10);
        if (yv >= 1900 && yv <= 2050) { state.yearView = yv; renderCurrentPanel(); }
        break;
      }
      default: break;
    }
  });

  document.addEventListener('change', function (e) {
    var t = e.target;
    if (!t) return;
    if (t.id === 'pfTimeUnknown' || t.id === 'ptTimeUnknown') {
      var isPf = t.id === 'pfTimeUnknown';
      var h = document.getElementById(isPf ? 'pfHour' : 'ptHour');
      var mi = document.getElementById(isPf ? 'pfMinute' : 'ptMinute');
      if (h) h.disabled = t.checked;
      if (mi) mi.disabled = t.checked;
      return;
    }
    var ch = t.getAttribute && t.getAttribute('data-change');
    if (ch === 'toggle-weight') {
      state.weight = !!t.checked;
      lsSet(LS.weight, state.weight ? '1' : '0');
      renderCurrentPanel();
      return;
    }
    if (ch === 'year-select') {
      var v = parseInt(t.value, 10);
      if (v >= 1900 && v <= 2050) { state.yearView = v; renderCurrentPanel(); }
    }
  });

  function renderSheetBody(name) {
    if (name === 'calendar') document.getElementById('sheet-calendar').innerHTML = calendarSheetHtml();
    if (name === 'people') document.getElementById('sheet-people').innerHTML = peopleSheetHtml();
    if (name === 'profile') document.getElementById('sheet-profile').innerHTML = profileSheetHtml(editorProfile(), editorMode());
    if (name === 'partner') document.getElementById('sheet-partner').innerHTML = partnerSheetHtml(state.partner || DEFAULT_PARTNER);
  }

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && state.sheet) closeSheet();
  });
  var scrimEl = document.getElementById('scrim');
  if (scrimEl) scrimEl.addEventListener('click', closeSheet);

  // ---------------------------------------------------------------- 시작
  initState();
  renderAll();
  if (state.sheet) closeSheet();

  // 디버그·검증용(앱 동작과 무관)
  window.__sajuApp = { state: state, eng: eng, renderAll: renderAll, TODAY: TODAY };
})();
