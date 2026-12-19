/* compliance.js — 合规体检：文本 + 多文件 + 赛事多选 → /api/compliance-audit，
   发现列表（文件:行号/类型/盲审/脱敏片段）、脱敏预览、边界三分类、warnings。 */

import { api, filesToPayload, isAbort } from './api.js';
import * as ui from './ui.js';
import { runDemoPack, demoSummary } from './demopack.js';

function template(ctx) {
  const embedded = !!(ctx && ctx.embedded);
  const head = embedded
    ? ''
    : `
    <div class="view-head">
      <div class="view-head__title">
        <span class="num-lg" aria-hidden="true">04</span>
        <h1>合规体检</h1>
        <span class="view-head__sub">脱敏在本机完成 · 导出只含脱敏内容</span>
      </div>
      <div class="btn-row">
        <button class="btn btn--sm btn--ghost" type="button" data-act="demo">一键埋雷包</button>
      </div>
    </div>`;
  const inputCol = embedded
    ? ''
    : `
      <div class="col">
        <section class="panel" aria-labelledby="h-input">
          <div class="panel__head">
            <div class="panel__title"><span class="num" aria-hidden="true">01</span><h2 id="h-input">体检材料</h2></div>
            <span class="panel__hint">不上传云端</span>
          </div>
          <div class="panel__body">
            <div class="field">
              <label for="k-name">材料名</label>
              <input class="input" id="k-name" type="text" maxlength="80" placeholder="例如：挑战杯申报书 v3">
            </div>
            <div class="field">
              <label for="k-text">正文（可直接粘贴）</label>
              <textarea class="textarea" id="k-text" rows="6" maxlength="60000"
                placeholder="粘贴申报书/说明文档正文，本机会标注密钥、手机号、学号、本机路径等风险"></textarea>
            </div>
            <div class="field">
              <label for="k-files">附件（可多选）</label>
              <input class="input" id="k-files" type="file" multiple
                accept=".txt,.md,.py,.js,.json,.csv,.docx,.pptx,.pdf,.zip">
            </div>
            <div class="field">
              <span class="field__label">关联赛事（用于边界体检）</span>
              <details class="details" id="event-picker">
                <summary><span class="details__summary-text" data-ref="event-summary">关联赛事 · 默认折叠，可搜索</span></summary>
                <div class="details__body">
                  <input class="input" id="k-event-search" type="search" placeholder="搜索赛事名称 / 类别…" autocomplete="off">
                  <div class="checks" data-ref="event-checks">
                    <span class="panel__hint">载入目录中…</span>
                  </div>
                </div>
              </details>
            </div>
            <div class="btn-row">
              <button class="btn btn--primary btn--sm" type="button" data-act="audit">开始体检</button>
              <button class="btn btn--sm btn--ghost" type="button" data-act="download" disabled>下载脱敏 TXT</button>
            </div>
            <div data-ref="msg"></div>
          </div>
        </section>
      </div>`;
  return `
    ${head}
    <div class="${embedded ? 'layout' : 'layout layout--split'}">
      ${inputCol}
      <div class="col" data-ref="result"></div>
    </div>
  `;
}

function eventPickerMarkup() {
  return `<details class="details" id="event-picker">
    <summary><span class="details__summary-text" data-ref="event-summary">关联赛事 · 默认折叠，可搜索</span></summary>
    <div class="details__body">
      <input class="input" id="k-event-search" type="search" placeholder="搜索赛事名称 / 类别…" autocomplete="off">
      <div class="checks" data-ref="event-checks">
        <span class="panel__hint">载入目录中…</span>
      </div>
      <span class="panel__hint">勾选后点「重新扫描」，可更新边界条款。</span>
    </div>
  </details>`;
}

function originalTextFromSession(session) {
  const ingest = (session && session.ingest) || null;
  const summary = (ingest && ingest.ingestedSummary) || {};
  const project = (ingest && ingest.project) || {};
  return String(summary.extractedText || project.extractedText || '');
}

