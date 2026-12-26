# AURA Live Chat and Study Rooms

## Available features

- `/chat`: find registered users by AURA name, private direct messages, online/offline presence, typing indicators, read receipts, private image sharing, message history and block/unblock.
- `/study-rooms`: owner-created private rooms, invitations that recipients accept or decline, group chat, shared notes with version conflict checks, shared task lists and persisted focus-session timers.
- Room owners can invite/remove members and delete the room. Other members can leave. Removed members lose access to messages, images and study tools.
- Desktop sidebar and mobile More menu include both pages. Mobile shows either the conversation list or the active conversation to preserve space.

## Deployment

No new third-party API key is needed. Deploy the backend and frontend from the same release.

The backend uses the existing `MONGO_URI` and Firebase Admin configuration. `CLIENT_URL` must contain the production frontend origin; comma-separated additional approved origins are supported. The frontend uses its existing Firebase web configuration and `VITE_API_BASE_URL` (or `VITE_API_URL`) ending in `/api`. Socket.IO connects to the same backend origin at `/socket.io`.

`server.js` now starts one HTTP server for Express and Socket.IO on `PORT`. The database creates the `SocialThread`, `SocialMessage`, `SocialImage`, `SocialInvite`, `SharedNote`, `SharedTask` and `SocialBlock` collections and their indexes automatically. Existing AI conversations and personal notes/tasks are separate.

Socket authentication verifies Firebase ID tokens, including revocation, and closes connections when their token expires. The client obtains a refreshed token on reconnect. Every REST write and typing event checks current membership. Notifications are addressed to current members' user rooms rather than trusting a client-supplied room subscription. See [Socket.IO authentication middleware](https://socket.io/docs/v4/middlewares) for the authentication mechanism.

The current implementation targets the existing single backend instance. Presence is held in memory; messages, membership, read cursors and study data are durable in MongoDB. After a restart or reconnect, clients reload saved history. Multiple backend instances would need a shared Socket.IO adapter, shared presence and appropriately configured load balancing before scaling out.

## Limits and behavior

- Up to 100 conversations per user, 50 members per room and 40 messages per history page.
- Messages contain up to 4,000 characters. Retries use a client-generated identifier and a database unique index to avoid duplicate stored messages.
- Image picker accepts PNG/JPEG/WebP up to 8 MB and resizes before sending. Backend uploads are capped at 750 KB, decoded with a pixel limit, re-encoded as JPEG and stripped of source metadata. Image bytes are served only after checking current thread membership, with private/no-store caching.
- A room supports up to 100 shared notes and 100 shared tasks. Notes reject stale saves/deletes instead of silently overwriting a newer edit.
- Focus sessions last 5–180 minutes. Members can join; the session host or room owner can end the session. This is a shared focus timer, not audio/video calling.
- Presence means an authenticated app connection is open. Typing indicators expire. Read receipts advance when the conversation is visible and the reader is at its latest message.
- Failed sends keep their draft for retry. The app does not claim to queue messages automatically while offline.
- Content is access-controlled and sent over the deployment's HTTPS connection. This is not end-to-end encrypted messaging; backend/database administrators retain their usual access.

## Verification

- Backend suite: 89 tests pass, including actual Socket.IO clients and an isolated MongoDB database for social integration tests. Tests cover authentication/origin rejection, token expiry, membership, multi-tab presence, private images, idempotent message/room retries, read cursors, blocking, room invites, shared-note conflicts, tasks, sessions and revoked access.
- Frontend: 30 service/hook tests pass, including delayed-response ordering. The voice test fixture uses named female voices to match the established voice policy; production voice behavior is unchanged.
- Local two-user browser run: 33 checks pass across 1440, 768, 390 and 320 px. It exercises real MongoDB and Socket.IO with a test-only injected identity stub; Firebase sign-in uses the authorized QA accounts. This test stub is outside the application and is not deployed.
- Production build passes. Lint has development-only Fast Refresh warnings and the existing Assistant cleanup warning. Dependency audits report zero known vulnerabilities after compatible dependency refreshes and the test database helper upgrade.
- The test database helper's automatic install-time MongoDB download is disabled so deployment does not download a database binary. Tests can download one at runtime or use `MONGOMS_SYSTEM_BINARY` and `MONGOMS_VERSION` for an existing local binary.

Production verification with the real Firebase middleware and existing MongoDB is recorded on the release pull request. Browser viewport checks are not physical-device testing.

The [reliability follow-up](SOCIAL-RELIABILITY-QA.md) records four additional bugs reproduced on the live site and their delayed-response, typing and room-retry regressions.
