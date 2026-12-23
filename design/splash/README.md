# Customer app splash

A 2.5 second animation made in Blender 3D: a satin-metal ribbon forms the infinity symbol
under studio lights, then the wordmark fades in and the picture settles on the exact logo.

| File | Purpose |
|---|---|
| `scene.py` | Builds and renders the 3D scene (metal, lights, camera) |
| `comp.py` | Puts frames on white, softens shadows, adds the wordmark |
| `encode.py` | Creates `splash.webp` and `splash-still.png` |
| `sound.py` | Creates the splash sound, timed to the ribbon |
| `trace.py`, `ends.py` | Read the ribbon shape and colours from the logo |
| `icon.py` | Creates every app icon size from the logo |

## Make it again

Needs Blender, and Python with `opencv-python`, `numpy`, `scipy` and `pillow`.
Run in this folder (rendering takes several minutes on a small GPU):

```sh
cp ../logo/infinity-logo.png logo.png
python trace.py
python ends.py
mkdir -p frames
blender -b --factory-startup -P scene.py -- "<full path of this folder>" 900 32 2:65
python encode.py ../../apps/customer-app/src/assets
python icon.py ../..
python sound.py ../../apps/customer-app/android/app/src/main/res/raw/splash.ogg
```

If the length changes, update `PLAY_MS` in `apps/customer-app/src/Splash.tsx`.
