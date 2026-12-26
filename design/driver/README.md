# Driver app artwork

Theme: night drive. Charcoal and taxi yellow. The logo keeps its own colours on the splash.

| File | Purpose |
|---|---|
| `splash.py` | Splash animation: headlights drive along the logo's road and light it up |
| `sound.py` | Splash sound. The bells ring when the road is complete |
| `vehicles.png` | The cab, bike and auto of the app, delivered by Ankit |
| `vehicles.py` | Splits them into body and wheels, so the app can make them drive |
| `cab-outline.png` | Shape of the white cab for `vehicles.py` |
| `parcel.mjs` | Makes the delivery bike from the bike taxi: parcel box and "DELIVERY" on the tank. Needs Node and Chrome |
| `home.mjs` | Draws the delivery rider, bike taxi, auto and cab of the map, seen from behind, and the icons of the tabs, map, bell and order sheet. Needs Node and Chrome |
| `art.py` | Night city, headlight beam and line icons |

Needs Python with `numpy`, `scipy`, `pillow` and `opencv-python`. Run from the project folder:

```sh
python design/driver/splash.py apps/driver-app/src/assets
python design/driver/sound.py apps/driver-app/android/app/src/main/res/raw/splash.wav
python design/driver/vehicles.py apps/driver-app/src/images
python design/driver/art.py apps/driver-app/src/images
node design/driver/parcel.mjs apps/driver-app/src/images
node design/driver/home.mjs apps/driver-app/src/images
```

- `vehicles.py` prints where the wheels are. If that changes, update `parts` in `apps/driver-app/src/Vehicles.tsx`.
- If the splash length changes, update `PLAY_MS` in `apps/driver-app/src/Splash.tsx`.
