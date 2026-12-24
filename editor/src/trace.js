// Lights up blocks as calls run through the dialplan.
const STEP_TIME = 600; // Many steps finish instantly; show each long enough to see.

export function createTracer({ workspace, panel, note, list, current }) {
  const calls = new Map(); // call id -> { queue, block, busy }

  const svg = (id) => workspace.getBlockById(id)?.getSvgRoot();

  function log(text) {
    const item = document.createElement('li');
    item.textContent = text;
    list.append(item);
    while (list.children.length > 50) list.firstChild.remove();
    item.scrollIntoView({ block: 'nearest' });
  }

  function leave(call) {
    if (!call.block) return;
    svg(call.block)?.classList.replace('running', 'visited');
    call.block = null;
  }

  // Returns how long to stay on this event before showing the next.
  function show(call, event) {
    if (event.type === 'hangup') {
      leave(call);
      log(`${event.phone ?? 'Call'} hung up`);
      calls.delete(event.call);
      return 0;
    }
    if (event.type === 'key') {
      log(`${event.phone ?? 'Caller'} pressed ${event.key}`);
      return 0;
    }
    leave(call);
    const { steps, changed } = current();
    const where = `${event.context}, ${event.extension}, step ${event.priority}`;
    const step = steps[`${event.context},${event.extension},${event.priority}`];
    log(`${event.phone ?? 'Call'}: ${event.app} (${where})`);
    // A different application here means the lab is running some other dialplan.
    if (!step || step.app.toLowerCase() !== event.app.toLowerCase()) {
      note.textContent = 'This step doesn\'t match your blocks. Deploy to trace them.';
      return STEP_TIME;
    }
    note.textContent = changed ? 'You have changed blocks since deploying. The lab is still running the old ones.' : '';
    const element = svg(step.id);
    if (element) {
      element.classList.remove('visited');
      element.classList.add('running');
      call.block = step.id;
    }
    return STEP_TIME;
  }

  function play(call) {
    const event = call.queue.shift();
    call.busy = Boolean(event);
    if (event) setTimeout(() => play(call), show(call, event));
  }

  function clear() {
    for (const block of workspace.getAllBlocks(false)) block.getSvgRoot()?.classList.remove('running', 'visited');
    list.replaceChildren();
    note.textContent = '';
    panel.hidden = true;
  }

  return {
    clear,
    handle(event) {
      // "AppDial" is the phone being rung by Dial; it isn't a step of the dialplan.
      if (event.type === 'ready' || event.app?.startsWith('AppDial')) return;
      let call = calls.get(event.call);
      if (!call) {
        if (event.type !== 'step') return;
        if (!calls.size) clear(); // Start a fresh trail.
        call = { queue: [], block: null, busy: false };
        calls.set(event.call, call);
        panel.hidden = false;
      }
      call.queue.push(event);
      if (!call.busy) play(call);
    },
  };
}
