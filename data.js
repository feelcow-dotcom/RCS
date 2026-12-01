/* ==========================================================================
   창업레이더 · Franchise DB Radar — 데모 데이터 엔진
   ─────────────────────────────────────────────────────────────────────────
   단일 원천: 상담 DB(개별 리드). 실제 상담 시트의 컬럼을 그대로 사용합니다.
     유입일시 · 유입채널 · 키워드 · 성별 · 연령대 · 희망지역 · 창업비용
     · 희망시기 · 첫통화일 · 계약여부 · 계약완료일 · 상담이력
   광고비·클릭은 기간별 스냅샷으로 고정 → 리드 등급/상태/추가 시
   DB·유효DB·CPL·계약성사율·리드타임이 즉시 재계산됩니다.
   ========================================================================== */
window.RADAR = (function () {
  'use strict';

  var NOW = new Date();
  var DAY = 86400000;

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function pick(rnd, arr, weights) {
    if (!weights) return arr[Math.floor(rnd() * arr.length)];
    var total = 0, i;
    for (i = 0; i < weights.length; i++) total += weights[i];
    var r = rnd() * total, acc = 0;
    for (i = 0; i < arr.length; i++) { acc += weights[i]; if (r <= acc) return arr[i]; }
    return arr[arr.length - 1];
  }

  /* ---------------- 유입 채널 ---------------- */
  var CHANNELS = [
    { id: 'homepage', name: '홈페이지(직접·검색)', short: '홈페이지', color: '#0E9F8E', tint: '#E4F6F3',
      cpc: 980,  cvr: 0.0680, kind: 'own', medium: 'organic', campaign: 'brand_home',
      note: 'SEO·브랜드 검색 운영비 기준' },
    { id: 'blog',     name: '네이버 블로그', short: '블로그', color: '#03C75A', tint: '#E7F8EE',
      cpc: 1120, cvr: 0.0490, kind: 'own', medium: 'content', campaign: 'blog_content',
      note: '원고·체험단 운영비 기준' },
    { id: 'meta',     name: '메타(인스타·페이스북)', short: '메타', color: '#7B61FF', tint: '#F0ECFF',
      cpc: 1360, cvr: 0.0195, kind: 'paid', medium: 'cpc', campaign: 'lead_form',
      note: '인스타·페이스북 리드폼' },
    { id: 'google',   name: '구글', short: '구글', color: '#4285F4', tint: '#EAF1FE',
      cpc: 3040, cvr: 0.0285, kind: 'paid', medium: 'cpc', campaign: 'search_brand',
      note: '검색·유튜브 광고' },
    { id: 'danggeun', name: '당근마켓', short: '당근', color: '#FF6F0F', tint: '#FFF1E6',
      cpc: 1600, cvr: 0.0230, kind: 'paid', medium: 'local', campaign: 'local_boost',
      note: '지역 기반 비즈프로필' }
  ];
  var CHANNEL_BY_ID = {};
  CHANNELS.forEach(function (c) { CHANNEL_BY_ID[c.id] = c; });

  /* ---------------- 권역 ---------------- */
  var REGIONS = [
    { id: 'seoul',       name: '서울',      cities: ['강남구', '마포구', '송파구', '영등포구', '노원구', '성동구'] },
    { id: 'gyeonggi',    name: '경기·인천', cities: ['수원시', '성남시', '고양시', '용인시', '부천시', '인천 남동구', '안산시', '화성시'] },
    { id: 'chungcheong', name: '충청',      cities: ['천안시', '청주시', '아산시', '대전 서구', '세종시', '충주시'] },
    { id: 'gangwon',     name: '강원',      cities: ['원주시', '춘천시', '강릉시', '속초시'] },
    { id: 'gyeongbuk',   name: '대구·경북', cities: ['대구 수성구', '포항시', '구미시', '경주시', '안동시', '김천시'] },
    { id: 'gyeongnam',   name: '부산·경남', cities: ['부산 해운대구', '창원시', '김해시', '양산시', '울산 남구', '진주시'] },
    { id: 'honam',       name: '호남·제주', cities: ['전주시', '광주 서구', '순천시', '목포시', '제주시', '서귀포시'] }
  ];
  var REGION_BY_ID = {};
  REGIONS.forEach(function (r) { REGION_BY_ID[r.id] = r; });

  /* ---------------- 구간 정의 (상담 시트 기준) ---------------- */
  var BUDGET_BANDS = [
    { id: 'b1', label: '3,000만 미만', short: '~3천',   mid: 2200 },
    { id: 'b2', label: '3,000~5,000만', short: '3~5천',  mid: 4000 },
    { id: 'b3', label: '5,000만~1억',   short: '5천~1억', mid: 7500 },
    { id: 'b4', label: '1억 이상',      short: '1억+',   mid: 14000 }
  ];
  var TIMING = [
    { id: 'now',   label: '즉시',      short: '즉시' },
    { id: 'm13',   label: '1~3개월',   short: '1~3개월' },
    { id: 'm36',   label: '3~6개월',   short: '3~6개월' },
    { id: 'm6p',   label: '6개월 이상', short: '6개월+' }
  ];
  var AGES = [
    { id: '20', label: '20대' },
    { id: '30', label: '30대' },
    { id: '40', label: '40대' },
    { id: '50', label: '50대+' }
  ];
  var GENDERS = [{ id: 'M', label: '남성' }, { id: 'F', label: '여성' }];

  var DEPOSIT_BANDS = [
    { label: '3,000만 이하', mid: 2000 }, { label: '3,000~5,000만', mid: 4000 },
    { label: '5,000만~1억', mid: 7000 }, { label: '1억 이상', mid: 13000 }
  ];
  var RENT_BANDS = [
    { label: '100만 이하', mid: 80 }, { label: '100~150만', mid: 125 },
    { label: '150~200만', mid: 175 }, { label: '200만 이상', mid: 240 }
  ];
  var INCOME_BANDS = [
    { label: '300만 미만', mid: 230 }, { label: '300~500만', mid: 400 },
    { label: '500~800만', mid: 650 }, { label: '800만 이상', mid: 950 }
  ];

  var GRADES = [
    { id: 'A', label: 'A', desc: '자금·지역·시기 모두 적합', color: '#0B9E6E', tint: '#E6F7F1' },
    { id: 'B', label: 'B', desc: '상담 진행 가능', color: '#2C5BFF', tint: '#EAF0FF' },
    { id: 'C', label: 'C', desc: '추가 검증 필요', color: '#B54708', tint: '#FEF6E6' },
    { id: 'X', label: '제외', desc: '모집 지역 외·자금 부족', color: '#8A94A6', tint: '#F1F3F7' }
  ];
  var GRADE_BY_ID = {};
  GRADES.forEach(function (g) { GRADE_BY_ID[g.id] = g; });

  var STATUSES = [
    { id: 'new',      label: '신규 접수',     color: '#2C5BFF', tint: '#EAF0FF' },
    { id: 'called',   label: '1차 통화 완료',  color: '#0E9F8E', tint: '#E4F6F3' },
    { id: 'visit',    label: '방문 상담',     color: '#7A5AF8', tint: '#F1EDFF' },
    { id: 'review',   label: '계약 검토',     color: '#B54708', tint: '#FEF6E6' },
    { id: 'contract', label: '계약 완료',     color: '#0B9E6E', tint: '#E6F7F1' },
    { id: 'hold',     label: '보류',          color: '#8A94A6', tint: '#F1F3F7' },
    { id: 'closed',   label: '종결',          color: '#98A2B3', tint: '#F4F5F8' }
  ];
  var STATUS_BY_ID = {};
  STATUSES.forEach(function (s) { STATUS_BY_ID[s.id] = s; });

  /* ---------------- 시간대 프로파일 ---------------- */
  var SPEND_HOURS = [2, 2, 2, 2, 2, 3, 6, 12, 26, 44, 56, 50, 42, 56, 60, 54, 46, 38, 28, 24, 22, 16, 9, 4];
  var LEAD_HOURS  = [4, 3, 2, 2, 2, 4, 8, 14, 20, 26, 34, 30, 26, 32, 30, 26, 28, 32, 36, 40, 52, 58, 48, 26];
  var HOUR_ADJUST = {
    homepage: { 9: 1.3, 10: 1.35, 11: 1.25, 14: 1.2, 15: 1.15, 20: 1.2 },
    blog:     { 9: 1.2, 10: 1.25, 13: 1.2, 14: 1.2, 21: 1.4, 22: 1.5, 23: 1.3 },
    google:   { 9: 1.2, 10: 1.3, 14: 1.25, 15: 1.2, 16: 1.1 },
    meta:     { 0: 1.5, 1: 1.3, 12: 1.15, 13: 1.1, 20: 1.5, 21: 2.2, 22: 2.4, 23: 2.0 },
    danggeun: { 8: 1.5, 9: 1.45, 18: 1.5, 19: 1.6, 20: 1.55, 11: 1.1 }
  };

  var SURNAMES = ['김', '이', '박', '최', '정', '강', '조', '윤', '장', '임', '한', '오', '서', '신', '권', '황', '안', '송', '전', '홍', '문', '손', '배', '백', '허', '남', '심', '노'];
  var GIVEN = ['민수', '정호', '상현', '윤정', '대현', '민지', '현우', '성민', '태희', '지훈', '세영', '지연', '동욱', '미영', '보라', '재현', '민아', '정민', '영수', '석진', '지원', '태영', '수현', '승호', '은지', '기훈', '재원', '현정', '동수', '선영', '우진', '혜림'];

  /* ---------------- 브랜드 ---------------- */
  var BRAND_CFG = [
    {
      id: 'sevenon', name: '순살게장 7온', short: '7온',
      category: '프리미엄 순살게장 · 외식 프랜차이즈',
      ticket: '창업비용 5,800만원', cplTarget: 95000, monthDb: 468,
      mix: { homepage: 0.16, blog: 0.20, meta: 0.30, google: 0.16, danggeun: 0.18 },
      regionW: [0.19, 0.34, 0.12, 0.04, 0.09, 0.16, 0.06],
      budgetW: [0.26, 0.41, 0.25, 0.08],
      femaleW: 0.39, typeNew: 0.64,
      keywords: {
        homepage: [['7온 창업', 34, 1.05], ['7온 가맹 문의', 28, 1.15], ['순살게장 7온', 22, 0.95], ['게장 프랜차이즈', 16, 1.2]],
        blog:     [['소자본 프랜차이즈', 24, 0.9], ['게장 창업 비용', 20, 1.0], ['프랜차이즈 순위', 18, 1.35], ['외식 창업 후기', 16, 0.85], ['업종 변경 창업', 12, 1.0], ['50대 창업', 10, 0.9]],
        meta:     [['소자본 창업', 26, 0.85], ['40대 창업', 22, 0.9], ['주부 창업', 18, 0.8], ['퇴직 후 창업', 16, 0.95], ['게장 맛집', 10, 1.15], ['N잡 창업', 8, 0.75]],
        google:   [['게장 프랜차이즈', 30, 1.2], ['소자본 창업 아이템', 24, 1.0], ['프랜차이즈 창업 비용', 22, 1.35], ['외식 브랜드 창업', 14, 1.1]],
        danggeun: [['동네 게장집 창업', 28, 0.8], ['소상공인 창업', 22, 0.85], ['상가 임대', 18, 0.75], ['폐업 자리', 12, 0.7]]
      }
    },
    {
      id: 'gukbap', name: '한그릇국밥', short: '한그릇',
      category: '프리미엄 국밥 · 외식 프랜차이즈',
      ticket: '창업비용 1억 2,000만원', cplTarget: 130000, monthDb: 612,
      mix: { homepage: 0.18, blog: 0.24, meta: 0.25, google: 0.15, danggeun: 0.18 },
      regionW: [0.16, 0.29, 0.14, 0.05, 0.12, 0.17, 0.07],
      budgetW: [0.09, 0.25, 0.42, 0.24],
      femaleW: 0.34, typeNew: 0.56,
      keywords: {
        homepage: [['한그릇국밥 가맹', 32, 1.05], ['한그릇국밥 창업', 26, 1.1], ['국밥 프랜차이즈 추천', 18, 1.0]],
        blog:     [['국밥집 창업 비용', 24, 1.25], ['프랜차이즈 순위', 20, 1.35], ['국밥 프랜차이즈', 18, 1.15], ['소자본 프랜차이즈', 14, 1.0], ['업종 변경 창업', 12, 1.05], ['외식 창업 비용', 10, 0.95]],
        meta:     [['40대 창업', 24, 0.9], ['업종 변경 창업', 20, 0.95], ['소자본 창업', 18, 0.85], ['안정적인 창업', 14, 1.0], ['퇴직 후 창업', 12, 0.95], ['50대 창업', 10, 0.9]],
        google:   [['국밥 프랜차이즈', 28, 1.2], ['프랜차이즈 창업 비용', 24, 1.3], ['국밥집 창업 비용', 22, 1.25], ['외식 창업', 12, 1.0]],
        danggeun: [['동네 국밥집', 26, 0.85], ['소상공인 창업', 22, 0.85], ['상가 임대', 16, 0.75], ['창업 상담', 20, 0.9]]
      }
    },
    {
      id: 'uncafe', name: '무인카페 24', short: '무인카페',
      category: '무인카페 · 무인 매장 프랜차이즈',
      ticket: '창업비용 8,500만원', cplTarget: 85000, monthDb: 705,
      mix: { homepage: 0.15, blog: 0.19, meta: 0.35, google: 0.16, danggeun: 0.15 },
      regionW: [0.21, 0.33, 0.13, 0.04, 0.09, 0.14, 0.06],
      budgetW: [0.18, 0.43, 0.30, 0.09],
      femaleW: 0.46, typeNew: 0.61,
      keywords: {
        homepage: [['무인카페24 창업', 34, 1.05], ['무인카페24 가맹', 26, 1.1], ['무인 매장 문의', 18, 0.95]],
        blog:     [['무인카페 창업 비용', 24, 1.05], ['무인카페 수익', 20, 1.0], ['24시 무인카페', 18, 1.0], ['소자본 창업', 14, 0.9], ['부업 창업', 12, 0.85], ['무인 매장', 10, 1.15]],
        meta:     [['부업 창업', 26, 0.8], ['직장인 부업', 22, 0.75], ['소자본 창업', 18, 0.85], ['무인카페', 16, 0.95], ['N잡', 12, 0.7], ['주부 창업', 10, 0.75]],
        google:   [['무인카페 창업 비용', 30, 1.2], ['무인카페 수익 구조', 20, 1.1], ['무인 매장 창업', 18, 1.15], ['자동화 창업', 10, 1.0]],
        danggeun: [['무인카페 창업', 30, 0.9], ['동네 무인카페', 24, 0.85], ['상가 임대', 18, 0.7], ['창업 상담', 18, 0.85]]
      }
    }
  ];

  var PERIODS = [
    { id: 'today', label: '오늘', days: 1 },
    { id: 'week',  label: '최근 7일', days: 7 },
    { id: 'month', label: '최근 30일', days: 30 }
  ];
  var PERIOD_BY_ID = {};
  PERIODS.forEach(function (p) { PERIOD_BY_ID[p.id] = p; });

  function startOfDay(d) { var x = new Date(d); x.setHours(0, 0, 0, 0); return x.getTime(); }
  var TODAY0 = startOfDay(NOW);
  var NOW_HOUR = NOW.getHours();
  var YESTERDAY0 = TODAY0 - DAY;

  function periodStart(pid) { return TODAY0 - (PERIOD_BY_ID[pid].days - 1) * DAY; }
  function inPeriod(ts, pid) { return ts >= periodStart(pid) && ts <= NOW.getTime(); }

  function hourWeights(channel) {
    var out = [];
    for (var h = 0; h < 24; h++) out.push(LEAD_HOURS[h] * ((HOUR_ADJUST[channel] || {})[h] || 1));
    return out;
  }

  // 연령 × 브랜드 예산 성향 (상대 가중치)
  var AGE_BUDGET = {
    '20': [0.52, 0.34, 0.12, 0.02],
    '30': [0.30, 0.41, 0.24, 0.05],
    '40': [0.16, 0.38, 0.34, 0.12],
    '50': [0.20, 0.34, 0.31, 0.15]
  };
  var AGE_W = {
    sevenon: [0.09, 0.33, 0.32, 0.26],
    gukbap:  [0.07, 0.28, 0.32, 0.33],
    uncafe:  [0.19, 0.38, 0.29, 0.14]
  };
  var TIMING_W = [0.24, 0.38, 0.26, 0.12];

  var MEMO_A = ['예산', '가용 자금', '창업 예산'];
  var MEMO_B = ['수원 매장 희망', '성남 상권 검토', '대구 수성구 선호', '부산 해운대 인근', '천안 신도시', '인천 남동구', '전주 시내', '청주 상권'];
  var MEMO_C = ['프랜차이즈 3곳 비교 중', '가족과 상의 후 결정', '직장 병행 가능 여부 문의', '폐업 자리 양도 협의 중', '본사 방문 일정 조율', '메뉴 시식 요청', '수익 구조 설명 요청', '보증금 조건 재확인'];

  function buildBrand(cfg, seed) {
    var rnd = mulberry32(seed);
    var brand = {
      id: cfg.id, name: cfg.name, short: cfg.short, category: cfg.category,
      ticket: cfg.ticket, cplTarget: cfg.cplTarget, leads: [],
      channelCvr: {}, channelCpc: {}, kwPlan: {}, kwPlanTotal: {}
    };
    CHANNELS.forEach(function (c) {
      brand.channelCvr[c.id] = c.cvr * (0.9 + rnd() * 0.22);
      brand.channelCpc[c.id] = c.cpc * (0.93 + rnd() * 0.16);
    });

    var dayWeights = [];
    for (var d = 29; d >= 0; d--) {
      var dow = new Date(TODAY0 - d * DAY).getDay();
      var w = (dow === 0 || dow === 6) ? 0.68 : 1.0;
      w *= 1 + (29 - d) / 29 * 0.26;
      if (d === 0) w *= Math.min(1, (NOW_HOUR + 1) / 17);
      dayWeights.push(w);
    }
    var dayIdx = [];
    for (var i2 = 0; i2 < 30; i2++) dayIdx.push(29 - i2);   // 오래된 날 → 최근

    var idSeq = 0;
    CHANNELS.forEach(function (c) {
      var channelCount = Math.round(cfg.monthDb * cfg.mix[c.id]);
      var kws = cfg.keywords[c.id];
      var kNames = kws.map(function (k) { return k[0]; });
      var bias = {};
      kws.forEach(function (k) { bias[k[0]] = k[2]; });
      brand.kwPlan[c.id] = {};
      var planTotal = 0;
      kws.forEach(function (k) { brand.kwPlan[c.id][k[0]] = k[1]; planTotal += k[1]; });
      brand.kwPlanTotal = brand.kwPlanTotal || {};
      brand.kwPlanTotal[c.id] = planTotal;
      // 실제 수요는 '업종변경·부업' 검색이 더 잘 전환된다 (광고 계획과 어긋나는 지점)
      var kFactor = { new: 0.72, change: 2.6, side: 1.9 };
      var kW = kws.map(function (k) { return k[1] * (kFactor[intentOf(k[0])] || 1); });
      var hw = hourWeights(c.id);

      for (var n = 0; n < channelCount; n++) {
        var pickDay = pick(rnd, dayIdx, dayWeights);
        var ts0 = TODAY0 - pickDay * DAY;
        var hour = 0, guard = 0;
        do { hour = pick(rnd, Array.from({ length: 24 }, function (_, h) { return h; }), hw); guard++; }
        while (pickDay === 0 && hour > NOW_HOUR && guard < 40);
        if (pickDay === 0 && hour > NOW_HOUR) hour = NOW_HOUR;
        var ts = ts0 + hour * 3600000 + Math.floor(rnd() * 3600000);

        var kw = pick(rnd, kNames, kW);
        var region = pick(rnd, REGIONS, cfg.regionW);
        var age = pick(rnd, AGES, AGE_W[cfg.id]).id;

        // 예산: 브랜드 성향 × 연령 성향
        var bw = cfg.budgetW.map(function (v, ix) { return v * AGE_BUDGET[age][ix]; });
        var bi = 0, r2 = rnd(), acc = 0, sum = bw.reduce(function (a, b) { return a + b; }, 0);
        for (bi = 0; bi < 4; bi++) { acc += bw[bi] / sum; if (r2 <= acc) break; }
        var budget = Math.min(3, bi);

        var femaleP = cfg.femaleW + (age === '20' || age === '30' ? 0.05 : -0.02);
        var gender = rnd() < femaleP ? 'F' : 'M';

        var timing = pick(rnd, TIMING, TIMING_W).id;

        // 등급
        var gRand = rnd(), grade;
        var aW = 0.22, bW = 0.44, xW = 0.09;
        if (c.id === 'danggeun') { aW *= 0.72; xW *= 1.5; }
        if (c.id === 'meta') { aW *= 0.8; xW *= 1.3; }
        if (c.id === 'homepage') { aW *= 1.35; xW *= 0.6; }
        if (c.id === 'blog') { aW *= 1.1; xW *= 0.8; }
        if (timing === 'now') aW *= 1.25;
        if (gRand < aW) grade = 'A';
        else if (gRand < aW + bW) grade = 'B';
        else if (gRand < aW + bW + 0.25) grade = 'C';
        else grade = 'X';

        // 첫 통화
        var firstCall = null;
        var callP = grade === 'A' ? 0.96 : grade === 'B' ? 0.80 : grade === 'C' ? 0.55 : 0.18;
        if (pickDay >= 1 && rnd() < callP) {
          var callTs = ts + (0.08 + rnd() * 1.9) * DAY;
          if (callTs <= NOW.getTime()) firstCall = Math.round(callTs);
        }

        // 계약
        var contractDate = null, leadDays = null;
        if (firstCall) {
          var cP = grade === 'A' ? 0.105 : grade === 'B' ? 0.036 : grade === 'C' ? 0.010 : 0;
          if (rnd() < cP) {
            var lt = 9 + Math.pow(rnd(), 1.35) * 23;            // 평균 ≈ 18.4일
            var cTs = firstCall + lt * DAY;
            if (cTs <= NOW.getTime()) {
              contractDate = Math.round(cTs);
              leadDays = Math.max(3, Math.round((contractDate - firstCall) / DAY));
            }
          }
        }

        var status;
        if (contractDate) status = 'contract';
        else if (grade === 'X') status = pick(rnd, ['closed', 'hold'], [0.7, 0.3]);
        else if (firstCall) status = pick(rnd, ['called', 'visit', 'review', 'hold'], [0.38, 0.30, 0.18, 0.14]);
        else status = pick(rnd, ['new', 'new', 'hold'], [0.7, 0.2, 0.1]);

        var deposit, rent;
        if (budget === 0) deposit = pick(rnd, [0, 1], [0.64, 0.36]);
        else if (budget === 1) deposit = pick(rnd, [0, 1, 2], [0.22, 0.46, 0.32]);
        else if (budget === 2) deposit = pick(rnd, [1, 2, 3], [0.22, 0.46, 0.32]);
        else deposit = pick(rnd, [2, 3], [0.4, 0.6]);
        rent = pick(rnd, [0, 1, 2, 3],
          budget === 0 ? [0.48, 0.34, 0.13, 0.05] :
          budget === 1 ? [0.30, 0.38, 0.22, 0.10] :
          budget === 2 ? [0.14, 0.30, 0.34, 0.22] : [0.06, 0.16, 0.30, 0.48]);
        var income = pick(rnd, [0, 1, 2, 3],
          cfg.id === 'gukbap' ? [0.12, 0.34, 0.36, 0.18] : [0.2, 0.4, 0.29, 0.11]);

        var name = pick(rnd, SURNAMES) + pick(rnd, GIVEN);
        var memo = MEMO_A[Math.floor(rnd() * 3)] + ' ' + (budget + 1) * 1000 + '만원 · ' +
          pick(rnd, MEMO_B) + ' · ' + pick(rnd, MEMO_C);

        brand.leads.push({
          id: 'L' + (++idSeq) + '-' + cfg.id.slice(0, 2).toUpperCase(),
          brandId: cfg.id,
          ts: ts,
          channel: c.id,
          keyword: kw,
          gender: gender,
          age: age,
          region: region.id,
          city: pick(rnd, region.cities),
          type: rnd() < cfg.typeNew ? 'new' : 'change',
          budget: budget,
          deposit: deposit,
          rent: rent,
          income: income,
          timing: timing,
          grade: grade,
          status: status,
          firstCall: firstCall,
          contractDate: contractDate,
          leadDays: leadDays,
          name: name,
          phone: '010-****-' + String(1000 + Math.floor(rnd() * 9000)),
          memo: memo,
          costW: bias[kw] * (0.86 + rnd() * 0.30),
          added: false
        });
      }
    });

    brand.leads.sort(function (a, b) { return b.ts - a.ts; });

    // 기간별 광고·콘텐츠 비용 스냅샷 (DB 수 기준 고정)
    brand.traffic = {};
    PERIODS.forEach(function (p) {
      var t = {};
      CHANNELS.forEach(function (c) {
        var cnt = 0;
        brand.leads.forEach(function (l) {
          if (l.channel === c.id && inPeriod(l.ts, p.id)) cnt++;
        });
        var clicks = Math.round(cnt / brand.channelCvr[c.id]);
        t[c.id] = {
          clicks: clicks,
          spend: Math.round(clicks * brand.channelCpc[c.id] / 1000) * 1000
        };
      });
      brand.traffic[p.id] = t;
    });

    return brand;
  }

  var BRANDS = BRAND_CFG.map(function (cfg, i) { return buildBrand(cfg, 20261201 + i * 977); });
  var BRAND_BY_ID = {};
  BRANDS.forEach(function (b) { BRAND_BY_ID[b.id] = b; });

  /* ---------------- 퍼널 ---------------- */
  var STAGES = [
    { id: 'landing', label: '랜딩 진입',    dwell: 38,  rate: 1.00, note: '광고 클릭 → 첫 화면' },
    { id: 'cost',    label: '창업비용 안내', dwell: 64,  rate: 0.64, note: '총 투자비·포함 항목' },
    { id: 'profit',  label: '예상 수익표',   dwell: 92,  rate: 0.79, note: '월 매출·순익 시뮬레이션' },
    { id: 'stores',  label: '가맹점 현황',   dwell: 55,  rate: 0.71, note: '지역별 매장·매출 인증' },
    { id: 'form',    label: '상담 신청',     dwell: 126, rate: 0.44, note: '상담 폼 제출' }
  ];
  var STAGE_CHANNEL_ADJ = {
    homepage: [1, 1.04, 1.03, 1.04, 1.08],
    blog:     [1, 1.02, 1.0, 1.02, 0.98],
    google:   [1, 0.96, 0.95, 0.94, 0.92],
    meta:     [1, 0.87, 0.91, 0.89, 0.85],
    danggeun: [1, 1.05, 0.97, 1.0, 1.06]
  };
  var STAGE_FIX = {
    cost:   '창업비용 안내 구간 이탈이 가장 큽니다. 총 투자비·포함 항목을 첫 화면 상단 요약 카드로 올리고, 추가 비용은 접어 두세요.',
    profit: '예상 수익표에서 이탈이 집중됩니다. 시뮬레이터 입력값을 3개 이하로 줄이고, 같은 상권의 실제 매출 사례를 바로 보여주세요.',
    stores: '가맹점 현황 단계 이탈이 두드러집니다. 지역별 매장 수와 월 매출 인증 자료를 지도 형태로 보강하면 잔존율이 개선됩니다.',
    form:   '상담 신청 직전 이탈이 가장 큽니다. 폼 항목을 5개 이하로 줄이고 카카오톡 상담 버튼을 함께 노출하세요.'
  };


  /* ---------------- 키워드 수요 유형 ---------------- */
  function intentOf(kw) {
    var k = String(kw || '');
    if (/업종\s*변경|폐업|양도|자리/.test(k)) return 'change';
    if (/부업|N잡|직장인|주부|퇴직|맞벌이|투잡/i.test(k)) return 'side';
    return 'new';
  }
  function targetAgeOf(kw) {
    var k = String(kw || '');
    if (/50대|60대/.test(k)) return '4050';
    if (/40대/.test(k)) return '3040';
    if (/20대|30대/.test(k)) return '2030';
    return null;
  }
  var INTENTS = [
    { id: 'new',    label: '신규 창업', color: '#2C5BFF' },
    { id: 'change', label: '업종 변경', color: '#0E9F8E' },
    { id: 'side',   label: '부업·N잡',  color: '#7A5AF8' }
  ];

  /* ---------------- 랜딩 1~100 구간 정의 ---------------- */
  var SCROLL_BLOCKS = [
    { id: 's1',  range: '1~10',   name: '히어로',        reach: 1.00, dwell: 11, stage: 'landing' },
    { id: 's2',  range: '11~20',  name: '브랜드 소개',    reach: 0.92, dwell: 17, stage: 'landing' },
    { id: 's3',  range: '21~30',  name: '메뉴·제품',      reach: 0.81, dwell: 24, stage: 'landing' },
    { id: 's4',  range: '31~40',  name: '수익성',         reach: 0.68, dwell: 41, stage: 'profit' },
    { id: 's5',  range: '41~50',  name: '창업비용',       reach: 0.54, dwell: 46, stage: 'cost' },
    { id: 's6',  range: '51~60',  name: '개점 절차',      reach: 0.45, dwell: 20, stage: 'cost' },
    { id: 's7',  range: '61~70',  name: '가맹점 현황',    reach: 0.38, dwell: 26, stage: 'stores' },
    { id: 's8',  range: '71~80',  name: '업종변경 사례',  reach: 0.29, dwell: 34, stage: 'stores' },
    { id: 's9',  range: '81~90',  name: 'FAQ',           reach: 0.21, dwell: 18, stage: 'form' },
    { id: 's10', range: '91~100', name: '상담 폼',        reach: 0.13, dwell: 55, stage: 'form' }
  ];
  var SCROLL_CHANNEL_ADJ = {
    homepage: { 3: 1.06, 4: 1.08, 5: 1.07, 6: 1.05, 7: 1.06, 8: 1.08, 9: 1.04, 10: 1.10, dwell: 1.05 },
    blog:     { 3: 1.04, 4: 1.03, 5: 1.02, 6: 1.02, 7: 1.03, 8: 1.05, 9: 1.06, 10: 1.02, dwell: 1.12 },
    meta:     { 3: 0.96, 4: 0.93, 5: 0.90, 6: 0.90, 7: 0.88, 8: 0.86, 9: 0.82, 10: 0.80, dwell: 0.86 },
    google:   { 3: 0.98, 4: 0.98, 5: 0.99, 6: 0.97, 7: 0.97, 8: 0.96, 9: 0.98, 10: 0.96, dwell: 0.94 },
    danggeun: { 3: 1.02, 4: 1.0, 5: 0.98, 6: 0.99, 7: 1.0, 8: 1.02, 9: 1.04, 10: 1.06, dwell: 0.95 }
  };

  /* ---------------- 구글 시트 컬럼 매핑 정의 ---------------- */
  var SHEET_COLUMNS = [
    { sheet: '유입일시',   field: 'ts',           type: '일시',     sample: '2026-12-01 10:32', mapped: true },
    { sheet: '유입채널',   field: 'channel',      type: '선택',     sample: '블로그', mapped: true },
    { sheet: '키워드',     field: 'keyword',      type: '텍스트',   sample: '소자본 프랜차이즈', mapped: true },
    { sheet: '성별',       field: 'gender',       type: '선택',     sample: '여성', mapped: true },
    { sheet: '연령대',     field: 'age',          type: '선택',     sample: '40대', mapped: true },
    { sheet: '희망지역',   field: 'region',       type: '텍스트',   sample: '경기·인천 수원시', mapped: true },
    { sheet: '창업비용',   field: 'budget',       type: '선택',     sample: '3,000~5,000만', mapped: true },
    { sheet: '희망시기',   field: 'timing',       type: '선택',     sample: '1~3개월', mapped: true },
    { sheet: '첫통화일',   field: 'firstCall',    type: '날짜',     sample: '2026-12-02', mapped: true },
    { sheet: '계약여부',   field: 'contract',     type: 'O/X',      sample: 'O', mapped: true },
    { sheet: '계약완료일', field: 'contractDate', type: '날짜',     sample: '2026-12-19', mapped: true },
    { sheet: '상담이력',   field: 'memo',         type: '텍스트',   sample: '1차 통화 — 예산 4,000만원', mapped: true },
    { sheet: '담당자',     field: null,           type: '텍스트',   sample: '김실장', mapped: false },
    { sheet: '비고',       field: null,           type: '텍스트',   sample: '—', mapped: false }
  ];

  return {
    NOW: NOW, DAY: DAY, TODAY0: TODAY0, YESTERDAY0: YESTERDAY0,
    CHANNELS: CHANNELS, CHANNEL_BY_ID: CHANNEL_BY_ID,
    REGIONS: REGIONS, REGION_BY_ID: REGION_BY_ID,
    BUDGET_BANDS: BUDGET_BANDS, TIMING: TIMING, AGES: AGES, GENDERS: GENDERS,
    DEPOSIT_BANDS: DEPOSIT_BANDS, RENT_BANDS: RENT_BANDS, INCOME_BANDS: INCOME_BANDS,
    GRADES: GRADES, GRADE_BY_ID: GRADE_BY_ID,
    STATUSES: STATUSES, STATUS_BY_ID: STATUS_BY_ID,
    PERIODS: PERIODS, PERIOD_BY_ID: PERIOD_BY_ID,
    STAGES: STAGES, STAGE_CHANNEL_ADJ: STAGE_CHANNEL_ADJ, STAGE_FIX: STAGE_FIX,
    SPEND_HOURS: SPEND_HOURS,
    BRANDS: BRANDS, BRAND_BY_ID: BRAND_BY_ID,
    SHEET_COLUMNS: SHEET_COLUMNS,
    INTENTS: INTENTS, intentOf: intentOf, targetAgeOf: targetAgeOf,
    SCROLL_BLOCKS: SCROLL_BLOCKS, SCROLL_CHANNEL_ADJ: SCROLL_CHANNEL_ADJ,
    periodStart: periodStart, inPeriod: inPeriod, startOfDay: startOfDay,
    NOW_HOUR: NOW_HOUR
  };
})();
