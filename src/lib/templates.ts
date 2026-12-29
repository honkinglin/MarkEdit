import type { Locale } from '../i18n';
import { isWithin } from './folders';

export interface Template {
  id: string;
  title: string;
  description: string;
  /** File name for a new document made from it, without the extension. */
  name: (date: string) => string;
  content: (date: string) => string;
}

/** Today's date as YYYY-MM-DD, in local time. */
export function isoDate(now = new Date()) {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const en: Template[] = [
  {
    id: 'meeting',
    title: 'Meeting notes',
    description: 'Attendees, agenda, decisions, and action items.',
    name: (date) => `Meeting ${date}`,
    content: (date) => `# Meeting notes

- **Date:** ${date}
- **Attendees:**

## Agenda

1.

## Notes

## Decisions

> [!IMPORTANT]
> Record what was decided and why.

## Action items

- [ ] Owner — task — due date
`,
  },
  {
    id: 'journal',
    title: 'Daily journal',
    description: 'A short page for today: plans, notes, and a reflection.',
    name: (date) => `Journal ${date}`,
    content: (date) => `# ${date}

## Today I want to

- [ ]
- [ ]
- [ ]

## Notes

## Reflection

What went well? What would I change?
`,
  },
  {
    id: 'project',
    title: 'Project plan',
    description: 'Goals, scope, milestones, and risks on one page.',
    name: () => 'Project plan',
    content: (date) => `# Project plan

> [!NOTE]
> Last updated ${date}.

## Goal

What problem does this solve, and for whom?

## Scope

**In scope**

-

**Out of scope**

-

## Milestones

| Milestone | Owner | Date | Status |
| --- | --- | --- | --- |
|  |  |  | Not started |

## Risks

- [ ] Risk — mitigation

## Open questions

-
`,
  },
  {
    id: 'weekly',
    title: 'Weekly review',
    description: 'Look back on the week and plan the next one.',
    name: (date) => `Weekly review ${date}`,
    content: (date) => `# Weekly review — ${date}

## Done this week

-

## In progress

-

## Blocked

-

## Next week

- [ ]
- [ ]

## Notes to self
`,
  },
  {
    id: 'readme',
    title: 'README',
    description: 'Introduce a project: install, usage, and contributing.',
    name: () => 'README',
    content: () => `# Project name

One sentence about what this project does.

## Getting started

\`\`\`bash
npm install
npm run dev
\`\`\`

## Usage

\`\`\`js
import { example } from 'project-name';

example();
\`\`\`

## Contributing

Issues and pull requests are welcome.

## License

MIT
`,
  },
  {
    id: 'post',
    title: 'Blog post',
    description: 'An article with front matter for static site generators.',
    name: () => 'Blog post',
    content: (date) => `---
title: Post title
date: ${date}
description: One sentence for previews and search results.
draft: true
---

# Post title

An opening paragraph that tells readers why this matters.

## The idea

## An example

## Wrapping up
`,
  },
  {
    id: 'slides',
    title: 'Slides',
    description: 'A short talk; present it from the More menu.',
    name: () => 'Slides',
    content: (date) => `# Talk title

A subtitle · ${date}

---

## Why this matters

- One idea per slide
- Separate slides with a line that holds only \`---\`, with a blank line above it

---

## How it works

1. Write in Markdown
2. Choose **Present as slides**
3. Use the arrow keys, or swipe on a phone

---

## Thank you

Questions?
`,
  },
];

const zh: Template[] = [
  {
    id: 'meeting',
    title: '会议记录',
    description: '参会人、议程、决定和待办事项。',
    name: (date) => `会议 ${date}`,
    content: (date) => `# 会议记录

- **日期：** ${date}
- **参会人：**

## 议程

1.

## 记录

## 决定

> [!IMPORTANT]
> 写下做了什么决定，以及原因。

## 待办事项

- [ ] 负责人 — 事项 — 截止日期
`,
  },
  {
    id: 'journal',
    title: '每日日记',
    description: '记录今天的计划、笔记和反思。',
    name: (date) => `日记 ${date}`,
    content: (date) => `# ${date}

## 今天想完成

- [ ]
- [ ]
- [ ]

## 笔记

## 反思

哪些做得好？哪些可以改进？
`,
  },
  {
    id: 'project',
    title: '项目计划',
    description: '在一页里写清目标、范围、里程碑和风险。',
    name: () => '项目计划',
    content: (date) => `# 项目计划

> [!NOTE]
> 最后更新于 ${date}。

## 目标

要解决什么问题？为谁解决？

## 范围

**包含**

-

**不包含**

-

## 里程碑

| 里程碑 | 负责人 | 日期 | 状态 |
| --- | --- | --- | --- |
|  |  |  | 未开始 |

## 风险

- [ ] 风险 — 应对办法

## 待确认的问题

-
`,
  },
  {
    id: 'weekly',
    title: '每周回顾',
    description: '回顾这一周，并计划下一周。',
    name: (date) => `周回顾 ${date}`,
    content: (date) => `# 每周回顾 — ${date}

## 本周完成

-

## 进行中

-

## 受阻

-

## 下周计划

- [ ]
- [ ]

## 备忘
`,
  },
  {
    id: 'readme',
    title: 'README',
    description: '介绍一个项目：安装、使用和参与贡献。',
    name: () => 'README',
    content: () => `# 项目名称

用一句话说明这个项目做什么。

## 快速开始

\`\`\`bash
npm install
npm run dev
\`\`\`

## 使用

\`\`\`js
import { example } from 'project-name';

example();
\`\`\`

## 参与贡献

欢迎提交 Issue 和 Pull Request。

## 许可证

MIT
`,
  },
  {
    id: 'post',
    title: '博客文章',
    description: '带 front matter 的文章，适用于静态网站生成器。',
    name: () => '博客文章',
    content: (date) => `---
title: 文章标题
date: ${date}
description: 一句话简介，用于预览和搜索结果。
draft: true
---

# 文章标题

开头一段，告诉读者为什么值得读下去。

## 想法

## 例子

## 总结
`,
  },
  {
    id: 'slides',
    title: '幻灯片',
    description: '一份简短的演讲稿，可从"更多"菜单开始演示。',
    name: () => '幻灯片',
    content: (date) => `# 演讲标题

副标题 · ${date}

---

## 为什么重要

- 每页只讲一个要点
- 用只有 \`---\` 的一行分隔幻灯片，上面空一行

---

## 怎么用

1. 用 Markdown 写内容
2. 选择**以幻灯片演示**
3. 用方向键翻页，手机上左右滑动

---

## 谢谢

有问题吗？
`,
  },
];

export function templates(locale: Locale): Template[] {
  return locale === 'zh' ? zh : en;
}

/** Documents in a top-level folder with one of these names are the user's own templates. */
const TEMPLATE_FOLDERS = ['Templates', '模板'];
export const isTemplate = (doc: { folder?: string }) =>
  TEMPLATE_FOLDERS.some((folder) => isWithin(doc.folder ?? '', folder));

export interface OwnTemplate {
  id: string;
  /** The document's name, without the extension. */
  title: string;
  /** Its subfolder inside the templates folder, or ''. */
  group: string;
  content: string;
  tags?: string[];
}

export function ownTemplates(
  documents: readonly {
    id: string;
    name: string;
    folder?: string;
    content: string;
    tags?: string[];
    deletedAt: number | null;
  }[],
  locale?: string,
): OwnTemplate[] {
  return documents
    .filter((doc) => doc.deletedAt === null && isTemplate(doc))
    .map((doc) => ({
      id: doc.id,
      title: doc.name.replace(/\.(md|markdown)$/i, ''),
      group: (doc.folder ?? '').split('/').slice(1).join('/'),
      content: doc.content,
      tags: doc.tags,
    }))
    .sort(
      (a, b) =>
        a.group.localeCompare(b.group, locale, { numeric: true }) ||
        a.title.localeCompare(b.title, locale, { numeric: true }),
    );
}

const DATE_PARTS = /YYYY|YY|MM|DD|HH|mm|ss/g;
function formatDate(now: Date, format: string) {
  const pad = (value: number) => String(value).padStart(2, '0');
  const parts: Record<string, string> = {
    YYYY: String(now.getFullYear()),
    YY: pad(now.getFullYear() % 100),
    MM: pad(now.getMonth() + 1),
    DD: pad(now.getDate()),
    HH: pad(now.getHours()),
    mm: pad(now.getMinutes()),
    ss: pad(now.getSeconds()),
  };
  return format.replace(DATE_PARTS, (part) => parts[part]);
}

/**
 * Fills in {{date}}, {{time}}, and {{title}}, written as in Obsidian;
 * {{date:DD.MM.YYYY}} chooses a format. Anything else in braces stays.
 */
export function fillTemplate(text: string, now: Date, title?: string) {
  return text.replace(
    /\{\{\s*(date|time|title)\s*(?::([^{}\n]+))?\}\}/gi,
    (match, name: string, format: string | undefined) => {
      const kind = name.toLowerCase();
      if (kind === 'title') return title === undefined || format ? match : title;
      return formatDate(now, format?.trim() || (kind === 'date' ? 'YYYY-MM-DD' : 'HH:mm'));
    },
  );
}
