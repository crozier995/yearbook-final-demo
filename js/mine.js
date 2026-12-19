/* mine.js — 我的赛季：收藏、上次方案快照与基准日、导出 ICS / Markdown */

import { api } from './api.js';
import * as ui from './ui.js';

function template() {
  return `
    <div class="view-head">
      <div class="view-head__title">
        <span class="num-lg" aria-hidden="true">08</span>
        <h1>我的赛季</h1>
        <span class="view-head__sub">收藏与方案在本机持久化</span>
      </div>
      <div class="btn-row">
        <button class="btn btn--sm" type="button" data-act="ics">导出 ICS</button>
        <button class="btn btn--sm btn--ghost" type="button" data-act="md">导出 Markdown</button>
      </div>
    </div>

    <div class="layout layout--2">
      <section class="panel" aria-labelledby="h-fav">
        <div class="panel__head">
          <div class="panel__title"><span class="num" aria-hidden="true">01</span><h2 id="h-fav">收藏赛事</h2></div>
          <span class="panel__hint" data-ref="fav-count"></span>
        </div>
        <div class="panel__body">
          <div class="favlist" data-ref="favlist"></div>
          <div data-ref="msg"></div>
        </div>
      </section>

      <section class="panel" aria-labelledby="h-snap">
        <div class="panel__head">
          <div class="panel__title"><span class="num" aria-hidden="true">02</span><h2 id="h-snap">上次方案快照</h2></div>
          <span class="panel__hint" data-ref="asof"></span>
        </div>
        <div class="panel__body" data-ref="snapshot"></div>
      </section>
    </div>

    <section class="panel" aria-labelledby="h-export">
      <div class="panel__head">
        <div class="panel__title"><span class="num" aria-hidden="true">03</span><h2 id="h-export">导出</h2></div>
        <span class="panel__hint">只导出脱敏内容与目录字段</span>
      </div>
      <div class="panel__body">
        <div class="metrics">
          <div class="metric"><span class="metric__label">收藏</span><span class="metric__value" data-ref="m-fav">0</span></div>
          <div class="metric metric--ice"><span class="metric__label">方案</span><span class="metric__value" data-ref="m-plan">—</span></div>
          <div class="metric"><span class="metric__label">脱敏正文</span><span class="metric__value" data-ref="m-redact">—</span></div>
        </div>
        <span class="panel__hint">ICS 只包含收藏赛事的报名/提交节点；Markdown 只包含合规体检后的脱敏正文与发现摘要。</span>
      </div>
    </section>
  `;
}

