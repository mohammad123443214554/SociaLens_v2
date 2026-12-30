/**
 * Concentric Ripple element animation. Displacement math adapted from
 * gl-transitions/transitions/ripple.glsl (author gre, MIT). Both GL transition
 * inputs are mapped to the same image so the effect returns to its source.
 */
export type RipplePhase='hidden'|'delay'|'enter'|'hold'|'exit'
export interface RippleSample {visible:boolean;phase:RipplePhase;pose:{progress:number;intensity:number}}
export interface RippleTiming {start:number;duration:number}
export interface RippleOptions {duration:number;delay?:number;speed?:number;intensity?:number;animateAtEnd?:boolean;entranceOnly?:boolean}
const clamp=(v:number,min:number,max:number)=>Math.min(max,Math.max(min,v))
const finite=(v:number,n:string)=>{if(!Number.isFinite(v))throw new RangeError(n+' must be finite')}
const positive=(v:number,n:string)=>{if(!Number.isFinite(v)||v<=0)throw new RangeError(n+' must be > 0')}
const settled=(phase:RipplePhase,intensity:number):RippleSample=>({visible:phase!=='hidden',phase,pose:{progress:1,intensity}})

/** Deterministic sampler shared by live playback and export. */
export function sampleRippleAt(time:number,timing:RippleTiming,options:RippleOptions):RippleSample {
 finite(time,'time');finite(timing.start,'timing.start');positive(timing.duration,'timing.duration');positive(options.duration,'duration')
 const speed=clamp(options.speed??1,0.1,4),intensity=clamp(options.intensity??1,0,2),local=time-timing.start
 if(local< -1e-9||local>=timing.duration-1e-9)return settled('hidden',intensity)
 const delay=Math.min(Math.max(0,options.delay??0),Math.max(0,timing.duration-0.001))
 if(local<delay-1e-9)return settled('delay',intensity)
 const requested=options.duration/speed
 const exitEnabled=options.animateAtEnd===true&&options.entranceOnly!==true
 const available=Math.max(0.001,timing.duration-delay)
 const pass=Math.max(0.001,Math.min(requested,available/(exitEnabled?2:1)))
 const entranceEnd=delay+pass,exitStart=timing.duration-(exitEnabled?pass:0)
 if(local<entranceEnd-1e-9)return {visible:true,phase:'enter',pose:{progress:clamp((local-delay)/pass,0,1),intensity}}
 if(exitEnabled&&local>=exitStart-1e-9)return {visible:true,phase:'exit',pose:{progress:clamp(1-(local-exitStart)/pass,0,1),intensity}}
 return settled('hold',intensity)
}
/** Isolated preview clock; never advances the visible project playhead. */
export function sampleRipplePreview(elapsed:number,options:RippleOptions):RippleSample {
 finite(elapsed,'elapsed');positive(options.duration,'duration')
 const speed=clamp(options.speed??1,0.1,4),delay=Math.max(0,options.delay??0)
 return sampleRippleAt(Math.max(0,elapsed),{start:0,duration:Math.max(0.05,delay+options.duration/speed)},{...options,animateAtEnd:false,entranceOnly:true})
}

/** Original GL Transitions Ripple displacement and settling equations. */
export const RIPPLE_FRAGMENT_SHADER=`#version 300 es
precision highp float;
in vec2 uv;
out vec4 result;
uniform sampler2D image;
uniform float progress;
uniform float amplitude;
uniform float speed;
void main() {
  vec2 dir = uv - vec2(0.5);
  float dist = length(dir);
  vec2 offset = dir * (sin(progress * dist * amplitude - progress * speed) + 0.5) / 30.0 * progress;
  vec2 warpedUv = clamp(uv + offset, vec2(0.0), vec2(1.0));
  vec4 rippled = texture(image, warpedUv);
  vec4 original = texture(image, uv);
  result = mix(rippled, original, smoothstep(0.2, 1.0, progress));
}`
type RippleCanvas=HTMLCanvasElement|OffscreenCanvas
type RippleContext=CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D
const VERTEX_SHADER=`#version 300 es
out vec2 uv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  uv = vec2(p.x, 1.0 - p.y);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`
const createCanvas=(w:number,h:number):RippleCanvas=>{
 if(typeof document!=='undefined'){const c=document.createElement('canvas');c.width=w;c.height=h;return c}
 if(typeof OffscreenCanvas!=='undefined')return new OffscreenCanvas(w,h)
 throw new Error('Canvas is unavailable.')
}
function roundedPath(ctx:RippleContext,x:number,y:number,w:number,h:number,r:number){ctx.beginPath();if(r>0)ctx.roundRect(x,y,w,h,Math.min(r,w/2,h/2));else ctx.rect(x,y,w,h)}
export interface RippleElementGeometry {
 x:number;y:number;width:number;height:number;rotation?:number;skewX?:number;skewY?:number;flipX?:boolean;flipY?:boolean;opacity?:number;cornerRadius?:number;crop?:{x:number;y:number;width:number;height:number}
}
export interface RippleDrawInput {
 ctx:RippleContext;source:CanvasImageSource;sourceWidth:number;sourceHeight:number;element:RippleElementGeometry;canvas:{width:number;height:number};sample:RippleSample;pixelRatio?:number;fit?:'fill'|'contain';filter?:string;tint?:{color:string;strength:number};drawOverlay?:(ctx:RippleContext,element:RippleElementGeometry)=>void
}
export type RippleRenderStatus='hidden'|'static'|'animated'|'unavailable'

