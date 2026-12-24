<p align="center">
  <img src="assets/images/blockly_asterisk_icon.png" alt="Blockly Asterisk logo: a phone handset beside stacked coloured blocks" width="200">
</p>

# Blockly Asterisk

**[Live demo](https://scttech.github.io/BlocklyAsterisk/)**: try the block editor in your browser. The demo builds
dialplans but can't place calls; for that, run the [phone lab](#build-a-dialplan-with-blocks).

## Why?

Dialplans can be confusing and complex.  The idea was to allow them to be created with a tool like Blockly which helps make dialplan creation more accessible.

## Try it

You can now try this in Docker using the accompanying `phone-lab`

* Install [MicroSIP](https://www.microsip.org/) 
* Create an account 
    * The server and domain should be `127.0.0.1`
    * The username is `6001`
    * The password is `learn-6001`
* The following are available:
    * `600` for an echo test
    * `601` for a "hello world"
    * `602` for a phone menu

## Build a dialplan with blocks

The lab includes a block editor.

1. In `phone-lab`, run `docker compose up -d --build`.
2. Open <http://localhost:5180>.
3. Build your dialplan and choose **Deploy to lab**.
4. Dial your extension. Lab phones start in the context named `lab`.
5. Watch: each block lights up as the call runs through it, with the steps and key presses
   listed beside your blocks.

Deploying replaces `phone-lab/dialplan/extensions.conf`. If that file was written by hand,
it is first copied to `extensions.conf.bak`. To get the starter dialplan back, run
`git restore phone-lab/dialplan/extensions.conf` and reload.

Your work is kept in the browser. **Save project** writes a copy you can share or reopen.

## Lessons

New to dialplans? Pick a lesson from the list at the top of the editor. Each one gives short
instructions and ticks off its goals when your real calls do what was asked.

1. Answer and say hello
2. Build a phone menu
3. Handle wrong keys and silence
4. Ask for a digit and decide what happens

Lessons keep their blocks apart from your own. Deploying a lesson replaces what the lab is
running, so deploy your own blocks again when you go back to them.

## Work on the editor

You need [Node.js](https://nodejs.org/) 22.15 or later. With the lab running:

```sh
cd editor
npm install
npm run dev
```

Then open <http://localhost:5181>. `npm test` runs the tests.
