import * as Blockly from 'blockly/core';

// A dropdown listing the contexts, or the extensions of a context, that exist in
// the workspace. It keeps a value whose target doesn't exist (yet), so projects
// load in any order; validate.js warns about targets that are really missing.
export class FieldReference extends Blockly.FieldDropdown {
  constructor(kind) {
    super(function () {
      return choices(this, kind);
    });
    this.setValue(kind === 'context' ? 'lab' : 's');
  }

  static fromJson(options) {
    return new FieldReference(options.kind);
  }

  doClassValidation_(value) {
    return typeof value === 'string' ? value : null;
  }

  doValueUpdate_(value) {
    this.value_ = value;
    this.getOptions(false); // Make sure the new value is one of the options.
    super.doValueUpdate_(value);
  }
}

function choices(field, kind) {
  const block = field.getSourceBlock?.();
  let workspace = block?.workspace;
  if (workspace?.isFlyout) workspace = workspace.targetWorkspace;

  const names = new Set();
  for (const context of workspace?.getBlocksByType('context') ?? []) {
    if (kind === 'context') {
      names.add(context.getFieldValue('NAME'));
    } else if (context.getFieldValue('NAME') === block.getFieldValue('CONTEXT')) {
      for (const extension of extensionsOf(context)) names.add(extensionNumber(extension));
    }
  }
  const current = field.getValue?.();
  if (current) names.add(current);
  if (!names.size) names.add(kind === 'context' ? 'lab' : 's');
  return [...names].map((name) => [name, name]);
}

export function extensionsOf(context) {
  const list = [];
  for (let b = context.getInputTargetBlock('EXTENSIONS'); b; b = b.getNextBlock()) list.push(b);
  return list;
}

export function extensionNumber(block) {
  if (block.type === 'extensiontimeout') return 't';
  if (block.type === 'extensioninvalid') return 'i';
  return block.getFieldValue('NUMBER');
}

Blockly.fieldRegistry.register('field_reference', FieldReference);
