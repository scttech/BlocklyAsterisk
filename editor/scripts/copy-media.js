// Blockly's icons and sounds are served from this app, so it works offline.
import { cpSync } from 'node:fs';

cpSync(new URL('../node_modules/blockly/media', import.meta.url),
  new URL('../public/media', import.meta.url), { recursive: true });
