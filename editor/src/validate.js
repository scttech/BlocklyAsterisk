import { extensionNumber, extensionsOf } from './fields.js';

// Returns [{ blockId, message }] for mistakes Asterisk would only reveal mid-call.
export function validate(workspace) {
  const problems = [];
  const report = (block, message) => problems.push({ blockId: block.id, message });
  const contexts = workspace.getBlocksByType('context').filter((b) => b.isEnabled());
  const known = new Map(); // context name -> set of extension numbers

  for (const context of contexts) {
    const name = context.getFieldValue('NAME');
    if (known.has(name)) report(context, `There is more than one context called "${name}".`);
    if (name === 'general' || name === 'globals') report(context, `"${name}" is reserved by Asterisk.`);
    const numbers = known.get(name) ?? new Set();
    known.set(name, numbers);
    for (const extension of extensionsOf(context).filter((b) => b.isEnabled())) {
      const number = extensionNumber(extension);
      if (numbers.has(number)) report(extension, `Extension ${number} appears twice in "${name}".`);
      numbers.add(number);
    }
  }
  if (contexts.length && !known.has('lab')) {
    report(contexts[0], 'No context is called "lab", so the lab phones can\'t reach any of this.');
  }

  for (const block of workspace.getAllBlocks(false).filter((b) => b.isEnabled())) {
    if (block.getRootBlock().type !== 'context') {
      if (block === block.getRootBlock()) report(block, 'These blocks are not inside a context, so they are left out.');
      continue;
    }
    if (block.type === 'goto' || block.type === 'gotoif') {
      const context = block.getFieldValue('CONTEXT');
      const extension = block.getFieldValue('EXTENSION');
      if (!known.has(context)) report(block, `There is no context called "${context}".`);
      else if (!known.get(context).has(extension)) report(block, `"${context}" has no extension ${extension}.`);
    }
    if ((block.type === 'playback' || block.type === 'background') && !block.getInputTargetBlock('FILES')) {
      report(block, 'Add a sound block to play.');
    }
  }
  return problems;
}
