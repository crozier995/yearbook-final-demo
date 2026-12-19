/* demopack.js — 一键埋雷包：内置虚构项目（校名/密钥/手机号/邮箱/学号/本机路径），
   点击后真实调用 /api/project/ingest 与 /api/compliance-audit，结果全部来自后端，不硬编码。 */

import { api } from './api.js';

const SCHOOL = '云澜理工学院';
const STUDENT_ID = 'YL20230419';

export const DEMO_PROJECT = {
  name: '星尘公交到站预测（虚构示范项目）',
  description:
    '基于手机信令与公交刷卡数据的到站时间预测，面向中小城市公交调度。团队 3 人，指导教师 1 人。'
};

export const DEMO_FILES = [
  {
    path: 'README.md',
    text: `# 星尘公交到站预测

作者：云澜理工学院 智能交通实验室 李星澜（学号 ${STUDENT_ID}）
联系方式：13800001234 / li.xinglan@yunlan-demo.edu.cn
本机路径：/Users/adler/Projects/yunlan/bus-eta/src

## 一句话介绍
用手机信令 + 公交刷卡数据预测到站时间，误差从 6.2 分钟降到 2.4 分钟。

## 运行方式
1. 安装依赖 pip install -r requirements.txt
2. 准备数据 data/card_2026.csv（本地拷贝，未入库）
3. python src/main.py --demo

## 效果
- 在 3 条线路上做了验证，调度员反馈"看着挺准"。
- 对比实验：暂无（时间紧，没做对照组）。

## 待办
- 补对照实验与消融
- 隐私合规与数据脱敏说明
- 说明文档还缺系统架构图
`
  },
  {
    path: 'src/main.py',
    text: `"""到站预测入口（虚构示范代码，仅用于演示泄露检测）。"""

import os
import requests

API_KEY = "sk-demo-3f8a91c47b2e4d6fa1c85b90e2d7a4c6"
MAP_ENDPOINT = "localhost:8080/route"
WORK_DIR = "/Users/adler/Projects/yunlan/bus-eta/data"

def load_eta(path):
    with open(os.path.join(WORK_DIR, path), "r", encoding="utf-8") as fh:
        return [line.strip().split(",") for line in fh if line.strip()]

def fetch_route(bus_id):
    return requests.get(MAP_ENDPOINT, params={"id": bus_id, "key": API_KEY}, timeout=3).json()

def main():
    rows = load_eta("card_2026.csv")
    print("样本", len(rows))
    print("作者：李星澜 13800001234", STUDENT_ID)

if __name__ == "__main__":
    main()
`
  },
  {
    path: 'docs/团队分工.md',
    text: `# 团队分工（${SCHOOL}）

- 李星澜（${STUDENT_ID}）：算法与工程实现
- 王砚舟：数据清洗与可视化
- 沈南乔：说明文档与答辩幻灯

联系邮箱：team-stardust@yunlan-demo.edu.cn
实验室：云澜理工学院 智能交通实验室 B302
`
  }
];

export function demoSummary() {
  return {
    school: SCHOOL,
    files: DEMO_FILES.length,
    chars: DEMO_FILES.reduce((sum, file) => sum + file.text.length, 0),
    placeholders: ['虚构校名', '假密钥 sk-demo-…', '模拟手机号 13800001234', '虚构邮箱', '学号', '本机路径', '无对照实验']
  };
}

/**
 * 依次真实调用 ingest 与 compliance-audit。
 * @param {{onProgress?: (phase: string, payload: object) => void}} options
 */
export async function runDemoPack(options = {}) {
  const onProgress = typeof options.onProgress === 'function' ? options.onProgress : () => {};
  const files = DEMO_FILES.map((file) => ({ path: file.path, text: file.text }));

  onProgress('ingest-start', { files: files.length });
  const ingest = await api.ingest(
    {
      name: DEMO_PROJECT.name,
      description: DEMO_PROJECT.description,
      files
    },
    { timeoutMs: 120000 }
  );
  onProgress('ingest-done', { ingest });

  onProgress('audit-start', {});
  const audit = await api.complianceAudit(
    {
      name: '一键埋雷包 · 申报书草稿',
      // README 已在 files 中，正文不再重复传，避免同一内容重复计数。
      description: DEMO_PROJECT.description,
      files,
      eventIds: ['internet-plus-innovation']
    },
    { timeoutMs: 120000 }
  );
  onProgress('audit-done', { audit });

  return { ingest, audit, project: DEMO_PROJECT, files: DEMO_FILES };
}
