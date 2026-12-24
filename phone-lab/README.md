# Phone lab

A small Asterisk phone system that runs on your own computer, so you can write a
dialplan and then call it. It costs nothing to use: no phone line, SIP provider or
account is needed.

## What you need

| What | Free software to use |
| --- | --- |
| Containers | Docker Engine, Podman or Rancher Desktop. Docker Desktop is also free for personal use, education and small businesses (under 250 employees **and** under US$10 million revenue); larger organisations must pay for it. |
| Phone on your computer | [MicroSIP](https://www.microsip.org/) (Windows) or [Linphone](https://www.linphone.org/) (Windows, macOS, Linux) |
| Phone on your mobile (optional) | Linphone (Android, iOS) |

The lab has been tested with Docker Desktop on Windows.

## Start it

From this folder:

```sh
docker compose up -d --build
```

This also starts the block editor at <http://localhost:5180>. Only this computer can open it.

## Set up a phone

Add a SIP account with these settings:

| Setting | Value |
| --- | --- |
| Server / domain | `127.0.0.1` |
| Username | `6001` |
| Password | `learn-6001` |
| Transport | UDP (try TCP if calls behave oddly) |
| Media encryption | None |

The second phone is `6002` with password `learn-6002`.

## Numbers to call

| Dial | What happens |
| --- | --- |
| `600` | Echo test: you hear yourself |
| `601` | "Hello world" |
| `602` | A phone menu: press 1 or 2, press something else, or wait |
| `6001`, `6002` | Ring the other phone |

## Change the dialplan

The easy way is the [block editor](http://localhost:5180): build, choose **Deploy to lab**, and call.
The blocks light up as your call runs through them.

To edit by hand instead, change [dialplan/extensions.conf](dialplan/extensions.conf), then apply it:

```sh
docker compose exec asterisk asterisk -rx "dialplan reload"
```

Deploying from the editor replaces this file. A hand-written one is first copied to
`extensions.conf.bak`.

## Watch what happens during a call

```sh
docker compose logs -f
```

Each step of the dialplan is printed as it runs. Typos in the dialplan show up here
after a reload. A message about "no local system nameservers" at startup is harmless.

## Add a mobile phone

1. Find your computer's address on your Wi-Fi (`ipconfig` on Windows, `ip addr` on
   Linux, `ipconfig getifaddr en0` on macOS). It usually looks like `192.168.x.x`.
2. Copy `.env.example` to `.env`, set `LAB_IP` to that address and choose your own
   two passwords.
3. Run `docker compose up -d`.
4. Use that address as the server on **every** phone, including the one on your computer.
5. If the mobile can't connect, allow Docker through your computer's firewall for
   private networks.

**Keep the lab on your home network.** Never forward these ports from your router:
phone systems exposed to the internet are attacked to run up call charges.

## Test that it works

With the lab running, and [Node.js](https://nodejs.org/) 18 or later installed:

```sh
node test/smoke.mjs
```

This registers two pretend phones, calls the test numbers and checks that audio
arrives. It does not press keys in the menu. Close your softphones first, because it
signs in as 6001 and 6002.

## Stop it

```sh
docker compose down
```
