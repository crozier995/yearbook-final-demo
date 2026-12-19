/* calendar.js — 赛历：横向流动时间光带（默认）+ 列表视图
   6 轨彩色时间光带按真实日期铺开 89 项赛事；拖动时间、播放/暂停、回到今天、
   悬停磨砂浮卡、点击详情或设为红队目标 / 加入我的赛季。
   「流动银河 / 列表视图」切换按钮始终可见，可随时切回。 */

import { api } from './api.js';
import * as ui from './ui.js';
import { mountTimeband, LANES } from './timeband.js';

const SPAN = 6;
const COL_W = 96;
const LANE_H = 17;
const MAX_LANES = 6;

function template() {
  return `
    <div class="view-head">
      <div class="view-head__title">
        <h1>赛历 · 时间，铺开。</h1>
        <span class="view-head__sub">6 条学科光带 · 真实日期铺开 · 拖动时间查看赛季全貌</span>
      </div>
      <div class="chips" data-ref="stats"></div>
    </div>

    <section class="panel" aria-labelledby="h-band">
      <div class="panel__head">
        <div class="panel__title">
          <h2 id="h-band">THE SEASON IN MOTION</h2>
          <span class="panel__hint">已核节点实心光点 · 参考节点空心光圈</span>
        </div>
        <div class="segmented" data-ref="viewswitch" role="group" aria-label="视图切换">
          <button class="segmented__btn is-active" type="button" data-view="galaxy" aria-pressed="true">流动银河</button>
          <button class="segmented__btn" type="button" data-view="list" aria-pressed="false">列表视图</button>
        </div>
      </div>
      <div class="panel__body">
        <div data-ref="band"></div>
      </div>
    </section>

    <section class="panel" data-ref="list-panel" aria-labelledby="h-cal" hidden>
      <div class="panel__head">
        <div class="panel__title">
          <h2 id="h-cal">列表视图</h2>
          <span class="panel__hint">横向时间轴 · 节点不混用报名与提交</span>
        </div>
        <div class="segmented" role="group" aria-label="视图切换">
          <button class="segmented__btn" type="button" data-view="galaxy" aria-pressed="false">流动银河</button>
          <button class="segmented__btn is-active" type="button" data-view="list" aria-pressed="true">列表视图</button>
        </div>
      </div>
      <div class="panel__body">
        <p class="panel__hint">
          「窗口」= 官方公布的报名/提交区间或往年稳定节奏，日期仍待当年简章确认；「待核」= 未取得任何可用日期，只参与匹配与排序，不排期。
        </p>
        <div class="cal" data-ref="chart"></div>
      </div>
    </section>

    <section class="panel" data-ref="table-panel" aria-labelledby="h-list" hidden>
      <div class="panel__head">
        <div class="panel__title"><h2 id="h-list">节点清单</h2></div>
        <span class="panel__hint">点任一行出档案</span>
      </div>
      <div class="panel__body" data-ref="list"></div>
    </section>
  `;
}

function buildMonths(asOf) {
  const base = new Date(`${asOf}T00:00:00`);
  const start = Number.isNaN(base.getTime()) ? new Date() : base;
  const first = new Date(start.getFullYear(), start.getMonth(), 1);
  const months = [];
  for (let i = -SPAN; i <= SPAN; i += 1) {
    const d = new Date(first.getFullYear(), first.getMonth() + i, 1);
    months.push({
      year: d.getFullYear(),
      month: d.getMonth() + 1,
      days: new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(),
      isCurrent: i === 0
    });
  }
  return months;
}

function monthIndexFor(months, isoDate) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(isoDate || ''));
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const index = months.findIndex((item) => item.year === year && item.month === month);
  if (index < 0) return null;
  return { index, day };
}

