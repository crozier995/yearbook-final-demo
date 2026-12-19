/* orbit.js — 六轨黄铜星盘 canvas：6 条轨道，赛事按 category 落轨，
   黄铜 = 已有已核实规则证据，冰青 = 待核。支持 hover / 点击。 */

const TAU = Math.PI * 2;

export const ORBIT_LABELS = ['创新创业', '程序算法', '电子信息', '数理建模', '设计艺术', '语言人文'];

const ORBIT_KEYWORDS = [
  ['创新创业', '创业', '商业', '互联网+', '挑战杯', '创青春', '产业', '市场'],
  ['程序算法', '算法', '程序', '软件', '编程', 'acm', 'ai', '人工智能', '数据'],
  ['电子信息', '电子', '通信', '芯片', '集成电路', '嵌入式', '机器人', '物联网'],
  ['数理建模', '数学', '建模', '统计', '物理', '力学', '计算'],
  ['设计艺术', '设计', '艺术', '视觉', '媒体', '广告', '动画', '工业设计'],
  ['语言人文', '语言', '人文', '翻译', '外语', '写作', '文学', '辩论']
];

function hashOf(text) {
  let hash = 0;
  const source = String(text || '');
  for (let i = 0; i < source.length; i += 1) {
    hash = (hash * 31 + source.charCodeAt(i)) % 100003;
  }
  return hash;
}

export function orbitIndexOf(event) {
  if (!event) return 0;
  const category = String(event.category || '');
  if (category) {
    for (let i = 0; i < ORBIT_LABELS.length; i += 1) {
      const label = ORBIT_LABELS[i];
      if (category === label || category.includes(label.slice(0, 2))) return i;
    }
  }
  const haystack = [event.name, event.organizer, ...(Array.isArray(event.domainTags) ? event.domainTags : [])]
    .join(' ')
    .toLowerCase();
  for (let i = 0; i < ORBIT_KEYWORDS.length; i += 1) {
    const keys = ORBIT_KEYWORDS[i];
    for (const key of keys) {
      if (haystack.includes(key.toLowerCase())) return i;
    }
  }
  return hashOf(event.id || event.name) % ORBIT_LABELS.length;
}

export function eventVerified(event) {
  return Boolean(event && event.ruleEvidence && event.ruleEvidence.verified);
}

