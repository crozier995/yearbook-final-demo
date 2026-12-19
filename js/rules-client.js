let worker = null;
let nextId = 0;
const pending = new Map();

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('../rules-worker.mjs', import.meta.url), {type: 'module'});
  worker.onmessage = ({data: {id, progress, data, error}}) => {
    const operation = pending.get(id);
    if (!operation) return;
    if (progress) {
      operation.onEvent?.(progress);
      return;
    }
    if (error) {
      operation.reject(Object.assign(new Error(error.message), error));
    } else {
      operation.resolve(data);
    }
  };
  worker.onerror = () => {
    for (const operation of pending.values()) {
      operation.reject(Object.assign(new Error('浏览器规则引擎加载失败'), {code: 'engine_error'}));
    }
    worker?.terminate();
    worker = null;
  };
  return worker;
}

export function callRules(route, payload, {signal, onEvent, timeoutMs = 90000} = {}) {
  return new Promise((resolve, reject) => {
    const id = ++nextId;
    const cleanup = () => {
      pending.delete(id);
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    };
    const fail = (message, code) => {
      cleanup();
      reject(Object.assign(new Error(message), {code}));
    };
    const onAbort = () => fail('已取消', 'aborted');
    const timer = setTimeout(() => fail('浏览器规则引擎响应超时，请重试', 'timeout'), timeoutMs);
    if (signal?.aborted) {
      onAbort();
      return;
    }
    pending.set(id, {
      resolve: (data) => { cleanup(); resolve(data); },
      reject: (error) => { cleanup(); reject(error); },
      onEvent
    });
    signal?.addEventListener('abort', onAbort, {once: true});
    try {
      getWorker().postMessage({id, route, body: JSON.stringify(payload ?? {})});
    } catch (error) {
      cleanup();
      reject(error);
    }
  });
}
