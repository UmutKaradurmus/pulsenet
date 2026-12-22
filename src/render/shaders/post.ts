export const fullscreen = `#version 300 es
precision highp float;
precision highp int;
out vec2 uv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  uv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

export const tone = `
vec3 displayColour(vec3 x) {
  x = max(x, vec3(0.0));
  vec3 mapped = (x * (2.51*x + 0.03)) / (x * (2.43*x + 0.59) + 0.14);
  return pow(clamp(mapped, 0.0, 1.0), vec3(0.454545));
}
`;

export const downsample = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
in vec2 uv;
uniform sampler2D source;
uniform vec2 texel;
uniform bool firstLevel;
uniform float storageScale;
out vec4 frag;

vec3 sampleAt(float x, float y) {
  return texture(source, uv + vec2(x,y)*texel).rgb / storageScale;
}

vec3 groupAverage(vec3 a, vec3 b, vec3 c, vec3 d) {
  vec3 s = (a+b+c+d)*0.25;
  if (firstLevel) {
    float l = dot(s, vec3(0.2126,0.7152,0.0722));
    s /= 1.0 + 0.18*l;
  }
  return s;
}

void main() {
  vec3 a = sampleAt(-2.0, 2.0);
  vec3 b = sampleAt( 0.0, 2.0);
  vec3 c = sampleAt( 2.0, 2.0);
  vec3 d = sampleAt(-2.0, 0.0);
  vec3 e = sampleAt( 0.0, 0.0);
  vec3 f = sampleAt( 2.0, 0.0);
  vec3 g = sampleAt(-2.0,-2.0);
  vec3 h = sampleAt( 0.0,-2.0);
  vec3 i = sampleAt( 2.0,-2.0);
  vec3 j = sampleAt(-1.0, 1.0);
  vec3 k = sampleAt( 1.0, 1.0);
  vec3 l = sampleAt(-1.0,-1.0);
  vec3 m = sampleAt( 1.0,-1.0);
  vec3 colour = groupAverage(j,k,l,m)*0.5;
  colour += (groupAverage(a,b,d,e) + groupAverage(b,c,e,f)
           + groupAverage(d,e,g,h) + groupAverage(e,f,h,i))*0.125;
  if (firstLevel) {
    float brightness = max(colour.r,max(colour.g,colour.b));
    float soft = clamp(brightness - 0.8 + 0.5, 0.0, 1.0);
    soft = soft*soft / 2.0;
    colour *= max(soft,brightness-0.8) / max(brightness,0.0001);
  }
  frag = vec4(colour*storageScale,1.0);
}`;

export const upsample = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 uv;
uniform sampler2D source;
uniform vec2 texel;
out vec4 frag;

vec3 tap(float x, float y) {
  return texture(source,uv+vec2(x,y)*texel).rgb;
}
void main() {
  vec3 c = tap(0.0,0.0)*4.0;
  c += 2.0*(tap(-1.0,0.0)+tap(1.0,0.0)+tap(0.0,-1.0)+tap(0.0,1.0));
  c += tap(-1.0,-1.0)+tap(1.0,-1.0)+tap(-1.0,1.0)+tap(1.0,1.0);
  frag = vec4(c*(0.72/16.0),0.0);
}`;

export const composite = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 uv;
uniform sampler2D scene;
uniform sampler2D bloom;
uniform float storageScale;
uniform float chroma;
uniform float flash;
uniform vec2 aspect;
out vec4 frag;
${tone}
void main() {
  vec2 p = uv - 0.5;
  vec2 radial = p * aspect;
  float r2 = dot(radial,radial);
  vec2 offset = p * min(r2,0.8) * chroma * 0.035;
  vec3 c = texture(scene,uv).rgb;
  if (chroma > 0.0001) {
    c.r = texture(scene,uv+offset).r;
    c.b = texture(scene,uv-offset).b;
  }
  c = (c + texture(bloom,uv).rgb*0.7)/storageScale;
  c *= 1.0 - 0.30*smoothstep(0.12,0.68,r2);
  c = displayColour(c);
  c = mix(c,vec3(1.0,0.8,0.91),flash);
  float noise = fract(52.9829189*fract(dot(gl_FragCoord.xy,
                      vec2(0.06711056,0.00583715))));
  frag = vec4(c+(noise-0.5)/255.0,1.0);
}`;

export const flashOverlay = `#version 300 es
precision highp float;
uniform float flash;
out vec4 frag;
void main() {
  frag = vec4(vec3(1.0,0.8,0.91)*flash,flash);
}`;
