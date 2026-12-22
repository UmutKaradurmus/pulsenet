import { tone } from './post';

export const background = `#version 300 es
precision highp float;
precision highp int;
in vec2 uv;
uniform vec2 extent;
uniform vec2 view;
uniform float time;
uniform float storageScale;
uniform bool direct;
out vec4 frag;
${tone}

float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx)*0.1031);
  p3 += dot(p3,p3.yzx+33.33);
  return fract((p3.x+p3.y)*p3.z);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f*f*(3.0-2.0*f);
  return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x),
             mix(hash21(i+vec2(0,1)),hash21(i+1.0),f.x),f.y);
}
float stars(vec2 p, float density) {
  vec2 cell = floor(p);
  vec2 f = fract(p);
  float id = hash21(cell);
  vec2 centre = 0.14+0.72*vec2(hash21(cell+17.3),hash21(cell+81.7));
  float radius = mix(0.008,0.024,id);
  float aa = max(fwidth(p.x),0.001);
  float d = length(f-centre);
  float star = 1.0-smoothstep(radius,radius+aa,d);
  star += 0.14*exp(-d*28.0);
  return step(density,id)*star*(0.72+0.28*sin(time*0.7+id*97.0));
}
void main() {
  vec2 p = (uv-0.5)*vec2(2.0,-2.0)*extent;
  float r = length(p)/1000.0;
  vec3 c = vec3(0.0023,0.0036,0.0085);
  c += vec3(0.0018,0.004,0.009)*exp(-r*r*1.8);
  if (!direct) {
    vec2 q = p*0.0011;
    float n = noise(q+vec2(time*0.012,0.0));
    float m = noise(q*1.8+vec2(-time*0.008,4.7));
    float cloud = smoothstep(0.29,0.88,n*0.7+m*0.3);
    c += vec3(0.001,0.005,0.022)*cloud;
    float violet = noise(q*0.85+vec2(5.4,time*0.009));
    c += vec3(0.012,0.002,0.022)*smoothstep(0.34,0.91,violet);
  }
  float farStars = stars((p-view*0.15+vec2(time*0.7,0.0))/68.0,0.76);
  float nearStars = stars((p-view*0.36+vec2(-time*1.5,time*0.4))/117.0,0.72);
  c += vec3(0.13,0.2,0.37)*farStars+vec3(0.36,0.46,0.68)*nearStars;
  frag = vec4(direct ? displayColour(c) : c*storageScale,1.0);
}`;

export const gridVertex = `#version 300 es
precision highp float;
precision highp int;
uniform vec2 extent;
uniform vec2 view;
uniform vec2 pulse;
uniform float warp;
uniform vec4 impulses[12];
out vec2 coordinate;
out float displacement;

void main() {
  int cell = gl_VertexID / 6;
  int corner = gl_VertexID - cell*6;
  ivec2 base = ivec2(cell % 64,cell / 64);
  ivec2 offset = ivec2(
    (corner == 1 || corner == 2 || corner == 4) ? 1 : 0,
    (corner == 2 || corner == 4 || corner == 5) ? 1 : 0
  );
  vec2 p = (vec2(base+offset)/64.0*2.0-1.0)*1100.0;
  coordinate = p;
  vec2 delta = vec2(0.0);
  if (warp > 0.0) {
    vec2 towards = pulse-p;
    delta += towards*0.22*exp(-dot(towards,towards)/28000.0);
    for (int i=0; i<12; ++i) {
      vec4 impulse = impulses[i];
      if (impulse.z > 0.0) {
        vec2 v = p-impulse.xy;
        float r = length(v);
        float wave = (r-impulse.w*700.0)/65.0;
        float envelope = exp(-wave*wave)*max(0.0,1.0-impulse.w/1.3);
        delta += v/max(r,1.0)*impulse.z*envelope;
      }
    }
  }
  delta *= warp;
  displacement = length(delta);
  gl_Position = vec4((p+delta+view)/extent*vec2(1.0,-1.0),0.0,1.0);
}`;

export const gridFragment = `#version 300 es
precision highp float;
in vec2 coordinate;
in float displacement;
uniform float time;
uniform float storageScale;
uniform float pixel;
uniform bool direct;
out vec4 frag;
${tone}

float gridLine(vec2 p, float spacing, float width) {
  vec2 v = p/spacing;
  vec2 d = abs(fract(v+0.5)-0.5)/max(fwidth(v),vec2(0.00001));
  return 1.0-smoothstep(width,width+1.0,min(d.x,d.y));
}
float line(float d, float w) {
  return 1.0-smoothstep(w,w+pixel,abs(d));
}
void main() {
  vec2 p = coordinate;
  float r = length(p);
  float fade = 1.0-smoothstep(810.0,1000.0,r);
  float minor = gridLine(p,50.0,0.04);
  float major = gridLine(p,250.0,0.27);
  float energy = (minor*0.03+major*0.075)*fade*(1.0+displacement*0.085);
  vec3 c = vec3(0.19,0.43,1.0)*energy;
  float angle = atan(p.y,p.x+0.00001)/6.2831853;
  float ticks = fract(angle*120.0-time*0.36);
  float longTick = step(0.78,fract(angle*24.0-time*0.072));
  float tick = (1.0-smoothstep(0.055,0.13,abs(ticks-0.5)))
             * smoothstep(974.0-longTick*11.0,978.0-longTick*11.0,r)
             * (1.0-smoothstep(988.0,991.0,r));
  float arc = smoothstep(0.1,0.18,fract(angle*8.0+time*0.025));
  float rim = line(r-997.0,1.2)*0.38+line(r-989.0,0.65)*0.16*arc;
  rim += 0.065*exp(-abs(r-995.0)*0.074)+tick*(0.12+longTick*0.24);
  c += vec3(0.27,0.48,1.0)*rim;
  frag = vec4(direct ? displayColour(c) : c*storageScale,0.0);
}`;
