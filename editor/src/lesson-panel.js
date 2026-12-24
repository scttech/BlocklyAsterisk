import { createGoalChecker, lessons } from './lessons.js';

const PROGRESS_KEY = 'blockly-asterisk-progress';
const $ = (id) => document.getElementById(id);

function element(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

// The lesson picker and instructions. "onSelect" is called with a lesson id, or
// null for the learner's own blocks.
export function createLessonPanel({ onSelect, onStartOver }) {
  let progress = {}; // lesson id -> indexes of the goals met
  try {
    progress = JSON.parse(localStorage.getItem(PROGRESS_KEY)) ?? {};
  } catch {
    // Start again if nothing readable was stored.
  }
  let lesson = null;

  const done = (l) => l.goals.every((_, i) => progress[l.id]?.includes(i));
  const save = () => {
    try {
      localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress));
    } catch {
      // Progress then lasts until the page is closed.
    }
  };

  function render() {
    $('mode').replaceChildren(new Option('My blocks', ''), ...lessons.map((l, i) =>
      new Option(`${done(l) ? '✓ ' : ''}Lesson ${i + 1}: ${l.title}`, l.id)));
    $('mode').value = lesson?.id ?? '';
    $('lesson').hidden = !lesson;
    if (!lesson) return;

    $('lesson-title').textContent = lesson.title;
    $('lesson-intro').textContent = lesson.intro;
    $('lesson-steps').replaceChildren(...lesson.steps.map((s) => element('li', s)));
    $('lesson-hint').textContent = lesson.hint;
    $('lesson-goals').replaceChildren(...lesson.goals.map((goal, i) => {
      const met = progress[lesson.id]?.includes(i);
      const item = element('li', `${met ? '✅' : '⬜'} ${goal.text}`);
      item.className = met ? 'met' : '';
      return item;
    }));
    const next = lessons[lessons.indexOf(lesson) + 1];
    $('lesson-done').textContent = done(lesson)
      ? `Lesson complete!${next ? '' : ' You have finished all the lessons.'}` : '';
    $('next-lesson').hidden = !done(lesson) || !next;
  }

  function select(id) {
    lesson = lessons.find((l) => l.id === id) ?? null;
    $('lesson-instructions').open = true;
    render();
    onSelect(lesson?.id ?? null);
  }

  const check = createGoalChecker((l, index) => {
    if (progress[l.id]?.includes(index)) return;
    (progress[l.id] ??= []).push(index);
    save();
    render();
  });

  $('mode').onchange = () => select($('mode').value);
  $('next-lesson').onclick = () => select(lessons[lessons.indexOf(lesson) + 1].id);
  $('start-over').onclick = () => {
    if (!confirm('Clear this lesson\'s blocks and ticks, and start it again?')) return;
    delete progress[lesson.id];
    save();
    render();
    onStartOver();
  };

  render();
  return {
    handle: (event) => check(lesson, event),
    // Shows the lesson that was open last time, without reloading its blocks.
    show(id) {
      lesson = lessons.find((l) => l.id === id) ?? null;
      render();
    },
  };
}
