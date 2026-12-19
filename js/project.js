/* project.js — 从共享 session 构造红队/答辩/作战包共用的 project 载荷。
   集中一处，避免各视图对 extractedText / ingestedSummary 的取值不一致。 */

export function projectPayload(session) {
  const ingest = (session && session.ingest) || null;
  const project = (ingest && ingest.project) || {};
  return {
    name: project.name || '未命名项目',
    description: project.description || '',
    // 显式带上正文，引擎才能定位「文件:行号」锚点与逐维证据。
    extractedText: project.extractedText || '',
    ingestedSummary: (ingest && ingest.ingestedSummary) || null,
    teamSize: project.teamSize || (session && session.constraints && session.constraints.teamSize) || 3
  };
}

export function currentProjectName(session) {
  const ingest = (session && session.ingest) || null;
  return (ingest && ingest.project && ingest.project.name) || '未命名项目';
}
