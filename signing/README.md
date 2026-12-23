# Google Play upload keys

Everyone signs releases with the same keys, so updates never conflict.

| App | File | Key alias |
|---|---|---|
| Customer | `customer-upload.jks` | `customer-upload` |
| Vendor | `vendor-upload.jks` | `vendor-upload` |
| Driver | `driver-upload.jks` | `driver-upload` |

The password is **not** in Git. Ask the head for `keystore.properties` and save it in this folder. Git ignores it. The key password is the same as the store password.

- **App Builder:** choose the `.jks` file for the app and enter the alias and password.
- **Building on your PC:** the release build uses these keys automatically once `keystore.properties` is here.
- **Never create new keys.** Google Play rejects updates signed with a different upload key.
- **Everyday testing** needs none of this. Debug builds already share the same debug key.

If the password leaks, tell the head immediately and request an upload key reset in the Play Console.
