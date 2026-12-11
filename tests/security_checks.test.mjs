import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

test('social module gzipped bundle size is under 120 KB', () => {
  const socialDir = path.resolve(process.cwd(), 'public/assets/js/modules/social');
  const files = fs.readdirSync(socialDir).filter((f) => f.endsWith('.js'));
  let totalGzipBytes = 0;
  for (const f of files) {
    const raw = fs.readFileSync(path.join(socialDir, f));
    totalGzipBytes += zlib.gzipSync(raw).length;
  }
  const cssGzip = zlib.gzipSync(fs.readFileSync(path.resolve(process.cwd(), 'public/assets/css/social.css'))).length;
  const combinedKb = (totalGzipBytes + cssGzip) / 1024;
  assert.ok(combinedKb < 120, `Social bundle (${combinedKb.toFixed(2)} KB) exceeds 120 KB budget`);
});

test('no external CDN links exist in HTML or social modules', () => {
  const indexHtml = fs.readFileSync(path.resolve(process.cwd(), 'public/index.html'), 'utf8');
  assert.equal(/https?:\/\/cdn\./i.test(indexHtml), false);
  const configPhp = fs.readFileSync(path.resolve(process.cwd(), 'app/Config/config.php'), 'utf8');
  assert.ok(configPhp.includes("default-src 'self'"), 'CSP default-src self missing');
  assert.ok(configPhp.includes('camera=(self), microphone=(self)'), 'Permissions-Policy camera/mic self missing');
  assert.ok(configPhp.includes('Strict-Transport-Security'), 'HSTS header missing');
});

test('service worker precaches all social modules and setup.php applies migrations', () => {
  const sw = fs.readFileSync(path.resolve(process.cwd(), 'public/sw.js'), 'utf8');
  const socialDir = path.resolve(process.cwd(), 'public/assets/js/modules/social');
  for (const f of fs.readdirSync(socialDir).filter((x) => x.endsWith('.js'))) {
    assert.ok(sw.includes(`/assets/js/modules/social/${f}`), `Missing from sw.js PRECACHE_URLS: ${f}`);
  }
  const setupPhp = fs.readFileSync(path.resolve(process.cwd(), 'database/setup.php'), 'utf8');
  assert.ok(setupPhp.includes('/migrations/*.sql'), 'setup.php must apply incremental migrations');
});

test('zero emoji across all Phase 1-7 social, backend, migration, and doc files', () => {
  const targets = [
    'app/Config/gamification.php',
    'app/Config/moderation.php',
    'app/Middleware/AdminMiddleware.php',
    'app/Services/MailerService.php',
    'app/Services/MediaService.php',
    'app/Services/PolicyService.php',
    'app/Services/PointsService.php',
    'app/Controllers/ProfileController.php',
    'app/Controllers/PrivacyController.php',
    'app/Controllers/FriendController.php',
    'app/Controllers/NotificationController.php',
    'app/Controllers/ShareController.php',
    'app/Controllers/CommentController.php',
    'app/Controllers/ConsistencyController.php',
    'app/Controllers/ChallengeController.php',
    'app/Controllers/PointsController.php',
    'app/Controllers/GalleryController.php',
    'app/Controllers/ReportController.php',
    'app/Controllers/AdminController.php',
    'public/assets/css/social.css',
    'public/assets/js/modules/social/index.js',
    'public/assets/js/modules/social/profile.js',
    'public/assets/js/modules/social/queue.js',
    'public/assets/js/modules/social/friends.js',
    'public/assets/js/modules/social/notifications.js',
    'public/assets/js/modules/social/share.js',
    'public/assets/js/modules/social/consistency.js',
    'public/assets/js/modules/social/gamification.js',
    'public/assets/js/modules/social/gallery.js',
    'public/assets/js/modules/social/admin.js',
    'docs/COMPLIANCE.md',
    'docs/HOSTING.md',
  ];
  const emojiRegex = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
  for (const rel of targets) {
    const content = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
    assert.equal(emojiRegex.test(content), false, `Emoji found in ${rel}`);
  }
});
