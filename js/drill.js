/* drill.js — 模拟答辩抽屉：调用 /api/defense/drill 走 3 轮，前端管状态与渲染。
   离线规则判分，缺证据处只给待补锚点，绝不编造数字。 */

import { api, isAbort } from './api.js';
import * as ui from './ui.js';
import { openDrawer } from './drawer.js';
import { projectPayload } from './project.js';

const SHORTCUTS = {
  plain: '这个我们已经考虑到了，效果还不错，团队也做了很多工作。',
  hard: '在 3 条线路、样本 12000 条上实测，误差从 6.2 分钟降到 2.4 分钟，相比基线提升 61%；模块分为预测/调度两层。'
};

function loadingHtml() {
  return `<div class="drawer__loading">${ui.loadingLine('本机规则生成追问…')}</div>`;
}

function evalHtml(ev) {
  if (!ev) return '';
  const metrics = ev.metrics && ev.metrics.length
    ? `<span class="chip chip--ice">实测 ${ui.escapeHtml(ev.metrics.slice(0, 4).join(' / '))}</span>`
    : '<span class="chip chip--coral">缺量化指标</span>';
  const flags = [
    ev.hasBaseline ? '' : '<span class="chip chip--coral">缺基线/对照</span>',
    ev.hasModule ? '' : '<span class="chip chip--coral">缺模块说明</span>',
    ev.hasScenario ? '' : '<span class="chip chip--coral">缺真实场景</span>'
  ].filter(Boolean).join('');
  const empties = ev.emptyPhrases && ev.emptyPhrases.length
    ? `<div class="drill__warn">检出空话：${ev.emptyPhrases.map((p) => `<span class="chip chip--coral">${ui.escapeHtml(p)}</span>`).join('')}</div>`
    : '';
  return `
    <div class="drill__eval">
      <div class="drill__eval-head">
        <span>上一轮作答 · ${ui.escapeHtml(ev.verdict || '')}</span>
        <span class="drill__score">${ui.fmtNum(ev.score)}<small>/100 抗压</small></span>
      </div>
      <div class="drill__chips">${metrics}${flags}</div>
      ${empties}
      <div class="drill__rewrite"><b>高分答法（不补数字）：</b>${ui.escapeHtml(ev.rewrite || '')}</div>
    </div>`;
}

export function openDefenseDrill(session, eventId, eventName) {
  const project = projectPayload(session);
  const drawer = openDrawer({
    title: '模拟答辩 · 3 轮压力测试',
    subtitle: eventName || eventId,
    width: 'min(640px, 95vw)'
  });
  const history = [];
  let controller = null;
  let finished = false;

  function render(res) {
    if (res.finished) {
      finished = true;
      const s = res.summary || {};
      drawer.set(`
        <div class="drill">
          <div class="drill__final">
            <div class="drill__final-score">${ui.fmtNum(s.averageScore || 0)}<small>/100 均分</small></div>
            <div class="drill__final-verdict">${ui.escapeHtml(s.verdict || '')}</div>
          </div>
          <div class="drill__hint">3 轮已完成。优先补齐前两个失分维度的实测证据，再上台答辩。</div>
          <div class="btn-row">
            <button class="btn btn--sm btn--ghost" type="button" data-drill="restart">再来一轮</button>
            <button class="btn btn--sm btn--primary" type="button" data-drill="close">关闭</button>
          </div>
        </div>`);
      return;
    }
    const r = res.round || {};
    drawer.set(`
      <div class="drill">
        ${res.previousEvaluation ? evalHtml(res.previousEvaluation) : ''}
        <div class="drill__round">
          <div class="drill__round-head">
            <span class="chip">第 ${ui.fmtNum(r.round || 1)} / 3 轮</span>
            <span class="drill__dim">${ui.escapeHtml(r.dimensionLabel || '')} · 当前 ${ui.fmtNum(r.currentScore || 0)}/${ui.fmtNum(r.currentMax || 0)}</span>
          </div>
          <p class="drill__question">${ui.escapeHtml(r.question || '')}</p>
          <textarea class="textarea drill__answer" rows="4" placeholder="写下你的作答，或选一个快捷答法看判分差异…" data-drill="answer"></textarea>
          <div class="drill__shortcuts">
            <button class="btn btn--sm btn--ghost" type="button" data-shortcut="plain">普通答法（易被判空话）</button>
            <button class="btn btn--sm btn--ghost" type="button" data-shortcut="hard">硬核证据答法</button>
          </div>
          <div class="btn-row">
            <button class="btn btn--sm btn--primary" type="button" data-drill="submit">提交作答</button>
            <span class="dim">⌘/Ctrl + Enter 快速提交</span>
          </div>
        </div>
      </div>`);
  }

  async function loadRound(round, answer) {
    drawer.set(loadingHtml());
    if (controller) controller.abort();
    controller = new AbortController();
    try {
      const res = await api.defenseDrill(
        { project, eventId, round, answer: answer || '', history },
        { signal: controller.signal }
      );
      if (controller.signal.aborted) return;
      if (res.previousEvaluation) {
        history.push({ round: (typeof round === 'number' ? round : 3) - 1, ...res.previousEvaluation });
      }
      render(res);
      ui.setStatus(`答辩第 ${res.round ? res.round.round : '完成'} 轮`);
    } catch (err) {
      if (isAbort(err)) return;
      drawer.set(ui.stateBox('error', '答辩请求失败', ui.errorText(err)));
    }
  }

  function submit() {
    if (finished) return;
    const ta = drawer.body.querySelector('[data-drill="answer"]');
    const answer = ta ? ta.value : '';
    const nextRound = history.length + 2; // history has rounds 1..n answered; next is n+2... let's track current
    // current round = history.length + 1
    const current = history.length + 1;
    if (current >= 3) loadRound('finish', answer);
    else loadRound(current + 1, answer);
  }

  drawer.body.addEventListener('click', (event) => {
    const shortcut = event.target.closest('[data-shortcut]');
    if (shortcut) {
      const ta = drawer.body.querySelector('[data-drill="answer"]');
      if (ta) { ta.value = SHORTCUTS[shortcut.dataset.shortcut] || ''; ta.focus(); }
      return;
    }
    const act = event.target.closest('[data-drill]');
    if (!act) return;
    if (act.dataset.drill === 'submit') submit();
    else if (act.dataset.drill === 'restart') { history.length = 0; finished = false; loadRound(1, ''); }
    else if (act.dataset.drill === 'close') drawer.close();
  });
  drawer.body.addEventListener('keydown', (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      submit();
    }
  });

  loadRound(1, '');
  return drawer;
}
