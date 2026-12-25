# Responsive interface cleanup

## Changes

- Shared page headers and bounded content widths for Notes, Tasks, Reminders, Conversations, Memory, Vision, Search, Analytics, Settings and Utilities.
- Compact utility selector instead of seven large cards before the active tool. Every utility remains available.
- Mobile More menu makes Notes, Tasks, Reminders, Vision, Memory, Search, Analytics and Settings reachable. Native dialog supports Escape, focus containment and return to its trigger.
- Record actions use a separate mobile row. Date/time fields stack on narrow screens. Add/Edit actions scroll to and focus the editor.
- Consistent card spacing, mobile field sizing and wrapping for long titles, tags, categories, filenames and activity metadata.
- Desktop sidebar fits the viewport and marks only the selected utility active. Main content resets its scroll position when changing pages.
- Dashboard action cards and public welcome/auth screens use more compact layouts on narrow screens.

## Verification

The browser harness lives outside the repository in the existing temporary QA workspace. It signs in with the authorized Firebase QA account.

- Production build passes. Lint passes with existing warnings in AuthContext and Assistant.
- Local layout checks use deterministic API fixtures with populated records and deliberately long text. These fixtures do not change stored user records.
- Final local run passes 96 page/tool/interaction checks at 1440, 1024, 768, 390 and 320 px, plus the three signed-out public pages at 320 px. No horizontal overflow or uncaught page errors were found in that run.
- Pages covered: Dashboard, Notes, Tasks, Reminders, Conversations, Memory, Vision, Search, Analytics, Settings and Assistant; all seven utility forms are also checked.
- Checks inspect main-content and document overflow, visible out-of-bounds elements, page errors, utility selection, mobile navigation, Escape/focus return and populated editors.
- Landing, Login and Register are checked in a separate signed-out browser context at 320 px.

This is responsive browser testing with emulated viewport sizes. It is not a claim of testing on physical Android/iOS devices or of retesting every backend feature.
