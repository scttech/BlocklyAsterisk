import * as Blockly from 'blockly/core';
import './fields.js';

const WIKI = 'https://docs.asterisk.org/';

// Sounds that come with the lab (the asterisk-sounds-en package).
const SOUNDS = [
  ['Hello world', 'hello-world'],
  ['Echo test instructions (22 seconds)', 'demo-echotest'],
  ['Echo test finished', 'demo-echodone'],
  ['Enter the number you wish to call', 'vm-enter-num-to-call'],
  ['That is not a valid extension', 'pbx-invalid'],
  ['You entered', 'you-entered'],
  ['One moment please', 'one-moment-please'],
  ['Please try again', 'please-try-again'],
  ['Demo welcome speech (30 seconds)', 'demo-congrats'],
  ['Thank you', 'demo-thanks'],
  ['Goodbye', 'vm-goodbye'],
  ['Beep', 'beep'],
];

export const PHONES = ['6001', '6002'];

const command = { previousStatement: 'command', nextStatement: 'command', inputsInline: true };
const extension = { previousStatement: 'extension', nextStatement: 'extension', colour: 64 };
const audio = { previousStatement: 'audio', nextStatement: 'audio', colour: 20 };

const text = (name, value = '') => ({ type: 'field_input', name, text: value });
const number = (name, value, min = 0) => ({ type: 'field_number', name, value, min, precision: 1 });
const commands = { type: 'input_statement', name: 'COMMANDS', check: 'command' };

// A destination: context, extension and priority.
const target = [
  { type: 'field_reference', name: 'CONTEXT', kind: 'context' },
  { type: 'field_reference', name: 'EXTENSION', kind: 'extension' },
  text('PRIORITY', '1'),
];

export const blocks = [
  {
    type: 'context',
    message0: 'Context %1 %2 %3 %4',
    args0: [text('NAME', 'lab'), text('DESCRIPTION', 'What this context is for'),
      { type: 'input_dummy' }, { type: 'input_statement', name: 'EXTENSIONS', check: 'extension' }],
    colour: 230,
    tooltip: 'A named group of extensions. The lab phones start in "lab".',
  },
  {
    ...extension,
    type: 'extension',
    message0: 'Extension %1 %2 %3 %4',
    args0: [text('NUMBER', '100'), text('DESCRIPTION', 'Description'), { type: 'input_dummy' }, commands],
    tooltip: 'What happens when this number is dialled. "s" is where a menu starts.',
  },
  {
    ...extension,
    type: 'extensiontimeout',
    message0: 'If the caller presses nothing %1 %2 %3',
    args0: [text('DESCRIPTION', 'User timed out'), { type: 'input_dummy' }, commands],
    tooltip: 'The "t" extension.',
  },
  {
    ...extension,
    type: 'extensioninvalid',
    message0: 'If the caller presses a wrong key %1 %2 %3',
    args0: [text('DESCRIPTION', 'User entered an invalid option'), { type: 'input_dummy' }, commands],
    tooltip: 'The "i" extension.',
  },

  { ...command, type: 'answer', message0: 'Answer', colour: 159, tooltip: 'Answer the ringing line.' },
  { ...command, type: 'hangup', message0: 'Hang up', colour: 159, tooltip: 'End the call.' },
  { ...command, type: 'wait', message0: 'Wait %1 seconds', args0: [number('SECONDS', 1)], colour: 159,
    tooltip: 'Pause before the next step.' },
  { ...command, type: 'echo', message0: 'Echo the caller\'s audio', colour: 159,
    tooltip: 'Plays back whatever the caller says, until they hang up or press #.' },
  { ...command, type: 'dial', message0: 'Ring phone %1 for %2 seconds', colour: 159,
    args0: [{ type: 'field_dropdown', name: 'PHONE', options: PHONES.map((p) => [p, p]) }, number('SECONDS', 20, 1)],
    tooltip: 'Call another phone and connect the two.' },

  { ...command, type: 'playback', message0: 'Play %1 %2', colour: 20,
    args0: [{ type: 'input_dummy' }, { type: 'input_statement', name: 'FILES', check: 'audio' }],
    tooltip: 'Play sounds to the end. Key presses are ignored.' },
  { ...command, type: 'background', message0: 'Play while listening for keys %1 %2', colour: 20,
    args0: [{ type: 'input_dummy' }, { type: 'input_statement', name: 'FILES', check: 'audio' }],
    tooltip: 'Background: the caller can press a key to choose an extension while this plays.' },
  { ...audio, type: 'sound', message0: 'sound %1',
    args0: [{ type: 'field_dropdown', name: 'FILE', options: SOUNDS }] },
  { ...audio, type: 'sound_named', message0: 'sound file %1', args0: [text('FILE', 'demo-moreinfo')],
    tooltip: 'Any other sound file, without its extension.' },
  { ...command, type: 'saydigits', message0: 'Say the digits %1', args0: [text('DIGITS', '${choice}')], colour: 20,
    tooltip: 'Read out digits one at a time.' },

  { ...command, type: 'waitexten', message0: 'Wait %1 seconds for a key', args0: [number('SECONDS', 5)],
    colour: 120, tooltip: 'Wait for the caller to choose an extension.' },
  { ...command, type: 'goto', message0: 'Go to context %1 extension %2 step %3', args0: target, colour: 120,
    tooltip: 'Continue somewhere else in the dialplan.' },
  { ...command, type: 'gotoif', colour: 120,
    message0: 'If %1 %2 go to context %3 extension %4 step %5',
    args0: [text('CONDITION', '"${choice}" = "1"'), { type: 'input_dummy' }, ...target],
    inputsInline: false,
    tooltip: 'Jump only if the condition is true.' },
  { ...command, type: 'read', colour: 120,
    message0: 'Ask for up to %1 digits with sound %2 store in %3 wait %4 seconds',
    args0: [number('MAX', 1, 1), { type: 'field_dropdown', name: 'FILE', options: SOUNDS },
      text('VARIABLE', 'choice'), number('SECONDS', 5, 1)],
    inputsInline: false,
    tooltip: 'Collect key presses into a variable. Use it later as ${choice}.' },
  { ...command, type: 'setvariable', message0: 'Set %1 to %2', colour: 120,
    args0: [text('VARIABLE', 'choice'), text('VALUE', '1')] },
  { ...command, type: 'noop', message0: 'Log message %1', args0: [text('MESSAGE', 'Got here')], colour: 120,
    tooltip: 'NoOp: does nothing except show in the Asterisk log.' },
];

// Keep typed names to characters Asterisk accepts.
const cleaners = {
  context: { NAME: /[^A-Za-z0-9_-]/g },
  extension: { NUMBER: /[^A-Za-z0-9*#_.!+[\]-]/g },
  read: { VARIABLE: /[^A-Za-z0-9_]/g },
  setvariable: { VARIABLE: /[^A-Za-z0-9_]/g },
  goto: { PRIORITY: /[^A-Za-z0-9_+-]/g },
  gotoif: { PRIORITY: /[^A-Za-z0-9_+-]/g },
};

export function defineBlocks() {
  Blockly.common.defineBlocksWithJsonArray(blocks.map((b) => ({ helpUrl: WIKI, tooltip: '', ...b })));
  for (const [type, fields] of Object.entries(cleaners)) {
    const init = Blockly.Blocks[type].init;
    Blockly.Blocks[type].init = function () {
      init.call(this);
      for (const [name, bad] of Object.entries(fields)) {
        this.getField(name).setValidator((value) => value.replace(bad, '') || null);
      }
    };
  }
}
