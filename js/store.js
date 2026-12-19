/* store.js — localStorage 持久化：只保存收藏、上次方案快照、基准日、上次选择的赛事。
   不保存原文、不保存密钥、不保存任何项目正文。 */

const KEY = 'qingkong.season.v1';
const MAX_FAVORITES = 200;

function emptyState() {
  return { favorites: [], lastPlan: null, asOf: null, lastEvents: [] };
}

function sanitizeIds(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const id = String(item || '').trim();
    if (!id || id.length > 120 || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= MAX_FAVORITES) break;
  }
  return out;
}

function sanitizePlan(plan) {
  if (!plan || typeof plan !== 'object') return null;
  const legs = Array.isArray(plan.legs) ? plan.legs : [];
  const excluded = Array.isArray(plan.excluded) ? plan.excluded : [];
  return {
    asOf: typeof plan.asOf === 'string' ? plan.asOf.slice(0, 10) : null,
    window: plan.window && typeof plan.window === 'object'
      ? { start: String(plan.window.start || ''), end: String(plan.window.end || '') }
      : null,
    feasible: Boolean(plan.feasible),
    reuseRate: Number(plan.reuseRate) || 0,
    crossReuseRate: Number(plan.crossReuseRate) || 0,
    baselineHours: Number(plan.baselineHours) || 0,
    savedHours: Number(plan.savedHours) || 0,
    totalHours: Number(plan.weeklyLoad && plan.weeklyLoad.totalHours) || 0,
    capacityHours: Number(plan.weeklyLoad && plan.weeklyLoad.capacityHours) || 0,
    legs: legs.slice(0, 6).map((leg) => ({
      eventId: String(leg.eventId || ''),
      name: String(leg.name || ''),
      track: String(leg.track || ''),
      deadline: leg.deadline || null,
      incrementalHours: Number(leg.incrementalHours) || 0
    })),
    excluded: excluded.slice(0, 12).map((item) => ({
      eventId: String(item.eventId || ''),
      name: String(item.name || ''),
      code: String(item.code || ''),
      reason: String(item.reason || '')
    }))
  };
}

function read() {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return emptyState();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return emptyState();
    return {
      favorites: sanitizeIds(parsed.favorites),
      lastPlan: sanitizePlan(parsed.lastPlan),
      asOf: typeof parsed.asOf === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.asOf) ? parsed.asOf : null,
      lastEvents: sanitizeIds(parsed.lastEvents).slice(0, 4)
    };
  } catch (err) {
    return emptyState();
  }
}

let state = read();

function persist() {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(state));
  } catch (err) {
    /* 隐私模式或配额不足时静默降级为内存态 */
  }
}

export const store = {
  get favorites() {
    return state.favorites.slice();
  },
  isFavorite(id) {
    return state.favorites.includes(String(id));
  },
  toggleFavorite(id) {
    const key = String(id || '').trim();
    if (!key) return false;
    if (state.favorites.includes(key)) {
      state.favorites = state.favorites.filter((item) => item !== key);
      persist();
      return false;
    }
    state.favorites = sanitizeIds([...state.favorites, key]);
    persist();
    return true;
  },
  get lastPlan() {
    return state.lastPlan;
  },
  setLastPlan(plan, asOf) {
    state.lastPlan = sanitizePlan(plan);
    if (asOf) state.asOf = String(asOf).slice(0, 10);
    else if (state.lastPlan && state.lastPlan.asOf) state.asOf = state.lastPlan.asOf;
    persist();
  },
  clearPlan() {
    state.lastPlan = null;
    persist();
  },
  get asOf() {
    return state.asOf;
  },
  setAsOf(value) {
    if (!value) return;
    const text = String(value).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return;
    state.asOf = text;
    persist();
  },
  get lastEvents() {
    return state.lastEvents.slice();
  },
  setLastEvents(ids) {
    state.lastEvents = sanitizeIds(ids).slice(0, 4);
    persist();
  }
};
