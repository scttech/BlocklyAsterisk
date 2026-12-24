// The same dialplan the phone lab starts with, as blocks.
const chain = (blocks) => blocks.reduceRight((next, b) => (next ? { ...b, next: { block: next } } : b), null);
const commands = (...steps) => ({ COMMANDS: { block: chain(steps) } });
const extension = (NUMBER, DESCRIPTION, ...steps) =>
  ({ type: 'extension', fields: { NUMBER, DESCRIPTION }, inputs: commands(...steps) });
const context = (NAME, DESCRIPTION, x, y, ...extensions) => ({
  type: 'context', x, y, fields: { NAME, DESCRIPTION },
  inputs: { EXTENSIONS: { block: chain(extensions) } },
});

const answer = { type: 'answer' };
const hangup = { type: 'hangup' };
const files = (FILE) => ({ FILES: { block: { type: 'sound', fields: { FILE } } } });
const play = (file) => ({ type: 'playback', inputs: files(file) });
const goto = (CONTEXT, EXTENSION) => ({ type: 'goto', fields: { CONTEXT, EXTENSION, PRIORITY: '1' } });
const ring = (PHONE) => extension(PHONE, `Ring phone ${PHONE}`,
  { type: 'dial', fields: { PHONE, SECONDS: 20 } }, hangup);

export const example = {
  blocks: {
    languageVersion: 0,
    blocks: [
      context('lab', 'Calls from the lab phones start here', 20, 20,
        extension('600', 'Echo test: you hear yourself back', answer, play('demo-echotest'), { type: 'echo' }, hangup),
        extension('601', 'Hello world', answer, { type: 'wait', fields: { SECONDS: 1 } }, play('hello-world'), hangup),
        extension('602', 'A small phone menu', answer, goto('menu', 's')),
        ring('6001'),
        ring('6002')),
      context('menu', 'Press 1 for hello world, 2 for the echo test', 520, 20,
        extension('s', 'Play the menu',
          { type: 'background', inputs: files('vm-enter-num-to-call') },
          { type: 'waitexten', fields: { SECONDS: 5 } }),
        extension('1', 'Hello world', goto('lab', '601')),
        extension('2', 'Echo test', goto('lab', '600')),
        { type: 'extensioninvalid', fields: { DESCRIPTION: 'Not on the menu' },
          inputs: commands(play('pbx-invalid'), goto('menu', 's')) },
        { type: 'extensiontimeout', fields: { DESCRIPTION: 'Nothing pressed' },
          inputs: commands(play('vm-goodbye'), hangup) }),
    ],
  },
};
