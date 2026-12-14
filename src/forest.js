import * as T from 'three'

// Heights are metres. Crown radius, clear bole and density vary independently.
// Each type has a matching pair of orthogonal baked views, taken from the same
// tree in qa/forest-view.js. No camera-facing geometry around the player.
const species=[
  {name:'Douglas fir',h:23,r:.36,radius:3.4,bare:.30,layers:16,angle:.035,tint:[.46,.56,.42],width:10},
  {name:'Sitka spruce',h:18,r:.31,radius:3.5,bare:.16,layers:18,angle:-.04,tint:[.36,.46,.41],width:11.2},
  {name:'Young fir',h:6,r:.112,radius:1.58,bare:.09,layers:11,angle:.07,tint:[.39,.56,.50],width:4.8},
  {name:'Silver fir',h:15,r:.25,radius:2.84,bare:.18,layers:15,angle:.18,tint:[.63,.71,.49],width:8.3},
  {name:'Mountain pine',h:26,r:.412,radius:3.25,bare:.38,layers:16,angle:.14,tint:[.65,.72,.47],width:10.5},
  {name:'Forest maple',h:11,r:.27,width:11.2}
]
const asset=name=>new URL('../assets/forest/'+name,import.meta.url).href
const V=T.Vector3, tau=Math.PI*2
function random(seed){
  return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
}
const axis=a=>new V(Math.cos(a),0,Math.sin(a))

async function readTree(name){
  const res=await fetch(asset(name+'.tree'))
  if(!res.ok)throw new Error('Forest asset unavailable: '+name)
  const raw=await res.arrayBuffer()
  const [tag,n,k]=new Uint32Array(raw,0,3)
  if(tag!==827605586||12+n*48+k*2!==raw.byteLength)throw new Error('Invalid tree: '+name)
  const data=new Float32Array(raw,12,n*12)
  return {data,indices:new Uint16Array(raw,12+n*48,k),v:i=>new V().fromArray(data,i*12)}
}

async function loadTextures(bake=false){
  const loader=new T.TextureLoader()
  async function load(name,repeat=false){
    const t=await loader.loadAsync(asset(name+'.webp'))
    if(repeat)t.wrapS=t.wrapT=T.RepeatWrapping
    t.colorSpace=T.SRGBColorSpace
    t.anisotropy=repeat?4:2
    return t
  }
  const [fir,wood,needles,leaves,views]=await Promise.all([
    load('pine-bark',true),load('bark',true),load('boughs'),load('leaves'),bake?null:load('views')
  ])
  return {fir,wood,needles,leaves,views}
}

function buildSet(){
  const pos=[],norm=[],uv=[],color=[],index=[]
  return {
    add(p,n,s,t,k,rgb){
      pos.push(p.x,p.y,p.z);norm.push(n.x,n.y,n.z);uv.push(s,t)
      if(rgb)color.push(rgb[0]*k,rgb[1]*k,rgb[2]*k)
      else color.push(k,k,k)
      return pos.length/3-1
    },
    triangle(a,b,c){index.push(a,b,c)},
    quad(a,b,c,d){index.push(a,b,c,c,b,d)},
    mesh(){
      const g=new T.BufferGeometry()
      for(const [name,a,size] of [['position',pos,3],['normal',norm,3],['uv',uv,2],['color',color,3]])
        g.setAttribute(name,new T.Float32BufferAttribute(a,size))
      g.setIndex(index)
      return g
    }
  }
}

// The user's native trees have an curved trunk line. Keep the bends
// and the bark seam of each source ring, extend the base below sloping ground.
function growBole(source,spec,steps,wood){
  const {h,r}=spec,n=steps+1,rings=[]
  for(let j=0;j<9;j++){
    const c=new V()
    for(let k=0;k<steps;k++)c.add(source.v(j*n+k))
    rings.push(c.divideScalar(steps))
  }
  const scale=h/rings.at(-1).y
  const radius=r/source.v(n*2).sub(rings[2]).length()
  for(let j=-1;j<9;j++){
    const i=Math.max(0,j),c=rings[i]
    for(let k=0;k<=steps;k++){
      const id=i*n+k,off=source.v(id).sub(c)
      const p=c.clone().multiplyScalar(scale).addScaledVector(off,radius*(j<1?.98+.124*Math.sin(3*tau*k/steps):1))
      if(j<0)p.y=-1.94
      const normal=off.setY(.008/scale).normalize()
      const glow=(j<=0?.85:j===1?1.24:j>=4?.84:1.48)*source.data[id*12+8]
      const ix=wood.add(p,normal,k/steps,p.y/(tau*r*1.04),glow,[1.10,1.08,1.14])
      if(j>=0&&k>0)wood.quad(ix-n-1,ix-1,ix-n,ix)
    }
  }
  for(const ring of rings)ring.multiplyScalar(scale)
  return f=>{
    const height=f*h
    let j=1
    while(j<8&&rings[j].y<height)j++
    return rings[j-1].clone().lerp(rings[j],(height-rings[j-1].y)/(rings[j].y-rings[j-1].y))
  }
}

