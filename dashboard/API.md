# Display API, version 1

For the phone app and anything else you pair. See the README for turning it on.

Everything is JSON. Send `Authorization: Bearer <key>` with every request except pairing. Problems come back as `{ "error": "a sentence you can show" }` with one of these codes:

| Code | Meaning |
|---|---|
| 400 | Something in the request is wrong. Nothing was changed |
| 401 | This phone isn't paired, or was removed. Forget the key and pair again |
| 403 | The pairing code was wrong, used or too old |
| 404, 413, 415 | No such address or timer, too much data, not JSON |
| 409 | There are too many timers, or one would run for over 24 hours |
| 502 | Home Assistant, the place search or the device itself didn't do it |
| 503 | The screen can't be pictured right now |

Tailscale itself answers with 502 and no JSON when the dashboard isn't running.

## Pairing

The code on the display holds a link:

```
vectorsigma://pair?url=https%3A%2F%2Fyour-display.your-network.ts.net&code=...
```

Send the code to that address. It works once, for five minutes.

```
POST /v1/pair
{ "code": "...", "name": "Chris's iPhone" }

201
{ "id": "...", "key": "...", "name": "Kitchen" }
```

`name` in the answer is the display's name. Keep `key` in the Keychain. It's shown only this once, and the display stores just a hash of it.

`DELETE /v1/pair` unpairs the phone that asks.

## State

`GET /v1/state` answers with everything:

```json
{
  "device": { "name": "Kitchen", "version": "0.1.0", "api": 1 },
  "settings": {
    "name": "Kitchen",
    "brightness": 80,
    "dimAtNight": true,
    "volume": 50,
    "place": { "name": "Boulder, Colorado", "latitude": 40.01, "longitude": -105.27 },
    "units": "fahrenheit",
    "pipeline": null,
    "lights": null,
    "homeUrl": "http://homeassistant.local:8123",
    "hasToken": true
  },
  "home": {
    "status": { "state": "connected" },
    "lights": [
      { "id": "light.kitchen", "name": "Kitchen", "on": true, "brightness": 80, "dimmable": true, "available": true }
    ]
  },
  "weather": { "state": "ready", "temperature": 43.6, "code": 2 },
  "system": {
    "simulated": ["backlight", "volume", "micMuted", "screenOn", "bluetooth", "wifi", "temperature", "battery", "updates", "installUpdates", "reboot", "shutDown"],
    "micMuted": false,
    "screenOn": true,
    "bluetooth": false,
    "wifi": { "network": "Home", "signal": 80 },
    "temperature": 41,
    "battery": { "percent": 82, "charging": true },
    "storage": { "free": 90, "total": 128 },
    "updates": 2
  },
  "timers": [
    { "id": "...", "label": "pasta", "length": 540, "state": "running", "endsAt": 1798592400000, "left": null }
  ]
}
```

- `home.status.state` is `demo`, `connecting`, `connected`, or `error` with a `message`.
- A light can also have a `color`, as CSS.
- `weather.state` is `no-place`, `loading`, `ready` or `error`. Only `ready` has the other two. `code` is a WMO weather code.
- `system.simulated` lists the controls that only pretend on this device. Mark them in the app: their readings are made up.
- `system.temperature` is in Celsius, `storage` in gigabytes, and `wifi.signal` from 0 to 100. Any reading is null when the device can't say.

- `timers` are described under Timers, below.

`GET /v1/events` is a WebSocket. It sends the same object when you connect, and again whenever something changes. It ignores what you send. Close code 4001 means the phone was removed.

## Settings

`PATCH /v1/settings` changes the fields you send and answers with the new state. If any field is wrong, none are changed.

| Field | Value |
|---|---|
| `name` | Up to 40 letters |
| `brightness` | 10 to 100 |
| `dimAtNight` | Takes brightness down to two fifths from sunset to sunrise |
| `volume` | 0 to 100, for spoken answers and timers. Timers never ring below 30 |
| `place` | One from `/v1/places`, or null |
| `units` | `fahrenheit` or `celsius` |
| `pipeline` | An id from `/v1/pipelines`, or null for Home Assistant's preferred one |
| `lights` | Ids of the lights to show, or null for all |
| `token` | A Home Assistant access token. An empty one forgets it. It can never be read back |
| `homeUrl` | Home Assistant's address. It needs a `token` with it, so a phone can't have the saved one sent somewhere else |

## System

`PATCH /v1/system` changes the fields you send and answers with the new state.

| Field | Value |
|---|---|
| `micMuted` | True stops the dashboard listening, even while it's simulated. It survives a restart |
| `screenOn` | False turns the screen off. A touch on the display wakes it |
| `bluetooth` | On or off |

These answer with 202 and `{ "simulated": true }` when nothing will really happen:

| Request | What it does |
|---|---|
| `POST /v1/system/reboot` | Restarts the whole device |
| `POST /v1/system/shutdown` | Turns it off. Someone has to press its power button to bring it back, so ask first |
| `POST /v1/system/updates` | Installs waiting updates |

Brightness and volume stay under Settings. They work the same once the real ones are in.

## Timers

They run on the display. Work out the countdown from `endsAt`: nothing is sent each second.

| Field | Value |
|---|---|
| `label` | What it's for, or null |
| `length` | Seconds it runs in all, with any time added |
| `state` | `running`, `paused` or `done`. One that's done stays until someone stops it |
| `endsAt` | When it ends or ended, in milliseconds since 1970. Null while paused |
| `left` | Seconds left while paused, and otherwise null |

| Request | What it does |
|---|---|
| `POST /v1/timers` with `{ "seconds": 540, "label": "pasta" }` | Starts one, for 1 to 86400 seconds. The label can be left out. Answers 201 |
| `PATCH /v1/timers/<id>` with `{ "add": 60 }` | Adds time. One that's done starts again with it |
| `PATCH /v1/timers/<id>` with `{ "paused": true }` | Pauses it, or carries on with false |
| `DELETE /v1/timers/<id>` | Cancels it, or stops it ringing |

All of them answer with the new state. There can be 12 at once.

## The rest

| Request | What it does |
|---|---|
| `GET /v1/places?q=boulder` | Finds places for the weather |
| `GET /v1/pipelines` | Lists Home Assistant's voice assistants, as `id` and `name` |
| `GET /v1/screen` | A JPEG of the screen, up to 1200 pixels wide |
| `POST /v1/home` | Goes back to the home screen |
| `POST /v1/restart` | Restarts the dashboard. Expect the connection to drop for a few seconds |
