// Guided lessons. A goal is met when a real call takes the expected path, so
// "check" is given the steps one call has run so far, oldest first:
// [{ context, extension, app }], with "app" in lower case.

// The blocks a lesson starts with: an empty "lab" context.
const starter = {
  blocks: {
    languageVersion: 0,
    blocks: [{ type: 'context', x: 40, y: 40, fields: { NAME: 'lab', DESCRIPTION: 'Lab phones start here' } }],
  },
};

// Lesson 3 starts with a working menu that doesn't yet cope with mistakes.
const chain = (blocks) => blocks.reduceRight((next, b) => (next ? { ...b, next: { block: next } } : b), null);
const extension = (NUMBER, DESCRIPTION, ...steps) =>
  ({ type: 'extension', fields: { NUMBER, DESCRIPTION }, inputs: { COMMANDS: { block: chain(steps) } } });
const context = (NAME, DESCRIPTION, x, ...extensions) => ({
  type: 'context', x, y: 40, fields: { NAME, DESCRIPTION }, inputs: { EXTENSIONS: { block: chain(extensions) } },
});
const sound = (FILE) => ({ FILES: { block: { type: 'sound', fields: { FILE } } } });

const unfinishedMenu = {
  blocks: {
    languageVersion: 0,
    blocks: [
      context('lab', 'Lab phones start here', 40,
        extension('300', 'A menu', { type: 'answer' },
          { type: 'goto', fields: { CONTEXT: 'my-menu', EXTENSION: 's', PRIORITY: '1' } })),
      context('my-menu', 'The menu', 520,
        extension('s', 'Play the menu',
          { type: 'background', inputs: sound('vm-enter-num-to-call') },
          { type: 'waitexten', fields: { SECONDS: 5 } }),
        extension('1', 'Choice 1', { type: 'playback', inputs: sound('hello-world') }, { type: 'hangup' })),
    ],
  },
};

const dialled = (steps, number) => steps[0]?.context === 'lab' && steps[0]?.extension === number;

// Did the call run these applications, in this order (with anything between)?
function ran(steps, ...apps) {
  let found = 0;
  for (const step of steps) if (step.app === apps[found]) found++;
  return found === apps.length;
}

const plays = (step) => step.app === 'playback' || step.app === 'background';

// From extension 200, did the caller hear a menu and then get a message from
// the extension for this key?
function chose(steps, key) {
  if (!dialled(steps, '200')) return false;
  const menu = steps.findIndex((s) => s.app === 'background');
  if (menu < 0) return false;
  return steps.slice(menu + 1).some((s) => s.context === steps[menu].context && s.extension === key && plays(s));
}

// In the menu on 300, did the caller land on this extension and hear something?
// Returns where in the call that happened, or -1.
function heard(steps, key) {
  if (!dialled(steps, '300')) return -1;
  const menu = steps.findIndex((s) => s.app === 'background');
  if (menu < 0) return -1;
  return steps.findIndex((s, i) => i > menu && s.context === steps[menu].context && s.extension === key && plays(s));
}

function playsMenuAgain(steps) {
  const mistake = heard(steps, 'i');
  if (mistake < 0) return false;
  const menu = steps.find((s) => s.app === 'background');
  return steps.slice(mistake + 1)
    .some((s) => s.app === 'background' && s.context === menu.context && s.extension === menu.extension);
}

// After the "If" on extension 400, did the caller hear something, either still
// in 400 (the condition was false) or somewhere else (it was true)?
function decided(steps, jumped) {
  if (!dialled(steps, '400') || !ran(steps, 'read', 'gotoif')) return false;
  const decision = steps.findIndex((s) => s.app === 'gotoif');
  const next = steps.slice(decision + 1).find(plays);
  return Boolean(next) && (next.context !== 'lab' || next.extension !== '400') === jumped;
}