function branch(wood,o,d,r){
  const side=new V(-d.z,0,d.x).normalize()
  const up=new V().crossVectors(side,d).normalize()
  for(let j=0;j<3;j++){
    const theta=tau*j/3
    const n=side.clone().multiplyScalar(Math.cos(theta)).addScaledVector(up,Math.sin(theta))
    const i=wood.add(o.clone().addScaledVector(n,r),n,0,j*.21,.52)
    wood.add(o.clone().add(d).addScaledVector(n,.12*r),n,.8,j*.21,.64)
    if(j>0)wood.quad(i-2,i-1,i,i+1)
    if(j===2)wood.quad(i,i+1,i-4,i-3)
  }
}

// One anchored spray, with separately coloured shaded interior and lit tips.
// Two folded planes on different axes stay volumetric when seen from below.
function spray(crown,rng,spec,o,d,width,roll,shade,root){
  const tile=Math.floor(rng()*4)
  const u=(tile%2)*.5,v=tile>=2?.5:0
  const t=new V(-d.z,0,d.x).normalize()
  const b=new V().crossVectors(t,d).normalize()
  t.multiplyScalar(Math.cos(roll)).addScaledVector(b,Math.sin(roll))
  const bend=(rng()-.5)*width*.3
  for(let j=0;j<3;j++){
    const f=j*.5
    const q=o.clone().addScaledVector(d,f)
    if(j===1)q.y-=width*.14
    if(j===2)q.addScaledVector(t,bend)
    for(const s of [-.5,.5]){
      const p=q.clone().addScaledVector(t,width*s*(j===2?.82:1))
      p.y=Math.max(p.y,spec.h*.035+q.y*.035)
      const normal=p.clone().sub(root).setY(0).normalize()
      normal.y=.44+.65*f+.24*s*Math.sin(roll);normal.normalize()
      const k=shade*(.43+f*.61+s*.3*Math.sin(roll))
      const ix=crown.add(p,normal,u+(s+.5)*.474+.013,v+f*.466+.017,k,spec.tint)
      if(j>0&&s>0)crown.quad(ix-3,ix-2,ix-1,ix)
    }
  }
}

