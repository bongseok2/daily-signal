// DAILY SIGNAL — Interactive Editorial Dashboard App (GitHub Pages + Mobile PWA + Local Server)
(function () {
  const STUDY = window.__STUDY_DATA__;
  let DATA = window.__BRIEFING_DATA__ || null;
  let serverMode = false;
  const isLocalHost = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  const isHttp = location.protocol === 'http:' || location.protocol === 'https:';

  const LS = {
    theme: 'ds_theme',
    bookmarks: 'ds_bookmarks',
    reads: 'ds_reads',
    notes: 'ds_notes',
    checks: 'ds_re_checks',
    exDone: 'ds_ex_done',
    geminiKey: 'ds_gemini_key'
  };

  const state = {
    category: 'all',
    search: '',
    activeTag: '',
    scenarioId: STUDY.correlationScenarios[0].id,
    zoneId: STUDY.localZones[0].id,
    aiTab: 'exercises',
    exLevel: 'all',
    ytTopic: 'all',
    aucDistrict: 'all',
    edMedia: 'all',
    edTopic: 'all',
    edView: 'list',
    bookmarks: loadJson(LS.bookmarks, {}),
    reads: loadJson(LS.reads, {}),
    notes: loadJson(LS.notes, {}),
    checks: loadJson(LS.checks, {}),
    exDone: loadJson(LS.exDone, {})
  };

  function loadJson(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch { return fallback; }
  }
  function saveJson(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch {}
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(msg, ms = 2800) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.add('hidden'), ms);
  }

  function formatNum(val, decimals = 2) {
    if (val === null || val === undefined || isNaN(val)) return '—';
    return Number(val).toLocaleString('ko-KR', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    });
  }

  function relTime(ts) {
    if (!ts) return '';
    const diff = Math.max(0, Math.floor(Date.now() / 1000) - ts);
    if (diff < 60) return '방금 전';
    if (diff < 3600) return `${Math.floor(diff / 60)}분 전`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}시간 전`;
    return `${Math.floor(diff / 86400)}일 전`;
  }

  // ---------- Theme ----------
  function initTheme() {
    const saved = localStorage.getItem(LS.theme) || 'dark';
    document.documentElement.setAttribute('data-theme', saved);
    updateThemeBtn(saved);
    document.getElementById('btnTheme').addEventListener('click', () => {
      const cur = document.documentElement.getAttribute('data-theme');
      const next = cur === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      localStorage.setItem(LS.theme, next);
      updateThemeBtn(next);
      renderCorrelationGraph();
    });
  }
  function updateThemeBtn(theme) {
    document.getElementById('btnTheme').textContent = theme === 'dark' ? '☀️' : '🌙';
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', theme === 'dark' ? '#0b0e14' : '#f6f3ec');
  }

  // ---------- Data Load (GitHub Pages subpath-safe ./data.json + localhost live server) ----------
  async function initData() {
    const modeBadge = document.getElementById('serverModeBadge');

    if (isHttp && isLocalHost) {
      try {
        const res = await fetch('/api/status', { cache: 'no-store' });
        if (res.ok) {
          const st = await res.json();
          if (st.ok && st.mode === 'server') {
            serverMode = true;
            modeBadge.textContent = 'LIVE 로컬 서버';
          }
        }
      } catch {}
    }

    if (isHttp) {
      if (!serverMode) {
        modeBadge.textContent = '☁️ 클라우드 자동 수집';
      }
      try {
        const dr = await fetch('./data.json?t=' + Date.now(), { cache: 'no-store' });
        if (dr.ok) DATA = await dr.json();
      } catch {}
    } else {
      modeBadge.textContent = '오프라인 파일 모드';
    }

    if (!DATA) {
      DATA = {
        updatedAt: '데이터 없음',
        updatedDateKo: new Date().toLocaleDateString('ko-KR'),
        spread10y3m: null,
        briefingSummary: { regimeLabel: '수집 필요', regimeTone: 'neutral', takeaways: ['데이터를 불러오는 중입니다.'] },
        indicators: [],
        trendingTags: [],
        articles: [],
        errors: []
      };
    }
    renderAll();
  }

  // ---------- Refresh Button ----------
  function initRefresh() {
    const btn = document.getElementById('btnRefresh');
    btn.addEventListener('click', async () => {
      if (serverMode) {
        btn.disabled = true;
        btn.classList.add('spinning');
        showToast('최신 지표와 뉴스를 수집하는 중입니다…', 10000);
        try {
          const res = await fetch('/api/refresh', { method: 'POST' });
          if (!res.ok) throw new Error('HTTP ' + res.status);
          DATA = await res.json();
          renderAll();
          showToast(`업데이트 완료! 지표 ${DATA.indicators.length}개 · 기사 ${DATA.articles.length}건`, 3200);
        } catch (err) {
          showToast('새로고침 실패: ' + err.message, 4000);
        } finally {
          btn.disabled = false;
          btn.classList.remove('spinning');
        }
        return;
      }

      if (isHttp) {
        btn.disabled = true;
        btn.classList.add('spinning');
        try {
          const res = await fetch('./data.json?t=' + Date.now(), { cache: 'no-store' });
          if (!res.ok) throw new Error('HTTP ' + res.status);
          DATA = await res.json();
          renderAll();
          showToast('최신 클라우드 데이터로 갱신했어요! (매일 07:30 · 18:00 자동 업데이트)', 3400);
        } catch (err) {
          showToast('불러오기 실패: ' + err.message, 3500);
        } finally {
          btn.disabled = false;
          btn.classList.remove('spinning');
        }
        return;
      }

      showToast('GitHub Pages에 올리면 매일 07:30·18:00 자동 업데이트됩니다.', 3600);
    });
  }

  // ---------- Mobile Bottom Nav Active Highlight ----------
  function initMobileNav() {
    const items = Array.from(document.querySelectorAll('.mnav-item'));
    items.forEach(a => {
      a.addEventListener('click', () => {
        items.forEach(x => x.classList.remove('active'));
        a.classList.add('active');
      });
    });

    if ('IntersectionObserver' in window) {
      const secs = items.map(a => document.getElementById(a.dataset.sec)).filter(Boolean);
      const io = new IntersectionObserver(entries => {
        entries.forEach(en => {
          if (en.isIntersecting) {
            items.forEach(x => x.classList.toggle('active', x.dataset.sec === en.target.id));
          }
        });
      }, { rootMargin: '-25% 0px -65% 0px' });
      secs.forEach(s => io.observe(s));
    }
  }

  // ---------- Render Hero ----------
  function renderHero() {
    document.getElementById('dateMeta').textContent = DATA.updatedDateKo || '';
    document.getElementById('updatedMeta').textContent = `최근 수집: ${DATA.updatedAt || '—'}`;

    const badge = document.getElementById('regimeBadge');
    const sum = DATA.briefingSummary || {};
    badge.textContent = sum.regimeLabel || '분석 중';
    badge.className = `pill pill-regime tone-${sum.regimeTone || 'neutral'}`;

    const list = document.getElementById('takeawayList');
    list.innerHTML = (sum.takeaways || []).map(t => `<li>${escapeHtml(t)}</li>`).join('');

    const spEl = document.getElementById('statSpread');
    const spHint = document.getElementById('statSpreadHint');
    if (DATA.spread10y3m !== null && DATA.spread10y3m !== undefined) {
      const sign = DATA.spread10y3m > 0 ? '+' : '';
      spEl.textContent = `${sign}${DATA.spread10y3m.toFixed(2)}%p`;
      spEl.style.color = DATA.spread10y3m < 0 ? 'var(--up)' : 'var(--accent-re)';
      spHint.textContent = DATA.spread10y3m < 0 ? '역전 상태 (경기 둔화 경계)' : '정상 구간 (장기 > 단기)';
    } else {
      spEl.textContent = '—';
    }

    document.getElementById('statArticles').textContent = `${(DATA.articles || []).length}건`;
    updateSavedCounter();
  }

  function updateSavedCounter() {
    const bmCount = Object.values(state.bookmarks).filter(Boolean).length;
    const rdCount = Object.values(state.reads).filter(Boolean).length;
    document.getElementById('statSaved').textContent = `${bmCount} / ${rdCount}`;
  }

  // ---------- Render 10 Macro Indicator KPI Cards ----------
  function buildSparklineSvg(points, isUp, idx) {
    if (!points || points.length < 2) return '';
    const w = 180, h = 42, pad = 3;
    const min = Math.min(...points), max = Math.max(...points);
    const span = (max - min) || 1;
    const coords = points.map((v, i) => {
      const x = (i / (points.length - 1)) * w;
      const y = h - pad - ((v - min) / span) * (h - pad * 2);
      return [x.toFixed(1), y.toFixed(1)];
    });
    const linePts = coords.map(c => c.join(',')).join(' ');
    const areaPath = `M 0,${h} L ${coords.map(c => c.join(' ')).join(' L ')} L ${w},${h} Z`;
    const color = isUp ? 'var(--up)' : 'var(--down)';
    const gid = `sg_${idx}`;
    return `
      <svg class="spark-svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${color}" stop-opacity="0.32"></stop>
            <stop offset="100%" stop-color="${color}" stop-opacity="0.0"></stop>
          </linearGradient>
        </defs>
        <path d="${areaPath}" fill="url(#${gid})"></path>
        <polyline fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="${linePts}"></polyline>
      </svg>`;
  }

  function renderIndicators() {
    const grid = document.getElementById('indicatorGrid');
    const items = DATA.indicators || [];
    if (!items.length) {
      grid.innerHTML = '<div class="empty-state">수집된 거시지표가 없습니다.</div>';
      return;
    }
    grid.innerHTML = items.map((it, idx) => {
      const d1 = Number(it.changePct1d || 0);
      const dm = Number(it.changePct1m || 0);
      const cls = d1 > 0 ? 'delta-up' : (d1 < 0 ? 'delta-down' : 'delta-flat');
      const arrow = d1 > 0 ? '▲' : (d1 < 0 ? '▼' : '—');
      const signM = dm > 0 ? '+' : '';
      return `
        <article class="kpi-card" data-symbol="${escapeHtml(it.symbol)}" tabindex="0" role="button" aria-label="${escapeHtml(it.name)} 상세 설명 열기">
          <div>
            <div class="kpi-top">
              <div class="kpi-name">${escapeHtml(it.name)}</div>
              <div class="kpi-short">${escapeHtml(it.short)}</div>
            </div>
            <div class="kpi-price">${formatNum(it.price, it.decimals)}<span class="kpi-unit">${escapeHtml(it.unit)}</span></div>
            <div class="kpi-deltas">
              <span class="${cls}">${arrow} ${Math.abs(d1).toFixed(2)}%</span>
              <span class="delta-1m">1M ${signM}${dm.toFixed(1)}%</span>
            </div>
          </div>
          ${buildSparklineSvg(it.sparkline, d1 >= 0, idx)}
        </article>`;
    }).join('');

    grid.querySelectorAll('.kpi-card').forEach(card => {
      const open = () => openIndicatorDrawer(card.dataset.symbol);
      card.addEventListener('click', open);
      card.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
    });
  }

  function openIndicatorDrawer(symbol) {
    const ind = (DATA.indicators || []).find(i => i.symbol === symbol);
    const guide = STUDY.indicatorGuide[symbol];
    if (!guide) return;

    document.getElementById('drawerSymbol').textContent = `${ind ? ind.short : symbol} · STUDY GUIDE`;
    const priceHtml = ind
      ? `<div class="drawer-metric">${formatNum(ind.price, ind.decimals)} <span style="font-size:15px;color:var(--text-muted)">${escapeHtml(ind.unit)}</span>
         <span style="font-size:14px;margin-left:8px" class="${ind.changePct1d >= 0 ? 'delta-up' : 'delta-down'}">${ind.changePct1d >= 0 ? '▲' : '▼'} ${Math.abs(ind.changePct1d).toFixed(2)}%</span></div>`
      : '';

    document.getElementById('drawerBody').innerHTML = `
      <h3>${escapeHtml(guide.name)}</h3>
      ${priceHtml}
      <p style="font-size:14px;color:var(--text-muted);margin:0 0 12px">${escapeHtml(guide.shortDesc)}</p>
      <div class="drawer-section"><h4>왜 매일 봐야 할까요?</h4><p>${escapeHtml(guide.whyWatch)}</p></div>
      <div class="drawer-section"><h4 style="color:var(--up)">▲ 상승할 때의 의미</h4><p>${escapeHtml(guide.upEffect)}</p></div>
      <div class="drawer-section"><h4 style="color:var(--down)">▼ 하락할 때의 의미</h4><p>${escapeHtml(guide.downEffect)}</p></div>
      <div class="drawer-section"><h4 style="color:var(--accent-re)">🏢 한국 부동산 연결고리</h4><p>${escapeHtml(guide.reLink)}</p></div>
    `;
    document.getElementById('drawerOverlay').classList.remove('hidden');
    document.getElementById('indicatorDrawer').classList.remove('hidden');
  }

  function closeDrawer() {
    document.getElementById('drawerOverlay').classList.add('hidden');
    document.getElementById('indicatorDrawer').classList.add('hidden');
  }

  // ---------- Interactive Correlation Domino Simulator ----------
  function renderScenarioButtons() {
    const wrap = document.getElementById('scenarioButtons');
    wrap.innerHTML = STUDY.correlationScenarios.map(sc => `
      <button class="scenario-btn ${sc.id === state.scenarioId ? 'active' : ''}" data-sc="${escapeHtml(sc.id)}">
        ${escapeHtml(sc.title)}
      </button>
    `).join('');
    wrap.querySelectorAll('.scenario-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.scenarioId = btn.dataset.sc;
        renderScenarioButtons();
        renderCorrelationGraph();
      });
    });
  }

  function renderCorrelationGraph() {
    const sc = STUDY.correlationScenarios.find(s => s.id === state.scenarioId) || STUDY.correlationScenarios[0];
    const nodes = STUDY.correlationNodes;
    const nodeById = Object.fromEntries(nodes.map(n => [n.id, n]));
    const isLight = document.documentElement.getAttribute('data-theme') === 'light';

    const dirColor = {
      up: isLight ? '#d93838' : '#ff6b6b',
      down: isLight ? '#1c7ed6' : '#4dabf7',
      warn: isLight ? '#c97a08' : '#f5a623'
    };
    const dirIcon = { up: '▲', down: '▼', warn: '◆' };

    const cardFill = isLight ? '#ffffff' : '#161d2b';
    const textMain = isLight ? '#1c1815' : '#f3efe6';
    const textSub = isLight ? '#6b635b' : '#9aa4b8';

    const edgesSvg = sc.edges.map(e => {
      const a = nodeById[e.from], b = nodeById[e.to];
      if (!a || !b) return '';
      const dx = b.x - a.x, dy = b.y - a.y;
      const dist = Math.hypot(dx, dy) || 1;
      const ux = dx / dist, uy = dy / dist;
      const x1 = a.x + ux * 86, y1 = a.y + uy * 44;
      const x2 = b.x - ux * 88, y2 = b.y - uy * 46;
      const stroke = e.sign === '+' ? dirColor.up : dirColor.down;
      const marker = e.sign === '+' ? 'url(#arrUp)' : 'url(#arrDown)';
      return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"
        stroke="${stroke}" stroke-width="2.6" class="edge-flow" marker-end="${marker}" opacity="0.9"></line>`;
    }).join('');

    const nodesSvg = nodes.map(n => {
      const st = sc.nodeStates[n.id] || { dir: 'warn', note: '중립' };
      const col = dirColor[st.dir] || dirColor.warn;
      const ic = dirIcon[st.dir] || '•';
      const rw = 172, rh = 86;
      const rx = n.x - rw / 2, ry = n.y - rh / 2;
      return `
        <g transform="translate(${rx}, ${ry})">
          <rect width="${rw}" height="${rh}" rx="12" fill="${cardFill}" stroke="${col}" stroke-width="2"></rect>
          <rect width="${rw}" height="24" rx="12" fill="${col}" opacity="0.16"></rect>
          <text x="${rw / 2}" y="16" text-anchor="middle" fill="${col}" font-size="11.5" font-weight="700" font-family="Noto Sans KR, sans-serif">${ic} ${escapeHtml(st.note)}</text>
          <text x="${rw / 2}" y="49" text-anchor="middle" fill="${textMain}" font-size="14" font-weight="700" font-family="Noto Sans KR, sans-serif">${escapeHtml(n.label)}</text>
          <text x="${rw / 2}" y="70" text-anchor="middle" fill="${textSub}" font-size="11" font-family="JetBrains Mono, monospace">${escapeHtml(n.sub)}</text>
        </g>`;
    }).join('');

    document.getElementById('correlationSvg').innerHTML = `
      <defs>
        <marker id="arrUp" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="${dirColor.up}"></path>
        </marker>
        <marker id="arrDown" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="${dirColor.down}"></path>
        </marker>
      </defs>
      ${edgesSvg}
      ${nodesSvg}
    `;

    document.getElementById('scenarioDetail').innerHTML = `
      <div>
        <span class="pill pill-macro">${escapeHtml(sc.tag)}</span>
        <h4 style="margin-top:8px">${escapeHtml(sc.title)}</h4>
      </div>
      <p class="scenario-summary">${escapeHtml(sc.summary)}</p>
      <ol class="chain-steps">
        ${sc.steps.map((s, i) => `<li><span class="step-num">${i + 1}</span><span>${escapeHtml(s)}</span></li>`).join('')}
      </ol>
      <div class="watch-box"><strong>오늘 함께 볼 지표:</strong> ${escapeHtml(sc.watchToday)}</div>
    `;
  }

  function renderMacroConcepts() {
    const grid = document.getElementById('macroConceptGrid');
    grid.innerHTML = STUDY.macroConcepts.map(c => {
      let liveLine = '';
      if (c.id === 'spread' && DATA.spread10y3m !== null && DATA.spread10y3m !== undefined) {
        const sign = DATA.spread10y3m > 0 ? '+' : '';
        liveLine = `<div class="mono" style="margin-top:10px;font-size:12.5px;color:var(--accent-macro)">현재 실시간: ${sign}${DATA.spread10y3m.toFixed(2)}%p</div>`;
      }
      return `
        <article class="concept-card">
          <span class="pill pill-subtle">${escapeHtml(c.badge)}</span>
          <h4>${escapeHtml(c.title)}</h4>
          <p>${escapeHtml(c.body)}</p>
          ${liveLine}
        </article>`;
    }).join('');
  }

  // ---------- Section 2: 금천·관악 Real Estate ----------
  function renderZones() {
    const tabs = document.getElementById('zoneTabs');
    tabs.innerHTML = STUDY.localZones.map(z => `
      <button class="tab-btn ${z.id === state.zoneId ? 'active' : ''}" data-zone="${escapeHtml(z.id)}">${escapeHtml(z.name)}</button>
    `).join('');
    tabs.querySelectorAll('.tab-btn').forEach(b => {
      b.addEventListener('click', () => { state.zoneId = b.dataset.zone; renderZones(); });
    });

    const z = STUDY.localZones.find(x => x.id === state.zoneId) || STUDY.localZones[0];
    document.getElementById('zoneContent').innerHTML = `
      <div class="zone-header">
        <h3>${escapeHtml(z.name)}</h3>
        <p>${escapeHtml(z.subtitle)}</p>
        <div class="zone-tags">${z.tags.map(t => `<span class="pill pill-re">${escapeHtml(t)}</span>`).join('')}</div>
      </div>
      <div class="zone-cols">
        <div class="zone-box">
          <h4>핵심 구조적 호재 &amp; 특징</h4>
          <ul>${z.catalysts.map(x => `<li>${escapeHtml(x)}</li>`).join('')}</ul>
        </div>
        <div class="zone-box">
          <h4>임장·분석 시 체크포인트</h4>
          <ul>${z.watchpoints.map(x => `<li>${escapeHtml(x)}</li>`).join('')}</ul>
        </div>
      </div>
    `;
  }

  function renderChecklist() {
    const ul = document.getElementById('reChecklist');
    const items = STUDY.reChecklist;
    ul.innerHTML = items.map(it => {
      const on = !!state.checks[it.id];
      return `
        <li class="check-item ${on ? 'checked' : ''}" data-cid="${escapeHtml(it.id)}">
          <input type="checkbox" ${on ? 'checked' : ''} aria-label="${escapeHtml(it.text)}">
          <span>${escapeHtml(it.text)}</span>
        </li>`;
    }).join('');

    const done = items.filter(it => state.checks[it.id]).length;
    document.getElementById('checkProgressText').textContent = `${done} / ${items.length}`;
    document.getElementById('checkProgressFill').style.width = `${Math.round((done / items.length) * 100)}%`;

    ul.querySelectorAll('.check-item').forEach(li => {
      li.addEventListener('click', () => {
        const id = li.dataset.cid;
        state.checks[id] = !state.checks[id];
        saveJson(LS.checks, state.checks);
        renderChecklist();
      });
    });
  }

  // ---------- Section 2B: Auction Radar (금천·관악 경매) ----------
  function renderAuctions() {
    const all = DATA.auctions || [];
    const dists = ['all', '금천구', '관악구', '서울 서남권'];
    const labels = { all: '전체', '금천구': '금천구', '관악구': '관악구', '서울 서남권': '서울 서남권' };

    const bar = document.getElementById('auctionDistrictTabs');
    bar.innerHTML = dists.map(d => {
      const cnt = d === 'all' ? all.length : all.filter(x => x.district === d).length;
      return `<button class="mini-pill ${state.aucDistrict === d ? 'active' : ''}" data-adist="${escapeHtml(d)}">${labels[d]} (${cnt})</button>`;
    }).join('');
    bar.querySelectorAll('.mini-pill').forEach(b => {
      b.addEventListener('click', () => { state.aucDistrict = b.dataset.adist; renderAuctions(); });
    });

    const list = state.aucDistrict === 'all' ? all : all.filter(x => x.district === state.aucDistrict);
    const feed = document.getElementById('auctionFeed');
    if (!list.length) {
      feed.innerHTML = '<div class="empty-state">해당 지역 경매 소식이 아직 없습니다. 우측 공식 경매 사이트에서 실시간 물건을 바로 조회해 보세요.</div>';
    } else {
      feed.innerHTML = list.slice(0, 7).map(a => {
        const bm = !!state.bookmarks[a.id];
        return `
          <article class="auc-card">
            <div class="auc-top">
              <span class="pill pill-re">${escapeHtml(a.district)}</span>
              <span class="news-time">${escapeHtml(relTime(a.ts))}</span>
            </div>
            <a class="auc-title" href="${escapeHtml(a.link)}" target="_blank" rel="noopener noreferrer">${escapeHtml(a.headline)}</a>
            <div class="auc-meta">
              <span>${escapeHtml(a.source)} · ${(a.tags || []).map(t => '#' + escapeHtml(t)).join(' ')}</span>
              <button class="action-btn ${bm ? 'on' : ''}" data-auc-bm="${escapeHtml(a.id)}">${bm ? '★ 저장됨' : '☆ 북마크'}</button>
            </div>
          </article>`;
      }).join('');
      feed.querySelectorAll('[data-auc-bm]').forEach(b => {
        b.addEventListener('click', () => {
          const id = b.dataset.aucBm;
          state.bookmarks[id] = !state.bookmarks[id];
          saveJson(LS.bookmarks, state.bookmarks);
          updateSavedCounter();
          renderAuctions();
        });
      });
    }

    const ag = STUDY.auctionGuide;
    document.getElementById('auctionGuideBox').innerHTML = `
      <div>
        <div style="font-size:12px;font-weight:700;color:var(--text-muted);margin-bottom:8px">🏛️ 금천·관악 관할 법원</div>
        <div class="court-grid">
          ${ag.courts.map(c => `
            <div class="court-box">
              <div class="court-area">${escapeHtml(c.area)}</div>
              <div class="court-name">${escapeHtml(c.court)}</div>
              <div class="court-tip">${escapeHtml(c.tip)}</div>
            </div>`).join('')}
        </div>
      </div>
      <div>
        <div style="font-size:12px;font-weight:700;color:var(--text-muted);margin-bottom:8px">🔎 실시간 경매 물건 원클릭 조회</div>
        <div class="shortcut-grid">
          ${ag.shortcuts.map(s => `
            <a class="shortcut-link" href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer">
              <div class="shortcut-name">${escapeHtml(s.name)} ↗</div>
              <div class="shortcut-desc">${escapeHtml(s.desc)}</div>
            </a>`).join('')}
        </div>
      </div>
      <div class="auc-checks">
        <h4>⚠️ 경매 입찰 전 권리분석 5대 체크</h4>
        <ul>${ag.checks.map(c => `<li>${escapeHtml(c)}</li>`).join('')}</ul>
      </div>
    `;
  }

  // ---------- Section 3: AI & Antigravity Mastery ----------
  function copyText(text, label = '프롬프트가 복사되었습니다!') {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => showToast(label)).catch(() => fallbackCopy(text, label));
    } else {
      fallbackCopy(text, label);
    }
  }
  function fallbackCopy(text, label) {
    const ta = document.createElement('textarea');
    ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); showToast(label); } catch {}
    ta.remove();
  }

  function renderDailyMission() {
    const missions = STUDY.aiMastery.dailyMissions;
    const dayOfYear = Math.floor((Date.now() - new Date(new Date().getFullYear(), 0, 0)) / 86400000);
    const m = missions[dayOfYear % missions.length];
    const el = document.getElementById('dailyMissionBanner');
    el.innerHTML = `
      <div class="mission-copy" style="flex:1;min-width:240px">
        <span class="pill pill-ai">TODAY'S 5-MIN AI MISSION · ${escapeHtml(m.day)}</span>
        <h3>${escapeHtml(m.title)}</h3>
        <p>${escapeHtml(m.goal)}</p>
        <div class="mission-prompt">${escapeHtml(m.prompt)}</div>
      </div>
      <div>
        <button id="btnCopyMission" class="btn btn-primary">📋 미션 프롬프트 복사</button>
      </div>
    `;
    document.getElementById('btnCopyMission').addEventListener('click', () => copyText(m.prompt, '오늘의 미션 프롬프트 복사 완료!'));
  }

  function renderAiTabs() {
    const bar = document.getElementById('aiTabs');
    bar.querySelectorAll('.tab-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.aiTab === state.aiTab);
      b.onclick = () => { state.aiTab = b.dataset.aiTab; renderAiTabs(); };
    });

    const box = document.getElementById('aiTabContent');
    if (state.aiTab === 'exercises') {
      const allEx = STUDY.antigravityExercises || [];
      const doneCnt = allEx.filter(x => state.exDone[x.id]).length;
      const pct = allEx.length ? Math.round((doneCnt / allEx.length) * 100) : 0;
      const filtered = state.exLevel === 'all' ? allEx : allEx.filter(x => String(x.level) === String(state.exLevel));

      box.innerHTML = `
        <div class="ex-toolbar">
          <div class="mini-pill-bar">
            ${[['all', '전체 9'], ['1', 'Lv.1 입문'], ['2', 'Lv.2 실전'], ['3', 'Lv.3 마스터']].map(([lv, lb]) =>
              `<button class="mini-pill ${state.exLevel === lv ? 'active' : ''}" data-ex-lv="${lv}">${lb}</button>`).join('')}
          </div>
          <div class="ex-progress">
            <span class="mono" style="font-size:12.5px;color:var(--accent-ai)">실습 진도 ${doneCnt}/${allEx.length}</span>
            <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
          </div>
        </div>
        <div class="ex-grid">
          ${filtered.map(ex => {
            const done = !!state.exDone[ex.id];
            return `
              <article class="ex-card ${done ? 'done' : ''}">
                <div class="ex-top">
                  <span class="pill pill-ai">${escapeHtml(ex.levelLabel)}</span>
                  <span class="pill pill-subtle">${escapeHtml(ex.feature)}</span>
                </div>
                <h4 class="ex-title">${escapeHtml(ex.title)}</h4>
                <p class="ex-goal">${escapeHtml(ex.goal)}</p>
                <div class="ex-prompt">${escapeHtml(ex.prompt)}</div>
                <div class="ex-expected">💡 완료 시: ${escapeHtml(ex.expected)}</div>
                <div class="ex-actions">
                  <button class="btn btn-sm btn-primary" data-copy-ex="${escapeHtml(ex.id)}">📋 프롬프트 복사</button>
                  <button class="btn btn-sm ${done ? 'btn-ghost' : ''}" data-done-ex="${escapeHtml(ex.id)}">${done ? '✓ 완료됨' : '실습 완료 체크'}</button>
                </div>
              </article>`;
          }).join('')}
        </div>`;

      box.querySelectorAll('[data-ex-lv]').forEach(b => {
        b.addEventListener('click', () => { state.exLevel = b.dataset.exLv; renderAiTabs(); });
      });
      box.querySelectorAll('[data-copy-ex]').forEach(b => {
        b.addEventListener('click', () => {
          const ex = allEx.find(x => x.id === b.dataset.copyEx);
          if (ex) copyText(ex.prompt, '실습 프롬프트 복사 완료! Antigravity에 바로 붙여넣어 해보세요.');
        });
      });
      box.querySelectorAll('[data-done-ex]').forEach(b => {
        b.addEventListener('click', () => {
          const id = b.dataset.doneEx;
          state.exDone[id] = !state.exDone[id];
          saveJson(LS.exDone, state.exDone);
          renderAiTabs();
        });
      });
    } else if (state.aiTab === 'changelog') {
      const releases = DATA.changelog || [];
      if (!releases.length) {
        box.innerHTML = '<div class="empty-state">Antigravity 공식 업데이트 내역을 아직 불러오지 못했습니다. 새로고침을 눌러보세요.</div>';
      } else {
        box.innerHTML = `<div class="cl-list">${releases.map((r, i) => `
          <article class="cl-card">
            <div class="cl-head">
              <div><span class="cl-ver">${escapeHtml(r.version)}</span> ${i === 0 ? '<span class="pill pill-ai" style="margin-left:6px">LATEST</span>' : ''}</div>
              <span class="cl-date">${escapeHtml(r.date)}</span>
            </div>
            <h4 class="cl-title">${escapeHtml(r.title)}</h4>
            <p class="cl-summary">${escapeHtml(r.summary)}</p>
            ${(r.highlights && r.highlights.length) ? `<ul class="cl-bullets">${r.highlights.map(h => `<li>${escapeHtml(h)}</li>`).join('')}</ul>` : ''}
            <div class="cl-foot">
              <button class="btn btn-sm btn-primary" data-copy-cl="${i}">📋 이 신기능 1분 실습 프롬프트 복사</button>
              <a class="btn btn-sm btn-ghost" href="${escapeHtml(r.url)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none">공식 체인지로그 ↗</a>
            </div>
          </article>`).join('')}</div>`;
        box.querySelectorAll('[data-copy-cl]').forEach(b => {
          b.addEventListener('click', () => {
            const r = releases[Number(b.dataset.copyCl)];
            const pr = `Antigravity ${r.version}에 새로 나온 기능("${r.title}")을 초보자도 이해하기 쉽게 한국어로 설명해 주고, 내가 지금 당장 따라 해볼 수 있는 1분 실습 예제를 알려줘.`;
            copyText(pr, `${r.version} 신기능 학습 프롬프트가 복사되었습니다!`);
          });
        });
      }
    } else if (state.aiTab === 'youtube') {
      const vids = DATA.videos || [];
      const filtered = state.ytTopic === 'all' ? vids : vids.filter(v => v.topic === state.ytTopic);
      box.innerHTML = `
        <div class="yt-toolbar">
          <div class="mini-pill-bar">
            ${[['all', `전체 (${vids.length})`], ['antigravity', '안티그래비티'], ['agent', 'AI 에이전트']].map(([tp, lb]) =>
              `<button class="mini-pill ${state.ytTopic === tp ? 'active' : ''}" data-yt-tp="${tp}">${lb}</button>`).join('')}
          </div>
          <a class="link-more" href="https://www.youtube.com/results?search_query=%EA%B5%AC%EA%B8%80+%EC%95%88%ED%8B%B0%EA%B7%B8%EB%9E%98%EB%B9%84%ED%8B%B0+%EC%82%AC%EC%9A%A9%EB%B2%95" target="_blank" rel="noopener noreferrer">유튜브에서 더 보기 ↗</a>
        </div>
        ${filtered.length ? `<div class="yt-grid">${filtered.map(v => `
          <a class="yt-card" href="${escapeHtml(v.url)}" target="_blank" rel="noopener noreferrer">
            <div class="yt-thumb-wrap">
              <img class="yt-thumb" src="${escapeHtml(v.thumb)}" alt="${escapeHtml(v.title)}" loading="lazy">
              <div class="yt-play">▶</div>
              ${v.duration ? `<span class="yt-dur">${escapeHtml(v.duration)}</span>` : ''}
            </div>
            <div class="yt-body">
              <span class="pill pill-ai" style="align-self:flex-start">${escapeHtml(v.topicLabel)}</span>
              <div class="yt-title">${escapeHtml(v.title)}</div>
              <div class="yt-meta"><span>${escapeHtml(v.channel)}</span><span>${escapeHtml(v.published)}</span></div>
            </div>
          </a>`).join('')}</div>` : '<div class="empty-state">수집된 유튜브 영상이 없습니다.</div>'}`;
      box.querySelectorAll('[data-yt-tp]').forEach(b => {
        b.addEventListener('click', () => { state.ytTopic = b.dataset.ytTp; renderAiTabs(); });
      });
    } else if (state.aiTab === 'commands') {
      box.innerHTML = `<div class="cmd-grid">${STUDY.aiMastery.slashCommands.map(c => `
        <article class="cmd-card">
          <div class="cmd-code">${escapeHtml(c.cmd)}</div>
          <div class="cmd-title">${escapeHtml(c.title)}</div>
          <p class="cmd-desc">${escapeHtml(c.desc)}</p>
          <div class="cmd-when">언제 쓰나: ${escapeHtml(c.when)}</div>
        </article>`).join('')}</div>`;
    } else {
      box.innerHTML = `
        <div class="recipe-list">${STUDY.aiMastery.promptRecipes.map((r, i) => `
          <article class="recipe-card">
            <div class="recipe-head">
              <h4>${escapeHtml(r.title)}</h4>
              <button class="btn btn-sm" data-copy-recipe="${i}">📋 고수 프롬프트 복사</button>
            </div>
            <div class="recipe-compare">
              <div class="recipe-box recipe-bad"><span class="recipe-tag">BEFORE · 막연한 지시</span>${escapeHtml(r.bad)}</div>
              <div class="recipe-box recipe-good"><span class="recipe-tag">AFTER · 에이전트 최적화 지시</span>${escapeHtml(r.good)}</div>
            </div>
          </article>`).join('')}</div>
        <h4 style="margin:22px 0 12px;font-size:16px">🧠 AI 에이전트 마스터 5대 원칙</h4>
        <div class="secrets-grid">${STUDY.aiMastery.agentSecrets.map(s => `
          <article class="secret-card">
            <div class="secret-num">${escapeHtml(s.num)}</div>
            <h4>${escapeHtml(s.title)}</h4>
            <p>${escapeHtml(s.desc)}</p>
          </article>`).join('')}</div>`;
      box.querySelectorAll('[data-copy-recipe]').forEach(b => {
        b.addEventListener('click', () => {
          const r = STUDY.aiMastery.promptRecipes[Number(b.dataset.copyRecipe)];
          copyText(r.good, '고수 프롬프트가 복사되었습니다!');
        });
      });
    }
  }

  // ---------- Section 4: Editorial Reading Lounge (사설 모아보기) ----------
  function renderEditorials() {
    const all = DATA.editorials || [];
    const mediaTabs = [
      { id: 'all',   label: '전체' },
      { id: 'econ',  label: '💹 경제지' },
      { id: 'major', label: '🗞️ 종합지' },
      { id: 'other', label: '🌐 IT·기타' },
      { id: 'saved', label: '⭐ 북마크' }
    ];
    const topicTabs = [
      { id: 'all',     label: '전체 주제' },
      { id: 'econ',    label: '경제·금리' },
      { id: 're',      label: '부동산' },
      { id: 'ai',      label: 'AI·테크' },
      { id: 'society', label: '정치·사회' }
    ];

    const mBar = document.getElementById('edMediaTabs');
    mBar.innerHTML = mediaTabs.map(m => {
      const cnt = m.id === 'all' ? all.length
        : m.id === 'saved' ? all.filter(x => state.bookmarks[x.id]).length
        : all.filter(x => x.mediaGroup === m.id).length;
      return `<button class="cat-btn ${state.edMedia === m.id ? 'active' : ''}" data-edm="${m.id}">${m.label}<span class="cat-count">${cnt}</span></button>`;
    }).join('');
    mBar.querySelectorAll('[data-edm]').forEach(b => {
      b.addEventListener('click', () => { state.edMedia = b.dataset.edm; renderEditorials(); });
    });

    const tBar = document.getElementById('edTopicTabs');
    tBar.innerHTML = topicTabs.map(t => `<button class="mini-pill ${state.edTopic === t.id ? 'active' : ''}" data-edt="${t.id}">${t.label}</button>`).join('');
    tBar.querySelectorAll('[data-edt]').forEach(b => {
      b.addEventListener('click', () => { state.edTopic = b.dataset.edt; renderEditorials(); });
    });

    document.querySelectorAll('#edViewToggle .vbtn').forEach(b => {
      b.classList.toggle('active', b.dataset.edView === state.edView);
      b.onclick = () => { state.edView = b.dataset.edView; renderEditorials(); };
    });

    const filtered = all.filter(e => {
      if (state.edMedia === 'saved' && !state.bookmarks[e.id]) return false;
      if (state.edMedia !== 'all' && state.edMedia !== 'saved' && e.mediaGroup !== state.edMedia) return false;
      if (state.edTopic !== 'all' && e.topic !== state.edTopic) return false;
      return true;
    });

    const container = document.getElementById('editorialContainer');
    container.className = state.edView === 'card' ? 'editorial-cards' : 'editorial-list';
    if (!filtered.length) {
      container.innerHTML = '<div class="empty-state">선택한 조건의 사설이 없습니다. 필터를 변경해 보세요.</div>';
      return;
    }

    container.innerHTML = filtered.map(e => {
      const bm = !!state.bookmarks[e.id];
      const rd = !!state.reads[e.id];
      const note = state.notes[e.id] || '';
      return `
        <article class="ed-row ${rd ? 'is-read' : ''}" data-eid="${escapeHtml(e.id)}">
          <div class="ed-row-main">
            <div class="ed-row-left">
              <span class="ed-source-badge ed-mg-${escapeHtml(e.mediaGroup)}">${escapeHtml(e.source)}</span>
              <span class="pill pill-subtle">${escapeHtml(e.topicLabel)}</span>
              <a class="ed-title" href="${escapeHtml(e.link)}" target="_blank" rel="noopener noreferrer">${escapeHtml(e.headline)}</a>
            </div>
            <div class="ed-row-right">
              <span class="news-time">${escapeHtml(relTime(e.ts))}</span>
              <button class="action-btn ${bm ? 'on' : ''}" data-ed-act="bm">${bm ? '★' : '☆'}</button>
              <button class="action-btn ${rd ? 'read-on' : ''}" data-ed-act="rd">${rd ? '✓ 읽음' : '읽음'}</button>
              <button class="action-btn ${note ? 'on' : ''}" data-ed-act="note">📝${note ? ' 메모' : ''}</button>
            </div>
          </div>
          <div class="note-box ${note ? '' : 'hidden'}">
            <textarea placeholder="이 사설의 핵심 주장과 내 생각·반론을 한 줄로 남겨보세요…">${escapeHtml(note)}</textarea>
          </div>
        </article>`;
    }).join('');

    container.querySelectorAll('.ed-row').forEach(row => {
      const id = row.dataset.eid;
      row.querySelector('[data-ed-act="bm"]').addEventListener('click', () => {
        state.bookmarks[id] = !state.bookmarks[id];
        saveJson(LS.bookmarks, state.bookmarks);
        updateSavedCounter();
        renderEditorials();
      });
      row.querySelector('[data-ed-act="rd"]').addEventListener('click', () => {
        state.reads[id] = !state.reads[id];
        saveJson(LS.reads, state.reads);
        updateSavedCounter();
        renderEditorials();
      });
      const nBox = row.querySelector('.note-box');
      row.querySelector('[data-ed-act="note"]').addEventListener('click', () => {
        nBox.classList.toggle('hidden');
        if (!nBox.classList.contains('hidden')) nBox.querySelector('textarea').focus();
      });
      nBox.querySelector('textarea').addEventListener('input', ev => {
        state.notes[id] = ev.target.value;
        saveJson(LS.notes, state.notes);
      });
    });
  }

  // ---------- Spotlights ----------
  function renderSpotlights() {
    const arts = DATA.articles || [];
    const reArts = arts.filter(a => a.category === 'local_re' || a.category === 'seoul_re').slice(0, 3);
    const aiArts = arts.filter(a => a.category === 'ai').slice(0, 3);

    const draw = (elId, list, pillCls) => {
      const el = document.getElementById(elId);
      if (!list.length) { el.innerHTML = '<div class="empty-state">관련 기사가 아직 없습니다.</div>'; return; }
      el.innerHTML = list.map(a => `
        <a class="spot-card" href="${escapeHtml(a.link)}" target="_blank" rel="noopener noreferrer">
          <div>
            <span class="pill ${pillCls}">${escapeHtml(a.catLabel)}</span>
            <div class="spot-title" style="margin-top:8px">${escapeHtml(a.headline)}</div>
          </div>
          <div class="spot-meta"><span>${escapeHtml(a.source)}</span><span class="mono">${escapeHtml(relTime(a.ts))}</span></div>
        </a>`).join('');
    };

    draw('reSpotlight', reArts, 'pill-re');
    draw('aiSpotlight', aiArts, 'pill-ai');

    document.querySelectorAll('[data-jump-cat]').forEach(a => {
      a.onclick = () => {
        state.category = a.dataset.jumpCat;
        state.activeTag = '';
        renderNewsroom();
      };
    });
  }

  // ---------- Section 4: Newsroom ----------
  const CATS = [
    { id: 'all',      label: '전체' },
    { id: 'ai',       label: '🤖 AI·에이전트' },
    { id: 'local_re', label: '🏢 금천·관악' },
    { id: 'seoul_re', label: '🏙️ 서울 부동산' },
    { id: 'macro',    label: '💹 경제·금리' },
    { id: 'saved',    label: '⭐ 북마크' }
  ];

  function pillClassForCat(cat) {
    if (cat === 'ai') return 'pill-ai';
    if (cat === 'local_re' || cat === 'seoul_re') return 'pill-re';
    return 'pill-macro';
  }

  function renderNewsroom() {
    const arts = DATA.articles || [];
    const tabs = document.getElementById('categoryTabs');
    tabs.innerHTML = CATS.map(c => {
      const cnt = c.id === 'all' ? arts.length
        : c.id === 'saved' ? arts.filter(a => state.bookmarks[a.id]).length
        : arts.filter(a => a.category === c.id).length;
      return `<button class="cat-btn ${state.category === c.id ? 'active' : ''}" data-cat="${c.id}">
        ${c.label}<span class="cat-count">${cnt}</span></button>`;
    }).join('');
    tabs.querySelectorAll('.cat-btn').forEach(b => {
      b.addEventListener('click', () => { state.category = b.dataset.cat; renderNewsroom(); });
    });

    const tWrap = document.getElementById('trendingTags');
    tWrap.innerHTML = (DATA.trendingTags || []).map(t => `
      <button class="tag-chip ${state.activeTag === t.tag ? 'active' : ''}" data-tag="${escapeHtml(t.tag)}">
        #${escapeHtml(t.tag)} <span class="mono" style="opacity:.65">${t.count}</span>
      </button>`).join('');
    tWrap.querySelectorAll('.tag-chip').forEach(b => {
      b.addEventListener('click', () => {
        state.activeTag = state.activeTag === b.dataset.tag ? '' : b.dataset.tag;
        renderNewsroom();
      });
    });

    const q = state.search.trim().toLowerCase();
    const filtered = arts.filter(a => {
      if (state.category === 'saved' && !state.bookmarks[a.id]) return false;
      if (state.category !== 'all' && state.category !== 'saved' && a.category !== state.category) return false;
      if (state.activeTag && !(a.tags || []).includes(state.activeTag)) return false;
      if (q) {
        const hay = `${a.headline} ${a.source} ${(a.tags || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const grid = document.getElementById('newsGrid');
    if (!filtered.length) {
      grid.innerHTML = '<div class="empty-state">조건에 맞는 기사가 없습니다. 필터나 검색어를 조정해 보세요.</div>';
      return;
    }

    grid.innerHTML = filtered.slice(0, 48).map(a => {
      const bm = !!state.bookmarks[a.id];
      const rd = !!state.reads[a.id];
      const note = state.notes[a.id] || '';
      return `
        <article class="news-card ${rd ? 'is-read' : ''}" data-aid="${escapeHtml(a.id)}">
          <div class="news-card-top">
            <span class="pill ${pillClassForCat(a.category)}">${escapeHtml(a.catLabel)}</span>
            <span class="news-time">${escapeHtml(relTime(a.ts))}</span>
          </div>
          <a class="news-headline" href="${escapeHtml(a.link)}" target="_blank" rel="noopener noreferrer">${escapeHtml(a.headline)}</a>
          <div class="news-source">${escapeHtml(a.source)} · <span class="mono">${escapeHtml(a.pubDate)}</span></div>
          <div class="news-tags">${(a.tags || []).map(t => `<span class="mini-tag">#${escapeHtml(t)}</span>`).join('')}</div>
          <div class="news-actions">
            <button class="action-btn ${bm ? 'on' : ''}" data-act="bm">${bm ? '★ 저장됨' : '☆ 북마크'}</button>
            <button class="action-btn ${rd ? 'read-on' : ''}" data-act="rd">${rd ? '✓ 읽음' : '읽음 표시'}</button>
            <button class="action-btn ${note ? 'on' : ''}" data-act="note">📝 메모${note ? ' 있음' : ''}</button>
          </div>
          <div class="note-box ${note ? '' : 'hidden'}">
            <textarea placeholder="이 기사에서 배운 점, 내 투자·업무 아이디어를 메모하세요…">${escapeHtml(note)}</textarea>
          </div>
        </article>`;
    }).join('');

    grid.querySelectorAll('.news-card').forEach(card => {
      const id = card.dataset.aid;
      card.querySelector('[data-act="bm"]').addEventListener('click', () => {
        state.bookmarks[id] = !state.bookmarks[id];
        saveJson(LS.bookmarks, state.bookmarks);
        updateSavedCounter();
        renderNewsroom();
      });
      card.querySelector('[data-act="rd"]').addEventListener('click', () => {
        state.reads[id] = !state.reads[id];
        saveJson(LS.reads, state.reads);
        updateSavedCounter();
        renderNewsroom();
      });
      const noteBox = card.querySelector('.note-box');
      card.querySelector('[data-act="note"]').addEventListener('click', () => {
        noteBox.classList.toggle('hidden');
        if (!noteBox.classList.contains('hidden')) noteBox.querySelector('textarea').focus();
      });
      noteBox.querySelector('textarea').addEventListener('input', e => {
        state.notes[id] = e.target.value;
        saveJson(LS.notes, state.notes);
      });
    });
  }

  // ---------- Optional Gemini AI Summary ----------
  function initGeminiModal() {
    const modal = document.getElementById('aiModal');
    const input = document.getElementById('geminiKeyInput');
    const status = document.getElementById('geminiStatus');

    document.getElementById('btnAiModal').addEventListener('click', () => {
      input.value = localStorage.getItem(LS.geminiKey) || '';
      status.textContent = '';
      modal.classList.remove('hidden');
    });
    document.getElementById('btnCloseAiModal').addEventListener('click', () => modal.classList.add('hidden'));
    modal.addEventListener('click', e => { if (e.target === modal) modal.classList.add('hidden'); });

    document.getElementById('btnClearGemini').addEventListener('click', () => {
      localStorage.removeItem(LS.geminiKey);
      input.value = '';
      status.textContent = '저장된 API 키를 삭제했습니다.';
    });

    document.getElementById('btnSaveRunGemini').addEventListener('click', async () => {
      const key = input.value.trim();
      if (!key) { status.textContent = 'API 키를 입력해 주세요.'; return; }
      localStorage.setItem(LS.geminiKey, key);
      status.textContent = 'Gemini로 오늘의 브리핑을 요약하는 중…';
      try {
        const indStr = (DATA.indicators || []).map(i => `${i.name}: ${i.price}${i.unit} (${i.changePct1d}%)`).join(', ');
        const topNews = (DATA.articles || []).slice(0, 15).map(a => `[${a.catLabel}] ${a.headline}`).join('\n');
        const prompt = `당신은 한국의 예리한 거시경제·부동산(금천/관악)·AI 에이전트 전문 애널리스트입니다. 아래 실시간 지표와 오늘의 헤드라인을 바탕으로 한국어 4줄 핵심 모닝 브리핑을 작성해 주세요.\n\n[지표]\n${indStr}\n\n[최신 헤드라인]\n${topNews}`;

        const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(key)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
        });
        if (!resp.ok) throw new Error('API 응답 오류 (' + resp.status + ')');
        const out = await resp.json();
        const text = out?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!text) throw new Error('요약 텍스트를 받지 못했습니다.');

        const box = document.getElementById('aiSummaryBox');
        box.textContent = '✨ Gemini AI 오늘의 심층 브리핑\n\n' + text.trim();
        box.classList.remove('hidden');
        modal.classList.add('hidden');
        showToast('Gemini AI 요약이 상단 브리핑 카드에 반영되었습니다!');
      } catch (err) {
        status.textContent = '실패: ' + err.message;
      }
    });
  }

  function renderAll() {
    renderHero();
    renderIndicators();
    renderScenarioButtons();
    renderCorrelationGraph();
    renderMacroConcepts();
    renderZones();
    renderChecklist();
    renderAuctions();
    renderDailyMission();
    renderAiTabs();
    renderSpotlights();
    renderEditorials();
    renderNewsroom();
  }

  // ---------- Wire Global Events ----------
  document.addEventListener('DOMContentLoaded', () => {
    initTheme();
    initRefresh();
    initMobileNav();
    initGeminiModal();

    document.getElementById('btnCloseDrawer').addEventListener('click', closeDrawer);
    document.getElementById('drawerOverlay').addEventListener('click', closeDrawer);
    document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeDrawer(); document.getElementById('aiModal').classList.add('hidden'); } });

    const sInput = document.getElementById('searchInput');
    const sClear = document.getElementById('btnClearSearch');
    sInput.addEventListener('input', () => {
      state.search = sInput.value;
      sClear.classList.toggle('hidden', !state.search);
      renderNewsroom();
    });
    sClear.addEventListener('click', () => {
      sInput.value = ''; state.search = ''; sClear.classList.add('hidden'); renderNewsroom();
    });

    initData();
  });
})();
