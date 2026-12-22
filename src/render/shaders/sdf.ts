import { Shape as S } from '../batch';
import { tone } from './post';

export const vertex = `#version 300 es
precision highp float;
precision highp int;
layout(location=0) in vec4 positionSize;
layout(location=1) in vec4 params;
layout(location=2) in vec4 tint;
layout(location=3) in vec4 effect;
uniform vec2 extent;
uniform vec2 view;
uniform float pixel;
out vec2 local;
flat out vec2 size;
flat out float padding;
flat out int shape;
flat out vec4 attributes;
flat out mediump vec4 colour;
flat out mediump vec2 effects;

void main() {
  shape = int(params.y+0.5);
  size = positionSize.zw;
  float pad = min(30.0,13.0+size.y*0.5)+pixel*1.5;
  if (shape == ${S.Link} || shape == ${S.Thread}) pad = 19.0+pixel;
  if (shape == ${S.Core} || shape == ${S.Node}) pad = 33.0+pixel;
  if (shape == ${S.Firewall}) pad = 7.0+pixel;
  if (shape == ${S.Crawler} || shape == ${S.Trojan} || shape == ${S.Hydra}
      || shape == ${S.Pulse} || shape == ${S.Elite} || shape == ${S.Rootkit}
      || shape == ${S.Phantom} || shape == ${S.Medic}) pad += size.y*0.55;
  padding = pad;
  vec2 corner = vec2(float(gl_VertexID & 1),float(gl_VertexID >> 1))*2.0-1.0;
  local = corner*(size+pad);
  float c = cos(params.x), s = sin(params.x);
  vec2 p = positionSize.xy+mat2(c,s,-s,c)*local+view;
  gl_Position = vec4(p/extent*vec2(1.0,-1.0),0.0,1.0);
  colour = tint;
  attributes = vec4(params.zw,effect.zw);
  effects = effect.xy;
}`;