function conifer(source,index){
  const spec=species[index],{r,h,layers,bare,radius}=spec
  const rng=random(633+index*197)
  const wood=buildSet(), crown=buildSet()
  const centre=growBole(source,spec,index%2?6:8,wood)
  let heading=rng()*tau
  for(let j=0;j<layers;j++){
    const whorl=(j+rng()*.46)/layers
    const level=bare+whorl*(.975-bare)
    const arms=Math.floor(5+2.4*rng()-1.9*whorl)
    const len=radius*(1.08-.33*whorl-.69*whorl**2)*(.81+rng()*.24)
    heading+=tau*(.10+.39*rng())
    for(let i=0;i<arms;i++){
      const a=heading+(i+rng()*.39)*tau/arms
      const base=centre(level+(rng()-.5)*.027)
      const pitch=spec.angle+(rng()-.46)*.83+whorl*.51-.18
      const d=axis(a).setY(pitch).multiplyScalar(len*(.76+rng()*.49))
      const light=(.81+.44*whorl)*(.67+.62*rng())
      if(j<layers*.57)branch(wood,base,d.clone().multiplyScalar(.78),r*(.067+rng()*.052))
      const start=base.clone().addScaledVector(d,.048+rng()*.065)
      const width=len*(.55+rng()*.39)
      spray(crown,rng,spec,start,d,width,(rng()-.5)*.86,light,base)
      const raised=d.clone().multiplyScalar(.85+rng()*.23)
      raised.y+=len*(.08+rng()*.21)
      spray(crown,rng,spec,start,raised,width*.76,1.15+rng()*.63,light*1.08,base)
      if(j%3!==0){
        const twig=axis(a+(i%2?-.67:.67)).setY(pitch+.34).multiplyScalar(len*.72)
        spray(crown,rng,spec,base.clone().addScaledVector(d,.32),twig,width*.54,.8+rng(),light,base)
      }
      // Sparse pendulous shoots at the outer tips break up the silhouette.
      const outer=axis(a+(rng()-.5)*1.33).setY(.17-1.4*rng()).multiplyScalar(.49*len)
      const o=base.clone().addScaledVector(d,.59)
      spray(crown,rng,spec,o,outer,len*(.22+rng()*.25),rng()*2.51,light*1.2,base)
    }
  }
  // Broad upper whorls taper gradually into one central leader.
  for(let i=0;i<13;i++){
    const tier=i/13,base=centre(.885+.106*tier)
    const d=axis(i*2.4).multiplyScalar(radius*(.32-.25*tier)*(.68+rng()*.45)).setY(h*(.045+.027*rng())*(1-.40*tier))
    spray(crown,rng,spec,base,d,radius*(.34-.20*tier),.52+rng()*1.33,1.12,base)
  }
  // Small broken stubs below the live crown.
  for(let i=0;i<Math.floor(bare*h*2.8);i++){
    const root=centre(.064+bare*rng())
    branch(wood,root,axis(i*2.38+rng()*.41).setY(.48-rng()*.75).multiplyScalar(r*(1.22+rng()**3*2.14)),r*.113)
  }
  return [wood.mesh(),crown.mesh()]
}

function broadleaf(source){
  const {data,indices}=source,wood=buildSet(),crown=buildSet(),ids=[]
  for(let i=0;i<data.length/12;i++){
    const j=i*12,leaf=data[j+11]===1
    const p=source.v(i).multiplyScalar(.575)
    if(i<9)p.y-=.83
    const n=new V().fromArray(data,j+3)
    if(leaf)n.setY(n.y+.7).normalize()
    ids[i]=(leaf?crown:wood).add(p,n,data[j+6],data[j+7],data[j+8]*(.68+.03*p.y),leaf?[.64,.74,.81]:[.72,.76,.84])
  }
  for(let i=0;i<indices.length;i+=3){
    const a=indices[i],b=indices[i+1],c=indices[i+2]
    ;(data[a*12+11]?crown:wood).triangle(ids[a],ids[b],ids[c])
  }
  return [wood.mesh(),crown.mesh()]
}

async function makeModels(){
  const [pine,spruce,maple]=await Promise.all(['NativePineA','NativeSpruceA','Rounded'].map(readTree))
  return species.map((s,i)=>{
    const model=i===5?broadleaf(maple):conifer(i%2?spruce:pine,i)
    // The first rings are the continuous bole. Never punch a hole in the
    // side of a neighbouring trunk when only an overhanging branch intrudes.
    const rings=i===5?54:i%2?70:90
    const stem=new Uint8Array(model[0].attributes.position.count)
    stem.fill(1,0,rings)
    model[0].setAttribute('stem',new T.BufferAttribute(stem,1))
    return model
  })
}


function paint(maps,i,leaf,uniforms){
  const map=leaf?(i===5?maps.leaves:maps.needles):i%2?maps.wood:maps.fir
  const m=new T.MeshLambertMaterial({map,vertexColors:true,side:T.DoubleSide,alphaTest:leaf?.50:0})
  m.name=leaf?'Soft needle tips':'Weathered bark'
  m.customProgramCacheKey=()=> 'alpine-'+leaf+'-'+!!uniforms
  m.onBeforeCompile=shader=>{
    // The crown has radial normals shared by both faces of each spray.
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb=mix(vec3(dot(diffuseColor.rgb,vec3(.25,.59,.16))),diffuseColor.rgb,.57);')
    if(leaf)shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',T.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;',''))
    if(leaf)shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',[
      '#include <map_fragment>',
      'vec3 plane=cross(dFdx(vViewPosition),dFdy(vViewPosition));',
      'float edge=abs(dot(normalize(plane),normalize(vViewPosition)));',
      'diffuseColor.a*=smoothstep(.014,.122,edge);'
    ].join('\n'))
    if(uniforms)windAndFade(shader,uniforms,false,leaf)
  }
  return m
}

