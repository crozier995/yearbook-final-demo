/* console.js — 作战台：输入态 / 结果态 两态切换（极简浅色版）
   输入态：居中投喂卡（团队条件默认折叠为一行摘要 + 一键埋雷演示包）
   结果态：顶部一行摘要条 + 单行 5 步完成状态 + 仅渲染当前激活的 1 个 Tab
   （红队评审与改稿 / 赛季推演 / 合规与盲审体检） */

import * as ui from './ui.js';
import { api } from './api.js';
import * as demopack from './demopack.js';
import * as arenaView from './arena.js';
import * as seasonView from './season.js';
import * as complianceView from './compliance.js';
import { mountTimeband } from './timeband.js';

const q = (sel, root = document) => root.querySelector(sel);
const qa = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const esc = ui.escapeHtml;

const STEPS = [
  { key: 'ingest', title: '项目解析' },
  { key: 'match', title: '全库匹配' },
  { key: 'qualify', title: '资格裁决' },
  { key: 'plan', title: '串赛规划' },
  { key: 'checklist', title: '补齐清单' }
];
const STEP_INDEX = Object.fromEntries(STEPS.map((s, i) => [s.key, i]));

const TABS = [
  { id: 'arena', label: '红队评审与改稿' },
  { id: 'season', label: '赛季推演' },
  { id: 'compliance', label: '合规与盲审体检' }
];

const GOAL_OPTIONS = [
  ['baoyan_max', '保研优先'],
  ['fast_win', '快速获奖'],
  ['award_balance', '奖项均衡']
];
const ENROLL_OPTIONS = [
  ['本科', '本科'],
  ['专科', '专科'],
  ['研究生', '研究生'],
  ['非在校', '非在校']
];
const TEAM_SIZES = [1, 2, 3, 4, 5];

function defaultConstraints(store) {
  return {
    weeklyHours: 8,
    teamSize: 3,
    enrollment: '本科',
    goal: 'baoyan_max',
    crossSchool: false,
    hasAdvisor: true,
    onlineOnly: false,
    asOf: (store && store.asOf) || ui.todayISO()
  };
}

function summaryLine(c) {
  const parts = [
    `${c.weeklyHours} h/周`,
    `${c.teamSize} 人`,
    c.enrollment,
    (GOAL_OPTIONS.find((g) => g[0] === c.goal) || [])[1] || c.goal
  ];
  if (c.hasAdvisor) parts.push('有指导教师');
  if (c.crossSchool) parts.push('可跨校');
  if (c.onlineOnly) parts.push('仅线上');
  return parts.join(' · ');
}

function emptyStream() {
  return STEPS.map((s) => ({ ...s, status: 'idle', detail: '', elapsedMs: 0 }));
}

