// Confere o protótipo: o script embutido compila e a interface não promete anonimato.
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../prototype/index.html', import.meta.url), 'utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
let failed = false;

for (const code of scripts) {
  try { new Function(code); }
  catch (e) { console.error('Erro de sintaxe no script do protótipo:', e.message); failed = true; }
}

const forbidden = /an[oô]nim|anonimato|100% segur/i;
const hit = html.split('\n').map((l, i) => [i + 1, l]).filter(([, l]) => forbidden.test(l));
for (const [n, l] of hit) { console.error(`Linha ${n}: termo proibido nos textos (veja AGENTS.md, regra 13): ${l.trim().slice(0, 120)}`); failed = true; }

if (failed) process.exit(1);
console.log(`Protótipo ok: ${scripts.length} script(s), nenhum termo proibido.`);
