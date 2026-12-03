import QtQuick
import QtQuick.Shapes
import QtQuick.Controls
import org.kde.kirigami as Kirigami
import org.kde.plasma.core as PlasmaCore
import org.kde.plasma.plasmoid
import "../code/utils.js" as Utils
import "../code/enum.js" as Enum
import "../code/drawCanvas.js" as DrawCanvas

Item {
    id: root
    required property int visualizerStyle
    required property bool circleMode
    required property real circleModeSize
    required property int barWidth
    required property int blockHeight
    required property int blockSpacing
    required property int barGap
    required property bool centeredBars
    required property int waveMode
    required property bool roundedBars
    required property bool fillWave
    required property var barColorsCfg
    required property var waveFillColorsCfg
    required property var inactiveBlockColorsCfg
    required property bool drawInactiveBlocks
    required property bool fixVertical
    required property bool waveSimulateWaveform
    required property bool circleModeFill
    required property bool waveform
    required property bool outerShadowEnabled
    required property int outerShadowH
    required property int outerShadowV
    required property bool innerShadowEnabled
    required property int innerShadowH
    required property int innerShadowV
    property list<int> values
    property bool debugMode: false
    // fraction of each frame step drawn as motion blur (0 = off); GPU bars only
    required property real motionBlur
    // false while the audio source is paused; stops color animation work
    property bool running: true
    readonly property bool animating: visible && running

    property real barColorsAnimOffset: 0
    property real waveFillColorsAnimOffset: 0
    property real inactiveBlockColorsAnimOffset: 0

    // Animated Hue colors in per-bar column textures stay static; the shaders rotate the hue by these uniforms
    readonly property bool gpuHueBar: gpuHueAnimated(root.barColorsCfg)
    readonly property bool gpuHueInactive: gpuHueAnimated(root.inactiveBlockColorsCfg)
    readonly property real barHueShift: gpuHueBar ? hueShift(root.barColorsAnimOffset) : 0
    readonly property real inactiveHueShift: gpuHueInactive ? hueShift(root.inactiveBlockColorsAnimOffset) : 0

    property list<color> barColors: Utils.getColors(root.barColorsCfg, barCount,
        kirigamiColorItem.Kirigami.Theme[root.barColorsCfg.systemColor], gpuHueBar ? 0 : root.barColorsAnimOffset)
    property list<color> waveFillColors: Utils.getColors(root.waveFillColorsCfg, barCount,
        kirigamiColorItem2.Kirigami.Theme[root.waveFillColorsCfg.systemColor], root.waveFillColorsAnimOffset)
    property list<color> inactiveBlockColors: Utils.getColors(root.inactiveBlockColorsCfg, barCount,
        kirigamiColorItem.Kirigami.Theme[root.inactiveBlockColorsCfg.systemColor], gpuHueInactive ? 0 : root.inactiveBlockColorsAnimOffset)

    readonly property list<int> displayValues: {
        if (root.debugMode && root.values.length > 0) {
            let copy = root.values.slice();
            copy[0] = shadowWrapper.height;
            return copy;
        }
        return root.values;
    }
    readonly property int barCount: root.values.length
    readonly property bool isWaveMode: root.visualizerStyle !== Enum.VisualizerStyles.Bars && root.visualizerStyle !== Enum.VisualizerStyles.Blocks
    readonly property bool isBlocks: root.visualizerStyle === Enum.VisualizerStyles.Blocks
    readonly property int spacing: isWaveMode ? Math.max(1, root.barGap) : root.barGap
    readonly property bool waveCentered: root.centeredBars && !root.waveform

    // GPU shaders cover bars, blocks and the curved rect wave; everything else uses the Canvas renderer
    readonly property bool gpuWaveRect: isWaveMode && !root.circleMode && root.waveMode === Enum.WaveMode.Curve
        && !(root.waveCentered && root.waveSimulateWaveform)
    readonly property bool useGpu: !isWaveMode || gpuWaveRect

    readonly property int rendererWidth: {
        if (isWaveMode && root.waveMode === Enum.WaveMode.Square) {
            return barCount * spacing;
        }
        if (isWaveMode) {
            return Math.max(0, barCount - 1) * spacing;
        }
        return barCount * root.barWidth + Math.max(0, barCount - 1) * spacing;
    }

    function animationEnabled(cfg) {
        return (cfg.animation?.enabled ?? false)
            && (cfg.sourceType === Enum.ColorSourceType.List || cfg.sourceType === Enum.ColorSourceType.Hue);
    }

    // Only nearest-sampled per-bar columns (ColorTexture.perBarColumns) can be rotated exactly;
    // gradients interpolate in RGB, where a later hue rotation gives different colors
    function gpuHueAnimated(cfg) {
        return root.useGpu && !root.isWaveMode && root.barCount > 1
            && (root.circleMode || cfg.colorsOrientation === 0)
            && cfg.sourceType === Enum.ColorSourceType.Hue && root.animationEnabled(cfg);
    }

    function hueShift(offset) {
        const turns = offset / 360;
        return turns - Math.floor(turns);
    }

    function startColorAnimation(cfg, anim, offsetProperty) {
        const dir = cfg.animation?.direction ?? 1;
        const smoothing = cfg.animation?.smoothing ?? 0;
        const current = root[offsetProperty];
        if (smoothing > 0) {
            anim.duration = smoothing;
            anim.from = current;
            anim.to = current + dir;
            anim.restart();
        } else {
            root[offsetProperty] = current + dir;
        }
    }

    NumberAnimation {
        id: barColorsAnim
        target: root
        property: "barColorsAnimOffset"
        easing.type: Easing.Linear
    }
    NumberAnimation {
        id: waveFillColorsAnim
        target: root
        property: "waveFillColorsAnimOffset"
        easing.type: Easing.Linear
    }
    NumberAnimation {
        id: inactiveBlockColorsAnim
        target: root
        property: "inactiveBlockColorsAnimOffset"
        easing.type: Easing.Linear
    }

    Timer {
        interval: Math.max(10, root.barColorsCfg.animation?.interval ?? 100)
        running: root.animating && root.animationEnabled(root.barColorsCfg)
        repeat: true
        onTriggered: root.startColorAnimation(root.barColorsCfg, barColorsAnim, "barColorsAnimOffset")
    }
    Timer {
        interval: Math.max(10, root.waveFillColorsCfg.animation?.interval ?? 100)
        running: root.animating && root.isWaveMode && root.fillWave && root.animationEnabled(root.waveFillColorsCfg)
        repeat: true
        onTriggered: root.startColorAnimation(root.waveFillColorsCfg, waveFillColorsAnim, "waveFillColorsAnimOffset")
    }
    Timer {
        interval: Math.max(10, root.inactiveBlockColorsCfg.animation?.interval ?? 100)
        running: root.animating && root.isBlocks && root.drawInactiveBlocks && root.animationEnabled(root.inactiveBlockColorsCfg)
        repeat: true
        onTriggered: root.startColorAnimation(root.inactiveBlockColorsCfg, inactiveBlockColorsAnim, "inactiveBlockColorsAnimOffset")
    }

    Rectangle {
        id: kirigamiColorItem
        opacity: 0; height: 1; width: 1
        Kirigami.Theme.colorSet: Kirigami.Theme[root.barColorsCfg.systemColorSet]
    }
    Rectangle {
        id: kirigamiColorItem2
        opacity: 0; height: 1; width: 1
        Kirigami.Theme.colorSet: Kirigami.Theme[root.waveFillColorsCfg.systemColorSet]
    }

    // Color lookup texture for the GPU renderers. Per-bar colors become one solid column per bar
    // (sampled by bar index); otherwise a gradient (sampled by radius in circle mode). Only vertical gradients need full height, so the texture is usually 1px tall,
    // which keeps repaints on every color animation tick cheap.
    component ColorTexture: Canvas {
        id: tex
        property bool active
        property list<color> colors
        property var cfg
        property bool perBar
        // in circle mode only animated colors run around the ring; static ones stay radial like the Canvas renderer
        readonly property bool perBarColumns: perBar && colors.length === root.barCount && root.barCount > 1
            && (root.circleMode ? root.animationEnabled(cfg) : cfg.colorsOrientation === 0)
        readonly property bool vertical: !perBarColumns && !root.circleMode && colors.length > 1 && cfg.colorsOrientation !== 0

        visible: false
        width: Math.max(1, root.rendererWidth)
        height: vertical ? Math.max(1, shadowWrapper.height) : 1

        function refresh() {
            if (active && available) {
                requestPaint();
            }
        }
        onActiveChanged: refresh()
        onAvailableChanged: refresh()
        onColorsChanged: refresh()
        onPerBarColumnsChanged: refresh()
        onCfgChanged: refresh()
        onWidthChanged: refresh()
        onHeightChanged: refresh()

        onPaint: {
            const ctx = getContext("2d");
            ctx.reset();
            if (colors.length === 0) {
                return;
            }
            if (colors.length === 1) {
                ctx.fillStyle = colors[0];
                ctx.fillRect(0, 0, width, height);
                return;
            }
            if (perBarColumns) {
                const cycle = width / root.barCount;
                for (let i = 0; i < root.barCount; i++) {
                    ctx.fillStyle = colors[i];
                    ctx.fillRect(Math.floor(i * cycle), 0, Math.ceil(cycle) + 1, height);
                }
                return;
            }
            const grad = Utils.buildCanvasGradient(ctx, cfg.smoothGradient, colors, root.circleMode ? 0 : cfg.colorsOrientation, height, width, false);
            if (grad) {
                ctx.fillStyle = grad;
                ctx.fillRect(0, 0, width, height);
            }
        }
    }

    // Data texture for the GPU renderers: barCount×1, value/height packed as 16 bit (R high, G low byte),
    // B = previous paint's value at 8 bit (motion blur start)
    Canvas {
        id: dataCanvas
        visible: false
        width: Math.max(1, root.barCount)
        height: 1
        property var prevValues: []
        onPaint: {
            const ctx = getContext("2d");
            const n = root.barCount;
            const h = shadowWrapper.height || 1;
            const values = root.displayValues;
            const prev = prevValues.length === n ? prevValues : null;
            const current = new Array(n);
            let moved = false;
            for (let i = 0; i < n; i++) {
                const v = values[i];
                current[i] = v;
                const q = Math.round(Math.max(0, Math.min(1, v / h)) * 65535);
                const p = Math.round(Math.max(0, Math.min(1, (prev ? prev[i] : v) / h)) * 255);
                ctx.fillStyle = `rgb(${q >> 8},${q & 255},${p})`;
                ctx.fillRect(i, 0, 1, 1);
                moved = moved || p !== Math.round(Math.max(0, Math.min(1, v / h)) * 255);
            }
            prevValues = current;
            // once data stops (pause, stopped cava), repaint with B = current so no blur trail stays frozen
            if (moved) {
                blurSettleTimer.restart();
            }
        }
    }
    Timer {
        id: blurSettleTimer
        interval: 250
        onTriggered: root.repaint()
    }
    ShaderEffectSource {
        id: dataSource
        sourceItem: dataCanvas
        hideSource: true
        smooth: false
        textureSize: Qt.size(dataCanvas.width, dataCanvas.height)
    }

    ColorTexture {
        id: colorCanvas
        active: root.useGpu && !root.isWaveMode
        colors: root.barColors
        cfg: root.barColorsCfg
        perBar: true
    }
    ShaderEffectSource {
        id: colorSource
        sourceItem: colorCanvas
        hideSource: true
        smooth: !colorCanvas.perBarColumns
    }

    ColorTexture {
        id: waveColorCanvas
        active: root.gpuWaveRect
        colors: root.barColors
        cfg: root.barColorsCfg
    }
    ShaderEffectSource {
        id: waveColorSource
        sourceItem: waveColorCanvas
        hideSource: true
    }

    ColorTexture {
        id: waveFillColorCanvas
        active: root.gpuWaveRect && root.fillWave
        colors: root.waveFillColors
        cfg: root.waveFillColorsCfg
    }
    ShaderEffectSource {
        id: waveFillColorSource
        sourceItem: waveFillColorCanvas
        hideSource: true
    }

    ColorTexture {
        id: inactiveColorCanvas
        active: root.useGpu && root.isBlocks && root.drawInactiveBlocks
        colors: root.inactiveBlockColors
        cfg: root.inactiveBlockColorsCfg
        perBar: true
    }
    ShaderEffectSource {
        id: inactiveSource
        sourceItem: inactiveColorCanvas
        hideSource: true
        smooth: !inactiveColorCanvas.perBarColumns
    }

    function repaint() {
        if (!root.visible) {
            return;
        }
        if (root.useGpu) {
            dataCanvas.requestPaint();
        } else {
            canvas.requestPaint();
        }
    }
    onDisplayValuesChanged: repaint()
    onUseGpuChanged: {
        dataCanvas.prevValues = [];
        repaint();
    }
    onVisibleChanged: {
        dataCanvas.prevValues = [];
        repaint();
    }
    onHeightChanged: repaint()

    Rectangle {
        color: Kirigami.Theme.highlightColor
        opacity: 0.1
        visible: root.debugMode
        width: root.rendererWidth
        height: shadowWrapper.height
        anchors.centerIn: parent
    }

    Item {
        id: shadowWrapper
        anchors.centerIn: parent
        width: root.rendererWidth
        height: root.height

        layer.enabled: root.outerShadowEnabled
        layer.effect: ShaderEffect {
            property real shadowH: root.outerShadowH
            property real shadowV: root.outerShadowV
            property real shadowAlpha: 0.8
            property vector2d sourceSize: Qt.vector2d(shadowWrapper.width, shadowWrapper.height)
            fragmentShader: Qt.resolvedUrl("../shaders/outer_shadow.frag.qsb")
        }

        ShaderEffect {
            id: waveRectEffect
            anchors.fill: parent
            visible: root.gpuWaveRect

            property real barWidth: root.barWidth
            property real barCount: root.barCount
            property real centeredBars: root.waveCentered ? 1.0 : 0.0
            property real fillWave: root.fillWave ? 1.0 : 0.0
            property real innerShadowH: root.innerShadowEnabled ? root.innerShadowH : 0.0
            property real shadowAlpha: 0.75
            property vector2d sourceSize: Qt.vector2d(width, height)
            property var dataTex: dataSource
            property var colorTex: waveColorSource
            property var waveFillTex: waveFillColorSource

            fragmentShader: Qt.resolvedUrl("../shaders/wave_rect.frag.qsb")
        }

        ShaderEffect {
            id: barsRectEffect
            anchors.fill: parent
            visible: root.visualizerStyle === Enum.VisualizerStyles.Bars && !root.circleMode

            property real barWidth: root.barWidth
            property real spacing: root.spacing
            property real barCount: root.barCount
            property real centeredBars: root.centeredBars ? 1.0 : 0.0
            property real roundedBars: root.roundedBars ? 1.0 : 0.0
            property real innerShadowH: root.innerShadowEnabled ? root.innerShadowH : 0.0
            property real innerShadowV: root.innerShadowEnabled ? root.innerShadowV : 0.0
            property real shadowAlpha: 0.75
            property vector2d sourceSize: Qt.vector2d(width, height)
            property var dataTex: dataSource
            property var colorTex: colorSource
            property real hueShift: root.barHueShift
            property real motionBlur: root.motionBlur

            fragmentShader: Qt.resolvedUrl("../shaders/bars_rect.frag.qsb")
        }

        ShaderEffect {
            id: barsCircleEffect
            anchors.fill: parent
            visible: root.visualizerStyle === Enum.VisualizerStyles.Bars && root.circleMode

            property real barCount: root.barCount
            property real spacing: root.spacing
            property real circleSize: root.circleModeSize
            property real radialColors: colorCanvas.perBarColumns ? 0.0 : 1.0
            property real innerShadowH: root.innerShadowEnabled ? root.innerShadowH : 0.0
            property real shadowAlpha: 0.75
            property vector2d sourceSize: Qt.vector2d(width, height)
            property var dataTex: dataSource
            property var colorTex: colorSource
            property real hueShift: root.barHueShift
            property real motionBlur: root.motionBlur

            fragmentShader: Qt.resolvedUrl("../shaders/bars_circle.frag.qsb")
        }

        ShaderEffect {
            id: blocksRectEffect
            anchors.fill: parent
            visible: root.isBlocks && !root.circleMode

            property real blockWidth: root.barWidth
            property real blockHeight: root.blockHeight
            property real blockSpacing: root.blockSpacing
            property real columnSpacing: root.spacing
            property real barCount: root.barCount
            property real centeredBars: root.centeredBars ? 1.0 : 0.0
            property real drawInactive: root.drawInactiveBlocks ? 1.0 : 0.0
            property real innerShadowH: root.innerShadowEnabled ? root.innerShadowH : 0.0
            property real shadowAlpha: 0.75
            property vector2d sourceSize: Qt.vector2d(width, height)
            property var dataTex: dataSource
            property var colorTex: colorSource
            property var inactiveTex: inactiveSource
            property real hueShift: root.barHueShift
            property real inactiveHueShift: root.inactiveHueShift

            fragmentShader: Qt.resolvedUrl("../shaders/blocks_rect.frag.qsb")
        }

        ShaderEffect {
            id: blocksCircleEffect
            anchors.fill: parent
            visible: root.isBlocks && root.circleMode

            property real blockHeight: root.blockHeight
            property real blockSpacing: root.blockSpacing
            property real barCount: root.barCount
            property real spacing: root.spacing
            property real circleSize: root.circleModeSize
            property real drawInactive: root.drawInactiveBlocks ? 1.0 : 0.0
            property real radialColors: colorCanvas.perBarColumns ? 0.0 : 1.0
            property real radialInactiveColors: inactiveColorCanvas.perBarColumns ? 0.0 : 1.0
            property real innerShadowH: root.innerShadowEnabled ? root.innerShadowH : 0.0
            property real shadowAlpha: 0.75
            property vector2d sourceSize: Qt.vector2d(width, height)
            property var dataTex: dataSource
            property var colorTex: colorSource
            property var inactiveTex: inactiveSource
            property real hueShift: root.barHueShift
            property real inactiveHueShift: root.inactiveHueShift

            fragmentShader: Qt.resolvedUrl("../shaders/blocks_circle.frag.qsb")
        }

        Canvas {
            id: canvas
            anchors.fill: parent
            visible: !root.useGpu
            property int visualizerStyle: root.visualizerStyle
            property bool circleMode: root.circleMode
            property real circleModeSize: root.circleModeSize
            property int barWidth: root.barWidth
            property int blockHeight: root.blockHeight
            property int blockSpacing: root.blockSpacing
            property int spacing: root.spacing
            property int barCount: root.barCount
            property bool centeredBars: root.centeredBars
            property int waveMode: root.waveMode
            property bool roundedBars: root.roundedBars
            property var values: root.displayValues
            property bool fillWave: root.fillWave
            property bool waveSimulateWaveform: root.waveSimulateWaveform
            property bool circleModeFill: root.circleModeFill
            property bool waveform: root.waveform
            property bool drawInactiveBlocks: root.drawInactiveBlocks

            property real radiusOffset: barWidth / 2
            property int gradientHeight: height
            property int gradientWidth: width

            property var gradient: visible && available
                ? Utils.buildCanvasGradient(getContext("2d"), root.barColorsCfg.smoothGradient, root.barColors, root.barColorsCfg.colorsOrientation, height, width, circleMode)
                : null
            property var waveFillGradient: visible && available
                ? Utils.buildCanvasGradient(getContext("2d"), root.waveFillColorsCfg.smoothGradient, root.waveFillColors, root.waveFillColorsCfg.colorsOrientation, height, width, circleMode)
                : null
            property var inactiveBlockGradient: visible && available
                ? Utils.buildCanvasGradient(getContext("2d"), root.inactiveBlockColorsCfg.smoothGradient, root.inactiveBlockColors, root.inactiveBlockColorsCfg.colorsOrientation, height, width, circleMode)
                : null

            property bool fixAlign: barWidth % 2 === 0 && centeredBars && root.isWaveMode && !root.fixVertical

            onVisibleChanged: if (visible) requestPaint()
            onWidthChanged: requestPaint()
            onHeightChanged: requestPaint()

            onPaint: {
                const ctx = getContext("2d");
                ctx.reset();
                if (!visible) {
                    return;
                }
                if (fixAlign) {
                    ctx.translate(0.0, 0.5);
                }
                if (root.fixVertical) {
                    ctx.translate(0.0, -0.5);
                }
                switch (visualizerStyle) {
                case Enum.VisualizerStyles.Bars:
                    if (circleMode) {
                        ctx.fillStyle = gradient;
                    } else {
                        ctx.strokeStyle = gradient;
                    }
                    DrawCanvas.bars(ctx, canvas, circleMode);
                    break;
                case Enum.VisualizerStyles.Blocks:
                    DrawCanvas.blocks(ctx, canvas, circleMode);
                    break;
                default:
                    ctx.fillStyle = waveFillGradient;
                    ctx.strokeStyle = gradient;
                    DrawCanvas.wave(ctx, canvas, circleMode);
                    break;
                }
            }
        }
    }

    Shape {
        id: shape
        visible: root.debugMode
        width: root.rendererWidth
        height: shadowWrapper.height
        anchors.centerIn: parent
        ShapePath {
            fillColor: "transparent"
            strokeWidth: 1
            strokeColor: "red"
            strokeStyle: ShapePath.DashLine
            dashPattern: [1, 8]
            startX: 0
            startY: shape.height
            PathLine {
                x: shape.width
                y: shape.height
            }
            PathLine {
                x: shape.width
                y: 0
            }
            PathLine {
                x: 0
                y: 0
            }
            PathLine {
                x: 0
                y: shape.height
            }
        }
        ShapePath {
            fillColor: "transparent"
            strokeWidth: 1
            strokeColor: "red"
            strokeStyle: ShapePath.DashLine
            dashPattern: [1, 8]
            startX: 0
            startY: shape.height / 2
            PathLine {
                x: shape.width
                y: shape.height / 2
            }
        }
        ShapePath {
            fillColor: "transparent"
            strokeWidth: 1
            strokeColor: "red"
            strokeStyle: ShapePath.DashLine
            dashPattern: [1, 8]
            startX: shape.width / 2
            startY: 0
            PathLine {
                x: shape.width / 2
                y: shape.height
            }
        }
    }
}