export const fragment = `#version 300 es
precision highp float;
precision highp int;
in vec2 local;
flat in vec2 size;
flat in float padding;
flat in int shape;
flat in vec4 attributes;
flat in mediump vec4 colour;
flat in mediump vec2 effects;
uniform float time;
uniform float pixel;
uniform float storageScale;
uniform bool direct;
out vec4 frag;
const float PI = 3.14159265359;
const float TAU = 6.28318530718;
${tone}

mat2 rot(float a) {
  float c=cos(a),s=sin(a);
  return mat2(c,s,-s,c);
}
float mask(float d) {
  return 1.0-smoothstep(-pixel*0.5,pixel*0.5,d);
}
float stroke(float d,float width) {
  return mask(abs(d)-width);
}
float angleOf(vec2 p) {
  return atan(p.y,p.x+0.000001);
}
float polygon(vec2 p,float n,float radius) {
  float sector=TAU/n;
  float a=mod(angleOf(p)+sector*0.5,sector)-sector*0.5;
  return cos(a)*length(p)-radius*cos(PI/n);
}
float segment(vec2 p,vec2 a,vec2 b) {
  vec2 ab=b-a;
  float h=clamp(dot(p-a,ab)/max(dot(ab,ab),0.00001),0.0,1.0);
  return length(p-a-h*ab);
}
float capsule(vec2 p,float halfLength,float radius) {
  return length(vec2(max(abs(p.x)-halfLength,0.0),p.y))-radius;
}
float smoothMin(float a,float b,float k) {
  float h=max(k-abs(a-b),0.0)/k;
  return min(a,b)-h*h*k*0.25;
}
float cross2(vec2 a,vec2 b) {
  return a.x*b.y-a.y*b.x;
}
float triangle(vec2 p,vec2 a,vec2 b,vec2 c) {
  float d=min(segment(p,a,b),min(segment(p,b,c),segment(p,c,a)));
  float s=sign(cross2(b-a,c-a));
  float side=min(cross2(b-a,p-a)*s,min(cross2(c-b,p-b)*s,cross2(a-c,p-c)*s));
  return side>=0.0 ? -d : d;
}
float honey(vec2 p) {
  vec2 period=vec2(1.7320508,1.0);
  vec2 a=mod(p,period)-period*0.5;
  vec2 b=mod(p+period*0.5,period)-period*0.5;
  vec2 q=abs(dot(a,a)<dot(b,b) ? a : b);
  return max(q.y,dot(q,vec2(0.8660254,0.5)));
}
float arcMask(float a,float turns,float phase,float fraction) {
  return 1.0-smoothstep(fraction-0.015,fraction+0.015,fract(a*turns+phase));
}
void emitColour(vec3 c,float alpha,float additive) {
  alpha=clamp(alpha*colour.a,0.0,1.0);
  if (direct) c=displayColour(c);
  else c*=storageScale;
  frag=vec4(c*alpha,alpha*(1.0-additive));
}

void main() {
  vec2 p=local;
  float r=size.y;
  float l=length(p);
  float a=fract(angleOf(p)/TAU+0.25);
  float u=attributes.x,v=attributes.y,w=attributes.z,seed=attributes.w;
  float t=time+seed*0.017;
  vec3 ink=colour.rgb;
  float d=l-r;
  float detail=0.0;
  float brightness=1.0;
  float opacity=1.0;
  float rimWidth=max(1.35,pixel*0.62);
  float hit=0.0;
  vec3 light=vec3(0.0);
  bool solid=false;
  vec2 border=size+padding-abs(p);
  float edge=smoothstep(0.0,padding,min(border.x,border.y));

  if (shape == ${S.Spark} || shape == ${S.Bolt}) {
    d=capsule(p,max(0.0,size.x-r),r);
    solid=true;
    light=vec3(1.7)*mask(d+r*0.43);
  } else if (shape == ${S.Shard}) {
    d=polygon(-p,3.0,r);
    solid=true;
  } else if (shape == ${S.Smoke}) {
    emitColour(ink,exp(-dot(p,p)/max(1.0,r*r)*2.7),1.0);
    return;
  } else if (shape == ${S.Ring} || shape == ${S.Wave}) {
    float band=stroke(l-r,max(1.4,pixel*0.75));
    if (shape == ${S.Wave}) {
      band+=0.45*stroke(l-r+12.0,1.5);
      band+=0.38*exp(-abs(l-r)*0.09);
    }
    emitColour(ink*1.35,band,1.0);
    return;
  } else if (shape == ${S.Heal}) {
    float mist=exp(-abs(d)*0.095);
    float band=0.45*stroke(d,1.8)+0.38*mist;
    band+=0.16*stroke(d+9.0,1.1)*arcMask(a,8.0,-t*0.4,0.5);
    emitColour(ink,band*edge,1.0);
    return;
  } else if (shape == ${S.Blast}) {
    float outer=stroke(d,2.7)+0.45*exp(-abs(d)*0.14);
    float inner=stroke(l-r*0.72,2.0)+0.28*exp(-abs(l-r*0.72)*0.12);
    vec3 flare=ink*outer+vec3(3.0,1.4,0.35)*inner;
    flare+=ink*mask(d)*0.13*(1.0-u);
    emitColour(flare,edge,1.0);
    return;
  } else if (shape == ${S.Danger}) {
    float progress=clamp(u,0.0,1.0);
    float band=stroke(d,1.7)*(0.35+0.65*arcMask(a,1.0,0.0,progress));
    float front=stroke(l-r*progress,1.6);
    float fill=mask(l-r*progress)*(0.055+0.115*progress);
    float ticks=stroke(d+6.0,1.1)*arcMask(a,24.0,0.0,0.25);
    float haze=exp(-abs(d)*0.13)*0.2;
    emitColour(ink,band+front*0.58+fill+ticks*0.45+haze,1.0);
    return;
  } else if (shape == ${S.Bit}) {
    vec2 q=vec2(p.x/(0.65+0.35*abs(cos(t*3.0))),p.y);
    d=(abs(q.x)+abs(q.y)-r)*0.7071;
    detail=0.17+0.45*step(q.x,0.0)+0.15*step(q.y,0.0);
    light=vec3(1.9)*stroke(q.x+q.y*0.48-r*sin(t*2.7),0.8)*mask(d);
  } else if (shape == ${S.Orb}) {
    d=l-r;
    rimWidth=max(2.5,pixel*0.8);
    detail=0.08+0.26*stroke(l-r*0.55,1.0);
    light=vec3(1.8,0.8,1.6)*stroke(d,1.1)*(0.8+0.2*sin(t*9.0));
  } else if (shape == ${S.Link} || shape == ${S.Thread} ||
             shape == ${S.Preview} || shape == ${S.Warning}) {
    float x=p.x+size.x;
    float y=p.y;
    float flow=0.0;
    if (shape == ${S.Link}) {
      if (u>0.5) {
        y+=sin(x*0.11+t*13.0)*sin(x*0.038-t*6.0)*(0.65+2.0*(1.0-v));
        float packet=abs(fract(x/112.0-t*1.45)-0.5)*112.0;
        flow=exp(-packet*packet/43.0);
        if (v<0.55) {
          opacity*=0.75+0.25*sin(t*21.0+sin(x*0.16)*4.0);
          opacity*=smoothstep(0.06,0.18,abs(fract(x/68.0+t*0.09)-0.5)+v*0.19);
        }
      } else opacity*=step(0.4,fract(x/22.0));
    }
    if (shape == ${S.Preview}) opacity*=step(0.69,fract(x/15.0-t*0.65));
    if (shape == ${S.Warning}) {
      opacity*=(0.35+0.65*u)*(1.0-0.85*smoothstep(0.35,1.0,x/(2.0*size.x)));
      flow=0.35*step(0.74,fract(x/38.0-t*2.0));
    }
    float dist=capsule(vec2(p.x,y),size.x,r);
    float filament=mask(dist);
    float halo=exp(-max(dist,0.0)*0.19)*effects.x*edge;
    vec3 c=ink*(filament+halo+flow*0.9*exp(-abs(y)*0.2));
    if (shape == ${S.Link} && u>0.5) {
      c+=vec3(0.55,0.74,0.95)*filament*(0.75+flow+w);
      c+=vec3(0.04,0.2,0.65)*exp(-abs(y)*0.12)*edge;
    }
    emitColour(c,opacity,1.0);
    return;
  } else if (shape == ${S.Firewall}) {
    vec2 aa=vec2(-size.x,-size.y);
    vec2 bb=vec2(size.x,-size.y);
    vec2 cc=vec2(u,size.y);
    d=triangle(p,aa,bb,cc);
    float fill=mask(d)*smoothstep(0.0,1.0,v);
    float cell=stroke((honey(p/31.0+vec2(0.0,t*0.07))-0.5)*31.0,0.65);
    float scan=exp(-abs(fract((p.y+size.y)/(2.0*size.y)-t*0.27)-0.5)*48.0);
    float intensity=fill*(0.085+cell*0.065+scan*0.17)+stroke(d,1.4)*0.65*v;
    emitColour(ink,intensity,1.0);
    return;
  } else if (shape == ${S.Bracket} || shape == ${S.Portal} ||
             shape == ${S.Ready} || shape == ${S.Elite}) {
    float band=stroke(l-r,1.6);
    if (shape == ${S.Bracket}) {
      band*=arcMask(a,4.0,0.16,0.32);
      band+=0.25*stroke(l-r-5.0,0.7);
    } else if (shape == ${S.Ready}) {
      band*=0.13+0.87*arcMask(a,1.0,0.0,u);
      band+=0.6*mask(length(p-rot(t*2.5)*vec2(r,0.0))-2.8)*step(0.999,u);
    } else if (shape == ${S.Elite}) {
      band=0.0;
      for (int i=0;i<3;++i) {
        vec2 q=rot(t*1.8+float(i)*TAU/3.0)*p-vec2(r,0.0);
        band+=mask(polygon(q,3.0,4.5));
      }
    } else {
      band*=0.55+0.45*arcMask(a,12.0,t*0.7,0.76);
      band+=stroke(l-r-6.0,2.7)*arcMask(a,18.0,-t*0.8,0.22);
      band+=0.17*exp(-abs(l-r)*0.12);
    }
    emitColour(ink,band,1.0);
    return;
  } else if (shape == ${S.Node}) {
    vec2 q=p;
    if (u<0.0 || u>1.5) {
      q.x+=step(0.74,fract(q.y/11.0+t*2.0))*sin(t*16.0)*4.0;
    }
    d=polygon(q,6.0,r-2.0)-2.0;
    brightness=u>0.5 ? 1.0 : 0.35;
    if (u<0.5) brightness*=0.15+0.85*arcMask(a,12.0,0.0,u<0.0 ? 0.46 : 0.72);
    vec2 tri=rot(u>0.5 ? t*0.85 : 0.0)*q;
    detail=stroke(polygon(tri,3.0,r*0.57),1.4)*0.61+mask(l-4.6);
    light+=ink*stroke(l-r-6.0,1.45)*arcMask(a,1.0,0.0,v);
    if (u<0.0) light+=vec3(2.5,0.07,0.09)*mask(l-5.0);
    if (u>1.5) {
      float scan=step(0.78,fract(q.y/8.0-t*1.8));
      detail+=0.32*scan;
      light+=vec3(2.3,0.15,1.8)*stroke(q.x+q.y*0.4,1.25)*mask(d+5.0);
      light+=ink*stroke(l-r-6.0,2.2)*arcMask(a,1.0,0.0,v);
    }
    hit=w;
  } else if (shape == ${S.Barrel}) {
    d=capsule(p,size.x,r*(0.86-0.2*clamp(p.x/size.x,-1.0,1.0)));
    detail=0.38+0.55*step(size.x*0.65,p.x);
  } else if (shape == ${S.Core}) {
    d=polygon(p,6.0,r);
    float beat=0.5+0.5*cos(t*TAU);
    for (int i=0;i<3;++i) {
      float f=float(i);
      float phase=t*(0.16+f*0.07)*(i==1 ? -1.0 : 1.0);
      detail+=stroke(l-r*(0.43+0.16*f),1.2)*arcMask(a,3.0+f,phase,0.64)*0.8;
    }
    float plasma=sin(p.x*0.3+t*3.0)*cos(p.y*0.21-t*2.0);
    float heart=mask(l-r*(0.24+0.035*beat)-plasma*2.5);
    light+=vec3(3.0,2.15,1.25)*heart+ink*0.5*exp(-l*0.054)*edge;
    float hp=step(floor(a*24.0)+0.5,u*24.0);
    vec3 hpTint=u<0.3 ? vec3(2.5,0.075,0.1) : ink;
    light+=hpTint*stroke(l-r-8.0,2.4)*arcMask(a,24.0,0.0,0.82)*(0.07+0.93*hp);
    hit=w;
  } else if (shape == ${S.Shell}) {
    float shell=stroke(polygon(p,6.0,r),1.4);
    float cells=stroke((honey(p/15.0)-0.5)*15.0,0.65)*mask(polygon(p,6.0,r));
    emitColour(ink,shell+cells*0.14,1.0);
    return;
  } else if (shape == ${S.Pulse}) {
    vec2 q=vec2(p.x*r/size.x,p.y);
    d=triangle(q,vec2(r*1.3,0.0),vec2(-r*0.85,r*0.82),vec2(-r*0.52,-r*0.82));
    vec2 f=vec2(q.x,abs(q.y));
    d=min(d,segment(f,vec2(-r*0.15,r*0.42),vec2(-r*1.24,r*(0.59+u*0.45)))-2.0);
    light=vec3(2.7)*mask(d+3.2);
  } else if (shape == ${S.Lane}) {
    d=capsule(p,max(0.0,size.x-r),r);
    float progress=clamp((p.x+size.x)/(2.0*size.x),0.0,1.0);
    float chevron=abs(fract((p.x-abs(p.y)*0.7)/74.0-t*1.7)-0.5)*74.0;
    float c=mask(d)*(0.03+0.07*u+0.2*mask(chevron-2.0));
    c+=stroke(d,2.2)*(0.2+0.8*step(progress,u));
    emitColour(ink,c,1.0);
    return;
  } else {
    vec2 q=p/r;
    float damage=1.0-u;
    hit=w;
    if (shape == ${S.Crawler}) {
      d=(abs(q.x)+abs(q.y)-0.95)*r*0.7071;
      vec2 leg=vec2(q.x,abs(q.y));
      for (int i=0;i<3;++i) {
        float x=float(i)-1.0;
        float gait=sin(t*10.0+x*2.1)*0.15;
        vec2 knee=vec2(x*0.72+gait,0.85);
        d=min(d,(segment(leg,vec2(x*0.36,0.28),knee)-0.075)*r);
        d=min(d,(segment(leg,knee,vec2(x*0.97-0.18+gait,1.13))-0.06)*r);
      }
      detail=mask(length(q-vec2(0.24,0.0))*r-3.8);
    } else if (shape == ${S.Swarm}) {
      d=triangle(p,vec2(r*1.1,0.0),vec2(-r,r*0.64),vec2(-r,-r*0.64));
      d=max(d,-triangle(p,vec2(-r*0.18,0.0),vec2(-r*1.1,r*0.45),vec2(-r*1.1,-r*0.45)));
      detail=0.32;
    } else if (shape == ${S.Worm}) {
      d=length(p)-r*0.78;
      vec2 jaw=vec2(q.x,abs(q.y));
      d=min(d,(segment(jaw,vec2(0.38,0.54),vec2(1.14,0.29+0.13*sin(t*9.0)))-0.115)*r);
      detail=stroke(l-r*0.4,1.6);
    } else if (shape == ${S.Segment}) {
      d=polygon(p,6.0,r);
      detail=0.36*stroke(l-r*0.5,1.0);
    } else if (shape == ${S.Tank}) {
      d=polygon(p,8.0,r);
      rimWidth=3.4;
      detail=stroke(polygon(rot(t*0.32)*p,8.0,r*0.76),3.4)*arcMask(a,8.0,t*0.41,0.74);
      light=vec3(2.8,0.48,0.21)*mask(capsule(p,r*0.39,2.5));
    } else if (shape == ${S.Shooter}) {
      d=polygon(-p,3.0,r);
      float eye=length(p-vec2(r*0.16,0.0));
      detail=stroke(eye-r*(0.2+v*0.15),1.8);
      light=vec3(2.6,1.2,2.3)*mask(eye-r*(0.09+v*0.12));
    } else if (shape == ${S.Splitter}) {
      d=1000.0;
      for (int i=0;i<3;++i) {
        vec2 centre=rot(float(i)*TAU/3.0+t*0.36)*vec2(r*(0.38+damage*0.33),0.0);
        float dist=length(p-centre);
        d=smoothMin(d,dist-r*0.49,r*0.19);
        detail+=mask(dist-r*0.13);
      }
    } else if (shape == ${S.Phantom}) {
      vec2 cloth=q;
      cloth.y+=0.085*sin(5.0*q.x+t*3.6)*smoothstep(0.0,1.3,-q.x);
      float hood=length((cloth-vec2(0.15,0.0))*vec2(0.91,1.0))-0.78;
      float hem=-cloth.x-1.04-0.17*cos(cloth.y*11.0+t*3.1);
      float taper=abs(cloth.y)-0.72+0.12*cloth.x;
      float robe=max(max(hem,taper),cloth.x-0.12);
      d=smoothMin(hood,robe,0.17)*r;
      if (v<0.0) {
        emitColour(ink,stroke(d,max(1.1,pixel*0.64)),1.0);
        return;
      }
      vec2 face=(cloth-vec2(0.24,0.0))*vec2(1.12,1.0);
      detail=0.36*stroke((length(face)-0.48)*r,1.25);
      float eyes=length(vec2(face.x-0.07,abs(face.y)-0.19))*r;
      light=vec3(1.7,1.2,3.1)*mask(eyes-2.25);
      detail+=0.2*stroke((abs(cloth.y)-0.41-0.08*sin(cloth.x*6.0+t*4.0))*r,1.0);
    } else if (shape == ${S.Medic}) {
      float horizontal=capsule(p,r*0.59,r*0.28);
      float vertical=capsule(p.yx,r*0.59,r*0.28);
      d=smoothMin(horizontal,vertical,r*0.13);
      detail=0.38*stroke(d+r*0.15,0.9);
      float orbit=stroke(l-r*1.12,1.25)*arcMask(a,3.0,-t*0.55,0.72);
      vec2 satellite=rot(t*2.05)*vec2(r*1.12,0.0);
      light=ink*(orbit*0.72+mask(length(p-satellite)-2.65));
      light+=vec3(1.4,3.0,2.3)*mask(l-r*(0.12+0.035*cos(t*5.0)));
    } else if (shape == ${S.Bomber}) {
      d=l-r*0.73;
      float sector=TAU/9.0;
      float turn=mod(angleOf(q)+sector*0.5+t*0.13,sector)-sector*0.5;
      vec2 spoke=vec2(cos(turn),sin(turn))*length(q);
      d=min(d,triangle(spoke,vec2(0.60,-0.17),vec2(1.08,0.0),vec2(0.60,0.17))*r);
      float fissure=abs(sin(angleOf(p)*3.0+sin(l*0.43)*0.54));
      float crack=mask(fissure*r*0.24-1.2)*mask(l-r*0.61);
      float heat=0.5+0.5*sin(t*6.0);
      detail=0.36*stroke(l-r*0.52,1.3);
      light=vec3(3.0,0.65,0.12)*crack*(0.48+0.52*v);
      light+=vec3(3.3,1.5,0.42)*mask(l-r*(0.16+0.08*heat+0.12*v));
      rimWidth=max(1.6,pixel*0.72);
    } else if (shape == ${S.Rootkit}) {
      float exposure=clamp(damage,0.0,1.0);
      vec2 eye=q*vec2(1.0,1.42);
      float eyelid=length(vec2(eye.x,abs(eye.y)+0.19))-0.59;
      d=eyelid*r;
      float rings=0.0;
      for (int i=0;i<3;++i) {
        float f=float(i);
        float radius=r*(0.62+f*0.18);
        float turn=t*(0.16+0.045*f)*(i==1 ? -1.0 : 1.0);
        float pieces=arcMask(a,4.0+f,turn,0.73-0.19*exposure);
        float band=abs(l-radius)-r*(0.038-0.006*f);
        d=min(d,max(band,(0.5-pieces)*r*0.16));
        rings+=stroke(l-radius,1.3)*pieces;
      }
      for (int i=0;i<6;++i) {
        float f=float(i);
        vec2 limb=rot(-f*TAU/6.0-t*0.12)*q;
        float sway=sin(t*2.2+f*1.7);
        vec2 knee=vec2(1.03,0.12*sway);
        vec2 tip=vec2(1.27+0.08*sway,0.25*sin(t*1.65+f));
        float stem=segment(limb,vec2(0.69,0.0),knee)-0.032;
        float tail=segment(limb,knee,tip)-0.019;
        d=min(d,min(stem,tail)*r);
        light+=ink*mask(length(limb-tip)*r-1.85)*0.8;
      }
      float iris=length((q-vec2(0.065*sin(t*1.6),0.0))*vec2(1.35,1.0))*r;
      float pupil=r*(0.09+0.12*exposure);
      float crack=abs(sin(angleOf(p)*5.0+sin(l*0.29+t*0.4)*0.38));
      detail=0.48*rings+0.56*stroke(iris-pupil-5.0,1.6);
      light+=vec3(3.2,0.22,2.2)*mask(iris-pupil);
      light+=vec3(3.5,1.4,2.7)*mask(iris-pupil*0.37);
      light+=ink*mask(crack*r*0.15-1.15)*mask(eyelid*r)*(0.4+exposure);
      light+=ink*exp(-iris*0.067)*(0.35+exposure)*edge;
      rimWidth=max(1.8,pixel*0.75);
    } else if (shape == ${S.Trojan}) {
      d=polygon(-p,5.0,r);
      vec2 horn=vec2(q.x,abs(q.y));
      d=min(d,triangle(horn,vec2(0.1,0.56),vec2(1.04,1.06),vec2(0.59,0.25))*r);
      detail=stroke(polygon(-p,5.0,r*0.7),3.0);
      float crack=abs(sin(angleOf(p)*4.0+sin(l*0.17)*0.44));
      light=vec3(3.1,0.68,0.13)*mask(crack*r*0.22-1.3)*mask(l-r*(0.24+damage*0.66));
      light+=vec3(2.8,0.28,0.12)*mask(capsule(p,r*0.29,4.0));
    } else if (shape == ${S.Hydra}) {
      d=l-r*0.46;
      for (int i=0;i<5;++i) {
        if (float(i)>=seed) break;
        vec2 arm=rot(-float(i)*TAU/seed)*q;
        vec2 head=vec2(0.95,0.09*sin(time*2.0+float(i)));
        d=smoothMin(d,(segment(arm,vec2(0.23,0),head)-0.12)*r,r*0.14);
        float hd=length(arm-head)*r;
        d=smoothMin(d,hd-r*(0.17+0.05*v),r*0.12);
        detail+=stroke(hd-r*(0.065+v*0.07),2.3);
      }
      detail+=stroke(l-r*0.3,3.0);
      light=vec3(2.7,0.64,2.4)*mask(length(p*vec2(1.0,1.8))-r*0.17);
    } else {
      discard;
    }
    if (seed<0.0) light+=vec3(2.8)*stroke(d-3.0,1.2);
  }

  float body=mask(d);
  float rim=stroke(d,rimWidth);
  float halo=exp(-max(d,0.0)*0.15)*effects.x*edge;
  vec3 glass=vec3(0.004,0.008,0.016)+ink*(0.028+0.028*clamp(-p.y/r,0.0,1.0));
  vec3 c=solid ? ink*body : glass*body+ink*(rim+detail*body)*brightness;
  c+=light+ink*halo*(1.0-body)*brightness;
  c+=(ink*0.55*body+vec3(1.3)*rim)*clamp(hit,0.0,1.0);
  float coverage=max(max(body,rim),max(halo*(1.0-body),max(light.r,max(light.g,light.b))));
  coverage=clamp(coverage,0.0,1.0);
  emitColour(c/max(coverage,0.001),coverage*opacity,effects.y);
}`;
