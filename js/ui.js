/* ui.js — 通用 UI：转义、toast、防抖、数字格式、下载、状态盒子 */

const TOAST_LIMIT = 3;

export function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

let toastHost = null;

function ensureToastHost() {
  if (toastHost && document.body.contains(toastHost)) return toastHost;
  toastHost = document.createElement('div');
  toastHost.className = 'toasts';
  toastHost.setAttribute('role', 'status');
  toastHost.setAttribute('aria-live', 'polite');
  document.body.appendChild(toastHost);
  return toastHost;
}

export function toast(message, kind = 'info', ttl = 3200) {
  const text = String(message || '').trim();
  if (!text) return;
  const host = ensureToastHost();
  while (host.children.length >= TOAST_LIMIT) host.removeChild(host.firstElementChild);
  const node = document.createElement('div');
  node.className = 'toast' + (kind === 'error' ? ' toast--error' : kind === 'ok' ? ' toast--ok' : '');
  node.setAttribute('role', 'button');
  node.tabIndex = 0;
  node.title = '点击关闭';
  node.textContent = text;
  host.appendChild(node);
  // 窄屏上更快消失，避免遮挡主内容。
  const narrow = window.matchMedia && window.matchMedia('(max-width: 640px)').matches;
  const life = narrow ? Math.min(2200, ttl) : ttl;
  const dismiss = () => {
    if (!node.parentNode) return;
    node.classList.add('is-out');
    window.setTimeout(() => {
      if (node.parentNode) node.parentNode.removeChild(node);
    }, 220);
  };
  node.addEventListener('click', dismiss);
  node.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ' || event.key === 'Escape') {
      event.preventDefault();
      dismiss();
    }
  });
  window.setTimeout(dismiss, Math.max(1200, life));
}

export function debounce(fn, wait = 180) {
  let timer = 0;
  let lastArgs = null;
  const wrapped = (...args) => {
    lastArgs = args;
    if (timer) window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      timer = 0;
      fn(...lastArgs);
    }, wait);
  };
  wrapped.cancel = () => {
    if (timer) window.clearTimeout(timer);
    timer = 0;
  };
  wrapped.flush = () => {
    if (!timer) return;
    window.clearTimeout(timer);
    timer = 0;
    fn(...lastArgs);
  };
  return wrapped;
}

export function fmtNum(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return Math.round(n).toLocaleString('zh-CN');
}

export function fmtPct(value, digits = 1) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return `${n.toFixed(digits)}%`;
}

export function fmtHours(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '— h';
  return `${Math.round(n)} h`;
}

export function fmtBytes(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n < 0) return '—';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

export function fmtClock(ms) {
  const n = Number(ms);
  if (!Number.isFinite(n) || n < 0) return '—';
  if (n < 1000) return `${Math.round(n)} ms`;
  return `${(n / 1000).toFixed(2)} s`;
}

export function fmtDate(value) {
  if (!value) return '待核';
  const text = String(value).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : String(value);
}

export function fmtDateShort(value) {
  if (!value) return '待核';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value));
  return m ? `${m[2]}/${m[3]}` : String(value);
}

export function todayISO() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename || 'download.bin';
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  window.setTimeout(() => {
    if (a.parentNode) a.parentNode.removeChild(a);
    URL.revokeObjectURL(url);
  }, 400);
}

export function downloadText(text, filename, mime = 'text/plain;charset=utf-8') {
  downloadBlob(new Blob([text], { type: mime }), filename);
}

export function reducedMotion() {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch (err) {
    return false;
  }
}

/**
 * 用 requestAnimationFrame 让数字从 from 滚到 to；尊重 prefers-reduced-motion（直接落地）。
 * @param {(n:number)=>void} apply 每一帧把数字写进 DOM 的回调
 * @param {object} [opts] duration / easing
 * @returns {()=>void} cancel 函数
 */
export function animateNumber(from, to, apply, opts = {}) {
  const duration = opts.duration || 650;
  const start = typeof from === 'number' && Number.isFinite(from) ? from : Number(to) || 0;
  const end = Number(to);
  if (!Number.isFinite(end) || !apply) return () => {};
  if (reducedMotion() || duration <= 0) {
    apply(end);
    return () => {};
  }
  let raf = 0;
  let cancelled = false;
  const t0 = performance.now();
  const tick = (now) => {
    if (cancelled) return;
    const p = Math.min(1, (now - t0) / duration);
    const eased = 1 - Math.pow(1 - p, 3);
    apply(start + (end - start) * eased);
    if (p < 1) raf = requestAnimationFrame(tick);
    else apply(end);
  };
  raf = requestAnimationFrame(tick);
  return () => {
    cancelled = true;
    if (raf) cancelAnimationFrame(raf);
  };
}

export function setStatus(message) {
  const node = document.getElementById('a11y-status');
  if (node) node.textContent = message ? String(message) : '';
}

export function stateBox(kind, title, detail) {
  const cls = kind === 'error' ? 'state state--error' : kind === 'empty' ? 'state state--empty' : 'state';
  const body = detail
    ? Array.isArray(detail)
      ? detail.map((line) => `<span>${escapeHtml(line)}</span>`).join('')
      : `<span>${escapeHtml(detail)}</span>`
    : '';
  return `<div class="${cls}"><span class="state__title">${escapeHtml(title)}</span>${body}</div>`;
}

export function loadingLine(text = '正在计算…') {
  return `<span class="loading"><span class="loading__bar" aria-hidden="true"></span>${escapeHtml(text)}</span>`;
}

export function errorText(err) {
  if (!err) return '未知错误';
  if (typeof err === 'string') return err;
  return err.message || '请求失败';
}

export const KIND_LABELS = {
  api_key: '疑似密钥',
  token: '令牌 / 凭证',
  phone: '手机号',
  email: '邮箱',
  id_card: '身份证号',
  student_id: '学号',
  path: '本机路径',
  school: '校名',
  name: '姓名',
  team: '队名',
  lab: '实验室',
  link: '外链'
};

export const SEVERITY_LABELS = { high: '高', medium: '中', low: '低' };

export const TIER_ORDER = ['赛题训练', '原创隔离', '旧作待核'];

export const DATE_STATUS_LABELS = { verified: '已核实', window: '窗口', unknown: '待核' };

export const PHASE_LABELS = {
  registration_open: '报名开始',
  registration_deadline: '报名截止',
  submission_deadline: '提交截止',
  school_round: '校赛',
  national_final: '国赛'
};

export const EXCLUDE_LABELS = {
  eligibility: '资格不符',
  overload: '负荷超限',
  schedule: '档期冲突',
  deadline: '截止已过'
};

export function kindLabel(kind) {
  return KIND_LABELS[kind] || kind || '其他';
}

export function severityLabel(sev) {
  return SEVERITY_LABELS[sev] || sev || '—';
}
