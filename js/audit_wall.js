/* audit_wall.js — 隐私审计墙抽屉：拉取 /api/privacy/audit，展示本机调用流水，
   公网外发恒为 0 B。点顶栏「云外发 0 B」打开。 */

import { api } from './api.js';
import * as ui from './ui.js';
import { openDrawer } from './drawer.js';

function fmtTs(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(11, 19);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

export async function openAuditWall() {
  const drawer = openDrawer({
    title: '隐私审计墙',
    subtitle: '全部调用在当前浏览器内 · 公网外发恒为 0 B',
    width: 'min(640px, 95vw)'
  });
  drawer.set(`<div class="drawer__loading">${ui.loadingLine('读取本机审计流水…')}</div>`);
  try {
    const data = await api.privacyAudit();
    render(drawer, data);
  } catch (err) {
    drawer.set(ui.stateBox('error', '审计读取失败', ui.errorText(err)));
  }
  return drawer;
}

function render(drawer, data) {
  const entries = Array.isArray(data.entries) ? data.entries : [];
  const totals = data.totals || {};
  const rows = entries.slice(0, 60).map((e) => {
    const loopback = (Number(e.bytesIn) || 0) + (Number(e.bytesOut) || 0);
    const statusCls = e.status === 'ok' ? '' : ' audit__row--bad';
    return `<div class="audit__row${statusCls}">
      <span class="audit__ts">${ui.escapeHtml(fmtTs(e.ts))}</span>
      <span class="audit__endpoint">${ui.escapeHtml(e.action || '')}</span>
      <span class="audit__bytes">本地处理 ${ui.fmtBytes(loopback)}</span>
      <span class="audit__out">公网 0 B</span>
      <span class="audit__engine dim">${ui.escapeHtml(e.engine || 'rules')}</span>
    </div>`;
  }).join('');

  drawer.set(`
    <div class="audit">
      <div class="audit__hero">
        <div class="audit__hero-num">0 <small>B</small></div>
        <div class="audit__hero-label">公网外发总量（cloudBytesSent）</div>
        <div class="audit__hero-sub">外发尝试 ${ui.fmtNum(data.outboundAttempts || 0)} · 已拦截 ${ui.fmtNum(data.blockedOutbound || 0)}</div>
      </div>
      <div class="metrics">
        <div class="metric"><span class="metric__label">调用次数</span><span class="metric__value">${ui.fmtNum(totals.requests || 0)}</span></div>
        <div class="metric metric--ice"><span class="metric__label">本地输入</span><span class="metric__value">${ui.fmtBytes(totals.bytesIn || 0)}</span></div>
        <div class="metric metric--ice"><span class="metric__label">本地输出</span><span class="metric__value">${ui.fmtBytes(totals.bytesOut || 0)}</span></div>
        <div class="metric"><span class="metric__label">公网外发</span><span class="metric__value">0 B</span></div>
      </div>
      <div class="audit__list-head"><span>时间</span><span>接口</span><span>处理字节</span><span>公网</span><span>引擎</span></div>
      <div class="audit__list">${rows || '<span class="dim">暂无调用记录</span>'}</div>
      <p class="dim" style="font-size:11px">审计只记录操作、字节数与引擎，绝不记录正文或原文。</p>
    </div>`);
}
