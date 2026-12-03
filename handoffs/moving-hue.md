# Handoff: moving-hue

## For Next Agent
- Read this first, then `HANDOFF.md` (architecture notes) and `git log --oneline -8` on `feat-moving-hue`.
- Task: `moving-hue` (no ticket).
- Last updated: 2026-12-03T20:40+01:00.
- Current branch: `feat-moving-hue` (fork `ryad-lindner/plasma-audio-visualizer`, `origin` now HTTPS, tracking set), based on upstream `luisbocanegra/plasma-audio-visualizer` main `5eee7d8`. In sync with `origin` at `d15ddb1`.
- Next action: none pending. Open decision: whether to open a PR (fork `main` or upstream).

## Purpose
Moving hue/list color animation, GPU rendering, 3D shadows, motion blur and desktop auto-size for the Kurve Plasma 6 audio visualizer, kept in sync with upstream.

## Current State
- Done (2026-11-28): hybrid GPU/Canvas renderer, 16-bit data texture, color animation gated on visibility, pause when covered with translucent-app ignore list.
- Done (2026-12-03):
  - `628296f` silent frame instead of a single dot while cava restarts (fallback monitor clears stdout on stop).
  - `e0d4707` animated Hue rotated on the GPU (`shiftHue()`, `hueShift`/`inactiveHueShift` uniforms) for per-bar column textures only; gradients keep the JS path.
  - `d15ddb1` motion blur for GPU bars (rect + circle), config `motionBlur` 0-100 %, default 100; previous paint's value in the data texture's B channel; analytic coverage via `requiredNorm()`; `blurSettleTimer` clears trails after data stops.
- Reviewed: coder-loop, both changes clean after 2 rounds each.
- Not done: no PR; C++ process plugin not installed (fallback python relay in use).

## Key Context
- Remotes: `origin` = fork via HTTPS (`gh` credentials), `upstream` = luisbocanegra/plasma-audio-visualizer. Never push to upstream.
- A Plasma/Discover widget update replaced the dev install with upstream once. Check the installed `metadata.json` version first when behavior looks like stock upstream.
- User preferences: performance matters, but current load is accepted as good enough; prefers fast bars (no extra smoothing); likes motion blur at 100 %.
- Perf baseline (120 fps, 4K, active): plasmashell ~6.9 % of one core (GUI thread ~4.2 %, render thread ~1.4 %), cava ~2 %, python relay ~1.1 %; paused ~0.2 %. Biggest cost is the fallback WebSocket transport (~3.3 %).
- Visual/CPU check without disturbing the user for long: toggle Show Desktop via `qdbus6 org.kde.kglobalaccel /component/kwin invokeShortcut "Show Desktop"`, screenshot with `spectacle -b -n -f -o <file>`, sample `top -b -d 10 -n 2 -p <pids>`.

## Decisions
- Hybrid renderer instead of porting every upstream feature to GLSL.
- GPU hue rotation only for nearest-sampled per-bar columns: hue rotation after RGB interpolation gives wrong gradient colors.
- Motion blur instead of more cava smoothing (user wants fast bars); blocks, wave and Canvas fallback excluded.
- Rejected after measurement: `putImageData` for the data texture (not faster, 3-arg form is a no-op in Qt), Canvas as direct texture provider (no CPU change), rebuilding cava, extra threading (WorkerScript/threaded Canvas cost more than they save), adaptive sync (compositor-controlled, `Vrr: Automatic` only for fullscreen windows).
- C++ plugin: optional; user-local install possible (prefix `~/.local` + `QML_IMPORT_PATH` in `~/.config/plasma-workspace/env/`), only if leaked cava processes bother the user.
- Pending: whether to upstream any of this.

## Files And Artifacts
- `package/contents/ui/components/Visualizer.qml`, `package/contents/ui/shaders/*.frag` (+ `.qsb`), `package/contents/ui/Cava.qml`, `package/contents/ui/CompactRepresentation.qml`, `package/contents/ui/configVisualizer.qml`, `package/contents/config/main.xml`, `HANDOFF.md`.

## Verification
- Run: `make shaders`, `/usr/lib/qt6/bin/qmllint` (`/usr/bin/qmllint` is Qt 5 and rejects Qt 6 syntax), `node --check` on JS, `xmllint --noout package/contents/config/main.xml`, `make deploy` with a clean plasmashell journal.
- Qt logs from CLI tools go to journald; use `QT_FORCE_STDERR_LOGGING=1`. Offscreen `qml` cannot render `ShaderEffect`.
- Manual (done): hue moves; silent frame on resume; motion blur smooth on rect bars, still bars sharp.
- Still needed: on-screen QA of circle bars (incl. blur), blocks rect/circle, wave rect with fill, vertical gradients, inner/outer shadow, Canvas fallback modes.

## Risks And Assumptions
- Fallback process monitor leaks the previous cava process on each `plasmashell --replace`.
- `.qsb` files are committed and must be rebuilt (`make shaders`) after editing `.frag` files.
- `shiftHue()` and `decodeValue()` are duplicated per shader; keep copies in sync.
- With 3D depth (`innerShadowV`) on, the tip shade stays at the solid edge, not at the end of the blur trail (accepted).

## Load First
- `coder` for changes, `reviewer` before any PR.

## Next Action
1. Optional: QA of the remaining modes (see Verification).
2. Optional: user-local C++ plugin install.
3. Decide on a PR (fork `main` or upstream).
