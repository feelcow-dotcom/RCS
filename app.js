/* ==========================================================================
   창업레이더 · Franchise DB Radar — 애플리케이션
   ========================================================================== */
(function () {
  'use strict';

  var R = window.RADAR;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  var state = {
    tab: 'overview',
    view: 'agency',
    brandId: R.BRANDS[0].id,
    period: 'week',
    channel: 'all',
    kw: { q: '', channel: 'all', sort: 'vcpl', dir: 'asc', selected: null },
    region: 'gyeonggi',
    crm: { q: '', grade: 'all', channel: 'all', page: 1, pageSize: 10 },
    sheet: { url: '', connected: false, lastSync: null, syncedRows: 0 }
  };

  /* ======================================================================
     유틸
     ====================================================================== */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function num(n) { return Number(n || 0).toLocaleString('ko-KR'); }
  function won(n) { return '₩' + num(Math.round(n || 0)); }
  function pct(v, d) { return (v * 100).toFixed(d == null ? 1 : d) + '%'; }
  function kpiMoney(n) {
    n = Math.round(n || 0);
    if (n >= 100000000) {
      var eok = n / 100000000;
      return { value: '₩' + (eok >= 10 ? eok.toFixed(1).replace(/\.0$/, '') : eok.toFixed(2).replace(/0$/, '').replace(/\.0$/, '')), unit: '억' };
    }
    if (n >= 10000) return { value: '₩' + num(Math.round(n / 10000)), unit: '만' };
    return { value: '₩' + num(n), unit: '' };
  }
  // 만원 단위 값을 사람이 읽는 형태로 (예: 4,907 → 4,907만원)
  function manUnit(v) {
    v = Math.round(v || 0);
    if (v >= 10000) {
      var eok = v / 10000;
      return (eok % 1 === 0 ? eok.toFixed(0) : eok.toFixed(1)) + '억원';
    }
    return num(v) + '만원';
  }
  function manwon(n) { return n >= 10000 ? (Math.round(n / 100) / 100).toFixed(n % 10000 === 0 ? 0 : 1) + '만원' : num(n) + '원'; }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function dTime(ts) { var d = new Date(ts); return pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
  function dMD(ts) { var d = new Date(ts); return pad2(d.getMonth() + 1) + '.' + pad2(d.getDate()); }
  function dFull(ts) { var d = new Date(ts); return d.getFullYear() + '.' + pad2(d.getMonth() + 1) + '.' + pad2(d.getDate()); }
  function dTimeFull(ts) { var d = new Date(ts); return dFull(ts) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
  function relTime(ts) {
    var diff = Date.now() - ts;
    if (diff < 60000) return '방금 전';
    if (diff < 3600000) return Math.floor(diff / 60000) + '분 전';
    if (diff < 86400000) return Math.floor(diff / 3600000) + '시간 전';
    var days = Math.floor(diff / 86400000);
    if (days === 1) return '어제';
    if (days < 7) return days + '일 전';
    return dMD(ts);
  }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  /* 팁 데이터 인코딩 */
  function tipData(head, rows) {
    return esc(JSON.stringify({ head: head, rows: rows }));
  }

  function brand() { return R.BRAND_BY_ID[state.brandId]; }
  function channelObj(id) { return R.CHANNEL_BY_ID[id]; }
  function periodLabel() { return R.PERIOD_BY_ID[state.period].label; }

  /* ======================================================================
     집계
     ====================================================================== */
  function leadsIn(period, channel) {
    var b = brand(), start = R.periodStart(period), ch = channel || state.channel;
    return b.leads.filter(function (l) {
      return l.ts >= start && (ch === 'all' || l.channel === ch);
    });
  }
  function isValid(l) { return l.grade === 'A' || l.grade === 'B'; }
  function budgetMid(l) { return R.BUDGET_BANDS[l.budget].mid; }   // 만원
  function avg(arr, f) { if (!arr.length) return 0; var s = 0; for (var i = 0; i < arr.length; i++) s += f(arr[i]); return s / arr.length; }

  function channelStats(period) {
    var b = brand(), traffic = b.traffic[period];
    var chans = state.channel === 'all' ? R.CHANNELS : [channelObj(state.channel)];
    var leads = leadsIn(period);
    var rows = chans.map(function (c) {
      var cl = leads.filter(function (l) { return l.channel === c.id; });
      var valid = cl.filter(isValid).length;
      var spend = traffic[c.id].spend, clicks = traffic[c.id].clicks;
      return {
        channel: c, db: cl.length, valid: valid, spend: spend, clicks: clicks,
        cpl: cl.length ? spend / cl.length : 0,
        vcpl: valid ? spend / valid : Infinity,
        cvr: clicks ? cl.length / clicks : 0,
        validRate: cl.length ? valid / cl.length : 0
      };
    });
    var tot = {
      db: rows.reduce(function (a, r) { return a + r.db; }, 0),
      valid: rows.reduce(function (a, r) { return a + r.valid; }, 0),
      spend: rows.reduce(function (a, r) { return a + r.spend; }, 0),
      clicks: rows.reduce(function (a, r) { return a + r.clicks; }, 0)
    };
    tot.cpl = tot.db ? tot.spend / tot.db : 0;
    tot.vcpl = tot.valid ? tot.spend / tot.valid : 0;
    tot.cvr = tot.clicks ? tot.db / tot.clicks : 0;
    tot.validRate = tot.db ? tot.valid / tot.db : 0;

    var priced = rows.filter(function (r) { return r.valid > 0; });
    var best = priced.slice().sort(function (a, b2) { return a.vcpl - b2.vcpl; })[0];
    var worst = priced.slice().sort(function (a, b2) { return b2.vcpl - a.vcpl; })[0];
    rows.forEach(function (r) {
      r.badge = null;
      if (r.db === 0) r.badge = 'none';
      else if (!r.valid) r.badge = 'check';
      else if (best && r.channel.id === best.channel.id && best.vcpl > 0) r.badge = 'best';
      else if (worst && r.channel.id === worst.channel.id && best && worst.vcpl > best.vcpl * 1.4) r.badge = 'cut';
    });
    return { rows: rows, total: tot, best: best, worst: worst };
  }

  function hourly(period) {
    var b = brand(), traffic = b.traffic[period];
    var chans = state.channel === 'all' ? R.CHANNELS : [channelObj(state.channel)];
    var rows = [];
    for (var h = 0; h < 24; h++) rows.push({ h: h, spend: 0, db: 0, valid: 0 });
    var totalW = R.SPEND_HOURS.reduce(function (a, b2) { return a + b2; }, 0);
    chans.forEach(function (c) {
      var sp = traffic[c.id].spend;
      for (var h2 = 0; h2 < 24; h2++) rows[h2].spend += sp * (R.SPEND_HOURS[h2] / totalW);
    });
    leadsIn(period).forEach(function (l) {
      var h3 = new Date(l.ts).getHours();
      rows[h3].db++;
      if (isValid(l)) rows[h3].valid++;
    });
    return rows;
  }

  function keywordRows(period) {
    var b = brand(), leads = leadsIn(period);
    var chans = state.channel === 'all' ? R.CHANNELS : [channelObj(state.channel)];
    var map = {};
    chans.forEach(function (c) {
      var cl = leads.filter(function (l) { return l.channel === c.id; });
      var planTotal = b.kwPlanTotal[c.id] || 1;
      var spend = b.traffic[period][c.id].spend;
      var clicks = b.traffic[period][c.id].clicks;
      var groups = {};
      cl.forEach(function (l) {
        if (!groups[l.keyword]) groups[l.keyword] = { keyword: l.keyword, channel: c, leads: [], cost: 0 };
        groups[l.keyword].leads.push(l);
        groups[l.keyword].cost = (b.kwPlan[c.id] || {})[l.keyword] || 1;
      });
      Object.keys(groups).forEach(function (k) {
        var g = groups[k];
        var db = g.leads.length, valid = g.leads.filter(isValid).length;
        var share = planTotal ? g.cost / planTotal : 0;
        var sp = spend * share, ck = Math.round(clicks * share);
        map[k + '|' + c.id] = {
          keyword: k, channel: c, db: db, valid: valid,
          spend: sp, clicks: ck,
          cpl: db ? sp / db : 0,
          vcpl: valid ? sp / valid : Infinity,
          validRate: db ? valid / db : 0,
          cvr: ck ? db / ck : 0
        };
      });
    });
    var rows = Object.keys(map).map(function (k) { return map[k]; });
    if (state.kw.channel !== 'all') rows = rows.filter(function (r) { return r.channel.id === state.kw.channel; });
    if (state.kw.q.trim()) {
      var q = state.kw.q.trim().toLowerCase();
      rows = rows.filter(function (r) { return r.keyword.toLowerCase().indexOf(q) >= 0; });
    }
    var key = state.kw.sort, dir = state.kw.dir === 'asc' ? 1 : -1;
    rows.sort(function (a, c) {
      var av = a[key], cv = c[key];
      if (typeof av === 'string') return av.localeCompare(cv) * dir;
      return (av - cv) * dir;
    });
    return rows;
  }

  function regionStats(period, channel) {
    var leads = leadsIn(period, channel);
    return R.REGIONS.map(function (rg) {
      var rl = leads.filter(function (l) { return l.region === rg.id; });
      var valid = rl.filter(isValid).length;
      var kw = {}, media = {}, ages = { '20': 0, '30': 0, '40': 0, '50': 0 }, gender = { M: 0, F: 0 };
      rl.forEach(function (l) {
        kw[l.keyword] = (kw[l.keyword] || 0) + 1;
        media[l.channel] = (media[l.channel] || 0) + 1;
        ages[l.age]++;
        gender[l.gender]++;
      });
      return {
        region: rg, leads: rl, db: rl.length, valid: valid,
        validRate: rl.length ? valid / rl.length : 0,
        avgBudget: avg(rl, budgetMid),            // 만원
        avgIncome: avg(rl, function (l) { return R.INCOME_BANDS[l.income].mid; }),
        deposit: modeIndex(rl, 'deposit'), rent: modeIndex(rl, 'rent'),
        typeNew: rl.length ? rl.filter(function (l) { return l.type === 'new'; }).length / rl.length : 0,
        ages: ages, gender: gender, media: media,
        topKeywords: Object.keys(kw).sort(function (a, b) { return kw[b] - kw[a]; }).slice(0, 4).map(function (k) { return { k: k, n: kw[k] }; }),
        depositMix: distribution(rl, 'deposit', R.DEPOSIT_BANDS.length),
        rentMix: distribution(rl, 'rent', R.RENT_BANDS.length),
        ageMix: distribution(rl, 'age', 4, function (l) { return ['20', '30', '40', '50'].indexOf(l.age); })
      };
    });
  }
  function modeIndex(arr, field) {
    if (!arr.length) return 0;
    var c = {};
    arr.forEach(function (l) { c[l[field]] = (c[l[field]] || 0) + 1; });
    var best = 0, bn = -1;
    Object.keys(c).forEach(function (k) { if (c[k] > bn) { bn = c[k]; best = +k; } });
    return best;
  }
  function distribution(arr, field, n, getter) {
    var out = [];
    for (var i = 0; i < n; i++) out.push(0);
    arr.forEach(function (l) {
      var ix = getter ? getter(l) : l[field];
      if (ix >= 0 && ix < n) out[ix]++;
    });
    return out;
  }

  function persona(period, channel) {
    var leads = leadsIn(period, channel);
    return {
      db: leads.length,
      gender: distribution(leads, 'gender', 2, function (l) { return l.gender === 'M' ? 0 : 1; }),
      age: distribution(leads, 'age', 4, function (l) { return ['20', '30', '40', '50'].indexOf(l.age); }),
      timing: distribution(leads, 'timing', 4, function (l) { return ['now', 'm13', 'm36', 'm6p'].indexOf(l.timing); }),
      budget: distribution(leads, 'budget', 4),
      region: distribution(leads, 'region', R.REGIONS.length, function (l) { return R.REGIONS.map(function (r) { return r.id; }).indexOf(l.region); })
    };
  }

  function contractsIn(period) {
    var start = R.periodStart(period), end = Date.now(), ch = state.channel;
    return brand().leads.filter(function (l) {
      return l.contractDate && l.contractDate >= start && l.contractDate <= end &&
        (ch === 'all' || l.channel === ch);
    });
  }

  function kpis(period) {
    var stats = channelStats(period);
    var leads = leadsIn(period);
    var total = stats.total;
    var contracts = contractsIn(period);
    var leadDaysArr = contracts.filter(function (l) { return l.leadDays; });
    var todayLeads = brand().leads.filter(function (l) { return l.ts >= R.TODAY0 && (state.channel === 'all' || l.channel === state.channel); });
    var elapsed = Date.now() - R.TODAY0;
    var yestSame = brand().leads.filter(function (l) {
      return l.ts >= R.YESTERDAY0 && l.ts <= R.YESTERDAY0 + elapsed && (state.channel === 'all' || l.channel === state.channel);
    });
    var todayPrev = yestSame.length;
    var avgBudget = avg(leads, budgetMid);
    return {
      spend: total.spend, db: total.db, valid: total.valid, cpl: total.cpl, vcpl: total.vcpl,
      aCount: leads.filter(function (l) { return l.grade === 'A'; }).length,
      clicks: total.clicks, cvr: total.cvr, validRate: total.validRate,
      avgBudget: avgBudget,
      today: todayLeads.length, todayPrevToday: todayPrev,
      contracts: contracts.length,
      contractRate: total.db ? contracts.length / total.db : 0,
      leadTime: leadDaysArr.length ? avg(leadDaysArr, function (l) { return l.leadDays; }) : 0,
      leadN: leadDaysArr.length
    };
  }

  /* 최근 14일 일별 시리즈 (스파크라인) */
  function dailySeries(period) {
    var b = brand(), out = [];
    var monthT = b.traffic.month;
    var monthCounts = {};
    R.CHANNELS.forEach(function (c) { monthCounts[c.id] = 0; });
    b.leads.forEach(function (l) { if (R.inPeriod(l.ts, 'month')) monthCounts[l.channel]++; });
    for (var i = 13; i >= 0; i--) {
      var start = R.TODAY0 - i * R.DAY, end = start + R.DAY;
      var ls = b.leads.filter(function (l) {
        return l.ts >= start && l.ts < Math.min(end, Date.now() + 1) && (state.channel === 'all' || l.channel === state.channel);
      });
      var byCh = {};
      ls.forEach(function (l) { byCh[l.channel] = (byCh[l.channel] || 0) + 1; });
      var spend = 0;
      R.CHANNELS.forEach(function (c) {
        if (state.channel !== 'all' && state.channel !== c.id) return;
        var mc = monthCounts[c.id] || 1;
        spend += monthT[c.id].spend * ((byCh[c.id] || 0) / mc);
      });
      out.push({
        ts: start, db: ls.length,
        valid: ls.filter(isValid).length,
        contracts: b.leads.filter(function (l) {
          return l.contractDate && l.contractDate >= start && l.contractDate < end &&
            (state.channel === 'all' || l.channel === state.channel);
        }).length,
        spend: spend
      });
    }
    return out;
  }

  function pipeline(period) {
    var leads = leadsIn(period);
    var called = leads.filter(function (l) { return l.firstCall; });
    var visited = leads.filter(function (l) { return ['visit', 'review', 'contract'].indexOf(l.status) >= 0; });
    var review = leads.filter(function (l) { return ['review', 'contract'].indexOf(l.status) >= 0; });
    var contracted = leads.filter(function (l) { return l.contractDate; });
    var callDays = called.length ? avg(called, function (l) { return (l.firstCall - l.ts) / R.DAY; }) : 0;
    var contractDays = contracted.length ? avg(contracted, function (l) { return l.leadDays || 0; }) : 0;
    return {
      db: leads.length,
      stages: [
        { id: 'db', label: '상담 DB', n: leads.length, days: null },
        { id: 'called', label: '1차 통화', n: called.length, days: callDays },
        { id: 'visit', label: '방문 상담', n: visited.length, days: 0 },
        { id: 'review', label: '계약 검토', n: review.length, days: 0 }
      ],
      contracted: contracted.length,
      contractDays: contractDays
    };
  }

  function leadTimeStats() {
    var start = R.periodStart(state.period), end = Date.now(), ch = state.channel;
    var ls = brand().leads.filter(function (l) {
      return l.contractDate && l.leadDays && l.contractDate >= start && l.contractDate <= end &&
        (ch === 'all' || l.channel === ch);
    });
    var days = ls.map(function (l) { return l.leadDays; }).sort(function (a, b) { return a - b; });
    var buckets = [0, 0, 0, 0, 0];
    days.forEach(function (d) {
      var i = d <= 7 ? 0 : d <= 14 ? 1 : d <= 21 ? 2 : d <= 30 ? 3 : 4;
      buckets[i]++;
    });
    return {
      n: days.length, buckets: buckets,
      avg: days.length ? days.reduce(function (a, b) { return a + b; }, 0) / days.length : 0,
      median: days.length ? days[Math.floor(days.length / 2)] : 0,
      max: days.length ? days[days.length - 1] : 0
    };
  }

  function leadTimeCard(lt) {
    var labels = ['0~7일', '8~14일', '15~21일', '22~30일', '30일+'];
    if (!lt.n) {
      return '<div class="empty"><div class="empty-ico">◷</div><div class="empty-title">계약 완료 표본이 없습니다</div><div class="empty-desc">상담 상태를 "계약 완료"로 바꾸면 즉시 반영됩니다.</div></div>';
    }
    var max = Math.max.apply(null, lt.buckets.concat([1]));
    var html = '<div class="lt-stats">' +
      '<div class="lt-stat"><em>평균</em><b>' + lt.avg.toFixed(1) + '<i>일</i></b></div>' +
      '<div class="lt-stat"><em>중앙값</em><b>' + lt.median + '<i>일</i></b></div>' +
      '<div class="lt-stat"><em>최장</em><b>' + lt.max + '<i>일</i></b></div>' +
      '</div><div class="lt-chart">';
    lt.buckets.forEach(function (v, i) {
      html += '<div class="lt-col" data-tip="' + tipData(labels[i], [['계약 완료', v + '건'], ['비중', lt.n ? Math.round(v / lt.n * 100) + '%' : '0%']]) + '">' +
        '<span class="lt-bar" style="height:' + Math.max(4, v / max * 100) + '%"><em>' + (v || '') + '</em></span>' +
        '<span class="lt-label">' + labels[i] + '</span></div>';
    });
    html += '</div>';
    return html;
  }

  function funnelData(period, keyword) {
    var b = brand();
    var chans = state.channel === 'all' ? R.CHANNELS : [channelObj(state.channel)];
    var totals = { clicks: 0, spend: 0 };
    var stageTotals = R.STAGES.map(function () { return 0; });
    chans.forEach(function (c) {
      var clicks = b.traffic[period][c.id].clicks;
      if (keyword) {
        var nr = keywordRows(period).filter(function (r) { return r.keyword === keyword && r.channel.id === c.id; })[0];
        if (!nr) return;
        clicks = nr.clicks;
      }
      totals.clicks += clicks;
      totals.spend += b.traffic[period][c.id].spend;
      var adj = R.STAGE_CHANNEL_ADJ[c.id] || [1, 1, 1, 1, 1];
      var cum = clicks;
      R.STAGES.forEach(function (s, i) {
        if (i > 0) cum = cum * Math.min(0.95, s.rate * adj[i]);
        stageTotals[i] += cum;
      });
    });
    var stages = R.STAGES.map(function (s, i) {
      return {
        stage: s, count: Math.round(stageTotals[i]),
        rate: stageTotals[0] ? stageTotals[i] / stageTotals[0] : 0,
        drop: i === 0 ? 0 : (stageTotals[i - 1] ? 1 - stageTotals[i] / stageTotals[i - 1] : 0)
      };
    });
    var worst = null;
    for (var i = 1; i < stages.length; i++) {
      if (!worst || stages[i].drop > worst.drop) worst = stages[i];
    }
    return { stages: stages, clicks: Math.round(totals.clicks), spend: totals.spend, worst: worst };
  }

  /* ======================================================================
     토스트
     ====================================================================== */
  var toastTimer = [];
  function toast(msg, kind) {
    var stack = $('#toastStack');
    var el = document.createElement('div');
    el.className = 'toast' + (kind ? ' ' + kind : '');
    el.innerHTML = (kind === 'warn'
      ? '<svg viewBox="0 0 20 20"><path d="M10 3.2l7 12.2H3L10 3.2z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M10 8v3.4M10 13.6v.1" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>'
      : '<svg viewBox="0 0 20 20"><path d="M4.5 10.5l3.4 3.4 7.6-8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>')
      + '<span>' + esc(msg) + '</span>';
    stack.appendChild(el);
    setTimeout(function () { el.classList.add('out'); setTimeout(function () { el.remove(); }, 220); }, 2600);
  }

  /* ======================================================================
     스파크라인
     ====================================================================== */
  function sparkline(values, color, height) {
    height = height || 30;
    if (!values.length) return '';
    var w = 200, min = Math.min.apply(null, values), max = Math.max.apply(null, values);
    var span = max - min || 1;
    var pts = values.map(function (v, i) {
      var x = (i / Math.max(1, values.length - 1)) * w;
      var y = height - 3 - ((v - min) / span) * (height - 8);
      return [x, y];
    });
    var d = pts.map(function (p, i) { return (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join(' ');
    var area = d + ' L' + w + ' ' + height + ' L0 ' + height + ' Z';
    var id = 'sg' + Math.random().toString(36).slice(2, 8);
    return '<svg viewBox="0 0 ' + w + ' ' + height + '" preserveAspectRatio="none" aria-hidden="true">' +
      '<defs><linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0%" stop-color="' + color + '" stop-opacity=".22"/>' +
      '<stop offset="100%" stop-color="' + color + '" stop-opacity="0"/></linearGradient></defs>' +
      '<path d="' + area + '" fill="url(#' + id + ')"/>' +
      '<path d="' + d + '" fill="none" stroke="' + color + '" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>' +
      '</svg>';
  }

  function sparkBars(values, color, height) {
    height = height || 30;
    if (!values.length) return '';
    var w = 200, max = Math.max.apply(null, values.concat([1]));
    var bw = w / values.length;
    var bars = values.map(function (v, i) {
      var h = Math.max(2, (v / max) * (height - 4));
      var x = i * bw + bw * 0.18, wid = bw * 0.64;
      return '<rect x="' + x.toFixed(1) + '" y="' + (height - h).toFixed(1) + '" width="' + wid.toFixed(1) +
        '" height="' + h.toFixed(1) + '" rx="1.6" fill="' + color + '" opacity="' + (i === values.length - 1 ? 1 : 0.42) + '"/>';
    }).join('');
    return '<svg viewBox="0 0 ' + w + ' ' + height + '" preserveAspectRatio="none" aria-hidden="true">' + bars + '</svg>';
  }

  /* ======================================================================
     헤더 · 필터
     ====================================================================== */
  function renderChrome() {
    var b = brand();
    var counts = {
      overview: null,
      keywords: keywordRows(state.period).length + '개',
      map: regionStats(state.period).filter(function (r) { return r.db > 0; }).length + '권역',
      crm: num(leadsIn(state.period, 'all').length) + '건'
    };
    $$('[data-nav-badge]').forEach(function (el) {
      var v = counts[el.dataset.navBadge];
      el.textContent = v || '';
    });

    var titles = {
      overview: ['실시간 대시보드', '브랜드별 창업 DB 성과'],
      keywords: ['키워드 · 이탈 추적', '키워드 유입과 랜딩 이탈'],
      map: ['CEO 인사이트 맵', '예비 창업자 자금 · 지역'],
      crm: ['상담 DB · 엑셀 연동', '상담 DB 파이프라인']
    };
    $('#pageEyebrow').textContent = titles[state.tab][0];
    $('#pageTitle').textContent = titles[state.tab][1];
    $('#pageSubtitle').textContent = b.name + ' · ' + periodLabel() + ' · ' +
      (state.channel === 'all' ? '전체 유입채널' : channelObj(state.channel).name) +
      ' · ' + (isCeo() ? '대표님 뷰' : '에이전시 뷰') + ' · 기준 ' + dTime(Date.now());
    $('#asOf').textContent = '기준 ' + dTime(Date.now()) + ' · 5분 자동 갱신';
    document.body.classList.toggle('view-ceo', state.view === 'ceo');
    $$('#viewToggle .vt').forEach(function (b) {
      b.classList.toggle('is-active', b.dataset.view === state.view);
      b.setAttribute('aria-pressed', b.dataset.view === state.view ? 'true' : 'false');
    });
    $('#brandMeta').innerHTML = esc(b.category) + '<br>' + esc(b.ticket) +
      (isCeo() ? '' : ' · 목표 유효 CPL ' + won(b.cplTarget));

    // 채널 칩
    var stats = channelStats(state.period);
    var chips = ['<button class="chip' + (state.channel === 'all' ? ' is-active' : '') + '" data-channel="all">' +
      '<span class="dot" style="background:#8A94A6"></span>전체<span class="chip-num">' + num(stats.total.db) + '</span></button>'];
    stats.rows.forEach(function (r) {
      chips.push('<button class="chip' + (state.channel === r.channel.id ? ' is-active' : '') + '" data-channel="' + r.channel.id + '">' +
        '<span class="dot" style="background:' + r.channel.color + '"></span>' + esc(r.channel.short) +
        '<span class="chip-num">' + num(r.db) + '</span></button>');
    });
    $('#channelChips').innerHTML = chips.join('');
  }

  /* ======================================================================
     개요 탭
     ====================================================================== */
  /* ======================================================================
     AI 전략 진단
     ====================================================================== */
  function diagnosis(period) {
    var rows = keywordRows(period);
    var valid = leadsIn(period).filter(isValid);
    var vTotal = valid.length || 1;
    var run = { new: 0, change: 0, side: 0 }, act = { new: 0, change: 0, side: 0 };
    var totalSpend = 0;
    var kwByIntent = { new: [], change: [], side: [] };
    rows.forEach(function (r) {
      var id = R.intentOf(r.keyword);
      run[id] += r.spend; totalSpend += r.spend;
      kwByIntent[id].push({ k: r.keyword, spend: r.spend, valid: r.valid });
    });
    valid.forEach(function (l) { act[R.intentOf(l.keyword)]++; });

    var runShare = {}, actShare = {};
    R.INTENTS.forEach(function (it) {
      runShare[it.id] = totalSpend ? run[it.id] / totalSpend : 0;
      actShare[it.id] = act[it.id] / vTotal;
    });
    var byGap = R.INTENTS.slice().sort(function (a, b) {
      return (actShare[b.id] - runShare[b.id]) - (actShare[a.id] - runShare[a.id]);
    });
    var best = byGap[0], over = byGap[byGap.length - 1];

    var bc = [0, 0, 0, 0];
    valid.forEach(function (l) { bc[l.budget]++; });
    var bTop = bc.indexOf(Math.max.apply(null, bc));
    var budgetShare = bc.map(function (n) { return n / vTotal; });

    var stats = channelStats(period);
    var socialSpend = stats.rows.filter(function (r) { return r.channel.id === 'meta' || r.channel.id === 'danggeun'; })
      .reduce(function (a, r) { return a + r.spend; }, 0);
    var socialSpendShare = stats.total.spend ? socialSpend / stats.total.spend : 0;
    var socialValid = valid.filter(function (l) { return l.channel === 'meta' || l.channel === 'danggeun'; }).length / vTotal;

    // 가장 효율 높은 3시간 연속 구간
    var hrs = hourly(period);
    var totalValid = hrs.reduce(function (a, r) { return a + r.valid; }, 0) || 1;
    var totalSp = hrs.reduce(function (a, r) { return a + r.spend; }, 0) || 1;
    var bestWin = null;
    for (var i = 0; i < 22; i++) {
      var v = hrs[i].valid + hrs[i + 1].valid + hrs[i + 2].valid;
      var s2 = hrs[i].spend + hrs[i + 1].spend + hrs[i + 2].spend;
      var score = v / totalValid - s2 / totalSp;
      if (i >= 8 && (!bestWin || score > bestWin.score)) bestWin = { from: i, to: i + 2, score: score, v: v / totalValid, s: s2 / totalSp };
    }
    if (!bestWin) bestWin = { from: 20, to: 22, v: 0, s: 0 };

    var gapPp = Math.round((actShare[best.id] - runShare[best.id]) * 100);
    var overPp = Math.round((runShare[over.id] - actShare[over.id]) * 100);
    var moveAmount = Math.round(Math.max(0, (actShare[best.id] - runShare[best.id])) * totalSpend);

    var topKw = kwByIntent[best.id].slice().sort(function (a, b) { return b.valid - a.valid || b.spend - a.spend; })
      .slice(0, 3).map(function (x) { return x.k; });

    var rx = [];
    rx.push({
      tag: '키워드 재매핑',
      title: '“' + best.label + '” 키워드로 예산 재배분',
      detail: (topKw.length ? '“' + topKw.join('”, “') + '” 등 ' : '') +
        '운영 비중 ' + Math.round(runShare[best.id] * 100) + '% → 실제 유효 DB ' + Math.round(actShare[best.id] * 100) + '%. ' +
        '예산 ' + Math.max(1, Math.round((actShare[best.id] - runShare[best.id]) * 100)) + '%p(' + won(moveAmount) + ')를 ' +
        R.BUDGET_BANDS[bTop].label + ' 메시지와 함께 이동 권장',
      effect: '유효 DB +' + Math.max(4, Math.round(gapPp * 0.45)) + '% 추정'
    });

    if (socialValid - socialSpendShare > 0.02) {
      rx.push({
        tag: '소재',
        title: '메타·당근 숏폼 소재 비중 확대',
        detail: '메타·당근 유효 DB ' + Math.round(socialValid * 100) + '% (예산 비중 ' + Math.round(socialSpendShare * 100) + '%). ' +
          '릴스·쇼츠 15초 소재로 업종변경 사례를 전면에 세우고, 폼 대신 DM 상담 유도',
        effect: '유효 CPL -8% 추정'
      });
    } else {
      rx.push({
        tag: '소재',
        title: '블로그·홈페이지 콘텐츠 강화',
        detail: '블로그·홈페이지 유효 DB ' + Math.round((1 - socialValid) * 100) + '% (예산 비중 ' + Math.round((1 - socialSpendShare) * 100) + '%) — 비용 대비 유효 DB가 더 많이 나옵니다. ' +
          '“' + R.BUDGET_BANDS[bTop].label + ' 창업 비용” 롱테일 원고를 주 2회 발행하고, 업종변경 인터뷰 형식으로 구성',
        effect: '유효 CPL -6% 추정'
      });
    }

    rx.push({
      tag: '입찰 시간',
      title: (bestWin.from < 12 ? '오전 ' : '밤 ') + bestWin.from + '~' + (bestWin.to + 1) + '시 입찰 집중',
      detail: bestWin.from + '~' + (bestWin.to + 1) + '시 유효 DB ' + Math.round(bestWin.v * 100) + '%인데 비용은 ' +
        Math.round(bestWin.s * 100) + '%뿐입니다. 해당 시간대 입찰가 +20%, 비효율 시간대 -10%',
      effect: '유효 CPL -6% 추정'
    });

    var topSpendKw = (rows.slice().sort(function (a, b2) { return b2.spend - a.spend; })[0] || {}).keyword || '—';
    var topValidKw = (rows.slice().sort(function (a, b2) { return b2.valid - a.valid; })[0] || {}).keyword || '—';

    return {
      runShare: runShare, actShare: actShare, best: best, over: over,
      topSpendKw: topSpendKw, topValidKw: topValidKw,
      gapPp: gapPp, overPp: overPp, budgetTop: bTop, budgetShare: budgetShare,
      socialValid: socialValid, socialSpendShare: socialSpendShare,
      win: bestWin, rx: rx, validN: valid.length,
      totalSpend: totalSpend, b: brand(), bTop: bTop
    };
  }

  function diagnosisCard(dx, variant) {
    var b = brand();
    var headline = '광고비의 <strong>' + Math.round(dx.runShare[dx.over.id] * 100) + '%</strong>는 “' + dx.over.label +
      '” 키워드에 실리고 있지만, 실제 유효 DB의 <strong>' + Math.round(dx.actShare[dx.best.id] * 100) + '%</strong>는 “' +
      dx.best.label + '” 문의입니다.';

    var rows = R.INTENTS.map(function (it) {
      var runP = dx.runShare[it.id], actP = dx.actShare[it.id];
      var delta = actP - runP;
      var dcls = Math.abs(delta) < 0.02 ? 'flat' : (delta > 0 ? 'up' : 'down');
      return '<div class="gap-row">' +
        '<span class="gap-label"><i style="background:' + it.color + '"></i>' + it.label + '</span>' +
        '<div class="gap-bars">' +
        '<div class="gb"><b class="gb-tag">운영</b><span class="gb-track"><i style="width:' + (runP * 100).toFixed(1) + '%;background:' + it.color + '"></i></span><em>' + Math.round(runP * 100) + '%</em></div>' +
        '<div class="gb"><b class="gb-tag">실제</b><span class="gb-track"><i style="width:' + (actP * 100).toFixed(1) + '%;background:' + it.color + '"></i></span><em>' + Math.round(actP * 100) + '%</em></div>' +
        '</div>' +
        '<span class="gap-delta ' + dcls + '">' + (delta > 0 ? '+' : '') + Math.round(delta * 100) + '%p</span>' +
        '</div>';
    }).join('');

    var overLabel = dx.over.label;
    var uniform = '광고비 배분과 실제 상담 수요가 “' + dx.best.label + '” 축에서 ' + Math.max(1, dx.gapPp) + '%p 어긋나 있습니다. ' +
      '창업비용은 ' + R.BUDGET_BANDS[dx.budgetTop].label + ' 구간이 유효 DB의 ' + Math.round(dx.budgetShare[dx.budgetTop] * 100) + '%로 가장 두껍습니다. ' +
      '아래 3가지를 이번 주에 반영하세요.';

    return '<section class="card ai-card">' +
      '<div class="ai-top">' +
      '<span class="ai-chip">AI 진단</span>' +
      '<div class="ai-head"><h3>AI 전략 진단 &amp; 매핑 처방</h3>' +
      '<p>운영 중인 키워드·매체 배분과 실제 유효 DB를 대조했습니다 · ' + periodLabel() + ' 기준</p></div>' +
      '<span class="ai-sample">유효 DB 표본 ' + num(dx.validN) + '건 · 예산 ' + won(dx.totalSpend) + '</span>' +
      '</div>' +
      '<div class="ai-body">' +
      '<p class="ai-lead">' + headline + '</p>' +
      '<p class="ai-sub">' + esc(uniform) + '</p>' +
      '<div class="ai-grid">' +
      '<div class="gap-card"><div class="gap-hd"><span>수요 유형 비교</span><span>광고비 배분 → 실제 유효 DB</span></div>' + rows +
      '<div class="gap-note">창업비용 <b>' + esc(R.BUDGET_BANDS[dx.budgetTop].label) + '</b> 구간이 유효 DB의 <b>' +
      Math.round(dx.budgetShare[dx.budgetTop] * 100) + '%</b> · ' + esc(b.ticket) + ' 기준으로는 ' +
      (dx.budgetTop <= 1 ? '예산 부담이 큰 구간' : '적합 구간') + '</div>' +
      '<div class="kw-top"><div class="kw-top-row"><em>예산 1위</em><b>' + esc(dx.topSpendKw) + '</b></div>' +
      '<div class="kw-top-row"><em>유효 DB 1위</em><b>' + esc(dx.topValidKw) + '</b></div></div></div>' +
      '<div class="rx-card">' + dx.rx.map(function (r, i) {
        return '<div class="rx-item"><span class="rx-num">0' + (i + 1) + '</span>' +
          '<div class="rx-body"><div class="rx-tag">' + esc(r.tag) + '</div><b>' + esc(r.title) + '</b>' +
          '<p>' + esc(r.detail) + '</p></div>' +
          '<span class="rx-effect">' + esc(r.effect) + '</span></div>';
      }).join('') + '</div>' +
      '</div>' +
      '<p class="ai-foot">진단은 유효 DB(A·B등급)와 기간 내 광고비 배분만 사용합니다 · 처방 효과는 과거 유사 구간 대비 추정치입니다</p>' +
      '</div></section>';
  }

  /* ======================================================================
     랜딩 1~100 구간 스크롤 맵
     ====================================================================== */
  function scrollData(period, keyword) {
    var b = brand();
    var chans = state.channel === 'all' ? R.CHANNELS : [channelObj(state.channel)];
    var weights = [];
    var totalW = 0;
    chans.forEach(function (c) {
      var clicks = b.traffic[period][c.id].clicks;
      if (keyword) {
        var nr = keywordRows(period).filter(function (r) { return r.keyword === keyword && r.channel.id === c.id; })[0];
        clicks = nr ? nr.clicks : 0;
      }
      weights.push({ c: c, clicks: clicks });
      totalW += clicks;
    });
    totalW = totalW || 1;
    var reach = [], dwell = [];
    R.SCROLL_BLOCKS.forEach(function (blk, i) {
      var r = 0, d = 0;
      weights.forEach(function (w) {
        var adj = (R.SCROLL_CHANNEL_ADJ[w.c.id] || {});
        var f = i === 0 ? 1 : (adj[i + 1] || 1);
        r += blk.reach * f * (w.clicks / totalW);
        d += blk.dwell * (adj.dwell || 1) * (w.clicks / totalW);
      });
      reach.push(Math.min(1, r));
      dwell.push(d);
    });
    var rows = R.SCROLL_BLOCKS.map(function (blk, i) {
      return {
        block: blk, reach: reach[i], dwell: dwell[i],
        exit: i === 0 ? 0 : Math.max(0, reach[i - 1] - reach[i]),
        drop: i === 0 ? 0 : (reach[i - 1] ? 1 - reach[i] / reach[i - 1] : 0)
      };
    });
    // 처방: 도달률 낮은데 체류 긴 블록 → 위로 이동
    var deep = rows.slice(3, 9).filter(function (r) { return r.reach < 0.5; })
      .sort(function (a, b2) { return b2.dwell - a.dwell; })[0];
    var worstDrop = rows.slice(1).sort(function (a, b2) { return b2.exit - a.exit; })[0];
    var rx = [];
    if (deep) {
      var targetReach = rows[2].reach;
      var gain = Math.min(26, Math.round((targetReach - deep.reach) * 55));
      rx.push({
        title: '“' + deep.block.name + '”를 21~30 구간(상단 15%)으로 이동',
        detail: deep.block.range + ' ' + deep.block.name + ' 체류 ' + Math.round(deep.dwell) + '초(상위)인데 도달률은 ' +
          Math.round(deep.reach * 100) + '%에 그칩니다. 메뉴·제품 앞으로 끌어올리면 누적 도달 ' + Math.round(targetReach * 100) + '%까지 오르고, 노출 약 +' + gain + '%p·이탈 ' + Math.round(gain * 0.7) + '%p 개선이 기대됩니다',
        effect: '상담 전환 +' + Math.max(3, Math.round(gain * 0.35)) + '%p 추정'
      });
    }
    if (worstDrop) {
      rx.push({
        title: worstDrop.block.range + ' ' + worstDrop.block.name + ' 이탈 ' + Math.round(worstDrop.exit * 100) + '%p',
        detail: '직전 구간 대비 ' + Math.round(worstDrop.drop * 100) + '%가 이탈합니다. 해당 구간 첫 화면에 요약 카드 1개(비용·수익·지역)를 넣고 스크롤 유도 문구를 배치하세요',
        effect: '이탈 -' + Math.round(worstDrop.exit * 100 * 0.35) + '%p 추정'
      });
    }
    rx.push({
      title: '91~100 상담 폼 도달률 ' + Math.round(rows[9].reach * 100) + '%',
      detail: '폼까지 온 사용자의 체류는 ' + Math.round(rows[9].dwell) + '초로 가장 길지만 도달률이 낮습니다. 41~50 창업비용 하단에 축약 폼(이름·연락처)을 먼저 배치하는 2단 폼을 권장합니다',
      effect: '상담 신청 +' + Math.max(2, Math.round(rows[9].reach * 100 * 0.18)) + '% 추정'
    });
    return { rows: rows, rx: rx, clicks: Math.round(totalW), conv: rows[9].reach };
  }

  function scrollMapCard(period, keyword) {
    var d = scrollData(period, keyword);
    var maxDwell = Math.max.apply(null, d.rows.map(function (r) { return r.dwell; })) || 1;
    var rowsHtml = d.rows.map(function (r) {
      var t = r.reach;
      var bg = 'rgba(44,91,255,' + (0.04 + t * 0.13).toFixed(3) + ')';
      var isHot = r.dwell >= maxDwell * 0.9 && r.reach < 0.55;
      return '<div class="sm-row' + (isHot ? ' is-hot' : '') + '" style="background:' + bg + '" data-tip="' +
        tipData(r.block.range + ' ' + r.block.name, [
          ['도달률', pct(r.reach)],
          ['평균 체류', Math.round(r.dwell) + '초'],
          ['구간 이탈', r.exit ? pct(r.exit) : '—'],
          ['누적 인원', num(Math.round(d.clicks * r.reach)) + '명']
        ]) + '">' +
        '<span class="sm-range">' + r.block.range + '</span>' +
        '<span class="sm-name">' + r.block.name + (isHot ? '<i class="sm-hot">기회</i>' : '') + '</span>' +
        '<span class="sm-bar"><i style="width:' + (r.reach * 100).toFixed(1) + '%"></i></span>' +
        '<span class="sm-reach">' + Math.round(r.reach * 100) + '%</span>' +
        '<span class="sm-dwell">' + Math.round(r.dwell) + '초</span>' +
        '</div>';
    }).join('');

    return '<section class="card"><div class="card-hd"><div><h3 class="card-title">랜딩 1~100 구간 체류 · 이탈 맵</h3>' +
      '<p class="card-desc">클릭 ' + num(d.clicks) + '회 · 상담 폼 도달 ' + pct(d.conv) + ' · 막대 = 스크롤 도달률</p></div>' +
      '<div class="card-actions"><span class="pill">10개 블록</span></div></div>' +
      '<div class="card-body">' +
      '<div class="sm-head"><span>구간</span><span>섹션</span><span>도달률</span><span>도달</span><span>체류</span></div>' +
      '<div class="scrollmap">' + rowsHtml + '</div>' +
      '<div class="sm-rx"><div class="sm-rx-hd">배치 최적화 처방</div>' +
      d.rx.map(function (r) {
        return '<div class="sm-rx-item"><b>' + esc(r.title) + '</b><p>' + esc(r.detail) + '</p>' +
          '<span class="rx-effect">' + esc(r.effect) + '</span></div>';
      }).join('') +
      '</div></div></section>';
  }

  function isCeo() { return state.view === 'ceo'; }

  function renderOverview() {
    var b = brand();
    var k = kpis(state.period);
    var stats = channelStats(state.period);
    var series = dailySeries(state.period);
    var p = persona(state.period);
    var target = targetSummary(p);
    var pipe = pipeline(state.period);
    var lt = leadTimeStats();
    var dx = diagnosis(state.period);
    var html = '';

    /* KPI */
    html += '<div class="kpi-grid">';
    if (isCeo()) {
      html += kpiCard('db', '총 유입 DB', num(k.db), '건',
        '유효 DB <b>' + num(k.valid) + '건</b> · 유효율 ' + pct(k.validRate),
        sparkline(series.map(function (s) { return s.db; }), '#0E9F8E'), '#0E9F8E', '#E4F6F3', 'db');
      html += kpiCard('today', '오늘 유입 DB', num(k.today), '건',
        '어제 동시간 ' + num(k.todayPrevToday) + '건 · ' + deltaHtml(k.todayPrevToday ? (k.today - k.todayPrevToday) / k.todayPrevToday : 0, true),
        sparkline(series.slice(-7).map(function (s) { return s.db; }), '#7A5AF8'), '#7A5AF8', '#F1EDFF', 'today');
      html += kpiCard('valid', '유효 상담 DB', num(k.valid), '건',
        '유효율 ' + pct(k.validRate) + ' · A등급 ' + num(k.aCount) + '건',
        sparkline(series.map(function (s) { return s.valid; }), '#2C5BFF'), '#2C5BFF', '#EDF1FF', 'db');
      html += kpiCard('contract', '계약 성사율', pct(k.contractRate), '',
        '계약 <b>' + num(k.contracts) + '건</b> · 기간 내 유입 DB 기준',
        sparkBars(series.map(function (s) { return s.contracts; }), '#0B9E6E'), '#0B9E6E', '#E6F7F1', 'contract');
      html += kpiCard('leadtime', '평균 리드타임', k.leadTime ? k.leadTime.toFixed(1) : '—', k.leadTime ? '일' : '',
        '첫 통화 → 계약 완료 · 표본 ' + k.leadN + '건',
        sparkBars(series.map(function (s) { return s.contracts; }), '#7A5AF8'), '#7A5AF8', '#F1EDFF', 'clock');
    } else {
      var spendK = kpiMoney(k.spend);
      html += kpiCard('spend', '총 광고·콘텐츠 소진액', spendK.value, spendK.unit,
        '일 평균 ' + won(k.spend / (R.PERIOD_BY_ID[state.period].days)) + '<br>DB 1건당 ' + won(k.cpl),
        sparkline(series.map(function (s) { return s.spend; }), '#2C5BFF'), '#2C5BFF', '#EDF1FF', 'coin');
      html += kpiCard('db', '총 유입 DB', num(k.db), '건',
        '유효 DB <b>' + num(k.valid) + '건</b> · 유효율 ' + pct(k.validRate),
        sparkline(series.map(function (s) { return s.db; }), '#0E9F8E'), '#0E9F8E', '#E4F6F3', 'db');
      html += kpiCard('today', '오늘 유입 DB', num(k.today), '건',
        '어제 동시간 ' + num(k.todayPrevToday) + '건 · ' + deltaHtml(k.todayPrevToday ? (k.today - k.todayPrevToday) / k.todayPrevToday : 0, true),
        sparkline(series.slice(-7).map(function (s) { return s.db; }), '#7A5AF8'), '#7A5AF8', '#F1EDFF', 'today');
      html += kpiCard('vcpl', '유효 DB 단가 (CPL)', won(k.vcpl), '',
        '목표 ' + won(b.cplTarget) + ' 대비 ' + deltaHtml(b.cplTarget ? (k.vcpl - b.cplTarget) / b.cplTarget : 0, false, true),
        sparkline(series.map(function (s) { return s.valid ? s.spend / s.valid : 0; }), '#B54708'), '#B54708', '#FEF6E6', 'cpl');
      html += kpiCard('contract', '계약 성사율', pct(k.contractRate), '',
        '계약 <b>' + num(k.contracts) + '건</b> · 평균 리드타임 ' + (k.leadTime ? k.leadTime.toFixed(1) + '일' : '—'),
        sparkBars(series.map(function (s) { return s.contracts; }), '#0B9E6E'), '#0B9E6E', '#E6F7F1', 'contract');
    }
    html += '</div>';

    /* AI 진단 */
    html += diagnosisCard(dx, 'full');

    /* 타겟 요약 */
    html += '<div class="insight target-banner">' +
      '<span class="insight-ico"><svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="6.6" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="10" cy="10" r="2.4" fill="currentColor"/><path d="M10 1.6v2.2M10 16.2v2.2M1.6 10h2.2M16.2 10h2.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg></span>' +
      '<div class="insight-text">' +
      '<span class="insight-tag">핵심 문의 타겟</span>' + target.html +
      '<div class="target-metrics">' +
      target.metrics.map(function (m) {
        return '<span class="tm"><em>' + esc(m.label) + '</em><b>' + esc(m.value) + '</b>' + (m.sub ? '<i>' + esc(m.sub) + '</i>' : '') + '</span>';
      }).join('') +
      '</div></div></div>';

    /* 문의자 프로필 */
    html += '<div class="grid grid-4">';
    html += '<section class="card"><div class="card-hd"><div><h3 class="card-title">성별 분포</h3>' +
      '<p class="card-desc">' + num(p.db) + '건 기준</p></div></div><div class="card-body">' +
      genderCard(p) + '</div></section>';
    html += '<section class="card"><div class="card-hd"><div><h3 class="card-title">연령대 분포</h3>' +
      '<p class="card-desc">주요 문의층 ' + esc(target.ageLabel) + '</p></div></div><div class="card-body">' +
      distBlock(R.AGES.map(function (a) { return a.label; }), p.age, '#2C5BFF') + '</div></section>';
    html += '<section class="card"><div class="card-hd"><div><h3 class="card-title">창업비용 구간</h3>' +
      '<p class="card-desc">희망 예산 ' + esc(target.budgetLabel) + '</p></div></div><div class="card-body">' +
      distBlock(R.BUDGET_BANDS.map(function (b2) { return b2.label; }), p.budget, '#0E9F8E') + '</div></section>';
    html += '<section class="card"><div class="card-hd"><div><h3 class="card-title">희망 창업 시기</h3>' +
      '<p class="card-desc">즉시 창업 의향 ' + pct(p.db ? p.timing[0] / p.db : 0) + '</p></div></div><div class="card-body">' +
      distBlock(R.TIMING.map(function (t) { return t.label; }), p.timing, '#7A5AF8') + '</div></section>';
    html += '</div>';

    /* 채널 효율 */
    html += '<section class="card"><div class="card-hd"><div><h3 class="card-title">유입채널 효율 비교</h3>' +
      '<p class="card-desc">' + (isCeo()
        ? '유입채널별 상담 DB와 계약 성과'
        : '유효 DB 단가가 낮은 순 · 배지는 실시간 판정 · 홈페이지·블로그는 콘텐츠·SEO 운영비를 비용으로 계산합니다') + '</p></div>' +
      '<div class="card-actions"><span class="pill">' + periodLabel() + '</span>' +
      (isCeo() ? '' : '<span class="pill">유효 CPL = 비용 ÷ 유효 DB(A·B)</span>') + '</div></div>' +
      '<div class="card-body tight">' + (isCeo() ? channelTableCeo(stats) : channelTable(stats)) + '</div></section>';

    /* 시간대 (에이전시 전용) */
    if (!isCeo()) {
      html += '<section class="card"><div class="card-hd"><div><h3 class="card-title">시간대별 광고비 · 유효 DB 집중도</h3>' +
        '<p class="card-desc">막대 = 시간대 소진 비용, 선 = 유효 DB · 오후 업무시간에 비용이, 20~23시에 상담이 몰립니다</p></div>' +
        '<div class="card-actions legend"><span class="legend-item"><span class="legend-swatch" style="background:#C9D6FB"></span>소진 비용</span>' +
        '<span class="legend-item"><span class="legend-line" style="background:#0E9F8E"></span>유효 DB</span></div></div>' +
        '<div class="card-body">' + hourlyChart(hourly(state.period)) + '</div></section>';
    }

    /* 파이프라인 + 리드타임 */
    html += '<div class="grid grid-2">';
    html += '<section class="card"><div class="card-hd"><div><h3 class="card-title">상담 파이프라인</h3>' +
      '<p class="card-desc">' + periodLabel() + ' 유입 DB가 어디까지 진행됐는지 · 괄호는 직전 단계 대비 전환율</p></div></div>' +
      '<div class="card-body">' + pipelineView(pipe) + '</div>' +
      '<div class="card-foot"><span>기간 내 계약 완료 <b style="color:#0B9E6E">' + num(k.contracts) + '건</b></span>' +
      '<span>평균 리드타임 <b style="color:#101828">' + (k.leadTime ? k.leadTime.toFixed(1) + '일' : '—') + '</b> (첫 통화 → 계약)</span></div></section>';

    html += '<section class="card"><div class="card-hd"><div><h3 class="card-title">첫 통화 → 계약 리드타임</h3>' +
      '<p class="card-desc">계약 완료 건의 소요 기간 분포 · 표본 ' + lt.n + '건</p></div></div>' +
      '<div class="card-body">' + leadTimeCard(lt) + '</div></section>';
    html += '</div>';

    return html;
  }

  function kpiCard(key, label, value, unit, sub, spark, color, tint, icon) {
    var icons = {
      coin: '<path d="M10 3.6c3.5 0 6.4 1.3 6.4 2.9S13.5 9.4 10 9.4 3.6 8.1 3.6 6.5 6.5 3.6 10 3.6z" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M3.6 6.5v6.9c0 1.6 2.9 2.9 6.4 2.9s6.4-1.3 6.4-2.9V6.5" fill="none" stroke="currentColor" stroke-width="1.5"/>',
      db: '<ellipse cx="10" cy="5.4" rx="5.6" ry="2.4" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M4.4 5.4v9.2c0 1.3 2.5 2.4 5.6 2.4s5.6-1.1 5.6-2.4V5.4" fill="none" stroke="currentColor" stroke-width="1.5"/>',
      today: '<rect x="3.4" y="4.6" width="13.2" height="12" rx="2.2" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M3.4 8.4h13.2M7 3.2v2.6M13 3.2v2.6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
      cpl: '<path d="M4 15.6l4.4-4.6 3 2.8L16 7.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M12.2 7.6H16v3.8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
      contract: '<path d="M5.2 3.4h6.2l3.4 3.4v9.8H5.2z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M7.6 10.4l1.7 1.7 3.1-3.4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
      clock: '<circle cx="10" cy="10" r="6.6" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M10 6.2V10l2.6 1.8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>'
    };
    return '<article class="kpi" style="--kpi-accent:' + color + ';--kpi-tint:' + tint + '" data-kpi="' + key + '">' +
      '<div class="kpi-top"><span class="kpi-label">' + esc(label) + '</span>' +
      '<span class="kpi-ico"><svg viewBox="0 0 20 20">' + (icons[icon] || icons.coin) + '</svg></span></div>' +
      '<div class="kpi-value num">' + value + (unit ? '<span class="unit">' + unit + '</span>' : '') + '</div>' +
      '<div class="kpi-sub">' + String(sub).split(' · ').map(function (seg) { return '<span class="subseg">' + seg + '</span>'; }).join('') + '</div>' +
      '<div class="kpi-spark">' + spark + '</div>' +
      '</article>';
  }

  function deltaHtml(v, isCount, inverse) {
    if (!isFinite(v) || v === 0) return '<span class="kpi-delta flat">—</span>';
    var up = v > 0;
    var good = inverse ? !up : up;
    var arrow = up ? '▲' : '▼';
    return '<span class="kpi-delta ' + (good ? 'up' : 'down') + '">' + arrow + ' ' + Math.abs(v * 100).toFixed(1) + '%</span>';
  }

  function targetSummary(p) {
    var db = p.db || 1;
    var ages = p.age.map(function (n) { return n / db; });
    var ageTop = ages.indexOf(Math.max.apply(null, ages));
    var ageRange, ageShare;
    if (ageTop === 1 || ageTop === 2) {
      ageRange = '30~40대';
      ageShare = ages[1] + ages[2];
    } else if (ageTop === 3) {
      ageRange = '50대 이상';
      ageShare = ages[3] + ages[2] * 0.3;
    } else {
      ageRange = '20대';
      ageShare = ages[0] + ages[1] * 0.25;
    }
    var regs = p.region.map(function (n) { return n / db; });
    var regTop = regs.slice(0, 2).reduce(function (a, v, i) { return regs[i] > regs[a] ? i : a; }, 0);
    var seoulGyeonggi = regs[0] + regs[1];
    var regionLabel = seoulGyeonggi >= 0.45 ? '서울·경기' : R.REGIONS[regTop].name;
    var regionShare = seoulGyeonggi >= 0.45 ? seoulGyeonggi : regs[regTop];

    var budgetShare = p.budget.map(function (n) { return n / db; });
    var bTop = budgetShare.indexOf(Math.max.apply(null, budgetShare));
    var budgetLabel = R.BUDGET_BANDS[bTop].label;

    var html = '현재 주요 문의층: <strong>' + ageRange + ' (' + Math.round(ageShare * 100) + '%)</strong>' +
      ' · <strong>' + regionLabel + ' (' + Math.round(regionShare * 100) + '%)</strong>' +
      ' · 창업비용 <strong>' + budgetLabel + '</strong> 구간 집중' +
      ' (1억 이상 <strong>' + Math.round(budgetShare[3] * 100) + '%</strong>)';

    var immediate = p.timing[0] / db;
    var metrics = [
      { label: '즉시 창업', value: Math.round(immediate * 100) + '%', sub: '3개월 내 ' + Math.round((p.timing[0] + p.timing[1]) / db * 100) + '%' },
      { label: '평균 창업비용', value: manUnit(avg(leadsIn(state.period), budgetMid)), sub: '예산 구간 중간값' },
      { label: '1억 이상', value: Math.round(budgetShare[3] * 100) + '%', sub: '부담 구간' },
      { label: '유효 DB', value: num(p.db ? Math.round(kpis(state.period).valid) : 0) + '건', sub: '유효율 ' + pct(kpis(state.period).validRate) }
    ];
    return { html: html, ageLabel: ageRange, budgetLabel: budgetLabel, metrics: metrics };
  }

  function genderCard(p) {
    var total = p.gender[0] + p.gender[1] || 1;
    var m = p.gender[0] / total, f = p.gender[1] / total;
    var R2 = 34, C = 2 * Math.PI * R2;
    return '<div class="donut-wrap">' +
      '<svg viewBox="0 0 88 88" width="88" height="88" aria-hidden="true">' +
      '<circle cx="44" cy="44" r="' + R2 + '" fill="none" stroke="#EEF1F7" stroke-width="12"/>' +
      '<circle cx="44" cy="44" r="' + R2 + '" fill="none" stroke="#2C5BFF" stroke-width="12" stroke-linecap="round" ' +
      'stroke-dasharray="' + (C * m).toFixed(1) + ' ' + C.toFixed(1) + '" transform="rotate(-90 44 44)"/>' +
      '<circle cx="44" cy="44" r="' + R2 + '" fill="none" stroke="#FF8BA7" stroke-width="12" stroke-linecap="round" ' +
      'stroke-dasharray="' + (C * f).toFixed(1) + ' ' + C.toFixed(1) + '" transform="rotate(' + (-90 + 360 * m) + ' 44 44)"/>' +
      '<text x="44" y="42" text-anchor="middle" class="donut-center" style="font-size:15px">' + Math.round(m * 100) + '%</text>' +
      '<text x="44" y="56" text-anchor="middle" style="font-size:8.5px;fill:#8A94A6;font-weight:600">남성 비중</text>' +
      '</svg>' +
      '<div class="donut-legend">' +
      '<div class="dl-row"><span class="dl-dot" style="background:#2C5BFF"></span>남성 <b>' + Math.round(m * 100) + '%</b><em>' + p.gender[0] + '건</em></div>' +
      '<div class="dl-row"><span class="dl-dot" style="background:#FF8BA7"></span>여성 <b>' + Math.round(f * 100) + '%</b><em>' + p.gender[1] + '건</em></div>' +
      '</div></div>';
  }

  function distBlock(labels, values, color) {
    var total = values.reduce(function (a, b) { return a + b; }, 0) || 1;
    var max = Math.max.apply(null, values) || 1;
    return '<div class="dist">' + labels.map(function (l, i) {
      var share = values[i] / total;
      return '<div class="dist-row"><span class="dist-label">' + esc(l) + '</span>' +
        '<span class="dist-bar"><span style="width:' + (values[i] / max * 100).toFixed(1) + '%;background:' + color + '"></span></span>' +
        '<span class="dist-value">' + Math.round(share * 100) + '%</span></div>';
    }).join('') + '</div>';
  }

  function channelTable(stats) {
    var maxSpend = Math.max.apply(null, stats.rows.map(function (r) { return r.spend; })) || 1;
    var html = '<div class="table-scroll"><table class="table channel-table"><thead><tr>' +
      '<th>유입채널</th><th class="num">소진 비용</th><th class="num">클릭</th><th class="num">총 DB</th>' +
      '<th class="num">유효 DB</th><th class="num">유효율</th><th class="num">유효 CPL</th><th class="num">CVR</th><th>판정</th></tr></thead><tbody>';
    stats.rows.slice().sort(function (a, b) { return a.vcpl - b.vcpl; }).forEach(function (r) {
      html += '<tr>' +
        '<td><div class="cell-media"><span class="media-dot" style="background:' + r.channel.color + '"></span>' +
        '<div><div class="t-title">' + esc(r.channel.short) + '</div><div class="t-sub">' +
        (r.channel.kind === 'own' ? '자체 채널' : '유료 광고') + '</div></div></div></td>' +
        '<td class="num"><div class="bar-cell"><span class="t-title">' + won(r.spend) + '</span>' +
        '<span class="bar-track"><span class="bar-fill" style="width:' + (r.spend / maxSpend * 100) + '%;background:' + r.channel.color + '"></span></span></div></td>' +
        '<td class="num">' + num(r.clicks) + '</td>' +
        '<td class="num strong">' + num(r.db) + '</td>' +
        '<td class="num">' + num(r.valid) + '</td>' +
        '<td class="num">' + pct(r.validRate, 0) + '</td>' +
        '<td class="num"><b>' + (isFinite(r.vcpl) ? won(r.vcpl) : '—') + '</b></td>' +
        '<td class="num">' + pct(r.cvr, 2) + '</td>' +
        '<td>' + (r.badge === 'best' ? '<span class="badge badge-best">최고 효율</span>' :
          r.badge === 'cut' ? '<span class="badge badge-cut">예산 축소 검토</span>' :
            r.badge === 'none' ? '<span class="badge badge-neutral">데이터 없음</span>' :
              r.badge === 'check' ? '<span class="badge badge-cut">검증 필요</span>' :
                '<span class="badge badge-neutral">유지</span>') + '</td>' +
        '</tr>';
    });
    var t = stats.total;
    html += '<tr class="is-total"><td>합계</td><td class="num">' + won(t.spend) + '</td><td class="num">' + num(t.clicks) + '</td>' +
      '<td class="num">' + num(t.db) + '</td><td class="num">' + num(t.valid) + '</td><td class="num">' + pct(t.validRate, 0) + '</td>' +
      '<td class="num">' + (t.valid ? won(t.vcpl) : '—') + '</td><td class="num">' + pct(t.cvr, 2) + '</td><td></td></tr>';
    html += '</tbody></table></div>';
    return html;
  }

  function channelTableCeo(stats) {
    var start = R.periodStart(state.period), end = Date.now();
    var leads = brand().leads;
    var html = '<div class="table-scroll"><table class="table channel-table-ceo"><thead><tr>' +
      '<th>유입채널</th><th class="num">총 DB</th><th class="num">유효 DB</th><th class="num">유효율</th>' +
      '<th class="num">계약 완료</th><th class="num">평균 리드타임</th></tr></thead><tbody>';
    stats.rows.slice().sort(function (a, b) { return b.db - a.db; }).forEach(function (r) {
      var cs = leads.filter(function (l) {
        return l.channel === r.channel.id && l.contractDate && l.contractDate >= start && l.contractDate <= end;
      });
      var avgDays = cs.length ? avg(cs, function (l) { return l.leadDays || 0; }) : 0;
      html += '<tr>' +
        '<td><div class="cell-media"><span class="media-dot" style="background:' + r.channel.color + '"></span>' +
        '<div><div class="t-title">' + esc(r.channel.short) + '</div><div class="t-sub">' +
        (r.channel.kind === 'own' ? '자체 채널' : '유료 광고') + '</div></div></div></td>' +
        '<td class="num strong">' + num(r.db) + '</td>' +
        '<td class="num">' + num(r.valid) + '</td>' +
        '<td class="num">' + pct(r.validRate, 0) + '</td>' +
        '<td class="num">' + (cs.length ? num(cs.length) + '건' : '<span class="muted">—</span>') + '</td>' +
        '<td class="num">' + (avgDays ? avgDays.toFixed(1) + '일' : '<span class="muted">—</span>') + '</td></tr>';
    });
    var t = stats.total;
    var allContracts = leads.filter(function (l) {
      return l.contractDate && l.contractDate >= start && l.contractDate <= end;
    });
    var allAvg = allContracts.length ? avg(allContracts, function (l) { return l.leadDays || 0; }) : 0;
    html += '<tr class="is-total"><td>합계</td><td class="num">' + num(t.db) + '</td><td class="num">' + num(t.valid) + '</td>' +
      '<td class="num">' + pct(t.validRate, 0) + '</td><td class="num">' + num(allContracts.length) + '건</td>' +
      '<td class="num">' + (allAvg ? allAvg.toFixed(1) + '일' : '—') + '</td></tr>';
    return html + '</tbody></table></div>';
  }

  function pipelineView(pipe) {
    var max = pipe.stages[0].n || 1;
    return '<div class="pipe">' + pipe.stages.map(function (s, i) {
      var share = s.n / max;
      var conv = i === 0 ? 1 : (pipe.stages[i - 1].n ? s.n / pipe.stages[i - 1].n : 0);
      return '<div class="pipe-row">' +
        '<div class="pipe-name">' + esc(s.label) + '</div>' +
        '<div class="pipe-bar"><span style="width:' + (share * 100).toFixed(1) + '%"></span></div>' +
        '<div class="pipe-num">' + num(s.n) + '<em>' + (i === 0 ? '건' : Math.round(conv * 100) + '%') + '</em></div>' +
        '</div>' + (i < pipe.stages.length - 1 && s.days ? '<div class="pipe-lap">↓ 평균 ' + s.days.toFixed(1) + '일</div>' : '');
    }).join('') + '</div>';
  }

  /* 시간대 차트 */
  function hourlyChart(rows) {
    var W = 780, H = 250, M = { l: 46, r: 44, t: 16, b: 30 };
    var iw = W - M.l - M.r, ih = H - M.t - M.b;
    var maxSpend = Math.max.apply(null, rows.map(function (r) { return r.spend; })) || 1;
    var maxDb = Math.max.apply(null, rows.map(function (r) { return r.valid; })) || 1;
    var bw = iw / 24;
    var s = '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="시간대별 비용과 유효 DB">';
    // peak window (20~23시)
    s += '<rect x="' + (M.l + 20 * bw) + '" y="' + M.t + '" width="' + (4 * bw) + '" height="' + ih + '" fill="#F4F7FF"/>';
    // grid
    for (var g = 0; g <= 4; g++) {
      var y = M.t + ih - (ih * g / 4);
      s += '<line class="grid-line" x1="' + M.l + '" y1="' + y.toFixed(1) + '" x2="' + (W - M.r) + '" y2="' + y.toFixed(1) + '"/>';
      var lab = maxSpend * g / 4;
      s += '<text x="' + (M.l - 8) + '" y="' + (y + 3.2).toFixed(1) + '" text-anchor="end" class="axis-label">' +
        (g === 0 ? '0' : (lab >= 100000 ? num(Math.round(lab / 10000)) + '만' : (lab / 10000).toFixed(1) + '만')) + '</text>';
      s += '<text x="' + (W - M.r + 8) + '" y="' + (y + 3.2).toFixed(1) + '" class="axis-label">' + Math.round(maxDb * g / 4) + '</text>';
    }
    // bars
    rows.forEach(function (r, i) {
      var h = (r.spend / maxSpend) * ih;
      var x = M.l + i * bw + bw * 0.18, w = bw * 0.64;
      var isPeak = r.h >= 20 && r.h <= 23;
      s += '<rect x="' + x.toFixed(1) + '" y="' + (M.t + ih - h).toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + h.toFixed(1) +
        '" rx="3" fill="' + (isPeak ? '#B9C9F8' : '#DCE4F9') + '"/>';
    });
    // line valid db
    var pts = rows.map(function (r, i) {
      return [M.l + i * bw + bw / 2, M.t + ih - (r.valid / maxDb) * ih];
    });
    var line = pts.map(function (p, i) { return (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join(' ');
    s += '<path d="' + line + '" fill="none" stroke="#0E9F8E" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>';
    pts.forEach(function (p, i) {
      s += '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="' + (rows[i].valid ? 2.8 : 0) + '" fill="#fff" stroke="#0E9F8E" stroke-width="1.8"/>';
    });
    // x labels
    rows.forEach(function (r, i) {
      if (r.h % 3 === 0) {
        s += '<text x="' + (M.l + i * bw + bw / 2).toFixed(1) + '" y="' + (H - 10) + '" text-anchor="middle" class="axis-label">' +
          (r.h < 10 ? '0' + r.h : r.h) + '</text>';
      }
    });
    // hover
    rows.forEach(function (r, i) {
      var tip = tipData(r.h + '시 ~ ' + (r.h + 1) + '시', [
        ['소진 비용', won(r.spend)],
        ['유입 DB', r.db + '건'],
        ['유효 DB', r.valid + '건'],
        ['유효 CPL', r.valid ? won(r.spend / r.valid) : '—']
      ]);
      s += '<rect x="' + (M.l + i * bw) + '" y="' + M.t + '" width="' + bw + '" height="' + ih + '" fill="transparent" data-tip="' + tip + '"/>';
    });
    s += '</svg>';

    // 히트 스트립
    var eff = rows.map(function (r) { return r.spend ? r.valid / r.spend : 0; });
    var maxEff = Math.max.apply(null, eff) || 1;
    var top3 = rows.map(function (r, i) { return { i: i, v: r.valid }; }).sort(function (a, b) { return b.v - a.v; }).slice(0, 3).map(function (x) { return x.i; });
    var strip = '<div class="heat-strip">' + rows.map(function (r, i) {
      var t = eff[i] / maxEff;
      var color = 'rgba(14,159,142,' + (0.12 + t * 0.72).toFixed(2) + ')';
      var tip = tipData((r.h < 10 ? '0' : '') + r.h + '시', [
        ['유효 DB', r.valid + '건'],
        ['소진 비용', won(r.spend)],
        ['비용 효율', r.spend && r.valid ? num(Math.round(r.valid / r.spend * 100000)) + '건/10만원' : '—']
      ]);
      return '<div class="heat-cell' + (top3.indexOf(i) >= 0 ? ' is-peak' : '') + '" style="background:' + color + '" data-tip="' + tip + '"></div>';
    }).join('') + '</div>';
    var heatLegend = '<div class="heat-legend"><span>효율 낮음</span><span class="heat-scale">' +
      [0.16, 0.32, 0.48, 0.64, 0.8].map(function (o) { return '<i style="background:rgba(14,159,142,' + o + ')"></i>'; }).join('') +
      '</span><span>높음</span><span style="margin-left:auto">굵은 테두리 = 유효 DB 상위 3개 시간대</span></div>';
    return '<div class="chart-wrap">' + s + '</div>' + strip + heatLegend;
  }

  /* ======================================================================
     키워드 · 이탈 탭
     ====================================================================== */
  function renderKeywords() {
    var rows = keywordRows(state.period);
    var dx = diagnosis(state.period);
    var b = brand();

    var maxSpend = Math.max.apply(null, rows.map(function (r) { return r.spend; }).concat([1]));
    var html = '';

    html += diagnosisCard(dx, 'compact');

    html += '<div class="grid grid-main-side">';
    html += '<section class="card"><div class="card-hd"><div><h3 class="card-title">창업 키워드 실시간 매핑</h3>' +
      '<p class="card-desc">키워드별 유입채널 · ' + (isCeo() ? '상담 DB' : '비용 · 유효 CPL') + ' · 행을 클릭하면 우측 스크롤 맵이 해당 키워드 기준으로 바뀝니다</p></div>' +
      '<div class="card-actions"><span class="pill">' + rows.length + '개 키워드</span></div></div>' +
      '<div class="filter-row">' +
      '<div class="search-wrap"><svg viewBox="0 0 20 20"><circle cx="8.6" cy="8.6" r="4.9" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12.2 12.2l3.6 3.6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>' +
      '<input class="input" id="kwSearch" placeholder="키워드 검색" value="' + esc(state.kw.q) + '" aria-label="키워드 검색"></div>' +
      '<select class="select select-sm" id="kwChannel" aria-label="키워드 채널 필터" style="max-width:150px">' +
      '<option value="all"' + (state.kw.channel === 'all' ? ' selected' : '') + '>전체 채널</option>' +
      R.CHANNELS.map(function (c) { return '<option value="' + c.id + '"' + (state.kw.channel === c.id ? ' selected' : '') + '>' + esc(c.short) + '</option>'; }).join('') +
      '</select>' +
      '<span class="count-note" style="margin-left:auto">' + (isCeo() ? '유효 DB 많은 순' : '유효 CPL 오름차순') + '</span>' +
      '</div>' +
      '<div class="card-body tight"><div class="table-scroll" style="max-height:560px;overflow-y:auto">' + keywordTable(rows, maxSpend) + '</div></div>' +
      (state.kw.selected ? '<div class="card-foot"><span>선택: <b>' + esc(state.kw.selected) + '</b></span>' +
        '<button class="btn btn-quiet btn-sm" id="clearKw">전체 키워드로</button></div>' : '') +
      '</section>';

    html += scrollMapCard(state.period, state.kw.selected);
    html += '</div>';

    if (!isCeo()) html += utmCard(b);
    return html;
  }

  function keywordTable(rows, maxSpend) {
    if (!rows.length) return '<div class="empty"><div class="empty-ico">⌕</div><div class="empty-title">조건에 맞는 키워드가 없습니다</div><div class="empty-desc">검색어나 채널 필터를 바꿔 보세요.</div></div>';
    var ceo = isCeo();
    var html = '<table class="table kw-table"><thead><tr>' +
      '<th>키워드</th><th>유입채널</th>' + (ceo ? '' : '<th class="num">소진 비용</th><th class="num">클릭</th>') +
      '<th class="num">총 DB</th><th class="num">유효 DB</th>' + (ceo ? '<th class="num">유효율</th>' : '<th class="num">유효 CPL</th><th class="num">전환율</th>') +
      '</tr></thead><tbody>';
    rows.forEach(function (r) {
      var sel = state.kw.selected === r.keyword;
      html += '<tr class="kw-row' + (sel ? ' is-selected' : '') + '" data-keyword="' + esc(r.keyword) + '" tabindex="0">' +
        '<td><div class="t-title">' + esc(r.keyword) + '</div><div class="t-sub">' + (r.db ? Math.round(r.valid / r.db * 100) + '% 유효' : '') + '</div></td>' +
        '<td><span class="cell-tag"><span class="media-dot" style="background:' + r.channel.color + '"></span>' + esc(r.channel.short) + '</span></td>' +
        (ceo ? '' : '<td class="num">' + won(r.spend) + '</td>' + '<td class="num">' + num(r.clicks) + '</td>') +
        '<td class="num">' + num(r.db) + '</td>' +
        '<td class="num strong">' + num(r.valid) + '</td>' +
        (ceo ? '<td class="num">' + pct(r.validRate, 0) + '</td>'
          : '<td class="num"><b>' + (isFinite(r.vcpl) ? won(r.vcpl) : '—') + '</b></td>' + '<td class="num">' + pct(r.cvr, 2) + '</td>') +
        '</tr>';
    });
    html += '</tbody></table>';
    return html;
  }

  function funnelView(f) {
    var html = '<div class="funnel">';
    f.stages.forEach(function (s, i) {
      var rate = Math.max(0.06, s.rate);
      var inset = (1 - rate) * 50;
      var isWarn = f.worst && f.worst.stage.id === s.stage.id;
      html += '<div class="funnel-step' + (isWarn ? ' is-warn' : '') + '">' +
        '<div><div class="funnel-name">' + esc(s.stage.label) + (isWarn ? ' <span class="badge badge-cut">이탈 경고</span>' : '') + '</div>' +
        '<div class="funnel-note">' + esc(s.stage.note) + ' · 체류 ' + s.stage.dwell + '초</div></div>' +
        '<div class="funnel-shape"><svg viewBox="0 0 400 34" preserveAspectRatio="none">' +
        '<polygon points="' + inset.toFixed(1) + ',2 ' + (400 - inset).toFixed(1) + ',2 ' +
        (400 - inset * 0.72).toFixed(1) + ',32 ' + (inset * 0.72).toFixed(1) + ',32" fill="' +
        (isWarn ? '#F6C87A' : '#C9D6FB') + '"/></svg></div>' +
        '<div class="funnel-meta"><div class="funnel-count">' + num(s.count) + '</div>' +
        '<div class="funnel-rate">' + (i === 0 ? '진입' : '잔존 ' + pct(s.rate)) + '</div></div>' +
        '</div>';
      if (i > 0) {
        html += '<div class="funnel-drop">' + (isWarn ? '<span class="warn-ico">▲</span>' : '▼') +
          ' 이탈 ' + pct(s.drop) + ' · ' + num(Math.round(f.stages[i - 1].count - s.count)) + '명</div>';
      }
    });
    html += '</div>';
    if (f.worst) {
      html += '<div class="funnel-alert"><svg viewBox="0 0 20 20"><path d="M10 3.2l7 12.2H3L10 3.2z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M10 8v3.4M10 13.6v.1" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>' +
        '<div><b>' + esc(f.worst.stage.label) + '</b>에서 ' + pct(f.worst.drop) + ' 이탈 — ' + esc(R.STAGE_FIX[f.worst.stage.id] || '') + '</div></div>';
    }
    return html;
  }

  function utmCard(b) {
    var defaultUrl = 'https://' + b.id + '.franchise-radar.kr/apply';
    return '<section class="card"><div class="card-hd"><div><h3 class="card-title">UTM · JS 추적 스크립트 생성기</h3>' +
      '<p class="card-desc">매체·캠페인·키워드를 넣으면 추적 링크와 랜딩 삽입 스니펫이 즉시 생성됩니다</p></div>' +
      '<div class="card-actions"><span class="pill">복사해서 바로 사용</span></div></div>' +
      '<div class="card-body"><div class="utm-grid">' +
      '<div class="field"><label for="utmChannel">매체</label><select class="select" id="utmChannel">' +
      R.CHANNELS.map(function (c) { return '<option value="' + c.id + '">' + esc(c.name) + '</option>'; }).join('') + '</select></div>' +
      '<div class="field"><label for="utmCampaign">캠페인명</label><input class="input" id="utmCampaign" value="' + esc(b.id) + '_lead_2026q4"></div>' +
      '<div class="field"><label for="utmKeyword">키워드</label><input class="input" id="utmKeyword" value="소자본 프랜차이즈"></div>' +
      '<div class="field"><label for="utmUrl">랜딩 URL</label><input class="input" id="utmUrl" value="' + esc(defaultUrl) + '"></div>' +
      '</div>' +
      '<div class="utm-out">' +
      '<div class="utm-block"><div class="utm-label">UTM 링크<button class="btn btn-sm btn-copy" data-copy="utmLink">복사</button></div>' +
      '<div class="code-box" id="utmLink"></div></div>' +
      '<div class="utm-block"><div class="utm-label">랜딩 JS 추적 스니펫<button class="btn btn-sm btn-copy" data-copy="utmSnippet">복사</button></div>' +
      '<div class="code-box" id="utmSnippet"></div></div>' +
      '</div>' +
      '<p class="utm-note">수집 항목: utm_source · utm_medium · utm_campaign · utm_term · landing · referrer · 유입시각 · <b>섹션별 도달/체류(1~100)</b> → 상담 DB · 스크롤 맵에 자동 기록</p>' +
      '</div></section>';
  }

  function buildUtm() {
    var ch = R.CHANNEL_BY_ID[$('#utmChannel').value] || R.CHANNELS[0];
    var campaign = $('#utmCampaign').value.trim() || 'campaign';
    var keyword = $('#utmKeyword').value.trim();
    var url = $('#utmUrl').value.trim() || 'https://example.com/apply';
    var params = [];
    params.push('utm_source=' + encodeURIComponent(ch.id));
    params.push('utm_medium=' + encodeURIComponent(ch.medium));
    params.push('utm_campaign=' + encodeURIComponent(campaign));
    if (keyword) params.push('utm_term=' + encodeURIComponent(keyword));
    params.push('utm_content=' + encodeURIComponent('db_form'));
    var base = url.split('#')[0];
    var link = base + (base.indexOf('?') >= 0 ? '&' : '?') + params.join('&');
    var snippet =
      '<script>\n' +
      '(function () {\n' +
      '  var K = ["utm_source","utm_medium","utm_campaign","utm_term","utm_content"];\n' +
      '  var q = new URLSearchParams(location.search), d = {}, has = false;\n' +
      '  K.forEach(function (k) { var v = q.get(k); if (v) { d[k] = v; has = true; } });\n' +
      '  if (has) {\n' +
      '    d.landing = location.pathname; d.referrer = document.referrer;\n' +
      '    d.ts = new Date().toISOString(); d.brand = "' + b0() + '";\n' +
      '    try { localStorage.setItem("cr_attr", JSON.stringify(d)); } catch (e) {}\n' +
      '  }\n' +
      '  var send = function (payload) {\n' +
      '    if (navigator.sendBeacon) navigator.sendBeacon("https://api.franchise-radar.kr/collect", JSON.stringify(payload));\n' +
      '  };\n' +
      '  /* 1~100 구간(섹션) 도달·체류시간 측정 */\n' +
      '  var secs = [].slice.call(document.querySelectorAll("[data-section]"));\n' +
      '  var seen = {}, t0 = Date.now(), maxScroll = 0, done = false;\n' +
      '  var ioSec = {};\n' +
      '  var flush = function () {\n' +
      '    if (done) return; done = true;\n' +
      '    send({ utm: d, sections: seen, maxScroll: maxScroll, dwell: Math.round((Date.now() - t0) / 1000) });\n' +
      '  };\n' +
      '  if ("IntersectionObserver" in window) {\n' +
      '    var io = new IntersectionObserver(function (es) {\n' +
      '      es.forEach(function (e) {\n' +
      '        var id = e.target.dataset.section;\n' +
      '        if (e.isIntersecting) { if (!seen[id]) seen[id] = { enter: Date.now(), ms: 0 }; }\n' +
      '        else if (seen[id] && !seen[id].ms) { seen[id].ms = Date.now() - seen[id].enter; }\n' +
      '      });\n' +
      '    }, { threshold: 0.4 });\n' +
      '    secs.forEach(function (s) { io.observe(s); });\n' +
      '  }\n' +
      '  window.addEventListener("scroll", function () {\n' +
      '    var p = Math.round((scrollY + innerHeight) / document.body.scrollHeight * 10) * 10;\n' +
      '    if (p >= 10 && p <= 100 && p > maxScroll) maxScroll = p;\n' +
      '  }, { passive: true });\n' +
      '  window.addEventListener("pagehide", flush);\n' +
      '  document.addEventListener("visibilitychange", function () { if (document.hidden) flush(); });\n' +
      '  document.addEventListener("submit", flush, true);\n' +
      '})();\n' +
      '<\/script>';
    var el = $('#utmLink'), sn = $('#utmSnippet');
    if (el) el.textContent = link;
    if (sn) sn.textContent = snippet;
    state.utm = { link: link, snippet: snippet };
  }
  function b0() { return brand().id; }

  /* ======================================================================
     CEO 인사이트 맵
     ====================================================================== */
  function renderMap() {
    var brandObj = brand();
    var regs = regionStats(state.period);
    var p = persona(state.period);
    var totalDb = regs.reduce(function (a, r) { return a + r.db; }, 0);
    var ranked = regs.slice().sort(function (a, b) { return b.db - a.db; });
    var top = ranked[0], second = ranked[1];
    var sel = regs.filter(function (r) { return r.region.id === state.region; })[0] || regs[1];

    var maxDb = Math.max.apply(null, regs.map(function (r) { return r.db; }).concat([1]));
    var scale = ['#EEF2FB', '#DEE6F8', '#C9D6F5', '#AFC2F0', '#93ABE8'];

    var html = '';

    // 인사이트 배너
    var richest = regs.slice().sort(function (a, b) { return b.avgBudget - a.avgBudget; })[0];
    var cheapest = regs.filter(function (r) { return r.db > 8; }).sort(function (a, b) { return a.avgBudget - b.avgBudget; })[0] || richest;
    html += '<div class="insight"><span class="insight-ico">' +
      '<svg viewBox="0 0 20 20"><path d="M3.4 15.2l4.6-5.1 3 2.9 5.4-7" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M12.4 6h4v4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg></span>' +
      '<div class="insight-text"><span class="insight-tag">자동 요약</span>' +
      '<strong>' + top.region.name + '</strong>에 전체 DB의 <strong>' + Math.round(top.db / (totalDb || 1) * 100) + '%</strong>(' + num(top.db) + '건)가 집중, ' +
      '평균 창업비용은 <strong>' + manUnit(top.avgBudget) + '</strong>입니다. ' +
      '두 번째는 <strong>' + second.region.name + '</strong>(' + num(second.db) + '건), ' +
      '자금 여력이 가장 큰 권역은 <strong>' + richest.region.name + '</strong>(' + manUnit(richest.avgBudget) + ')입니다. ' +
      '전국 평균 희망 월세는 <strong>' + num(Math.round(avg(leadsIn(state.period), function (l) { return R.RENT_BANDS[l.rent].mid; }))) + '만원</strong> 수준입니다.</div></div>';

    html += '<div class="grid grid-main-side">';
    // 지도
    html += '<section class="card map-card"><div class="card-hd"><div><h3 class="card-title">권역별 예비 창업자 분포</h3>' +
      '<p class="card-desc">권역을 클릭하면 우측 상세가 바뀝니다 · 색이 진할수록 DB가 많은 권역</p></div>' +
      '<div class="card-actions"><span class="pill">' + periodLabel() + ' · ' + num(totalDb) + '건</span></div></div>' +
      '<div class="card-body"><div class="map-stage">' +
      '<div class="map-hint"><svg viewBox="0 0 20 20"><path d="M6 3.6v9.2l4-2.4 4 2.4V3.6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>권역 클릭</div>' +
      '<div id="mapHost"></div>' +
      '<div class="map-legend"><span>DB</span><span class="map-scale">' +
      scale.map(function (c) { return '<i style="background:' + c + '"></i>'; }).join('') + '</span><span>많음</span></div>' +
      '</div><p class="map-src">지도 경계 © Simplemaps.com (무료 라이선스)</p></div></section>';

    // 상세
    html += '<section class="card"><div class="card-hd"><div class="region-hd">' +
      '<div><div class="card-title">권역 상세</div><div class="region-name" style="margin-top:6px">' + esc(sel.region.name) +
      '<span class="region-rank">DB ' + ranked.map(function (r) { return r.region.id; }).indexOf(sel.region.id) + 1 + '위</span></div></div>' +
      '</div></div><div class="card-body">' +
      '<div class="stat-grid">' +
      statBlock('예비 창업자', num(sel.db), '건', '전체의 ' + Math.round(sel.db / (totalDb || 1) * 100) + '%') +
      statBlock('유효 DB', num(sel.valid), '건', '유효율 ' + pct(sel.validRate, 0)) +
      statBlock('평균 창업비용', manUnit(sel.avgBudget), '', '자금 여력') +
      statBlock('목표 월 순수익', num(Math.round(sel.avgIncome)), '만원', '희망 평균') +
      '</div>' +
      '<div class="detail-block"><div class="detail-label">선호 보증금 · 월세</div>' +
      '<div class="mini-bars">' +
      '<div class="mini-bar-row"><span class="label">보증금</span><span class="bar-track"><span class="bar-fill" style="width:' + (sel.deposit / 3 * 100) + '%;background:#2C5BFF"></span></span><span class="val">' + esc(R.DEPOSIT_BANDS[sel.deposit].label) + '</span></div>' +
      '<div class="mini-bar-row"><span class="label">월세</span><span class="bar-track"><span class="bar-fill" style="width:' + (sel.rent / 3 * 100) + '%;background:#0E9F8E"></span></span><span class="val">' + esc(R.RENT_BANDS[sel.rent].label) + '</span></div>' +
      '</div></div>' +
      '<div class="detail-block"><div class="detail-label">창업 형태</div>' +
      '<div class="split-bar"><span style="width:' + (sel.typeNew * 100) + '%;background:#2C5BFF"></span><span style="width:' + ((1 - sel.typeNew) * 100) + '%;background:#B9C9F8"></span></div>' +
      '<div class="split-legend"><span>신규 창업 <b>' + Math.round(sel.typeNew * 100) + '%</b></span><span>업종 변경 <b>' + Math.round((1 - sel.typeNew) * 100) + '%</b></span></div></div>' +
      '<div class="detail-block"><div class="detail-label">성별 · 연령대</div>' +
      '<div class="mini-bars">' +
      '<div class="mini-bar-row"><span class="label">남성</span><span class="bar-track"><span class="bar-fill" style="width:' + (sel.db ? sel.gender.M / sel.db * 100 : 0) + '%;background:#2C5BFF"></span></span><span class="val">' + Math.round(sel.db ? sel.gender.M / sel.db * 100 : 0) + '%</span></div>' +
      '<div class="mini-bar-row"><span class="label">여성</span><span class="bar-track"><span class="bar-fill" style="width:' + (sel.db ? sel.gender.F / sel.db * 100 : 0) + '%;background:#FF8BA7"></span></span><span class="val">' + Math.round(sel.db ? sel.gender.F / sel.db * 100 : 0) + '%</span></div>' +
      R.AGES.map(function (a) {
        return '<div class="mini-bar-row"><span class="label">' + a.label + '</span><span class="bar-track"><span class="bar-fill" style="width:' + (sel.db ? sel.ages[a.id] / sel.db * 100 : 0) + '%;background:#C9D6FB"></span></span><span class="val">' + Math.round(sel.db ? sel.ages[a.id] / sel.db * 100 : 0) + '%</span></div>';
      }).join('') +
      '</div></div>' +
      '<div class="detail-block"><div class="detail-label">상위 유입 키워드</div><div class="kw-chips">' +
      (sel.topKeywords.length ? sel.topKeywords.map(function (k) {
        return '<span class="kw-chip">' + esc(k.k) + ' <b>' + k.n + '</b></span>';
      }).join('') : '<span class="muted">데이터 없음</span>') + '</div></div>' +
      '</div></section>';
    html += '</div>';

    // 분포
    html += '<div class="grid grid-3">';
    html += '<section class="card"><div class="card-hd"><div><h3 class="card-title">창업비용 · 보증금 · 월세</h3>' +
      '<p class="card-desc">전국 ' + num(totalDb) + '건 희망 조건</p></div></div><div class="card-body">' +
      '<div class="detail-label">창업비용</div>' + distBlock(R.BUDGET_BANDS.map(function (x) { return x.label; }), p.budget, '#2C5BFF') +
      '<div class="detail-label" style="margin-top:14px">희망 보증금</div>' +
      distBlock(R.DEPOSIT_BANDS.map(function (x) { return x.label; }), distribution(leadsIn(state.period), 'deposit', 4), '#0E9F8E') +
      '</div></section>';

    html += '<section class="card"><div class="card-hd"><div><h3 class="card-title">연령 · 성별</h3>' +
      '<p class="card-desc">주요 문의층 ' + esc(targetSummary(p).ageLabel) + '</p></div></div><div class="card-body">' +
      distBlock(R.AGES.map(function (a) { return a.label; }), p.age, '#7A5AF8') +
      '<div class="detail-label" style="margin-top:14px">성별</div>' +
      distBlock(['남성', '여성'], p.gender, '#FF8BA7') +
      '</div></section>';

    html += '<section class="card"><div class="card-hd"><div><h3 class="card-title">희망 시기 · 창업 형태</h3>' +
      '<p class="card-desc">즉시 창업 ' + pct(p.db ? p.timing[0] / p.db : 0) + '</p></div></div><div class="card-body">' +
      distBlock(R.TIMING.map(function (t) { return t.label; }), p.timing, '#B54708') +
      '<div class="detail-label" style="margin-top:14px">신규 vs 업종 변경</div>' +
      (function () {
        var ls = leadsIn(state.period);
        var nw = ls.filter(function (l) { return l.type === 'new'; }).length;
        var ch = ls.length - nw;
        return '<div class="split-bar"><span style="width:' + (ls.length ? nw / ls.length * 100 : 0) + '%;background:#2C5BFF"></span>' +
          '<span style="width:' + (ls.length ? ch / ls.length * 100 : 0) + '%;background:#B9C9F8"></span></div>' +
          '<div class="split-legend"><span>신규 창업 <b>' + num(nw) + '건</b></span><span>업종 변경 <b>' + num(ch) + '건</b></span></div>';
      })() +
      '</div></section>';
    html += '</div>';

    return html;
  }

  function statBlock(label, value, unit, sub) {
    return '<div class="stat"><div class="stat-label">' + esc(label) + '</div>' +
      '<div class="stat-value num">' + value + (unit ? '<span class="unit">' + unit + '</span>' : '') + '</div>' +
      '<div class="stat-sub">' + esc(sub) + '</div></div>';
  }

  /* 지도 주입 + 라벨 */
  function paintMap() {
    var host = $('#mapHost');
    if (!host) return;
    var tpl = document.getElementById('koreaMapTpl');
    if (!host.querySelector('svg')) host.innerHTML = tpl.innerHTML;

    var regs = regionStats(state.period);
    var byId = {};
    regs.forEach(function (r) { byId[r.region.id] = r; });
    var ranked = regs.slice().sort(function (a, b) { return b.db - a.db; });
    var scale = ['#EDF1FA', '#DFE6F8', '#CBD7F5', '#B2C4F0', '#94ACE9'];

    $$('#mapHost .region').forEach(function (g) {
      var id = g.dataset.region, r = byId[id];
      var rank = ranked.map(function (x) { return x.region.id; }).indexOf(id);
      var ix = r && r.db > 0 ? Math.max(0, 4 - Math.floor(rank / 1.5)) : 0;
      $$('path', g).forEach(function (p) { p.style.fill = scale[ix]; });
      g.classList.toggle('is-selected', id === state.region);
      g.setAttribute('aria-label', (r ? r.region.name + ' ' + r.db + '건' : ''));
      g.setAttribute('tabindex', '0');
      g.setAttribute('role', 'button');
    });

    // 라벨
    var labels = [
      { id: 'seoul', x: 395, y: 230, lx: 258, ly: 148, anchor: 'end', leader: true },
      { id: 'gyeonggi', x: 232, y: 322, anchor: 'middle' },
      { id: 'gangwon', x: 566, y: 150, anchor: 'middle' },
      { id: 'chungcheong', x: 430, y: 415, anchor: 'middle' },
      { id: 'gyeongbuk', x: 706, y: 392, anchor: 'middle' },
      { id: 'gyeongnam', x: 600, y: 622, anchor: 'middle' },
      { id: 'honam', x: 272, y: 640, anchor: 'middle' }
    ];
    var svg = host.querySelector('svg');
    var old = svg.querySelector('.map-labels');
    if (old) old.remove();
    var g2 = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g2.setAttribute('class', 'map-labels');
    labels.forEach(function (L) {
      var r = byId[L.id];
      if (!r) return;
      var t = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      t.setAttribute('class', 'map-label');
      var txt = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      txt.setAttribute('x', L.x); txt.setAttribute('y', L.y);
      txt.setAttribute('text-anchor', L.anchor || 'middle');
      txt.textContent = r.region.name;
      t.appendChild(txt);
      var cnt = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      cnt.setAttribute('x', L.x); cnt.setAttribute('y', L.y + 14);
      cnt.setAttribute('text-anchor', L.anchor || 'middle');
      cnt.setAttribute('class', 'label-count');
      cnt.textContent = r.db + '건';
      t.appendChild(cnt);
      if (L.leader) {
        var line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        line.setAttribute('class', 'label-leader');
        line.setAttribute('x1', L.lx + 6); line.setAttribute('y1', L.ly + 6);
        line.setAttribute('x2', L.x - 4); line.setAttribute('y2', L.y - 8);
        t.appendChild(line);
        txt.setAttribute('x', L.lx); txt.setAttribute('y', L.ly);
        cnt.setAttribute('x', L.lx); cnt.setAttribute('y', L.ly + 15);
      }
      g2.appendChild(t);
    });
    svg.appendChild(g2);
  }

  /* ======================================================================
     상담 DB · 시트 연동 탭
     ====================================================================== */
  function renderCrm() {
    var k = kpis(state.period);
    var series = dailySeries(state.period);
    var html = '';

    html += '<div class="kpi-grid kpi-grid-4">';
    html += kpiCard('c-db', '기간 내 상담 DB', num(k.db), '건', '오늘 ' + num(k.today) + '건 유입',
      sparkline(series.map(function (s) { return s.db; }), '#2C5BFF'), '#2C5BFF', '#EDF1FF', 'db');
    html += kpiCard('c-valid', '유효 DB (A·B)', num(k.valid), '건', '유효율 ' + pct(k.validRate),
      sparkline(series.map(function (s) { return s.valid; }), '#0E9F8E'), '#0E9F8E', '#E4F6F3', 'db');
    if (isCeo()) {
      html += kpiCard('c-contract', '계약 성사율', pct(k.contractRate), '', '계약 ' + num(k.contracts) + '건',
        sparkBars(series.map(function (s) { return s.contracts; }), '#7A5AF8'), '#7A5AF8', '#F1EDFF', 'contract');
      html += kpiCard('c-lead', '평균 리드타임', k.leadTime ? k.leadTime.toFixed(1) : '—', k.leadTime ? '일' : '', '첫 통화 → 계약 완료',
        sparkBars(series.map(function (s) { return s.contracts; }), '#0B9E6E'), '#0B9E6E', '#E6F7F1', 'clock');
    } else {
      html += kpiCard('c-cpl', '유효 DB 단가', won(k.vcpl), '', '목표 ' + won(brand().cplTarget),
        sparkline(series.map(function (s) { return s.valid ? s.spend / s.valid : 0; }), '#B54708'), '#B54708', '#FEF6E6', 'cpl');
      html += kpiCard('c-contract', '계약 성사율', pct(k.contractRate), '', '계약 ' + num(k.contracts) + '건 · 리드타임 ' + (k.leadTime ? k.leadTime.toFixed(1) + '일' : '—'),
        sparkBars(series.map(function (s) { return s.contracts; }), '#7A5AF8'), '#7A5AF8', '#F1EDFF', 'contract');
    }
    html += '</div>';

    if (!isCeo()) html += sheetCard();

    // 필터 + 표
    html += '<section class="card"><div class="card-hd"><div><h3 class="card-title">상담 DB 목록</h3>' +
      '<p class="card-desc">등급·상태를 바꾸면 모든 화면의 KPI가 즉시 다시 계산됩니다</p></div>' +
      '<div class="card-actions">' + (isCeo() ? '<span class="pill">읽기 전용</span>' :
        '<button class="btn btn-primary" id="addLead">+ 테스트 상담 DB 추가</button><button class="btn" id="exportList">현재 목록 내보내기</button>') + '</div></div>' +
      '<div class="filter-row">' +
      '<div class="search-wrap"><svg viewBox="0 0 20 20"><circle cx="8.6" cy="8.6" r="4.9" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12.2 12.2l3.6 3.6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>' +
      '<input class="input" id="crmSearch" placeholder="이름 · 키워드 · 지역 검색" value="' + esc(state.crm.q) + '" aria-label="상담 DB 검색"></div>' +
      '<select class="select select-sm" id="crmGrade" aria-label="등급 필터">' +
      '<option value="all">전체 등급</option>' + R.GRADES.map(function (g) {
        return '<option value="' + g.id + '"' + (state.crm.grade === g.id ? ' selected' : '') + '>' + g.id + '등급</option>';
      }).join('') + '</select>' +
      '<select class="select select-sm" id="crmChannel" aria-label="채널 필터">' +
      '<option value="all">전체 채널</option>' + R.CHANNELS.map(function (c) {
        return '<option value="' + c.id + '"' + (state.crm.channel === c.id ? ' selected' : '') + '>' + esc(c.short) + '</option>';
      }).join('') + '</select>' +
      '<span class="count-note" id="crmCount" style="margin-left:auto"></span>' +
      '</div>' +
      '<div class="card-body tight"><div class="table-scroll" id="crmTableWrap"></div><div id="crmPager"></div></div>' +
      '</section>';

    return html;
  }

  function sheetCard() {
    var s = state.sheet;
    var connected = s.connected;
    return '<section class="card"><div class="card-hd"><div><h3 class="card-title">구글 시트 · 외부 DB 연동' +
      '<span class="badge ' + (connected ? 'badge-best' : 'badge-neutral') + '" style="margin-left:8px">' + (connected ? '연결됨' : '미연결') + '</span></h3>' +
      '<p class="card-desc">상담 시트(구글 시트 · 엑셀 · CSV)를 그대로 연결합니다. 새 행이 추가되면 5분 주기로 대시보드가 갱신됩니다.</p></div>' +
      '<div class="card-actions">' + (connected
        ? '<button class="btn" id="sheetDisconnect">연결 해제</button><button class="btn btn-primary" id="sheetSyncNow">지금 동기화</button>'
        : '<button class="btn" id="sheetDemo">시트 URL 예시 채우기</button><button class="btn btn-primary" id="sheetConnect">연동</button>') +
      '</div></div>' +
      '<div class="card-body">' +
      '<div class="sheet-row">' +
      '<div class="sheet-input"><svg viewBox="0 0 20 20"><path d="M8.4 11.6a3.4 3.4 0 004.8 0l2.2-2.2a3.4 3.4 0 00-4.8-4.8L9.4 5.8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M11.6 8.4a3.4 3.4 0 00-4.8 0l-2.2 2.2a3.4 3.4 0 004.8 4.8l1.2-1.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>' +
      '<input class="input" id="sheetUrl" placeholder="https://docs.google.com/spreadsheets/d/…/edit#gid=0" value="' + esc(s.url) + '" aria-label="구글 시트 URL"></div>' +
      '<button class="btn" id="sheetFile">CSV · 엑셀 업로드</button>' +
      '<button class="btn btn-quiet" id="downloadTemplate">표준 양식 다운로드</button>' +
      '</div>' +
      '<div class="sheet-status ' + (connected ? 'is-on' : '') + '">' +
      '<span class="ss-dot"></span>' +
      '<b>' + (connected ? '동기화 정상' : '연결 대기') + '</b>' +
      '<span>' + (connected ? esc(s.url.replace(/^https?:\/\//, '').slice(0, 52)) + ' · 마지막 동기화 ' + relTime(s.lastSync) + ' · ' + num(s.syncedRows) + '행' : '시트 링크를 붙여넣으면 컬럼을 자동으로 매핑합니다') + '</span>' +
      '</div>' +
      mappingPreview(connected) +
      '<div class="import-row"><span class="import-note">엑셀(.xlsx)은 CSV로 저장 후 업로드하거나, 구글 시트 링크로 바로 연동할 수 있습니다.</span></div>' +
      '<p class="demo-note" style="padding:8px 0 0">데모 모드 — 실제 시트 권한 연결 없이 동일한 동기화 흐름(매핑·증분 반영)을 재현합니다.</p>' +
      '</div></section>';
  }

  function mappingPreview(connected) {
    var cols = R.SHEET_COLUMNS;
    var mapped = cols.filter(function (c) { return c.mapped; }).length;
    return '<details class="mapping"' + (connected ? '' : '') + '>' +
      '<summary><b>컬럼 매핑</b> <span class="mapping-count">' + mapped + ' / ' + cols.length + '개 자동 매핑</span>' +
      '<span class="mapping-hint">시트 헤더 이름을 인식해 자동 연결합니다</span></summary>' +
      '<div class="table-scroll"><table class="table mapping-table"><thead><tr>' +
      '<th>시트 컬럼</th><th>대시보드 필드</th><th>형식</th><th>예시 값</th><th>상태</th></tr></thead><tbody>' +
      cols.map(function (c) {
        return '<tr><td class="t-title">' + esc(c.sheet) + '</td>' +
          '<td class="muted">' + (c.field ? esc(c.field) : '—') + '</td>' +
          '<td class="muted">' + esc(c.type) + '</td>' +
          '<td class="muted">' + esc(c.sample) + '</td>' +
          '<td>' + (c.mapped ? '<span class="badge badge-best">자동</span>' : '<span class="badge badge-neutral">무시</span>') + '</td></tr>';
      }).join('') +
      '</tbody></table></div></details>';
  }

  function crmFiltered() {
    var leads = leadsIn(state.period).slice();
    var q = state.crm.q.trim().toLowerCase();
    if (state.crm.grade !== 'all') leads = leads.filter(function (l) { return l.grade === state.crm.grade; });
    if (state.crm.channel !== 'all') leads = leads.filter(function (l) { return l.channel === state.crm.channel; });
    if (q) leads = leads.filter(function (l) {
      return (l.name + l.keyword + l.city + l.memo).toLowerCase().indexOf(q) >= 0;
    });
    return leads;
  }

  function renderCrmTable() {
    var wrap = $('#crmTableWrap');
    if (!wrap) return;
    var leads = crmFiltered();
    var ps = state.crm.pageSize;
    var pages = Math.max(1, Math.ceil(leads.length / ps));
    if (state.crm.page > pages) state.crm.page = pages;
    var start = (state.crm.page - 1) * ps;
    var slice = leads.slice(start, start + ps);
    var cnt = $('#crmCount');
    if (cnt) cnt.textContent = num(leads.length) + '건 · ' + state.crm.page + '/' + pages + ' 페이지';

    if (!slice.length) {
      wrap.innerHTML = '<div class="empty"><div class="empty-ico">⌕</div><div class="empty-title">표시할 상담 DB가 없습니다</div>' +
        '<div class="empty-desc">기간·필터를 바꾸거나 테스트 상담 DB를 추가해 보세요.</div></div>';
      $('#crmPager').innerHTML = '';
      return;
    }

    var html = '<table class="table crm-table"><thead><tr>' +
      '<th>유입일시</th><th>유입채널</th><th>키워드</th><th>성별·연령</th><th>희망지역</th>' +
      '<th>창업비용</th><th>희망시기</th><th>첫통화</th><th>계약</th><th>유효등급</th><th>상담상태</th><th>상담이력</th>' +
      '</tr></thead><tbody>';
    slice.forEach(function (l) {
      var g = R.GRADE_BY_ID[l.grade], st = R.STATUS_BY_ID[l.status];
      html += '<tr data-id="' + l.id + '">' +
        '<td><div class="t-title num" style="font-size:12.5px">' + dMD(l.ts) + ' ' + pad2(new Date(l.ts).getHours()) + ':' + pad2(new Date(l.ts).getMinutes()) + '</div>' +
        '<div class="t-sub">' + relTime(l.ts) + '</div></td>' +
        '<td><span class="cell-tag"><span class="media-dot" style="background:' + channelObj(l.channel).color + '"></span>' + esc(channelObj(l.channel).short) + '</span></td>' +
        '<td><span class="t-title">' + esc(l.keyword) + '</span></td>' +
        '<td>' + (l.gender === 'M' ? '남' : '여') + ' · ' + l.age + '대</td>' +
        '<td><div class="t-title" style="font-weight:600">' + esc(R.REGION_BY_ID[l.region].name) + '</div><div class="t-sub">' + esc(l.city) + '</div></td>' +
        '<td><span class="pill">' + esc(R.BUDGET_BANDS[l.budget].short) + '</span></td>' +
        '<td>' + esc(R.TIMING.filter(function (t) { return t.id === l.timing; })[0].label) + '</td>' +
        '<td class="num">' + (l.firstCall ? dMD(l.firstCall) : '<span class="muted">—</span>') + '</td>' +
        '<td>' + (l.contractDate
          ? '<div class="badge badge-best">계약</div><div class="t-sub">' + dMD(l.contractDate) + ' · ' + l.leadDays + '일</div>'
          : '<span class="muted" style="font-size:11.5px">진행 전</span>') + '</td>' +
        (isCeo()
          ? '<td><span class="grade-pill" style="background:' + g.tint + ';color:' + g.color + '">' + g.label + '</span></td>'
          : '<td><select class="select select-sm grade-select" data-grade="' + l.id + '" aria-label="유효 등급 변경" style="color:' + g.color + ';font-weight:700;border-color:' + g.tint + ';background-color:' + g.tint + '">' +
            R.GRADES.map(function (x) { return '<option value="' + x.id + '"' + (x.id === l.grade ? ' selected' : '') + '>' + x.label + '</option>'; }).join('') +
            '</select></td>') +
        (isCeo()
          ? '<td><span class="status-pill" style="background:' + st.tint + ';color:' + st.color + '"><span class="sdot"></span>' + st.label + '</span></td>'
          : '<td><select class="select select-sm status-select" data-status="' + l.id + '" aria-label="상담 상태 변경">' +
            R.STATUSES.map(function (s) { return '<option value="' + s.id + '"' + (s.id === l.status ? ' selected' : '') + '>' + s.label + '</option>'; }).join('') +
            '</select></td>') +
        '<td><div class="memo" title="' + esc(l.memo) + '">' + esc(l.memo) + '</div></td>' +
        '</tr>';
    });
    html += '</tbody></table>';
    wrap.innerHTML = html;

    // pager
    var pager = '<div class="pager"><span class="count-note">' + num(start + 1) + '–' + num(Math.min(start + ps, leads.length)) + ' / ' + num(leads.length) + '건</span><div class="pager-btns">';
    pager += '<button class="pager-btn" data-page="' + (state.crm.page - 1) + '"' + (state.crm.page === 1 ? ' disabled' : '') + '>‹</button>';
    var from = Math.max(1, Math.min(state.crm.page - 2, pages - 4)), to = Math.min(pages, from + 4);
    for (var p = from; p <= to; p++) {
      pager += '<button class="pager-btn' + (p === state.crm.page ? ' is-active' : '') + '" data-page="' + p + '">' + p + '</button>';
    }
    pager += '<button class="pager-btn" data-page="' + (state.crm.page + 1) + '"' + (state.crm.page === pages ? ' disabled' : '') + '>›</button>';
    pager += '</div></div>';
    $('#crmPager').innerHTML = pager;
  }

  /* ======================================================================
     렌더 총괄
     ====================================================================== */
  function renderPanel() {
    var panel = $('#panel-' + state.tab);
    if (!panel) return;
    if (state.tab === 'overview') panel.innerHTML = renderOverview();
    else if (state.tab === 'keywords') { panel.innerHTML = renderKeywords(); buildUtm(); }
    else if (state.tab === 'map') { panel.innerHTML = renderMap(); paintMap(); }
    else if (state.tab === 'crm') { panel.innerHTML = renderCrm(); renderCrmTable(); }

    // KPI 값 변경 플래시
    if (!state.prevKpi) state.prevKpi = {};
    $$('.kpi-value').forEach(function (el) {
      var card = el.closest('[data-kpi]');
      if (!card) return;
      var key = card.dataset.kpi, txt = el.textContent;
      if (state.prevKpi[key] && state.prevKpi[key] !== txt) {
        el.classList.remove('flash');
        void el.offsetWidth;
        el.classList.add('flash');
      }
      state.prevKpi[key] = txt;
    });
  }

  function renderAll() {
    renderChrome();
    $$('.panel').forEach(function (p) { p.hidden = p.id !== 'panel-' + state.tab; });
    $$('.nav-item, .mtab').forEach(function (b) { b.classList.toggle('is-active', b.dataset.tab === state.tab); });
    $$('.nav-item[role=tab]').forEach(function (b) { b.setAttribute('aria-selected', b.dataset.tab === state.tab ? 'true' : 'false'); });
    renderPanel();
  }

  /* 데이터 변경 후 재계산 */
  function afterDataChange(msg) {
    state.prevKpi = state.prevKpi || {};
    renderChrome();
    renderPanel();
    if (msg) toast(msg);
  }

  /* ======================================================================
     이벤트
     ====================================================================== */
  function bindStatic() {
    // 브랜드 선택
    var sel = $('#brandSelect');
    sel.innerHTML = R.BRANDS.map(function (b) {
      return '<option value="' + b.id + '">' + esc(b.name) + '</option>';
    }).join('');
    sel.value = state.brandId;
    sel.addEventListener('change', function () {
      state.brandId = sel.value;
      state.kw.selected = null;
      state.crm.page = 1;
      state.prevKpi = {};
      renderAll();
      toast(brand().name + ' 데이터로 전환했습니다');
    });

    // 뷰 전환
    $('#viewToggle').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-view]');
      if (!btn || btn.dataset.view === state.view) return;
      state.view = btn.dataset.view;
      $$('#viewToggle .vt').forEach(function (b) {
        b.classList.toggle('is-active', b.dataset.view === state.view);
        b.setAttribute('aria-pressed', b.dataset.view === state.view ? 'true' : 'false');
      });
      document.body.classList.toggle('view-ceo', state.view === 'ceo');
      state.prevKpi = {};
      renderAll();
      toast(state.view === 'ceo' ? '브랜드 대표님 뷰 — 내부 운영 지표를 숨겼습니다' : '에이전시 관리자 뷰 — 전체 운영 지표 표시');
    });

    // 기간
    $('#periodGroup').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-period]');
      if (!btn) return;
      state.period = btn.dataset.period;
      $$('#periodGroup .seg').forEach(function (b) {
        b.classList.toggle('is-active', b === btn);
        b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
      });
      state.crm.page = 1;
      renderAll();
    });

    // 탭
    function goTab(tab) {
      state.tab = tab;
      renderAll();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    $$('[data-tab]').forEach(function (b) {
      b.addEventListener('click', function () { goTab(b.dataset.tab); });
    });

    // 채널 칩
    $('#channelChips').addEventListener('click', function (e) {
      var chip = e.target.closest('[data-channel]');
      if (!chip) return;
      state.channel = chip.dataset.channel;
      state.crm.page = 1;
      renderAll();
    });

    // 상단 내보내기
    $('#csvExportTop').addEventListener('click', exportList);

    // 위임 이벤트
    document.addEventListener('click', function (e) {
      var t = e.target;

      if (t.closest('[data-page]')) {
        var pg = +t.closest('[data-page]').dataset.page;
        state.crm.page = clamp(pg, 1, 9999);
        renderCrmTable();
        return;
      }
      if (t.closest('.kw-row')) {
        var kw = t.closest('.kw-row').dataset.keyword;
        state.kw.selected = state.kw.selected === kw ? null : kw;
        renderPanel();
        return;
      }
      if (t.id === 'clearKw') { state.kw.selected = null; renderPanel(); return; }

      var copyBtn = t.closest('[data-copy]');
      if (copyBtn) {
        var target = $('#' + copyBtn.dataset.copy);
        if (target) copyText(target.textContent, copyBtn);
        return;
      }

      // 시트
      if (t.id === 'sheetConnect') { connectSheet(); return; }
      if (t.id === 'sheetDemo') {
        $('#sheetUrl').value = 'https://docs.google.com/spreadsheets/d/1RadarDemo7onXq4Fz9mK2pL0aQ/edit#gid=1283746';
        toast('예시 링크를 채웠습니다 — 연동을 눌러주세요');
        return;
      }
      if (t.id === 'sheetDisconnect') {
        state.sheet.connected = false; state.sheet.lastSync = null;
        renderPanel();
        toast('시트 연동을 해제했습니다');
        return;
      }
      if (t.id === 'sheetSyncNow') { syncNow(); return; }
      if (t.id === 'sheetFile') { $('#sheetInput').click(); return; }
      if (t.id === 'downloadTemplate') { downloadTemplate(); return; }
      if (t.id === 'addLead') { addTestLead(); return; }
      if (t.id === 'exportList') { exportList(); return; }
    });

    // 등급 · 상태 변경
    document.addEventListener('change', function (e) {
      var g = e.target.closest('[data-grade]');
      if (g) {
        var lead = findLead(g.dataset.grade);
        if (!lead) return;
        var before = lead.grade;
        lead.grade = g.value;
        if (lead.grade === 'X' && lead.status === 'contract') { lead.status = 'hold'; }
        afterDataChange(null);
        toast('등급 ' + before + ' → ' + g.value + ' · 전체 KPI 재계산 완료');
        return;
      }
      var s = e.target.closest('[data-status]');
      if (s) {
        var lead2 = findLead(s.dataset.status);
        if (!lead2) return;
        lead2.status = s.value;
        if (s.value === 'contract' && !lead2.contractDate) {
          var base = lead2.firstCall || lead2.ts;
          lead2.firstCall = lead2.firstCall || Math.round(lead2.ts + 0.6 * R.DAY);
          lead2.contractDate = Date.now();
          lead2.leadDays = Math.max(1, Math.round((lead2.contractDate - lead2.firstCall) / R.DAY));
        }
        if (s.value !== 'contract' && lead2.contractDate) { lead2.contractDate = null; lead2.leadDays = null; }
        afterDataChange(null);
        toast('상담 상태를 "' + R.STATUS_BY_ID[s.value].label + '"로 변경 · 계약 성사율 재계산');
        return;
      }
      if (e.target.id === 'crmGrade') { state.crm.grade = e.target.value; state.crm.page = 1; renderCrmTable(); return; }
      if (e.target.id === 'crmChannel') { state.crm.channel = e.target.value; state.crm.page = 1; renderCrmTable(); return; }
      if (e.target.id === 'kwChannel') { state.kw.channel = e.target.value; renderPanel(); return; }
    });

    // 검색 입력 (표만 갱신)
    document.addEventListener('input', function (e) {
      if (e.target.id === 'crmSearch') {
        state.crm.q = e.target.value; state.crm.page = 1;
        renderCrmTable();
      }
      if (e.target.id === 'kwSearch') {
        state.kw.q = e.target.value;
        // 표 본문만 갱신
        var wrap = $('.kw-table');
        if (wrap) {
          var rows = keywordRows(state.period);
          var maxSpend = Math.max.apply(null, rows.map(function (r) { return r.spend; }).concat([1]));
          wrap.outerHTML = keywordTable(rows, maxSpend);
        }
      }
      if (['utmChannel', 'utmCampaign', 'utmKeyword', 'utmUrl'].indexOf(e.target.id) >= 0) buildUtm();
    });

    // CSV 파일
    $('#csvInput').addEventListener('change', function (e) {
      var f = e.target.files[0];
      if (f) handleCsvFile(f);
      e.target.value = '';
    });
    $('#sheetInput').addEventListener('change', function (e) {
      var f = e.target.files[0];
      if (f) handleSheetFile(f);
      e.target.value = '';
    });

    // 지도 클릭
    document.addEventListener('click', function (e) {
      var g = e.target.closest('#mapHost .region');
      if (!g) return;
      selectRegion(g.dataset.region);
    });
    document.addEventListener('keydown', function (e) {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('#mapHost .region')) {
        e.preventDefault();
        selectRegion(e.target.closest('#mapHost .region').dataset.region);
      }
      if (e.key === 'Enter' && e.target.classList && e.target.classList.contains('kw-row')) {
        state.kw.selected = e.target.dataset.keyword;
        renderPanel();
      }
    });

    // 차트 툴팁
    var tipEl = $('#chartTip');
    document.addEventListener('pointermove', function (e) {
      var el = e.target.closest('[data-tip]');
      if (!el) { tipEl.hidden = true; return; }
      var d;
      try { d = JSON.parse(el.dataset.tip); } catch (err) { return; }
      tipEl.innerHTML = '<div class="tip-head">' + esc(d.head) + '</div>' +
        d.rows.map(function (r) { return '<div class="tip-row"><span>' + esc(r[0]) + '</span><span>' + esc(r[1]) + '</span></div>'; }).join('');
      tipEl.hidden = false;
      var x = e.clientX, y = e.clientY;
      tipEl.style.left = x + 'px';
      tipEl.style.top = (y - 8) + 'px';
    });
    document.addEventListener('pointerdown', function (e) {
      if (!e.target.closest('[data-tip]')) tipEl.hidden = true;
    });
    window.addEventListener('scroll', function () { tipEl.hidden = true; }, true);
  }

  function findLead(id) {
    var ls = brand().leads;
    for (var i = 0; i < ls.length; i++) if (ls[i].id === id) return ls[i];
    return null;
  }

  function selectRegion(id) {
    state.region = id;
    // 지도 탭만 다시 그림
    renderPanel();
  }

  /* ---------------- 복사 ---------------- */
  function copyText(text, btn) {
    function done() {
      var old = btn.textContent;
      btn.textContent = '복사됨';
      toast('클립보드에 복사했습니다');
      setTimeout(function () { btn.textContent = old; }, 1600);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(function () { fallback(); });
    } else fallback();
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); done(); } catch (e) { toast('복사에 실패했습니다 — 직접 선택해 주세요', 'warn'); }
      ta.remove();
    }
  }

  /* ---------------- 시트 연동 ---------------- */
  function connectSheet() {
    var url = $('#sheetUrl').value.trim();
    if (!/^https?:\/\/(docs\.google\.com\/spreadsheets|.*\.(csv|xlsx|xls))/i.test(url) && !/^https?:\/\/.+/.test(url)) {
      toast('구글 시트 링크를 확인해 주세요 (https://docs.google.com/spreadsheets/…)', 'warn');
      return;
    }
    state.sheet.url = url;
    state.sheet.connected = true;
    state.sheet.lastSync = Date.now();
    state.sheet.syncedRows = brand().leads.length + countAdded();
    renderPanel();
    toast('시트 연동 완료 — 14개 컬럼 중 12개를 자동 매핑했습니다');
  }

  function countAdded() {
    return brand().leads.filter(function (l) { return l.added; }).length;
  }

  function syncNow() {
    if (!state.sheet.connected) { toast('먼저 시트를 연동해 주세요', 'warn'); return; }
    var n = 2 + Math.floor(Math.random() * 4);
    var added = 0;
    for (var i = 0; i < n; i++) {
      var lead = makeLead({ added: true, source: 'sheet' });
      if (lead) { brand().leads.unshift(lead); added++; }
    }
    state.sheet.lastSync = Date.now();
    state.sheet.syncedRows = brand().leads.length;
    state.prevKpi = state.prevKpi || {};
    afterDataChange(null);
    toast('시트에서 신규 ' + added + '행을 동기화했습니다 · KPI 재계산');
  }

  /* ---------------- 테스트 상담 DB ---------------- */
  var MOCK_NAMES = ['김도현', '이수민', '박정우', '최유진', '정민재', '강서연', '조현수', '윤지혜', '임재선', '한소영'];
  function makeLead(opts) {
    var b = brand();
    var chans = R.CHANNELS;
    var ch = opts.channel ? channelObj(opts.channel) : chans[Math.floor(Math.random() * chans.length)];
    var kw = b.leads.filter(function (l) { return l.channel === ch.id; });
    var keyword = kw.length ? kw[Math.floor(Math.random() * kw.length)].keyword : (R.BRAND_CFG && '창업 상담');
    var region = R.REGIONS[Math.floor(Math.random() * R.REGIONS.length)];
    var age = R.AGES[Math.floor(Math.random() * 4)].id;
    var budget = Math.min(3, Math.floor(Math.random() * 4));
    var timing = R.TIMING[Math.floor(Math.random() * 4)].id;
    var grade = ['A', 'B', 'C', 'X'][Math.floor(Math.random() * (Math.random() < 0.35 ? 2 : 4))];
    return {
      id: 'L' + (90000 + Math.floor(Math.random() * 9999)) + '-AD',
      brandId: b.id,
      ts: Date.now() - Math.floor(Math.random() * 3 * 3600000),
      channel: ch.id,
      keyword: keyword,
      gender: Math.random() < 0.4 ? 'F' : 'M',
      age: age,
      region: region.id,
      city: region.cities[Math.floor(Math.random() * region.cities.length)],
      type: Math.random() < 0.6 ? 'new' : 'change',
      budget: budget,
      deposit: Math.min(3, budget),
      rent: Math.min(3, Math.floor(Math.random() * 4)),
      income: Math.floor(Math.random() * 4),
      timing: timing,
      grade: grade,
      status: grade === 'X' ? 'closed' : (Math.random() < 0.6 ? 'new' : 'called'),
      firstCall: null,
      contractDate: null,
      leadDays: null,
      name: MOCK_NAMES[Math.floor(Math.random() * MOCK_NAMES.length)],
      phone: '010-****-' + String(1000 + Math.floor(Math.random() * 9000)),
      memo: '신규 유입 — 예산 ' + (budget + 1) * 1000 + '만원 · ' + region.name + ' · ' + (opts.source === 'sheet' ? '시트 동기화' : '테스트 입력'),
      costW: 1,
      added: true
    };
  }
  function addTestLead() {
    var lead = makeLead({ source: 'test' });
    brand().leads.unshift(lead);
    afterDataChange(null);
    toast('테스트 상담 DB 1건 추가 — ' + lead.grade + '등급 · 전 화면 KPI 재계산');
  }

  /* ---------------- CSV ---------------- */
  var CSV_HEADERS = ['유입일시', '유입채널', '키워드', '성별', '연령대', '희망지역', '창업비용', '희망시기', '첫통화일', '계약여부', '계약완료일', '상담이력'];

  function csvCell(v) {
    var s = String(v == null ? '' : v);
    if (/[",\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }
  function downloadCsv(filename, headers, rows) {
    var lines = [headers.map(csvCell).join(',')];
    rows.forEach(function (r) { lines.push(r.map(csvCell).join(',')); });
    var blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 800);
  }

  function downloadTemplate() {
    var sample = [
      ['2026-12-01 09:14', '블로그', '소자본 프랜차이즈', '여성', '40대', '경기·인천 수원시', '3,000~5,000만', '1~3개월', '2026-12-01', 'X', '', '1차 통화 — 예산 4,000만원'],
      ['2026-12-01 11:02', '메타', '40대 창업', '남성', '50대', '서울 강남구', '5,000만~1억', '즉시', '2026-12-02', 'O', '2026-12-20', '본사 방문 후 계약']
    ];
    downloadCsv('창업레이더_상담DB_업로드양식.csv', CSV_HEADERS, sample);
    toast('표준 양식을 내려받았습니다 (엑셀에서 바로 열림)');
  }

  function exportList() {
    var leads = crmFiltered();
    var rows = leads.map(function (l) {
      return [
        dTimeFull(l.ts), channelObj(l.channel).short, l.keyword,
        l.gender === 'M' ? '남성' : '여성', l.age + '대',
        R.REGION_BY_ID[l.region].name + ' ' + l.city,
        R.BUDGET_BANDS[l.budget].label, R.TIMING.filter(function (t) { return t.id === l.timing; })[0].label,
        l.firstCall ? dFull(l.firstCall) : '',
        l.contractDate ? 'O' : 'X',
        l.contractDate ? dFull(l.contractDate) : '',
        l.memo
      ];
    });
    downloadCsv('창업레이더_상담DB_' + brand().id + '_' + dMD(Date.now()).replace('.', '') + '.csv', CSV_HEADERS, rows);
    toast(num(rows.length) + '건을 CSV로 내보냈습니다');
  }

  /* 아주 작은 CSV 파서 */
  function parseCsv(text) {
    text = text.replace(/^\uFEFF/, '');
    var rows = [], row = [], cur = '', inQ = false, i = 0;
    while (i < text.length) {
      var c = text[i];
      if (inQ) {
        if (c === '"') {
          if (text[i + 1] === '"') { cur += '"'; i += 2; continue; }
          inQ = false; i++; continue;
        }
        cur += c; i++; continue;
      }
      if (c === '"') { inQ = true; i++; continue; }
      if (c === ',') { row.push(cur); cur = ''; i++; continue; }
      if (c === '\r') { i++; continue; }
      if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; i++; continue; }
      cur += c; i++;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (c2) { return String(c2).trim() !== ''; }); });
  }

  function normalizeHeader(h) {
    return String(h || '').replace(/\s/g, '').replace(/[()]/g, '');
  }

  function mapChannel(v) {
    var s = String(v || '').toLowerCase();
    if (/메타|인스타|페이스|meta|facebook|insta/.test(s)) return 'meta';
    if (/블로그|blog/.test(s)) return 'blog';
    if (/홈페이지|직접|검색|homepage|organic|website/.test(s)) return 'homepage';
    if (/구글|google|youtube|유튜브/.test(s)) return 'google';
    if (/당근|danggeun|karrot/.test(s)) return 'danggeun';
    return null;
  }
  function mapBudget(v) {
    var s = String(v || '');
    var nums = s.replace(/[^\d.]/g, '');
    if (/1억\s*이상|2억|3억/.test(s)) return 3;
    if (/5,?000만\s*~?\s*1억|5천.*1억/.test(s)) return 2;
    if (/3,?000.*5,?000|3천.*5천/.test(s)) return 1;
    if (/3,?000만\s*미만|3천만\s*미만/.test(s)) return 0;
    if (nums) {
      var n = parseFloat(nums);
      if (/억/.test(s)) n *= 10000;
      if (n < 3000) return 0;
      if (n < 5000) return 1;
      if (n < 10000) return 2;
      return 3;
    }
    return 1;
  }
  function mapTiming(v) {
    var s = String(v || '');
    if (/즉시|바로|now/i.test(s)) return 'now';
    if (/1\s*~\s*3|1-3/.test(s)) return 'm13';
    if (/3\s*~\s*6|3-6/.test(s)) return 'm36';
    if (/6개월|이상|later/.test(s)) return 'm6p';
    return 'm13';
  }
  function mapRegion(v) {
    var s = String(v || '');
    var found = null;
    R.REGIONS.forEach(function (r) {
      if (s.indexOf(r.name) >= 0 || s.indexOf(r.name.replace('·', '')) >= 0) found = found || r.id;
      r.cities.forEach(function (c) {
        if (s.indexOf(c.replace('시', '')) >= 0) found = found || r.id;
      });
    });
    if (/서울/.test(s)) found = 'seoul';
    if (/경기|인천|수원|성남|고양|용인|부천|안산|화성/.test(s)) found = 'gyeonggi';
    if (/충청|천안|청주|아산|대전|세종|충주/.test(s)) found = 'chungcheong';
    if (/강원|원주|춘천|강릉|속초/.test(s)) found = 'gangwon';
    if (/대구|경북|포항|구미|경주|안동|김천/.test(s)) found = 'gyeongbuk';
    if (/부산|경남|창원|김해|양산|울산|진주/.test(s)) found = 'gyeongnam';
    if (/호남|광주|전주|순천|목포|제주|서귀포/.test(s)) found = 'honam';
    return found || 'gyeonggi';
  }
  function mapGender(v) {
    var s = String(v || '');
    return /여|f|woman|female/i.test(s) ? 'F' : 'M';
  }
  function mapAge(v) {
    var s = String(v || '');
    if (/20/.test(s)) return '20';
    if (/30/.test(s)) return '30';
    if (/40/.test(s)) return '40';
    if (/50|60/.test(s)) return '50';
    return '40';
  }
  function parseDate(v) {
    if (!v) return null;
    var s = String(v).trim();
    var m = s.match(/(\d{4})[-.\/](\d{1,2})[-.\/](\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?/);
    if (m) {
      var d = new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 10), +(m[5] || 0));
      return d.getTime();
    }
    m = s.match(/^(\d{1,2})[-.\/](\d{1,2})(?:\s+(\d{1,2}):(\d{2}))?$/);
    if (m) {
      var d2 = new Date(new Date().getFullYear(), +m[1] - 1, +m[2], +(m[3] || 10), +(m[4] || 0));
      return d2.getTime();
    }
    return null;
  }

  function importRows(rows, fileName) {
    if (!rows.length) { toast('파일에 데이터가 없습니다', 'warn'); return; }
    var header = rows[0].map(normalizeHeader);
    var idx = {};
    header.forEach(function (h, i) {
      idx[h] = i;
      if (/유입일시|일시|등록일/.test(h)) idx.ts = i;
      if (/유입채널|채널|매체/.test(h)) idx.channel = i;
      if (/키워드|검색어/.test(h)) idx.keyword = i;
      if (/성별/.test(h)) idx.gender = i;
      if (/연령/.test(h)) idx.age = i;
      if (/희망지역|지역/.test(h)) idx.region = i;
      if (/창업비용|자금|예산/.test(h)) idx.budget = i;
      if (/희망시기|창업시기|시기/.test(h)) idx.timing = i;
      if (/첫통화/.test(h)) idx.firstCall = i;
      if (/계약여부/.test(h)) idx.contract = i;
      if (/계약완료/.test(h)) idx.contractDate = i;
      if (/상담이력|메모|비고/.test(h)) idx.memo = i;
    });
    if (idx.channel == null || idx.keyword == null) {
      toast('유입채널·키워드 컬럼을 찾지 못했습니다. 표준 양식을 확인해 주세요.', 'err');
      return;
    }
    var added = 0, skipped = 0;
    rows.slice(1).forEach(function (r) {
      var ch = mapChannel(r[idx.channel]);
      var kw = String(r[idx.keyword] || '').trim();
      if (!ch || !kw) { skipped++; return; }
      var ts = idx.ts != null ? parseDate(r[idx.ts]) : null;
      if (!ts || ts > Date.now()) ts = Date.now() - Math.floor(Math.random() * 6 * 3600000);
      var firstCall = idx.firstCall != null ? parseDate(r[idx.firstCall]) : null;
      var isContract = /o|y|계약|완료|true/i.test(String(r[idx.contract] || '')) && !/x|미|없/i.test(String(r[idx.contract] || ''));
      var contractDate = idx.contractDate != null ? parseDate(r[idx.contractDate]) : null;
      if (isContract && !contractDate) contractDate = Math.min(Date.now(), (firstCall || ts) + 18 * R.DAY);
      if (contractDate && contractDate > Date.now()) contractDate = null;
      var region = mapRegion(r[idx.region]);
      var budget = mapBudget(r[idx.budget]);
      var lead = {
        id: 'L' + (80000 + Math.floor(Math.random() * 9999)) + '-UP',
        brandId: brand().id,
        ts: ts, channel: ch, keyword: kw,
        gender: mapGender(r[idx.gender]),
        age: mapAge(r[idx.age]),
        region: region,
        city: R.REGION_BY_ID[region].cities[Math.floor(Math.random() * R.REGION_BY_ID[region].cities.length)],
        type: Math.random() < 0.6 ? 'new' : 'change',
        budget: budget,
        deposit: Math.min(3, budget),
        rent: Math.min(3, Math.floor(Math.random() * 4)),
        income: Math.floor(Math.random() * 4),
        timing: mapTiming(r[idx.timing]),
        grade: contractDate ? 'A' : (budget >= 2 ? 'A' : 'B'),
        status: contractDate ? 'contract' : (firstCall ? 'called' : 'new'),
        firstCall: firstCall,
        contractDate: contractDate,
        leadDays: contractDate && firstCall ? Math.max(1, Math.round((contractDate - firstCall) / R.DAY)) : null,
        name: '업로드 ' + brand().leads.length,
        phone: '010-****-0000',
        memo: String(r[idx.memo] || 'CSV 업로드').slice(0, 90),
        costW: 1,
        added: true
      };
      brand().leads.unshift(lead);
      added++;
    });
    afterDataChange(null);
    if (added) toast(fileName + ' — ' + added + '건 반영' + (skipped ? ' (' + skipped + '건 제외)' : '') + ' · KPI 재계산');
    else toast('반영된 행이 없습니다 (' + skipped + '건 제외)', 'warn');
  }

  function handleCsvFile(file) {
    if (file.size > 4 * 1024 * 1024) { toast('4MB 이하 CSV만 업로드할 수 있습니다', 'warn'); return; }
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var rows = parseCsv(String(reader.result));
        importRows(rows, file.name);
      } catch (e) {
        toast('CSV를 읽지 못했습니다: ' + e.message, 'err');
      }
    };
    reader.readAsText(file, 'utf-8');
  }

  function handleSheetFile(file) {
    if (/\.(xlsx|xls)$/i.test(file.name)) {
      toast('엑셀 파일은 CSV로 저장 후 업로드하거나, 구글 시트 링크로 연동해 주세요', 'warn');
      return;
    }
    handleCsvFile(file);
  }

  /* ======================================================================
     시작
     ====================================================================== */
  function init() {
    bindStatic();
    renderAll();
    setTimeout(function () {
      $$('.kpi-value').forEach(function (el) { state.prevKpi = state.prevKpi || {}; });
    }, 10);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
