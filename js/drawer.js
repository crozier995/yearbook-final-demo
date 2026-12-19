/* drawer.js — 通用右侧抽屉：遮罩 + 滑入面板，支持 Esc / 点遮罩关闭，焦点轻量回收。
   纯前端组件，无外部依赖。返回 { close(), set(html), el, body }。 */

import * as ui from './ui.js';

let openDrawers = 0;

export function openDrawer({ title = '', subtitle = '', width = 'min(560px, 92vw)', onClose } = {}) {
  const reduced = ui.reducedMotion();
  const overlay = document.createElement('div');
  overlay.className = 'drawer-overlay' + (reduced ? ' is-reduced' : '');
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.innerHTML = `
    <div class="drawer" style="--dw:${width}">
      <div class="drawer__head">
        <div class="drawer__title">
          <strong>${ui.escapeHtml(title)}</strong>
          ${subtitle ? `<span class="drawer__sub">${ui.escapeHtml(subtitle)}</span>` : ''}
        </div>
        <button class="drawer__close" type="button" aria-label="关闭" data-drawer-close>×</button>
      </div>
      <div class="drawer__body" data-drawer-body></div>
    </div>`;
  document.body.appendChild(overlay);
  openDrawers += 1;
  document.body.classList.add('has-drawer');

  const bodyEl = overlay.querySelector('[data-drawer-body]');
  let closed = false;

  const onKey = (event) => {
    if (event.key === 'Escape') { event.preventDefault(); close(); }
  };
  document.addEventListener('keydown', onKey);

  function close() {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey);
    overlay.classList.add('is-closing');
    const done = () => {
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      openDrawers -= 1;
      if (openDrawers <= 0) document.body.classList.remove('has-drawer');
      if (typeof onClose === 'function') {
        try { onClose(); } catch (err) { /* noop */ }
      }
    };
    if (reduced) { done(); return; }
    window.setTimeout(done, 200);
  }

  overlay.addEventListener('click', (event) => {
    if (event.target === overlay || event.target.closest('[data-drawer-close]')) close();
  });

  requestAnimationFrame(() => overlay.classList.add('is-open'));

  return {
    el: overlay,
    body: bodyEl,
    set(html) { if (bodyEl) bodyEl.innerHTML = html; },
    close
  };
}
