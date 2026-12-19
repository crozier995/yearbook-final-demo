/* main.js — 启动、路由、导航、隐私徽标（极简浅色版） */

import { api } from './api.js';
import { store } from './store.js';
import * as ui from './ui.js';
import * as consoleView from './console.js';
import * as atlasView from './atlas.js';
import * as calendarView from './calendar.js';
import * as archiveView from './archive.js';
import * as mineView from './mine.js';
import { initPalette } from './palette.js';
import { openAuditWall } from './audit_wall.js';

const ROUTES = [
  { id: 'console', label: '作战台', view: consoleView, title: '作战台' },
  { id: 'atlas', label: '星盘', view: atlasView, title: '星盘' },
  { id: 'calendar', label: '赛历', view: calendarView, title: '赛历' },
  { id: 'archive', label: '档案', view: archiveView, title: '档案' },
  { id: 'mine', label: '我的赛季', view: mineView, title: '我的赛季' }
];

// 跨视图共享的会话态（仅内存，不落盘、不含原文）
const session = {
  catalog: null,
  ingest: null,
  analysis: null,
  plan: null,
  compliance: null,
  redteam: null,
  constraints: null,
  arenaIds: [],
  complianceEventIds: [],
  pendingEventId: '',
  pendingEventName: '',
  selectedEventId: '',
  demoLoaded: false,
  pendingTab: ''
};

const ctx = {
  api,
  store,
  session,
  embedded: false,
  navigate(hash) {
    if (location.hash === hash) {
      render();
      return;
    }
    location.hash = hash;
  },
  toast: ui.toast
};

let activeView = null;
let activeId = '';
let healthTimer = 0;

function currentRoute() {
  const raw = String(location.hash || '').replace(/^#\/?/, '').split('?')[0];
  return ROUTES.find((route) => route.id === raw) || ROUTES[0];
}

function markNav(id) {
  for (const link of document.querySelectorAll('.nav__link')) {
    if (link.dataset.route === id) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
}

function destroyView() {
  if (activeView && typeof activeView.unmount === 'function') {
    try {
      activeView.unmount();
    } catch (err) {
      /* 卸载失败不应阻塞路由 */
    }
  }
  activeView = null;
}

function render() {
  const route = currentRoute();
  const host = document.getElementById('view');
  if (!host) return;
  destroyView();
  host.innerHTML = '';
  activeId = route.id;
  markNav(route.id);
  document.title = `${route.title} · 赛事年鉴决赛版`;
  try {
    activeView = route.view.mount(host, ctx) || null;
  } catch (err) {
    host.innerHTML = ui.stateBox('error', '视图初始化失败', ui.errorText(err));
    ui.toast(`视图初始化失败：${ui.errorText(err)}`, 'error');
  }
  window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  ui.setStatus(`已切换到${route.title}`);
}

/* ── 隐私徽标 / 服务健康 ───────────────── */
async function refreshHealth() {
  const dot = document.getElementById('privacy-dot');
  const text = document.getElementById('privacy-text');
  const meta = document.getElementById('privacy-meta');
  const engine = document.getElementById('privacy-engine');
  try {
    const health = await api.health();
    if (dot) dot.classList.remove('privacy__dot--off');
    if (text) text.textContent = `浏览器规则引擎：就绪 · v${health.version || '0.1.0'}`;
    const privacy = health.privacy || {};
    if (meta) meta.textContent = `云外发 ${ui.fmtBytes(privacy.cloudBytesSent || 0)} · 拦截 ${privacy.outboundAttempts || 0}`;
    const models = health.models || {};
    if (engine) engine.textContent = `引擎 ${models.active || models.engine || 'offline-rules'}`;
    const catalog = health.catalog || {};
    if (catalog.events) session.catalogCount = catalog.events;
  } catch (err) {
    if (dot) dot.classList.add('privacy__dot--off');
    if (text) text.textContent = '浏览器规则引擎：尚未就绪';
    if (meta) meta.textContent = '云外发 0 B';
    if (engine) engine.textContent = '引擎 离线';
  }
}

/* ── 启动 ───────────────────────────────── */
function boot() {
  if (!location.hash) {
    try {
      history.replaceState(null, '', '#/console');
    } catch (err) {
      location.hash = '#/console';
    }
  }

  window.addEventListener('hashchange', render);
  window.addEventListener('unhandledrejection', (event) => {
    const reason = event && event.reason;
    if (reason && reason.code === 'aborted') {
      event.preventDefault();
      return;
    }
    ui.toast(`未处理的错误：${ui.errorText(reason)}`, 'error');
    if (event) event.preventDefault();
  });

  refreshHealth();
  healthTimer = window.setInterval(refreshHealth, 60000);
  window.addEventListener('beforeunload', () => window.clearInterval(healthTimer));

  // 全局命令面板（⌘/Ctrl + K）
  const palette = initPalette(ctx);
  document.addEventListener('click', (event) => {
    if (event.target.closest('#palette-trigger')) { palette.open(); return; }
    if (event.target.closest('#privacy-meta')) { openAuditWall(); }
  });

  render();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
