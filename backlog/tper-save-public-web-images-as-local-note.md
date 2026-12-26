---
status: todo  # todo | done | dropped
priority: p2  # p1 (high) | p2 | p3 (low)
created: 2026-12-26
---
# Save public web images as local note attachments

## Summary

Ask Codex to create a film note from public sources and save its original poster in the workspace. The note should display the local image even when the source goes offline. Include the source link so the user can check it later.

Space can search the web and save image bytes it already has. It cannot retrieve a poster from its URL. Keep commands offline and preserve history and undo for the note and its attachment.

## Decisions

Proposed approach pending approval for outbound requests from the service.

- Use the main agent's private Space tool to request one public HTTPS image at a time. Leave the browser, custom views and shell offline for image downloads.
- Have Space check the destination and file, then save an ordinary attachment. The image host will see the request and the service's IP address.
- Link the saved copy from the note. If a download fails, keep the source link and report the gap. Never substitute generated artwork without permission.

## Outcome

<!-- When finished: what changed, decisions the agent made on its own, follow-up tasks. -->

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Extend the [private action catalog](../server/tools.ts) with a mutation called `downloadImage`. The user can ask for a film note with the original poster without supplying a URL. Codex finds and verifies a direct public image URL, calls the action with a stable operation ID, then uses the actual saved path in a relative Markdown image link. Keep a separate source citation.

Restrict the service to HTTPS GET on the default port without credentials, cookies or caller headers. Validate the destination before connecting, pin a checked public address and reject redirects or validate each hop. Bound time, bytes and concurrency. Check the image type and container before writing. Follow [OWASP's guidance for external image URLs](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html#case-2-application-can-send-requests-to-any-external-ip-address-or-domain-name).

Use the existing image upload and assignment history. Preserve existing files on a name collision. Identify a retry by its logical request before contacting the source again. Stop must cancel the request and prevent later writes. Never expose a general fetch endpoint to the browser or a script.

## Plan

- [x] Reproduce the gap in a disposable workspace and verify manual image insertion.
- [ ] Implement a restricted image download and test network policy with deterministic substitutes.
- [ ] Integrate with private actions, Stop, Retry, conflict handling and undo.
- [ ] Verify a nested film note with an offline image in Chromium. Check failed downloads leave no file.
- [ ] Update agent guidance, user and operations guides, architecture and the access notice.
- [ ] Run the project checks and an independent review.

## Log

In a disposable workspace, a simulated turn received “Invalid arguments for upload” for a URL and “Unknown action” for downloadImage. A base64 PNG saved under .space/attachments and decoded in Chromium from a nested note. The remote image in the same note produced no image element. The command sandbox had only loopback and mounted the workspace read-only. The five offline media and native CLI tests passed. No account or real image host was used.

The existing drop, paste, link repair and attachment tests also passed. A workspace skill can guide Codex through these actions but cannot give it access to a missing download operation.
