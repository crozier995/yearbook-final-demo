/* palette.js — 全局命令面板（Cmd/Ctrl+K）：模糊搜索 89 项赛事直达，
   快捷动作（埋雷包 / 模拟答辩 / 作战包 / 导出脱敏 / 赛季推演）。
   Linear/Raycast 风格，键盘导航，ESC 关闭。 */

import { api } from './api.js';
import * as ui from './ui.js';
import { openDefenseDrill } from './drill.js';
import { openKitBuilder } from './kit.js';

function fuzzyScore(query, text) {
  if (!query) return 1;
  const q = query.toLowerCase();
  const t = (text || '').toLowerCase();
  const idx = t.indexOf(q);
  if (idx === 0) return 100;
  if (idx > 0) return 60 - idx;
  // 逐字顺序匹配
  let qi = 0;
  let score = 0;
  let last = -1;
  for (let i = 0; i < t.length && qi < q.length; i++) {
    if (t[i] === q[qi]) {
      score += last === i - 1 ? 5 : 2;
      last = i;
      qi++;
    }
  }
  return qi === q.length ? score : -1;
}

export function initPalette(ctx) {
  const session = ctx.session;
  const store = ctx.store;

  let overlay = null;
  let input = null;
  let listEl = null;
  let activeIndex = 0;
  let items = [];
  let events = [];
  let loaded = false;

  function buildItems(query) {
    const actions = [
      { type: 'action', id: 'demo', label: '载入埋雷演示包', sub: '一键投喂虚构项目 · 跑出 3 场路线', group: '快捷动作' },
      { type: 'action', id: 'drill', label: '进入模拟答辩', sub: '3 轮压力测试 · 离线判分', group: '快捷动作' },
      { type: 'action', id: 'kit', label: '生成参赛交付包', sub: '标题 / 摘要 / 路演稿 / PPT 大纲', group: '快捷动作' },
      { type: 'action', id: 'export', label: '导出脱敏 TXT', sub: '仅含脱敏内容 · 中文文件名', group: '快捷动作' },
      { type: 'action', id: 'season', label: '切到赛季推演', sub: '查看本周可行路线', group: '快捷动作' }
    ];
    const eventItems = events
      .map((e) => {
        const score = fuzzyScore(query, `${e.name || ''} ${e.category || ''} ${e.id || ''}`);
        return { type: 'event', id: e.id, label: e.name || e.id, sub: e.category || '', score, group: '赛事直达' };
      })
      .filter((i) => i.score >= 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 30);
    const actItems = query
      ? actions.filter((a) => fuzzyScore(query, a.label) >= 0)
      : actions;
    return [...actItems, ...eventItems];
  }

  function render() {
    if (!listEl) return;
    if (!items.length) {
      listEl.innerHTML = '<div class="palette__empty">没有匹配项</div>';
      return;
    }
    let lastGroup = '';
    listEl.innerHTML = items.map((item, i) => {
      const groupHeader = item.group !== lastGroup ? `<div class="palette__group">${ui.escapeHtml(item.group)}</div>` : '';
      lastGroup = item.group;
      return `${groupHeader}<button type="button" class="palette__item${i === activeIndex ? ' is-active' : ''}" data-index="${i}">
        <span class="palette__icon">${item.type === 'event' ? '📅' : '⚡'}</span>
        <span class="palette__label">${ui.escapeHtml(item.label)}</span>
        <span class="palette__sub">${ui.escapeHtml(item.sub || '')}</span>
      </button>`;
    }).join('');
  }

  function setActive(i) {
    activeIndex = Math.max(0, Math.min(items.length - 1, i));
    render();
  }

  function choose(item) {
    if (!item) return;
    close();
    if (item.type === 'event') {
      session.arenaIds = [item.id];
      store.setLastEvents([item.id]);
      session.pendingTab = 'arena';
      ctx.navigate('#/console');
      return;
    }
    switch (item.id) {
      case 'demo':
        window.dispatchEvent(new CustomEvent('qk:action', { detail: { action: 'demo' } }));
        break;
      case 'drill': {
        const eid = (session.arenaIds && session.arenaIds[0]) || (events[0] && events[0].id);
        const ename = (events.find((e) => e.id === eid) || {}).name || '';
        if (eid) openDefenseDrill(session, eid, ename);
        else ui.toast('请先选择或投喂项目', 'error');
        break;
      }
      case 'kit': {
        const eid = (session.arenaIds && session.arenaIds[0]) || (events[0] && events[0].id);
        const ename = (events.find((e) => e.id === eid) || {}).name || '';
        if (eid) openKitBuilder(session, eid, ename);
        else ui.toast('请先选择或投喂项目', 'error');
        break;
      }
      case 'export':
        window.dispatchEvent(new CustomEvent('qk:action', { detail: { action: 'export' } }));
        break;
      case 'season':
        session.pendingTab = 'season';
        ctx.navigate('#/console');
        break;
    }
  }

  function open() {
    if (overlay) return;
    overlay = document.createElement('div');
    overlay.className = 'palette-overlay';
    overlay.innerHTML = `
      <div class="palette" role="dialog" aria-modal="true" aria-label="命令面板">
        <div class="palette__search">
          <span class="palette__kbd" aria-hidden="true">⌘K</span>
          <input type="search" placeholder="搜索赛事或输入动作…" autocomplete="off" spellcheck="false">
        </div>
        <div class="palette__list" data-ref="list"></div>
        <div class="palette__foot"><span>↑↓ 选择 · Enter 执行 · Esc 关闭</span><span>云外发 0 B · 全本机</span></div>
      </div>`;
    document.body.appendChild(overlay);
    input = overlay.querySelector('input');
    listEl = overlay.querySelector('[data-ref="list"]');
    activeIndex = 0;
    items = buildItems('');
    render();
    requestAnimationFrame(() => overlay.classList.add('is-open'));
    window.setTimeout(() => input && input.focus(), 30);

    input.addEventListener('input', () => {
      items = buildItems(input.value);
      activeIndex = 0;
      render();
    });
    input.addEventListener('keydown', onKey);
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) close();
      const row = e.target.closest('.palette__item');
      if (row) choose(items[Number(row.dataset.index)]);
    });
  }

  function close() {
    if (!overlay) return;
    const node = overlay;
    overlay = null;
    input = null;
    listEl = null;
    node.classList.remove('is-open');
    node.classList.add('is-closing');
    window.setTimeout(() => { if (node.parentNode) node.parentNode.removeChild(node); }, 160);
  }

  function onKey(event) {
    if (event.key === 'Escape') { event.preventDefault(); close(); return; }
    if (event.key === 'ArrowDown') { event.preventDefault(); setActive(activeIndex + 1); return; }
    if (event.key === 'ArrowUp') { event.preventDefault(); setActive(activeIndex - 1); return; }
    if (event.key === 'Enter') { event.preventDefault(); choose(items[activeIndex]); return; }
  }

  document.addEventListener('keydown', (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      if (overlay) close(); else open();
    }
  });

  // 预加载目录（缓存已由 api.catalog 处理）
  if (!loaded) {
    loaded = true;
    api.catalog().then((data) => { events = Array.isArray(data.events) ? data.events : []; }).catch(() => {});
  }

  return { open, close };
}
