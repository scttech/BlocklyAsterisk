import * as Blockly from 'blockly/core';
import { extensionNumber, extensionsOf } from './fields.js';

// Turns blocks into extensions.conf. A command block yields one application per
// line, such as "Answer()"; the extension block adds "exten =>" and "same =>".
export const generator = new Blockly.Generator('Asterisk');
generator.INDENT = '';

// ";" starts a comment in Asterisk config files, so it has to be escaped.
const clean = (value) => String(value).replace(/[\r\n]+/g, ' ').replace(/(?<!\\);/g, '\\;');
const field = (block, name) => clean(block.getFieldValue(name));
const comment = (value) => value.split('\n').map((line) => `; ${line}\n`).join('');

generator.scrub_ = function (block, code, thisOnly) {
  const note = block.getCommentText();
  const next = thisOnly ? '' : generator.blockToCode(block.getNextBlock());
  return (note ? comment(note) : '') + code + next;
};

const lines = (block, input) => generator.statementToCode(block, input).split('\n').filter(Boolean);

const app = (name, ...args) => `${name}(${args.join(',')})\n`;
const destination = (block) => ['CONTEXT', 'EXTENSION', 'PRIORITY'].map((n) => field(block, n)).join(',');

function audio(name, block) {
  const files = lines(block, 'FILES').filter((line) => !line.startsWith(';'));
  return files.length ? app(name, files.join('&')) : `; ${name} has no sound yet\n`;
}

Object.assign(generator.forBlock, {
  answer: () => app('Answer'),
  hangup: () => app('Hangup'),
  echo: () => app('Echo'),
  wait: (block) => app('Wait', field(block, 'SECONDS')),
  waitexten: (block) => app('WaitExten', field(block, 'SECONDS')),
  dial: (block) => app('Dial', `PJSIP/${field(block, 'PHONE')}`, field(block, 'SECONDS')),
  playback: (block) => audio('Playback', block),
  background: (block) => audio('Background', block),
  sound: (block) => `${field(block, 'FILE')}\n`,
  sound_named: (block) => `${field(block, 'FILE')}\n`,
  saydigits: (block) => app('SayDigits', field(block, 'DIGITS')),
  goto: (block) => app('Goto', destination(block)),
  gotoif: (block) => {
    const typed = field(block, 'CONDITION').trim();
    const condition = typed.startsWith('$[') ? typed : `$[${typed}]`;
    return app('GotoIf', `${condition}?${destination(block)}`);
  },
  read: (block) => app('Read', field(block, 'VARIABLE'), field(block, 'FILE'), field(block, 'MAX'),
    '', '', field(block, 'SECONDS')),
  setvariable: (block) => app('Set', `${field(block, 'VARIABLE')}=${field(block, 'VALUE')}`),
  noop: (block) => app('NoOp', field(block, 'MESSAGE')),
});

// Also records in "map" which block each step came from, keyed the way Asterisk
// reports a running step: "context,extension,priority".
function extension(block, contextName, map) {
  const number = clean(extensionNumber(block));
  const body = [];
  let priority = 0;
  const add = (line, source) => {
    if (line.startsWith(';')) return body.push(line);
    priority++;
    map[`${contextName},${number},${priority}`] = { id: source.id, app: line.split('(')[0] };
    body.push(priority === 1 ? `exten => ${number},1,${line}` : ` same => n,${line}`);
  };
  for (let b = block.getInputTargetBlock('COMMANDS'); b; b = b.getNextBlock()) {
    for (const line of generator.blockToCode(b, true).split('\n').filter(Boolean)) add(line, b);
  }
  if (!priority) add('NoOp()', block);
  const description = field(block, 'DESCRIPTION');
  return `${description ? comment(description) : ''}${body.join('\n')}\n`;
}

Object.assign(generator.forBlock, {
  extension: () => '',
  extensiontimeout: () => '',
  extensioninvalid: () => '',
});

function context(block, map) {
  const description = field(block, 'DESCRIPTION');
  const note = block.getCommentText();
  // Built here, not by blockToCode, so each extension stays a separate paragraph.
  const extensions = extensionsOf(block).filter((b) => b.isEnabled()).map((b) => {
    const own = b.getCommentText();
    return (own ? comment(own) : '') + extension(b, field(block, 'NAME'), map);
  });
  return `${note ? comment(note) : ''}${description ? comment(description) : ''}` +
    `[${field(block, 'NAME')}]\n${extensions.join('\n')}`;
}

export function generate(workspace) {
  return generateWithMap(workspace).dialplan;
}

export function generateWithMap(workspace) {
  generator.init(workspace);
  const contexts = workspace.getTopBlocks(true).filter((b) => b.type === 'context' && b.isEnabled());
  const header = '; Made with Blockly Asterisk. Changes made here are lost when you save again.\n';
  const steps = {};
  const dialplan = [header, ...contexts.map((c) => context(c, steps))].join('\n');
  return { dialplan, steps };
}
