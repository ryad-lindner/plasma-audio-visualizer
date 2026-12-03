#version 440

layout(location = 0) in vec2 qt_TexCoord0;
layout(location = 0) out vec4 fragColor;

layout(std140, binding = 0) uniform buf {
    mat4  qt_Matrix;
    float qt_Opacity;
    float barWidth;
    float spacing;
    float barCount;
    float centeredBars;
    float roundedBars;
    float innerShadowH;
    float innerShadowV;
    float shadowAlpha;
    vec2  sourceSize;
    float hueShift;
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

// dataTex packs value/height as 16 bit: R = high byte, G = low byte
float decodeValue(float barIndex) {
    vec4 t = texture(dataTex, vec2((barIndex + 0.5) / ubuf.barCount, 0.5));
    return (floor(t.r * 255.0 + 0.5) * 256.0 + floor(t.g * 255.0 + 0.5)) / 65535.0;
}

float sdCapsule(vec2 p, vec2 a, vec2 b, float r) {
    vec2 pa = p - a;
    vec2 ba = b - a;
    float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-10), 0.0, 1.0);
    return length(pa - ba * h) - r;
}

void main() {
    float xPx = qt_TexCoord0.x * ubuf.sourceSize.x;
    float yPx = (1.0 - qt_TexCoord0.y) * ubuf.sourceSize.y;

    float cycle = ubuf.barWidth + ubuf.spacing;
    float barIndex = floor(xPx / cycle);
    float posInCycle = mod(xPx, cycle);

    if (posInCycle >= ubuf.barWidth) {
        fragColor = vec4(0.0);
        return;
    }

    if (barIndex >= ubuf.barCount || barIndex < 0.0) {
        fragColor = vec4(0.0);
        return;
    }

    float norm = clamp(decodeValue(barIndex), 1.0 / ubuf.sourceSize.y, 1.0);
    float barHeightPx = norm * ubuf.sourceSize.y;

    bool insideBar = false;
    float sdf = 0.0;

    float localX = posInCycle - ubuf.barWidth / 2.0;
    float radius = ubuf.barWidth / 2.0;

    if (ubuf.roundedBars < 0.5) {
        if (ubuf.centeredBars < 0.5) {
            insideBar = (yPx >= 0.0 && yPx < barHeightPx);
        } else {
            float centerY = ubuf.sourceSize.y / 2.0;
            float halfHeight = barHeightPx / 2.0;
            insideBar = (abs(yPx - centerY) < halfHeight);
        }
    } else {
        // Rounded capsule tips, same geometry as the Canvas renderer (line with round caps)
        float lineLen = norm * (ubuf.sourceSize.y - ubuf.barWidth);
        if (ubuf.centeredBars < 0.5) {
            sdf = sdCapsule(vec2(localX, yPx), vec2(0.0, radius), vec2(0.0, radius + lineLen), radius);
        } else {
            float centerY = ubuf.sourceSize.y / 2.0;
            float halfLen = lineLen / 2.0;
            sdf = sdCapsule(vec2(localX, yPx), vec2(0.0, centerY - halfLen), vec2(0.0, centerY + halfLen), radius);
        }
        insideBar = (sdf <= 0.0);
    }

    if (!insideBar) {
        fragColor = vec4(0.0);
        return;
    }

    // Sample base color — centered bars mirror gradient from center outward so both
    // halves share the same color progression and the bar base never hits a dark midpoint
    float colorY = (ubuf.centeredBars > 0.5)
        ? abs(qt_TexCoord0.y - 0.5) * 2.0
        : qt_TexCoord0.y;
    vec4 barColor = shiftHue(texture(colorTex, vec2(qt_TexCoord0.x, colorY)), ubuf.hueShift);

    if (ubuf.innerShadowH > 0.0) {
        float distFromEdge = min(posInCycle, ubuf.barWidth - posInCycle);
        float edgeFactor = clamp(distFromEdge / ubuf.innerShadowH, 0.0, 1.0);
        float darkness = (1.0 - edgeFactor) * ubuf.shadowAlpha;

        float posNorm = posInCycle / ubuf.barWidth;
        float centerProx = 1.0 - abs(posNorm - 0.5) * 2.0;
        float highlight = centerProx * centerProx * ubuf.shadowAlpha * 0.25;

        barColor.rgb = barColor.rgb * (1.0 - darkness) + vec3(highlight);
    }

    if (ubuf.innerShadowV > 0.0) {
        float shadowRange = ubuf.innerShadowV * 2.0;
        float tipShade = ubuf.shadowAlpha * 0.85;
        bool rounded = ubuf.roundedBars > 0.5;
        float lineLen = norm * (ubuf.sourceSize.y - ubuf.barWidth);
        if (ubuf.centeredBars < 0.5) {
            float top = rounded ? 2.0 * radius + lineLen : barHeightPx;
            float dist = top - yPx;
            if (dist >= 0.0 && dist < shadowRange) {
                barColor.rgb *= 1.0 - (1.0 - dist / shadowRange) * tipShade;
            }
        } else {
            // each half only shades its own tip so the center pixel is never darkened twice
            float centerY = ubuf.sourceSize.y / 2.0;
            float halfHeight = rounded ? lineLen / 2.0 + radius : barHeightPx / 2.0;
            float range = min(shadowRange, halfHeight);
            float dist = yPx >= centerY ? (centerY + halfHeight) - yPx : yPx - (centerY - halfHeight);
            if (dist >= 0.0 && dist < range) {
                barColor.rgb *= 1.0 - (1.0 - dist / range) * tipShade;
            }
        }
    }

    fragColor = vec4(clamp(barColor.rgb, 0.0, 1.0), barColor.a) * ubuf.qt_Opacity;
}
