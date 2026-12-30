# Vendor app artwork

| File | Purpose |
|---|---|
| `splash.mjs` | Splash of the Vendor app: the infinity road lights up (animated WebP), the last frame as a still picture, the wordmark in white and the sound. Needs Node and Chrome |
| `service-pictures.py` | The picture of each service for the sign-up and "My services", cut from the home cards of the Customer app. Needs Python with Pillow: `python3 design/vendor/service-pictures.py` |

Run from the project folder:

```sh
node design/vendor/splash.mjs apps/vendor-app/src/assets apps/vendor-app/android/app/src/main/res/raw/splash.wav
```

- The money that flies round the road is the phone's own 💸 emoji (`apps/vendor-app/src/FlyingMoney.tsx`), so it looks a little different on each kind of phone.
- The words under the logo are not pictures. Change them in `apps/vendor-app/src/Splash.tsx`.
- The sound is made to match the timing in `Splash.tsx` (`AT`). Change both together.
- The background colour is in three places: `NIGHT` in the script, `Splash.tsx` and `android/.../values/colors.xml`.
