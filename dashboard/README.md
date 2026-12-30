# Vector Sigma dashboard

The home screen for the display: the time, the weather, your lights, timers, and a microphone that talks to Home Assistant. It's an Electron app, so the same code runs on a Mac now and on the Pixelbook (with Linux) later.

## Run it

You need [Node.js](https://nodejs.org) 22.12 or newer.

```sh
cd dashboard
npm install
npm run dev
```

`npm install` also downloads Electron itself. If you ever see `Error: Electron uninstall`, that download didn't finish: run `npx install-electron` and try again.

It opens in a window with the Pixelbook's shape and pretend lights, so there's something to try right away.

| Command | What it does |
|---|---|
| `npm run dev` | Runs it, and updates the screen as you edit |
| `npm start` | Builds it and runs the built app |
| `npm run kiosk` | Fills the screen, as on the finished display. Quit with Cmd+Q |
| `npm test` | Tests it against a pretend Home Assistant |
| `npm run typecheck` | Checks the types |

## Set it up

Open Settings with the sliders button at the top right.

1. **Weather:** search for your town. The forecast comes from [Open-Meteo](https://open-meteo.com), which needs no account for non-commercial use.
2. **Home Assistant:** enter its address, such as `http://homeassistant.local:8123`. In Home Assistant, open your profile, then Security, and create a long-lived access token. Paste it in and press Connect.
3. **Voice:** pick which assistant answers. These are the ones under Voice assistants in Home Assistant. To talk to Hermes, make an assistant there that uses it as the conversation agent.
4. **Lights:** choose which ones to show.

macOS may ask whether the app can find devices on your local network. Allow it, or it can't reach Home Assistant.

The token is encrypted with the Mac's keychain, stays out of this repo, and is never sent to the page that draws the screen.

## Use it

Home shows the time and weather. The ridge along the bottom is the next 24 hours of temperatures.

- **Get to a view:** swipe left, as you would between photos. The clock folds into a strip on the left, and stays there while you swipe between views. Swipe back until the clock fills the screen again, or tap it to go straight home.
- **On a Mac:** drag with the mouse, swipe sideways with two fingers on the trackpad, press the left and right arrow keys, or click the dots. Escape goes home.
- **Lights:** tap one to switch it. Slide up or down on it to dim. More than ten get another view.
- **Weather:** tap the weather to jump to the six-day forecast.
- **Voice:** tap the microphone and talk. It stops when you do, or tap again to finish. The screen goes back to where it was afterwards.
- **Typing:** press `/` on a keyboard and type what you'd say. It works before Home Assistant is set up, so it's also the way to try the display's own commands.
- **Timers:** say how long, or swipe to Timers and tap one. The next to end shows on every view.

### What the display does itself

These never leave the display. Anything else you say goes to your assistant in Home Assistant.

| Say something like | What happens |
|---|---|
| "Set a timer for ten minutes", "Set a pasta timer for nine minutes" | Starts one, up to 24 hours |
| "How much time is left?", "Add five minutes", "Pause the pasta timer", "Cancel all timers" | Changes them. If it isn't clear which, it asks |
| "Turn it down", "Volume 40", "Mute", "Unmute" | Changes how loud it is |
| "Dim the screen", "Brightness 60" | Changes the screen |
| "Go home", "Show the weather", "Show the lights", "Show my timers" | Opens a view |
| "Go to sleep", "Wake up", "Mute the microphone" | Works the switches |
| "Stop", "Never mind" | Stops a timer ringing, or closes the conversation |

Only whole sentences count, so "turn down the TV" still goes to the house. The list is in `src/main/commands.ts`.

When a timer ends, the whole screen lights up and it rings for ten minutes, or until you stop it. It wakes the screen, and never rings quieter than 30% volume. After ten minutes it goes quiet but stays on screen. Timers don't need Home Assistant or the network once they're set, and they survive a restart. On a Mac, an open timer keeps it from dozing off, but closing the lid still puts it to sleep.

A view nobody touches for two minutes goes back home.

The first time you tap the microphone, macOS asks for permission. While you run it from a terminal, macOS may list that terminal instead of this app, under System Settings, Privacy & Security, Microphone.

## Control it from a phone

The display has a small API for the phone app, and for anything else you trust, such as Hermes. It's off until you turn it on.

1. In Settings, under Phone app, tick **Let paired phones control this display**.
2. On this computer, run `tailscale serve --bg 8770`. It keeps working after a restart. The first time, Tailscale may ask you to turn on HTTPS for your network. If the command isn't found on a Mac, use the one that Settings shows.
3. Press **Check again**, then **Pair a phone**, and scan the code.

The API listens on this computer only, and Tailscale forwards to it, so nothing is open on your home network. Use `tailscale serve`, never `tailscale funnel`, which would put it on the public internet.

[API.md](API.md) says how to talk to it. To stop forwarding, run `tailscale serve --bg 8770 off`.

## Lights that are only in Google Home

Google's Home APIs work on Android and iOS only, so this app can't reach Google Home directly. It uses the lights in Home Assistant. For any that are missing, add the bulb's brand to Home Assistant, or share the light to it if it uses Matter. They keep working in Google Home too.

## How it fits together

```
src/main             The app itself: window, settings, weather, Home Assistant, voice, timers
src/preload          The short list of things the screen may ask for
src/renderer/src     The screen, in React
  App.tsx            Puts it together, and lists the views
  deck.ts            Swiping, and folding the clock
  Clock.tsx          The time and weather, on home and in the strip
  Backdrop.tsx       The sky, and the ridge of temperatures
  views/             One file for each view
src/shared           Types that both sides use
test                 Tests, and the pretend Home Assistant they run against
```

`src/main/system.ts` is the device itself: backlight, volume, power and so on. `src/main/remote.ts` is the API for phones, and `src/main/patch.ts` checks what they send. A conversation takes three steps, in `src/main/conversation.ts`: turn speech into text, see whether it's one of the display's own commands (`commands.ts` understands it, `display.ts` does it), and otherwise ask Home Assistant. The first step is behind a small interface called `Hearing`, so a recognizer on the device could replace Home Assistant's later. `src/main/timers.ts` keeps the timers.

`src/main/homeAssistant.ts` and `src/main/voice.ts` are the only files that know how Home Assistant works. `src/main/demo.ts` stands in for it until you connect.

**To add a view,** write a component in `views/` and add it to the `views` list in `App.tsx`. Start it with a `<header>` holding an `<h1>`, like the others. Swiping, the dots and the return home come with it.

## System controls

The API covers the backlight, volume, microphone mute, screen, Bluetooth, Wi-Fi, temperature, battery, storage, updates, reboot and shutdown. Until they've been tried on the Pixelbook, all but storage are pretend:

- Readings are made up, and Bluetooth, updates, reboot and shutdown do nothing but remember or log it.
- Brightness shades the picture, volume covers spoken answers and timers, and turning the screen off paints it black. A touch wakes it.
- Muting is safe to rely on in the dashboard, which won't listen while muted. Other programs still could.

The API lists the pretend ones under `system.simulated`, so the phone app can say so.

**To make one real,** add its function to `linux` in `src/main/system.ts`. It comes off the pretend list by itself, and nothing else has to change. Use `execFile` with fixed arguments, never a shell command built from what a phone sent.

| Function | Where to start |
|---|---|
| `setBacklight` | `brightnessctl set 40%` |
| `setVolume`, `setMicMuted` | `wpctl set-volume @DEFAULT_AUDIO_SINK@ 40%`, `wpctl set-mute @DEFAULT_AUDIO_SOURCE@ 1` |
| `setScreenOn` | Depends on the desktop: `wlopm`, `wlr-randr` or similar |
| `setBluetooth` | `bluetoothctl power on` |
| `readWifi` | `nmcli -t -f ACTIVE,SSID,SIGNAL device wifi` |
| `readTemperature`, `readBattery` | `/sys/class/thermal`, `/sys/class/power_supply` |
| `reboot`, `shutDown` | `systemctl reboot`, `systemctl poweroff` |
| `readUpdates`, `installUpdates` | The distribution's package manager. Installing needs admin rights |

None of these have been tried on the Pixelbook yet.

## Not here yet

- **More widgets on the home screen.** Timers are the first, on the right side.
- **Wake word.** You tap to talk for now. The dashboard will listen for it itself.
- **Real system controls.** See above.
- **Spotify, sent web pages and Google Cast.** These will open over the home screen and return to it.
- **Saving the token on a Linux kiosk.** That needs a keyring service, which a bare install doesn't have.
- **An on-screen keyboard.** The finished display has no keys, so set it up with a USB one until then.
