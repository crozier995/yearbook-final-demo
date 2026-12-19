/* timeband.js — 「THE SEASON IN MOTION · 时间，铺开。」
   横向流动的 6 轨时间光带：真实连续时间轴、正弦呼吸、参考空心 / 已核实心、
   拖动时间、播放暂停、回到今天、悬停磨砂浮卡。
   几何与窗口参照原版 scene.js：180/110 天窗口、95px 左留白、31/26px 轨距、
   月刻度与控件各自独立高度区，波幅单独留边。
   纯 Canvas 2D + HTML 浮层，零依赖；遵守 prefers-reduced-motion。 */

const TAU = Math.PI * 2;
const DAY = 86400000;

export const LANES = [
  { key: '计算与智能', color: '#91c5f8', words: ['算法', '程序', '软件', '编程', 'acm', '人工智能', '数据', '计算', '模型', '智能'] },
  { key: '创新与创业', color: '#c0b1e3', words: ['创业', '商业', '互联网+', '挑战杯', '创青春', '产业', '创新', '市场'] },
  { key: '科学与实验', color: '#8ecfb9', words: ['数学', '建模', '统计', '物理', '力学', '仿真', '实验', '化学', '生物'] },
  { key: '工程与制造', color: '#e7c17c', words: ['电子', '通信', '芯片', '集成电路', '嵌入式', '机器人', '物联网', '硬件', '制造'] },
  { key: '商业与社会', color: '#e79e91', words: ['经济', '金融', '管理', '社会', '公益', '营销', '会计', '法'] },
  { key: '设计与人文', color: '#c1d0e5', words: ['设计', '艺术', '视觉', '媒体', '广告', '动画', '语言', '人文', '翻译', '写作', '文学'] }
];

const MONTH_EN = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
/* 赛事名常见前缀：去掉后标签更短、更可读 */
const NAME_PREFIX = /^(全国大学生|中国大学生|全国高校|中国高校|全国软件和信息技术专业人才大赛|全国|中国)/;

function hashOf(text) {
  let hash = 0;
  const src = String(text || '');
  for (let i = 0; i < src.length; i += 1) hash = (hash * 31 + src.charCodeAt(i)) % 100003;
  return hash;
}

export function laneIndexOf(event) {
  const category = String((event && event.category) || '');
  for (let i = 0; i < LANES.length; i += 1) {
    if (category === LANES[i].key || category.includes(LANES[i].key.slice(0, 2))) return i;
  }
  const hay = [
    event && event.name,
    event && event.organizer,
    ...((event && Array.isArray(event.domainTags)) ? event.domainTags : [])
  ].join(' ').toLowerCase();
  for (let i = 0; i < LANES.length; i += 1) {
    for (const w of LANES[i].words) {
      if (hay.includes(w.toLowerCase())) return i;
    }
  }
  return hashOf((event && (event.id || event.name)) || '') % LANES.length;
}

function tsOf(dateStr) {
  if (!dateStr) return NaN;
  const t = new Date(`${String(dateStr).slice(0, 10)}T12:00:00+08:00`).getTime();
  return Number.isNaN(t) ? NaN : t;
}

