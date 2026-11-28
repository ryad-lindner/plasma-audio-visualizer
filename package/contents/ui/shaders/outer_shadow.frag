#version 440

layout(location = 0) in vec2 qt_TexCoord0;
layout(location = 0) out vec4 fragColor;

layout(std140, binding = 0) uniform buf {
    mat4 qt_Matrix;
    float qt_Opacity;
    float shadowH;
    float shadowV;
    float shadowAlpha;
    vec2 sourceSize;
} ubuf;

layout(binding = 1) uniform sampler2D source;

void main() {
    vec4 orig = texture(source, qt_TexCoord0);

    if (ubuf.shadowH < 0.5 && ubuf.shadowV < 0.5) {
        fragColor = orig * ubuf.qt_Opacity;
        return;
    }

    float maxAlpha = orig.a;
    float texelSizeX = 1.0 / ubuf.sourceSize.x;
    float texelSizeY = 1.0 / ubuf.sourceSize.y;

    int shadowHInt = int(ubuf.shadowH);
    for (int dx = -shadowHInt; dx <= shadowHInt; dx++) {
        vec2 offset = vec2(float(dx) * texelSizeX, 0.0);
        vec4 samplePx = texture(source, qt_TexCoord0 + offset);
        maxAlpha = max(maxAlpha, samplePx.a);
    }

    int shadowVInt = int(ubuf.shadowV);
    for (int dy = -shadowVInt; dy <= shadowVInt; dy++) {
        vec2 offset = vec2(0.0, float(dy) * texelSizeY);
        vec4 samplePx = texture(source, qt_TexCoord0 + offset);
        maxAlpha = max(maxAlpha, samplePx.a);
    }

    float shadowStrength = (maxAlpha - orig.a) * ubuf.shadowAlpha;

    vec4 shadow = vec4(0.0, 0.0, 0.0, shadowStrength);
    vec4 result = orig + shadow * (1.0 - orig.a);

    fragColor = result * ubuf.qt_Opacity;
}
