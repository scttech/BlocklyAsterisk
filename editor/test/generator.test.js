import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as Blockly from 'blockly/core';
import * as en from 'blockly/msg/en';
import { defineBlocks } from '../src/blocks.js';
import { example } from '../src/example.js';
import { generate, generateWithMap } from '../src/generator.js';
import { followRenames } from '../src/rename.js';
import { validate } from '../src/validate.js';

Blockly.setLocale(en);
defineBlocks();

function workspaceWith(state) {
  const workspace = new Blockly.Workspace();
  Blockly.serialization.workspaces.load(state, workspace);
  return workspace;
}

// The dialplan without comments and blank lines.
const essentials = (dialplan) => dialplan.split('\n').filter((l) => l && !l.startsWith(';'));

test('the example matches the lab dialplan it replaces', () => {
  assert.deepEqual(essentials(generate(workspaceWith(example))), [
    '[lab]',
    'exten => 600,1,Answer()', ' same => n,Playback(demo-echotest)', ' same => n,Echo()', ' same => n,Hangup()',
    'exten => 601,1,Answer()', ' same => n,Wait(1)', ' same => n,Playback(hello-world)', ' same => n,Hangup()',
    'exten => 602,1,Answer()', ' same => n,Goto(menu,s,1)',
    'exten => 6001,1,Dial(PJSIP/6001,20)', ' same => n,Hangup()',
    'exten => 6002,1,Dial(PJSIP/6002,20)', ' same => n,Hangup()',
    '[menu]',
    'exten => s,1,Background(vm-enter-num-to-call)', ' same => n,WaitExten(5)',
    'exten => 1,1,Goto(lab,601,1)',
    'exten => 2,1,Goto(lab,600,1)',
    'exten => i,1,Playback(pbx-invalid)', ' same => n,Goto(menu,s,1)',
    'exten => t,1,Playback(vm-goodbye)', ' same => n,Hangup()',
  ]);
});

test('the example has no problems', () => {
  assert.deepEqual(validate(workspaceWith(example)), []);
});

test('other blocks, several sounds, and ";" in text', () => {
  const sound = (FILE, next) => ({ type: 'sound_named', fields: { FILE }, ...(next && { next: { block: next } }) });
  const steps = [
    { type: 'noop', fields: { MESSAGE: 'a; b' } },
    { type: 'playback', inputs: { FILES: { block: sound('beep', sound('goodbye')) } } },
    { type: 'read', fields: { MAX: 2, FILE: 'beep', VARIABLE: 'pin', SECONDS: 5 } },
    { type: 'saydigits', fields: { DIGITS: '${pin}' } },
    { type: 'setvariable', fields: { VARIABLE: 'x', VALUE: '1' } },
    { type: 'gotoif', fields: { CONDITION: '"${pin}" = "12"', CONTEXT: 'lab', EXTENSION: '100', PRIORITY: '1' } },
  ].reduceRight((next, b) => (next ? { ...b, next: { block: next } } : b), null);
  const workspace = workspaceWith({ blocks: { blocks: [{ type: 'context', inputs: { EXTENSIONS: { block: {
    type: 'extension', inputs: { COMMANDS: { block: steps } } } } } }] } });

  assert.deepEqual(essentials(generate(workspace)), [
    '[lab]',
    'exten => 100,1,NoOp(a\\; b)',
    ' same => n,Playback(beep&goodbye)',
    ' same => n,Read(pin,beep,2,,,5)',
    ' same => n,SayDigits(${pin})',
    ' same => n,Set(x=1)',
    ' same => n,GotoIf($["${pin}" = "12"]?lab,100,1)',
  ]);
});

test('reports missing targets and loose blocks', () => {
  const workspace = workspaceWith({ blocks: { blocks: [
    { type: 'context', inputs: { EXTENSIONS: { block: { type: 'extension', inputs: { COMMANDS: { block: {
      type: 'goto', fields: { CONTEXT: 'nowhere', EXTENSION: 's' } } } } } } } },
    { type: 'answer', x: 0, y: 300 },
  ] } });
  assert.deepEqual(validate(workspace).map((p) => p.message).sort(), [
    'There is no context called "nowhere".',
    'These blocks are not inside a context, so they are left out.',
  ]);
});

test('renaming a context or extension updates the blocks that go to it', () => {
  const workspace = workspaceWith(example);
  const rename = (type, name, from, to) => {
    const block = workspace.getBlocksByType(type).find((b) => b.getFieldValue(name) === from);
    block.setFieldValue(to, name);
    followRenames(workspace, new Blockly.Events.BlockChange(block, 'field', name, from, to));
  };
  rename('context', 'NAME', 'menu', 'main-menu');
  rename('extension', 'NUMBER', '601', '700');
  const dialplan = generate(workspace);
  assert.match(dialplan, /Goto\(main-menu,s,1\)/);
  assert.match(dialplan, /Goto\(lab,700,1\)/);
  assert.deepEqual(validate(workspace), []);
});

test('maps each step Asterisk reports to the block that made it', () => {
  const workspace = workspaceWith(example);
  const { steps } = generateWithMap(workspace);
  const blockOf = (key) => workspace.getBlockById(steps[key].id).type;
  assert.equal(blockOf('lab,600,2'), 'playback');
  assert.equal(blockOf('lab,600,3'), 'echo');
  assert.equal(blockOf('menu,i,2'), 'goto');
  assert.equal(steps['menu,s,1'].app, 'Background');

  // A disabled block takes no step, so the ones after it move up.
  workspace.getBlocksByType('answer')[0].setDisabledReason(true, 'test');
  assert.equal(generateWithMap(workspace).steps['lab,600,1'].app, 'Playback');
});