function hexA(hex, alpha) {
  const h = String(hex).replace('#', '');
  return `rgba(${parseInt(h.slice(0, 2), 16)}, ${parseInt(h.slice(2, 4), 16)}, ${parseInt(h.slice(4, 6), 16)}, ${alpha})`;
}

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtDay(ts) {
  if (!Number.isFinite(ts)) return '日期待核';
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function mountTimeband(host, opts = {}) {
  if (!host) return { setEvents() {}, destroy() {} };
  const onOpen = typeof opts.onOpen === 'function' ? opts.onOpen : null;
  const onRedteam = typeof opts.onRedteam === 'function' ? opts.onRedteam : null;
  const onSeason = typeof opts.onSeason === 'function' ? opts.onSeason : null;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');

  const realToday = tsOf(opts.today) || Date.now();
  const baseline = tsOf(opts.asOf);
  const hasBaseline = Number.isFinite(baseline) && Math.abs(baseline - realToday) > DAY;

  host.innerHTML = `
    <div class="band" data-ref="band">
      <div class="band__fade band__fade--l" aria-hidden="true"></div>
      <div class="band__fade band__fade--r" aria-hidden="true"></div>
      <canvas class="band__canvas" data-ref="canvas" role="img" tabindex="0"
        aria-label="流动赛历：拖动探索月份，点击赛事节点查看详情"></canvas>
      <div class="band__corner band__corner--tl">
        <p class="band__eyebrow">THE SEASON IN MOTION</p>
        <h2 class="band__title">时间，<span>铺开。</span></h2>
        <p class="band__sub">每一个光点，都有一场真实的比赛。</p>
      </div>
      <div class="band__corner band__corner--tr">
        <strong class="band__bigmonth" data-ref="bigmonth">—</strong>
        <small class="band__yearmonth" data-ref="yearmonth">—</small>
      </div>
      <p class="band__legend" data-ref="legend"></p>
      <p class="band__marks" aria-hidden="true">
        <span><i class="mark mark--ref"></i>参考日期（空心）</span>
        <span><i class="mark mark--ok"></i>已核（实心）</span>
        <span><i class="mark mark--dash"></i>虚线为参考区间</span>
      </p>
      <div class="band__tip" data-ref="tip" hidden></div>
      <div class="band__controls">
        <button class="band__btn" type="button" data-band="play" aria-label="播放时间流动">▶</button>
        <input class="band__scrub" data-ref="scrub" type="range" min="0" max="100" step="1" value="0"
          aria-label="时间轴日期">
        <button class="band__btn band__btn--text" type="button" data-band="today">回到今天 ↺</button>
        <span class="band__status">数据驱动画面 / 非实时通知</span>
      </div>
    </div>`;

  const q = (sel) => host.querySelector(sel);
  const bandEl = q('[data-ref="band"]');
  const canvas = q('[data-ref="canvas"]');
  const tip = q('[data-ref="tip"]');
  const scrub = q('[data-ref="scrub"]');
  const bigMonth = q('[data-ref="bigmonth"]');
  const yearMonth = q('[data-ref="yearmonth"]');
  const legendEl = q('[data-ref="legend"]');
  const ctx = canvas && canvas.getContext ? canvas.getContext('2d') : null;
  if (!ctx) return { setEvents() {}, destroy() {} };

  let events = [];
  let nodes = [];
  let points = [];
  let w = 0;
  let h = 0;
  let dpr = 1;
  let center = realToday;
  let target = realToday;
  let boundMin = realToday - 400 * DAY;
  let boundMax = realToday + 400 * DAY;
  let phase = 0;
  let playing = false;
  let visible = true;
  let raf = 0;
  let last = 0;
  let hovered = null;
  let drag = null;
  let tipTimer = 0;
  let glowSprites = [];

  legendEl.innerHTML = LANES.map(
    (lane) => `<span><i style="background:${lane.color}"></i>${escapeHtml(lane.key)}</span>`
  ).join('');
  legendEl.style.setProperty('--legend-top', '139px');
  legendEl.style.setProperty('--legend-gap', '31px');

  function isMobile() {
    return w < 600;
  }

  /* ── 版面分区：轨区 / 刻度区 / 控件区各自独立高度 ── */
  function laneTop() {
    return isMobile() ? 144 : 154;
  }

  const AMP = 22;
  const CONTROLS_H = 31;
  const CONTROLS_GAP = 22;

  /* 三个分区自上而下：轨区（含波幅）→ 月刻度 → 底部控件，各自留独立高度 */
  function controlsTop() {
    return h - CONTROLS_GAP - CONTROLS_H;
  }

  function monthLabelY() {
    return controlsTop() - 18;
  }

  function tickBottom() {
    return monthLabelY() - 8;
  }

  function laneGap() {
    // 按可用高度推导轨距，保证第六轨波峰不会压到月刻度
    const limit = tickBottom() - 6;
    const avail = limit - AMP - laneTop();
    const cap = isMobile() ? 26 : 31;
    return Math.max(16, Math.min(cap, Math.floor(avail / (LANES.length - 1))));
  }

  function laneRegionTop() {
    return laneTop() - AMP;
  }

  function laneRegionBottom() {
    return laneTop() + (LANES.length - 1) * laneGap() + AMP;
  }

  function tickTop() {
    return Math.min(128, laneRegionTop() - 12);
  }

  function waveSpan() {
    return (isMobile() ? 110 : 180) * DAY;
  }

  function viewLeft() {
    return center - waveSpan() / 2;
  }

  function map(t) {
    return 95 + ((t - viewLeft()) / waveSpan()) * Math.max(60, w - 125);
  }

  function yAt(lane, x) {
    const u = Math.max(0, (x - 92) / Math.max(1, w - 92));
    return laneTop() + lane * laneGap() + Math.sin(u * 5.2 + phase * 0.18 + lane * 0.55) * Math.sin(u * Math.PI) * AMP;
  }

  function buildSprites() {
    glowSprites = LANES.map((lane) => {
      const size = 30;
      const off = document.createElement('canvas');
      off.width = Math.round(size * dpr);
      off.height = Math.round(size * dpr);
      const octx = off.getContext('2d');
      if (!octx) return null;
      octx.scale(dpr, dpr);
      const g = octx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      g.addColorStop(0, hexA(lane.color, 0.5));
      g.addColorStop(0.5, hexA(lane.color, 0.14));
      g.addColorStop(1, hexA(lane.color, 0));
      octx.fillStyle = g;
      octx.fillRect(0, 0, size, size);
      return { img: off, size };
    });
  }

  function size() {
    const r = bandEl.getBoundingClientRect();
    w = Math.max(280, r.width);
    h = Math.max(220, r.height);
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    buildSprites();
    // 极窄舞台（如手机端卡片内）隐藏角落图例，避免与「今天」标记相撞
    bandEl.classList.toggle('band--tight', w < 420);
    // 图例与轨对齐：行高 = 轨距，首行中心落在第 1 轨
    legendEl.style.setProperty('--legend-top', `${laneTop() - laneGap() / 2}px`);
    legendEl.style.setProperty('--legend-gap', `${laneGap()}px`);
    paint();
  }

  function buildScene() {
    nodes = [];
    for (const event of events) {
      const lane = laneIndexOf(event);
      const milestones = Array.isArray(event.milestones) ? event.milestones : [];
      for (const m of milestones) {
        if (!m || !m.date) continue;
        const time = tsOf(m.date);
        if (!Number.isFinite(time)) continue;
        const end = m.end ? tsOf(m.end) : NaN;
        nodes.push({
          event,
          m,
          lane,
          time,
          end: Number.isFinite(end) && end > time ? end : time,
          confirmed: m.dateStatus === 'verified'
        });
      }
    }
    nodes.sort((a, b) => a.time - b.time);
  }

  function boundsFromNodes() {
    if (!nodes.length) {
      boundMin = realToday - 220 * DAY;
      boundMax = realToday + 220 * DAY;
      return;
    }
    let min = nodes[0].time;
    let max = nodes[0].time;
    for (const n of nodes) {
      if (n.time < min) min = n.time;
      if (n.end > max) max = n.end;
    }
    boundMin = min - 45 * DAY;
    boundMax = max + 45 * DAY;
    if (boundMax - boundMin < 120 * DAY) {
      // 数据过密时也保证有可拖动的跨度
      const mid = (boundMin + boundMax) / 2;
      boundMin = mid - 60 * DAY;
      boundMax = mid + 60 * DAY;
    }
  }

  function clampTarget(value) {
    return Math.max(boundMin, Math.min(boundMax, value));
  }

  function setPlay(value) {
    playing = Boolean(value) && !reduce.matches;
    const btn = q('[data-band="play"]');
    if (btn) {
      btn.textContent = playing ? 'Ⅱ' : '▶';
      btn.setAttribute('aria-label', playing ? '暂停时间流动' : '播放时间流动');
      btn.classList.toggle('is-on', playing);
    }
    if (playing && !raf) {
      last = 0;
      raf = window.requestAnimationFrame(frame);
    }
  }

  function syncScrub() {
    if (!scrub) return;
    const span = Math.max(DAY, boundMax - boundMin);
    const value = Math.round(((center - boundMin) / span) * 100);
    const clamped = Math.max(0, Math.min(100, value));
    if (Number(scrub.value) !== clamped) scrub.value = String(clamped);
  }

  function paint() {
    ctx.clearRect(0, 0, w, h);
    const left = viewLeft();

    // ── 月刻度：细虚线，独立落在轨区之下 ──
    const tick = new Date(left);
    tick.setDate(1);
    tick.setHours(12, 0, 0, 0);
    ctx.save();
    ctx.font = '8px -apple-system, "PingFang SC", system-ui, sans-serif';
    ctx.textBaseline = 'top';
    for (let i = 0; i < 14; i += 1) {
      const x = map(tick.getTime());
      if (x > 92 && x < w - 15) {
        ctx.strokeStyle = '#3b5070';
        ctx.lineWidth = 0.5;
        ctx.setLineDash([2, 7]);
        ctx.beginPath();
        ctx.moveTo(x, tickTop());
        ctx.lineTo(x, tickBottom());
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#7289a8';
        ctx.fillText(`${tick.getMonth() + 1}月`, x + 4, monthLabelY());
      }
      tick.setMonth(tick.getMonth() + 1);
    }
    ctx.restore();

    // ── 六轨光带 ──
    for (let lane = 0; lane < LANES.length; lane += 1) {
      ctx.globalAlpha = 0.32;
      ctx.strokeStyle = LANES[lane].color;
      ctx.lineWidth = 0.65;
      ctx.beginPath();
      for (let x = 92; x < w + 15; x += 5) {
        const y = yAt(lane, x);
        if (x === 92) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // ── 今天 / 演示基准 两条独立参考线 ──
    drawRefLine(map(realToday), '今天', 'rgba(178, 199, 230, 0.36)', false);
    if (hasBaseline) drawRefLine(map(baseline), '演示基准', 'rgba(135, 188, 170, 0.5)', true);

    // ── 节点 ──
    points = [];
    const labels = [];
    for (const n of nodes) {
      const x = map(n.time);
      const endX = map(n.end);
      if (endX < 92 || x > w - 15) continue;
      const color = LANES[n.lane].color;
      const isHover = hovered && hovered.n === n;

      // 区间光弧：已核实线 / 参考细虚线
      if (n.end > n.time) {
        ctx.strokeStyle = color;
        ctx.globalAlpha = n.confirmed ? 0.34 : 0.16;
        ctx.lineWidth = n.confirmed ? 2.6 : 1.2;
        ctx.setLineDash(n.confirmed ? [] : [4, 5]);
        ctx.beginPath();
        const from = Math.max(95, x);
        const to = Math.min(w - 15, endX);
        for (let wx = from; wx <= to; wx += 4) {
          const wy = yAt(n.lane, wx);
          if (wx === from) ctx.moveTo(wx, wy);
          else ctx.lineTo(wx, wy);
        }
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
      }

      const px = Math.max(95, x);
      const py = yAt(n.lane, px);
      const r = isHover ? 5 : n.confirmed ? 3.1 : 2.9;

      // 稀疏数据也保留柔光：已核更亮，参考更淡但不至于看不见
      const sprite = glowSprites[n.lane];
      if (sprite) {
        const s = sprite.size * (n.confirmed ? 1.05 : 0.95);
        ctx.globalAlpha = n.confirmed ? 1 : 0.85;
        ctx.drawImage(sprite.img, px - s / 2, py - s / 2, s, s);
        ctx.globalAlpha = 1;
      }

      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = n.confirmed ? 1 : 1.3;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, TAU);
      if (n.confirmed) ctx.fill();
      else ctx.stroke();
      points.push({ x: px, y: py, n });

      // 标签候选：优先短名
      const label = String(n.event.name || n.event.id || '').replace(NAME_PREFIX, '');
      labels.push({
        n,
        px,
        py,
        text: label.length > 14 ? `${label.slice(0, 13)}…` : label,
        confirmed: n.confirmed,
        isHover,
        lane: n.lane
      });
    }

    // ── 标签避让：优先已核 → 优先短名；按真实字宽做跨轨碰撞检测 ──
    labels.sort((a, b) => {
      if (a.isHover !== b.isHover) return a.isHover ? -1 : 1;
      if (a.confirmed !== b.confirmed) return a.confirmed ? -1 : 1;
      return a.text.length - b.text.length || a.px - b.px;
    });

    const used = [];
    const mobileLabeled = new Set();
    ctx.font = `${isMobile() ? 9 : 11}px -apple-system, "PingFang SC", system-ui, sans-serif`;
    ctx.textBaseline = 'alphabetic';
    let drawn = 0;
    for (const item of labels) {
      if (drawn >= 12) break;
      if (isMobile() && !item.isHover && mobileLabeled.has(item.lane)) continue;
      if (!item.confirmed && !item.isHover && drawn >= 8) continue;
      const textWidth = ctx.measureText(item.text).width;
      const top = item.py - 22;
      const left = item.px + 6;
      if (left + textWidth > w - 14) continue;
      if (left < 100) continue;
      // 跨轨避让：纵向 16px 内、横向重叠则跳过
      if (
        used.some(
          (b) =>
            Math.abs(b.y - top) < 16 &&
            left < b.x + b.width + 14 &&
            left + textWidth > b.x - 14
        )
      ) {
        continue;
      }
      ctx.fillStyle = item.isHover ? '#f1f7ff' : item.confirmed ? '#d0dff1' : '#a0b8d3';
      ctx.fillText(item.text, left, item.py - 10);
      used.push({ x: left, y: top, width: textWidth });
      mobileLabeled.add(item.lane);
      drawn += 1;
    }

    // ── 边缘渐隐：让时间轴无尽延伸 ──
    const fade = ctx.createLinearGradient(85, 0, w, 0);
    fade.addColorStop(0, '#101f24');
    fade.addColorStop(0.06, '#101f2400');
    fade.addColorStop(0.9, '#101f2400');
    fade.addColorStop(1, '#101f24');
    ctx.fillStyle = fade;
    ctx.fillRect(85, 122, Math.max(0, w - 85), Math.max(0, h - 190));

    // ── 月份显示：中心日期的两位数字月 + YYYY / MON ──
    const monthDate = new Date(center);
    if (bigMonth) bigMonth.textContent = String(monthDate.getMonth() + 1).padStart(2, '0');
    if (yearMonth) {
      yearMonth.textContent = `${monthDate.getFullYear()} / ${MONTH_EN[monthDate.getMonth()]}`;
    }
  }

  function drawRefLine(x, label, color, dashed) {
    if (!(x > 92 && x < w - 15)) return;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.setLineDash(dashed ? [3, 6] : []);
    ctx.beginPath();
    ctx.moveTo(x, laneRegionTop() - 26);
    ctx.lineTo(x, tickBottom());
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = dashed ? '#87bcaa' : '#b3c6df';
    ctx.font = '8px -apple-system, "PingFang SC", system-ui, sans-serif';
    ctx.textBaseline = 'bottom';
    ctx.fillText(label, x + 4, laneRegionTop() - 30);
    ctx.restore();
  }

  function frame(time) {
    if (!visible || document.hidden) {
      raf = 0;
      last = 0;
      return;
    }
    const dt = Math.min((time - last) / 1000 || 0, 0.05);
    last = time;
    if (!reduce.matches) phase += dt;
    if (playing) target += dt * DAY * 2.5;
    if (target > boundMax) target = boundMin;
    center += (target - center) * Math.min(1, dt * 7);
    if (Math.abs(target - center) < DAY * 0.001) center = target;
    syncScrub();
    paint();
    raf = window.requestAnimationFrame(frame);
  }

  function ensureFrame() {
    if (!raf && visible && !document.hidden) {
      last = 0;
      raf = window.requestAnimationFrame(frame);
    }
  }

  /* ── 交互 ── */
  function pos(e) {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function nearest(p) {
    let best = null;
    let bestD = 18;
    for (const pt of points) {
      const d = Math.hypot(pt.x - p.x, pt.y - p.y);
      if (d < bestD) {
        bestD = d;
        best = pt;
      }
    }
    return best;
  }

  function statusOf(node) {
    const s = node.m && node.m.dateStatus;
    if (s === 'verified') return '<span class="band-tip__chip band-tip__chip--ok">已核</span>';
    if (s === 'window') return '<span class="band-tip__chip">参考窗口</span>';
    return '<span class="band-tip__chip band-tip__chip--warn">待核</span>';
  }

  function showTip(pt, p) {
    if (!tip) return;
    window.clearTimeout(tipTimer);
    tip.hidden = false;
    tip.innerHTML = `
      <strong class="band-tip__name">${escapeHtml(pt.n.event.name || pt.n.event.id)}</strong>
      <span class="band-tip__meta">
        <span class="band-tip__date">${escapeHtml(fmtDay(pt.n.time))}</span>
        ${statusOf(pt.n)}
        <span class="band-tip__lane">${escapeHtml(LANES[pt.n.lane].key)}</span>
      </span>
      <span class="band-tip__phase">${escapeHtml((pt.n.m && pt.n.m.label) || '节点')}</span>
      <span class="band-tip__actions">
        <button class="band-tip__btn" type="button" data-tip="open">打开详情</button>
        <button class="band-tip__btn" type="button" data-tip="redteam">设为红队目标</button>
        <button class="band-tip__btn" type="button" data-tip="season">加入我的赛季</button>
      </span>`;
    const tw = tip.offsetWidth;
    const th = tip.offsetHeight;
    tip.style.left = `${Math.max(10, Math.min(w - tw - 10, p.x + 12))}px`;
    tip.style.top = `${Math.max(8, Math.min(h - th - 8, p.y - th - 40))}px`;
  }

  function hideTip(delay) {
    if (!tip) return;
    window.clearTimeout(tipTimer);
    tipTimer = window.setTimeout(() => {
      tip.hidden = true;
    }, delay);
  }

  function onPointerDown(e) {
    const p = pos(e);
    drag = { x: p.x, target, changed: false };
    canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
    setPlay(false);
    hideTip(0);
  }

  function onPointerMove(e) {
    const p = pos(e);
    if (drag) {
      const dx = p.x - drag.x;
      if (Math.abs(dx) > 5) drag.changed = true;
      target = clampTarget(drag.target - (dx / Math.max(60, w - 125)) * waveSpan());
      hideTip(0);
      ensureFrame();
      return;
    }
    const hit = nearest(p);
    if (hit !== hovered) {
      hovered = hit || null;
      paint();
    }
    canvas.style.cursor = hit ? 'pointer' : 'grab';
    if (hit) showTip(hit, p);
    else hideTip(200);
  }

  function onPointerUp(e) {
    if (!drag) return;
    const changed = drag.changed;
    drag = null;
    if (changed) return;
    const hit = nearest(pos(e));
    if (hit && onOpen) onOpen(hit.n.event, hit.n.m);
  }

  function onPointerLeave() {
    drag = null;
    hovered = null;
    paint();
    hideTip(200);
  }

  function onKeyDown(e) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    setPlay(false);
    target = clampTarget(target + (e.key === 'ArrowRight' ? 30 : -30) * DAY);
    ensureFrame();
  }

  function onClick(e) {
    const btn = e.target.closest('[data-tip]');
    if (!btn || !hovered) return;
    const act = btn.dataset.tip;
    const ev = hovered.n.event;
    hideTip(0);
    if (act === 'open' && onOpen) onOpen(ev, hovered.n.m);
    else if (act === 'redteam' && onRedteam) onRedteam(ev);
    else if (act === 'season' && onSeason) onSeason(ev);
  }

  function onControlsClick(e) {
    const btn = e.target.closest('[data-band]');
    if (!btn) return;
    if (btn.dataset.band === 'play') setPlay(!playing);
    else if (btn.dataset.band === 'today') {
      setPlay(false);
      target = realToday;
      ensureFrame();
    }
  }

  function onScrub(e) {
    setPlay(false);
    const ratio = Number(e.target.value) / 100;
    target = boundMin + ratio * (boundMax - boundMin);
    ensureFrame();
  }

  const onResize = () => size();
  const onVisibility = () => {
    if (document.hidden) {
      window.cancelAnimationFrame(raf);
      raf = 0;
      last = 0;
    } else if (visible) {
      ensureFrame();
    }
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerLeave);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('keydown', onKeyDown);
  bandEl.addEventListener('click', onClick);
  bandEl.addEventListener('click', onControlsClick);
  if (tip) {
    tip.addEventListener('pointerenter', () => window.clearTimeout(tipTimer));
    tip.addEventListener('pointerleave', () => hideTip(120));
  }
  if (scrub) scrub.addEventListener('input', onScrub);
  window.addEventListener('resize', onResize, { passive: true });
  document.addEventListener('visibilitychange', onVisibility);

  // 离屏停帧：不可见时不占用帧
  const io = new IntersectionObserver(
    (entries) => {
      visible = entries[0].isIntersecting;
      if (!visible) {
        window.cancelAnimationFrame(raf);
        raf = 0;
        last = 0;
      } else {
        ensureFrame();
      }
    },
    { threshold: 0.05 }
  );
  io.observe(bandEl);

  size();
  paint();
  setPlay(!reduce.matches && Boolean(opts.autoplay));
  // 连续波动：只要在场就保持呼吸动画（不做静态位图平移）
  ensureFrame();

  return {
    el: bandEl,
    setEvents(list) {
      events = Array.isArray(list) ? list : [];
      buildScene();
      boundsFromNodes();
      center = clampTarget(realToday);
      target = center;
      paint();
      syncScrub();
    },
    setScores() {},
    setCenter(iso) {
      const t = tsOf(iso);
      if (Number.isFinite(t)) {
        target = clampTarget(t);
        ensureFrame();
      }
    },
    goToday() {
      setPlay(false);
      target = realToday;
      ensureFrame();
    },
    setPlaying: setPlay,
    redraw() {
      size();
    },
    destroy() {
      playing = false;
      window.cancelAnimationFrame(raf);
      raf = 0;
      io.disconnect();
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerLeave);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('keydown', onKeyDown);
      bandEl.removeEventListener('click', onClick);
      bandEl.removeEventListener('click', onControlsClick);
      if (scrub) scrub.removeEventListener('input', onScrub);
      host.innerHTML = '';
    }
  };
}