export function createOrbit(canvas, options = {}) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return { setEvents() {}, setSelected() {}, destroy() {} };

  const onHover = typeof options.onHover === 'function' ? options.onHover : null;
  const onSelect = typeof options.onSelect === 'function' ? options.onSelect : null;

  let events = [];
  let points = [];
  let width = 0;
  let height = 0;
  let dpr = 1;
  let rotation = 0;
  let clock = 0;
  let last = 0;
  let raf = 0;
  let hoveredId = null;
  let selectedId = null;
  let destroyed = false;

  const media = window.matchMedia('(prefers-reduced-motion: reduce)');

  function resize() {
    const rect = canvas.getBoundingClientRect();
    width = Math.max(1, Math.round(rect.width || 640));
    height = Math.max(1, Math.round(rect.height || 420));
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function layout() {
    points = [];
    const cx = width / 2;
    const cy = height * 0.53;
    const outer = Math.max(80, Math.min(width * 0.455, height * 0.86));
    const groups = ORBIT_LABELS.map(() => []);
    for (const event of events) {
      groups[orbitIndexOf(event)].push(event);
    }
    for (let ring = 0; ring < ORBIT_LABELS.length; ring += 1) {
      const rx = outer * (0.335 + 0.133 * ring);
      const ry = rx * 0.525;
      const group = groups[ring];
      const step = group.length ? TAU / group.length : 0;
      const offset = ring * 0.47 + (hashOf(ORBIT_LABELS[ring]) % 100) / 160;
      group.forEach((event, index) => {
        const jitter = ((hashOf(event.id || event.name) % 100) / 100 - 0.5) * (step * 0.36);
        const angle = offset + step * index + jitter + rotation;
        points.push({
          event,
          ring,
          x: cx + Math.cos(angle) * rx,
          y: cy + Math.sin(angle) * ry,
          verified: eventVerified(event)
        });
      });
    }
  }

  function drawRings(cx, cy, outer) {
    ctx.save();
    ctx.strokeStyle = 'rgba(39, 122, 117, 0.14)';
    ctx.lineWidth = 1;
    for (let ring = 0; ring < ORBIT_LABELS.length; ring += 1) {
      const rx = outer * (0.335 + 0.133 * ring);
      const ry = rx * 0.525;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, TAU);
      ctx.stroke();
    }

    // 外圈刻度
    ctx.strokeStyle = 'rgba(39, 122, 117, 0.18)';
    const outerRx = outer * 1.035;
    const outerRy = outerRx * 0.525;
    for (let i = 0; i < 24; i += 1) {
      const angle = (i / 24) * TAU;
      const long = i % 6 === 0;
      const innerRx = outerRx - (long ? 9 : 4);
      const innerRy = outerRy - (long ? 9 : 4) * 0.525;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(angle) * innerRx, cy + Math.sin(angle) * innerRy);
      ctx.lineTo(cx + Math.cos(angle) * outerRx, cy + Math.sin(angle) * outerRy);
      ctx.stroke();
    }

    // 十字准线
    ctx.strokeStyle = 'rgba(228, 235, 234, 0.9)';
    ctx.beginPath();
    ctx.moveTo(cx - outer * 1.06, cy);
    ctx.lineTo(cx + outer * 1.06, cy);
    ctx.moveTo(cx, cy - outer * 0.6);
    ctx.lineTo(cx, cy + outer * 0.6);
    ctx.stroke();

    // 中心黄铜核
    ctx.beginPath();
    ctx.fillStyle = 'rgba(39, 122, 117, 0.75)';
    ctx.arc(cx, cy, 2.2, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawLabels(cx, cy, outer) {
    ctx.save();
    ctx.font = '10px -apple-system, "PingFang SC", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    for (let ring = 0; ring < ORBIT_LABELS.length; ring += 1) {
      const rx = outer * (0.335 + 0.133 * ring);
      const ry = rx * 0.525;
      ctx.fillStyle = ring === 0 ? 'rgba(39, 122, 117, 0.78)' : 'rgba(129, 145, 147, 0.62)';
      ctx.fillText(ORBIT_LABELS[ring], cx, cy - ry - 5);
    }
    ctx.restore();
  }

  function drawStars() {
    ctx.save();
    for (const point of points) {
      const isHover = point.event.id === hoveredId;
      const isSelected = point.event.id === selectedId;
      const r = isHover || isSelected ? 4 : point.verified ? 2.7 : 2.1;
      const color = point.verified ? '39, 122, 117' : '164, 125, 73';
      const alpha = isHover || isSelected ? 1 : point.verified ? 0.92 : 0.72;

      if (isHover || isSelected) {
        ctx.beginPath();
        ctx.fillStyle = `rgba(${color}, 0.12)`;
        ctx.arc(point.x, point.y, r + 7, 0, TAU);
        ctx.fill();
        ctx.beginPath();
        ctx.strokeStyle = `rgba(${color}, 0.55)`;
        ctx.lineWidth = 1;
        ctx.arc(point.x, point.y, r + 3.5, 0, TAU);
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.fillStyle = `rgba(${color}, ${alpha})`;
      ctx.arc(point.x, point.y, r, 0, TAU);
      ctx.fill();

      if (!point.verified) {
        ctx.beginPath();
        ctx.strokeStyle = 'rgba(164, 125, 73, 0.5)';
        ctx.lineWidth = 0.8;
        ctx.arc(point.x, point.y, r + 1.8, 0, TAU);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function draw() {
    ctx.clearRect(0, 0, width, height);
    const cx = width / 2;
    const cy = height * 0.53;
    const outer = Math.max(80, Math.min(width * 0.455, height * 0.86));
    layout();
    drawRings(cx, cy, outer);
    drawStars();
    drawLabels(cx, cy, outer);
  }

  function tick(timestamp) {
    if (destroyed) return;
    const delta = last ? Math.min(64, timestamp - last) : 16;
    last = timestamp;
    clock += delta;
    if (!media.matches) rotation += delta * 0.000045;
    draw();
    raf = window.requestAnimationFrame(tick);
  }

  function hitTest(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    let best = null;
    let bestDist = 15;
    for (const point of points) {
      const dist = Math.hypot(point.x - x, point.y - y);
      if (dist < bestDist) {
        bestDist = dist;
        best = point;
      }
    }
    return best;
  }

  function handleMove(event) {
    const hit = hitTest(event.clientX, event.clientY);
    const id = hit ? hit.event.id : null;
    canvas.style.cursor = hit ? 'pointer' : 'default';
    if (id !== hoveredId) {
      hoveredId = id;
      if (onHover) onHover(hit ? hit.event : null, event.clientX, event.clientY);
    } else if (hit && onHover) {
      onHover(hit.event, event.clientX, event.clientY);
    }
  }

  function handleLeave() {
    hoveredId = null;
    if (onHover) onHover(null);
  }

  function handleClick(event) {
    const hit = hitTest(event.clientX, event.clientY);
    if (hit && onSelect) onSelect(hit.event);
  }

  function handleKey(event) {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    if (!points.length) return;
    event.preventDefault();
    const index = points.findIndex((point) => point.event.id === selectedId);
    const next = points[(index + 1) % points.length];
    if (next) {
      selectedId = next.event.id;
      if (onSelect) onSelect(next.event);
    }
  }

  const onResize = () => {
    resize();
    draw();
  };

  resize();
  canvas.addEventListener('pointermove', handleMove);
  canvas.addEventListener('pointerleave', handleLeave);
  canvas.addEventListener('click', handleClick);
  canvas.addEventListener('keydown', handleKey);
  window.addEventListener('resize', onResize, { passive: true });
  draw();
  if (!media.matches) raf = window.requestAnimationFrame(tick);

  return {
    setEvents(list) {
      events = Array.isArray(list) ? list : [];
      draw();
    },
    setSelected(id) {
      selectedId = id || null;
      draw();
    },
    destroy() {
      destroyed = true;
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      canvas.removeEventListener('pointermove', handleMove);
      canvas.removeEventListener('pointerleave', handleLeave);
      canvas.removeEventListener('click', handleClick);
      canvas.removeEventListener('keydown', handleKey);
    }
  };
}
