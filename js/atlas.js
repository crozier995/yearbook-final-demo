/* atlas.js — 星盘：六轨黄铜星盘（canvas）+ 赛事摘要 + 「问这场」入口 */

import { api } from './api.js';
import * as ui from './ui.js';
import { createOrbit, ORBIT_LABELS, orbitIndexOf, eventVerified } from './orbit.js';

function template() {
  return `
    <div class="view-head">
      <div class="view-head__title">
        <span class="num-lg" aria-hidden="true">05</span>
        <h1>星盘</h1>
        <span class="view-head__sub">六轨落位 · 有据/待核一眼分辨</span>
      </div>
      <div class="chips" data-ref="stats"></div>
    </div>

    <div class="layout layout--split">
      <div class="col">
        <section class="panel panel--tight" aria-labelledby="h-orbit">
          <div class="panel__head">
            <div class="panel__title"><span class="num" aria-hidden="true">01</span><h2 id="h-orbit">六轨星盘</h2></div>
            <span class="panel__hint">点击星点查看摘要</span>
          </div>
          <div class="orbit-wrap" data-ref="wrap">
            <canvas class="orbit-canvas" data-ref="canvas" tabindex="0" role="img"
              aria-label="六轨星盘：黄铜色为已核规则赛事，冰青色为待核赛事，可用 Tab 聚焦后按 Enter 逐颗切换"></canvas>
            <div class="orbit-tip" data-ref="tip" hidden></div>
          </div>
          <div class="panel__body">
            <div class="legend">
              ${ORBIT_LABELS.map((label) => `<span class="legend__item">${ui.escapeHtml(label)}</span>`).join('')}
            </div>
            <div class="legend">
              <span class="legend__item"><span class="legend__dot" aria-hidden="true"></span>有已核规则</span>
              <span class="legend__item"><span class="legend__dot legend__dot--ice" aria-hidden="true"></span>待核</span>
            </div>
          </div>
        </section>

        <section class="panel" aria-labelledby="h-list">
          <div class="panel__head">
            <div class="panel__title"><span class="num" aria-hidden="true">02</span><h2 id="h-list">星表（可键盘操作）</h2></div>
            <span class="panel__hint">与星盘同一数据源</span>
          </div>
          <div class="panel__body">
            <div class="starlist" data-ref="list" role="list"></div>
          </div>
        </section>
      </div>

      <div class="col">
        <section class="panel" aria-labelledby="h-detail">
          <div class="panel__head">
            <div class="panel__title"><span class="num" aria-hidden="true">03</span><h2 id="h-detail">赛事摘要</h2></div>
            <span class="panel__hint" data-ref="detail-hint">未选择</span>
          </div>
          <div class="panel__body" data-ref="detail"></div>
        </section>
      </div>
    </div>
  `;
}

