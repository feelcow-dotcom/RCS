/* ==========================================================================
   창업레이더 · B2B 제안서 대시보드 — 내비게이션 · 버전 전환 · 견적 계산
   ========================================================================== */
(function () {
  'use strict';

  var SECTIONS = [
    { key: 'overview', num: '01', name: '제안 요약' },
    { key: 'pain',     num: '02', name: '시장 진단' },
    { key: 'solution', num: '03', name: '추적 설계' },
    { key: 'pricing',  num: '04', name: '과금 · 견적' },
    { key: 'roadmap',  num: '05', name: '도입 일정' },
    { key: 'faq',      num: '06', name: '예상 질문' }
  ];

  var state = {
    section: 'overview',
    mode: 'customer',
    version: 'basic',
    pkg: 1,
    build: 'a',
    spend: 300,
    db: 10
  };

  var BUILD = {
    a: { name: 'A 기존 그대로', low: 0, high: 0, label: '없음', rec: 'A · 추가비 없음' },
    b: { name: 'B 보완 · 개편', low: 50, high: 150, label: '50~150만 원', rec: 'B · 50~150만' },
    c: { name: 'C 신규 제작', low: 200, high: 500, label: '200~500만 원', rec: 'C · 200~500만' }
  };

  var VERSION_COPY = {
    basic: {
      pick: '베이직',
      note: '추적 대시보드 · 이탈 진단 중심',
      chip: '베이직 버전',
      banner: '베이직',
      desc: '추적 대시보드 + UTM·JS 세팅 + 매체별 효율·이탈 진단 리포트 · 월 80~150만 원',
      swap: '프리미엄으로 보기 →',
      pill: '베이직 기준',
      pkg: 1,
      recLabel: '베이직 추천 ①',
      scope: '베이직은 <b>성과 쉐어가 없습니다.</b> 초기 세팅비와 월 구독료만 청구되고, 광고비는 본사 카드로 매체에 직결제됩니다.'
    },
    premium: {
      pick: '프리미엄',
      note: '대시보드 + 콘텐츠·운영·계약 전환까지',
      chip: '프리미엄 버전',
      banner: '프리미엄',
      desc: '베이직 전체 + 콘텐츠·키워드 매핑 · 상세페이지 개선 · 매체 운영 · 미팅 세팅 · 월 60~80만 원 + 성과',
      swap: '베이직으로 보기 →',
      pill: '프리미엄 기준',
      pkg: 2,
      recLabel: '프리미엄 추천 ②',
      scope: '프리미엄은 <b>기본료를 낮추고 성과에 붙입니다.</b> ② 인센티브형은 유효 DB 건당 과금, ③ 쉐어형은 가맹 성사 시에만 정산합니다.'
    }
  };

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function round1(v) { return Math.round(v * 10) / 10; }
  function man(v) { return round1(v).toLocaleString('ko-KR'); }

  /* ---------------------------- 섹션 이동 ---------------------------- */
  var panels = $$('.panel[data-panel]');

  function sectionIndex(key) {
    for (var i = 0; i < SECTIONS.length; i++) { if (SECTIONS[i].key === key) return i; }
    return 0;
  }

  function setSection(key, opts) {
    var idx = sectionIndex(key);
    var item = SECTIONS[idx];
    state.section = item.key;

    panels.forEach(function (p) {
      var on = p.getAttribute('data-panel') === item.key;
      p.classList.toggle('is-active', on);
      if (on) { p.removeAttribute('hidden'); } else { p.setAttribute('hidden', ''); }
    });

    $$('.nav-item').forEach(function (b) {
      var on = b.getAttribute('data-target') === item.key;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    $$('.chip').forEach(function (b) {
      var on = b.getAttribute('data-target') === item.key;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });

    var crumb = $('#crumbHere');
    if (crumb) crumb.textContent = item.num + ' ' + item.name;
    document.title = '창업레이더 · ' + item.name + ' | 가맹 모집 성과 추적 제안서';

    var posNow = $('#posNow');
    if (posNow) posNow.textContent = item.num;

    var prevBtn = $('#prevBtn'), nextBtn = $('#nextBtn');
    var prevName = $('#prevName'), nextName = $('#nextName');
    var prev = SECTIONS[idx - 1], next = SECTIONS[idx + 1];

    if (prevBtn && prevName) {
      if (prev) { prevBtn.disabled = false; prevName.textContent = prev.num + ' ' + prev.name; }
      else { prevBtn.disabled = true; prevName.textContent = '처음입니다'; }
    }
    if (nextBtn && nextName) {
      if (next) { nextBtn.disabled = false; nextName.textContent = next.num + ' ' + next.name; }
      else { nextBtn.disabled = true; nextName.textContent = '마지막 섹션'; }
    }

    if (!opts || !opts.silent) {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
    closeDrawer();
  }

  /* ---------------------------- 모드 전환 ---------------------------- */
  function setMode(mode) {
    state.mode = mode;
    document.body.setAttribute('data-mode', mode);
    $$('[data-mode-btn]').forEach(function (b) {
      var on = b.getAttribute('data-mode-btn') === mode;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    var flag = $('#modeFlag');
    if (flag) { if (mode === 'sales') { flag.removeAttribute('hidden'); } else { flag.setAttribute('hidden', ''); } }
  }

  /* ---------------------------- 버전 전환 ---------------------------- */
  function setVersion(version) {
    var copy = VERSION_COPY[version] || VERSION_COPY.basic;
    state.version = version;
    document.body.setAttribute('data-version', version);

    $$('[data-version-btn]').forEach(function (b) {
      var on = b.getAttribute('data-version-btn') === version;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });

    var map = {
      verPick: copy.pick,
      verNote: copy.note,
      verChip: copy.chip,
      verBannerName: copy.banner,
      verBannerDesc: copy.desc,
      scopePill: copy.pill,
      simRec: copy.recLabel
    };
    Object.keys(map).forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.textContent = map[id];
    });

    var swap = $('#verSwapBtn');
    if (swap) swap.textContent = copy.swap;

    var scopeNote = $('#scopeNote');
    if (scopeNote) scopeNote.innerHTML = copy.scope;

    /* 추천 패키지 하이라이트 */
    $$('.pkg[data-pkg-id]').forEach(function (card) {
      card.classList.toggle('is-recommended', Number(card.getAttribute('data-pkg-id')) === copy.pkg);
    });

    setPkg(copy.pkg, true);
  }

  /* ---------------------------- 홈페이지 연동 방식 ---------------------------- */
  function setBuild(key) {
    if (!BUILD[key]) key = 'a';
    state.build = key;
    $$('[data-build]').forEach(function (b) {
      var on = b.getAttribute('data-build') === key;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    $$('[data-build-tab]').forEach(function (b) {
      var on = b.getAttribute('data-build-tab') === key;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    var rec = $('#simBuildRec');
    if (rec) rec.textContent = BUILD[key].rec;
    render();
  }

  /* ---------------------------- 패키지 선택 ---------------------------- */
  function setPkg(id, silent) {
    state.pkg = Number(id) || 1;
    $$('[data-pkg]').forEach(function (b) {
      var on = Number(b.getAttribute('data-pkg')) === state.pkg;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    $$('[data-pkg-row]').forEach(function (tr) {
      tr.classList.toggle('is-on', Number(tr.getAttribute('data-pkg-row')) === state.pkg);
    });
    if (!silent) render();
    else render();
  }

  /* ---------------------------- 견적 계산 ---------------------------- */
  function tierFee(spend) {
    if (spend <= 200) return 80;
    if (spend <= 400) return 100;
    if (spend <= 600) return 120;
    return 150;
  }

  function calc() {
    var spend = state.spend;
    var db = state.db;
    var targetDb = Math.max(30, db);

    var agencyMid = Math.max(60, spend * 0.175);
    var agencyLow = Math.max(60, spend * 0.15);
    var agencyHigh = Math.max(100, spend * 0.20);

    var fee1 = tierFee(spend);
    var extra = Math.max(0, targetDb - db);
    var fee2 = 70 + extra * 4;
    var fee3 = 50;

    var pkgFee = state.pkg === 1 ? fee1 : (state.pkg === 2 ? fee2 : fee3);

    return {
      spend: spend, db: db, targetDb: targetDb,
      agencyMid: agencyMid, agencyLow: agencyLow, agencyHigh: agencyHigh,
      fee1: fee1, fee2: fee2, fee3: fee3, extra: extra,
      pkgFee: pkgFee,
      save: agencyMid - pkgFee,
      cpl1: fee1 * 10000 / targetDb / 10000,
      cpl2: fee2 * 10000 / targetDb / 10000
    };
  }

  function render() {
    var r = calc();

    var spendOut = $('#spendOut');
    if (spendOut) spendOut.innerHTML = man(r.spend) + '<span class="u">만 원</span>';
    var dbOut = $('#dbOut');
    if (dbOut) dbOut.innerHTML = r.db + '<span class="u">건</span>';

    var resAgency = $('#resAgency');
    if (resAgency) resAgency.innerHTML = man(r.agencyMid) + '<span class="u">만 원</span>';
    var resAgencySub = $('#resAgencySub');
    if (resAgencySub) resAgencySub.textContent = '광고비의 15~20% (' + man(r.agencyLow) + '~' + man(r.agencyHigh) + '만 원)';

    var label = state.pkg === 1 ? '창업레이더 ① 정찰형'
      : (state.pkg === 2 ? '창업레이더 ② 인센티브형' : '창업레이더 ③ 쉐어형');
    var resPkgLabel = $('#resPkgLabel');
    if (resPkgLabel) resPkgLabel.textContent = label;

    var resOurs = $('#resOurs');
    if (resOurs) resOurs.innerHTML = man(r.pkgFee) + '<span class="u">만 원</span>';

    var resOursSub = $('#resOursSub');
    if (resOursSub) {
      if (state.pkg === 1) resOursSub.textContent = '정찰제 · 광고비 규모 구간 적용 (80~150만)';
      else if (state.pkg === 2) resOursSub.textContent = '기본료 70만 + 초과 ' + r.extra + '건 × 4만 원';
      else resOursSub.textContent = '최소 운영비 · 가맹 성사 시 건당 250~450만 원 별도';
    }

    var saving = $('#simSaving');
    var resSave = $('#resSave');
    var resSaveSub = $('#resSaveSub');
    var savingLabel = $('#simSaving .saving-label');
    if (savingLabel) savingLabel.textContent = r.save >= 0 ? '월 절감액' : '월 차액 (추가 비용)';
    var saveNote = $('#resSaveNote');
    if (saveNote) {
      if (state.pkg === 3) {
        saveNote.textContent = '최소 운영비만 계산한 금액입니다. 가맹 성사 시 건당 250~450만 원이 별도로 정산됩니다.';
      } else if (r.save < 0) {
        saveNote.textContent = '차액은 대시보드·추적·이탈 진단 리포트 비용입니다. 유효 DB가 10→30건이 되면 같은 광고비에서 건당 단가가 1/3로 떨어집니다.';
      } else {
        saveNote.textContent = '대행 수수료를 떼지 않고 대시보드·추적 비용만 청구합니다. 광고비는 본사 카드로 매체에 직결제됩니다.';
      }
    }
    if (resSave) {
      if (r.save >= 0) resSave.textContent = '− ' + man(r.save) + '만 원';
      else resSave.textContent = '+ ' + man(Math.abs(r.save)) + '만 원';
    }
    if (saving) saving.classList.toggle('is-negative', r.save < 0);
    if (resSaveSub) {
      if (state.pkg === 3) resSaveSub.textContent = '성사 수수료 제외 · 연 ' + man(Math.abs(r.save) * 12) + '만 원';
      else resSaveSub.textContent = (r.save >= 0 ? '연 ' : '연 +') + man(Math.abs(r.save) * 12) + '만 원';
    }

    var maxBar = Math.max(r.agencyMid, r.pkgFee, 1);
    var barAgency = $('#barAgency'), barOurs = $('#barOurs');
    if (barAgency) barAgency.style.width = Math.max(3, r.agencyMid / maxBar * 100) + '%';
    if (barOurs) barOurs.style.width = Math.max(3, r.pkgFee / maxBar * 100) + '%';
    var barAgencyVal = $('#barAgencyVal'), barOursVal = $('#barOursVal');
    if (barAgencyVal) barAgencyVal.textContent = man(r.agencyMid) + '만';
    if (barOursVal) barOursVal.textContent = man(r.pkgFee) + '만';

    var t1 = $('#t1'), t1c = $('#t1c'), t2 = $('#t2'), t2c = $('#t2c'), t3 = $('#t3'), t3c = $('#t3c');
    if (t1) t1.textContent = man(r.fee1) + '만 원';
    if (t1c) t1c.textContent = round1(r.fee1 / r.targetDb).toFixed(1) + '만 원';
    if (t2) t2.textContent = man(r.fee2) + '만 원';
    if (t2c) t2c.textContent = round1(r.fee2 / r.targetDb).toFixed(1) + '만 원';
    if (t3) t3.textContent = '50만 원~';
    if (t3c) t3c.textContent = '성사 건당 250만';

    /* 1회성 비용 */
    var b = BUILD[state.build] || BUILD.a;
    var setupLow = state.pkg === 1 ? 100 : 0;
    var setupHigh = state.pkg === 1 ? 150 : 0;

    var onceSetup = $('#onceSetup'), onceBuild = $('#onceBuild'),
        onceBuildName = $('#onceBuildName'), onceTotal = $('#onceTotal'),
        onceTag = $('#onceTag');

    if (onceSetup) onceSetup.textContent = state.pkg === 1 ? '100~150만 원' : '기본 포함 · 협의';
    if (onceBuild) onceBuild.textContent = b.label;
    if (onceBuildName) onceBuildName.textContent = b.name;
    if (onceTag) onceTag.textContent = state.build === 'a' ? '세팅비만' : '제작비 별도';

    if (onceTotal) {
      var lowT = r.pkgFee + setupLow + b.low;
      var highT = r.pkgFee + setupHigh + b.high;
      onceTotal.textContent = lowT === highT ? man(lowT) + '만 원' : man(lowT) + '~' + man(highT) + '만 원';
    }

    /* 슬라이더 채움 */
    var spendRange = $('#spendRange'), dbRange = $('#dbRange');
    if (spendRange) spendRange.style.setProperty('--pct', ((r.spend - 100) / 900 * 100) + '%');
    if (dbRange) dbRange.style.setProperty('--pct', ((r.db - 3) / 27 * 100) + '%');
  }

  /* ---------------------------- 드로어 ---------------------------- */
  var scrim = $('#scrim');

  function openDrawer() {
    document.body.classList.add('drawer-open');
    if (scrim) scrim.removeAttribute('hidden');
    var btn = $('#menuBtn');
    if (btn) btn.setAttribute('aria-expanded', 'true');
  }

  function closeDrawer() {
    if (!document.body.classList.contains('drawer-open')) return;
    document.body.classList.remove('drawer-open');
    var btn = $('#menuBtn');
    if (btn) btn.setAttribute('aria-expanded', 'false');
    if (scrim) {
      window.setTimeout(function () {
        if (!document.body.classList.contains('drawer-open') && scrim) scrim.setAttribute('hidden', '');
      }, 240);
    }
  }

  /* ---------------------------- 이벤트 ---------------------------- */
  function bind() {
    $$('.nav-item, .chip, .path-card').forEach(function (b) {
      b.addEventListener('click', function () { setSection(b.getAttribute('data-target')); });
    });

    $$('[data-jump]').forEach(function (a) {
      a.addEventListener('click', function (ev) {
        ev.preventDefault();
        setSection(a.getAttribute('data-jump'));
      });
    });

    $$('[data-mode-btn]').forEach(function (b) {
      b.addEventListener('click', function () { setMode(b.getAttribute('data-mode-btn')); });
    });

    $$('[data-version-btn]').forEach(function (b) {
      b.addEventListener('click', function () { setVersion(b.getAttribute('data-version-btn')); });
    });

    $$('[data-build]').forEach(function (b) {
      b.addEventListener('click', function () { setBuild(b.getAttribute('data-build')); });
    });
    $$('[data-build-tab]').forEach(function (b) {
      b.addEventListener('click', function () { setBuild(b.getAttribute('data-build-tab')); });
    });

    $$('[data-pkg]').forEach(function (b) {
      b.addEventListener('click', function () { setPkg(b.getAttribute('data-pkg')); });
    });

    var spendRange = $('#spendRange');
    if (spendRange) {
      spendRange.addEventListener('input', function () {
        state.spend = Number(spendRange.value);
        render();
      });
    }
    var dbRange = $('#dbRange');
    if (dbRange) {
      dbRange.addEventListener('input', function () {
        state.db = Number(dbRange.value);
        render();
      });
    }

    var swap = $('#verSwapBtn');
    if (swap) {
      swap.addEventListener('click', function () {
        setVersion(state.version === 'basic' ? 'premium' : 'basic');
      });
    }

    var prevBtn = $('#prevBtn'), nextBtn = $('#nextBtn');
    if (prevBtn) prevBtn.addEventListener('click', function () {
      var i = sectionIndex(state.section);
      if (i > 0) setSection(SECTIONS[i - 1].key);
    });
    if (nextBtn) nextBtn.addEventListener('click', function () {
      var i = sectionIndex(state.section);
      if (i < SECTIONS.length - 1) setSection(SECTIONS[i + 1].key);
    });

    var menuBtn = $('#menuBtn');
    if (menuBtn) menuBtn.addEventListener('click', function () {
      if (document.body.classList.contains('drawer-open')) closeDrawer(); else openDrawer();
    });
    if (scrim) scrim.addEventListener('click', closeDrawer);

    document.addEventListener('keydown', function (ev) {
      var tag = (ev.target && ev.target.tagName) ? ev.target.tagName.toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || ev.metaKey || ev.ctrlKey || ev.altKey) return;

      if (ev.key === 'Escape') { closeDrawer(); return; }

      var i = sectionIndex(state.section);
      if (ev.key === 'ArrowRight') { if (i < SECTIONS.length - 1) { setSection(SECTIONS[i + 1].key); } }
      else if (ev.key === 'ArrowLeft') { if (i > 0) { setSection(SECTIONS[i - 1].key); } }
      else if (ev.key >= '1' && ev.key <= '6') {
        var idx = Number(ev.key) - 1;
        if (SECTIONS[idx]) setSection(SECTIONS[idx].key);
      }
    });

    var mq = window.matchMedia('(min-width: 761px)');
    var onChange = function (e) { if (e.matches) closeDrawer(); };
    if (mq.addEventListener) mq.addEventListener('change', onChange);
    else if (mq.addListener) mq.addListener(onChange);
  }

  function labelTables() {
    $$('.table-wrap table').forEach(function (t) {
      var heads = $$('thead th', t).map(function (h) { return h.textContent.trim(); });
      if (!heads.length) return;
      $$('tbody tr', t).forEach(function (tr) {
        $$('td', tr).forEach(function (td, i) {
          if (!td.getAttribute('data-label') && heads[i + 1]) {
            td.setAttribute('data-label', heads[i + 1]);
          }
        });
      });
    });
  }

  function init() {
    labelTables();
    bind();
    setMode('customer');
    setBuild('a');
    setVersion('basic');
    setSection('overview', { silent: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
