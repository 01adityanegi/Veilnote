import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

test('Phase 5: Smart writing cleanup removes fillers, handles self-corrections, and formats emails/times', async () => {
  const { cleanTranscript } = await import(path.join(ROOT, 'public/assets/js/modules/voice_cleanup.js'));

  const res1 = cleanTranscript('um meet at 5, no, 6 pm please');
  assert.equal(res1, 'Meet at 6:00 PM please.');

  const res2 = cleanTranscript('uh send it to sam at example dot com', { mode: 'clean' });
  assert.equal(res2, 'Send it to sam@example.com.');

  const res3 = cleanTranscript('um keep this raw', { mode: 'raw' });
  assert.equal(res3, 'um keep this raw');

  const res4 = cleanTranscript('first point. second point.', { tone: 'bullets' });
  assert.equal(res4, '- First point.\n- Second point.');

  const res5 = cleanTranscript("I can't make it", { tone: 'formal' });
  assert.equal(res5, 'I cannot make it.');
});

test('Phase 5: Personal dictionary and snippets expand accurately', async () => {
  const { cleanTranscript } = await import(path.join(ROOT, 'public/assets/js/modules/voice_cleanup.js'));

  const out = cleanTranscript('email veil note team using sig', {
    dictionary: [{ spoken: 'veil note', term: 'Veilnote' }],
    snippets: [{ trigger: 'sig', expansion: 'Best regards, Team' }],
  });
  assert.equal(out, 'Email Veilnote team using Best regards, Team.');
});

test('Phase 5: Voice commands parse formatting, editing, actions, confirmation, and vault safety', async () => {
  const { parseVoiceCommand, rewriteSelection } = await import(path.join(ROOT, 'public/assets/js/modules/voice_cleanup.js'));

  assert.deepEqual(parseVoiceCommand('Command bullet point'), { matched: true, type: 'format', format: 'bullet' });
  assert.deepEqual(parseVoiceCommand('replace draft with final'), {
    matched: true,
    type: 'edit',
    edit: 'replace',
    find: 'draft',
    replaceWith: 'final',
  });
  assert.deepEqual(parseVoiceCommand('add task Call Sam tomorrow 6 pm'), {
    matched: true,
    type: 'action',
    action: 'add_task',
    title: 'Call Sam tomorrow 6 pm',
  });

  const destructive = parseVoiceCommand('delete note');
  assert.equal(destructive.requiresConfirmation, true);
  assert.equal(destructive.destructive, true);

  const blockedVault = parseVoiceCommand('open safe folder', { vaultUnlocked: false });
  assert.equal(blockedVault.blocked, true);

  const rw = rewriteSelection('Send me the file today.', 'make it more polite');
  assert.match(rw.after, /^Please note:/);
});

test('Phase 5: Voice Flow pill, editor/settings wiring, sw.js precache, and zero emoji/CDN', () => {
  const flowJs = fs.readFileSync(path.join(ROOT, 'public/assets/js/modules/voice_flow.js'), 'utf8');
  const cleanupJs = fs.readFileSync(path.join(ROOT, 'public/assets/js/modules/voice_cleanup.js'), 'utf8');
  const editorJs = fs.readFileSync(path.join(ROOT, 'public/assets/js/modules/editor.js'), 'utf8');
  const settingsJs = fs.readFileSync(path.join(ROOT, 'public/assets/js/modules/settings.js'), 'utf8');
  const swJs = fs.readFileSync(path.join(ROOT, 'public/sw.js'), 'utf8');
  const docMd = fs.readFileSync(path.join(ROOT, 'docs/VOICE_FLOW.md'), 'utf8');

  assert.match(flowJs, /mountVoiceFlowPill/);
  assert.match(flowJs, /visibilitychange/);
  assert.match(flowJs, /vf-undo-chip/);
  assert.match(editorJs, /mountVoiceFlowPill/);
  assert.match(settingsJs, /voice-flow-settings/);
  assert.ok(swJs.includes('/assets/js/modules/voice_cleanup.js'));
  assert.ok(swJs.includes('/assets/js/modules/voice_flow.js'));

  const emojiRegex = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
  for (const [name, content] of [
    ['voice_flow.js', flowJs],
    ['voice_cleanup.js', cleanupJs],
    ['VOICE_FLOW.md', docMd],
  ]) {
    assert.equal(emojiRegex.test(content), false, `Unexpected emoji in ${name}`);
    assert.equal(/https?:\/\/cdn\.|unpkg\.com|jsdelivr\.net/i.test(content), false, `Unexpected CDN in ${name}`);
  }
});
