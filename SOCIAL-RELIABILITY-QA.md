# Social reliability follow-up

## Reproduced on the deployed release

Baseline: `74bf1344b33985580d236a6845f345b253aed094`.

Two authorized QA accounts were used. Response-order tests fetched real API responses, held one response in the browser harness, allowed a newer live update to arrive, then released the older response.

1. A delayed conversation-list response changed an already displayed **Read** receipt back to **Sent**.
2. Clearing the composer left the peer's typing indicator visible because the stop event was throttled with the start events.
3. Submitting the room form twice before the first response produced two room-creation requests and two rooms.
4. Releasing an older study-data response after a task update reverted the displayed completion state.

The concurrent-note conflict test preserved the second editor's draft and the latest saved content. The room-removal check did not reproduce a persistent removed-room entry.

## Changes

- Conversation and study snapshots apply only while they are the latest request. Live receipts/presence invalidate pending list snapshots and request replacement data when needed.
- Study mutations invalidate earlier reads, prevent overlapping writes and refresh after completion. Fields are disabled during a pending save so a successful response cannot erase newly typed text.
- Typing stop events bypass start-event throttling. Clearing, sending, blurring or leaving a conversation sends stop. Server-side packet limits remain in place, malformed payloads are ignored, and superseded permission checks cannot broadcast an older typing state.
- The room form locks immediately during submission and retains its creation identifier after a failed confirmation. The backend uses an owner-scoped unique room key so concurrent submissions/retries return the existing room. Older clients without a creation identifier remain compatible.

## Verification

- 89 backend tests and 30 frontend service/hook tests pass.
- Added regressions for concurrent room creation, response retry, owner isolation, immediate typing stop/restart and request ordering.
- All seven advanced local browser cases pass: receipt order, typing clear, double-submit, study snapshot order, room removal, conflicting note edits and lost room-creation reply. The lost-reply test commits the real creation request, drops its response and verifies that retry uses the same identifier and opens the same room.
- The regular 33-case two-account browser regression also passes, including private images, restored history, invitations, room chat, collaboration, sessions and 1440/768/390/320 px layouts.
- Local browser testing uses real database/socket processing with the existing test-only identity stub outside the application. Production verification uses the real Firebase middleware and is recorded on the pull request.
- Temporary QA rooms are deleted after each run. Existing user rooms and personal data are not modified.

These are browser viewport/network-scheduling checks, not physical-device or exhaustive load testing.
