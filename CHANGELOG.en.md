# PxA Changelog

What changed in each version. The newest is on top.

## 1.5.1 — 2026-12-03
- **Claude MCP mode**: send annotations straight to your Claude Code session with the `pxa-mcp` server (npm).
- Claude marks the annotation as Resolved, with a summary of what it did; the bubble asks for a follow-up on top.
- Loading on the annotation while Claude works, even when the page reloads.
- Live **CSS preview** on the page: OK, Cancel or Adjust….
- **Variants**: Claude proposes 2 to 4 versions and you pick live (keys 1–4).
- Settings in a window on the page: connection, mode and what Claude can do.
- **Changelog** in the actions menu: what changed in each version.
- The connection to Claude no longer drops when switching tabs; sound recovers by itself if it gets stuck.
- Extension version fixed (1.5.0 shipped labeled as 1.2.0).

## 1.2.0 — 2026-11-16
- Clicking an annotation made on another route takes you to the URL where it was made and focuses the element.
- The actions menu closes when you click outside it.

## 1.1.0 — 2026-11-14
- Annotations saved per site: they no longer vanish on refresh.
- **Detector**: lists the page's colors, fonts and spacing and points out the ones off the pattern.
- **Loupe**: pixel zoom with the hex color; click to copy.
- **Present**: walks through the annotations one by one (← → and Esc).
- Console and network errors go into the annotation.
- Draw on the annotation's screenshot (brush, arrow and circle).
- Import the `.zip` exported by another PxA.
- Mascot, sounds and the Default and Night themes.
- ⋮ menu in the header and on each annotation.
- `.zip` import on Firefox/Zen fixed.

## 1.0.0 — 2026-11-13
- Annotation mode: mark any element on any site with a note.
- Context capture: selector, React/Vue component, viewport, screenshot and CSS.
- Panel with the list of annotations (go to, edit, delete).
- Export `.zip` (feedback.md + screenshots) and copy markdown for Claude Code.
