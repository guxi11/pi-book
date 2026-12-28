#!/usr/bin/env node
// 书稿静态检查: 章节结构 / 证据引用真实性 / 私密串。退出码 = 问题数 (0 通过)。
// 用法: node lint-book.mjs --src <被分析仓库根> --book <book/src 目录> [--only 01-,02-]
// 引用格式 (行内代码, 仓库相对路径): `packages/x/src/a.ts:12` 或 `packages/x/src/a.ts:12-30`
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';

const args = process.argv.slice(2);
const get = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const SRC = get('--src'), BOOK = get('--book'), ONLY = get('--only'); // --only: 逗号分隔的文件名子串, 只检查匹配文件
if (!SRC || !BOOK) { console.error('usage: lint-book.mjs --src <repo> --book <book/src>'); process.exit(2); }

const PRIVATE = [
  [/\/Users\/[A-Za-z0-9_.-]+/, 'mac 用户目录路径'], [/\/home\/[a-z]+\//, '本机 home 路径'],
  [/[\w.+-]+@(gmail|qq|163|outlook)\.com/i, '个人邮箱'],
  [/\bsk-[A-Za-z0-9_-]{16,}/, 'API key'], [/(api[_-]?key|token|secret)\s*[=:]\s*['"]?[A-Za-z0-9_\-]{16,}/i, '疑似凭据'],
  [/[A-Za-z0-9+\/]{200,}={0,2}/, '长 base64 串'], [/xsec_token/, 'xhs token'],
];
// 额外私密串: 环境变量 PRIVATE_EXTRA (正则, 如 "myuser|myhost"), 用来拦本人用户名/主机名/内部名
if (process.env.PRIVATE_EXTRA) PRIVATE.push([new RegExp(process.env.PRIVATE_EXTRA, 'i'), 'PRIVATE_EXTRA 命中']);
const CITE = /`([\w@.\-\/]+\.(?:ts|tsx|js|mjs|cjs|json|md|rs|swift|toml|sh|yml|yaml|html|css)):(\d+)(?:-(\d+))?`/g;
const NON_CHAPTER = /(^|\/)(SUMMARY|README|appendix[^/]*|preface[^/]*|00-[^/]*)\.md$/i;

function* walk(p) {
  for (const f of readdirSync(p).sort()) { const q = join(p, f); if (statSync(q).isDirectory()) yield* walk(q); else if (f.endsWith('.md')) yield q; }
}
const lineCache = new Map();
const nLines = (f) => { if (!lineCache.has(f)) lineCache.set(f, readFileSync(f, 'utf8').split('\n').length); return lineCache.get(f); };

let issues = 0, cites = 0, confirm = 0, infer = 0;
const err = (f, msg) => { issues++; console.error(`${relative(BOOK, f)}: ${msg}`); };
for (const f of walk(BOOK)) {
  if (ONLY && !ONLY.split(',').some((x) => f.includes(x))) continue;
  const t = readFileSync(f, 'utf8'); const rel = relative(BOOK, f);
  for (const [re, name] of PRIVATE) { const m = t.match(re); if (m) err(f, `私密串 (${name}): ${m[0].slice(0, 40)}`); }
  let m; CITE.lastIndex = 0;
  while ((m = CITE.exec(t))) {
    cites++; const p = join(SRC, m[1]);
    if (!existsSync(p)) { err(f, `引用文件不存在: ${m[1]}`); continue; }
    const a = +m[2], b = m[3] ? +m[3] : a, n = nLines(p);
    if (a < 1 || b < a || b > n) err(f, `行号越界: ${m[1]}:${m[2]}${m[3] ? '-' + m[3] : ''} (文件 ${n} 行)`);
  }
  confirm += (t.match(/\[确认\]/g) || []).length; infer += (t.match(/\[推断\]/g) || []).length;
  if (NON_CHAPTER.test(rel)) continue;
  if (!/```mermaid/.test(t)) err(f, '章节缺少 mermaid 图');
  if (!/\[确认\]/.test(t)) err(f, '章节没有任何 [确认] 标注');
  for (const h of ['作用', '关键文件', '依赖', '未验证']) if (!new RegExp(`^#{2,3} .*${h}`, 'm').test(t)) err(f, `缺少「${h}」小节`);
  if (!CITE.test(t)) err(f, '章节没有文件:行号引用'); CITE.lastIndex = 0;
}
console.log(`citations: ${cites}, [确认]: ${confirm}, [推断]: ${infer}, issues: ${issues}`);
process.exit(Math.min(issues, 125));
