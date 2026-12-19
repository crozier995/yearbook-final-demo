/* season.js — 赛季优化：条件 + 基准日 → 180ms 防抖调用 /api/optimize-season，
   渲染复用路线图（SVG）、legs 卡、周负荷条、复用率、落选表。 */

import { api, isAbort } from './api.js';
import * as ui from './ui.js';

const REUSE_MODE_LABELS = {
  adapt: '改写复用',
  rebuild: '需重构',
  'original-only': '原创隔离'
};

function controlTemplate(asOf, ctx) {
  const embedded = !!(ctx && ctx.embedded);
  const head = embedded
    ? ''
    : `
    <div class="view-head">
      <div class="view-head__title">
        <span class="num-lg" aria-hidden="true">03</span>
        <h1>赛季优化</h1>
        <span class="view-head__sub">共享底稿 · 串赛复用 · 工时与复用率为本机估计</span>
      </div>
      <div class="btn-row">
        <button class="btn btn--sm btn--ghost" type="button" data-act="recalc">立即重算</button>
      </div>
    </div>`;
  const condPanel = embedded
    ? ''
    : `
      <div class="col">
        <section class="panel" aria-labelledby="h-cond">
          <div class="panel__head">
            <div class="panel__title"><span class="num" aria-hidden="true">01</span><h2 id="h-cond">推演条件</h2></div>
            <span class="panel__hint">改动后 180ms 自动重算</span>
          </div>
          <div class="panel__body">
            <div class="field">
              <label for="s-hours">每周可用工时</label>
              <div class="field__row">
                <input class="range" id="s-hours" type="range" min="5" max="35" step="1" value="8">
                <span class="field__val" data-val="hours" id="s-hours-val">8 h</span>
              </div>
            </div>
            <div class="field">
              <label for="s-team">团队人数</label>
              <select class="select" id="s-team">
                ${[1, 2, 3, 4, 5].map((n) => `<option value="${n}">${n} 人</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label for="s-enroll">学历层次</label>
              <select class="select" id="s-enroll">
                <option value="本科">本科</option>
                <option value="研究生">研究生</option>
                <option value="专科">专科</option>
              </select>
            </div>
            <div class="field">
              <label for="s-goal">赛季目标</label>
              <select class="select" id="s-goal">
                <option value="award_balance">奖项均衡</option>
                <option value="baoyan_max">保研优先</option>
                <option value="fast_win">快速完赛</option>
              </select>
            </div>
            <div class="field">
              <label for="s-asof">推演基准日</label>
              <input class="input" id="s-asof" type="date" value="${ui.escapeHtml(asOf)}">
            </div>
            <div>
              <label class="switch">
                <input type="checkbox" id="s-cross" checked>
                <span class="switch__box" aria-hidden="true"></span>
                <span>可跨校组队</span>
              </label>
              <label class="switch">
                <input type="checkbox" id="s-advisor" checked>
                <span class="switch__box" aria-hidden="true"></span>
                <span>有指导教师</span>
              </label>
              <label class="switch">
                <input type="checkbox" id="s-online">
                <span class="switch__box" aria-hidden="true"></span>
                <span>仅参加线上赛</span>
              </label>
            </div>
            <div data-ref="msg"></div>
          </div>
        </section>
      </div>`;
  return `
    ${head}
    <div class="${embedded ? 'layout' : 'layout layout--split'}">
      ${condPanel}
      <div class="col" data-ref="result"></div>
    </div>
  `;
}

function routeSvg(plan) {
  const legs = Array.isArray(plan.legs) ? plan.legs : [];
  const graph = plan.graph && typeof plan.graph === 'object' ? plan.graph : null;
  const nodes = graph && Array.isArray(graph.nodes) ? graph.nodes : [];
  const edges = graph && Array.isArray(graph.edges) ? graph.edges : [];
  const baseNode = nodes.find((node) => node && (node.kind === 'base' || node.id === 'base'));
  const baseHours = baseNode && Number(baseNode.hours) ? Number(baseNode.hours) : 0;
  const baseLabel = (baseNode && baseNode.label) || '共享底稿';

  const n = Math.max(1, legs.length);
  const width = 660;
  const rowH = 58;
  const height = Math.max(190, 44 + n * rowH);
  const baseX = 14;
  const baseW = 132;
  const baseY = height / 2;
  const legX = 268;
  const legW = width - legX - 12;

  const legNodes = legs.map((leg, index) => {
    const y = n === 1 ? height / 2 : 30 + (index * (height - 60)) / (n - 1);
    const incoming = edges.filter((edge) => edge && edge.to === `leg-${leg.eventId}`);
    const cross = incoming.some((edge) => String(edge.type || '').includes('cross'));
    const reuse = incoming.length > 0 && !cross;
    return { leg, y, cross, reuse, index };
  });

  const C = {
    green: '#277a75',
    greenSoft: '#f0f5f3',
    gold: '#a47d49',
    goldSoft: '#f7f1e6',
    goldLine: '#cfdfda',
    goldFaint: '#e9eeec',
    ink: '#243a3d',
    muted: '#819193'
  };

  const edgeMarkup = legNodes
    .map(({ y, cross, reuse }) => {
      const stroke = cross ? C.green : reuse ? C.goldLine : C.goldFaint;
      const dash = cross ? ' stroke-dasharray="5 4"' : '';
      return `<path d="M${baseX + baseW},${baseY} C ${baseX + baseW + 40},${baseY} ${
        legX - 44
      },${y} ${legX},${y}" fill="none" stroke="${stroke}" stroke-width="1.2"${dash}></path>`;
    })
    .join('');

  const legMarkup = legNodes
    .map(({ leg, y, cross, reuse, index }) => {
      const name = String(leg.name || leg.eventId || '赛事');
      const shortName = name.length > 20 ? `${name.slice(0, 20)}…` : name;
      const status = ui.DATE_STATUS_LABELS[leg.dateStatus] || '待核';
      return `
        <g>
          <rect x="${legX}" y="${y - 17}" width="${legW}" height="34" fill="${C.greenSoft}"
            stroke="${C.goldLine}" stroke-width="1" rx="5"></rect>
          <text x="${legX + 10}" y="${y - 3}" fill="${C.ink}" font-size="11" font-family="inherit">${ui.escapeHtml(
        shortName
      )}</text>
          <text x="${legX + 10}" y="${y + 11}" fill="${C.muted}" font-size="9.5" font-family="inherit">+${ui.fmtHours(
        leg.incrementalHours || 0
      )} · ${status}${cross ? ' · 跨赛复用' : reuse ? ' · 复用底稿' : ''}</text>
          <title>${ui.escapeHtml(name)} · 新增 ${ui.fmtHours(leg.incrementalHours || 0)}</title>
          <text x="${legX - 8}" y="${y + 3}" fill="${C.gold}" font-size="9.5" text-anchor="end" font-family="inherit">${String(
        index + 1
      ).padStart(2, '0')}</text>
        </g>`;
    })
    .join('');

  return `
    <div class="route">
      <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="串赛复用路线图：共享底稿到 ${legs.length} 场赛事的复用关系">
        <rect x="${baseX}" y="${baseY - 19}" width="${baseW}" height="38" fill="${C.goldSoft}"
          stroke="${C.goldLine}" stroke-width="1" rx="5"></rect>
        <text x="${baseX + 10}" y="${baseY - 3}" fill="${C.green}" font-size="11" font-weight="600">${ui.escapeHtml(baseLabel)}</text>
        <text x="${baseX + 10}" y="${baseY + 12}" fill="${C.muted}" font-size="9.5">${
    baseHours ? `总新增 ${baseHours} h` : '底稿资产'
  }</text>
        ${edgeMarkup}
        ${legMarkup}
      </svg>
    </div>`;
}

