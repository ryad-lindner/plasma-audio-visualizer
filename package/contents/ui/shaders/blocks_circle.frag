#version 440

layout(location = 0) in vec2 qt_TexCoord0;
layout(location = 0) out vec4 fragColor;

layout(std140, binding = 0) uniform buf {
    mat4  qt_Matrix;
    float qt_Opacity;
    float blockHeight;
    float blockSpacing;
    float barCount;
    float spacing;
    float circleSize;
    float drawInactive;
    float radialColors;
    float radialInactiveColors;
    float innerShadowH;
    float shadowAlpha;
    vec2  sourceSize;
} ubuf;

layout(binding = 1) uniform sampler2D dataTex;
layout(binding = 2) uniform sampler2D colorTex;
layout(binding = 3) uniform sampler2D inactiveTex;

const float PI = 3.14159265359;

// dataTex packs value/height as 16 bit: R = high byte, G = low byte
float decodeValue(float col) {
    vec4 t = texture(dataTex, vec2((col + 0.5) / ubuf.barCount, 0.5));
    return (floor(t.r * 255.0 + 0.5) * 256.0 + floor(t.g * 255.0 + 0.5)) / 65535.0;
}

// Rows of annular wedges, same geometry as DrawCanvas.blocksCircle
void main()
{
    vec2 px = qt_TexCoord0 * ubuf.sourceSize - ubuf.sourceSize * 0.5;
    float maxValue = min(ubuf.sourceSize.x, ubuf.sourceSize.y) / 2.0;
    float innerRadius = maxValue * ubuf.circleSize;
    float rowStep = ubuf.blockHeight + ubuf.blockSpacing;
    if (ubuf.barCount < 0.5 || innerRadius <= 0.0 || ubuf.blockHeight < 0.01) {
        fragColor = vec4(0.0);
        return;
    }

    float r = length(px);
    float angleStep = 2.0 * PI / ubuf.barCount;
    float a = mod(atan(px.y, px.x) + PI / 2.0 + 2.0 * PI, 2.0 * PI);
    float col = min(floor(a / angleStep), ubuf.barCount - 1.0);
    float halfAngle = (angleStep - ubuf.spacing / innerRadius) / 2.0;
    float d = abs(a - (col + 0.5) * angleStep);

    float localR = r - innerRadius;
    float row = floor(localR / rowStep);
    float maxBarLength = maxValue * (1.0 - ubuf.circleSize);
    float maxRows = floor((maxBarLength + ubuf.blockSpacing) / rowStep);

    if (d > halfAngle || localR < 0.0 || mod(localR, rowStep) > ubuf.blockHeight || row >= maxRows) {
        fragColor = vec4(0.0);
        return;
    }

    float value = clamp(decodeValue(col) * ubuf.sourceSize.y, 1.0, maxValue);
    float barLength = value / maxValue * maxBarLength;
    float activeRows = floor((barLength + ubuf.blockSpacing) / rowStep);
    bool isActive = row < activeRows;

    vec2 angularUv = vec2((col + 0.5) / ubuf.barCount, 0.5);
    vec2 radialUv = vec2(r / maxValue, 0.5);
    vec4 color;
    if (isActive) {
        color = texture(colorTex, ubuf.radialColors > 0.5 ? radialUv : angularUv);
    } else if (ubuf.drawInactive > 0.5) {
        color = texture(inactiveTex, ubuf.radialInactiveColors > 0.5 ? radialUv : angularUv);
    } else {
        fragColor = vec4(0.0);
        return;
    }

    if (ubuf.innerShadowH > 0.01 && isActive) {
        float halfW = r * sin(halfAngle);
        float distFromEdge = r * sin(halfAngle - d);
        float edgeFactor = clamp(distFromEdge / ubuf.innerShadowH, 0.0, 1.0);
        float darkness = (1.0 - edgeFactor) * ubuf.shadowAlpha;

        float centerProx = clamp(distFromEdge / max(halfW, 1e-3), 0.0, 1.0);
        float highlight = centerProx * centerProx * ubuf.shadowAlpha * 0.25;

        color.rgb = color.rgb * (1.0 - darkness) + vec3(highlight);
    }

    fragColor = vec4(clamp(color.rgb, 0.0, 1.0), color.a) * ubuf.qt_Opacity;
}
