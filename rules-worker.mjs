import { loadPyodide } from './pyodide/pyodide.mjs';

const engine = (async () => {
  const runtime = await loadPyodide({
    indexURL: new URL('./pyodide/', import.meta.url).href
  });
  const response = await fetch(new URL('./engine.zip', import.meta.url));
  if (!response.ok) throw new Error('无法加载决赛规则引擎');
  runtime.unpackArchive(await response.arrayBuffer(), 'zip', {extractDir: '/home/pyodide'});
  return runtime.pyimport('bridge').dispatch;
})();

self.addEventListener('message', async ({data: {id, route, body}}) => {
  try {
    const dispatch = await engine;
    const result = JSON.parse(dispatch(route, body, (event) => {
      self.postMessage({id, progress: JSON.parse(event)});
    }));
    self.postMessage({id, ...result});
  } catch (error) {
    console.error('决赛版规则引擎', error);
    self.postMessage({id, error: {
      status: 500, code: 'engine_error', message: '浏览器规则引擎处理失败，请刷新后重试'
    }});
  }
});