// A tapered line of sight to the actual body, narrower behind the car than
// beside it. Only the near colour pass participates. The depth-only shadow
// material and both reflection captures still see the complete stand.
const sightVertex=`
  sightMask=vec4(4.,4.,2.,0.);
  vec3 sight=forestTarget-cameraPosition;
  float length2=dot(sight,sight);
  if(probeMode<.5 && range<22. && length2>7.){
    vec3 axis=sight*inversesqrt(length2);
    vec2 right=normalize(vec2(-axis.z,axis.x));
    float side=abs(dot(right,forestHeading));
    vec2 halfSize=vec2(1.30+1.56*side,1.26+abs(axis.y)*(2.15-1.38*side));
    vec3 offset=(instanceMatrix*vec4(transformed,1.)).xyz-cameraPosition;
    vec3 up=cross(vec3(right.x,0.,right.y),axis);
    sightMask.xy=vec2(dot(offset.xz,right),dot(offset,up))/halfSize;
    sightMask.z=dot(offset,sight)/length2;
    // Hide a crossing trunk as a unit. Remaining edge boughs on neighbouring
    // trees fade only where they enter the camera-to-body cone.
    vec2 trunk=foot.xz-cameraPosition.xz;
    float t=dot(trunk,sight.xz)/max(dot(sight.xz,sight.xz),.01);
    float gap=abs(dot(trunk,right))-.31-max(t,0.)*halfSize.x;
    sightMask.w=(1.-smoothstep(.16,.45,gap))*smoothstep(-.14,0.,t)*(1.-smoothstep(.84,.98,t));
  }
`
const sightFragment=`
  float f=clamp(sightMask.z,0.,1.);
  float radius=.22+1.04*f;
  float cover=(1.-smoothstep(radius,radius+.05,length(sightMask.xy)))*(1.-smoothstep(.92,1.01,f));
  if(sightMask.z<1.)cover=max(cover,1.-smoothstep(1.65,1.72,length(vViewPosition)));
  cover=max(sightMask.w,cover);
  if(cover>0.&&cover>fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))) discard;
`

// Atlas-space alpha handoff follows branch detail. The two levels have the same foot,
// orientation, pigmentation and wind phase.
function windAndFade(shader,uniforms,far,leaf){
  Object.assign(shader.uniforms,uniforms)
  const head='uniform vec2 forestEye; uniform float forestTime; uniform float probeMode; varying float lodBlend;\n'+
    (far?'':'uniform vec3 forestTarget; uniform vec2 forestHeading; varying vec4 sightMask;\n')
  shader.vertexShader=head+(!far&&!leaf?'attribute float stem;\n':'')+shader.vertexShader.replace('#include <begin_vertex>',[
    '#include <begin_vertex>',
    'vec3 foot=instanceMatrix[3].xyz;',
    'float range=length(forestEye-foot.xz);',
    'lodBlend=mix(smoothstep(24.0,36.0,range),smoothstep(14.,20.,range),probeMode);',
    'float breeze=.0052*sin(forestTime*1.42+foot.x*.21+foot.z*.111)+.0021*sin(forestTime*2.65+foot.x*.07);',
    'transformed.x+=max(position.y-3.,0.)*breeze;',
    leaf?'transformed.z+=.031*min(length(position.xz),1.)*sin(forestTime*2.55+foot.x+position.y*.75);':'',
    far?'':sightVertex,
    !far&&!leaf?'if(stem>.5)sightMask.xyz=vec3(4.,4.,2.);':''
  ].join('\n'))
  const shaderFade=far?
    'float reveal=smoothstep(.0,.67,lodBlend); float cutoff=.366+.65*(1.-reveal);':
    'float reveal=1.-smoothstep(.47,1.,lodBlend); float cutoff=.49+.52*(1.-reveal);'
  shader.fragmentShader=head+shader.fragmentShader.replace('#include <alphatest_fragment>',[
    shaderFade,
    'float variation=.70+.30*fract(sin(dot(vMapUv,vec2(7.,.4)))*4.);',
    'if(diffuseColor.a*mix(variation,1.,reveal) < cutoff)discard;',
    far?'':sightFragment
  ].join('\n'))
}
const low=-.13, span=1.20
function distant(i,maps,uniforms){
  const {width,h}=species[i],planes=buildSet()
  for(let k=0;k<2;k++){
    const cell=i*2+k,u=(cell%4)/4,v=1-(1+Math.floor(cell/4))/3
    for(const t of [0,1])for(const f of [0,1]){
      const x=(f-.5)*width
      const p=new V(k?0:x,h*(low+t*span),k?-x:0)
      const id=planes.add(p,new V(k,0,1-k),u+.0015+f*.247,v+.008+t*.31746,1)
      if(f&&t)planes.quad(id-3,id-2,id-1,id)
    }
  }
  const mat=new T.MeshBasicMaterial({map:maps.views,side:T.DoubleSide,alphaTest:.365})
  mat.onBeforeCompile=s=>windAndFade(s,uniforms,true,false)
  mat.customProgramCacheKey=()=> 'alpine-far'
  return [planes.mesh(),mat]
}

