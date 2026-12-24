import * as Blockly from 'blockly/core';
import * as en from 'blockly/msg/en';
import { defineBlocks } from './blocks.js';
import { example } from './example.js';
import { generate, generateWithMap } from './generator.js';
import { createLessonPanel } from './lesson-panel.js';
import { lessons } from './lessons.js';
import { followRenames } from './rename.js';
import { toolbox } from './toolbox.js';
import { createTracer } from './trace.js';
import { validate } from './validate.js';
import './style.css';

const STORAGE_KEY = 'blockly-asterisk-workspace';
const DEPLOYED_KEY = 'blockly-asterisk-deployed';
const $ = (id) => document.getElementById(id);

Blockly.setLocale(en);
defineBlocks();

const workspace = Blockly.inject('blockly', {
  toolbox,
  media: './media/',
  trashcan: true,
  zoom: { controls: true, wheel: true, startScale: 0.85 },
  move: { scrollbars: true, drag: true, wheel: false },
  grid: { spacing: 20, length: 3, colour: '#ddd', snap: true },
});

const load = (state) => Blockly.serialization.workspaces.load(state, workspace);
const state = () => Blockly.serialization.workspaces.save(workspace);

// Your own blocks and each lesson's blocks are kept apart.
const MODE_KEY = 'blockly-asterisk-mode';
let lessonId = null;
const storageKey = () => (lessonId ? `${STORAGE_KEY}:${lessonId}` : STORAGE_KEY);

function remember(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    status('This browser is not keeping your work. Use "Save project".');
  }
}

function status(message) {
  $('status').textContent = message;
}

let warned = [];
function refresh() {
  $('dialplan').textContent = generate(workspace);

  const problems = validate(workspace);
  for (const id of warned) workspace.getBlockById(id)?.setWarningText(null);
  const byBlock = Map.groupBy(problems, (p) => p.blockId);
  for (const [id, list] of byBlock) {
    workspace.getBlockById(id)?.setWarningText(list.map((p) => p.message).join('\n'));
  }
  warned = [...byBlock.keys()];

  $('problems').replaceChildren(...problems.map(({ blockId, message }) => {
    const button = document.createElement('button');
    button.textContent = message;
    button.onclick = () => workspace.centerOnBlock(blockId);
    const item = document.createElement('li');
    item.append(button);
    return item;
  }));

  remember(storageKey(), JSON.stringify(state()));
}

workspace.addChangeListener((event) => {
  followRenames(workspace, event);
  if (!event.isUiEvent && !workspace.isDragging()) refresh();
});

const starterFor = (id) => lessons.find((l) => l.id === id)?.starter ?? example;

// Loads the saved blocks for the current mode, or where that mode begins.
function restore() {
  status('');
  try {
    const saved = localStorage.getItem(storageKey());
    if (saved) load(JSON.parse(saved));
    else load(starterFor(lessonId));
  } catch (error) {
    console.error(error);
    status('Your last session could not be restored.');
    load(starterFor(lessonId));
  }
  workspace.clearUndo(); // Undo must not bring in blocks from another mode.
  // These would replace a lesson's blocks; lessons have "Start over" instead.
  $('new').hidden = $('example').hidden = Boolean(lessonId);
}

function switchTo(id) {
  remember(storageKey(), JSON.stringify(state()));
  lessonId = id;
  remember(MODE_KEY, id ?? '');
  tracer.clear();
  deployStatus('');
  restore();
}

function download(name, contents) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([contents], { type: 'text/plain' }));
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}

