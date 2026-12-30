# Vector Sigma for iPhone

Controls the display from anywhere on your Tailscale network. It talks to the dashboard's API, which [API.md](../dashboard/API.md) describes.

## Run it

1. Open `vectorprime-go-ios.xcodeproj` in Xcode 27.
2. Click the project, then the target, then Signing & Capabilities. Pick your team, and give the app a bundle identifier of your own.
3. Pick your iPhone or a simulator, and press Run.

No display yet? Tap **Look around first** for a sample one.

## Pair it

Turn on phone control in the dashboard first. Its [README](../dashboard/README.md) says how.

- **iPhone:** turn on Tailscale, then scan the code on the display. The Camera app works too.
- **Simulator, on the Mac that runs the dashboard:** it has no camera and doesn't need Tailscale. Copy the link under the code, then tap **Paste a pairing link**. If pasting from the Mac doesn't work, run `xcrun simctl openurl booted "<the link>"`.

The app keeps its key in the Keychain, on that phone only.

## How it fits together

```
Info.plist               The pairing link type, and why it needs the camera
vectorprime-go-ios/
  MyApp.swift            Starts the app, and opens pairing links
  ContentView.swift      Welcome or home, and listening while the app is open
  Display/               The API, pairing, and the display's state
  Stage/                 The 3D device and the doodles around it
  Screens/               One file for each screen
  Style/                 Colors, type, and the shared controls
  Display.usdz           The device, made from the enclosure design
  SampleScreen.jpg       What its screen shows until there's a real picture
```

- **Changes show at once.** `DisplayStore` puts changes that are still on their way on top of what the display last said, and sends them one at a time.
- **Adding a control** takes a line in `Change.swift` and a button that sends it.
- **Pretend controls** come from the display's `system.simulated` list. When one becomes real on the display, its tag goes away here by itself.
- **Timers** run on the display, and this app counts down from the time they end. `TimerAction` holds what can be asked. The app can't tell you about a timer while it's closed.
- **The 3D model** has a part called `Screen`, which the app covers with the live picture. Keep that name if you replace the model.