const tile=32,hash=(x,z)=>x+128*z
function placeTrees(ground){
  const trees=[],chunks=new Map(),rng=random(1987)
  // Keep the road and bridge deck clear. A second, offset set of younger
  // trees fills the edges of dense stands, leaving clearings between them.
  const occupied=new Map()
  function overlaps(x,z,spacing){
    const ix=Math.floor(x*.4),iz=Math.floor(z*.4)
    for(let k=ix-1;k<=ix+1;k++)for(let j=iz-1;j<=iz+1;j++){
      for(let other=occupied.get(k+2048*j);other;other=other.next){
        if((other.x-x)**2+(other.z-z)**2<spacing*spacing)return true
      }
    }
    const key=ix+2048*iz
    occupied.set(key,{x,z,next:occupied.get(key)})
    return false
  }
  const step=4.55
  for(let j=-274;j<=274;j++)for(let k=-230;k<=230;k++){
    const x=(k+(rng()-.5)*.93)*step,z=(j+(rng()-.5)*.93)*step
    const g=ground(x,z)
    if(g.distance>142)continue
    if(g.distance<27&&rng()<.63){
      const a=x+(rng()-.5)*8,b=z+(rng()-.5)*8
      plant(a,b,ground(a,b),true)
    }
    plant(x,z,g,false)
  }
  function plant(x,z,g,under){
    if(g.open||g.distance<4.75||g.distance>142)return
    const d=g.distance
    const clump=.52*Math.sin(x*.08+z*.058)+.25*Math.sin(z*.155-x*.034)+.23*Math.cos(x*.171+z*.192)
    const density=.58+.35*(g.wide??.5)+.38*clump
    if(rng()>density*(d>90?.65:d<14?1.34:d<30?1.13:1))return
    if(d<92){
      const dx=ground(x+.72,z).height-g.height,dz=ground(x,z+.72).height-g.height
      if(dx*dx+dz*dz>1.26)return
    }
    if(overlaps(x,z,under?1.68:2.18))return
    const key=hash(Math.floor(x/tile),Math.floor(z/tile))
    if(!chunks.has(key))chunks.set(key,[])
    const sample=rng()
    let id=sample<.26?0:sample<.46?1:sample<.60?2:sample<.79?3:sample<.958?4:5
    if(under&&rng()<.55)id=rng()<.7?2:1
    if(!under&&d<9&&rng()<.43)id=rng()<.45?4:0
    const high=id===0||id===4
    const scale=high?.97+rng()*(id===4?.42:.61):.72+rng()*.57
    const size=high?.87+.48*rng():scale*(.73+.38*rng())
    const width=d<7&&!high?Math.min(size,(d-2.1)/(species[id].radius||5.1)):size
    const cool=.5+.18*Math.cos(x*.115-z*.047)+.32*(2*rng()-1)
    const silver=(.13+.5*cool)*Math.min(1,d/26)
    const light=(.85+rng()*.53)*(1+.34*silver+.16*clump)
    const tree={x,z,y:g.height-.105,r:species[id].r*width,id,angle:rng()*tau,width,scale,light,
      hue:.84+rng()*.31,blue:.91+.63*cool+.67*silver}
    trees.push(tree);chunks.get(key).push(tree)
  }
  function gather(x,z,r,fn){
    for(let j=Math.floor((z-r)/tile);j<=Math.floor((z+r)/tile);j++)
      for(let i=Math.floor((x-r)/tile);i<=Math.floor((x+r)/tile);i++){
        const a=chunks.get(hash(i,j))
        if(!a)continue
        for(const t of a){
          const dd=(x-t.x)**2+(z-t.z)**2
          if(dd<r*r)fn(t,dd)
        }
      }
  }
  function nearby(x,z,r=20){
    const list=[]
    gather(x,z,r,t=>list.push(t))
    return list
  }
  return {trees,gather,nearby}
}

