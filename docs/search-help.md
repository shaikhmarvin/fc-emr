# Search & Help

Search & Help is available from the signed-in app header. It is a static feature directory and task guide, not an AI service. Its component, guide catalog, and styles are lazy loaded on first use. No additional service, database table, uploaded media, or search logging is involved.

## Where to maintain it

- `src/help/catalog.js`: each guide's stable ID, title, category, search aliases, destination, steps, optional role list, and explanatory note.
- `src/help/access.js`: destinations available for the current app capabilities and role. Update alongside navigation changes. Guide roles can further restrict an action.
- `src/components/SearchHelp.jsx`: accessible native search dialog and optional floating walkthrough.
- `src/components/SearchHelp.css`: small step transitions, target highlights, reduced-motion and print behavior.

## Adding or changing a feature

Update the relevant guide in the same change as the UI. Include the terms a new leadership member would use, not just internal component names. Check labels and prerequisites against the actual UI. Remove retired features, rename destinations, and adjust permission rules when access changes. Run catalog tests and the production build.

A step can be a string or `{ text: 'Choose the control...', target: 'stable-control-id' }`. Add `data-help="stable-control-id"` to the corresponding visible UI element. Highlights are optional: the readable steps remain usable when a control is absent, conditional, or not yet visible. A walkthrough opens its destination once, then advances only the instructions. It never clicks application controls or writes data. It can be minimized or exited. There are no timers advancing user actions and no video downloads.

For a patient-specific guide, use destination `chart`. Without a selected patient, the shortcut opens the user's patient search or queue. Opening a guide does not pick a patient or create an encounter. Steps must instruct the user to verify patient identity and visit date when relevant.

Search is case-insensitive, normalizes punctuation, ignores common question words, and ranks title/alias matches ahead of instruction matches. All meaningful query words must match. No results shows suggestions for shorter searches and reporting missing help. Search query text stays in component memory and is not sent to a service or stored.

## Verification

`node --test src/help/*.test.js`

`npm run build`

Manual checks: search and clear filters; use keyboard and Escape in the dialog; open destinations as leadership and restricted roles; start, minimize, resume, and exit a guide; test a chart guide without a selected patient; check conditional targets, narrow screens, and reduced motion. The guide is instruction text, not a completion detector: Finish guide means the instructions ended, not that a clinical task was completed.
