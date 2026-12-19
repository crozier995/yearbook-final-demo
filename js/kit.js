/* kit.js — 参赛作战包抽屉：调用 /api/kit/generate，渲染 4 项交付物，
   支持逐块复制 + 下载全文 MD（中文文件名）。缺数字处红色 [待补实测证据]。 */

import { api, isAbort } from './api.js';
import * as ui from './ui.js';
import { openDrawer } from './drawer.js';
import { projectPayload } from './project.js';

function highlightAnchors(text) {
  // 把 [待补实测证据: ...] 渲染成红色标记，其余转义。
  const safe = ui.escapeHtml(text || '');
  return safe.replace(/\[待补实测证据[^\]]*\]/g, (m) => `<mark class="anchor-pending">${m}</mark>`);
}

function buildMarkdown(kit) {
  const a = kit.assets || {};
  const lines = [];
  lines.push(`# 《${kit.projectName}》· ${kit.eventName} 参赛作战包`);
  lines.push('');
  lines.push(`> 生成引擎：${kit.engine || 'rules'} · 未在原文出现的数字一律以 [待补实测证据] 占位，未生成任何虚构指标。`);
  lines.push('');
  lines.push('## 1. 备选标题（≤30 字）');
  (a.titles || []).forEach((t, i) => lines.push(`${i + 1}. ${t}`));
  lines.push('');
  lines.push('## 2. 摘要（按权重前三维组织，≤500 字）');
  lines.push(a.abstract || '');
  lines.push('');
  lines.push('## 3. 90 秒路演稿');
  (a.pitch || []).forEach((seg) => {
    lines.push(`### ${seg.time}（屏上提示：${seg.cue}）`);
    lines.push(seg.line || '');
    lines.push('');
  });
  lines.push('## 4. 8 页 PPT 大纲');
  (a.ppt || []).forEach((p) => {
    lines.push(`### P${p.page} ${p.title}`);
    lines.push(`- 核心主张：${p.coreClaim}`);
    lines.push(`- 建议视觉：${p.suggestedVisual}`);
    lines.push('');
  });
  lines.push('## 5. 待补实测证据清单');
  (kit.pendingEvidence || []).forEach((item) => lines.push(`- ${item}`));
  return lines.join('\n');
}

export function openKitBuilder(session, eventId, eventName) {
  const project = projectPayload(session);
  const drawer = openDrawer({
    title: '参赛作战包',
    subtitle: `${eventName || eventId} · 本机生成`,
    width: 'min(680px, 95vw)'
  });
  let kit = null;
  let controller = null;

  async function generate() {
    drawer.set(`<div class="drawer__loading">${ui.loadingLine('本机生成 4 项交付物…')}</div>`);
    if (controller) controller.abort();
    controller = new AbortController();
    try {
      kit = await api.generateKit({ project, eventId }, { signal: controller.signal });
      if (controller.signal.aborted) return;
      render();
      ui.setStatus('作战包已生成');
    } catch (err) {
      if (isAbort(err)) return;
      drawer.set(ui.stateBox('error', '作战包生成失败', ui.errorText(err)));
    }
  }

  function copyText(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); ui.toast('已复制到剪贴板', 'ok'); }
    catch (err) { ui.toast('复制失败，请手动选择', 'error'); }
    if (ta.parentNode) ta.parentNode.removeChild(ta);
  }

  function render() {
    if (!kit) return;
    const a = kit.assets || {};
    const titles = (a.titles || []).map((t, i) => `
      <div class="kit__row">
        <span class="dim">${i + 1}</span>
        <span class="kit__title">${highlightAnchors(t)}</span>
        <button class="btn btn--sm btn--ghost" type="button" data-copy="${i}">复制</button>
      </div>`).join('');

    const pitch = (a.pitch || []).map((seg) => `
      <div class="kit__seg">
        <div class="kit__seg-head"><span class="chip">${ui.escapeHtml(seg.time)}</span><span class="dim">屏上：${ui.escapeHtml(seg.cue)}</span></div>
        <p>${highlightAnchors(seg.line)}</p>
      </div>`).join('');

    const ppt = (a.ppt || []).map((p) => `
      <div class="kit__ppt">
        <div class="kit__ppt-head"><span class="chip">P${p.page}</span><b>${ui.escapeHtml(p.title)}</b></div>
        <p class="kit__claim">${highlightAnchors(p.coreClaim)}</p>
        <span class="dim">建议视觉：${ui.escapeHtml(p.suggestedVisual)}</span>
      </div>`).join('');

    const pending = (kit.pendingEvidence || []).map((item) => `<span class="evitag">${ui.escapeHtml(item)}</span>`).join('');

    drawer.set(`
      <div class="kit">
        <div class="kit__topdim">权重前三：${(kit.topDimensions || []).map((d) =>
          `<span class="chip">${ui.escapeHtml(d.label)} ${ui.fmtNum(d.max)}</span>`).join('')}</div>
        <section class="kit__block">
          <h3>① 备选标题（≤30 字）</h3>
          ${titles}
        </section>
        <section class="kit__block">
          <h3>② 摘要（按权重前三维，≤500 字）</h3>
          <p class="kit__abstract">${highlightAnchors(a.abstract)}</p>
          <div class="btn-row"><button class="btn btn--sm btn--ghost" type="button" data-copy="abstract">复制摘要</button></div>
        </section>
        <section class="kit__block">
          <h3>③ 90 秒路演稿（4 段）</h3>
          ${pitch}
        </section>
        <section class="kit__block">
          <h3>④ 8 页 PPT 大纲</h3>
          ${ppt}
        </section>
        <section class="kit__block">
          <h3>待补实测证据</h3>
          <div class="evitags">${pending || '<span class="dim">无</span>'}</div>
        </section>
        <div class="btn-row">
          <button class="btn btn--sm btn--primary" type="button" data-kit="download">下载作战包 MD</button>
          <button class="btn btn--sm btn--ghost" type="button" data-kit="close">关闭</button>
        </div>
        <p class="dim" style="font-size:11px">${ui.escapeHtml(kit.antiFabrication || '')}</p>
      </div>`);
  }

  drawer.body.addEventListener('click', (event) => {
    const copyBtn = event.target.closest('[data-copy]');
    if (copyBtn && kit) {
      const a = kit.assets || {};
      const key = copyBtn.dataset.copy;
      let text = '';
      if (key === 'abstract') text = a.abstract || '';
      else text = (a.titles || [])[Number(key)] || '';
      copyText(text);
      return;
    }
    const act = event.target.closest('[data-kit]');
    if (!act) return;
    if (act.dataset.kit === 'download' && kit) {
      const md = buildMarkdown(kit);
      // 用作战包内已解析的真实项目名（此前误传空 session，恒定落回「未命名项目」）
      const clean = (value, fallback) =>
        String(value || fallback).replace(/[\\/:*?"<>|《》]/g, '').replace(/\s+/g, ' ').trim() || fallback;
      const proj = clean(kit.projectName, '未命名项目');
      const evt = clean(kit.eventName, '目标赛');
      ui.downloadText(md, `${proj}-${evt}-参赛作战包.md`, 'text/markdown;charset=utf-8');
      ui.toast('已下载参赛作战包', 'ok');
    } else if (act.dataset.kit === 'close') {
      drawer.close();
    }
  });

  generate();
  return drawer;
}
