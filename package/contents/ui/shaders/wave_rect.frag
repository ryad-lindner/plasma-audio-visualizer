#version 440

layout(location = 0) in vec2 qt_TexCoord0;
layout(location = 0) out vec4 fragColor;

layout(std140, binding = 0) uniform buf {
    mat4  qt_Matrix;
    float qt_Opacity;
    float barWidth;
    float barCount;
    float centeredBars;
    float fillWave;
    float innerShadowH;
    float shadowAlpha;
    vec2  sourceSize;
} ubuf;

layout(binding = 1) uniform sampler2D dataTex;
layout(binding = 2) uniform sampler2D colorTex;
layout(binding = 3) uniform sampler2D waveFillTex;

float sdSegment(vec2 p, vec2 a, vec2 b) {
    vec2 pa = p - a, ba = b - a;
    float t = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-10), 0.0, 1.0);
    return length(pa - ba * t);
}

float sdQuadBezier(vec2 p, vec2 A, vec2 B, vec2 C) {
    vec2 aa = B - A;
    vec2 bb = A - 2.0 * B + C;
    float bb2 = dot(bb, bb);
    if (bb2 < 1e-6) return sdSegment(p, A, C);

    float kk = 1.0 / bb2;
    float kx = kk * dot(aa, bb);
    float ky = kk * (2.0 * dot(aa, aa) + dot(A - p, bb)) / 3.0;
    float kz = kk * dot(A - p, aa);

    float pp = ky - kx * kx;
    float q  = kx * (2.0 * kx * kx - 3.0 * ky) + kz;
    float p3 = pp * pp * pp;
    float h  = q * q + 4.0 * p3;

    vec2 c2 = aa * 2.0;
    float res;
    if (h >= 0.0) {
        float sh = sqrt(h);
        vec2 x = (vec2(sh, -sh) - q) * 0.5;
        vec2 uv = sign(x) * pow(abs(x), vec2(1.0 / 3.0));
        float t = clamp(uv.x + uv.y - kx, 0.0, 1.0);
        vec2 qp = A + (c2 + bb * t) * t - p;
        res = dot(qp, qp);
    } else {
        float z = sqrt(-pp);
        float v = acos(clamp(q / (pp * z * 2.0), -1.0, 1.0)) / 3.0;
        float m = cos(v), n = sin(v) * 1.732050808;
        vec3 tv = vec3(m + m, -n - m, n - m) * z - kx;
        tv = clamp(tv, 0.0, 1.0);
        vec2 qp;
        qp = A + (c2 + bb * tv.x) * tv.x - p; res = dot(qp, qp);
        qp = A + (c2 + bb * tv.y) * tv.y - p; res = min(res, dot(qp, qp));
        qp = A + (c2 + bb * tv.z) * tv.z - p; res = min(res, dot(qp, qp));
    }
    return sqrt(res);
}

// dataTex packs value/height as 16 bit: R = high byte, G = low byte
float decodeValue(float i) {
    vec4 t = texture(dataTex, vec2((i + 0.5) / ubuf.barCount, 0.5));
    return (floor(t.r * 255.0 + 0.5) * 256.0 + floor(t.g * 255.0 + 0.5)) / 65535.0;
}

float waveY(float norm, float yBottom) {
    return yBottom - norm * (yBottom - ubuf.barWidth);
}

vec2 getPoint(int i, float step_, float yBottom) {
    return vec2(float(i) * step_, waveY(decodeValue(float(i)), yBottom));
}

