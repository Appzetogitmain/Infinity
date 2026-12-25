# Top of the login page

The services circle the logo, and a soft light keeps flowing through it. After the splash, its logo glides to this place (`apps/customer-app/src/Splash.tsx`). When the page opens without the splash, the infinity sign forms from a ribbon that flows around its path. The movement of the page is in `apps/customer-app/src/LoginHero.tsx`; the ribbon and the light are animated WebP pictures made here.

| File | Use |
|---|---|
| `logo.py` | Makes `infinity-sign`, `infinity-name`, `infinity-flow` and `infinity-light` (`.webp`) in `apps/customer-app/src/images` |

It needs Python with `numpy` and `pillow`, the logo picture, and `logo.json`, which `design/splash/trace.py` makes from that picture:

```
python design/login/logo.py <logo.png> <logo.json> apps/customer-app/src/images
```

If the length of the flow changes, update `FLOW_MS` in `LoginHero.tsx`.

The `login-*.webp` pictures of the services are the `orbit-*.png` pictures without their light edge and with a soft shadow.