function loadBars(plan) {
  const weekly = plan.weeklyLoad || {};
  const weeks = Array.isArray(weekly.weeks) ? weekly.weeks : [];
  if (!weeks.length) return '';
  const maxValue = Math.max(...weeks.map((week) => Math.max(Number(week.limit) || 0, Number(week.hours) || 0)), 1);
  const rows = weeks
    .map((week) => {
      const hours = Number(week.hours) || 0;
      const limit = Number(week.limit) || 0;
      const over = limit > 0 && hours > limit;
      const pct = Math.min(100, (hours / maxValue) * 100);
      const limitPct = limit > 0 ? Math.min(100, (limit / maxValue) * 100) : 0;
      return `<div class="loadbar">
        <span class="mono">${ui.escapeHtml(ui.fmtDateShort(week.weekStart))}</span>
        <span class="loadbar__track">
          <span class="loadbar__fill${over ? ' loadbar__fill--over' : ''}" data-w="${pct}"></span>
          ${limit > 0 ? `<span class="loadbar__limit" data-left="${limitPct}"></span>` : ''}
        </span>
        <span class="loadbar__val">${ui.fmtHours(hours)}${limit ? ` / ${ui.fmtNum(limit)}` : ''}</span>
      </div>`;
    })
    .join('');
  return `<div>
    <h4>周负荷</h4>
    <div class="loadbars">${rows}</div>
  </div>`;
}

