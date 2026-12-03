# Plasma Audio Visualizer: feat-moving-hue notes

Branch `feat-moving-hue`, rebased onto upstream `luisbocanegra/plasma-audio-visualizer` main (3.6.1+, `5eee7d8`). Remote `upstream` = https://github.com/luisbocanegra/plasma-audio-visualizer.git.

## Rendering (components/Visualizer.qml)

Hybrid renderer. `useGpu` selects:

| Mode | Renderer |
|------|----------|
| Bars rect/circle, Blocks rect/circle (incl. centered blocks) | GPU `ShaderEffect` |
| Wave rect, curve mode, not simulated waveform | GPU `wave_rect.frag` |
| Wave square/triangle, wave circle, simulated waveform | upstream Canvas (`code/drawCanvas.js`) |

GPU shaders reproduce the Canvas geometry of `drawCanvas.js` (circle = annular wedges with `spacing / innerRadius` gap, start at 12 o'clock, `(i + 0.5) * step`). When upstream changes drawCanvas geometry, update the matching shader.

Textures:
- `dataCanvas`: `barCount × 1`, value/height packed 16 bit (R high byte, G low byte), `smooth: false`. Every shader decodes via `decodeValue()`. B = previous paint's value at 8 bit for motion blur (config `motionBlur`, GPU bars rect/circle only): coverage is computed analytically (`requiredNorm()`), and `blurSettleTimer` repaints once after data stops so no trail stays frozen.
- `ColorTexture` (inline component): width = `rendererWidth`, height 1 unless a vertical gradient is needed. Per-bar colors (list length == barCount; rect: horizontal orientation, circle: animated List/Hue only) become solid columns sampled by bar index (angular in circle mode); everything else is a gradient, sampled radially in circle mode (`radialColors` uniform) like upstream's radial Canvas gradient. Textures only repaint while their renderer is `active`.
- Outer shadow: `layer.effect` on `shadowWrapper` (`outer_shadow.frag`), applies to GPU and Canvas output. Inner 3D depth is GPU only.

Qt 6 `ShaderEffect` maps QML properties to uniforms by name; GLSL reserved words (e.g. `active`) fail `qsb`.

## Colors / animation

`Utils.getColors(cfg, barCount, themeColor, animOffset)`; animation only for List and Hue sources (`Visualizer.animationEnabled`). Animated Hue in per-bar column textures (GPU, not wave, horizontal or circle) is built once with offset 0; the bar/block shaders rotate the HSL hue via `hueShift` / `inactiveHueShift` uniforms (`shiftHue()`, duplicated per shader). Gradients keep the JS path, since hue rotation after RGB interpolation differs. Hue "Full spectrum" (`animation.perBar`) ignores hueStart/hueEnd. Timers stop when the visualizer is hidden or cava is not running.

## Pause when covered

Desktop widgets pause cava when one window fully contains the widget rect clipped to `availableScreenRect` (`TasksModel.widgetCovered`), unless `KWindowSystem.showingDesktop`. Config `pauseWhenCovered` (default true). `main.qml` stops cava right after it auto-starts if any pause is active (the process monitor starts cava on command changes).

## Build

```sh
make deploy        # compiles changed shaders, installs to ~/.local, restarts plasmashell
make build-plugin  # C++ process monitor plugin (sudo); without it the fallback monitor is used
```

## Known limitations

- Each `plasmashell --replace` with the fallback process monitor leaks the old cava process (reparented to systemd). Installing the C++ plugin likely avoids it.
- Covered-pause: multiple windows jointly covering the widget, translucent windows, KWin overview are not considered.
- Centered GPU bars mirror the vertical gradient from the center (intentional, differs from Canvas).
- Plasma/Discover widget updates overwrite the dev install when upstream's version is higher than `metadata.json`.
