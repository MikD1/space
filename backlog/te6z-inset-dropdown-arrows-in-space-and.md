---
status: done
priority: p2
created: 2026-12-26
---
# Inset dropdown arrows in Space and custom views

## Summary

Give dropdown arrows breathing room at the right edge of fields, including the Reasoning picker and the controls in custom views. Keep the existing selection behavior.

## Decisions

- Keep the browser's native picker and keyboard controls. Change only the closed field's appearance.
- Use one shared arrow with about 10 pixels of visible space to the edge. Leave room for it when a value needs to be shortened.
- Keep the browser's own indicator in forced colors.

## Outcome

Model, Reasoning, the Save view folder and custom view dropdowns now share an inset arrow. The [SDK guide](../sdk/README.md#optional-controls) explains how to preserve it when styling a view. Tasks and Change history keep their own icons.

Verified in Chromium and WebKit at desktop and phone widths using disposable workspaces and a simulated model catalog. All 329 tests, the build and backlog checks passed. Independent review confirmed the fix for custom styles. No live model calls or follow-up tasks.

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

- Trace the arrow in Model and Reasoning, Save view and custom views. Inset a single, vertically centered chevron with room for long values across these fields, including SDK menus, filters and ordinary HTML dropdowns.
- Keep native selection, focus and disabled behavior, plus a native arrow in forced colors. Preserve list boxes and existing custom arrows such as those in Tasks and History.
- Verify the built app and isolated views offline at narrow and regular widths. Document how the shared theme applies to custom views.

## Plan

- [x] Identify the controls and shared styles.
- [x] Apply the shared spacing and update the SDK guide.
- [x] Cover the dropdowns with browser tests and inspect the rendered result.
- [x] Run project checks and complete independent review.

## Log

- Both the React app and isolated frames load `sdk/theme.css`. A local SVG matches the existing chevrons and works under both content security policies. Reserving 28px at the inline end keeps long values clear. Extra high fits in the narrow two-column picker.
- Review reproduced a missing arrow when a view set the background and padding on all selects. The shared rule now preserves the image and spacing against those defaults. An inline `background:` declaration keeps the native arrow. More specific styles can still replace the image, so the SDK guide recommends `background-color`.
