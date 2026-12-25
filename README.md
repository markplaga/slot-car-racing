# Deslot

A 3D slot car racing game that runs in the browser.

![Sunday Loft](docs/shot-loft.jpg)

- **Five tracks:** Hearthside, Overpass Eight, The Bowl, Serpentine, Grand Prix
- **Four rooms:** Christmas Eve, Sunday Loft, The Workshop, Midnight Arcade. Any track fits any room.
- **Three events:** race, time attack with a ghost car, five-round season
- **Three triggers:** this device (keyboard, mouse, touch, gamepad), another phone or tablet, or your hand on camera

## Controls

| | |
|---|---|
| Throttle | Hold Space, W or Up. Add Shift for half power. On touch, hold the red trigger and slide up. |
| Camera | C, or the camera button. Drag to orbit, scroll or pinch to zoom. |
| Pause | P or Esc |

**Second device:** Controller, Another device, then scan the QR code. The first device drives your car; up to three more take rival lanes. Devices connect directly over WebRTC, using the public PeerJS service to find each other.

**Hand camera:** squeeze a fist, pinch, or raise your hand. Tracking runs on the device; no video leaves it.

## Physics

`js/physics.js` runs at 600 steps a second in real units: a 12 V can motor with back-EMF, a rear tyre friction circle, magnet downforce, and a body that swings about the guide pin. Cars leave the slot by spinning, being thrown sideways, or flying off a crest.

## Run it locally

ES modules need a web server: `python3 -m http.server`, then open http://localhost:8000. There is no build step.

See [CREDITS.md](CREDITS.md) for models and libraries.
