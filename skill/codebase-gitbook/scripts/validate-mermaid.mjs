#!/usr/bin/env node
// 校验 markdown 里所有 ```mermaid 块的语法 (无浏览器: jsdom + mermaid.parse)。
// 用法: node validate-mermaid.mjs <dir|file.md>...   退出码 = 出错图数。
// 依赖: npm i mermaid@11.6.0 jsdom dompurify (版本须与 mdbook-mermaid 打包的 mermaid.min.js 一致, 看其内 "11.x.y") 于 $MERMAID_CHECK_DIR (默认 ~/tools/mermaid-check)。
import { createRequire } from 'node:module';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { pathToFileURL } from 'node:url';

const base = process.env.MERMAID_CHECK_DIR || join(homedir(), 'tools/mermaid-check');
const req = createRequire(join(base, 'x.js'));
const { JSDOM } = req('jsdom');
const dom = new JSDOM('<!doctype html><body></body>');
globalThis.window = dom.window; globalThis.document = dom.window.document;
for (const k of ['Element', 'HTMLElement', 'SVGElement', 'Node', 'DOMParser']) globalThis[k] ??= dom.window[k];
try { Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true }); } catch {}
const DOMPurify = req('dompurify');
const mermaidPath = req.resolve('mermaid');
const mermaid = (await import(pathToFileURL(mermaidPath).href)).default;
mermaid.initialize({ startOnLoad: false });

function* walk(p) {
  if (statSync(p).isDirectory()) for (const f of readdirSync(p).sort()) { if (f !== 'node_modules' && f !== 'book') yield* walk(join(p, f)); }
  else if (p.endsWith('.md')) yield p;
}
let total = 0, bad = 0;
for (const arg of process.argv.slice(2)) for (const file of walk(arg)) {
  const text = readFileSync(file, 'utf8');
  const re = /^```mermaid[^\n]*\n([\s\S]*?)^```/gm; let m;
  while ((m = re.exec(text))) {
    total++;
    const line = text.slice(0, m.index).split('\n').length;
    try { await mermaid.parse(m[1]); }
    catch (e) { bad++; console.error(`FAIL ${file}:${line}\n  ${String(e.message || e).split('\n').slice(0, 4).join('\n  ')}`); }
  }
}
console.log(`mermaid blocks: ${total}, failed: ${bad}`);
process.exit(bad ? 1 : 0);