export function mount(root, ctx) {
  const session = ctx.session;
  root.innerHTML = template();
  const q = (selector) => root.querySelector(selector);

  const nameMap = new Map();
  const state = { busy: false };

  function updateMetrics() {
    const fav = q('[data-ref="m-fav"]');
    const plan = q('[data-ref="m-plan"]');
    const redact = q('[data-ref="m-redact"]');
    if (fav) fav.textContent = String(ctx.store.favorites.length);
    if (plan) plan.textContent = ctx.store.lastPlan || session.plan ? '已存' : '—';
    if (redact) redact.textContent = session.compliance && session.compliance.redactedText ? '就绪' : '—';
  }

  function renderFavorites() {
    const box = q('[data-ref="favlist"]');
    const favorites = ctx.store.favorites;
    const count = q('[data-ref="fav-count"]');
    if (count) count.textContent = `${favorites.length} 项`;
    if (!favorites.length) {
      box.innerHTML = ui.stateBox('empty', '还没有收藏', '到「星盘」或「档案」点亮 ☆，刷新后仍会保留。');
      return;
    }
    box.innerHTML = favorites
      .map(
        (id) => `<div class="favrow">
          <span>
            <span class="favrow__name">${ui.escapeHtml(nameMap.get(id) || id)}</span>
            <span class="favrow__meta">${ui.escapeHtml(id)}</span>
          </span>
          <button class="btn btn--sm btn--ghost" type="button" data-remove="${ui.escapeHtml(id)}"
            aria-label="取消收藏 ${ui.escapeHtml(nameMap.get(id) || id)}">移除</button>
        </div>`
      )
      .join('');
  }

  function renderSnapshot() {
    const box = q('[data-ref="snapshot"]');
    const asof = q('[data-ref="asof"]');
    const plan = ctx.store.lastPlan || session.plan || null;
    if (asof) asof.textContent = ctx.store.asOf ? `基准日 ${ctx.store.asOf}` : '未设置基准日';
    if (!plan) {
      box.innerHTML = ui.stateBox('empty', '还没有方案', '到「赛季优化」调一次条件，方案会自动存到本机。');
      return;
    }
    const legs = Array.isArray(plan.legs) ? plan.legs : [];
    const excluded = Array.isArray(plan.excluded) ? plan.excluded : [];
    box.innerHTML = `
      <div class="snapshot">
        <div class="snapshot__row"><b>基准日</b><span>${ui.escapeHtml(plan.asOf || ctx.store.asOf || '—')}</span></div>
        <div class="snapshot__row"><b>窗口</b><span>${ui.escapeHtml(
          plan.window ? `${plan.window.start} → ${plan.window.end}` : '—'
        )}</span></div>
        <div class="snapshot__row"><b>可行</b><span>${plan.feasible ? '是' : '否'} · ${legs.length} 场</span></div>
        <div class="snapshot__row"><b>复用率</b><span>${ui.fmtPct(plan.reuseRate || 0)} · 跨赛 ${ui.fmtPct(
      plan.crossReuseRate || 0
    )}</span></div>
        <div class="snapshot__row"><b>工时</b><span>节省 ${ui.fmtHours(plan.savedHours || 0)} / 基线 ${ui.fmtHours(
      plan.baselineHours || 0
    )}</span></div>
        <div class="snapshot__row"><b>负荷</b><span>${ui.fmtHours(plan.totalHours || 0)} / ${ui.fmtHours(
      plan.capacityHours || 0
    )}</span></div>
      </div>
      <div>
        <h4>串赛列表</h4>
        <div class="chips">${
          legs.length
            ? legs
                .map(
                  (leg) =>
                    `<span class="chip chip--brass">${ui.escapeHtml(leg.name || leg.eventId || '')} · ${ui.fmtHours(
                      leg.incrementalHours || 0
                    )}</span>`
                )
                .join('')
            : '<span class="panel__hint">无可行赛事</span>'
        }</div>
      </div>
      ${
        excluded.length
          ? `<div>
              <h4>落选</h4>
              <div class="chips">${excluded
                .slice(0, 6)
                .map(
                  (item) =>
                    `<span class="chip chip--coral">${ui.escapeHtml(item.name || item.eventId || '')} · ${ui.escapeHtml(
                      ui.EXCLUDE_LABELS[item.code] || item.code || ''
                    )}</span>`
                )
                .join('')}</div>
            </div>`
          : ''
      }
    `;
  }

  async function exportIcs() {
    if (state.busy) return;
    const favorites = ctx.store.favorites;
    if (!favorites.length) {
      ui.toast('先收藏赛事，再导出 ICS', 'error');
      return;
    }
    state.busy = true;
    try {
      const { blob, filename } = await api.exportIcs({
        eventIds: favorites,
        phases: ['registration_deadline', 'submission_deadline']
      });
      ui.downloadBlob(blob, filename || 'season.ics');
      ui.toast('已导出 season.ics', 'ok');
    } catch (err) {
      ui.toast(`导出 ICS 失败：${ui.errorText(err)}`, 'error');
    } finally {
      state.busy = false;
    }
  }

  async function exportMarkdown() {
    if (state.busy) return;
    const compliance = session.compliance;
    const redactedText = compliance && compliance.redactedText ? compliance.redactedText : '';
    if (!redactedText) {
      ui.toast('先在「合规体检」得到脱敏正文，才能导出 Markdown', 'error');
      return;
    }
    state.busy = true;
    try {
      const ingest = session.ingest;
      const { blob, filename } = await api.exportMarkdown({
        project: {
          name: (ingest && ingest.project && ingest.project.name) || '未命名项目',
          description: (ingest && ingest.project && ingest.project.description) || '',
          ingestedSummary: (ingest && ingest.ingestedSummary) || null
        },
        redactedText,
        findings: Array.isArray(compliance.findings) ? compliance.findings : [],
        analysis: session.analysis || null
      });
      ui.downloadBlob(blob, filename || 'submission.md');
      ui.toast('已导出 submission.md（仅脱敏内容）', 'ok');
    } catch (err) {
      ui.toast(`导出 Markdown 失败：${ui.errorText(err)}`, 'error');
    } finally {
      state.busy = false;
    }
  }

  const onClick = (event) => {
    const remove = event.target.closest('[data-remove]');
    if (remove) {
      ctx.store.toggleFavorite(remove.dataset.remove);
      renderFavorites();
      updateMetrics();
      ui.toast('已取消收藏', 'ok');
      return;
    }
    const act = event.target.closest('[data-act]');
    if (!act) return;
    if (act.dataset.act === 'ics') exportIcs();
    else if (act.dataset.act === 'md') exportMarkdown();
  };

  root.addEventListener('click', onClick);
  renderFavorites();
  renderSnapshot();
  updateMetrics();

  api
    .catalog()
    .then((data) => {
      for (const event of Array.isArray(data.events) ? data.events : []) {
        nameMap.set(event.id, event.name || event.id);
      }
      renderFavorites();
    })
    .catch(() => {
      /* 名称解析失败时用 id 兜底，不阻塞导出 */
    });

  return {
    unmount() {
      root.removeEventListener('click', onClick);
    }
  };
}
