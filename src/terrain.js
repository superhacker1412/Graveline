import * as T from 'three'
import {ground,ease,noise,clamp,bridges} from './route.js'

export async function maps(){
  const loader=new T.TextureLoader(),out={}
  await Promise.all(Object.entries({
    gravel:'gravel_ground_01_Diffuse.jpg', bump:'gravel_ground_01_nor_gl.jpg',
    dust:'park_dirt_Diffuse.jpg', earth:'forest_ground_04_Diffuse.jpg',
    leaf:'forest_leaves_03_Diffuse.jpg',cliff:'rock_face_03_Diffuse.jpg',crag:'rock_face_03_nor_gl.jpg',
    timber:'weathered_planks_Diffuse.jpg',grain:'weathered_planks_nor_gl.jpg',
    fern:'fern.webp',grass:'grass.webp',broad:'broad.webp'
  }).map(async ([name,path])=>{
    const t=await loader.loadAsync('./assets/world/'+path)
    t.wrapS=t.wrapT=T.RepeatWrapping
    t.anisotropy=name==='gravel'||name==='earth'?8:4
    if(!path.includes('nor_gl'))t.colorSpace=T.SRGBColorSpace
    out[name]=t
  }))
  return out
}
const details=`
  vec2 p=vSite.xz;
  vec2 r=mat2(.78,.625,-.625,.78)*p;
  vec3 gravel=texture2D(gravelTex,p*.264).rgb;
  vec3 fine=texture2D(gravelTex,r*.625).rgb;
  vec3 dust=texture2D(dustTex,r*.105).rgb;
  vec3 groundColor=texture2D(earthTex,p*.185).rgb;
  vec3 leaves=texture2D(leavesTex,r*.305).rgb;
  float dist=vInfo.x;
  float flecks=leaves.r+leaves.g*.6;
  float band=vInfo.z;
  float dirt=smoothstep(1.55,3.48,dist);
  float scar=dist-.16*sin(.13*r.y+.05*p.x)-.15*(band-.5)+.165*(fine.r-.23);
  float rut=(1.-smoothstep(.14,.63,abs(scar-.98)))+.38*(1.-smoothstep(.12,.48,abs(scar-2.12)));
  float center=1.-smoothstep(.15,.85,dist);
  vec3 track=mix(gravel,fine,.35)*vec3(.33,.387,.456);
  track=mix(track,groundColor*vec3(1.18,1.59,1.98),.29+.22*dirt);
  track*=.67+.32*vInfo.w+.37*band+.47*(dust.r-.12);
  track=mix(track,vec3(dot(track,vec3(.27,.61,.12))),.39); track*=1.06+rut*.19-center*.076;
  track=mix(track,track*.54+leaves*.45,smoothstep(1.65,3.16,dist));
  float vein=texture2D(bumpTex,p*.264).r;
  track*=.75+.5*vein;
  float verge=smoothstep(2.72,3.94,dist+1.1*(gravel.g-.18)+flecks*.65-.65*(vInfo.z-.5));
  vec3 floorColor=mix(groundColor*vec3(1.48,1.3,1.07),leaves*vec3(.99,.94,.93),.45+.25*band);
  float moss=smoothstep(.52,.89,band+.26*(vInfo.w-.4)+.35*dust.r);
  floorColor=mix(floorColor,dust*vec3(.29,.38,.25),moss*.78);
  floorColor*=.63+.55*vInfo.w+.25*band;
  vec3 base=mix(track,floorColor,verge);
  float steep=1.-abs(normalize(cross(dFdx(vSite),dFdy(vSite))).y);
  if(steep>.16){
    vec2 cliffUv=vec2(p.x+p.y*.52,vSite.y)*.14;
    vec3 stone=texture2D(rockTex,cliffUv).rgb;
    base=mix(base,stone*vec3(.64,.88,1.14),smoothstep(.16,.5,steep));
  }
  diffuseColor.rgb*=base*vInfo.y;
`
function trailMaterial(m){
  const material=new T.MeshLambertMaterial()
  material.onBeforeCompile=shader=>{
    const vars='varying vec4 vInfo; varying vec3 vSite;\n'
    shader.vertexShader=vars+'attribute vec4 terrainData;\n'+shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vSite=position; vInfo=terrainData;')
    shader.fragmentShader=vars+'uniform sampler2D gravelTex, dustTex, earthTex, leavesTex, rockTex, bumpTex;\n'+shader.fragmentShader.replace('#include <map_fragment>',details)
    for(const [k,name] of Object.entries({gravel:'gravel',dust:'dust',earth:'earth',leaves:'leaf',rock:'cliff',bump:'bump'}))shader.uniforms[k+'Tex']={value:m[name]}
  }
  return material
}
// A continuous terrain carries the road itself. Material changes, cambers and tire
// forces all sample the same distance field, including the three-way junctions.
const side=48
function tile(i,j,n,mat,forest){
  const ox=i*side,oz=j*side,step=side/n,w=n+1
  const verts=w*w+w*4,triangles=n*n*6+24*n
  const positions=new Float32Array(verts*3),info=new Float32Array(verts*4),index=new Uint16Array(triangles)
  let cursor=0
  for(let k=0;k<w;k++)for(let l=0;l<w;l++){
    const a=k*w+l, x=ox+step*l,z=oz+step*k,q=ground(x,z)
    positions[3*a]=x;positions[3*a+1]=q.bed;positions[3*a+2]=z
    info[4*a]=Math.min(q.distance,15);info[4*a+1]=1;info[4*a+2]=q.local;info[4*a+3]=q.wide
    if(l<n&&k<n){
      index[cursor++]=a;index[cursor++]=a+w;index[cursor++]=a+1
      index[cursor++]=a+1;index[cursor++]=a+w;index[cursor++]=a+w+1
    }
  }
  const roots=forest.nearby(ox+24,oz+24,42)
  for(const t of roots){
    const x0=(t.x-ox)/step,z0=(t.z-oz)/step,R=(t.r*4.5+2.3)/step
    for(let k=Math.max(0,Math.floor(z0-R));k<=Math.min(n,z0+R);k++)for(let l=Math.max(0,Math.floor(x0-R));l<=Math.min(n,x0+R);l++){
      const d=((x0-l)**2+(z0-k)**2)/(R*R)
      if(d<1)info[(k*w+l)*4+1]*=1-.72*(1-Math.sqrt(d))**2
    }
  }
  // Skirts cover the transition to the next, coarser ring.
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.BufferAttribute(positions,3))
  g.setAttribute('terrainData',new T.BufferAttribute(info,4))
  g.setIndex(new T.BufferAttribute(index,1))
  g.computeVertexNormals()
  const normals=g.attributes.normal.array
  let q=w*w
  for(const [start,inc] of [[0,1],[n,w],[w*w-1,-1],[n*w,-w]]){
    for(let l=0;l<w;l++,q++){
      const a=start+inc*l
      for(let t=0;t<4;t++)info[q*4+t]=info[a*4+t]
      for(let t=0;t<3;t++){positions[q*3+t]=positions[a*3+t];normals[q*3+t]=normals[a*3+t]}
      positions[q*3+1]-=4
      if(l===n)continue
      index[cursor++]=a;index[cursor++]=a+inc;index[cursor++]=q
      index[cursor++]=q;index[cursor++]=a+inc;index[cursor++]=q+1
    }
  }
  g.computeBoundingSphere()
  const mesh=new T.Mesh(g,mat);mesh.receiveShadow=true
  return mesh
}
export function createTerrain(scene,m,forest){
  const mat=trailMaterial(m),tiles=new Map(),queue=[]
  let ix,iz
  function update(x,z,force=false){
    const a=Math.floor(x/side),b=Math.floor(z/side)
    if(force||ix!==a||iz!==b){
      ix=a;iz=b;queue.length=0
      for(const [key,data] of tiles)if(Math.max(Math.abs(ix-data.i),Math.abs(iz-data.j))>7){
        scene.remove(data.mesh);data.mesh.geometry.dispose();tiles.delete(key)
      }
      for(let i=ix-7;i<=ix+7;i++)for(let j=iz-7;j<=iz+7;j++){
        const d=Math.max(Math.abs(i-ix),Math.abs(j-iz))
        const n=d<=1?64:d<=2?32:d<=4?16:8
        const key=i*10000+j,prior=tiles.get(key)
        if(prior?.n!==n)queue.push({key,i,j,n,d,prior})
      }
      queue.sort((a,b)=>a.d-b.d)
    }
    const t=performance.now()
    while(queue.length){
      const {key,i,j,n,prior}=queue.shift()
      if(prior){scene.remove(prior.mesh);prior.mesh.geometry.dispose()}
      const mesh=tile(i,j,n,mat,forest)
      scene.add(mesh);tiles.set(key,{n,i,j,mesh})
      if(!force&&performance.now()-t>2.5&&queue[0]?.d>0)break
    }
  }
  return {update,tiles}
}
export function mountains(scene,m){
  const n=272,size=6200,g=new T.PlaneGeometry(size,size,n,n).rotateX(-Math.PI/2)
  const p=g.attributes.position,col=[]
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getZ(i)
    const rim=ease(.85,1.8,Math.hypot(x/1090,z/1330))
    let relief=0,amp=1
    for(let k=1;k<=64;k*=2){
      const signal=1-Math.abs(noise(x*k*.001+18,z*k*.001+51)*2-1)
      relief+=amp*signal*signal;amp*=.53
    }
    const y=8+rim*(205+304*relief)
    p.setY(i,y);g.attributes.uv.setXY(i,x/53,z/53)
    const snow=ease(560,744,y+65*noise(x*.04,z*.04))
    col.push(.32+snow*1.45,.47+snow*2.35,.59+snow*3)
  }
  g.setAttribute('color',new T.Float32BufferAttribute(col,3))
  g.computeVertexNormals()
  const mat=new T.MeshLambertMaterial({vertexColors:true,map:m.cliff})
  mat.fog=false
  mat.onBeforeCompile=s=>{
    s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>',`
      float distanceToEye=1./gl_FragCoord.w;
      float haze=.18+.76*smoothstep(435.,3350.,distanceToEye);
      outgoingLight=mix(outgoingLight*vec3(.68,.78,.93),vec3(.71,.78,.82),haze);
      #include <opaque_fragment>`)
  }
  const ridge=new T.Mesh(g,mat)
  scene.add(ridge)
}
