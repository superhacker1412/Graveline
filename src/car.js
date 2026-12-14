import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'

// Cadillac Escalade Premium by RPMRender. Adaptation in assets/car/NOTICE.txt.
// The local mesh is in metres, unscaled with the nose towards -Z.
const {clamp}=T.MathUtils
const panels={
  pearl:    [0xb6c6ca,.42,.285],
  glass:    [0x1e292d,.24,.115],
  ceramic:  [0x0b0d10,.17,.32],
  chrome:   [0xc8c7c2,.90,.19],
  black:    [0x1a1b1c,.38,.26],
  mirror:   [0xbfc1c2,1,.064],
  rubber:   [0x17191c,.02,.71],
  details:  [0xf6f6f5,.23,.55],
  steel:    [0x85898c,.78,.38],
  dark:     [0x1a1c20,.47,.51],
  tyre:     [0x212122,.02,.78],
  blue:     [0x1a388a,.67,.26],
  yellow:   [0xfeb755,.65,.22],
  red:      [0xb7081e,.45,.24],
  strip:    [0xadada5,.26,.29],
  badge:    [0xe5e5e5,.70,.20],
  lens:     [0x414a52,.12,.14],
  daylight: [0xd0deea,.38,.20],
  amber:    [0xcc671f,.36,.20],
  tail:     [0xb64633,.40,.24],
  tailglass:[0x262834,.28,.16],
  chmsl:    [0x780d14,.47,.27],
  etched:   [0x636568,.29,.36],
  defrost:  [0x191817,.12,.46],
  plate:    [0x1c1c1b,.50,.41],
  leather:  [0x363636,.065,.61],
  wood:     [0x8c7774,.13,.25],
  screen:   [0x6c757b,.05,.41],
  radio:    [0x5a6168,.03,.37],
  console:  [0x6c7279,.04,.38],
  meter:    [0x7c8996,.04,.37],
  hvac:     [0x677789,.04,.47]
}
const frontOnly=new Set(['glass','lens','tailglass'])
const masks=new Set(['etched','badge','defrost','daylight','tail','hvac'])
const transparent=new Set(['lens','tailglass'])
const screen=new Set(['radio','meter','hvac','console','screen'])
const casts=new Set(['pearl','glass','black','tyre','rubber','dark'])
const probeSettings={
  // Normal incidence weight, grazing weight, lower bound on mip softness.
  pearl: [.14,.71,1.15],glass:[.35,.67,.31],mirror:[.85,.91,.38],
  chrome:[.51,.86,.81],black:[.07,.45,1.65],lens:[.32,.69,.66],
  tailglass:[.31,.70,.68]
}

