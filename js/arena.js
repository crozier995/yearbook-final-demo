/* arena.js — 决赛推演室：选 1–2 个赛事，逐维原文对照；新增 What-If 模拟补证、模拟答辩、参赛作战包。 */

import { api, isAbort } from './api.js';
import * as ui from './ui.js';
import { projectPayload } from './project.js';
import { openDefenseDrill } from './drill.js';
import { openKitBuilder } from './kit.js';

const SIM_HOURS_PER_ITEM = 4; // 每项缺失证据预计投入小时数

function template(ctx) {
  const embedded = !!(ctx && ctx.embedded);
  const head = embedded
    ? ''
    : `
    <div class="view-head">
      <div class="view-head__title">
        <span class="num-lg" aria-hidden="true">02</span>
        <h1>决赛推演室</h1>
        <span class="view-head__sub">逐维原文对照 · 模拟权重 ≠ 官方评分 · 只改写口径不新增数字</span>
      </div>
      <div class="btn-row">
        <button class="btn btn--sm btn--ghost" type="button" data-act="rerun">重新推演</button>
      </div>
    </div>`;
  const rerun = embedded
    ? `<button class="btn btn--sm btn--ghost" type="button" data-act="rerun">重新推演</button>`
    : '';
  return `
    ${head}
    <section class="panel" aria-labelledby="h-pick">
      <div class="panel__head">
        <div class="panel__title"><span class="num" aria-hidden="true">01</span><h2 id="h-pick">选择赛事</h2></div>
        <span class="panel__hint">选满 2 个不同赛事自动对比 · 缺失证据可点「模拟补齐」看预计加分</span>
        ${rerun}
      </div>
      <div class="panel__body">
        <div class="layout layout--2">
          <div class="field">
            <label for="ev-a">赛事 A</label>
            <select class="select" id="ev-a"><option value="">（载入目录中…）</option></select>
          </div>
          <div class="field">
            <label for="ev-b">赛事 B（可选）</label>
            <select class="select" id="ev-b"><option value="">（载入目录中…）</option></select>
          </div>
        </div>
        <div data-ref="project-hint" class="panel__hint"></div>
        <div data-ref="msg"></div>
      </div>
    </section>

    <div data-ref="result" class="col"></div>
  `;
}

