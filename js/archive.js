/* archive.js — 档案检索：按名称/领域/类别搜索，羊皮纸档案卡展示赛道、规模、规则原文与缺失证据，支持收藏 */

import { api } from './api.js';
import * as ui from './ui.js';

function template() {
  return `
    <div class="view-head">
      <div class="view-head__title">
        <span class="num-lg" aria-hidden="true">07</span>
        <h1>档案</h1>
        <span class="view-head__sub">原文 + 出处 + 核实状态，缺证据如实标注</span>
      </div>
      <div class="chips" data-ref="stats"></div>
    </div>

    <section class="panel" aria-labelledby="h-search">
      <div class="panel__head">
        <div class="panel__title"><span class="num" aria-hidden="true">01</span><h2 id="h-search">检索</h2></div>
        <span class="panel__hint">名称 / 领域 / 类别 / 赛道</span>
      </div>
      <div class="panel__body">
        <div class="layout layout--2">
          <div class="field">
            <label for="a-q">关键词</label>
            <input class="input" id="a-q" type="search" placeholder="例如：挑战杯、算法、机器人" autocomplete="off">
          </div>
          <div class="field">
            <label for="a-cat">类别</label>
            <select class="select" id="a-cat"><option value="">全部类别</option></select>
          </div>
        </div>
        <div class="btn-row">
          <label class="switch">
            <input type="checkbox" id="a-fav">
            <span class="switch__box" aria-hidden="true"></span>
            <span>只看收藏</span>
          </label>
          <span class="panel__hint" data-ref="count"></span>
        </div>
      </div>
    </section>

    <div data-ref="cards" class="arch-grid"></div>
  `;
}

