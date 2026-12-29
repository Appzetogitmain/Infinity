# B2B category pictures of the Customer app

| File | Purpose |
|---|---|
| `scenes.js` | What each picture shows. Change a picture here, not in the app |
| `art.mjs` | Renders the pictures. Needs Node, Chrome and a copy of `three` (MIT, tried with 0.187) |

`three` is not part of this project, because the app only needs the finished pictures. Install it in any other folder, then run from the project folder. A name at the end makes only the pictures that start with it:

```sh
node design/b2b/art.mjs <folder>/node_modules/three apps/customer-app/src/modules/b2b/images
node design/b2b/art.mjs <folder>/node_modules/three apps/customer-app/src/modules/b2b/images hotel
```

- All objects are modelled in `scenes.js`. No photos or artwork of others are used.
- They stand in for the 12 standard categories until the admin uploads a picture, which always wins. A category with another name shows its first letter.