// Segment s of the Canvas path in DrawCanvas.waveRect: a line from P0 to mid(P0,P1),
// then quadratics through P_s between midpoints; the last one ends on P_{N-1}.
void getSegment(int s, int N, float step_, float yBottom, out vec2 A, out vec2 B, out vec2 C) {
    vec2 Ps = getPoint(s, step_, yBottom);
    if (s == 0) {
        C = (Ps + getPoint(1, step_, yBottom)) * 0.5;
        A = Ps;
        B = (A + C) * 0.5;
        return;
    }
    if (s >= N - 1) {
        A = Ps; B = Ps; C = Ps;
        return;
    }
    A = (getPoint(s - 1, step_, yBottom) + Ps) * 0.5;
    B = Ps;
    C = (s == N - 2) ? getPoint(N - 1, step_, yBottom) : (Ps + getPoint(s + 1, step_, yBottom)) * 0.5;
}

// y of the curve at x, solving x(t) of the quadratic segment for t in [0,1]
float curveYAt(float x, vec2 A, vec2 B, vec2 C) {
    float a = A.x - 2.0 * B.x + C.x;
    float b = 2.0 * (B.x - A.x);
    float c = A.x - x;
    float t;
    if (abs(a) < 1e-6) {
        t = abs(b) < 1e-6 ? 0.0 : -c / b;
    } else {
        t = (-b + sqrt(max(b * b - 4.0 * a * c, 0.0))) / (2.0 * a);
    }
    t = clamp(t, 0.0, 1.0);
    return mix(mix(A.y, B.y, t), mix(B.y, C.y, t), t);
}

void main() {
    if (ubuf.barCount < 1.5) { fragColor = vec4(0.0); return; }

    int N = int(ubuf.barCount);
    float step_ = ubuf.sourceSize.x / max(ubuf.barCount - 1.0, 1.0);
    float yBottom = (ubuf.centeredBars > 0.5)
        ? ubuf.sourceSize.y * 0.5
        : ubuf.sourceSize.y - ubuf.barWidth * 0.5;
    float halfW = ubuf.barWidth * 0.5;

    float xPx = qt_TexCoord0.x * ubuf.sourceSize.x;
    float yPx = qt_TexCoord0.y * ubuf.sourceSize.y;
    vec2  px  = vec2(xPx, yPx);

    int seg = int(round(xPx / step_));

    // a thick stroke can reach further than the adjacent segments on steep slopes
    int reach = min(int(ceil(halfW / step_)) + 1, 16);
    float minDist = 1e9;
    for (int di = -reach; di <= reach; di++) {
        int s = clamp(seg + di, 0, N - 1);
        vec2 A, B, C;
        getSegment(s, N, step_, yBottom, A, B, C);
        minDist = min(minDist, sdQuadBezier(px, A, B, C));
    }

    bool inStroke = minDist < halfW;

    bool inFill = false;
    if (ubuf.fillWave > 0.5 && !inStroke) {
        float yFillBottom = (ubuf.centeredBars > 0.5) ? yBottom : ubuf.sourceSize.y;
        vec2 A, B, C;
        getSegment(clamp(seg, 0, N - 2), N, step_, yBottom, A, B, C);
        inFill = yPx > curveYAt(xPx, A, B, C) && yPx < yFillBottom;
    }

    if (!inStroke && !inFill) { fragColor = vec4(0.0); return; }

    vec4 color = inStroke
        ? texture(colorTex,    qt_TexCoord0)
        : texture(waveFillTex, qt_TexCoord0);

    vec3 rgb = color.rgb;

    if (inStroke && ubuf.innerShadowH > 0.01) {
        float distFromEdge = halfW - minDist;
        float edgeFactor   = clamp(distFromEdge / ubuf.innerShadowH, 0.0, 1.0);
        float darkness     = (1.0 - edgeFactor) * ubuf.shadowAlpha;

        float posNorm   = (minDist + halfW) / ubuf.barWidth;
        float centerProx = 1.0 - abs(posNorm - 0.5) * 2.0;
        float highlight  = centerProx * centerProx * ubuf.shadowAlpha * 0.25;

        rgb = rgb * (1.0 - darkness) + vec3(highlight);
    }

    fragColor = vec4(clamp(rgb, 0.0, 1.0), color.a) * ubuf.qt_Opacity;
}
