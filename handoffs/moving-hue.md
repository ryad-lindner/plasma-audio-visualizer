# Handoff: moving-hue

## For Next Agent
- Read this first, then `HANDOFF.md` (architecture notes) and `git log -1` on `feat-moving-hue`.
- Task: `moving-hue` (no ticket).
- Last updated: 2026-11-28T10:58+01:00.
- Current branch: `feat-moving-hue` (fork `ryad-lindner/plasma-audio-visualizer`), based on upstream `luisbocanegra/plasma-audio-visualizer` main `5eee7d8`.
- Next action: visual QA of the modes listed under Verification, then decide whether to open a PR to the fork's `main` or upstream.

## Purpose
Moving hue/list color animation, GPU rendering, 3D shadows and desktop auto-size for the Kurve Plasma 6 audio visualizer, kept in sync with upstream.

## Current State
- Done: rebased onto upstream 3.6.1+; hybrid renderer (GPU shaders for bars/blocks rect+circle and curved rect wave, upstream Canvas for square/triangle/circle wave and simulated waveform); shader geometry matched to upstream `drawCanvas.js`; 16-bit data texture; small color textures repainted only when used; color animation gated on List/Hue and visibility; "pause when covered" for desktop widgets with a translucent-app ignore list; fixes in `drawCanvas.js` and the cava auto-start vs pause race.
- Reviewed: 3 coder-loop review rounds plus one for the ignore list, final verdict clean.
- Not done: no upstream PR; circle wave GPU shader removed (Canvas handles it); outer shadow cost scales with its size; wave stroke reach capped at 16 segments.

## Key Context
- Remotes: `origin` = fork (SSH key may need an unlocked agent; HTTPS via `gh` works), `upstream` = luisbocanegra/plasma-audio-visualizer. Never push to upstream.
- A Plasma/Discover widget update replaced the dev install with upstream 3.6.1 once, which looked like "hue stopped moving". Check the installed `metadata.json` version first when behavior looks like stock upstream.
- User preferences: performance matters most; translucent ghostty over the desktop widget should still show the visualizer (accepted: it then keeps running at full cost).
- Visual check without disturbing the user for long: toggle Show Desktop via `qdbus6 org.kde.kglobalaccel /component/kwin invokeShortcut "Show Desktop"`, screenshot with `spectacle -b -n -f -o <file>`.

## Decisions
- Hybrid renderer instead of porting every upstream feature to GLSL: keeps upstream features working with less risk.
- Circle mode: static colors radial (like upstream), animated List/Hue angular per bar so the animation rotates.
- Centered GPU bars mirror the vertical gradient from the center (kept from the branch, differs from Canvas).
- Covered-pause: single window fully containing the widget (clipped to available screen area); translucency cannot be detected on Wayland, hence the ignore list. Default on.
- Pending: whether to upstream any of this.

## Files And Artifacts
- `package/contents/ui/components/Visualizer.qml`, `package/contents/ui/shaders/*.frag` (+ `.qsb`), `package/contents/ui/main.qml`, `package/contents/ui/TasksModel.qml`, `package/contents/ui/code/utils.js`, `package/contents/ui/components/FormColors.qml`, `package/contents/ui/configCava.qml`, `package/contents/ui/configVisualizer.qml`, `package/contents/config/main.xml`, `Makefile`, `HANDOFF.md`.

## Verification
- Run: `make shaders`, `/usr/lib/qt6/bin/qmllint` (`/usr/bin/qmllint` is Qt 5 and rejects Qt 6 syntax), `node --check` on JS, `xmllint --noout package/contents/config/main.xml`, `make install && make replace` with a clean plasmashell journal.
- Manual: rect rounded centered bars render; hue moves (pixel colors differ 1.5 s apart); cava stops when an opaque window covers the widget and resumes on Show Desktop; runs under ignored ghostty. plasmashell CPU about 0.2% paused vs 3.8% running.
- Still needed: on-screen QA of circle bars/blocks, centered blocks, wave rect with fill, vertical gradients, inner/outer shadow, Canvas fallback modes.

## Risks And Assumptions
- With the fallback process monitor (C++ plugin not installed), each `plasmashell --replace` leaks the previous cava process; `make build-plugin` (sudo) likely avoids it.
- `.qsb` files are committed and must be rebuilt (`make shaders`) after editing `.frag` files.

## Load First
- `coder` for changes, `reviewer` before any PR.

## Next Action
1. Visual QA of the remaining modes (see Verification).
2. Optionally install the C++ process plugin to avoid leaked cava processes.
3. Decide on a PR (fork `main` or upstream).
