import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { webcrypto } from 'node:crypto';

if (!globalThis.crypto) {
  globalThis.crypto = webcrypto;
}

const ROOT = process.cwd();

test('Phase 3: RecoveryService, RecoveryController, and api/index.php routes exist', () => {
  const svc = fs.readFileSync(path.join(ROOT, 'app/Services/RecoveryService.php'), 'utf8');
  const ctrl = fs.readFileSync(path.join(ROOT, 'app/Controllers/RecoveryController.php'), 'utf8');
  const api = fs.readFileSync(path.join(ROOT, 'api/index.php'), 'utf8');

  assert.match(svc, /function getSummary\(/);
  assert.match(svc, /function upsertVaultRecoveryKey\(/);
  assert.match(svc, /function listDevices\(/);
  assert.match(svc, /function revokeDevice\(/);
  assert.match(svc, /function revokeOtherDevices\(/);

  assert.match(ctrl, /function summary\(/);
  assert.match(ctrl, /function storeVaultCode\(/);
  assert.match(ctrl, /function listDevices\(/);

  assert.match(api, /\/recovery\/summary/);
  assert.match(api, /\/recovery\/vault-code/);
  assert.match(api, /\/devices\/revoke-other/);
});

test('Phase 3: Zero-dependency ZIP builder and parser roundtrip', async () => {
  const { buildZipBytes, parseZipBytes, crc32 } = await import(path.join(ROOT, 'public/assets/js/core/backup.js'));
  const sampleJson = JSON.stringify({ schema: 'veilnote-backup-v3', data: { notes: [{ id: 'n1', title: 'Hello' }] } });
  const zip = buildZipBytes([
    { name: 'veilnote-backup.json', data: sampleJson },
    { name: 'README.txt', data: 'Veilnote backup' },
  ]);

  assert.equal(zip[0], 0x50);
  assert.equal(zip[1], 0x4b);

  const files = parseZipBytes(zip);
  assert.ok(files['veilnote-backup.json']);
  assert.ok(files['README.txt']);
  const decoded = new TextDecoder().decode(files['veilnote-backup.json']);
  assert.equal(decoded, sampleJson);
  assert.equal(new TextDecoder().decode(files['README.txt']), 'Veilnote backup');
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
});

test('Phase 3: Vault recovery code wraps and unwraps AES-GCM key cleanly', async () => {
  const {
    randomHex,
    deriveExtractableVaultKey,
    generateRecoveryCode,
    wrapVaultKeyWithCode,
    unwrapVaultKeyWithCode,
    encryptText,
    decryptText,
    VERIFIER_CONSTANT,
  } = await import(path.join(ROOT, 'public/assets/js/core/crypto.js'));

  const saltHex = randomHex(16);
  const keyword = 'aurora-secret-phrase';
  const origKey = await deriveExtractableVaultKey(keyword, saltHex, 10000);
  const verifier = await encryptText(origKey, VERIFIER_CONSTANT);

  const code = generateRecoveryCode();
  assert.match(code, /^[A-F0-9]{4}(-[A-F0-9]{4}){5}$/);

  const wrapped = await wrapVaultKeyWithCode(origKey, code, 10000);
  const unwrappedKey = await unwrapVaultKeyWithCode(wrapped, code);
  const check = await decryptText(unwrappedKey, verifier);
  assert.equal(check, VERIFIER_CONSTANT);

  await assert.rejects(() => unwrapVaultKeyWithCode(wrapped, '0000-0000-0000-0000-0000-0000'));
});

test('Phase 3: Client modules expose restore, recovery, local passcode, and settings UI', () => {
  const recoveryJs = fs.readFileSync(path.join(ROOT, 'public/assets/js/modules/recovery.js'), 'utf8');
  const authJs = fs.readFileSync(path.join(ROOT, 'public/assets/js/core/auth.js'), 'utf8');
  const settingsJs = fs.readFileSync(path.join(ROOT, 'public/assets/js/modules/settings.js'), 'utf8');

  assert.match(recoveryJs, /export async function restoreUserDataWithProgress/);
  assert.match(recoveryJs, /export function showRestoreProgressModal/);
  assert.match(recoveryJs, /export function showCantSignInModal/);
  assert.match(authJs, /export async function setLocalPasscode/);
  assert.match(authJs, /export async function verifyLocalPasscode/);
  assert.match(settingsJs, /backup-recovery-box/);
  assert.match(settingsJs, /devices-box/);
  assert.match(settingsJs, /btn-cant-signin/);
  assert.match(settingsJs, /vault-recovery-slot/);
});
