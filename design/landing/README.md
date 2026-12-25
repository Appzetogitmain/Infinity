# Landing page

One satin band draws the logo, opens into a road that carries the services, and closes into the logo again at the end. The page is in `frontend/src/landing`; the band is drawn live there, in `ribbon/`. These scripts only make its files.

| File | Makes |
|---|---|
| `logo.py` | The numbers in `ribbon/logo.ts`: the line and colours of the symbol, and the outline of the name |
| `enlarge.py` | Larger versions of the service pictures of the Customer app |
| `boxes.py` | The picture of Warehousing, with Blender |
| `atlas.py` | `images/services.webp`, all 12 pictures in one file |
| `fonts.py` | The files in `fonts/`, cut from Anek (SIL Open Font License) |

Each file says at its top how to run it. They need Python with `numpy`, `scipy`, `opencv-python`, `pillow`, `fonttools`, `brotli` and `onnxruntime`. The model for `enlarge.py` is Real-ESRGAN x4plus as an ONNX file.

The vehicles come from `design/driver/vehicles.py`, and the app icons from `design/logo/icons.py`.

After a new `services.webp`, copy the sizes that `atlas.py` prints to `boxes` in `Stage.tsx`.
