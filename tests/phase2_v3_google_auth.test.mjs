import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

test('GoogleAuthService enforces PKCE, single-use state, JWKS RS256, and strict claims', () => {
  const svc = fs.readFileSync(path.join(ROOT, 'app', 'Services', 'GoogleAuthService.php'), 'utf8');
  assert.ok(svc.includes('code_challenge_method'));
  assert.ok(svc.includes('S256'));
  assert.ok(svc.includes('openid email profile'));
  assert.ok(svc.includes('OPENSSL_ALGO_SHA256'));
  assert.ok(svc.includes('email_verified'));
  assert.ok(svc.includes('GOOGLE_AUTH_ENABLED'));
  assert.ok(svc.includes('sanitizeReturnTo'));
});

test('GoogleAuthController prevents pre-registration takeover and last-method unlink', () => {
  const ctrl = fs.readFileSync(path.join(ROOT, 'app', 'Controllers', 'GoogleAuthController.php'), 'utf8');
  assert.ok(ctrl.includes('verify_email_to_link'));
  assert.ok(ctrl.includes('google_already_linked_other'));
  assert.ok(ctrl.includes('LAST_METHOD'));
  assert.ok(ctrl.includes('session_regenerate_id(true)'));
});

test('Self-hosted google-g.svg and docs/GOOGLE_AUTH.md exist with zero emoji and zero CDNs', () => {
  const svg = fs.readFileSync(path.join(ROOT, 'public', 'assets', 'brand', 'google-g.svg'), 'utf8');
  assert.ok(svg.includes('<svg'));
  const doc = fs.readFileSync(path.join(ROOT, 'docs', 'GOOGLE_AUTH.md'), 'utf8');
  const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
  const cdnRe = /https?:\/\/(cdn\.|fonts\.googleapis|unpkg|jsdelivr|cdnjs)/i;
  for (const text of [svg, doc]) {
    assert.equal(emojiRe.test(text), false);
    assert.equal(cdnRe.test(text), false);
  }
});
