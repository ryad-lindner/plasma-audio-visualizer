#version 440

layout(location = 0) in vec2 qt_TexCoord0;
layout(location = 0) out vec4 fragColor;

layout(std140, binding = 0) uniform buf {
    mat4  qt_Matrix;
    float qt_Opacity;
    float barCount;
    float spacing;
    float circleSize;
    float radialColors;
    float innerShadowH;
    float shadowAlpha;
    vec2  sourceSize;
    float hueShift;
    float motionBlur;
} ubuf;

layout(binding = 1) uniform sampler2D dataTex;
layout(binding = 2) uniform sampler2D colorTex;

// Rotates the HSL hue of a premultiplied color; animated Hue colors move on the GPU instead of rebuilding the color texture
vec3 rgb2hsl(vec3 c) {
    float maxc = max(c.r, max(c.g, c.b));
    float minc = min(c.r, min(c.g, c.b));
    float l = (maxc + minc) * 0.5;
    float d = maxc - minc;
    if (d < 1e-5) {
        return vec3(0.0, 0.0, l);
    }
    float s = d / (1.0 - abs(2.0 * l - 1.0));
    float h;
    if (maxc == c.r) {
        h = mod((c.g - c.b) / d, 6.0);
    } else if (maxc == c.g) {
        h = (c.b - c.r) / d + 2.0;
    } else {
        h = (c.r - c.g) / d + 4.0;
    }
    return vec3(h / 6.0, s, l);
}

vec3 hsl2rgb(vec3 c) {
    vec3 rgb = clamp(abs(mod(c.x * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
    return c.z + c.y * (rgb - 0.5) * (1.0 - abs(2.0 * c.z - 1.0));
}

vec4 shiftHue(vec4 c, float shift) {
    if (shift == 0.0 || c.a <= 0.0) {
        return c;
    }
    vec3 hsl = rgb2hsl(c.rgb / c.a);
    hsl.x = fract(hsl.x + shift);
    return vec4(hsl2rgb(hsl) * c.a, c.a);
}

const float PI = 3.14159265359;

// dataTex packs value/height as 16 bit: R = high byte, G = low byte
float decodeValue(float col) {
    vec4 t = texture(dataTex, vec2((col + 0.5) / ubuf.barCount, 0.5));
    return (floor(t.r * 255.0 + 0.5) * 256.0 + floor(t.g * 255.0 + 0.5)) / 65535.0;
}

// Previous paint's value (B, 8 bit); within its precision of the current one it counts as unchanged, so still bars stay sharp
float decodePrevValue(float col, float current) {
    float prev = floor(texture(dataTex, vec2((col + 0.5) / ubuf.barCount, 0.5)).b * 255.0 + 0.5) / 255.0;
    return abs(prev - current) <= 0.5 / 255.0 ? current : prev;
}

// Annular wedges, same geometry as DrawCanvas.barsCircle
void main() {
    vec2 px = qt_TexCoord0 * ubuf.sourceSize - ubuf.sourceSize * 0.5;
    float maxValue = min(ubuf.sourceSize.x, ubuf.sourceSize.y) / 2.0;
    float innerRadius = maxValue * ubuf.circleSize;
    if (ubuf.barCount < 0.5 || innerRadius <= 0.0) {
        fragColor = vec4(0.0);
        return;
    }

    float r = length(px);
    float angleStep = 2.0 * PI / ubuf.barCount;
    float a = mod(atan(px.y, px.x) + PI / 2.0 + 2.0 * PI, 2.0 * PI);
    float col = min(floor(a / angleStep), ubuf.barCount - 1.0);
    float halfAngle = (angleStep - ubuf.spacing / innerRadius) / 2.0;
    float d = abs(a - (col + 0.5) * angleStep);

    float rawValue = decodeValue(col);
    float value = clamp(rawValue * ubuf.sourceSize.y, 1.0, maxValue);
    float barLength = value * (1.0 - ubuf.circleSize);
    float prevValue = clamp(decodePrevValue(col, rawValue) * ubuf.sourceSize.y, 1.0, maxValue);
    float prevLength = prevValue * (1.0 - ubuf.circleSize);

    // Motion blur: a wedge only changes its length, so the covered shutter fraction falls off linearly
    // from the shorter to the longer end of the last motionBlur part of the frame step
    float startLength = mix(prevLength, barLength, 1.0 - ubuf.motionBlur);
    float loLength = min(startLength, barLength);
    float hiLength = max(startLength, barLength);
    float rel = r - innerRadius;

    if (d > halfAngle || rel < 0.0 || rel > hiLength) {
        fragColor = vec4(0.0);
        return;
    }
    float coverage = rel <= loLength ? 1.0 : (hiLength - rel) / (hiLength - loLength);

    vec2 uv = ubuf.radialColors > 0.5 ? vec2(r / maxValue, 0.5) : vec2((col + 0.5) / ubuf.barCount, 0.5);
    vec4 color = shiftHue(texture(colorTex, uv), ubuf.hueShift);

    if (ubuf.innerShadowH > 0.0) {
        float halfW = r * sin(halfAngle);
        float distFromEdge = r * sin(halfAngle - d);
        float edgeFactor = clamp(distFromEdge / ubuf.innerShadowH, 0.0, 1.0);
        float darkness = (1.0 - edgeFactor) * ubuf.shadowAlpha;

        float centerProx = clamp(distFromEdge / max(halfW, 1e-3), 0.0, 1.0);
        float highlight = centerProx * centerProx * ubuf.shadowAlpha * 0.25;

        color.rgb = color.rgb * (1.0 - darkness) + vec3(highlight);
    }

    fragColor = vec4(clamp(color.rgb, 0.0, 1.0), color.a) * coverage * ubuf.qt_Opacity;
}
