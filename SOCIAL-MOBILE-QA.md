# Mobile social layout follow-up

## Reproduced issues

- At short mobile heights, the 480px minimum conversation height pushed the composer below the fixed bottom navigation. Chat and study panels now share the available main-content height; messages and study content scroll inside their own panel.
- At 320px width, the five room tabs extended past the visible area. Mobile tab padding now fits the labels while retaining 44px tall touch targets. The tools strip can still scroll for larger text.
- Selecting Edit on a shared note left the editor above the visible part of the scrolled study panel. Editing now scrolls that panel to the form and focuses the title without scrolling the outer page.

Short active conversations omit the duplicate page heading. The conversation back button still opens the list, where users can switch between chats and rooms.

## Scope

These changes affect presentation and note-editor focus. Existing authentication, membership checks, message delivery, read receipts, request ordering and persisted session deadlines remain in place.

Testing uses browser mobile viewports, not physical phones or a real mobile keyboard. A reduced-height viewport checks the layout under constrained vertical space.