export function mount(root, ctx) {
  const session = ctx.session;
  root.innerHTML = template();
  const q = (selector) => root.querySelector(selector);

  let events = [];
  let orbit = null;

  function ensureOrbit() {
    if (orbit) return orbit;
    const canvas = q('[data-ref="canvas"]');
    orbit = createOrbit(canvas, {
      onHover(event, clientX, clientY) {
        const tip = q('[data-ref="tip"]');
        if (!tip) return;
        if (!event) {
          tip.hidden = true;
          return;
        }
        const wrap = q('[data-ref="wrap"]');
        const rect = wrap.getBoundingClientRect();
        const left = Math.max(70, Math.min(rect.width - 70, clientX - rect.left));
        const top = Math.max(56, clientY - rect.top);
        tip.innerHTML = `<div class="orbit-tip__name">${ui.escapeHtml(event.name || event.id)}</div>
          <div>${ui.escapeHtml(event.category || '类别待核')} · ${
          eventVerified(event) ? '有已核规则' : '待核'
        }</div>`;
        tip.style.left = `${left}px`;
        tip.style.top = `${top}px`;
        tip.hidden = false;
      },
      onSelect(event) {
        select(event.id);
      }
    });
    return orbit;
  }

  function statChips() {
    const verified = events.filter((event) => eventVerified(event)).length;
    const box = q('[data-ref="stats"]');
    if (!box) return;
    box.innerHTML = `
      <span class="chip chip--brass">${events.length} 颗星</span>
      <span class="chip">6 条轨道</span>
      <span class="chip chip--ice">已核 ${verified}</span>
      <span class="chip chip--coral">待核 ${Math.max(0, events.length - verified)}</span>`;
  }

  function renderList() {
    const box = q('[data-ref="list"]');
    if (!events.length) {
      box.innerHTML = ui.stateBox('empty', '没有可绘制的赛事', '目录为空或服务未就绪。');
      return;
    }
    box.innerHTML = events
      .map(
        (event, index) => `<button class="starlist__btn" type="button" role="listitem" data-star="${ui.escapeHtml(
          event.id
        )}">
          <span class="starlist__idx" aria-hidden="true">${String(index + 1).padStart(2, '0')}</span>
          <span class="starlist__name">${ui.escapeHtml(event.name || event.id)}</span>
          <span class="starlist__cat">${ui.escapeHtml(event.category || '待核')}</span>
        </button>`
      )
      .join('');
  }

  function renderDetail(event) {
    const box = q('[data-ref="detail"]');
    const hint = q('[data-ref="detail-hint"]');
    if (!event) {
      if (hint) hint.textContent = '未选择';
      box.innerHTML = ui.stateBox('empty', '点一颗星', '星盘或星表任选一颗，可看到赛道、规模、规则原文与证据缺口。');
      return;
    }
    if (hint) hint.textContent = orbitIndexOf(event) >= 0 ? ORBIT_LABELS[orbitIndexOf(event)] : '待核';
    const tracks = Array.isArray(event.tracks) ? event.tracks : [];
    const team = event.teamSize || {};
    const rule = event.ruleEvidence || {};
    const missing = Array.isArray(rule.missing) ? rule.missing : [];
    const verified = Boolean(rule.verified);

    box.innerHTML = `
      <div class="panel__title">
        <span class="num" aria-hidden="true">★</span>
        <h2>${ui.escapeHtml(event.name || event.id)}</h2>
      </div>
      <div class="chips">
        <span class="chip chip--brass">${ui.escapeHtml(event.category || '类别待核')}</span>
        <span class="chip">${ui.escapeHtml(event.organizer || '主办待核')}</span>
        <span class="chip ${verified ? 'chip--ice' : 'chip--coral'}">${verified ? '规则已核' : '规则待核'}</span>
        ${event.rank84 ? `<span class="chip">母表 ${event.rank84}</span>` : '<span class="chip">扩展赛事</span>'}
      </div>
      <div>
        <h4>赛道</h4>
        <div class="chips">${
          tracks.length
            ? tracks.map((track) => `<span class="chip">${ui.escapeHtml(track.label || track.id || '')}</span>`).join('')
            : '<span class="panel__hint">未收录赛道</span>'
        }</div>
      </div>
      <div>
        <h4>团队规模</h4>
        <div class="chips">
          <span class="chip ${team.verified ? 'chip--ice' : 'chip--coral'}">${
      team.min || team.max ? `${team.min || '?'}–${team.max || '?'} 人` : '规模待核'
    }</span>
          <span class="chip">${team.verified ? '已核实' : '未核实'}</span>
        </div>
        ${team.note ? `<span class="panel__hint">${ui.escapeHtml(team.note)}</span>` : ''}
      </div>
      <div>
        <h4>规则原文</h4>
        <div class="quote quote--parch">${ui.escapeHtml(rule.quote || '未取得原文，需向主办方索取当年简章')}</div>
        <span class="panel__hint">出处：${ui.escapeHtml(rule.source || '待核')}</span>
      </div>
      ${
        missing.length
          ? `<div class="missing">${missing
              .map((item) => `<span>[待补: ${ui.escapeHtml(item)}]</span>`)
              .join('')}</div>`
          : ''
      }
      <div>
        <h4>常规节奏</h4>
        <span class="dim">${ui.escapeHtml(event.typicalSeason || '未收录节奏')}</span>
      </div>
      <div class="btn-row">
        <button class="btn btn--sm btn--ice" type="button" data-act="ask">问这场</button>
        <button class="btn btn--sm btn--ghost" type="button" data-act="archive">看档案</button>
        <button class="btn btn--sm btn--ghost" type="button" data-act="favorite" aria-pressed="${
          ctx.store.isFavorite(event.id) ? 'true' : 'false'
        }">${ctx.store.isFavorite(event.id) ? '已收藏' : '收藏'}</button>
      </div>
    `;
  }

  function select(id) {
    const event = events.find((item) => item.id === id) || null;
    if (orbit) orbit.setSelected(id);
    renderDetail(event);
    if (event && ctx.session) ctx.session.selectedEventId = event.id;
  }

  const onClick = (event) => {
    const star = event.target.closest('[data-star]');
    if (star) {
      select(star.dataset.star);
      return;
    }
    const act = event.target.closest('[data-act]');
    if (!act) return;
    const current = events.find((item) => item.id === ctx.session.selectedEventId) || null;
    if (!current) return;
    if (act.dataset.act === 'ask') {
      ctx.session.pendingEventId = current.id;
      ctx.session.pendingEventName = current.name || current.id;
      ctx.navigate('#/console');
      ui.toast(`已携带「${current.name || current.id}」进入作战台`, 'ok');
    } else if (act.dataset.act === 'archive') {
      ctx.session.pendingEventId = current.id;
      ctx.navigate('#/archive');
    } else if (act.dataset.act === 'favorite') {
      const added = ctx.store.toggleFavorite(current.id);
      ui.toast(added ? '已加入我的赛季' : '已取消收藏', 'ok');
      renderDetail(current);
    }
  };

  root.addEventListener('click', onClick);

  renderDetail(null);
  const orbitInstance = ensureOrbit();

  api
    .catalog()
    .then((data) => {
      events = Array.isArray(data.events) ? data.events : [];
      statChips();
      renderList();
      orbitInstance.setEvents(events);
      if (events.length) {
        const target = ctx.session.selectedEventId || events[0].id;
        select(target);
      }
    })
    .catch((err) => {
      const list = q('[data-ref="list"]');
      if (list) list.innerHTML = ui.stateBox('error', '目录载入失败', `原因：${ui.errorText(err)}`);
      const box = q('[data-ref="stats"]');
      if (box) box.innerHTML = '<span class="chip chip--coral">目录不可用</span>';
    });

  return {
    unmount() {
      root.removeEventListener('click', onClick);
      if (orbit) orbit.destroy();
      orbit = null;
    }
  };
}
