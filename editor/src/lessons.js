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
