# Vector Sigma dashboard

The home screen for the display: the time, the weather, your lights, and a microphone that talks to Home Assistant. It's an Electron app, so the same code runs on a Mac now and on the Pixelbook (with Linux) later.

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

A view nobody touches for two minutes goes back home.

The first time you tap the microphone, macOS asks for permission. While you run it from a terminal, macOS may list that terminal instead of this app, under System Settings, Privacy & Security, Microphone.

## Lights that are only in Google Home

Google's Home APIs work on Android and iOS only, so this app can't reach Google Home directly. It uses the lights in Home Assistant. For any that are missing, add the bulb's brand to Home Assistant, or share the light to it if it uses Matter. They keep working in Google Home too.

## How it fits together

```
src/main             The app itself: window, settings, weather, Home Assistant, voice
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

`src/main/homeAssistant.ts` is the only file that knows how Home Assistant works. `src/main/demo.ts` stands in for it until you connect.

**To add a view,** write a component in `views/` and add it to the `views` list in `App.tsx`. Start it with a `<header>` holding an `<h1>`, like the others. Swiping, the dots and the return home come with it.

## Not here yet

- **Widgets on the home screen.** The right side is open for them.
- **Wake word.** You tap to talk for now. On the Pixelbook, Home Assistant's [Linux Voice Assistant](https://github.com/OHF-Voice/linux-voice-assistant) can listen in the background.
- **Spotify, sent web pages and Google Cast.** These will open over the home screen and return to it.
- **Saving the token on a Linux kiosk.** That needs a keyring service, which a bare install doesn't have.
- **An on-screen keyboard.** The finished display has no keys, so set it up with a USB one until then.