export function mount(root, ctx) {
  const session = ctx.session;
  const state = {
    events: [],
    ids: session.arenaIds && session.arenaIds.length ? session.arenaIds.slice(0, 2) : ctx.store.lastEvents.slice(0, 2),
    result: null,
    status: 'idle',
    error: '',
    controller: null,
    simToggled: new Set(),
    simIndex: new Map()
  };

  root.innerHTML = template(ctx);
  const q = (selector) => root.querySelector(selector);

  function fillSelects() {
    const options = state.events
      .map((event) => `<option value="${ui.escapeHtml(event.id)}">${ui.escapeHtml(event.name || event.id)}</option>`)
      .join('');
    for (const id of ['#ev-a', '#ev-b']) {
      const select = q(id);
      if (!select) continue;
      select.innerHTML = `<option value="">未选择</option>${options}`;
    }
    const a = q('#ev-a');
    const b = q('#ev-b');
    if (a && state.ids[0]) a.value = state.ids[0];
    if (b && state.ids[1]) b.value = state.ids[1];
  }

  function renderHint() {
    const box = q('[data-ref="project-hint"]');
    if (!box) return;
    const ingest = session.ingest;
    if (ingest && ingest.project) {
      const tree = Array.isArray(ingest.project.fileTree) ? ingest.project.fileTree.length : 0;
      box.innerHTML = `推演底稿：<strong>${ui.escapeHtml(
        ingest.project.name || '已投喂项目'
      )}</strong> · ${tree} 个文件。在「作战台」重新投喂会更新底稿。`;
    } else {
      box.innerHTML = '尚未投喂项目：先按目录规则给出原文与改写口径；投喂后可得到带 anchors 的版本。';
    }
  }

  function simKey(reviewIdx, dimKey, label) {
    return `${reviewIdx}::${dimKey}::${label}`;
  }

  function buildSimIndex(reviews) {
    const index = new Map();
    reviews.forEach((review, rIdx) => {
      (review.dimensions || []).forEach((dim) => {
        (dim.missingItems || []).forEach((item) => {
          index.set(simKey(rIdx, dim.key, item.label), {
            reviewIdx: rIdx,
            dimKey: dim.key,
            points: Number(item.points) || 0,
            label: item.label,
            missing: item.missing
          });
        });
      });
    });
    return index;
  }

  function dimHead(dim, index) {
    return `
      <div class="dim__head">
        <div class="dim__label">
          <span class="num" aria-hidden="true">${String(index + 1).padStart(2, '0')}</span>
          <strong>${ui.escapeHtml(dim.label || dim.key || '')}</strong>
        </div>
        <div class="dim__score"><span class="dim__score-num">${ui.fmtNum(dim.score || 0)}</span> / ${ui.fmtNum(dim.max || 0)}</div>
      </div>
      <div class="dim__simbar" data-dim-base="${dim.score || 0}" data-dim-max="${dim.max || 0}">
        <span class="dim__simbar-fill" style="width:${Math.max(0, Math.min(100, ((dim.score || 0) / Math.max(1, dim.max || 1)) * 100))}%"></span>
      </div>`;
  }

  function dimBody(dim, reviewIdx) {
    const missingItems = Array.isArray(dim.missingItems) ? dim.missingItems : [];
    const evidence = Array.isArray(dim.evidence) ? dim.evidence : [];
    const original = String(dim.original || '').trim();
    const rewrite = String(dim.rewrite || '').trim();

    const originalBlock = original
      ? `<div class="quote quote--parch">${ui.escapeHtml(original)}</div>`
      : `<div class="missing"><span>[缺证据] 该维度没有可用原文</span></div>`;

    // What-If 可点击缺失项：显示预计加分 / 投入小时
    const simBlock = missingItems.length
      ? `<div class="simtags">${missingItems
          .map((item) => {
            const key = simKey(reviewIdx, dim.key, item.label);
            const pts = Number(item.points) || 0;
            return `<button type="button" class="simtag" data-sim-key="${ui.escapeHtml(key)}" data-points="${pts}" title="点击模拟补齐这条证据">
              <span class="simtag__pts">+${pts} 分</span>
              <span class="simtag__hrs">+${SIM_HOURS_PER_ITEM}h</span>
              <span class="simtag__label">${ui.escapeHtml(item.missing || item.label)}</span>
              <span class="simtag__state">模拟补齐</span>
            </button>`;
          })
          .join('')}</div>`
      : '';

    const evidenceBlock = evidence.length
      ? `<div class="anchors">${evidence
          .slice(0, 3)
          .map(
            (item) =>
              `<span class="chip" title="${ui.escapeHtml(item.quote || '')}">${ui.escapeHtml(
                item.file || '出处'
              )}</span>`
          )
          .join('')}</div>`
      : '';

    const rewriteBlock = rewrite
      ? `<div class="rewrite">${ui.escapeHtml(rewrite)}</div>`
      : `<div class="missing"><span>[待写] 无可改写口径，先补原文</span></div>`;

    return `
      <div class="dim__pair">
        <div class="dim__side">
          <span class="dim__side-label">原文</span>
          ${originalBlock}
          ${simBlock}
          ${evidenceBlock}
        </div>
        <div class="dim__side">
          <span class="dim__side-label">改写</span>
          ${rewriteBlock}
        </div>
      </div>
      <div class="dim__notes">
        <span class="dim__note"><b>扣分依据</b>${ui.escapeHtml(dim.basis || '—')}</span>
        <span class="dim__note"><b>一句追问</b>${ui.escapeHtml(dim.question || '—')}</span>
        <span class="dim__note"><b>补证动作</b>${ui.escapeHtml(dim.action || '—')}</span>
      </div>`;
  }

  function weightBars(review) {
    const weights = review.weights || {};
    const dims = Array.isArray(review.dimensions) ? review.dimensions : [];
    const rows = dims
      .map((dim) => {
        const value = Number(weights[dim.key] || 0);
        const pct = Math.max(0, Math.min(100, value));
        return `<div class="wbar">
          <span>${ui.escapeHtml(dim.label || dim.key || '')}</span>
          <span class="wbar__track"><span class="wbar__fill${review.rank === 2 ? ' wbar__fill--ice' : ''}" data-w="${pct}"></span></span>
          <span class="wbar__val">${ui.fmtNum(value)}%</span>
        </div>`;
      })
      .join('');
    return rows ? `<div class="weightbars">${rows}</div>` : '';
  }

  function simBar(review, reviewIdx) {
    const base = Number(review.score) || 0;
    return `
      <div class="simbar" data-review-idx="${reviewIdx}" data-base-score="${base}">
        <div class="simbar__scores">
          <span class="simbar__label">当前实测</span>
          <span class="simbar__num simbar__num--base">${ui.fmtNum(base)}</span>
          <span class="simbar__arrow">→</span>
          <span class="simbar__label">补证后预计</span>
          <span class="simbar__num simbar__num--proj">${ui.fmtNum(base)}</span>
        </div>
        <span class="simbar__gain" data-ref="gain">+0 分 · 预计 0h</span>
        <button class="btn btn--sm btn--ghost" type="button" data-act="sim-reset">一键重置模拟</button>
      </div>`;
  }

  function reviewBlock(review, index) {
    const dims = Array.isArray(review.dimensions) ? review.dimensions : [];
    const anchors = Array.isArray(review.anchors) ? review.anchors : [];
    const flags = Array.isArray(review.redFlags) ? review.redFlags : [];
    return `
      <section class="panel review-card" data-review-idx="${index}" data-base-score="${review.score || 0}" aria-label="${ui.escapeHtml(review.eventName || review.eventId || '赛事推演')}">
        <div class="panel__head">
          <div class="panel__title">
            <span class="num" aria-hidden="true">${String(index + 1).padStart(2, '0')}</span>
            <h2>${ui.escapeHtml(review.eventName || review.eventId || '赛事')}</h2>
          </div>
          <div class="scoreline__score">
            <span class="num-xl" aria-label="总分 ${ui.fmtNum(review.score || 0)}">${ui.fmtNum(review.score || 0)}</span>
            <span class="dim">/ 100 · 排名 ${ui.fmtNum(review.rank || index + 1)}</span>
          </div>
        </div>
        <div class="panel__body">
          <div class="review-card__actions">
            <button class="btn btn--sm btn--ghost" type="button" data-act="drill" data-event="${ui.escapeHtml(review.eventId)}" data-event-name="${ui.escapeHtml(review.eventName || '')}">进入模拟答辩 →</button>
            <button class="btn btn--sm btn--ghost" type="button" data-act="kit" data-event="${ui.escapeHtml(review.eventId)}" data-event-name="${ui.escapeHtml(review.eventName || '')}">生成参赛作战包</button>
          </div>
          ${simBar(review, index)}
          ${weightBars(review)}
          ${
            flags.length
              ? `<div class="warnbox">${flags
                  .map((flag) => `<span class="warnbox__item">⚠ ${ui.escapeHtml(flag)}</span>`)
                  .join('')}</div>`
              : ''
          }
          <div class="dims">
            ${dims.map((dim, i) => `<article class="dim" data-dim="${ui.escapeHtml(dim.key)}">${dimHead(dim, i)}${dimBody(dim, index)}</article>`).join('')}
          </div>
          ${
            anchors.length
              ? `<div>
                  <h4>anchors（文件:行号）</h4>
                  <div class="anchors">${anchors
                    .slice(0, 8)
                    .map(
                      (item) =>
                        `<span class="anchor" title="${ui.escapeHtml(item.quote || '')}">${ui.escapeHtml(
                          `${item.file || '文件'}:${item.line || '?'}`
                        )}</span>`
                    )
                    .join('')}</div>
                </div>`
              : `<span class="panel__hint">无 anchors：投喂带行号的文件后可定位原句</span>`
          }
        </div>
      </section>`;
  }

  // —— What-If 模拟：只改已有 DOM，不清空、不跳滚动 ——
  function applySim() {
    const reviews = (state.result && state.result.reviews) || [];
    if (!reviews.length) return;
    reviews.forEach((review, rIdx) => {
      const panel = root.querySelector(`.review-card[data-review-idx="${rIdx}"]`);
      if (!panel) return;
      const base = Number(review.score) || 0;
      let gain = 0;
      let items = 0;
      // 每维预计分
      const dimGain = {};
      for (const key of state.simToggled) {
        const meta = state.simIndex.get(key);
        if (!meta || meta.reviewIdx !== rIdx) continue;
        gain += meta.points;
        items += 1;
        dimGain[meta.dimKey] = (dimGain[meta.dimKey] || 0) + meta.points;
      }
      const projected = base + gain;
      const hours = items * SIM_HOURS_PER_ITEM;

      const baseEl = panel.querySelector('.simbar__num--base');
      const projEl = panel.querySelector('.simbar__num--proj');
      const gainEl = panel.querySelector('[data-ref="gain"]');
      if (baseEl) {
        const from = parseFloat(String(baseEl.textContent).replace(/[^\d.]/g, '')) || base;
        ui.animateNumber(from, base, (n) => { baseEl.textContent = ui.fmtNum(n); });
      }
      if (projEl) {
        const from = parseFloat(String(projEl.textContent).replace(/[^\d.]/g, '')) || base;
        ui.animateNumber(from, projected, (n) => { projEl.textContent = ui.fmtNum(n); });
      }
      if (gainEl) {
        gainEl.textContent = gain > 0 ? `+${ui.fmtNum(gain)} 分 · 预计 ${hours}h` : '+0 分 · 预计 0h';
        gainEl.classList.toggle('is-on', gain > 0);
      }

      // 维度分数条 + 分数数字
      panel.querySelectorAll('.dim').forEach((dimEl) => {
        const dk = dimEl.dataset.dim;
        const dBase = Number(dimEl.querySelector('.dim__simbar')?.dataset.dimBase) || 0;
        const dMax = Number(dimEl.querySelector('.dim__simbar')?.dataset.dimMax) || 0;
        const dProj = Math.min(dMax, dBase + (dimGain[dk] || 0));
        const fill = dimEl.querySelector('.dim__simbar-fill');
        if (fill) fill.style.width = `${Math.max(0, Math.min(100, (dProj / Math.max(1, dMax)) * 100))}%`;
        const scoreNum = dimEl.querySelector('.dim__score-num');
        if (scoreNum) {
          const from = parseFloat(String(scoreNum.textContent).replace(/[^\d.]/g, '')) || dBase;
          ui.animateNumber(from, dProj, (n) => { scoreNum.textContent = ui.fmtNum(n); }, { duration: 600 });
        }
      });

      // 标签状态
      panel.querySelectorAll('.simtag').forEach((tag) => {
        const on = state.simToggled.has(tag.dataset.simKey);
        tag.classList.toggle('is-on', on);
        const stateEl = tag.querySelector('.simtag__state');
        if (stateEl) stateEl.textContent = on ? '✓ 已模拟补齐' : '模拟补齐';
      });
    });

    // ROI 最高：全局加分最高的单条
    let bestKey = null;
    let bestPts = -1;
    for (const key of state.simToggled) {
      const meta = state.simIndex.get(key);
      if (meta && meta.points > bestPts) { bestPts = meta.points; bestKey = key; }
    }
    root.querySelectorAll('.simtag').forEach((tag) => {
      tag.classList.toggle('is-best', tag.dataset.simKey === bestKey);
    });
  }

  function toggleSim(key) {
    if (!state.simIndex.has(key)) return;
    if (state.simToggled.has(key)) state.simToggled.delete(key);
    else state.simToggled.add(key);
    applySim();
  }

  function resetSim() {
    state.simToggled.clear();
    applySim();
  }

  function render() {
    const box = q('[data-ref="result"]');
    const msg = q('[data-ref="msg"]');
    if (msg) msg.innerHTML = '';
    if (state.status === 'loading') {
      box.innerHTML = `<section class="panel">${ui.loadingLine('本机规则引擎逐维推演中…')}</section>`;
      return;
    }
    if (state.status === 'error') {
      box.innerHTML = ui.stateBox('error', '推演失败', [
        `原因：${state.error}`,
        '请重试，也可以先只选一个赛事。'
      ]);
      return;
    }
    const result = state.result;
    if (!result) {
      box.innerHTML = ui.stateBox('empty', '尚未推演', '选中 1 个赛事即可开始；选中 2 个不同赛事会自动给出分差与 gap 原因。');
      return;
    }
    const reviews = Array.isArray(result.reviews) ? result.reviews : [];
    if (!reviews.length) {
      box.innerHTML = ui.stateBox('empty', '没有推演数据', '该赛事可能缺少评分细则，先到「档案」查看规则证据。');
      return;
    }
    state.simIndex = buildSimIndex(reviews);
    const pair = result.pairDiff;
    const gapBlock =
      pair && Array.isArray(pair.gapReasons) && pair.gapReasons.length
        ? `<section class="panel">
            <div class="panel__head">
              <div class="panel__title"><span class="num" aria-hidden="true">Δ</span><h2>两赛分差</h2></div>
              <span class="chip ${Number(pair.scoreGap) >= 0 ? 'chip--ice' : 'chip--coral'}">分差 ${ui.fmtNum(
            Math.abs(Number(pair.scoreGap) || 0)
          )}</span>
            </div>
            <div class="gap-list">
              ${pair.gapReasons
                .map((item) => {
                  const delta = Number(item.delta) || 0;
                  const maxHigh = Number(item.maxHigh);
                  const maxLow = Number(item.maxLow);
                  const maxText =
                    Number.isFinite(maxHigh) && Number.isFinite(maxLow)
                      ? `<span class="gap__max">满分 ${ui.fmtNum(maxHigh)} vs ${ui.fmtNum(maxLow)}</span>`
                      : '';
                  return `<div class="gap">
                    <span class="gap__name">${ui.escapeHtml(item.label || item.key || '')}</span>
                    <span class="gap__delta ${delta < 0 ? 'gap__delta--neg' : 'gap__delta--pos'}">${
                    delta > 0 ? '+' : ''
                  }${ui.fmtNum(delta)}</span>
                    <span class="gap__detail">${maxText}<span class="reasons">${ui.escapeHtml(item.why || '')}</span></span>
                  </div>`;
                })
                .join('')}
            </div>
          </section>`
        : '';

    box.innerHTML = `${gapBlock}<div class="review-grid">${reviews
      .map((review, index) => reviewBlock(review, index))
      .join('')}</div>`;
    for (const bar of box.querySelectorAll('.wbar__fill')) {
      bar.style.width = `${bar.dataset.w || 0}%`;
    }
    applySim();
  }

  async function runRedteam() {
    const a = q('#ev-a').value;
    const b = q('#ev-b').value;
    const ids = [a, b].filter(Boolean).filter((id, index, arr) => arr.indexOf(id) === index);
    if (!ids.length) {
      ui.toast('请先选择赛事', 'error');
      return;
    }
    state.ids = ids;
    session.arenaIds = ids;
    ctx.store.setLastEvents(ids);
    state.simToggled.clear();
    if (state.controller) state.controller.abort();
    const controller = new AbortController();
    state.controller = controller;
    state.status = 'loading';
    render();
    try {
      const res = await api.redteam({ project: projectPayload(session), eventIds: ids }, { signal: controller.signal });
      if (controller.signal.aborted) return;
      state.result = res;
      session.redteam = res;
      state.status = 'ok';
      render();
      ui.setStatus('推演完成');
    } catch (err) {
      if (isAbort(err)) return;
      state.status = 'error';
      state.error = ui.errorText(err);
      render();
    }
  }

  async function loadCatalog() {
    try {
      const data = await api.catalog();
      const events = Array.isArray(data.events) ? data.events : [];
      state.events = events;
      fillSelects();
      if (!state.ids.length && events.length) {
        state.ids = [events[0].id];
        const first = q('#ev-a');
        if (first) first.value = state.ids[0];
      }
      if (state.ids.length) runRedteam();
    } catch (err) {
      const msg = q('[data-ref="msg"]');
      if (msg) msg.innerHTML = ui.stateBox('error', '目录载入失败', `原因：${ui.errorText(err)}`);
      for (const id of ['#ev-a', '#ev-b']) {
        const select = q(id);
        if (select) select.innerHTML = '<option value="">目录不可用</option>';
      }
    }
  }

  const onChange = (event) => {
    if (!event.target.matches('#ev-a, #ev-b')) return;
    const b = q('#ev-b').value;
    if (b && b === q('#ev-a').value) {
      ui.toast('请选择两个不同赛事', 'error');
      q('#ev-b').value = '';
    }
    runRedteam();
  };

  const onClick = (event) => {
    const simTag = event.target.closest('.simtag');
    if (simTag) { toggleSim(simTag.dataset.simKey); return; }
    const reset = event.target.closest('[data-act="sim-reset"]');
    if (reset) { resetSim(); return; }
    const drillBtn = event.target.closest('[data-act="drill"]');
    if (drillBtn) {
      openDefenseDrill(session, drillBtn.dataset.event, drillBtn.dataset.eventName);
      return;
    }
    const kitBtn = event.target.closest('[data-act="kit"]');
    if (kitBtn) {
      openKitBuilder(session, kitBtn.dataset.event, kitBtn.dataset.eventName);
      return;
    }
    const btn = event.target.closest('[data-act="rerun"]');
    if (!btn) return;
    runRedteam();
  };

  root.addEventListener('change', onChange);
  root.addEventListener('click', onClick);
  renderHint();
  render();
  loadCatalog();

  return {
    unmount() {
      if (state.controller) state.controller.abort();
      root.removeEventListener('change', onChange);
      root.removeEventListener('click', onClick);
    },
    refresh() {
      if (state.ids && state.ids.length) runRedteam();
      else render();
    }
  };
}