export function mount(root, ctx) {
  const session = ctx.session;
  const state = {
    events: [],
    selected: new Set(session.complianceEventIds || []),
    query: '',
    result: session.compliance || null,
    status: session.compliance ? 'ok' : 'idle',
    error: '',
    controller: null,
    originalText: originalTextFromSession(session),
    diffOnlyChanged: false
  };

  root.innerHTML = template(ctx);
  const q = (selector) => root.querySelector(selector);

  function renderEventChecks() {
    const box = q('[data-ref="event-checks"]');
    const summary = q('[data-ref="event-summary"]');
    if (summary) {
      const picked = state.selected.size;
      summary.textContent = state.events.length
        ? `关联赛事 · ${state.events.length} 项可选${picked ? ` · 已选 ${picked}` : ''}（可搜索）`
        : '关联赛事 · 目录载入中';
    }
    if (!box) return;
    if (!state.events.length) {
      box.innerHTML = '<span class="panel__hint">目录不可用，可只做文本体检</span>';
      return;
    }
    const query = state.query.trim().toLowerCase();
    const filtered = state.events.filter((event) => {
      if (!query) return true;
      const haystack = `${event.name || ''} ${event.category || ''} ${event.id || ''}`.toLowerCase();
      return haystack.includes(query);
    });
    if (!filtered.length) {
      box.innerHTML = '<span class="panel__hint">没有匹配的赛事，换个关键词试试</span>';
      return;
    }
    box.innerHTML = filtered
      .map(
        (event) => `<label class="check">
          <input type="checkbox" value="${ui.escapeHtml(event.id)}" data-event-check${
            state.selected.has(event.id) ? ' checked' : ''
          }>
          <span>${ui.escapeHtml(event.name || event.id)}</span>
        </label>`
      )
      .join('');
  }

  function diffMarkup() {
    const orig = state.originalText || '';
    const red = (state.result && state.result.redactedText) || '';
    if (!orig || !red) return '<span class="panel__hint">缺少原文，无法对照（投喂项目或粘贴正文后可显示）。</span>';
    const oLines = orig.split('\n');
    const rLines = red.split('\n');
    const n = Math.max(oLines.length, rLines.length);
    let changedCount = 0;
    const rows = [];
    for (let i = 0; i < n; i++) {
      const o = oLines[i] || '';
      const r = rLines[i] || '';
      const changed = o !== r;
      if (changed) changedCount++;
      if (state.diffOnlyChanged && !changed) continue;
      rows.push(`<div class="diff__row${changed ? ' is-changed' : ''}">
        <span class="diff__ln">${i + 1}</span>
        <pre class="diff__col diff__col--orig${changed ? ' diff--hit' : ''}">${ui.escapeHtml(o) || '&nbsp;'}</pre>
        <pre class="diff__col diff__col--red${changed ? ' diff--ok' : ''}">${ui.escapeHtml(r) || '&nbsp;'}</pre>
      </div>`);
    }
    if (!rows.length) rows.push('<div class="diff__row"><span class="dim">没有改动行</span></div>');
    return `<div class="diff__head"><span>行</span><span>原文</span><span>脱敏后</span></div>
      <div class="diff" data-ref="diff-body">${rows.join('')}</div>
      <span class="panel__hint">共 ${changedCount} 行改动 · 左侧红色为原文命中，右侧绿色为脱敏占位</span>`;
  }

  function renderDiff() {
    const c = q('[data-ref="diff"]');
    if (c) c.innerHTML = diffMarkup();
  }

  function render() {
    const box = q('[data-ref="result"]');
    const msg = q('[data-ref="msg"]');
    const dl = q('[data-act="download"]');
    if (state.result && state.result.redactedText) {
      if (dl) dl.disabled = false;
    } else if (dl) {
      dl.disabled = true;
    }
    if (msg) msg.innerHTML = '';

    if (state.status === 'loading') {
      box.innerHTML = `<section class="panel">${ui.loadingLine('本机扫描敏感信息与边界条款…')}</section>`;
      return;
    }
    if (state.status === 'error') {
      box.innerHTML = ui.stateBox('error', '体检失败', [`原因：${state.error}`, '可缩减正文长度或稍后重试。']);
      return;
    }
    const result = state.result;
    if (!result) {
      if (ctx.embedded) {
        box.innerHTML = `${ui.stateBox(
          'empty',
          '尚未体检',
          '当前项目已在本机解析，可立即扫描敏感信息与边界条款。'
        )}<div class="btn-row" style="justify-content:center;margin-top:10px"><button class="btn btn--sm btn--primary" type="button" data-act="audit">扫描当前项目</button></div>`;
      } else {
        box.innerHTML = ui.stateBox('empty', '尚未体检', '粘贴正文或选择文件后点「开始体检」；也可先跑「一键埋雷包」看检出效果。');
      }
      return;
    }
    const actions = ctx.embedded
      ? `<div class="btn-row"><button class="btn btn--sm btn--ghost" type="button" data-act="audit">重新扫描</button><button class="btn btn--sm btn--ghost" type="button" data-act="download"${result.redactedText ? '' : ' disabled'}>下载脱敏 TXT</button></div>`
      : '';

    const findings = Array.isArray(result.findings) ? result.findings : [];
    const warnings = Array.isArray(result.warnings) ? result.warnings : [];
    const boundaries = Array.isArray(result.boundaries) ? result.boundaries : [];
    const stats = result.stats || {};
    const blindCount = findings.filter((item) => item.blind).length;

    const metrics = `
      <div class="metrics">
        <div class="metric"><span class="metric__label">发现</span><span class="metric__value">${ui.fmtNum(
          findings.length
        )}</span></div>
        <div class="metric metric--coral"><span class="metric__label">盲审敏感</span><span class="metric__value">${ui.fmtNum(
          blindCount
        )}</span></div>
        <div class="metric metric--ice"><span class="metric__label">字数</span><span class="metric__value">${ui.fmtNum(
          stats.chars || 0
        )}</span></div>
        <div class="metric"><span class="metric__label">文件</span><span class="metric__value">${ui.fmtNum(
          stats.files || 0
        )}</span></div>
      </div>`;

    const findingsMarkup = findings.length
      ? `<div class="findings">${findings
          .map(
            (item) => `
          <div class="finding finding--${ui.escapeHtml(item.severity || 'low')}">
            <span class="finding__loc">${ui.escapeHtml(item.file || '正文')}:${ui.fmtNum(item.line || 0)}</span>
            <span class="finding__meta">
              <span class="chip">${ui.escapeHtml(ui.kindLabel(item.kind))}</span>
              <span class="chip chip--coral">${ui.escapeHtml(ui.severityLabel(item.severity))}</span>
              ${item.blind ? '<span class="chip chip--coral">盲审敏感</span>' : ''}
            </span>
            <span class="finding__snippet">${ui.escapeHtml(item.redacted || item.snippet || '')}</span>
          </div>`
          )
          .join('')}</div>`
      : ui.stateBox('empty', '未发现敏感信息', '仍建议人工复核图片与附件内文字。');

    const groupTpl = ui.TIER_ORDER.map((tier) => {
      const items = boundaries.filter((item) => (item.tier || '旧作待核') === tier);
      if (!items.length) return '';
      return `<div>
        <h4>${ui.escapeHtml(tier)} <span class="chip">${items.length}</span></h4>
        <div class="bounds">
          ${items
            .map((item) => {
              const evidence = item.evidence || {};
              const impl = Array.isArray(item.newImplementation) ? item.newImplementation : [];
              const data = Array.isArray(item.newData) ? item.newData : [];
              const contrib = Array.isArray(item.contributions) ? item.contributions : [];
              return `<article class="bound">
                <div class="bound__head">
                  <span class="bound__name">${ui.escapeHtml(item.name || item.eventId || '')}</span>
                  <span class="chip">${ui.escapeHtml(item.cycle ? `周期 ${item.cycle}` : '周期待核')}</span>
                  <span class="chip ${item.verified ? 'chip--ice' : ''}">${item.verified ? '官方条款已核' : '官方条款待核'}</span>
                </div>
                <div class="quote quote--parch">${ui.escapeHtml(evidence.quote || '未取得条款原文，需向主办方索取')}</div>
                <span class="panel__hint">出处：${ui.escapeHtml(evidence.source || '待核')}</span>
                <div class="bound__lists">
                  <div class="bound__list"><h5>新增实现</h5>${
                    impl.length ? impl.map((line) => `<li>${ui.escapeHtml(line)}</li>`).join('') : '<li class="dim">待补</li>'
                  }</div>
                  <div class="bound__list"><h5>新增数据</h5>${
                    data.length ? data.map((line) => `<li>${ui.escapeHtml(line)}</li>`).join('') : '<li class="dim">待补</li>'
                  }</div>
                  <div class="bound__list"><h5>贡献归属</h5>${
                    contrib.length
                      ? contrib.map((line) => `<li>${ui.escapeHtml(line)}</li>`).join('')
                      : '<li class="dim">待补</li>'
                  }</div>
                </div>
              </article>`;
            })
            .join('')}
        </div>
      </div>`;
    }).join('');

    box.innerHTML = `
      ${
        ctx.embedded
          ? `<section class="panel panel--tight">${eventPickerMarkup()}</section>`
          : ''
      }
      <section class="panel">
        <div class="panel__head">
          <div class="panel__title"><span class="num" aria-hidden="true">02</span><h2>体检结论</h2></div>
          <span class="chip">引擎 ${ui.escapeHtml(result.engine || 'rules')}</span>
          ${actions}
        </div>
        <div class="panel__body">
          ${metrics}
          ${
            warnings.length
              ? `<div class="warnbox">${warnings
                  .map((item) => `<span class="warnbox__item">⚠ ${ui.escapeHtml(item.message || item.code || item)}</span>`)
                  .join('')}</div>`
              : ''
          }
          ${findingsMarkup}
        </div>
      </section>

      <section class="panel">
        <div class="panel__head">
          <div class="panel__title"><span class="num" aria-hidden="true">03</span><h2>原文 / 脱敏对照</h2></div>
          <label class="switch"><input type="checkbox" data-act="diff-toggle"${state.diffOnlyChanged ? ' checked' : ''}><span class="switch__box"></span>只看改动行</label>
        </div>
        <div class="panel__body" data-ref="diff"></div>
      </section>

      <section class="panel">
        <div class="panel__head">
          <div class="panel__title"><span class="num" aria-hidden="true">04</span><h2>脱敏预览</h2></div>
          <span class="panel__hint">导出只包含这段内容</span>
        </div>
        <div class="panel__body">
          <pre class="redact" tabindex="0" aria-label="脱敏后正文预览">${ui.escapeHtml(result.redactedText || '（空）')}</pre>
        </div>
      </section>

      <section class="panel">
        <div class="panel__head">
          <div class="panel__title"><span class="num" aria-hidden="true">05</span><h2>边界条款</h2></div>
          <span class="panel__hint">赛题训练 / 原创隔离 / 旧作待核</span>
        </div>
        <div class="panel__body">
          ${groupTpl || ui.stateBox('empty', '没有关联赛事条款', '在左侧勾选赛事后重跑体检，可得到条款出处与新增贡献清单。')}
        </div>
      </section>
    `;
    renderEventChecks();
    renderDiff();
  }

  async function runAudit() {
    const text = q('#k-text').value;
    const files = q('#k-files').files;
    if (!text.trim() && (!files || !files.length)) {
      ui.toast('请粘贴正文或选择文件', 'error');
      return;
    }
    if (state.controller) state.controller.abort();
    const controller = new AbortController();
    state.controller = controller;
    state.status = 'loading';
    render();
    try {
      const payloadFiles = await filesToPayload(files || [], {
        onSkip: (file, why) => ui.toast(`${file.name} 已跳过：${why}`, 'error')
      });
      const payload = {
        name: q('#k-name').value.trim() || '申报材料',
        text,
        description: '',
        files: payloadFiles,
        eventIds: Array.from(state.selected)
      };
      state.originalText = [text, ...payloadFiles.map((f) => f.text || '')].filter(Boolean).join('\n---\n');
      const res = await api.complianceAudit(payload, { signal: controller.signal });
      if (controller.signal.aborted) return;
      state.result = res;
      session.compliance = res;
      state.status = 'ok';
      render();
      ui.toast(`体检完成：${(res.findings || []).length} 处风险`, 'ok');
      ui.setStatus('体检完成');
    } catch (err) {
      if (isAbort(err)) return;
      state.status = 'error';
      state.error = ui.errorText(err);
      render();
    }
  }

  async function runAuditFromSession() {
    const ingest = session.ingest;
    const summary = (ingest && ingest.ingestedSummary) || {};
    const text = String(summary.extractedText || '');
    const proj = (ingest && ingest.project) || {};
    if (!text.trim()) {
      ui.toast('当前项目没有可扫描的正文', 'error');
      return;
    }
    if (state.controller) state.controller.abort();
    const controller = new AbortController();
    state.controller = controller;
    state.status = 'loading';
    render();
    try {
      const payload = {
        name: proj.name || '当前项目',
        text: text.slice(0, 200000),
        description: proj.description || '',
        files: [],
        eventIds: Array.from(new Set([...(session.complianceEventIds || []), ...state.selected]))
      };
      state.originalText = text;
      const res = await api.complianceAudit(payload, { signal: controller.signal, timeoutMs: 120000 });
      if (controller.signal.aborted) return;
      state.result = res;
      session.compliance = res;
      state.status = 'ok';
      render();
      ui.toast(`体检完成：${(res.findings || []).length} 处风险`, 'ok');
    } catch (err) {
      if (isAbort(err)) return;
      state.status = 'error';
      state.error = ui.errorText(err);
      render();
    }
  }

  function downloadRedacted() {
    const result = state.result;
    if (!result || !result.redactedText) {
      ui.toast('没有可导出的脱敏内容', 'error');
      return;
    }
    const nameEl = q('#k-name');
    const fallback = (session.ingest && session.ingest.project && session.ingest.project.name) || '申报材料';
    const name = ((nameEl && nameEl.value.trim()) || fallback).replace(/[\\/:*?"<>|]/g, '_');
    ui.downloadText(result.redactedText, `${name}-脱敏.txt`, 'text/plain;charset=utf-8');
    ui.toast('已导出脱敏 TXT（仅含脱敏内容）', 'ok');
  }

  async function loadDemo() {
    const btn = q('[data-act="demo"]');
    if (btn) btn.disabled = true;
    ui.toast('正在通过浏览器规则引擎处理虚构示例…');
    try {
      const pack = await runDemoPack();
      session.ingest = pack.ingest;
      session.compliance = pack.audit;
      state.result = pack.audit;
      state.status = 'ok';
      state.originalText = pack.files.map((f) => f.text || '').join('\n---\n');
      state.selected = new Set((pack.audit.boundaries || []).map((item) => item.eventId));
      const kText = q('#k-text');
      const kName = q('#k-name');
      if (kText) kText.value = pack.files[0].text;
      if (kName) kName.value = '一键埋雷包 · 申报书草稿';
      renderEventChecks();
      render();
      const summary = demoSummary();
      ui.toast(`埋雷包体检完成：${(pack.audit.findings || []).length} 处风险（${summary.school} 虚构项目）`, 'ok');
      ui.setStatus('埋雷包体检完成');
    } catch (err) {
      ui.toast(`埋雷包执行失败：${ui.errorText(err)}`, 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  const onClick = (event) => {
    const btn = event.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    if (act === 'audit') {
      if (ctx.embedded) runAuditFromSession();
      else runAudit();
    } else if (act === 'download') downloadRedacted();
    else if (act === 'demo') loadDemo();
  };

  const onChange = (event) => {
    const target = event.target;
    if (target.matches('[data-act="diff-toggle"]')) {
      state.diffOnlyChanged = target.checked;
      renderDiff();
      return;
    }
    if (target.matches('[data-event-check]')) {
      if (target.checked) state.selected.add(target.value);
      else state.selected.delete(target.value);
      session.complianceEventIds = Array.from(state.selected);
      const summary = q('[data-ref="event-summary"]');
      if (summary) summary.textContent = `关联赛事 · 已选 ${state.selected.size}（可搜索）`;
    }
  };

  const onSearch = (event) => {
    if (!event.target || event.target.id !== 'k-event-search') return;
    state.query = event.target.value;
    renderEventChecks();
  };

  root.addEventListener('click', onClick);
  root.addEventListener('change', onChange);
  root.addEventListener('input', onSearch);
  render();

  api
    .catalog()
    .then((data) => {
      state.events = Array.isArray(data.events) ? data.events : [];
      renderEventChecks();
    })
    .catch((err) => {
      const box = q('[data-ref="event-checks"]');
      if (box) box.innerHTML = `<span class="panel__hint">目录载入失败：${ui.escapeHtml(ui.errorText(err))}</span>`;
    });

  return {
    unmount() {
      if (state.controller) state.controller.abort();
      root.removeEventListener('click', onClick);
      root.removeEventListener('change', onChange);
      root.removeEventListener('input', onSearch);
    },
    refresh() {
      if (session.compliance) {
        state.result = session.compliance;
        state.status = 'ok';
      }
      if (!state.originalText) state.originalText = originalTextFromSession(session);
      render();
    }
  };
}
