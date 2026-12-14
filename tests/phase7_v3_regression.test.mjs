import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

function walkFiles(dir, exts) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(full, exts));
    } else if (exts.some((e) => entry.name.endsWith(e))) {
      out.push(full);
    }
  }
  return out;
}

test('Phase 7: Repo-wide zero emoji, zero CDN, zero inline script in index.html, and no hardcoded secrets', () => {
  const emojiRegex = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
  const cdnRegex = /https?:\/\/(cdn\.|unpkg\.com|cdn\.jsdelivr\.net|fonts\.googleapis\.com|fonts\.gstatic\.com)/i;

  const files = [
    ...walkFiles(path.join(ROOT, 'public/assets/js'), ['.js']),
    ...walkFiles(path.join(ROOT, 'public/assets/css'), ['.css']),
    ...walkFiles(path.join(ROOT, 'app'), ['.php']),
    ...walkFiles(path.join(ROOT, 'docs'), ['.md']),
  ];

  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    const rel = path.relative(ROOT, file);
    assert.equal(emojiRegex.test(content), false, `Emoji found in ${rel}`);
    assert.equal(cdnRegex.test(content), false, `CDN URL found in ${rel}`);
  }

  const indexHtml = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8');
  const inlineScriptTags = [...indexHtml.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
    .filter((m) => !/\bsrc\s*=/.test(m[1]) && m[2].trim().length > 0);
  assert.equal(inlineScriptTags.length, 0, 'Inline script found in public/index.html');

  // Ensure no hardcoded Google OAuth client secret in repo source
  for (const file of walkFiles(path.join(ROOT, 'app'), ['.php'])) {
    const content = fs.readFileSync(file, 'utf8');
    assert.equal(/GOCSPX-[A-Za-z0-9_-]{10,}/.test(content), false, `Hardcoded secret pattern in ${file}`);
  }
});

test('Phase 7: All v3.0 documentation files exist', () => {
  for (const doc of [
    'docs/GOOGLE_AUTH.md',
    'docs/RECOVERY_AND_OFFLINE.md',
    'docs/VOICE_FLOW.md',
    'docs/DESIGN_SYSTEM.md',
    'docs/ROLLOUT_AND_RELEASE_NOTES.md',
  ]) {
    assert.ok(fs.existsSync(path.join(ROOT, doc)), `Missing doc: ${doc}`);
  }
});

test('Phase 7: Every relative ESM import resolves to an existing exported symbol', () => {
  const jsRoot = path.join(ROOT, 'public/assets/js');
  const files = walkFiles(jsRoot, ['.js']);
  const directExports = new Map();
  const starReexports = new Map();

  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    const ex = new Set();
    for (const m of src.matchAll(/export\s+(?:async\s+)?(?:function|const|let|var|class)\s+([A-Za-z0-9_$]+)/g)) ex.add(m[1]);
    for (const m of src.matchAll(/export\s*\{([^}]+)\}/g)) {
      for (const part of m[1].split(',')) {
        const alias = part.trim().split(/\s+as\s+/).pop().trim();
        if (alias) ex.add(alias);
      }
    }
    directExports.set(f, ex);
    const stars = [];
    for (const m of src.matchAll(/export\s*\*\s*from\s*['"]([^'"]+)['"]/g)) {
      stars.push(path.resolve(path.dirname(f), m[1]));
    }
    starReexports.set(f, stars);
  }

  const resolveExports = (f, seen = new Set()) => {
    if (seen.has(f)) return new Set();
    seen.add(f);
    const out = new Set(directExports.get(f) || []);
    for (const sub of starReexports.get(f) || []) {
      for (const sym of resolveExports(sub, seen)) out.add(sym);
    }
    return out;
  };

  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    for (const m of src.matchAll(/import\s*\{([^}]+)\}\s*from\s*['"]([^'"]+)['"]/g)) {
      const spec = m[2];
      if (!spec.startsWith('.')) continue;
      const target = path.resolve(path.dirname(f), spec);
      assert.ok(fs.existsSync(target), `Missing import target ${spec} in ${path.relative(ROOT, f)}`);
      const targetEx = resolveExports(target);
      for (const part of m[1].split(',')) {
        const name = part.trim().split(/\s+as\s+/)[0].trim();
        if (!name) continue;
        assert.ok(
          targetEx.has(name),
          `Missing export "${name}" in ${path.relative(ROOT, target)} imported by ${path.relative(ROOT, f)}`
        );
      }
    }
  }
});
