const block = (type, extra = {}) => ({ kind: 'block', type, ...extra });
const category = (name, colour, types) => ({
  kind: 'category', name, colour: String(colour),
  contents: types.map((t) => (typeof t === 'string' ? block(t) : t)),
});
const stack = (first, ...rest) => (rest.length ? { ...first, next: { block: stack(...rest) } } : first);
const sound = (FILE) => ({ type: 'sound', fields: { FILE } });
const withSound = (type, FILE) => block(type, { inputs: { FILES: { block: sound(FILE) } } });
const withCommands = (type, ...steps) => block(type, { inputs: { COMMANDS: { block: stack(...steps) } } });

export const toolbox = {
  kind: 'categoryToolbox',
  contents: [
    category('Context', 230, ['context']),
    category('Extensions', 64, [
      withCommands('extension', { type: 'answer' }, { type: 'hangup' }),
      withCommands('extensioninvalid',
        { type: 'playback', inputs: { FILES: { block: sound('pbx-invalid') } } }, { type: 'hangup' }),
      withCommands('extensiontimeout',
        { type: 'playback', inputs: { FILES: { block: sound('vm-goodbye') } } }, { type: 'hangup' }),
    ]),
    category('Calls', 159, ['answer', 'hangup', 'dial', 'wait', 'echo']),
    category('Audio', 20, [
      withSound('playback', 'hello-world'),
      withSound('background', 'vm-enter-num-to-call'),
      'sound', 'sound_named', 'saydigits',
    ]),
    category('Control and flow', 120, ['waitexten', 'goto', 'gotoif', 'read', 'setvariable', 'noop']),
  ],
};