function buildChart(events, months, asOf) {
  const dated = [];
  const undated = [];
  for (const event of events) {
    const milestones = Array.isArray(event.milestones) ? event.milestones : [];
    for (const milestone of milestones) {
      if (!milestone) continue;
      if (!milestone.date) {
        undated.push({ event, milestone });
        continue;
      }
      const placed = monthIndexFor(months, milestone.date);
      if (!placed) continue;
      dated.push({
        event,
        milestone,
        monthIndex: placed.index,
        day: Math.min(placed.day, months[placed.index].days)
      });
    }
  }

  const byMonth = new Map();
  for (const item of dated) {
    if (!byMonth.has(item.monthIndex)) byMonth.set(item.monthIndex, []);
    byMonth.get(item.monthIndex).push(item);
  }

  let maxLane = 0;
  for (const [, items] of byMonth) {
    items.sort((a, b) => a.day - b.day);
    items.forEach((item, index) => {
      item.lane = Math.min(index, MAX_LANES - 1);
    });
    maxLane = Math.max(maxLane, Math.min(items.length, MAX_LANES));
  }

  const width = months.length * COL_W;
  const axisY = 52;
  const plotTop = axisY + 14;
  const plotHeight = Math.max(LANE_H * 2, maxLane * LANE_H);
  const undatedY = plotTop + plotHeight + 30;
  const height = undatedY + (undated.length ? 40 : 14);

  const monthMarkup = months
    .map((month, index) => {
      const x = index * COL_W;
      const label = `${month.year}年${month.month}月`;
      return `<g>
        <line x1="${x}" y1="${axisY - 10}" x2="${x}" y2="${plotTop + plotHeight}" stroke="#e4ebea" stroke-width="1"></line>
        <text x="${x + 6}" y="${axisY - 16}" fill="${month.isCurrent ? '#277a75' : '#819193'}" font-size="10.5" font-family="inherit">${label}</text>
      </g>`;
    })
    .join('');

  const markerMarkup = dated
    .map((item) => {
      const month = months[item.monthIndex];
      const x = item.monthIndex * COL_W + ((item.day - 1) / Math.max(1, month.days - 1)) * (COL_W - 16) + 8;
      const y = plotTop + item.lane * LANE_H + 6;
      const status = item.milestone.dateStatus || 'unknown';
      const phase = ui.PHASE_LABELS[item.milestone.phase] || item.milestone.phase || '节点';
      const name = item.event.name || item.event.id;
      const title = `${name} · ${phase} · ${ui.fmtDate(item.milestone.date)}${
        item.milestone.time ? ` ${item.milestone.time}` : ''
      } · ${ui.DATE_STATUS_LABELS[status] || status}`;
      const attrs = `data-event="${ui.escapeHtml(item.event.id)}" class="cal-marker" role="link" tabindex="0" aria-label="${ui.escapeHtml(
        title
      )}"`;
      if (status === 'verified') {
        return `<g ${attrs}><title>${ui.escapeHtml(title)}</title>
          <circle cx="${x}" cy="${y}" r="3.6" fill="#277a75"></circle></g>`;
      }
      if (status === 'window') {
        return `<g ${attrs}><title>${ui.escapeHtml(title)}</title>
          <circle cx="${x}" cy="${y}" r="3.6" fill="#ffffff" stroke="#277a75" stroke-width="1.2"></circle></g>`;
      }
      return `<g ${attrs}><title>${ui.escapeHtml(title)}</title>
        <rect x="${x - 3.4}" y="${y - 3.4}" width="7" height="7" fill="none" stroke="#c95d54"
          stroke-width="1" stroke-dasharray="2 2"></rect></g>`;
    })
    .join('');

  const undatedMarkup = undated.length
    ? `<g>
        <line x1="0" y1="${undatedY - 14}" x2="${width}" y2="${undatedY - 14}" stroke="#e4ebea" stroke-width="1" stroke-dasharray="3 4"></line>
        <text x="6" y="${undatedY - 20}" fill="#819193" font-size="9.5" font-family="inherit">待核泳道（未定档，仅统计，不排期）</text>
        ${undated
          .slice(0, 40)
          .map((item, index) => {
            const x = 8 + index * 26;
            if (x > width - 20) return '';
            const title = `${item.event.name || item.event.id} · ${ui.PHASE_LABELS[item.milestone.phase] || '节点'} · 待核`;
            return `<g data-event="${ui.escapeHtml(item.event.id)}" class="cal-marker" role="link" tabindex="0"
              aria-label="${ui.escapeHtml(title)}"><title>${ui.escapeHtml(title)}</title>
              <rect x="${x}" y="${undatedY - 6}" width="9" height="9" fill="none" stroke="#819193"
                stroke-width="1" stroke-dasharray="2 2"></rect></g>`;
          })
          .join('')}
      </g>`
    : '';

  return `<svg viewBox="0 0 ${width} ${height}" role="img"
      aria-label="以 ${asOf} 为中心的赛历时间轴，共 ${dated.length} 个已定档节点、${undated.length} 个待核节点">
      ${monthMarkup}
      <line x1="0" y1="${axisY}" x2="${width}" y2="${axisY}" stroke="#e4ebea" stroke-width="1"></line>
      ${markerMarkup}
      ${undatedMarkup}
    </svg>`;
}

function buildList(events, asOf) {
  const rows = [];
  for (const event of events) {
    const milestones = Array.isArray(event.milestones) ? event.milestones : [];
    for (const milestone of milestones) {
      if (!milestone) continue;
      rows.push({ event, milestone });
    }
  }
  if (!rows.length) {
    return ui.stateBox('empty', '没有收录任何节点', '目录中的 milestones 为空：不生成具体日期，避免误导。');
  }
  rows.sort((a, b) => String(a.milestone.date || '9999').localeCompare(String(b.milestone.date || '9999')));
  const upcoming = rows.filter((row) => row.milestone.date && String(row.milestone.date) >= asOf).slice(0, 18);
  const list = upcoming.length ? upcoming : rows.slice(0, 18);
  return `<div class="table-wrap">
    <table class="table">
      <colgroup><col class="c-date"><col class="c-name"><col class="c-phase"><col class="c-status"></colgroup>
      <thead><tr><th scope="col">日期</th><th scope="col">赛事</th><th scope="col">节点</th><th scope="col">状态</th></tr></thead>
      <tbody>
        ${list
          .map(
            (row) => `<tr data-event="${ui.escapeHtml(row.event.id)}" tabindex="0" class="cal-row">
              <td class="mono">${ui.escapeHtml(ui.fmtDate(row.milestone.date))}${
              row.milestone.time ? ` ${ui.escapeHtml(row.milestone.time)}` : ''
            }</td>
              <td>${ui.escapeHtml(row.event.name || row.event.id)}</td>
              <td>${ui.escapeHtml(ui.PHASE_LABELS[row.milestone.phase] || row.milestone.phase || '节点')}</td>
              <td><span class="chip ${
                row.milestone.dateStatus === 'verified'
                  ? 'chip--green'
                  : row.milestone.dateStatus === 'window'
                  ? 'chip--gold'
                  : 'chip--coral'
              }">${ui.escapeHtml(ui.DATE_STATUS_LABELS[row.milestone.dateStatus] || '待核')}</span></td>
            </tr>`
          )
          .join('')}
      </tbody>
    </table>
  </div>`;
}

