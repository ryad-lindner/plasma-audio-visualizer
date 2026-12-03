#version 440

layout(location = 0) in vec2 qt_TexCoord0;
layout(location = 0) out vec4 fragColor;

layout(std140, binding = 0) uniform buf {
    mat4  qt_Matrix;
    float qt_Opacity;
    float blockWidth;
    float blockHeight;
    float blockSpacing;
    float columnSpacing;
    float barCount;
    float centeredBars;
    float drawInactive;
    float innerShadowH;
    float shadowAlpha;
    vec2  sourceSize;
    float hueShift;
    float inactiveHueShift;
} ubuf;

layout(binding = 1) uniform sampler2D dataTex;
layout(binding = 2) uniform sampler2D colorTex;
layout(binding = 3) uniform sampler2D inactiveTex;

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
float decodeValue(float col) {
    vec4 t = texture(dataTex, vec2((col + 0.5) / ubuf.barCount, 0.5));
    return (floor(t.r * 255.0 + 0.5) * 256.0 + floor(t.g * 255.0 + 0.5)) / 65535.0;
}

void main()
{
    float H = ubuf.sourceSize.y;
    if (ubuf.barCount < 0.5 || ubuf.blockWidth < 0.01 || ubuf.blockHeight < 0.01 || H < 0.01) {
        fragColor = vec4(0.0);
        return;
    }

    float xPx = qt_TexCoord0.x * ubuf.sourceSize.x;
    float yTop = qt_TexCoord0.y * H;

    float colCycle = ubuf.blockWidth + ubuf.columnSpacing;
    float col = floor(xPx / colCycle);
    float posInCol = mod(xPx, colCycle);
    if (posInCol >= ubuf.blockWidth || col >= ubuf.barCount) {
        fragColor = vec4(0.0);
        return;
    }

    float rowStep = ubuf.blockHeight + ubuf.blockSpacing;
    float totalRows = floor((H + ubuf.blockSpacing) / rowStep);
    // odd row count keeps centered mode symmetric; applied in both modes like the Canvas renderer
    if (totalRows > 1.0 && mod(totalRows, 2.0) == 0.0) {
        totalRows -= 1.0;
    }

    float activeRows = floor(decodeValue(col) * totalRows);
    bool isActive;

    if (ubuf.centeredBars > 0.5) {
        float centerY = H / 2.0;
        float halfRows = floor(totalRows / 2.0);
        float row = floor((yTop - centerY) / rowStep + 0.5);
        if (abs(row) > halfRows || abs(yTop - (centerY + row * rowStep)) >= ubuf.blockHeight / 2.0) {
            fragColor = vec4(0.0);
            return;
        }
        isActive = abs(row) < ceil(activeRows / 2.0);
    } else {
        float yBottom = H - yTop;
        float row = floor(yBottom / rowStep);
        if (mod(yBottom, rowStep) >= ubuf.blockHeight || row >= totalRows) {
            fragColor = vec4(0.0);
            return;
        }
        isActive = row < activeRows;
    }

    vec4 color;
    if (isActive) {
        color = shiftHue(texture(colorTex, qt_TexCoord0), ubuf.hueShift);
    } else if (ubuf.drawInactive > 0.5) {
        color = shiftHue(texture(inactiveTex, qt_TexCoord0), ubuf.inactiveHueShift);
    } else {
        fragColor = vec4(0.0);
        return;
    }

    vec3 rgb = color.rgb;

    if (ubuf.innerShadowH > 0.01 && isActive) {
        float distFromEdge = min(posInCol, ubuf.blockWidth - posInCol);
        float edgeFactor = clamp(distFromEdge / ubuf.innerShadowH, 0.0, 1.0);
        float darkness = (1.0 - edgeFactor) * ubuf.shadowAlpha;

        float posNorm = posInCol / ubuf.blockWidth;
        float centerProx = 1.0 - abs(posNorm - 0.5) * 2.0;
        float highlight = centerProx * centerProx * ubuf.shadowAlpha * 0.25;

        rgb = rgb * (1.0 - darkness) + vec3(highlight);
    }

    fragColor = vec4(clamp(rgb, 0.0, 1.0), color.a) * ubuf.qt_Opacity;
}
