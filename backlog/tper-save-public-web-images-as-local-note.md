---
status: done  # todo | done | dropped
priority: p2  # p1 (high) | p2 | p3 (low)
created: 2026-12-26
---
# Save public web files as local note attachments

## Summary

Ask Codex to create a film note from public sources and save its original poster in the workspace. The note should display the local image even when the source goes offline. Include the source link so the user can check it later.

Use one action for images, PDFs, tables, archives and other public files. Keep commands offline and preserve history and undo for the note and its attachment.

## Decisions

- Let the main agent save requested public HTTPS files directly through Space. Keep the existing browser, custom view and terminal restrictions.
- Have Space check the destination and file, then save an ordinary attachment. The file host will see the request and the service's IP address.
- Link the saved copy from the note. If a download fails, keep the source link and report the gap. Never substitute generated artwork without permission.

## Outcome

Space could search online, but its upload action needed file bytes and its offline terminal could not retrieve them. The main agent now has one [download action](../docs/architecture/tools.md#saving-a-web-attachment) for requested public files. It saves the original under `.space/attachments/YYYY-MM/` and returns the local path. The note and file can be undone individually or together. Existing preview support is unchanged.

Downloads require a direct public HTTPS link, an IPv4 destination and a nonempty file up to 20 MiB. The [operating limits](../docs/operations/README.md#public-attachment-downloads) include a 15-second deadline. There is no new account or API key.

All 324 tests passed, including a Chat poster workflow in Chromium, PDF and CSV extraction, an archive, link repair, interruption and undo. The backlog check, build, LikeC4 validation and independent review passed. These checks used disposable workspaces and local substitutes. Finding and saving a real poster with a signed-in model remains unverified.

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Extend the [private action catalog](../server/tools.ts) with a mutation called `downloadAttachment`. The user can ask for a film note with the original poster without supplying a URL. Codex finds a direct public URL, calls the action with a filename and stable operation ID, then uses the actual saved path in a relative Markdown link. Embed supported images and keep a separate source citation.

Restrict the service to HTTPS GET on the default port without credentials, cookies or caller headers. Validate the destination before connecting, pin a checked public address and reject redirects. Bound time, bytes and concurrency. Check supported image formats, PDF headers and Markdown text. Save other attachments as opaque files. Follow [OWASP's guidance for external URLs](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html#case-2-application-can-send-requests-to-any-external-ip-address-or-domain-name).

Use the existing attachment folder, collision handling and assignment history. Identify a retry by its logical request before contacting the source again. Stop must cancel the request and prevent later writes. Never expose a general fetch endpoint to the browser or a script.

## Plan

- [x] Reproduce the gap in a disposable workspace and verify manual image insertion.
- [x] Implement a restricted download and test network policy with deterministic substitutes.
- [x] Integrate with private actions, Stop, Retry, conflict handling and undo.
- [x] Verify a nested film note with an offline image in Chromium. Check failed downloads leave no file.
- [x] Extend the same action to other attachments and check PDFs, CSV, ZIP and opaque files.
- [x] Update agent guidance, user and operations guides, architecture and the access notice.
- [x] Run the project checks and an independent review.

## Log

In a disposable workspace, a simulated turn received “Invalid arguments for upload” for a URL and “Unknown action” for downloadImage. A base64 PNG saved under .space/attachments and decoded in Chromium from a nested note. The remote image in the same note produced no image element. The command sandbox had only loopback and mounted the workspace read-only. The five offline media and native CLI tests passed. No account or real image host was used.

The existing drop, paste, link repair and attachment tests also passed. A workspace skill can guide Codex through these actions but cannot give it access to a missing download operation.

The developer approved public image downloads by the local service and preferred immediate attachment storage over a separate temporary file or network access for the shell. They extended the request to any attachment. One action covers every file type. Preview and file-opening behavior stay as before.

Use the existing image container checks and a 20 MiB limit. Require a direct HTTPS response from a public IPv4 host and limit each request to 15 seconds. This excludes some sites but keeps the service from following unchecked redirects or forwarding credentials. The model receives guidance to keep private data out of URLs. The service cannot tell whether a public URL contains sensitive data.

Identify a download by the original URL, filename and assignment before fetching. Persist the digest with the download so a lost reply or a later retry can recover the result without sending another request. A new assignment can intentionally save another copy.

Independent review found that truncated BMP and AVIF headers could pass the file check and that an extra HTTP transfer coding could leave compressed bytes in a CSV. Check the image containers and reject transfer codings other than plain chunked. The reviewer confirmed both fixes with offline cases.

An additional disposable HTTPS server returned a CSV over a local TLS connection. The real client accepted the expected certificate name and rejected a different host name before sending a request. DNS and socket routing stayed local. No signed-in model call or public file download was made.