function legCards(plan) {
  const legs = Array.isArray(plan.legs) ? plan.legs : [];
  if (!legs.length) return '';
  return `<div class="legs">
    ${legs
      .map((leg) => {
        const sources = Array.isArray(leg.reuseSources) ? leg.reuseSources : [];
        const deliverables = Array.isArray(leg.deliverables) ? leg.deliverables : [];
        return `<article class="leg">
          <span class="leg__name">${ui.escapeHtml(leg.name || leg.eventId || '')}</span>
          <div class="leg__meta">
            <span><span class="num">${ui.fmtHours(leg.incrementalHours || 0)}</span> 新增</span>
            <span>从零 ${ui.fmtHours(leg.fromScratchHours || 0)}</span>
            <span class="chip">${ui.DATE_STATUS_LABELS[leg.dateStatus] || '待核'} ${ui.fmtDateShort(leg.deadline)}</span>
          </div>
          ${
            sources.length
              ? `<div class="chain">
                  <span class="dim">复用来源链</span>
                  ${sources
                    .map(
                      (source) => `<span class="chain__row">
                        <span>${ui.escapeHtml(source.label || source.asset || '复用项')}</span>
                        <span class="mono">← ${ui.escapeHtml(source.fromEventId || '底稿')}</span>
                        <span class="mono">省 ${ui.fmtHours(source.hoursSaved || 0)}</span>
                      </span>`
                    )
                    .join('')}
                </div>`
              : '<span class="reasons">无可复用来源（按新建计）</span>'
          }
          ${deliverables.length ? `<div class="chips">${deliverables.map((id) => `<span class="chip">${ui.escapeHtml(id)}</span>`).join('')}</div>` : ''}
          <div class="chips">
            <span class="chip chip--brass">重投核查：${ui.escapeHtml(REUSE_MODE_LABELS[leg.reuseMode] || '改写复用')}</span>
            <span class="chip ${leg.ruleStatus === '已核' ? 'chip--ice' : ''}">规则${ui.escapeHtml(leg.ruleStatus || '待核')}</span>
          </div>
          ${leg.risk ? `<span class="reasons">风险：${ui.escapeHtml(leg.risk)}</span>` : ''}
        </article>`;
      })
      .join('')}
  </div>`;
}

function excludedTable(plan) {
  const excluded = Array.isArray(plan.excluded) ? plan.excluded : [];
  if (!excluded.length) {
    return ui.stateBox('empty', '没有赛事被剔除', '当前条件下候选赛事都可进入串赛。');
  }
  return `<div class="table-wrap">
    <table class="table">
      <colgroup><col class="c-name"><col class="c-code"><col class="c-reason"></colgroup>
      <thead><tr><th scope="col">赛事</th><th scope="col">原因码</th><th scope="col">说明</th></tr></thead>
      <tbody>
        ${excluded
          .map(
            (item) => `<tr class="row-coral">
              <td>${ui.escapeHtml(item.name || item.eventId || '')}</td>
              <td><span class="chip chip--coral">${ui.escapeHtml(ui.EXCLUDE_LABELS[item.code] || item.code || '—')}</span></td>
              <td class="reasons">${ui.escapeHtml(item.reason || '')}</td>
            </tr>`
          )
          .join('')}
      </tbody>
    </table>
  </div>`;
}

