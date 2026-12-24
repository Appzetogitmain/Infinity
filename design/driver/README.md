# Driver app artwork

Theme: night drive. Charcoal and taxi yellow. The logo keeps its own colours on the splash.

| File | Purpose |
|---|---|
| `splash.py` | Splash animation: headlights drive along the logo's road and light it up |
| `sound.py` | Splash sound. The bells ring when the road is complete |
| `art.py` | Night city, headers, 3D vehicles and line icons |

The 3D icons are Microsoft Fluent Emoji (MIT licence, see `LICENSE-fluent-emoji` in the app's images).
Download the 3D versions of the icons listed in `art.py` from
https://github.com/microsoft/fluentui-emoji into one folder first.

Needs Python with `numpy`, `scipy` and `pillow`. Run from the project folder:

```sh
python design/driver/splash.py apps/driver-app/src/assets
python design/driver/sound.py apps/driver-app/android/app/src/main/res/raw/splash.wav
python design/driver/art.py apps/driver-app/src/images <folder with the 3D icons>
```

If the length changes, update `PLAY_MS` in `apps/driver-app/src/Splash.tsx`.