export function mount(root, ctx) {
  root.innerHTML = template();
  const q = (selector) => root.querySelector(selector);
  const session = ctx.session;
  const asOf = ctx.store.asOf || ui.todayISO();

  let events = [];
  let band = null;
  let view = 'galaxy';

  function goArchive(eventId) {
    if (!eventId) return;
    ctx.session.pendingEventId = eventId;
    ctx.navigate('#/archive');
  }

  function setAsRedteamTarget(event) {
    if (!event) return;
    session.arenaIds = [event.id];
    ctx.store.setLastEvents([event.id]);
    ui.toast(`已将「${event.name || event.id}」设为红队评审目标`, 'ok');
  }

  function addToSeason(event) {
    if (!event) return;
    const ids = new Set(Array.isArray(session.complianceEventIds) ? session.complianceEventIds : []);
    ids.add(event.id);
    session.complianceEventIds = Array.from(ids);
    const last = Array.isArray(ctx.store.lastEvents) ? ctx.store.lastEvents.slice() : [];
    if (!last.includes(event.id)) last.unshift(event.id);
    ctx.store.setLastEvents(last.slice(0, 4));
    ui.toast(`已将「${event.name || event.id}」加入我的赛季`, 'ok');
  }

  function ensureBand() {
    if (band) return band;
    const host = q('[data-ref="band"]');
    if (!host) return null;
    band = mountTimeband(host, {
      asOf,
      onOpen: (event) => goArchive(event.id),
      onRedteam: (event) => setAsRedteamTarget(event),
      onSeason: (event) => addToSeason(event)
    });
    band.setEvents(events);
    return band;
  }

  function setView(next) {
    view = next;
    for (const btn of root.querySelectorAll('[data-view]')) {
      const on = btn.dataset.view === next;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    const bandPanel = q('[aria-labelledby="h-band"]');
    const listPanel = q('[data-ref="list-panel"]');
    const tablePanel = q('[data-ref="table-panel"]');
    if (bandPanel) bandPanel.hidden = next !== 'galaxy';
    if (listPanel) listPanel.hidden = next === 'galaxy';
    if (tablePanel) tablePanel.hidden = next === 'galaxy';
    if (next === 'galaxy') {
      const b = ensureBand();
      if (b) {
        b.setEvents(events);
        b.redraw();
      }
    }
  }

  const onClick = (event) => {
    const viewBtn = event.target.closest('[data-view]');
    if (viewBtn) {
      setView(viewBtn.dataset.view);
      return;
    }
    const row = event.target.closest('[data-event]');
    if (row) goArchive(row.dataset.event);
  };

  const onKeyDown = (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const target = event.target.closest('[data-event]');
    if (!target) return;
    event.preventDefault();
    goArchive(target.dataset.event);
  };

  root.addEventListener('click', onClick);
  root.addEventListener('keydown', onKeyDown);

  api
    .catalog()
    .then((data) => {
      events = Array.isArray(data.events) ? data.events : [];
      const months = buildMonths(asOf);
      const chart = q('[data-ref="chart"]');
      if (chart) chart.innerHTML = buildChart(events, months, asOf);
      const list = q('[data-ref="list"]');
      if (list) list.innerHTML = buildList(events, asOf);
      const statBox = q('[data-ref="stats"]');
      if (statBox) {
        const verified = events.filter((e) => e.ruleEvidence && e.ruleEvidence.verified).length;
        statBox.innerHTML = `
          <span class="chip chip--green">${events.length} 项赛事</span>
          <span class="chip">${LANES.length} 条学科光带</span>
          <span class="chip">${verified} 项已核规则</span>`;
      }
      setView('galaxy');
    })
    .catch((err) => {
      const chart = q('[data-ref="chart"]');
      if (chart) chart.innerHTML = ui.stateBox('error', '赛历载入失败', `原因：${ui.errorText(err)}`);
      const host = q('[data-ref="band"]');
      if (host) host.innerHTML = ui.stateBox('error', '时间光带载入失败', `原因：${ui.errorText(err)}`);
    });

  return {
    unmount() {
      root.removeEventListener('click', onClick);
      root.removeEventListener('keydown', onKeyDown);
      if (band) {
        band.destroy();
        band = null;
      }
    }
  };
}