export function mount(root, ctx) {
  const session = ctx.session;
  const asOfDefault = (ctx.session.constraints && ctx.session.constraints.asOf) || ctx.store.asOf || ui.todayISO();
  root.innerHTML = controlTemplate(asOfDefault, ctx);
  const q = (selector) => root.querySelector(selector);

  const state = {
    plan: session.plan || null,
    status: session.plan ? 'ok' : 'idle',
    error: '',
    controller: null
  };

  const debouncedRun = ui.debounce(() => run(), 180);

  function constraints() {
    if (ctx.embedded) {
      const c = session.constraints || {};
      return {
        weeklyHours: Number(c.weeklyHours) || 8,
        teamSize: Number(c.teamSize) || 3,
        enrollment: c.enrollment || '本科',
        crossSchool: !!c.crossSchool,
        hasAdvisor: c.hasAdvisor !== false,
        onlineOnly: !!c.onlineOnly,
        goal: c.goal || 'baoyan_max',
        asOf: c.asOf || ui.todayISO()
      };
    }
    return {
      weeklyHours: Number(q('#s-hours').value),
      teamSize: Number(q('#s-team').value),
      enrollment: q('#s-enroll').value,
      crossSchool: q('#s-cross').checked,
      hasAdvisor: q('#s-advisor').checked,
      onlineOnly: q('#s-online').checked,
      goal: q('#s-goal').value,
      asOf: q('#s-asof').value || ui.todayISO()
    };
  }

  function render() {
    const box = q('[data-ref="result"]');
    const msg = q('[data-ref="msg"]');
    if (state.status === 'loading') {
      box.innerHTML = `<section class="panel">${ui.loadingLine('本机重算赛季节奏…')}</section>`;
      if (msg) msg.innerHTML = '';
      return;
    }
    if (state.status === 'error') {
      box.innerHTML = ui.stateBox('error', '赛季优化失败', [
        `原因：${state.error}`,
        '可点右上「立即重算」重试；不影响已保存的上次方案。'
      ]);
      return;
    }
    const plan = state.plan;
    if (!plan) {
      box.innerHTML = ui.stateBox('empty', '尚未推演', '设定基准日与团队条件后，会自动给出串赛路线与周负荷。');
      return;
    }
    const legs = Array.isArray(plan.legs) ? plan.legs : [];
    const notes = Array.isArray(plan.notes) ? plan.notes : [];
    const window = plan.window || {};
    const weekly = plan.weeklyLoad || {};

    const metrics = `
      <div class="metrics">
        <div class="metric"><span class="metric__label">复用率</span><span class="metric__value">${ui.fmtPct(
          plan.reuseRate || 0
        )}</span></div>
        <div class="metric metric--ice"><span class="metric__label">跨赛复用</span><span class="metric__value">${ui.fmtPct(
          plan.crossReuseRate || 0
        )}</span></div>
        <div class="metric"><span class="metric__label">节省工时</span><span class="metric__value">${ui.fmtHours(
          plan.savedHours || 0
        )}<small>/ ${ui.fmtHours(plan.baselineHours || 0)}</small></span></div>
        <div class="metric ${plan.feasible ? '' : 'metric--coral'}"><span class="metric__label">总负荷</span><span class="metric__value">${ui.fmtHours(
      weekly.totalHours || 0
    )}<small>/ ${ui.fmtHours(weekly.capacityHours || 0)}</small></span></div>
      </div>`;

    const suggest = plan.suggestedAsOf;
    const emptyLegs =
      legs.length < 2
        ? ui.stateBox('empty', legs.length ? `本窗口内仅 ${legs.length} 场可行` : '本窗口内没有可行赛事', [
            '串赛至少需要 2 场；可提高每周工时、放宽目标或换更短周期赛事。',
            notes.length ? `说明：${notes.join('；')}` : '暂无更多说明。'
          ]) +
          (suggest
            ? `<div class="btn-row"><button class="btn btn--sm btn--ice" type="button" data-act="use-suggest" data-date="${ui.escapeHtml(
                suggest.asOf
              )}">按 ${ui.fmtDate(suggest.asOf)} 推演（${suggest.deadlinesWithinWindow} 个节点）</button></div>`
            : '')
        : '';

    box.innerHTML = `
      <section class="panel">
        <div class="panel__head">
          <div class="panel__title"><span class="num" aria-hidden="true">02</span><h2>赛季快照</h2></div>
          <div class="chips">
            <span class="chip">基准日 ${ui.fmtDate(plan.asOf)}</span>
            <span class="chip chip--brass">窗口 ${ui.fmtDate(window.start)} → ${ui.fmtDate(window.end)}</span>
            <span class="chip ${plan.feasible ? 'chip--ice' : 'chip--coral'}">${plan.feasible ? '可行' : '不可行'}</span>
          </div>
        </div>
        <div class="panel__body">
          ${metrics}
          ${emptyLegs}
          ${notes.length ? `<div class="warnbox">${notes.map((note) => `<span class="warnbox__item">· ${ui.escapeHtml(note)}</span>`).join('')}</div>` : ''}
        </div>
      </section>

      <section class="panel">
        <div class="panel__head">
          <div class="panel__title"><span class="num" aria-hidden="true">03</span><h2>复用路线图</h2></div>
          <div class="legend">
            <span class="legend__item"><span class="legend__line" aria-hidden="true"></span>实线 = 同题复用</span>
            <span class="legend__item"><span class="legend__line legend__line--dash" aria-hidden="true"></span>虚线 = 跨赛复用</span>
          </div>
        </div>
        <div class="panel__body">
          ${legs.length ? routeSvg(plan) : ui.stateBox('empty', '没有可绘制路线', '需要至少 1 场可行赛事。')}
          ${legCards(plan)}
        </div>
      </section>

      <section class="panel">
        <div class="panel__head">
          <div class="panel__title"><span class="num" aria-hidden="true">04</span><h2>周负荷</h2></div>
          <span class="panel__hint">珊瑚色 = 超过当周上限</span>
        </div>
        <div class="panel__body">
          ${loadBars(plan) || ui.stateBox('empty', '无周负荷数据', '窗口内没有可排期赛事。')}
        </div>
      </section>

      <section class="panel">
        <div class="panel__head">
          <div class="panel__title"><span class="num" aria-hidden="true">05</span><h2>落选表</h2></div>
          <span class="panel__hint">eligibility 只用已核实字段硬裁决</span>
        </div>
        <div class="panel__body">${excludedTable(plan)}</div>
      </section>
    `;

    for (const bar of box.querySelectorAll('.loadbar__fill')) {
      bar.style.width = `${bar.dataset.w || 0}%`;
    }
    for (const mark of box.querySelectorAll('.loadbar__limit')) {
      mark.style.left = `${mark.dataset.left || 0}%`;
    }
  }

  async function run() {
    if (state.controller) state.controller.abort();
    const controller = new AbortController();
    state.controller = controller;
    const payloadConstraints = constraints();
    ctx.store.setAsOf(payloadConstraints.asOf);
    state.status = 'loading';
    render();
    const ingest = session.ingest;
    try {
      const res = await api.optimizeSeason(
        {
          project: {
            name: (ingest && ingest.project && ingest.project.name) || '未命名项目',
            description: (ingest && ingest.project && ingest.project.description) || '',
            ingestedSummary: (ingest && ingest.ingestedSummary) || null
          },
          detectedAssets: (ingest && ingest.project && ingest.project.detectedAssets) || {},
          candidates: [],
          constraints: payloadConstraints
        },
        { signal: controller.signal }
      );
      if (controller.signal.aborted) return;
      state.plan = res;
      session.plan = res;
      // 记住本次生效的条件（含自动修正的基准日），切换 Tab 后不重置。
      if (!session.constraints) session.constraints = {};
      Object.assign(session.constraints, {
        weeklyHours: payloadConstraints.weeklyHours,
        teamSize: payloadConstraints.teamSize,
        enrollment: payloadConstraints.enrollment,
        crossSchool: payloadConstraints.crossSchool,
        hasAdvisor: payloadConstraints.hasAdvisor,
        onlineOnly: payloadConstraints.onlineOnly,
        goal: payloadConstraints.goal,
        asOf: res.asOf || payloadConstraints.asOf
      });
      state.status = 'ok';
      ctx.store.setLastPlan(res, res.asOf || payloadConstraints.asOf);
      render();
      ui.setStatus('赛季方案已更新');
    } catch (err) {
      if (isAbort(err)) return;
      state.status = 'error';
      state.error = ui.errorText(err);
      render();
    }
  }

  const onInput = (event) => {
    const field = event.target;
    if (field.id === 's-hours') {
      const val = q('#s-hours-val');
      if (val) val.textContent = `${field.value} h`;
    }
    if (field.matches('input, select')) debouncedRun();
  };

  const onClick = (event) => {
    const recalc = event.target.closest('[data-act="recalc"]');
    const suggest = event.target.closest('[data-act="use-suggest"]');
    if (!recalc && !suggest) return;
    debouncedRun.cancel();
    if (suggest) {
      const date = suggest.dataset.date;
      const asof = q('#s-asof');
      if (asof) asof.value = date || asof.value;
      if (ctx.embedded) {
        session.constraints = session.constraints || {};
        session.constraints.asOf = date || session.constraints.asOf;
        if (date) ctx.store.setAsOf(date);
      }
    }
    run();
  };

  const panel = q('#s-hours') ? q('#s-hours').closest('.panel') : null;
  if (panel) {
    panel.addEventListener('input', onInput);
    panel.addEventListener('change', onInput);
  }
  root.addEventListener('click', onClick);

  render();
  // 嵌入模式下若已有控制台算出的方案，直接渲染缓存，不重复请求
  if (!(ctx.embedded && session.plan)) run();

  return {
    unmount() {
      debouncedRun.cancel();
      if (state.controller) state.controller.abort();
      if (panel) {
        panel.removeEventListener('input', onInput);
        panel.removeEventListener('change', onInput);
      }
      root.removeEventListener('click', onClick);
    },
    refresh() {
      debouncedRun.cancel();
      run();
    }
  };
}
