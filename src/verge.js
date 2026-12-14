import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {seeded,noise,clamp,ground,bridges,nearest} from './route.js'

export function crossings(scene,m){
  const wood=new T.MeshStandardMaterial({map:m.timber,normalMap:m.grain,normalScale:new T.Vector2(.36,.36),roughness:.83,color:0xe6dccc})
  wood.color.setRGB(4.2,4.46,4.74)
  const rail=new T.MeshStandardMaterial({color:0x928d81,roughness:.68,metalness:.24})
  const tie=new T.MeshStandardMaterial({color:0x493e32,roughness:.65})
  for(const b of bridges){
    const groups=new Map()
    function beam(x,y,z,l,h,w,mat,angle=0){
      const g=new T.BoxGeometry(l,h,w).rotateX(angle).translate(b.x+x,b.y+y,b.z+z)
      if(mat===wood){
        const uv=g.attributes.uv
        for(let i=0;i<uv.count;i++){const u=uv.getX(i),v=uv.getY(i);uv.setXY(i,v*.3+z/3,u*1.9)}
      }
      if(!groups.has(mat))groups.set(mat,[])
      groups.get(mat).push(g)
    }
    for(let j=-b.h;j<b.h;j++)beam(0,-.129,j+.5,7.48,.258,.994,wood)
    for(const sign of [-1,1]){
      const x=3.64*sign
      const count=Math.round(b.h/1.7),len=b.h*2/count
      for(let i=0;i<=count;i++){
        const z=-b.h+len*i
        beam(x,.52,z,.17,1.2,.17,rail)
        beam(x,.09,z,.195,.27,.235,tie)
        if(i<count){
          beam(x,.57,z+len*.25,.088,1.86,.094,rail,Math.atan(len*.58))
          beam(x,.57,z+len*.75,.088,1.86,.094,rail,-Math.atan(len*.58))
        }
        if(i===0||i===count)beam(x,.92,z,.174,.12,.174,new T.MeshBasicMaterial({color:0xeee2c7}))
      }
      beam(x,.54,0,.11,.08,b.h*2,rail)
      beam(x,1.15,0,.19,.13,b.h*2+.24,rail)
      beam(x,.035,0,.18,.14,2*b.h,rail)
      beam(x*.8,-.49,0,.32,.53,b.h*2,tie)
      for(const end of [-1,1])beam(x*.8,-4.9,end*(b.h-5),.56,9,.68,tie)
    }
    for(const [mat,array] of groups){
      const obj=new T.Mesh(mergeGeometries(array),mat)
      obj.castShadow=obj.receiveShadow=true;scene.add(obj)
    }
    const creek=new T.Mesh(new T.PlaneGeometry(125,2*b.h-15).rotateX(-Math.PI/2),new T.MeshStandardMaterial({color:0x466165,normalMap:m.bump,normalScale:new T.Vector2(.12,.09),roughness:.21,metalness:.39}))
    creek.position.set(b.x,b.y-7,b.z);creek.receiveShadow=true;scene.add(creek)
  }
}
function fronds(type){
  const pos=[],uv=[],color=[],inds=[]
  const rng=seeded(51942+type),count=[13,6,11][type],length=type===0?5:2
  for(let i=0;i<count;i++){
    const a=i*2.399+.37*rng(),c=Math.cos(a),s=Math.sin(a),width=[.284,.81,.34][type]*(.62+.44*rng())
    const scale=.69+rng()*.44,lie=i/count
    for(let j=0;j<=length;j++){
      const t=j/length
      const h=type===0?(t*(1.91-.62*lie)-(1.38-.34*lie)*t*t+.09*t)*scale:t*scale*(type===1?.72:.88)
      const r=type===0?.96*Math.pow(t,1.37)*scale*(1.28-lie*.86):t*(.73-.46*lie)*scale
      for(const f of [-1,1]){
        const v=pos.length/3
        const depth=width*f*(type===0?(.6+.5*t):1)
        pos.push(c*r-depth*s,h-.09+depth*.23*Math.sin(a),s*r+depth*c)
        uv.push((f+1)/2,t)
        const ao=.44+.56*t
        color.push(ao,ao,ao)
        if(j&&f===1)inds.push(v-3,v-2,v,v-3,v,v-1)
      }
    }
  }
  const g=new T.BufferGeometry()
  for(const [name,array,n] of [['position',pos,3],['uv',uv,2],['color',color,3]])g.setAttribute(name,new T.Float32BufferAttribute(array,n))
  g.setIndex(inds);g.computeVertexNormals()
  const normals=g.attributes.normal
  for(let i=0;i<normals.count;i++)normals.setXYZ(i,normals.getX(i)*.6,.78,normals.getZ(i)*.6)
  return g
}
function foliage(tex,color,wind){
  const mat=new T.MeshLambertMaterial({map:tex,color,vertexColors:true,side:T.DoubleSide,alphaTest:.39})
  mat.onBeforeCompile=s=>{
    s.uniforms.wind=wind;s.uniforms.centre=wind.focus
    s.fragmentShader=s.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
      vec3 vleaf=diffuseColor.rgb;
      float lum=dot(vleaf,vec3(.22,.64,.14));
      diffuseColor.rgb=mix(vec3(lum),vleaf,.58)*vec3(1.16,1.03,.98)+vec3(.019,.022,.018);
    `)
    s.vertexShader='uniform float wind; uniform vec3 centre;\n'+s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      vec3 ray=centre-cameraPosition;
      float d2=dot(ray,ray);
      if(d2>5.){
        vec3 fromEye=instanceMatrix[3].xyz-cameraPosition;
        float k=dot(fromEye,ray)/d2;
        if(k<.91){
          float edge=length(fromEye.xz-ray.xz*k);
          transformed.y-=3.1*(1.-smoothstep(1.18,2.5,edge))*smoothstep(-.28,.04,k)*(1.-smoothstep(.53,.91,k));
        }
      }
      transformed.x+=.037*uv.y*uv.y*sin(wind*1.44+instanceMatrix[3].z*.7+instanceMatrix[3].x);
    `)
    s.fragmentShader=s.fragmentShader.replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\n if (!gl_FrontFacing) normal = -normal;')
  }
  return mat
}
function boulder(seed){
  const g=new T.DodecahedronGeometry(1,3),pos=g.attributes.position,uv=g.attributes.uv
  for(let i=0;i<pos.count;i++){
    let x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i)
    const fissure=.81+.33*noise((x+y)*3.25+seed,z*2.4+y)+.13*noise(x*11+seed,y*9+z)
    x=(x+.27*y)*fissure;y=(.85*Math.tanh(y*1.58)+.16*z-.12*x)*fissure;z*=fissure
    pos.setXYZ(i,x,y,z)
    uv.setXY(i,(x+.24*z)*.56+.1*seed,(y-.69*z)*.62)
  }
  g.computeVertexNormals()
  return g
}

