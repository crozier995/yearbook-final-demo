import { callRules } from './rules-client.js';

const MAX_BODY = 24 * 1024 * 1024;

export class ApiError extends Error {
  constructor(message, { code = 'request_failed', status = 0 } = {}) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
  }
}

export function isAbort(error) {
  return Boolean(error && (error.code === 'aborted' || error.name === 'AbortError'));
}

async function request(route, options = {}) {
  try {
    return await callRules(route, options.body, options);
  } catch (error) {
    throw new ApiError(error.message, error);
  }
}

async function analyzeStream(body, options = {}) {
  const result = await request('agent/analyze', {timeoutMs: 180000, ...options, body});
  return result.result;
}

async function fetchBlob(route, body) {
  const file = await request(route, {body});
  return {blob: new Blob([file.text], {type: file.type + ';charset=utf-8'}), filename: file.name};
}

const TEXT_EXT = /\.(txt|md|markdown|json|jsonl|csv|tsv|log|py|ipynb|js|mjs|cjs|ts|tsx|jsx|java|kt|kts|c|h|cc|cpp|hpp|cs|go|rs|rb|php|swift|m|mm|sh|bash|zsh|sql|yml|yaml|html|htm|css|scss|xml|toml|ini|cfg|conf|env|tex|gitignore|dockerfile)$/i;

export function isTextFile(file) {
  const name = String(file && file.name ? file.name : '');
  if (TEXT_EXT.test(name)) return true;
  const type = String((file && file.type) || '');
  return type.startsWith('text/') || type === 'application/json';
}

export function filePath(file) {
  const rel = file && file.webkitRelativePath ? String(file.webkitRelativePath) : '';
  return (rel || String((file && file.name) || 'file')).slice(0, 240);
}

function readAsText(file) {
  if (typeof file.text === 'function') return file.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new ApiError('读取文本文件失败', { code: 'read_failed' }));
    reader.readAsText(file, 'utf-8');
  });
}

function readAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      const comma = text.indexOf(',');
      resolve(comma >= 0 ? text.slice(comma + 1) : text);
    };
    reader.onerror = () => reject(new ApiError('读取文件失败', { code: 'read_failed' }));
    reader.readAsDataURL(file);
  });
}

/**
 * 文件列表 → ingest 载荷；文本走 text，二进制走 contentBase64。
 */
export async function filesToPayload(fileList, options = {}) {
  const { maxTotal = MAX_BODY, onSkip = null } = options;
  const out = [];
  let total = 0;
  const files = Array.from(fileList || []);
  for (const file of files) {
    if (!file) continue;
    if (total + file.size > maxTotal) {
      if (onSkip) onSkip(file, '总量超过 24 MiB 上限');
      continue;
    }
    total += file.size;
    const path = filePath(file);
    try {
      if (isTextFile(file)) {
        const text = await readAsText(file);
        out.push({ path, text: text.slice(0, 400000) });
      } else {
        const contentBase64 = await readAsBase64(file);
        out.push({ path, contentBase64 });
      }
    } catch (err) {
      if (onSkip) onSkip(file, '读取失败');
    }
  }
  return out;
}

let catalogPromise = null;

export const api = {
  health(options = {}) {
    return request('health', { ...options, timeoutMs: options.timeoutMs || 8000 });
  },
  models(options = {}) {
    return request('models', options);
  },
  privacyAudit(options = {}) {
    return request('privacy/audit', options);
  },
  catalog(options = {}) {
    if (!catalogPromise) {
      catalogPromise = request('catalog', { timeoutMs: 20000, ...options }).catch((err) => {
        catalogPromise = null;
        throw err;
      });
    }
    return catalogPromise;
  },
  ingest(payload, options = {}) {
    return request('project/ingest', { ...options, method: 'POST', body: payload, timeoutMs: 120000 });
  },
  analyze(payload, options = {}) {
    return analyzeStream(payload, options);
  },
  chat(payload, options = {}) {
    return request('agent/chat', { ...options, method: 'POST', body: payload });
  },
  redteam(payload, options = {}) {
    return request('redteam', { ...options, method: 'POST', body: payload, timeoutMs: 120000 });
  },
  optimizeSeason(payload, options = {}) {
    return request('optimize-season', { ...options, method: 'POST', body: payload });
  },
  complianceAudit(payload, options = {}) {
    return request('compliance-audit', { ...options, method: 'POST', body: payload, timeoutMs: 120000 });
  },
  defenseDrill(payload, options = {}) {
    return request('defense/drill', { ...options, method: 'POST', body: payload, timeoutMs: 60000 });
  },
  generateKit(payload, options = {}) {
    return request('kit/generate', { ...options, method: 'POST', body: payload, timeoutMs: 60000 });
  },
  async exportIcs(payload) {
    return fetchBlob('export/ics', payload, 'season.ics');
  },
  async exportMarkdown(payload) {
    return fetchBlob('export/markdown', payload, 'submission.md');
  }
};

export { request };
