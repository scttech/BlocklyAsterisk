import * as Blockly from 'blockly/core';
import { extensionNumber, extensionsOf } from './fields.js';

// When a context or extension is renamed, update the blocks that go to it.
export function followRenames(workspace, event) {
  if (event.type !== Blockly.Events.BLOCK_CHANGE || event.element !== 'field' || !event.recordUndo) return;
  const block = workspace.getBlockById(event.blockId);
  const renamingContext = block?.type === 'context' && event.name === 'NAME';
  const renamingExtension = block?.type === 'extension' && event.name === 'NUMBER';
  if (!renamingContext && !renamingExtension) return;

  const contexts = workspace.getBlocksByType('context');
  const contextName = renamingExtension ? block.getSurroundParent()?.getFieldValue('NAME') : null;
  // If the old name is still in use elsewhere, the references still make sense.
  const stillUsed = contexts.some((c) => renamingContext
    ? c.getFieldValue('NAME') === event.oldValue
    : c.getFieldValue('NAME') === contextName &&
      extensionsOf(c).some((e) => extensionNumber(e) === event.oldValue));
  if (stillUsed) return;

  const previousGroup = Blockly.Events.getGroup();
  Blockly.Events.setGroup(event.group || true); // Undo the rename in one step.
  for (const jump of [...workspace.getBlocksByType('goto'), ...workspace.getBlocksByType('gotoif')]) {
    if (renamingContext && jump.getFieldValue('CONTEXT') === event.oldValue) {
      jump.setFieldValue(event.newValue, 'CONTEXT');
    } else if (renamingExtension && jump.getFieldValue('CONTEXT') === contextName &&
        jump.getFieldValue('EXTENSION') === event.oldValue) {
      jump.setFieldValue(event.newValue, 'EXTENSION');
    }
  }
  Blockly.Events.setGroup(previousGroup);
}