export function createVerge(scene,m){
  const wind={value:0,focus:{value:new T.Vector3()}}
  const rock=new T.MeshStandardMaterial({map:m.cliff,normalMap:m.crag,roughness:.94,color:new T.Color(.64,.88,1.26)})
  const gravel=rock.clone()
  // Match the chase camera's sight line without removing a whole cliff,
  // its shadow, or its reflection. vViewPosition points back towards the eye.
  const bodyToEye={value:new T.Vector3()}
  rock.onBeforeRender=(renderer,scene,camera)=>{
    if(camera.parent instanceof T.CubeCamera)bodyToEye.value.set(0,0,0)
    else bodyToEye.value.copy(wind.focus.value).applyMatrix4(camera.matrixWorldInverse).negate()
  }
  rock.onBeforeCompile=s=>{
    s.uniforms.bodyToEye=bodyToEye
    s.fragmentShader='uniform vec3 bodyToEye;\n'+s.fragmentShader.replace('#include <clipping_planes_fragment>',`#include <clipping_planes_fragment>
      float reach=dot(bodyToEye,bodyToEye);
      if(reach>9. && dot(vViewPosition,vViewPosition)<reach){
        float t=dot(vViewPosition,bodyToEye)/reach;
        float edge=length(vViewPosition-bodyToEye*t)-(1.1+2.32*t);
        float fade=(1.-smoothstep(.0,.09,edge))*(1.-smoothstep(.94,.99,t));
        if(fade>fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))) discard;
      }
    `)
  }
  const sources=[
    [fronds(0),foliage(m.fern,new T.Color(2.8,1.75,3.14),wind)],
    [fronds(1),foliage(m.broad,0x929962,wind)],
    [fronds(2),foliage(m.grass,0x81915c,wind)],
    [boulder(63),rock],[boulder(782),rock],[new T.DodecahedronGeometry(.85,0),gravel]
  ]
  const object=new T.Object3D(),color=new T.Color(),active=new Map(),bounds=[]
  // The exposed face on the outside of the turn beyond the first bridge.
  const fixed=[
    [27,329,9,10,9],[23,317,12,13,8],[21,305,13,15,9],[10,298,12,12,7],
    [10,288,8,9,11],[32,276,15,7,9],[-55,281,11,6,16],
    [-63,247,15,16,13],[-42,235,8,7,12],[79,207,17,14,11],[88,190,13,20,14],
    [80,170,17,12,15],[-28,84,17,13,9],[-40,66,13,15,9],[9,6,8,9,8],
    [56,-43,8,6,11],[69,-59,10,15,14],[74,-70,14,18,12]
  ]
  const faces=new T.InstancedMesh(sources[3][0],rock,fixed.length)
  let slots=0
  for(const [x,z,l,h,w] of fixed){
    const q=ground(x,z)
    if(q.distance<Math.max(l,w)+5)continue
    object.position.set(x,q.height-.28*h,z)
    object.scale.set(l,h,w);object.rotation.set(.16,slots*1.7,-.2);object.updateMatrix()
    faces.setMatrixAt(slots++,object.matrix)
    bounds.push({x,z,r:Math.min(l,w)*.78})
  }
  faces.count=slots;faces.receiveShadow=faces.castShadow=true;scene.add(faces)
  const fixedCount=bounds.length
  let localCount=fixedCount
  const size=32
  function generate(i,j){
    const rng=seeded((i*15061^j*124617)+1862423)
    const items=sources.map(()=>[]),stones=[]
    function add(k,x,y,z,scale,h,tone){
      object.position.set(x,y,z)
      object.rotation.set(k>=3?rng()*.42:0,rng()*6.283,k>=3?rng()*.27:0)
      object.scale.set(scale,h,scale*(.8+.4*rng()))
      object.updateMatrix()
      items[k].push([object.matrix.clone(),tone])
    }
    for(let l=0;l<354;l++){
      const x=(i+rng())*size,z=(j+rng())*size
      const q=ground(x,z),d=q.distance
      if(q.open===1||d<3.32||d>110)continue
      const wide=q.wide,s=clamp((d-3.3)*.52)
      if(rng()<.052){
        const k=rng()<.5?3:4
        const rad=Math.min(d-3.25,.12+Math.pow(rng(),4)*(d>11?4.7:1.27))
        if(rad>.59)stones.push({x,z,r:rad*.77})
        add(k,x,q.height-rad*.18,z,rad,rad*(.51+rng()*.54),.5+.57*rng())
      }else if(q.local+.25*wide>.53||rng()<.28){
        const k=rng()<.56?0:1
        const rad=(1.05+rng()*1.1)*(.47+.53*s)
        add(k,x,q.height-.046,z,rad,rad*(.6+.56*rng()),.77+.86*rng())
        if(l%3===0){
          for(let a=0;a<3;a++){
            const u=x+rng()*2-1,v=z+rng()*2-1,t=ground(u,v)
            if(t.distance>3.62)add(1,u,t.height-.05,v,.51,.56,.65+rng()*.42)
          }
        }
      }
    }
    for(let k=0;k<890;k++){
      const x=(i+rng())*size,z=(j+rng())*size
      const q=ground(x,z)
      if(q.open===1||q.distance>20)continue
      if(q.distance<3.65){
        if(rng()<.34)add(5,x,q.height+.004,z,.023+rng()*.077,.009+.033*rng(),.42+rng()*.65)
        continue
      }
      const h=(.2+rng()*.38)*(.64+q.local)
      add(2,x,q.height-.05,z,h*1.23,h,.68+.45*rng())
    }
    const meshes=[]
    for(let k=0;k<items.length;k++){
      const data=items[k]
      if(!data.length)continue
      const mesh=new T.InstancedMesh(...sources[k],data.length)
      for(let n=0;n<data.length;n++){
        mesh.setMatrixAt(n,data[n][0])
        mesh.setColorAt(n,color.setScalar(data[n][1]))
      }
      mesh.computeBoundingSphere()
      mesh.castShadow=k===3||k===4;mesh.receiveShadow=true
      mesh.userData.type=k
      meshes.push(mesh)
    }
    meshes.stones=stones
    return meshes
  }
  let cx,cz
  function update(x,z,t,y=ground(x,z).height){
    wind.focus.value.set(x,y+1,z)
    wind.value=t
    const a=Math.floor(x/size),b=Math.floor(z/size)
    if(a===cx&&b===cz)return
    cx=a;cz=b
    bounds.length=fixedCount
    const keep=new Set()
    for(let i=a-2;i<=a+2;i++)for(let j=b-2;j<=b+2;j++){
      const key=i*1000+j
      keep.add(key)
      if(!active.has(key)){
        const meshes=generate(i,j);active.set(key,meshes)
        for(const mesh of meshes)scene.add(mesh)
      }
      bounds.push(...active.get(key).stones)
      for(const mesh of active.get(key)){
        const k=mesh.userData.type
        mesh.visible=(k!==2&&k!==5)||Math.max(Math.abs(i-a),Math.abs(j-b))<=1
      }
    }
    localCount=bounds.length
    for(const [key,list] of active)if(!keep.has(key)){
      for(const mesh of list){scene.remove(mesh);mesh.dispose()}
      active.delete(key)
    }
  }
  return {update,bounds,active,get localCount(){return localCount}}
}
