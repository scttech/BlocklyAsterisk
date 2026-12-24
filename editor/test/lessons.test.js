import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as Blockly from 'blockly/core';
import * as en from 'blockly/msg/en';
import { defineBlocks } from '../src/blocks.js';
import { generateWithMap } from '../src/generator.js';
import { createGoalChecker, lessons } from '../src/lessons.js';
import { validate } from '../src/validate.js';

Blockly.setLocale(en);
defineBlocks();

function load(id) {
  const workspace = new Blockly.Workspace();
  const project = JSON.parse(readFileSync(new URL(`./solutions/${id}.json`, import.meta.url), 'utf8'));
  Blockly.serialization.workspaces.load(project, workspace);
  return workspace;
}

// The goals met by calls, each given as "context,extension,app" steps.
function goalsMet(id, ...calls) {
  const lesson = lessons.find((l) => l.id === id);
  const met = new Set();
  const check = createGoalChecker((_, index) => met.add(index));
  calls.forEach((steps, call) => {
    for (const step of steps) {
      const [context, extension, app] = step.split(',');
      check(lesson, { type: 'step', call, context, extension, app });
    }
    check(lesson, { type: 'hangup', call });
  });
  return [...met].sort();
}

const hello = ['lab,100,Answer', 'lab,100,Playback', 'lab,100,Hangup'];
const menu = (key) => ['lab,200,Answer', 'lab,200,Goto', 'my-menu,s,BackGround', 'my-menu,s,WaitExten',
  `my-menu,${key},Answer`, `my-menu,${key},Playback`, `my-menu,${key},Hangup`];

test('each lesson has a model answer without problems', () => {
  for (const lesson of lessons) assert.deepEqual(validate(load(lesson.id)), [], lesson.id);
});

test('the model answers produce the steps the goals look for', () => {
  assert.deepEqual(Object.keys(generateWithMap(load('hello')).steps), ['lab,100,1', 'lab,100,2', 'lab,100,3']);
  assert.equal(generateWithMap(load('menu')).steps['my-menu,s,1'].app, 'Background');
});

test('lesson 1 goals are met in order, on number 100 only', () => {
  assert.deepEqual(goalsMet('hello', hello), [0, 1, 2]);
  assert.deepEqual(goalsMet('hello', hello.slice(0, 2)), [0, 1]); // Caller hung up early.
  assert.deepEqual(goalsMet('hello', hello.map((s) => s.replace('100', '601'))), []);
});

test('lesson 2 needs both choices, which can be separate calls', () => {
  assert.deepEqual(goalsMet('menu', menu('1')), [0, 1]);
  assert.deepEqual(goalsMet('menu', menu('1'), menu('2')), [0, 1, 2]);
  // Dialling the choice directly, without hearing the menu, doesn't count.
  assert.deepEqual(goalsMet('menu', ['my-menu,1,Answer', 'my-menu,1,Playback']), []);
});

test('pressing a key while the menu plays skips the wait, so that goal stays open', () => {
  const early = menu('1').filter((step) => !step.endsWith('WaitExten'));
  assert.deepEqual(goalsMet('menu', early), [1]);
  assert.deepEqual(goalsMet('menu', menu('1').slice(0, 4)), [0]);
});

test('each lesson starts from blocks without problems', () => {
  for (const lesson of lessons) {
    const workspace = new Blockly.Workspace();
    Blockly.serialization.workspaces.load(lesson.starter, workspace);
    assert.deepEqual(validate(workspace), [], lesson.id);
  }
});

const mistake = ['lab,300,Answer', 'lab,300,Goto', 'my-menu,s,BackGround', 'my-menu,i,Playback', 'my-menu,i,Goto',
  'my-menu,s,BackGround'];
const silence = ['lab,300,Answer', 'lab,300,Goto', 'my-menu,s,BackGround', 'my-menu,s,WaitExten', 'my-menu,t,Playback'];

test('lesson 3 looks for the wrong-key and no-key paths', () => {
  assert.deepEqual(goalsMet('mistakes', mistake), [0, 1]);
  assert.deepEqual(goalsMet('mistakes', mistake.slice(0, 4)), [0]); // Message, but no second try.
  assert.deepEqual(goalsMet('mistakes', silence), [2]);
});

const asked = ['lab,400,Answer', 'lab,400,Read', 'lab,400,GotoIf'];

test('lesson 4 tells the two outcomes apart', () => {
  assert.deepEqual(goalsMet('decide', [...asked, 'secret,s,Playback']), [0, 1]);
  assert.deepEqual(goalsMet('decide', [...asked, 'lab,400,Playback']), [0, 2]);
  assert.deepEqual(goalsMet('decide', asked.slice(0, 2)), [0]);
});