function batch(scene,geo,material,count,name,near){
  const b=new T.InstancedMesh(geo,material,count)
  b.name=name
  b.castShadow=near
  b.receiveShadow=near
  b.frustumCulled=false
  b.renderOrder=near?1:4
  b.setColorAt(0,new T.Color())
  b.instanceMatrix.setUsage(T.DynamicDrawUsage)
  b.instanceColor.setUsage(T.DynamicDrawUsage)
  b.count=0
  scene.add(b)
  return b
}

export async function createForest(scene,ground){
  const [maps,models]=await Promise.all([loadTextures(),makeModels()])
  const {trees,gather,nearby}=placeTrees(ground)
  const uniforms={forestEye:{value:new T.Vector2()},forestTime:{value:0},probeMode:{value:0},
    forestTarget:{value:new V()},forestHeading:{value:new T.Vector2()}}
  const groups=species.map(({name},i)=>{
    const [trunk,leaves]=models[i]
    const bark=batch(scene,trunk,paint(maps,i,false,uniforms),720,name+' wood',true)
    const crown=batch(scene,leaves,paint(maps,i,true,uniforms),720,name+' foliage',true)
    const far=batch(scene,...distant(i,maps,uniforms),6500,name+' skyline',false)
    return {bark,crown,far}
  })
  let lastX=Infinity,lastZ=Infinity
  const matrix=new T.Matrix4(),scale=new V(),tint=new T.Color()
  function push(mesh){
    if(mesh.count>=mesh.instanceMatrix.count)return
    mesh.setMatrixAt(mesh.count,matrix)
    mesh.setColorAt(mesh.count++,tint)
  }
  let probing=false
  function setProbe(on){
    if(on===probing)return
    probing=on
    uniforms.probeMode.value=on?1:0
    for(const group of groups)for(const mesh of Object.values(group)){
      mesh.count=on?mesh.probeCount:mesh.mainCount
      mesh.visible=mesh.count>0
    }
  }
  const bands=Array.from({length:65},()=>[])
  function stage(t,dd){
    bands[Math.floor(Math.sqrt(dd)/5)].push(t)
  }
  function update(x,z,seconds=0,y=ground(x,z).height,yaw=0){
    setProbe(false)
    uniforms.forestEye.value.set(x,z)
    uniforms.forestTarget.value.set(x,y+1.04,z)
    uniforms.forestHeading.value.set(Math.sin(yaw),-Math.cos(yaw))
    uniforms.forestTime.value=seconds
    if((lastX-x)**2+(lastZ-z)**2<23)return
    lastX=x;lastZ=z
    for(const {bark,crown,far} of groups)bark.count=crown.count=far.count=0
    gather(x,z,308,stage)
    for(let j=0;j<bands.length;j++){
      const band=bands[j]
      for(const t of band){
        const dd=(t.x-x)**2+(t.z-z)**2
        const {bark,crown,far}=groups[t.id]
        matrix.makeRotationY(t.angle).scale(scale.set(t.width,t.scale,t.width)).setPosition(t.x,t.y,t.z)
        const b=t.light
        tint.setRGB(b*t.hue,b,b*t.blue)
        if(dd<41**2){
          push(crown)
          tint.setRGB(b*(1.05+.25*(t.hue-1)),b,b*(.96+.12*(t.blue-1)))
          push(bark)
        }
        if(dd>9**2){
          tint.setRGB(b*t.hue*.90,b*.91,b*(.91+.45*(t.blue-1)))
          push(far)
        }
      }
      if(j===4)for(const {bark,crown} of groups){
        bark.probeCount=bark.count
        crown.probeCount=crown.count
      }
      if(j===27)for(const {far} of groups)far.probeCount=far.count
      band.length=0
    }
    for(const group of groups)for(const mesh of Object.values(group)){
      mesh.visible=mesh.count>0
      mesh.mainCount=mesh.count
      for(const a of [mesh.instanceMatrix,mesh.instanceColor]){
        a.clearUpdateRanges()
        if(mesh.count)a.addUpdateRange(0,mesh.count*a.itemSize)
        a.needsUpdate=true
      }
    }
  }
  return {trees,nearby,update,setProbe}
}