/** Reusable WebGL2 renderer shared by Studio preview and export. */
export class RippleRenderer {
 private readonly makeCanvas:(w:number,h:number)=>RippleCanvas
 private buffer:RippleCanvas|null=null
 private target:RippleCanvas|null=null
 private gl:WebGL2RenderingContext|null=null
 private texture:WebGLTexture|null=null
 private program:WebGLProgram|null=null
 private vao:WebGLVertexArrayObject|null=null
 private uniforms:Record<string,WebGLUniformLocation|null>={}
 constructor(makeCanvas:(w:number,h:number)=>RippleCanvas=createCanvas){this.makeCanvas=makeCanvas}
 dispose(){this.gl?.getExtension('WEBGL_lose_context')?.loseContext();this.gl=null;this.target=null;this.buffer=null;this.texture=null;this.program=null;this.vao=null;this.uniforms={}}
 private init():boolean {
  if(this.gl&&!this.gl.isContextLost())return true
  this.target=this.makeCanvas(1,1)
  const gl=this.target.getContext('webgl2',{alpha:true,premultipliedAlpha:true,antialias:false,preserveDrawingBuffer:true}) as WebGL2RenderingContext|null
  if(!gl)return false
  const program=gl.createProgram();if(!program)return false
  const shaders:WebGLShader[]=[]
  for(const [type,source] of [[gl.VERTEX_SHADER,VERTEX_SHADER],[gl.FRAGMENT_SHADER,RIPPLE_FRAGMENT_SHADER]] as const){
   const shader=gl.createShader(type)
   if(!shader){shaders.forEach(s=>gl.deleteShader(s));gl.deleteProgram(program);return false}
   gl.shaderSource(shader,source);gl.compileShader(shader)
   if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)){shaders.forEach(s=>gl.deleteShader(s));gl.deleteShader(shader);gl.deleteProgram(program);return false}
   shaders.push(shader);gl.attachShader(program,shader)
  }
  gl.linkProgram(program);shaders.forEach(s=>gl.deleteShader(s))
  if(!gl.getProgramParameter(program,gl.LINK_STATUS)){gl.deleteProgram(program);return false}
  const vao=gl.createVertexArray();if(!vao){gl.deleteProgram(program);return false}
  gl.useProgram(program);gl.bindVertexArray(vao)
  for(const n of ['image','progress','amplitude','speed'])this.uniforms[n]=gl.getUniformLocation(program,n)
  gl.uniform1i(this.uniforms.image!,0);gl.activeTexture(gl.TEXTURE0)
  const texture=gl.createTexture();if(!texture){gl.deleteVertexArray(vao);gl.deleteProgram(program);return false}
  gl.bindTexture(gl.TEXTURE_2D,texture)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true)
  this.texture=texture;this.program=program;this.vao=vao;this.gl=gl
  return true
 }
 private applyEffect(w:number,h:number,sample:RippleSample):RippleCanvas|null {
  if(!this.init())return null
  const gl=this.gl!,target=this.target!
  if(target.width!==w||target.height!==h){target.width=w;target.height=h}
  gl.useProgram(this.program!);gl.bindVertexArray(this.vao);gl.viewport(0,0,w,h)
  gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,this.texture)
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,this.buffer as HTMLCanvasElement)
  gl.uniform1f(this.uniforms.progress!,clamp(sample.pose.progress,0,1))
  gl.uniform1f(this.uniforms.amplitude!,100*clamp(sample.pose.intensity,0,2))
  gl.uniform1f(this.uniforms.speed!,50);gl.drawArrays(gl.TRIANGLES,0,3)
  return gl.isContextLost()?null:target
 }
 render(input:RippleDrawInput):RippleRenderStatus {
  const {ctx,source,sourceWidth,sourceHeight,element:el,canvas,sample}=input,ratio=input.pixelRatio??1
  positive(el.width,'element.width');positive(el.height,'element.height');positive(canvas.width,'canvas.width');positive(canvas.height,'canvas.height')
  positive(sourceWidth,'sourceWidth');positive(sourceHeight,'sourceHeight');positive(ratio,'pixelRatio')
  finite(el.x,'element.x');finite(el.y,'element.y');finite(el.rotation??0,'element.rotation');finite(el.skewX??0,'element.skewX');finite(el.skewY??0,'element.skewY');finite(el.opacity??1,'element.opacity')
  if(el.cornerRadius!==undefined&&(!Number.isFinite(el.cornerRadius)||el.cornerRadius<0))throw new RangeError('element.cornerRadius must be >= 0')
  if(!sample.visible)return 'hidden'
  if(!Number.isFinite(sample.pose.progress)||sample.pose.progress<0||sample.pose.progress>1)throw new RangeError('ripple progress must be between 0 and 1')
  if(!Number.isFinite(sample.pose.intensity)||sample.pose.intensity<0||sample.pose.intensity>2)throw new RangeError('ripple intensity must be between 0 and 2')
  if(input.tint&&(!Number.isFinite(input.tint.strength)||input.tint.strength<0||input.tint.strength>1))throw new RangeError('tint.strength must be between 0 and 1')
  if(input.fit!==undefined&&input.fit!=='fill'&&input.fit!=='contain')throw new RangeError('fit must be fill or contain')
  const crop=el.crop??{x:0,y:0,width:sourceWidth,height:sourceHeight}
  finite(crop.x,'crop.x');finite(crop.y,'crop.y');positive(crop.width,'crop.width');positive(crop.height,'crop.height')
  if(crop.x<0||crop.y<0||crop.x+crop.width>sourceWidth+1e-6||crop.y+crop.height>sourceHeight+1e-6)throw new RangeError('crop must fit inside source dimensions')
  let pw=el.width,ph=el.height
  if(input.fit==='contain'){const aspect=crop.width/crop.height;if(aspect>el.width/el.height)ph=el.width/aspect;else pw=el.height*aspect}
  const pixelRatio=Math.min(ratio,4096/Math.max(el.width,el.height)),w=Math.max(1,Math.round(pw*pixelRatio)),h=Math.max(1,Math.round(ph*pixelRatio))
  this.buffer??=this.makeCanvas(w,h)
  if(this.buffer.width!==w||this.buffer.height!==h){this.buffer.width=w;this.buffer.height=h}
  const b=this.buffer.getContext('2d') as RippleContext|null;if(!b)throw new Error('2D canvas unavailable for Ripple.')
  b.clearRect(0,0,w,h);b.save()
  roundedPath(b,((pw-el.width)/2)*pixelRatio,((ph-el.height)/2)*pixelRatio,el.width*pixelRatio,el.height*pixelRatio,(el.cornerRadius??0)*pixelRatio)
  b.clip();b.imageSmoothingEnabled=true;b.imageSmoothingQuality='high';b.filter=input.filter||'none'
  b.drawImage(source,crop.x,crop.y,crop.width,crop.height,0,0,w,h);b.filter='none'
  if(input.tint&&input.tint.strength>0){b.save();b.globalCompositeOperation='color';b.globalAlpha=clamp(input.tint.strength,0,1);b.fillStyle=input.tint.color;b.fillRect(0,0,w,h);b.restore()}
  b.restore()
  const moving=sample.phase==='enter'||sample.phase==='exit'
  const animated=moving&&sample.pose.intensity>0
  const effect=animated?this.applyEffect(w,h,sample):null
  if(animated&&!effect)return 'unavailable'
  ctx.save();ctx.beginPath();ctx.rect(0,0,canvas.width,canvas.height);ctx.clip()
  ctx.translate(el.x+el.width/2,el.y+el.height/2);ctx.rotate(((el.rotation??0)*Math.PI)/180)
  const tan=(d=0)=>Math.tan((d*Math.PI)/180);ctx.transform(1,tan(el.skewY),tan(el.skewX),1,0,0)
  ctx.scale(el.flipX?-1:1,el.flipY?-1:1);roundedPath(ctx,-el.width/2,-el.height/2,el.width,el.height,el.cornerRadius??0);ctx.clip()
  ctx.globalAlpha*=clamp(el.opacity??1,0,1)
  ctx.drawImage((effect??this.buffer) as CanvasImageSource,-pw/2,-ph/2,pw,ph)
  input.drawOverlay?.(ctx,el);ctx.restore()
  return animated?'animated':'static'
 }
}