export const lessons = [
  {
    id: 'hello',
    title: 'Answer and say hello',
    intro: 'A dialplan is a list of instructions for each number. Make number 100 answer and greet you.',
    steps: [
      'From Extensions, drag an Extension block into the "lab" context. It is numbered 100 and already answers and hangs up.',
      'From Audio, drag a Play block between Answer and Hang up.',
      'Choose Deploy to lab.',
      'Dial 100 from a lab phone and listen until it hangs up.',
    ],
    hint: 'Steps run from top to bottom. Answer picks up, Play plays the whole sound, then Hang up ends the call.',
    goals: [
      { text: 'Number 100 answers your call', check: (s) => dialled(s, '100') && ran(s, 'answer') },
      { text: 'You hear a sound', check: (s) => dialled(s, '100') && ran(s, 'answer', 'playback') },
      { text: 'Your Hang up block ends the call', check: (s) => dialled(s, '100') && ran(s, 'answer', 'playback', 'hangup') },
    ],
    starter,
  },
  {
    id: 'menu',
    title: 'Build a phone menu',
    intro: '"Press 1 for this, press 2 for that." Make number 200 offer two choices.',
    steps: [
      'From Context, add a second context and name it my-menu.',
      'In my-menu, add an Extension numbered s ("start"). Replace its blocks with "Play while listening for keys", then "Wait for a key".',
      'In my-menu, add extensions numbered 1 and 2. In each one, answer, play a different sound and hang up.',
      'In lab, add extension 200. After Answer, use "Go to context my-menu extension s".',
      'Deploy, dial 200 and listen without pressing anything, so you can see the menu wait.',
      'Dial 200 again and press 1, then once more and press 2.',
    ],
    hint: 'When the caller presses a key while the menu plays or waits, Asterisk jumps to the extension with that number in the same context.',
    goals: [
      { text: 'Left alone, your menu on 200 plays and then waits for a key',
        check: (s) => dialled(s, '200') && ran(s, 'background', 'waitexten') },
      { text: 'Pressing 1 gives its own message', check: (s) => chose(s, '1') },
      { text: 'Pressing 2 gives its own message', check: (s) => chose(s, '2') },
    ],
    starter,
  },
  {
    id: 'mistakes',
    title: 'Handle mistakes',
    intro: 'Callers press wrong keys, or nothing at all. The menu on number 300 just hangs up on both: fix it.',
    steps: [
      'Deploy the blocks you were given. Dial 300 and press 9, then dial again and press nothing. Notice what happens.',
      'From Extensions, add "If the caller presses a wrong key" to my-menu. It already plays a message.',
      'Replace its Hang up with "Go to context my-menu extension s", so the caller gets another try.',
      'Add "If the caller presses nothing" to my-menu.',
      'Deploy. Dial 300 and press 9. Then dial again and wait without pressing anything.',
    ],
    hint: 'Asterisk has two special extensions: "i" (invalid) runs for a key with no extension, and "t" (timeout) runs when "Wait for a key" gives up.',
    goals: [
      { text: 'A wrong key gets a message', check: (s) => heard(s, 'i') >= 0 },
      { text: 'After a wrong key, the menu plays again', check: playsMenuAgain },
      { text: 'Pressing nothing gets a message', check: (s) => heard(s, 't') >= 0 },
    ],
    starter: unfinishedMenu,
  },
  {
    id: 'decide',
    title: 'Ask and decide',
    intro: 'Make number 400 ask for a secret digit. Only 7 gets the caller in.',
    steps: [
      'From Extensions, add an extension to lab and number it 400.',
      'After Answer, add "Ask for up to 1 digits" from Control and flow. Pick the sound "Enter the number you wish to call".',
      'Below it, add "If ... go to". Change the condition to "${choice}" = "7".',
      'Below that, play "Please try again". Keep Hang up at the end.',
      'Add a context named secret, with an extension s that plays "Hello world" and hangs up.',
      'Set the "If" block to go to context secret, extension s.',
      'Deploy. Dial 400 and press 7. Then dial again and press another digit.',
    ],
    hint: '${choice} is replaced by the digit the caller pressed. If the condition is false, the call carries on with the next block.',
    goals: [
      { text: 'Number 400 asks for a digit', check: (s) => dialled(s, '400') && ran(s, 'read') },
      { text: 'The secret digit takes you somewhere else', check: (s) => decided(s, true) },
      { text: 'Any other digit is turned away', check: (s) => decided(s, false) },
    ],
    starter,
  },
];

// Follows calls and reports which goals each one meets.
export function createGoalChecker(onGoal) {
  const calls = new Map(); // call id -> steps so far
  return (lesson, event) => {
    if (event.type === 'hangup') return calls.delete(event.call);
    // "AppDial" is the phone being rung; it isn't a step of the dialplan.
    if (event.type !== 'step' || event.app.startsWith('AppDial')) return;
    const steps = calls.get(event.call) ?? [];
    calls.set(event.call, steps);
    steps.push({ context: event.context, extension: event.extension, app: event.app.toLowerCase() });
    lesson?.goals.forEach((goal, index) => {
      if (goal.check(steps)) onGoal(lesson, index);
    });
  };
}