// Collect sharp local reflections directly from a cubemap; re-filtering the
// whole environment into PMREM every frame makes a six-camera probe too costly.
// Include the pixel footprint of curved panels to keep fine trim from crawling.
function roadFinish(m,key,probe){
  const [base,rim,softness]=probeSettings[key]
  m.customProgramCacheKey=()=> 'Graveline finish '+key
  m.onBeforeCompile=shader=>{
    shader.uniforms.roadCapture=probe.map
    shader.uniforms.captureActive=probe.active
    shader.fragmentShader='uniform samplerCube roadCapture;\nuniform float captureActive;\n'+shader.fragmentShader
    // The physical dash mirror is nearly vertical. Use a dedicated optical
    // axis per mirror so all three show the road instead of the footwell.
    if(key==='glass'){
      shader.vertexShader='varying float rearTint;\n'+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nrearTint=smoothstep(2.05,2.41,position.z);')
      shader.fragmentShader='varying float rearTint;\n'+shader.fragmentShader
    }
    if(key==='mirror'){
      shader.vertexShader='varying vec3 mirrorDir;\n'+shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        bool sideMirror=abs(position.x)>.5;
        float s=sign(position.x);
        vec2 centre=sideMirror?vec2(s*1.059-.008,1.443):vec2(0.,1.708);
        vec2 aim=(position.xy-centre)*vec2(4.2,4.1);
        aim+=sideMirror?vec2(s*.33,-.102):vec2(.0,-.048);
        mirrorDir=mat3(modelMatrix)*vec3(aim,1.);
      `)
      shader.fragmentShader='varying vec3 mirrorDir;\n'+shader.fragmentShader
    }
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',  /* glsl */`
      vec3 localView=normalize(vViewPosition);
      float grazing=1.-max(dot(localView,normal),0.);
      vec3 ray=REFLECTED_RAY;
      float side=float(textureSize(roadCapture,0).x);
      vec3 dx=dFdx(ray),dy=dFdy(ray);
      vec3 magn=abs(ray);
      float footprint=.48*side/max(magn.x,max(magn.y,magn.z));
      float d2=max(dot(dx,dx),dot(dy,dy))*footprint*footprint;
      float mip=.5*log2(max(1.,min(d2,150.)+pow(side*SOFTNESS/256.,2.)));
      vec3 incoming=textureLod(roadCapture,ray,mip).rgb;
      float fresnel=mix(BASE_WEIGHT,EDGE_WEIGHT,pow(clamp(grazing,0.,1.),3.75));
      SHAPE_RESPONSE
      outgoingLight=mix(outgoingLight,incoming,fresnel*captureActive);
      #include <opaque_fragment>
    `.replace('BASE_WEIGHT',base.toFixed(3)).replace('EDGE_WEIGHT',rim.toFixed(3))
      .replace('SOFTNESS',softness.toFixed(3))
      .replace('REFLECTED_RAY',key==='mirror'?'normalize(mirrorDir)':'inverseTransformDirection(reflect(-localView,normal),viewMatrix)')
      .replace('SHAPE_RESPONSE',key==='pearl'?
        'incoming*=vec3(.99,.995,1.);fresnel+=.018*(1.-grazing);outgoingLight*=1.+.055*pow(1.-grazing,2.);':
        key==='glass'?'incoming*=mix(vec3(.76,.89,.98),vec3(.568,.781,1.03),rearTint)/(1.+1.02*dot(incoming,vec3(.21,.72,.07)));':''))
  }
}

function setupMaterial(mesh,probe,interior){
  const m=mesh.material,key=m.name
  const [color,metal,roughness]=panels[key]
  m.color.setHex(color)
  m.metalness=metal
  m.roughness=roughness
  m.envMapIntensity=interior?.39:1
  m.side=frontOnly.has(key)?T.FrontSide:T.DoubleSide
  m.transparent=transparent.has(key)
  m.opacity=key==='lens'?.17:key==='tailglass'?.22:1
  m.depthWrite=!m.transparent
  if(m.transparent)mesh.renderOrder=3
  if(masks.has(key))m.alphaTest=.25
  if(m.map)m.map.anisotropy=4
  if(m.normalMap)m.normalScale.setScalar(.63)
  if(key==='tail'||key==='daylight')m.alphaTest=.035
  if(screen.has(key)){
    m.emissiveMap=m.map
    m.emissive.setHex(0xeceff8)
    m.emissiveIntensity=.94
  }
  if(probeSettings[key])roadFinish(m,key,probe)
  mesh.castShadow=!interior&&casts.has(key)
  mesh.receiveShadow=true
}

// Use the author's screen, updating the central speed readout. Refreshing a
// 2K canvas on every frame would waste bandwidth even with the cabin hidden.
function instrumentation(m){
  const source=m.map.image
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=768
  const ctx=canvas.getContext('2d')
  const texture=new T.CanvasTexture(canvas)
  texture.colorSpace=T.SRGBColorSpace
  texture.flipY=false
  texture.anisotropy=4
  m.map=m.emissiveMap=texture
  let last=-1,next=0
  return p=>{
    const speed=Math.round(Math.abs(p.speed||0)*3.6)
    if(last===speed || (p.time<next&&next-p.time<.2))return
    next=p.time+.08;last=speed
    ctx.drawImage(source,0,0,768,768)
    ctx.fillStyle='#030509'
    ctx.beginPath();ctx.arc(382,385,61,0,Math.PI*2);ctx.fill()
    const a=Math.PI*.72,b=Math.PI*2.28
    ctx.lineWidth=3
    ctx.strokeStyle='#243143';ctx.beginPath();ctx.arc(382,385,55,a,b);ctx.stroke()
    ctx.strokeStyle='#9cdcff';ctx.beginPath();ctx.arc(382,385,55,a,a+(b-a)*clamp(speed/230,0,1));ctx.stroke()
    ctx.fillStyle='#edf5ff'
    ctx.font='500 42px "Segoe UI", sans-serif'
    ctx.textAlign='center';ctx.fillText(String(speed),383,386)
    ctx.fillStyle='#9caab8';ctx.font='bold 15px "Segoe UI", sans-serif';ctx.fillText('km/h',383,410)
    texture.needsUpdate=true
  }
}

function rearPlate(root){
  const c=document.createElement('canvas')
  c.width=512;c.height=256
  const g=c.getContext('2d')
  g.fillStyle='#ced1c9';g.fillRect(0,0,512,256)
  g.lineWidth=6;g.strokeStyle='#656866';g.strokeRect(6,6,500,244)
  g.textAlign='center';g.fillStyle='#952f39';g.font='italic 38px Georgia';g.fillText('California',256,52)
  g.font='bold 117px Arial';g.fillStyle='#172844';g.fillText('MORAX',256,182,450)
  g.font='600 22px Arial';g.fillText('GRAVELINE',256,228)
  for(const i of [46,466])for(const j of [36,220]){
    g.fillStyle='#383a3c';g.beginPath();g.arc(i,j,7,0,Math.PI*2);g.fill()
  }
  const map=new T.CanvasTexture(c)
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=4
  const plate=new T.Mesh(new T.PlaneGeometry(.294,.146),new T.MeshStandardMaterial({map,roughness:.46,metalness:.15}))
  plate.position.set(0,1.122,2.53)
  plate.name='MORAX'
  plate.receiveShadow=true
  root.add(plate)
}

function contactShadow(root){
  const w=128,h=256
  const pixels=new Uint8Array(w*h*4)
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const x=Math.abs((i+.5)/w-.5)*4.5,z=(.5-(j+.5)/h)*7.6
    const tire=Math.exp(-39*(x-.862)**2)*(Math.exp(-18*(z+1.7016)**2)+Math.exp(-18*(z-1.365)**2))
    const base=Math.hypot(Math.max(x-.71,0),Math.max(Math.abs(z)-2.06,0))
    const k=4*(j*w+i)
    pixels[k]=pixels[k+1]=pixels[k+2]=255
    pixels[k+3]=255*clamp(.76*Math.exp(-base*base*5.3)+.19*Math.exp(-base*base*1.85)+.53*tire,0,1)
  }
  const map=new T.DataTexture(pixels,w,h)
  map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter
  map.generateMipmaps=true;map.needsUpdate=true
  const mat=new T.MeshBasicMaterial({color:0x070a0c,map,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2})
  const plane=new T.Mesh(new T.PlaneGeometry(4.5,7.6).rotateX(-Math.PI/2),mat)
  plane.name='Tyre contact';plane.renderOrder=-5
  root.add(plane)
  const slope=new T.Euler(),delta=new T.Quaternion()
  return p=>{
    plane.position.y=(p.roadY??p.y)-p.y+.027
    slope.set(p.roadPitch||0,-p.yaw,p.roadRoll||0,'YXZ')
    delta.setFromEuler(slope)
    plane.quaternion.copy(root.quaternion).invert().multiply(delta)
  }
}

function wheels(body){
  const original=body.getObjectByName('Wheel')
  original.removeFromParent()
  const hubs=['FL','FR','RL','RR'].map((side,i)=>{
    const x=i%2?.8617183:-.8617183,z=i<2?-1.70164:1.36504
    const upright=new T.Group(),rim=original.clone(),brake=body.getObjectByName('Brake'+side)
    rim.name='Wheel'+side
    if(i%2===0)rim.scale.x=-1
    brake.position.set(-x,-.4185,-z)
    upright.position.set(x,.4185,z)
    upright.add(brake,rim);body.add(upright)
    return {upright,rim}
  })
  return p=>{
    for(let i=0;i<4;i++){
      const {upright,rim}=hubs[i]
      upright.position.y=.4185+(p.suspension?.[i]||0)
      upright.rotation.y=-(i===0?p.steerL??p.steer:i===1?p.steerR??p.steer:0)
      rim.rotation.x=-((i<2?p.frontSpin:p.rearSpin)??p.wheelSpin??0)
    }
  }
}

function cabin(body){
  const dash=body.getObjectByName('Cockpit')
  const wheel=body.getObjectByName('Yoke')
  const axis=new T.Group(),pivot=new T.Group()
  axis.position.set(-.455,1.3335,-.626)
  axis.rotation.x=-.361
  wheel.rotation.x=.361
  axis.add(pivot);pivot.add(wheel);dash.add(axis)
  const screenUpdate=instrumentation(dash.getObjectByName('Cockpit_meter').material)
  dash.visible=false
  return {
    show(active){dash.visible=active},
    update(p){
      if(!dash.visible)return
      pivot.rotation.z=-(p.steer||0)*14.3
      screenUpdate(p)
    }
  }
}

export async function createCar(){
  const {scene:root}=await new GLTFLoader().loadAsync(new URL('../assets/car/escalade.glb',import.meta.url).href)
  root.name='Escalade Premium'
  const probe={map:{value:null},active:{value:0}}
  root.traverse(obj=>{
    if(obj.isMesh)setupMaterial(obj,probe,/^(Cockpit|Yoke)_/.test(obj.name))
  })
  const rollWheels=wheels(root),shadow=contactShadow(root),cockpit=cabin(root)
  rearPlate(root)
  const fixed=name=>root.getObjectByName('Fixed_'+name)
  const tail=fixed('tail').material,stop=fixed('chmsl').material,day=fixed('daylight').material
  const glass=fixed('glass'),wire=fixed('defrost')
  const eye=new T.Vector3(-.455,1.67,-.10)
  const hood=new T.Vector3(0,1.49,-1.55)
  return {
    root,eye,hood,
    setInterior(active){
      glass.visible=wire.visible=!active
      cockpit.show(!!active)
    },
    setProbe(texture){
      probe.map.value=texture
      probe.active.value=texture?1:0
    },
    update(p,dt){
      root.position.set(p.x,p.y,p.z)
      root.rotation.set(p.pitch,-p.yaw,p.roll,'YXZ')
      rollWheels(p);shadow(p);cockpit.update(p)
      const brake=clamp(Math.max(p.brake||0,p.hand||0)*4,0,1)
      day.emissive.setRGB(.84,.94,1.18).multiplyScalar(p.lights===false?.12:2.28)
      tail.emissive.setRGB((p.lights===false?.018:.128)+.90*brake,.001*brake,.001*brake)
      stop.emissive.setRGB(.021+1.19*brake,.003*brake,.002*brake)
    }
  }
}
