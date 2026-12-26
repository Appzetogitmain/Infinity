# Grocery artwork of the Customer app

| File | Purpose |
|---|---|
| `art.mjs` | Makes all pictures of Grocery: icons, tile cut-outs and banners. Needs Node, internet and Chrome |
| `pictures.mjs` | What each picture shows. Change a picture here, not in the app |
| `OFL-figtree.txt` | Licence of the font |

Run from the project folder. A name at the end makes only the pictures that start with it:

```sh
node design/grocery/art.mjs apps/customer-app/src/modules/grocery/images
node design/grocery/art.mjs apps/customer-app/src/modules/grocery/images art-
```

- These pictures are decoration, or stand in where the server has none. Photos of products, stores, categories and banners come from the admin panel and always win.
- The icons of the categories are from Phosphor (MIT, `LICENSE-phosphor`): `tabIcons` in `pictures.mjs`.
- The 3D objects are Microsoft's Fluent Emoji (MIT, `LICENSE-fluent-emoji` next to the pictures).
- The font Figtree (OFL) is in `apps/customer-app/android/app/src/main/res/font`. iOS and the browser preview read it from there too.