$('new').onclick = () => {
  if (confirm('Remove all blocks? You can undo this with Ctrl+Z.')) workspace.clear();
};
$('example').onclick = () => {
  if (confirm('Replace your blocks with the lab example?')) load(example);
};
$('open').onclick = () => $('file').click();
$('file').onchange = async () => {
  const [file] = $('file').files;
  $('file').value = '';
  if (!file) return;
  const before = state();
  try {
    load(JSON.parse(await file.text()));
    status(`Opened ${file.name}`);
  } catch (error) {
    console.error(error);
    load(before);
    status(`${file.name} is not a project saved by this editor.`);
  }
};
$('save-project').onclick = () => download('dialplan-project.json', JSON.stringify(state(), null, 2));
$('copy').onclick = async () => {
  await navigator.clipboard.writeText(generate(workspace));
  status('Dialplan copied.');
};
// Chrome and Edge ask where to save; other browsers download.
$('save-dialplan').onclick = async () => {
  const dialplan = generate(workspace);
  if (!window.showSaveFilePicker) {
    download('extensions.conf', dialplan);
    return status('Downloaded.');
  }
  try {
    const handle = await window.showSaveFilePicker({ id: 'dialplan', suggestedName: 'extensions.conf' });
    const writable = await handle.createWritable();
    await writable.write(dialplan);
    await writable.close();
    status(`Saved ${handle.name}.`);
  } catch (error) {
    if (error.name !== 'AbortError') status(`Could not save: ${error.message}`);
  }
};

// What was last deployed, so calls are matched to the blocks that are running,
// even after more editing.
let deployed = null;
try {
  deployed = JSON.parse(localStorage.getItem(DEPLOYED_KEY));
} catch {
  // Nothing remembered; match against the blocks as they are.
}

const tracer = createTracer({
  workspace,
  panel: $('trace'),
  note: $('trace-note'),
  list: $('calls'),
  current: () => {
    const now = generateWithMap(workspace);
    return { steps: (deployed ?? now).steps, changed: Boolean(deployed) && deployed.dialplan !== now.dialplan };
  },
});

// Deploy needs the lab's editor service; without it the button stays off.
function deployStatus(message, isError = false) {
  $('deploy-status').textContent = message;
  $('deploy-status').classList.toggle('error', isError);
}

let deploying = false;
async function checkLab() {
  let ready = false;
  try {
    ready = (await (await fetch('api/status')).json()).ready;
  } catch {
    // No lab behind this page.
  }
  if (!deploying) $('deploy').disabled = !ready;
  $('deploy').title = ready ? 'Save the dialplan to the lab and reload it' : 'The phone lab is not running';
}

$('deploy').onclick = async () => {
  const problems = validate(workspace).length;
  if (problems && !confirm(`There ${problems === 1 ? 'is 1 problem' : `are ${problems} problems`}. Deploy anyway?`)) return;
  deploying = true;
  $('deploy').disabled = true;
  deployStatus('Deploying…');
  try {
    const sending = generateWithMap(workspace);
    const response = await fetch('api/deploy', {
      method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: sending.dialplan,
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    deployed = sending;
    tracer.clear();
    try {
      localStorage.setItem(DEPLOYED_KEY, JSON.stringify(deployed));
    } catch {
      // Tracing still works until the page is reloaded.
    }
    const kept = result.backedUp ? ' Your earlier file is kept as extensions.conf.bak.' : '';
    if (result.warnings.length) deployStatus(`${result.warnings.join('\n')}${kept}`, true);
    else deployStatus(`Deployed at ${new Date().toLocaleTimeString()}. Ready to call.${kept}`);
  } catch (error) {
    deployStatus(`Deploy failed: ${error.message}`, true);
  }
  deploying = false;
  checkLab();
};

const panel = createLessonPanel({
  onSelect: switchTo,
  onStartOver: () => {
    tracer.clear();
    load(starterFor(lessonId));
    workspace.clearUndo();
  },
});

function start() {
  let mode = '';
  try {
    mode = localStorage.getItem(MODE_KEY) ?? '';
  } catch {
    // Begin with your own blocks.
  }
  lessonId = lessons.some((l) => l.id === mode) ? mode : null;
  restore();
  panel.show(lessonId);
}

start();

// The hosted demo ("npm run build:demo") has no phone lab to talk to.
if (import.meta.env.MODE === 'demo') {
  for (const element of document.querySelectorAll('.demo-only')) element.hidden = false;
  for (const element of document.querySelectorAll('.lab-only')) element.hidden = true;
} else {
  checkLab();
  setInterval(checkLab, 5000);
  new EventSource('api/trace').onmessage = (message) => {
    const event = JSON.parse(message.data);
    tracer.handle(event);
    panel.handle(event);
  };
}
