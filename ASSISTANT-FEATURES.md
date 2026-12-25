# AURA assistant capabilities

The assistant supports image, text/code and text-PDF attachments, optional web-backed answers, optional related-chat context, explicit saved memory, and English/Hindi hands-free voice turns.

## Configuration

Existing Firebase, MongoDB and OpenRouter configuration is reused. `OPENROUTER_MODEL` must support image inputs to explain screenshots. An optional `OPENROUTER_VISION_MODEL` can override it for image requests. `SEARCH_API_KEY` configures SerpAPI web snippets; sources are displayed as links. No new realtime speech credentials are required.

## Files and context

- Supported: PNG, JPG, WebP, text PDF, TXT, Markdown, CSV, JSON and common code files. Maximum 3 MB/file, 3 new files/message, 8 files/conversation, 50 stored files/user.
- PDF limits: 60 pages and 250,000 extracted characters. Scanned/encrypted PDFs need readable page screenshots or an unencrypted text version. Parsing runs in an isolated process with a 15-second timeout and a 128 MB V8 heap limit.
- Relevant document excerpts (up to six chunks) and up to three images are sent to the configured AI provider. PDF answers should cite filename/page; web answers cite supplied search snippets. This is not full-web-page browsing or exhaustive document analysis.
- Uploads are owned by the signed-in user and bound to one conversation. Unsent uploads expire after 24 hours. Bound files remain until deleted through Memory & files, even if the conversation itself is deleted. Deleting an upload does not erase previous messages or generated answers.

## Memory and history

- Memory & files supports adding, editing, deleting and disabling saved memory. Explicit “Remember…” commands also save details. AURA does not silently extract every personal detail.
- Turning memory off excludes saved values and optional past-chat lookup from new AI requests. Current conversation messages remain context.
- Meaning search uses the existing AI model to rank excerpts from the latest 50 owned conversations. “Use past chats” includes up to three relevant previous chats and shows links. This is bounded model-assisted retrieval, not an embeddings index of all historical messages.

## Voice

- Choose English (India/US) or Hindi, then tap the mic. Final native recognition is preferred; local Whisper is the fallback. Spoken replies prefer a known female browser voice matching the reply language. Local Kokoro provides English `af_heart` and Hindi `hf_alpha` fallback voices.
- Start hands-free conversation reopens the mic after the spoken reply ends. Stop hands-free cancels mic/audio and prevents automatic restarts, including during a pending AI request.
- The flow is turn-based. It does not provide streaming audio or full-duplex interruption. Browser recognition availability, permissions, network and local CPU affect latency. Local model downloads and CPU synthesis can take tens of seconds.
- Voice chat now streams AI text and queues complete sentences for speech before the complete answer finishes. Replies default to one short answer without an automatic follow-up question. Database actions still return their verified final result. Stopping hands-free cancels queued speech; failed/interrupted streams do not appear as saved replies.
- A narrow Hindi chat-only repair removes a dangling wake-name misrecognition after a complete question, such as `भारत की राजधानी क्या है और`. Actual conjunctions and productivity command contents are preserved.

## Validation

Run `npm test` in backend, and `npm run build`, `npm run lint`, `node --test src/services/*.test.js` in frontend. Integration coverage includes real PDF extraction and follow-up context, malformed PDF isolation, owned-file access, image payloads, web sources, disabled memory and cross-user history filtering. Controlled browser QA covers attachments-only sending, citations, two hands-free turns, stop/restart behavior, Hindi automatic playback selection, mobile width and memory CRUD. Simulated microphone/voice tests do not establish recognition quality on the user's physical microphone.
