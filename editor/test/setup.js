// Under Node, "blockly/core" only has a default export. Use the same ES module
// build as the browser, so the tests import Blockly the way the app does.
import { registerHooks } from 'node:module';

const browserBuild = new URL('../node_modules/blockly/blockly.mjs', import.meta.url).href;

registerHooks({
  resolve: (specifier, context, next) => (specifier === 'blockly/core'
    ? { url: browserBuild, shortCircuit: true }
    : next(specifier, context)),
});