export function mount(host, ctx) {
  const store = ctx.store;
  const state = {
    mode: ctx.session.analysis ? 'results' : 'input',
    files: [],
    fileEntries: [],
    project: { name: '', description: '' },
    constraints: ctx.session.constraints
      ? { ...defaultConstraints(store), ...ctx.session.constraints }
      : defaultConstraints(store),
    stream: emptyStream(),
    activeTab: 'arena',
    tabMounted: {},
    controllers: [],
    analyzing: false,
    demo: false,
    demoIngest: null,
    demoAudit: null,
    band: null
  };

  function readFormConstraints() {
    const c = { ...state.constraints };
    const hours = q('#c-hours');
    const team = q('#c-team');
    const enroll = q('#c-enroll');
    const goal = q('#c-goal');
    const cross = q('#c-cross');
    const advisor = q('#c-advisor');
    const online = q('#c-online');
    const asOf = q('#c-asof');
    if (hours) c.weeklyHours = Number(hours.value) || 8;
    if (team) c.teamSize = Number(team.value) || 3;
    if (enroll) c.enrollment = enroll.value;
    if (goal) c.goal = goal.value;
    if (cross) c.crossSchool = cross.checked;
    if (advisor) c.hasAdvisor = advisor.checked;
    if (online) c.onlineOnly = online.checked;
    if (asOf && asOf.value) c.asOf = asOf.value;
    return c;
  }

  function writeFormConstraints() {
    const c = state.constraints;
    const hours = q('#c-hours');
    const team = q('#c-team');
    const enroll = q('#c-enroll');
    const goal = q('#c-goal');
    const cross = q('#c-cross');
    const advisor = q('#c-advisor');
    const online = q('#c-online');
    const asOf = q('#c-asof');
    if (hours) hours.value = c.weeklyHours;
    if (q('#c-hours-val')) q('#c-hours-val').textContent = `${c.weeklyHours} h`;
    if (team) team.value = c.teamSize;
    if (enroll) enroll.value = c.enrollment;
    if (goal) goal.value = c.goal;
    if (cross) cross.checked = !!c.crossSchool;
    if (advisor) advisor.checked = !!c.hasAdvisor;
    if (online) online.checked = !!c.onlineOnly;
    if (asOf) asOf.value = c.asOf;
  }

  function conditionsMarkup() {
    const c = state.constraints;
    const opts = (list, selected) =>
      list.map(([v, l]) => `<option value="${esc(v)}"${v === selected ? ' selected' : ''}>${esc(l)}</option>`).join('');
    return `
      <div class="layout layout--2" style="gap:10px">
        <div class="field">
          <label for="c-hours">每周可用工时</label>
          <div class="field__row">
            <input class="range" id="c-hours" type="range" min="5" max="35" step="1" value="${c.weeklyHours}">
            <span class="field__val" id="c-hours-val">${c.weeklyHours} h</span>
          </div>
        </div>
        <div class="field">
          <label for="c-team">团队人数</label>
          <select class="select" id="c-team">
            ${TEAM_SIZES.map((n) => `<option value="${n}"${n === c.teamSize ? ' selected' : ''}>${n} 人</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label for="c-enroll">报名身份</label>
          <select class="select" id="c-enroll">${opts(ENROLL_OPTIONS, c.enrollment)}</select>
        </div>
        <div class="field">
          <label for="c-goal">参赛目标</label>
          <select class="select" id="c-goal">${opts(GOAL_OPTIONS, c.goal)}</select>
        </div>
        <div class="field">
          <label for="c-asof">基准日</label>
          <input class="input" id="c-asof" type="date" value="${esc(c.asOf)}">
        </div>
      </div>
      <div style="display:flex;gap:16px;flex-wrap:wrap">
        <label class="switch"><input type="checkbox" id="c-advisor"${c.hasAdvisor ? ' checked' : ''}><span class="switch__box"></span>有指导教师</label>
        <label class="switch"><input type="checkbox" id="c-cross"${c.crossSchool ? ' checked' : ''}><span class="switch__box"></span>可跨校组队</label>
        <label class="switch"><input type="checkbox" id="c-online"${c.onlineOnly ? ' checked' : ''}><span class="switch__box"></span>仅线上赛事</label>
      </div>`;
  }

  function wireConditions(scope) {
    const ids = ['c-hours', 'c-team', 'c-enroll', 'c-goal', 'c-cross', 'c-advisor', 'c-online', 'c-asof'];
    for (const id of ids) {
      const el = scope ? q(`#${id}`, scope) : q(`#${id}`);
      if (!el) continue;
      el.addEventListener('input', onConditionsChange);
      el.addEventListener('change', onConditionsChange);
    }
  }

  function onConditionsChange() {
    state.constraints = readFormConstraints();
    ctx.session.constraints = state.constraints;
    if (state.constraints.asOf) store.setAsOf(state.constraints.asOf);
    refreshSummaryLine();
    scheduleReoptimize();
  }

  let reoptTimer = 0;
  function scheduleReoptimize() {
    if (state.mode !== 'results') return;
    if (reoptTimer) window.clearTimeout(reoptTimer);
    reoptTimer = window.setTimeout(() => {
      reoptTimer = 0;
      refreshTabs();
    }, 320);
  }

  function refreshTabs() {
    for (const tab of TABS) {
      const mounted = state.tabMounted[tab.id];
      if (mounted && typeof mounted.refresh === 'function') {
        try {
          mounted.refresh();
        } catch (err) {
          /* 单个 Tab 刷新失败不影响其它 */
        }
      }
    }
  }

  function refreshSummaryLine() {
    const text = summaryLine(state.constraints);
    const ts = q('#team-summary');
    if (ts) ts.textContent = text;
    const cs = q('#cond-summary');
    if (cs) cs.textContent = text;
    if (q('#c-hours-val')) q('#c-hours-val').textContent = `${state.constraints.weeklyHours} h`;
  }

  // 结果态摘要条：项目名 / 文件数可能在 render() 之后才确定（投喂/演示包），
  // 这里原地更新，避免整棵重渲染造成白闪与滚动跳动。
  function syncSummaryBar() {
    if (state.mode !== 'results') return;
    const nameEl = q('[data-ref="proj-name"]', host);
    if (nameEl) nameEl.textContent = state.project.name || '未命名项目';
    const fc = q('[data-ref="file-count"]', host);
    if (fc) fc.textContent = `${state.files.length} 文件`;
  }

  /* ── 流式 5 步状态 ───────────────────── */
  function resetStream() {
    state.stream = emptyStream();
  }

  function handleStreamEvent(ev) {
    const event = ev && ev.event;
    const data = ev && ev.data;
    if (event === 'error') {
      const info = (data && data.error) || data;
      markStreamError((info && info.message) || '分析中断');
      return;
    }
    if (event === 'done') {
      for (const step of state.stream) if (step.status !== 'done') step.status = 'done';
      renderStepline();
      return;
    }
    const key = data && data.step;
    const idx = STEP_INDEX[key];
    if (idx === undefined) return;
    const item = state.stream[idx];
    if (event === 'step_start') {
      item.status = 'active';
      item.detail = '';
    } else if (event === 'step_done') {
      item.status = 'done';
      item.detail = data.detail || '';
      item.elapsedMs = data.elapsedMs || 0;
    }
    renderStepline();
  }

  function markStreamError(message) {
    for (const step of state.stream) {
      if (step.status === 'active') {
        step.status = 'error';
        step.detail = message;
      }
    }
    renderStepline();
  }

  function steplineMarkup() {
    return state.stream
      .map((step) => {
        const cls = `steprow${step.status === 'active' ? ' is-active' : step.status === 'done' ? ' is-done' : step.status === 'error' ? ' is-error' : ''}`;
        const time = step.status === 'done' && step.elapsedMs ? `<span class="steprow__time">${ui.fmtClock(step.elapsedMs)}</span>` : '';
        const dot = step.status === 'done' ? '✓' : step.status === 'error' ? '!' : '';
        return `<span class="${cls}" title="${esc(step.detail || step.title)}"><span class="steprow__dot">${dot}</span>${esc(step.title)}${time}</span>`;
      })
      .join('');
  }

  function renderStepline() {
    const el = q('#stepline');
    if (el) el.innerHTML = steplineMarkup();
  }

  /* ── Tab 挂载 ─────────────────────────── */
  function viewModuleFor(id) {
    if (id === 'arena') return arenaView;
    if (id === 'season') return seasonView;
    return complianceView;
  }

  function mountTab(id) {
    if (state.tabMounted[id]) return;
    const panel = q(`#panel-${id}`);
    if (!panel) return;
    panel.innerHTML = '';
    const embeddedCtx = Object.assign({}, ctx, { embedded: true });
    let api2 = null;
    try {
      api2 = viewModuleFor(id).mount(panel, embeddedCtx) || {};
    } catch (err) {
      panel.innerHTML = ui.stateBox('error', `${TABS.find((t) => t.id === id).label} 初始化失败`, ui.errorText(err));
      api2 = {};
    }
    state.tabMounted[id] = api2;
  }

  function mountAllTabs() {
    for (const tab of TABS) mountTab(tab.id);
  }

  function activateTab(id) {
    state.activeTab = id;
    qa('.tab', host).forEach((t) => {
      const on = t.dataset.tab === id;
      t.classList.toggle('is-active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    qa('.tab-panel', host).forEach((p) => p.classList.toggle('is-active', p.id === `panel-${id}`));
    mountTab(id);
    const label = (TABS.find((t) => t.id === id) || {}).label || '';
    ui.setStatus(`已切换到${label}`);
  }

  /* ── 主流程 ───────────────────────────── */
  async function runCompliance(signal) {
    if (state.demo && state.demoAudit) {
      ctx.session.compliance = state.demoAudit;
      return;
    }
    const ingest = ctx.session.ingest;
    const summary = (ingest && ingest.ingestedSummary) || {};
    const text = String(summary.extractedText || '');
    const hasFiles = Array.isArray(state.fileEntries) && state.fileEntries.length > 0;
    const payload = {
      name: state.project.name || '未命名项目',
      // 有文件时只传文件，正文不再重复传，避免同一内容重复计入命中数。
      text: hasFiles ? '' : text.slice(0, 200000),
      description: state.project.description || '',
      files: hasFiles ? state.fileEntries.slice(0, 200) : [],
      eventIds: (ctx.session.complianceEventIds || []).slice(0, 6)
    };
    try {
      const audit = await api.complianceAudit(payload, { signal, timeoutMs: 120000 });
      ctx.session.compliance = audit;
    } catch (err) {
      if (err && err.code === 'aborted') return;
      ctx.session.compliance = { error: ui.errorText(err), stats: { findings: 0, blindFindings: 0 }, findings: [], blindReview: {}, boundaries: [] };
    }
  }

  function setTopEventIds(result) {
    const top = ((result && result.matches) || []).slice(0, 2).map((m) => m.eventId).filter(Boolean);
    ctx.session.arenaIds = top;
    ctx.session.complianceEventIds = top;
    if (top.length) store.setLastEvents(top);
  }

  async function startAnalysis() {
    if (state.analyzing) return;
    const hasFiles = state.files.length > 0;
    const desc = String(state.project.description || '').trim();
    if (!hasFiles && !desc) {
      ui.toast('请先添加文件或填写项目描述', 'error');
      return;
    }
    state.analyzing = true;
    state.demo = false;
    state.mode = 'results';
    resetStream();
    render();
    const controller = new AbortController();
    state.controllers.push(controller);
    try {
      let ingestRes;
      if (state.demoIngest) {
        ingestRes = state.demoIngest;
      } else {
        const fileObjects = state.files.map((f) => f.file).filter(Boolean);
        const payload = await api.filesToPayload(fileObjects, {
          onSkip: (file) => ui.toast(`已跳过 ${api.filePath(file)}：超过 24 MiB 上限`, 'error')
        });
        state.fileEntries = payload;
        state.stream[0].status = 'active';
        renderStepline();
        ingestRes = await api.ingest(
          { name: state.project.name || '', description: desc, files: payload },
          { signal: controller.signal, timeoutMs: 120000 }
        );
      }
      ctx.session.ingest = ingestRes;
      if (ingestRes && ingestRes.project) {
        state.project.name = state.project.name || ingestRes.project.name || '';
      }
      syncSummaryBar();

      const result = await api.analyze(
        { project: ingestRes.project, constraints: state.constraints },
        { onEvent: handleStreamEvent, signal: controller.signal, timeoutMs: 180000 }
      );
      ctx.session.analysis = result;
      ctx.session.plan = result && result.plan;
      ctx.session.constraints = state.constraints;
      setTopEventIds(result);

      await runCompliance(controller.signal);

      for (const step of state.stream) if (step.status !== 'done') step.status = 'done';
      renderStepline();
      if (result && result.plan) store.setLastPlan(result.plan, result.asOf);

      mountAllTabs();
      activateTab('arena');
      ui.toast('分析完成：已生成红队评审 / 赛季推演 / 合规体检', 'ok');
    } catch (err) {
      if (err && err.code === 'aborted') return;
      markStreamError(ui.errorText(err));
      ui.toast(`分析失败：${ui.errorText(err)}`, 'error');
    } finally {
      state.analyzing = false;
    }
  }

  async function loadDemo() {
    if (state.analyzing) return;
    state.analyzing = true;
    state.demo = true;
    state.mode = 'results';
    resetStream();
    // 演示包：同步团队 3 人 + 默认 24h/周，开箱即可跑出多场路线。
    const demoConstraints = Object.assign(defaultConstraints(store), {
      weeklyHours: 24,
      teamSize: 3,
      enrollment: '本科',
      goal: 'award_balance',
      hasAdvisor: true,
      onlineOnly: false
    });
    state.constraints = demoConstraints;
    ctx.session.constraints = demoConstraints;
    render();
    const controller = new AbortController();
    state.controllers.push(controller);
    try {
      state.stream[0].status = 'active';
      state.stream[0].detail = '埋雷包投喂中…';
      renderStepline();
      const ret = await demopack.runDemoPack({ signal: controller.signal });
      state.project = { name: ret.project.name, description: ret.project.description };
      state.demoIngest = ret.ingest;
      state.demoAudit = ret.audit;
      state.files = ret.files.map((f) => ({ name: f.path, size: (f.text || '').length, file: null }));
      state.fileEntries = ret.files.map((f) => ({ path: f.path, text: f.text }));
      ctx.session.ingest = ret.ingest;
      ctx.session.compliance = ret.audit;
      syncSummaryBar();
      state.stream[0].status = 'done';
      state.stream[0].detail = '埋雷包已投喂';
      renderStepline();

      // 预检：若当前基准日窗口内可行赛事不足 3 场，自动切到更密集的有效赛季基准日。
      let preflight = null;
      try {
        preflight = await api.optimizeSeason(
          { project: ret.ingest.project, constraints: demoConstraints },
          { signal: controller.signal }
        );
        const legs = Array.isArray(preflight.legs) ? preflight.legs.length : 0;
        const suggested = preflight.suggestedAsOf && preflight.suggestedAsOf.asOf;
        if (legs < 3 && suggested) {
          demoConstraints.asOf = suggested;
          ctx.session.constraints = demoConstraints;
          store.setAsOf(suggested);
          preflight = await api.optimizeSeason(
            { project: ret.ingest.project, constraints: demoConstraints },
            { signal: controller.signal }
          );
        }
      } catch (err) {
        if (err && err.code === 'aborted') return;
        preflight = null;
      }

      writeFormConstraints();
      refreshSummaryLine();
      if (preflight && Array.isArray(preflight.legs)) ctx.session.plan = preflight;

      const result = await api.analyze(
        { project: ret.ingest.project, constraints: state.constraints },
        { onEvent: handleStreamEvent, signal: controller.signal, timeoutMs: 180000 }
      );
      ctx.session.analysis = result;
      ctx.session.plan = (result && result.plan) || ctx.session.plan;
      ctx.session.constraints = state.constraints;
      setTopEventIds(result);

      for (const step of state.stream) if (step.status !== 'done') step.status = 'done';
      renderStepline();
      if (result && result.plan) store.setLastPlan(result.plan, result.asOf);

      mountAllTabs();
      // 直达赛季推演：开箱即可见 3–4 场可行路线。
      activateTab('season');
      const legs = ((result && result.plan && result.plan.legs) || []).length;
      const stats = (ret.audit && ret.audit.stats) || {};
      ui.toast(`演示包已投喂：${legs} 场可行路线 · ${stats.findings || 0} 处敏感信息`, 'ok');
    } catch (err) {
      if (err && err.code === 'aborted') return;
      markStreamError(ui.errorText(err));
      ui.toast(`演示失败：${ui.errorText(err)}`, 'error');
    } finally {
      state.analyzing = false;
    }
  }

  function resetToInput() {
    for (const c of state.controllers) {
      try {
        c.abort();
      } catch (err) {
        /* ignore */
      }
    }
    state.controllers = [];
    for (const id of Object.keys(state.tabMounted)) {
      const m = state.tabMounted[id];
      if (m && typeof m.unmount === 'function') {
        try {
          m.unmount();
        } catch (err) {
          /* ignore */
        }
      }
    }
    state.tabMounted = {};
    ctx.session.analysis = null;
    ctx.session.plan = null;
    ctx.session.ingest = null;
    ctx.session.compliance = null;
    ctx.session.arenaIds = [];
    ctx.session.complianceEventIds = [];
    state.files = [];
    state.fileEntries = [];
    state.project = { name: '', description: '' };
    state.demo = false;
    state.demoIngest = null;
    state.demoAudit = null;
    resetStream();
    state.mode = 'input';
    render();
  }

  function onFilesPicked(fileList) {
    const incoming = Array.from(fileList || []);
    for (const file of incoming) {
      if (!file) continue;
      state.files.push({ name: api.filePath(file), size: file.size || 0, file });
    }
    renderFiles();
  }

  function renderFiles() {
    const el = q('#files');
    if (!el) return;
    if (!state.files.length) {
      el.innerHTML = '';
      return;
    }
    el.innerHTML = state.files
      .map(
        (f, i) =>
          `<div class="files__row"><span class="files__path">${esc(f.name)}</span><span class="files__size">${ui.fmtBytes(f.size)}</span></div>`
      )
      .join('');
  }

  /* ── 渲染 ─────────────────────────────── */
  function render() {
    // 重建 DOM 前销毁旧的光带实例，避免 Canvas 动画泄漏
    if (state.band) {
      try {
        state.band.instance.destroy();
      } catch (err) {
        /* ignore */
      }
      state.band = null;
    }
    host.innerHTML = state.mode === 'results' ? resultsMarkup() : inputMarkup();
    if (state.mode === 'input') bindInput();
    else bindResults();
  }

  function inputMarkup() {
    return `
      <div class="band-host" id="band-host" data-ref="band-host"></div>
      <div class="feed-wrap">
        <div class="feed-head">
          <div class="feed-head__text">
            <h1>投喂项目，生成参赛作战方案</h1>
            <p>用同一份证据回答：评委会怎么打分 / 一周能打几场 / 交稿会泄露什么</p>
          </div>
          <button class="btn btn--example" id="btn-demo" type="button"><span aria-hidden="true">✦</span> 一键试玩埋雷演示包</button>
        </div>
        <div class="feed-card">
          <label class="drop" id="drop">
            <span class="drop__title">拖入项目文件，或点击选择</span>
            <span class="drop__hint">ZIP / DOCX / PPTX / PDF / 代码与文档 · 总量 ≤ 24 MiB</span>
            <input class="drop__input" id="file-input" type="file" multiple>
          </label>
          <div class="files" id="files"></div>
          <div class="feed-fields">
            <div class="field">
              <label for="proj-name">项目名称</label>
              <input class="input" id="proj-name" placeholder="例如：星尘公交到站预测" value="${esc(state.project.name)}">
            </div>
            <div class="field">
              <label for="proj-desc">一句话描述（可选）</label>
              <input class="input" id="proj-desc" placeholder="领域、对象、已有的底稿与证据…" value="${esc(state.project.description)}">
            </div>
          </div>
          <details class="details" id="team-details">
            <summary><span class="details__summary-text" id="team-summary">${esc(summaryLine(state.constraints))}</span></summary>
            <div class="details__body">${conditionsMarkup()}</div>
          </details>
          <div class="btn-row">
            <button class="btn btn--primary" id="btn-analyze">开始分析</button>
            <span class="fineprint">全部推理与文件处理在本机完成 · 不上传 · 不保存原文</span>
          </div>
        </div>
      </div>`;
  }

  function resultsMarkup() {
    const matches = (ctx.session.analysis && ctx.session.analysis.matches) || [];
    const matchChip = matches.length
      ? `<span class="chip chip--green">匹配 ${matches.length} 项赛事</span>`
      : '';
    const plan = ctx.session.plan;
    const planChip = plan && plan.legs
      ? `<span class="chip chip--green">本周可打 ${plan.legs.length} 场 · 复用 ${ui.fmtPct(plan.reuseRate)}</span>`
      : '';
    const findings = (ctx.session.compliance && ctx.session.compliance.stats && ctx.session.compliance.stats.findings) || 0;
    const compChip = findings ? `<span class="chip chip--coral">敏感发现 ${findings} 处</span>` : '';

    return `
      <button class="band-strip" type="button" data-ref="band-strip" aria-expanded="false">
        <span class="band-strip__title">时间，<span>铺开。</span></span>
        <span class="band-strip__meta">
          <span>展开流动赛历</span>
          <span class="band-strip__arrow" aria-hidden="true">↓</span>
        </span>
      </button>
      <div class="band-reveal" data-ref="band-reveal">
        <div class="band-host" data-ref="band-host"></div>
      </div>
      <div class="summarybar">
        <span class="summarybar__name" data-ref="proj-name">${esc(state.project.name || '未命名项目')}</span>
        <div class="summarybar__meta">
          <span class="chip" data-ref="file-count">${state.files.length} 文件</span>
          ${matchChip}${planChip}${compChip}
        </div>
        <details class="details" style="flex:0 1 auto;min-width:0" id="cond-details">
          <summary><span class="details__summary-text" id="cond-summary">${esc(summaryLine(state.constraints))}</span></summary>
          <div class="details__body">${conditionsMarkup()}</div>
        </details>
        <span class="summarybar__spacer"></span>
        <button class="btn btn--sm btn--ghost" id="btn-reset">重新投喂</button>
      </div>
      <div class="stepline" id="stepline">${steplineMarkup()}</div>
      <div class="tabbar" id="tabbar" role="tablist">
        ${TABS.map((t) => `<button class="tab${t.id === state.activeTab ? ' is-active' : ''}" data-tab="${t.id}" role="tab" aria-selected="${t.id === state.activeTab}">${esc(t.label)}</button>`).join('')}
      </div>
      <div id="tab-panels">
        ${TABS.map((t) => `<section class="tab-panel${t.id === state.activeTab ? ' is-active' : ''}" id="panel-${t.id}" role="tabpanel"></section>`).join('')}
      </div>`;
  }

  /* ── 流动时间光带：输入态展开 / 结果态收折为状态条 ── */
  function openBandFor(event) {
    if (!event) return;
    ctx.session.pendingEventId = event.id;
    ctx.navigate('#/archive');
  }

  function ensureBand(hostEl) {
    if (!hostEl) return null;
    if (state.band && state.band.host === hostEl) return state.band;
    if (state.band) {
      state.band.instance.destroy();
      state.band = null;
    }
    const instance = mountTimeband(hostEl, {
      asOf: state.constraints.asOf,
      onOpen: openBandFor,
      onRedteam: (event) => {
        if (!event) return;
        ctx.session.arenaIds = [event.id];
        ctx.store.setLastEvents([event.id]);
        ui.toast(`已将「${event.name || event.id}」设为红队评审目标`, 'ok');
      },
      onSeason: (event) => {
        if (!event) return;
        const ids = new Set(ctx.session.complianceEventIds || []);
        ids.add(event.id);
        ctx.session.complianceEventIds = Array.from(ids);
        ui.toast(`已将「${event.name || event.id}」加入我的赛季`, 'ok');
      }
    });
    state.band = { host: hostEl, instance };
    api
      .catalog()
      .then((data) => {
        if (state.band && state.band.instance === instance) {
          instance.setEvents(Array.isArray(data.events) ? data.events : []);
        }
      })
      .catch(() => {});
    return state.band;
  }

  function bindBandStrip() {
    const strip = q('[data-ref="band-strip"]', host);
    const reveal = q('[data-ref="band-reveal"]', host);
    const bandHost = q('[data-ref="band-host"]', host);
    if (!strip || !reveal || !bandHost) return;
    strip.addEventListener('click', () => {
      const open = strip.getAttribute('aria-expanded') === 'true';
      strip.setAttribute('aria-expanded', open ? 'false' : 'true');
      strip.classList.toggle('is-open', !open);
      reveal.classList.toggle('is-open', !open);
      if (!open) {
        ensureBand(bandHost);
        const b = state.band && state.band.instance;
        // 等展开动画结束后再按真实尺寸重排画布
        window.setTimeout(() => {
          if (b) b.redraw();
        }, 300);
        reveal.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    });
  }

  function bindInput() {
    renderFiles();
    writeFormConstraints();
    wireConditions(host);
    refreshSummaryLine();
    ensureBand(q('[data-ref="band-host"]', host));

    const drop = q('#drop', host);
    const input = q('#file-input', host);
    if (drop) {
      drop.addEventListener('dragover', (e) => {
        e.preventDefault();
        drop.classList.add('is-over');
      });
      drop.addEventListener('dragleave', () => drop.classList.remove('is-over'));
      drop.addEventListener('drop', (e) => {
        e.preventDefault();
        drop.classList.remove('is-over');
        onFilesPicked(e.dataTransfer && e.dataTransfer.files);
      });
    }
    if (input) input.addEventListener('change', () => onFilesPicked(input.files));

    const nameEl = q('#proj-name', host);
    const descEl = q('#proj-desc', host);
    if (nameEl) nameEl.addEventListener('input', () => (state.project.name = nameEl.value));
    if (descEl) descEl.addEventListener('input', () => (state.project.description = descEl.value));

    const analyzeBtn = q('#btn-analyze', host);
    const demoBtn = q('#btn-demo', host);
    if (analyzeBtn) analyzeBtn.addEventListener('click', () => startAnalysis());
    if (demoBtn) demoBtn.addEventListener('click', () => loadDemo());

    const view = q('#view');
    if (view) view.focus();
  }

  function bindResults() {
    writeFormConstraints();
    wireConditions(host);
    refreshSummaryLine();

    qa('.tab', host).forEach((t) =>
      t.addEventListener('click', () => activateTab(t.dataset.tab))
    );
    const resetBtn = q('#btn-reset', host);
    if (resetBtn) resetBtn.addEventListener('click', () => resetToInput());
    bindBandStrip();

    // 恢复已完成的分析：挂载 Tab
    if (ctx.session.analysis) {
      for (const step of state.stream) step.status = 'done';
      renderStepline();
      mountAllTabs();
      // 确保当前 Tab 标记激活
      qa('.tab', host).forEach((t) => t.classList.toggle('is-active', t.dataset.tab === state.activeTab));
      qa('.tab-panel', host).forEach((p) => p.classList.toggle('is-active', p.id === `panel-${state.activeTab}`));
    }
    // 命令面板请求的目标 Tab（赛后直达 / 切赛季）
    if (ctx.session.pendingTab && TABS.some((t) => t.id === ctx.session.pendingTab)) {
      const tab = ctx.session.pendingTab;
      ctx.session.pendingTab = '';
      activateTab(tab);
    }
  }

  // 命令面板派发的全局动作
  function onGlobalAction(event) {
    const detail = (event && event.detail) || {};
    if (detail.action === 'demo') {
      if (state.analyzing) return;
      if (state.mode === 'input') loadDemo();
      else { resetToInput(); window.setTimeout(loadDemo, 60); }
    } else if (detail.action === 'export') {
      const res = ctx.session.compliance;
      if (res && res.redactedText) {
        const base = (ctx.session.ingest && ctx.session.ingest.project && ctx.session.ingest.project.name) || '申报材料';
        const name = String(base).replace(/[\\/:*?"<>|]/g, '_');
        ui.downloadText(res.redactedText, `${name}-脱敏.txt`, 'text/plain;charset=utf-8');
        ui.toast('已导出脱敏 TXT（仅含脱敏内容）', 'ok');
      } else {
        ui.toast('暂无可导出的脱敏内容，请先体检', 'error');
      }
    }
  }

  // 初始渲染
  render();
  window.addEventListener('qk:action', onGlobalAction);

  return {
    unmount() {
      window.removeEventListener('qk:action', onGlobalAction);
      if (state.band) {
        try {
          state.band.instance.destroy();
        } catch (err) {
          /* ignore */
        }
        state.band = null;
      }
      for (const c of state.controllers) {
        try {
          c.abort();
        } catch (err) {
          /* ignore */
        }
      }
      state.controllers = [];
      for (const id of Object.keys(state.tabMounted)) {
        const m = state.tabMounted[id];
        if (m && typeof m.unmount === 'function') {
          try {
            m.unmount();
          } catch (err) {
            /* ignore */
          }
        }
      }
      state.tabMounted = {};
      if (reoptTimer) window.clearTimeout(reoptTimer);
      host.innerHTML = '';
    }
  };
}
