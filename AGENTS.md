# Clinic EMR development instructions

When adding, removing, renaming, or changing a user-facing feature or workflow:
- Update `src/help/catalog.js` in the same change. Include the user-facing name, common search terms and abbreviations, accurate steps, and relevant access restrictions.
- Update an existing guide when the behavior changes; remove obsolete instructions and shortcuts. Add a guide for a new task.
- Keep navigation access in `src/help/access.js` consistent with actual app permissions. Search is not an authorization boundary; existing UI and server permissions must still apply.
- For useful walkthrough highlights, add a stable `data-help` attribute to the relevant control and reference it in the guide step. Guides must work as plain text if the control is unavailable.
- Walkthroughs must never automatically submit forms, sign notes, cancel visits, delete records, or make any clinical change. Patient selection and all consequential confirmations remain explicit user actions.
- Do not add real patient details to help content or demonstrations. Prefer lightweight text and CSS highlights; load optional demonstration media only on request.
- Run `node --test src/help/*.test.js` and the production build after changes to help. Add meaningful search, access, or catalog integrity tests when behavior changes.

See `docs/search-help.md` for the implementation and maintenance details.
