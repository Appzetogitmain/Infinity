# 0006: Healthcare calls and medical records

Date: 2026-12-29. Status: proposed, needs the head's approval and the compliance sign-off.

**Calls: Agora**

- Agora is a paid service, billed by the minute. There is nothing to run on our server. LiveKit on our own server and a link to Google Meet were the other choices.
- The App ID and the certificate are in the developer panel. The certificate never leaves the server: it makes a token that opens one call for one side, until 15 minutes after the planned end.
- Nothing is recorded. We keep only when each side first joined. This decides who gets the money: a clinic that never joined cannot complete the consultation or call it a no-show, and the customer is refunded.
- The library for sharing a screen is left out of the Android builds, so the apps do not ask for that permission.
- The app now declares the camera. Android then also wants it granted before the camera app opens for a photo, so the photo pickers ask first.

**Medical records: built, switched off**

- `HEALTHCARE_RECORDS_ENABLED` in the developer panel. Off: every route answers 404.
- Files are in `<storage>/private/healthcare-records`, encrypted with `ENCRYPTION_KEY` (AES-256-GCM), as are the name, kind and patient. **Losing or changing `ENCRYPTION_KEY` makes every record unreadable.**
- The viewer of a phone cannot sign in, so opening a record gives a link that works for two minutes. Whoever gets the link in that time can open the file.
- Admins have no way to open a record. Every opening is in a log that the customer can read.
- Backups of the server keep a deleted record until they are deleted themselves. Say so in the privacy policy.

**Chat: our own server, switched off with the records (2026-12-30)**

- The text of each message is encrypted with `ENCRYPTION_KEY`. The customer agrees while booking that we keep it. Admins have no way to read it.
- The apps ask for new messages every 4 seconds. A socket was not needed for one conversation at a time.

**Ambulances: a phone number, no booking (2026-12-30)**

- Emergency care must not depend on the app, so a customer calls the ambulance directly. An admin checks each number, and again when it changes.

**What the patient tells, and prescriptions: our own server, switched off with the records (2026-12-31)**

- Both are encrypted with `ENCRYPTION_KEY`. The customer agrees before the details are kept, and can delete them. Admins have no way to read either.
- The login of the Vendor app belongs to the clinic, not to the doctor. So whoever writes a prescription confirms that the doctor approved it, and the page says that it has no signature.
- A prescription cannot be changed after 24 hours, because the patient acts on it.
- The PDF is made by the browser of the customer from a page of ours. A library for PDFs was not needed. The link works for two minutes without a login.