export function mount(root, ctx) {
  const session = ctx.session;
  root.innerHTML = template();
  const q = (selector) => root.querySelector(selector);

  const state = { events: [], keyword: '', category: '', favOnly: false, targetId: session.pendingEventId || '' };

  function matches(event) {
    if (state.favOnly && !ctx.store.isFavorite(event.id)) return false;
    if (state.category && (event.category || '') !== state.category) return false;
    const keyword = state.keyword.trim().toLowerCase();
    if (!keyword) return true;
    const haystack = [
      event.name,
      event.id,
      event.category,
      event.organizer,
      ...(Array.isArray(event.domainTags) ? event.domainTags : []),
      ...(Array.isArray(event.tracks) ? event.tracks.map((track) => track.label || track.id) : []),
      event.typicalSeason
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(keyword);
  }

  function card(event) {
    const tracks = Array.isArray(event.tracks) ? event.tracks : [];
    const team = event.teamSize || {};
    const rule = event.ruleEvidence || {};
    const missing = Array.isArray(rule.missing) ? rule.missing : [];
    const verified = Boolean(rule.verified);
    const favorite = ctx.store.isFavorite(event.id);
    return `<article class="arch-card parchment${state.targetId === event.id ? ' is-target' : ''}" data-card="${ui.escapeHtml(
      event.id
    )}">
      <div class="arch-card__head">
        <span class="arch-card__name">${ui.escapeHtml(event.name || event.id)}</span>
        <button class="fav-btn" type="button" data-fav="${ui.escapeHtml(event.id)}"
          aria-pressed="${favorite ? 'true' : 'false'}"
          aria-label="${favorite ? '取消收藏' : '收藏'} ${ui.escapeHtml(event.name || event.id)}">${
      favorite ? '★ 已收藏' : '☆ 收藏'
    }</button>
      </div>
      <div class="arch-card__meta">
        <span>${ui.escapeHtml(event.category || '类别待核')}</span>
        <span>·</span>
        <span>${ui.escapeHtml(event.organizer || '主办待核')}</span>
        ${event.rank84 ? `<span>· 母表 ${event.rank84}</span>` : '<span>· 扩展</span>'}
      </div>
      <div class="arch-card__row"><b>赛道</b><span>${
        tracks.length
          ? tracks.map((track) => ui.escapeHtml(track.label || track.id || '')).join('、')
          : '未收录'
      }</span></div>
      <div class="arch-card__row"><b>规模</b><span>${
        team.min || team.max ? `${team.min || '?'}–${team.max || '?'} 人 · ${team.verified ? '已核实' : '未核实'}` : '规模待核'
      }${team.note ? ` · ${ui.escapeHtml(team.note)}` : ''}</span></div>
      <div class="arch-card__row"><b>节奏</b><span>${ui.escapeHtml(event.typicalSeason || '未收录')}</span></div>
      <div class="arch-card__quote" lang="zh-CN">${
        verified ? ui.escapeHtml(rule.quote || '') : '未取得原文：' + ui.escapeHtml(rule.quote || '需向主办方索取当年简章')
      }</div>
      <div class="arch-card__row"><b>出处</b><span>${ui.escapeHtml(rule.source || '待核')} ${
      verified ? '· 已核实' : '· 待核'
    }</span></div>
      ${missing.length ? `<div class="arch-card__missing">[待补] ${missing.map((item) => ui.escapeHtml(item)).join('；')}</div>` : ''}
    </article>`;
  }

  function render() {
    const box = q('[data-ref="cards"]');
    const count = q('[data-ref="count"]');
    if (!state.events.length) {
      box.innerHTML = ui.stateBox('empty', '目录为空', '请刷新页面，重新加载赛事目录。');
      if (count) count.textContent = '';
      return;
    }
    const list = state.events.filter(matches);
    const shown = list.slice(0, 80);
    if (count) {
      count.textContent = `命中 ${list.length} 项${list.length > shown.length ? `（显示前 ${shown.length} 项）` : ''}`;
    }
    if (!list.length) {
      box.innerHTML = ui.stateBox('empty', '没有匹配的档案', '换关键词，或取消「只看收藏」。');
      return;
    }
    box.innerHTML = shown.map(card).join('');
    if (state.targetId) {
      const target = box.querySelector(`[data-card="${CSS.escape(state.targetId)}"]`);
      if (target) {
        target.scrollIntoView({ block: 'nearest' });
        state.targetId = '';
      }
    }
  }

  const debouncedRender = ui.debounce(() => render(), 120);

  const onInput = (event) => {
    const target = event.target;
    if (target.id === 'a-q') {
      state.keyword = target.value;
      debouncedRender();
    }
  };

  const onChange = (event) => {
    const target = event.target;
    if (target.id === 'a-cat') {
      state.category = target.value;
      render();
    } else if (target.id === 'a-fav') {
      state.favOnly = target.checked;
      render();
    }
  };

  const onClick = (event) => {
    const fav = event.target.closest('[data-fav]');
    if (fav) {
      const added = ctx.store.toggleFavorite(fav.dataset.fav);
      ui.toast(added ? '已加入我的赛季' : '已取消收藏', 'ok');
      render();
    }
  };

  root.addEventListener('input', onInput);
  root.addEventListener('change', onChange);
  root.addEventListener('click', onClick);

  api
    .catalog()
    .then((data) => {
      state.events = Array.isArray(data.events) ? data.events : [];
      const categories = Array.from(new Set(state.events.map((event) => event.category).filter(Boolean))).sort();
      const select = q('#a-cat');
      if (select) {
        select.innerHTML = `<option value="">全部类别</option>${categories
          .map((cat) => `<option value="${ui.escapeHtml(cat)}">${ui.escapeHtml(cat)}</option>`)
          .join('')}`;
      }
      const stats = q('[data-ref="stats"]');
      if (stats) {
        const verified = state.events.filter((event) => event.ruleEvidence && event.ruleEvidence.verified).length;
        stats.innerHTML = `
          <span class="chip chip--brass">${state.events.length} 项</span>
          <span class="chip chip--ice">规则已核 ${verified}</span>
          <span class="chip chip--coral">待核 ${state.events.length - verified}</span>
          <span class="chip">收藏 ${ctx.store.favorites.length}</span>`;
      }
      render();
    })
    .catch((err) => {
      const box = q('[data-ref="cards"]');
      if (box) box.innerHTML = ui.stateBox('error', '档案载入失败', `原因：${ui.errorText(err)}`);
    });

  return {
    unmount() {
      debouncedRender.cancel();
      root.removeEventListener('input', onInput);
      root.removeEventListener('change', onChange);
      root.removeEventListener('click', onClick);
    }
  };
}
