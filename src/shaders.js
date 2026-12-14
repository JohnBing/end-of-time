export const noiseGLSL = /* glsl */`
  float hash(vec3 p) {
    p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3)); p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float noise(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x),
      mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
      mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p) {
    float f = 0.0; float a = 0.5;
    for (int i = 0; i < 4; i++) { f += a * noise(p); p = p * 2.03 + 4.13; a *= 0.5; }
    return f;
  }
`;

export const diskVertex = /* glsl */`
  varying vec3 vLocal;
  void main() { vLocal = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;

export const diskFragment = /* glsl */`
  uniform float uTime; uniform float uEnergy;
  uniform vec3 uColor; uniform vec3 uHot;
  varying vec3 vLocal;
  ${noiseGLSL}
  void main() {
    float r = length(vLocal.xy);
    float a = atan(vLocal.y, vLocal.x);
    float spiral = a + uTime * 0.14 / pow(r * 0.2, 1.5) - r * 1.15;
    vec3 p = vec3(cos(spiral) * r * 1.7, sin(spiral) * r * 1.7, r * 2.6);
    float n = fbm(p);
    float streaks = noise(vec3(r * 37.0, cos(spiral) * 3.0, sin(spiral) * 3.0));
    float threads = pow(0.5 + 0.5 * sin(r * 105.0 + n * 9.0), 5.0);
    float inner = exp(-pow((r - 2.49) * 3.6, 2.0));
    float falloff = exp(-(r - 2.5) * 0.54);
    float edge = smoothstep(2.22, 2.55, r) * (1.0 - smoothstep(5.0, 7.3, r));
    float detail = (0.3 + n * 1.3 + streaks * 0.5 + threads * 0.7);
    float bands = 0.5 + 0.5 * sin(r * 9.0 + n * 2.0);
    float doppler = 0.7 + 0.6 * sin(a + 0.6);
    float power = (detail * falloff * (0.5 + bands * 0.55) + inner * 1.8) * doppler;
    vec3 color = mix(uColor, uHot, clamp(inner * 0.7 + pow(n, 2.0), 0.0, 1.0));
    color *= power * (1.35 + uEnergy * 1.1);
    float opacity = clamp(edge * (falloff * 0.8 + inner), 0.0, 0.97);
    gl_FragColor = vec4(color, opacity);
  }
`;

export const coreVertex = /* glsl */`
  varying vec3 vNormal; varying vec3 vView;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal); vView = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;
export const coreFragment = /* glsl */`
  uniform vec3 uColor; uniform float uEnergy;
  varying vec3 vNormal; varying vec3 vView;
  void main() {
    float fresnel = 1.0 - max(dot(normalize(vNormal), normalize(vView)), 0.0);
    float rim = pow(fresnel, 14.0);
    float halo = pow(fresnel, 5.0);
    vec3 color = vec3(0.0002,0.0005,0.0008) + uColor * (rim * 2.7 + halo * 0.042) * (1.0 + uEnergy);
    gl_FragColor = vec4(color, 1.0);
  }
`;

export const haloFragment = /* glsl */`
  uniform vec3 uColor; uniform float uEnergy;
  varying vec3 vLocal;
  void main() {
    float r = length(vLocal.xy);
    float a = atan(vLocal.y, vLocal.x);
    float ring = exp(-abs(r - 2.175) * 65.0);
    float haze = exp(-abs(r - 2.22) * 5.0) * 0.13;
    float thin = exp(-abs(r - 2.29) * 95.0) * 0.27;
    float glow = (ring + haze + thin) * smoothstep(2.12, 2.18, r);
    float side = 0.65 + 0.35 * sin(a * 2.0 + 0.8);
    gl_FragColor = vec4(uColor * (1.6 + uEnergy * 2.0), glow * side);
  }
`;

export const dustVertex = /* glsl */`
  uniform float uTime; uniform float uPixelRatio; uniform float uEnergy;
  attribute vec4 aOrbit; attribute float aSize;
  varying float vAlpha; varying float vHeat;
  void main() {
    float r = aOrbit.x;
    float a = aOrbit.y + uTime * aOrbit.w;
    float pulse = uEnergy * sin(r * 0.8 - uTime) * 0.12;
    vec3 p = vec3(cos(a) * (r + pulse), aOrbit.z + sin(a * 3.0 + r) * 0.04, sin(a) * (r + pulse));
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(aSize * uPixelRatio * (95.0 / -mv.z), 0.6, 6.0);
    vAlpha = (0.3 + aSize * 0.23) * (1.0 - smoothstep(5.0, 16.0, r));
    vHeat = 1.0 - smoothstep(2.5, 9.0, r);
  }
`;
export const dustFragment = /* glsl */`
  uniform vec3 uColor; uniform vec3 uHot;
  varying float vAlpha; varying float vHeat;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    float glow = pow(1.0 - d * 2.0, 2.0);
    gl_FragColor = vec4(mix(uColor, uHot, vHeat * 0.7) * 1.8, glow * vAlpha);
  }
`;

export const starVertex = /* glsl */`
  uniform float uTime; uniform float uPixelRatio;
  attribute float aSize; attribute vec3 color;
  varying vec3 vColor; varying float vAlpha;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = aSize * uPixelRatio;
    vColor = color;
    vAlpha = 0.5 + 0.25 * sin(uTime * 0.32 + position.x * 3.0);
  }
`;
export const starFragment = /* glsl */`
  varying vec3 vColor; varying float vAlpha;
  void main() {
    vec2 p = gl_PointCoord - 0.5; float d = length(p);
    float star = exp(-d * 9.0);
    gl_FragColor = vec4(vColor, star * vAlpha);
  }
`;

export const skyVertex = /* glsl */`
  varying vec3 vPosition;
  void main() { vPosition = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
`;
export const skyFragment = /* glsl */`
  varying vec3 vPosition; uniform vec3 uColor;
  ${noiseGLSL}
  void main() {
    vec3 p = normalize(vPosition);
    float clouds = fbm(p * 5.0 + vec3(4,9,2));
    float fine = fbm(p * 13.0 + clouds);
    float band = exp(-abs(p.y * 1.2 + p.x * 0.45 - 0.08) * 4.0);
    float dust = pow(clouds * fine * 1.5, 2.0) * band;
    vec3 color = vec3(0.003,0.008,0.011) + vec3(0.024,0.055,0.060) * dust;
    color += uColor * pow(fine, 4.0) * band * 0.012;
    gl_FragColor = vec4(color,1.0);
  }
`;

export const finishShader = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uWarp: { value: 0 }, uMobile: { value: 0 } },
  vertexShader: /* glsl */`varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform float uTime; uniform float uWarp; uniform float uMobile;
    varying vec2 vUv;
    void main() {
      vec2 center = mix(vec2(0.61,0.53),vec2(0.5,0.5),uMobile);
      vec2 radial = vUv - center;
      vec2 offset = radial * (0.0012 + uWarp * 0.018);
      vec3 color;
      color.r = texture2D(tDiffuse, vUv + offset).r;
      color.g = texture2D(tDiffuse, vUv).g;
      color.b = texture2D(tDiffuse, vUv - offset).b;
      float vignette = 1.0 - smoothstep(0.25,0.85,length((vUv-0.5)*vec2(1.0,0.85))) * 0.52;
      float leftShade = mix(smoothstep(0.05,0.5,vUv.x)*0.5+0.5,1.0,uMobile);
      color *= vignette * leftShade;
      gl_FragColor = vec4(color,1.0);
    }
  `,
};
