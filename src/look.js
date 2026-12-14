import * as T from 'three'
import {createLens} from './lens.js'
import {clamp,ease,ground} from './route.js'

function overcast(scene){
  // Soft overcast light; all directions are continuous, including zenith.
  const sky=new T.Mesh(new T.SphereGeometry(3100,40,24),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,
    vertexShader:`varying vec3 eye;
      void main(){ eye=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position.z=gl_Position.w; }`,
    fragmentShader:`varying vec3 eye;
      float hash(vec2 q){vec3 a=fract(q.xyx*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
      float n(vec2 v){vec2 p=floor(v),f=fract(v);f=f*f*(3.-2.*f);
        return mix(mix(hash(p),hash(p+vec2(1,0)),f.x),mix(hash(p+vec2(0,1)),hash(p+1.),f.x),f.y);}
      void main(){
        vec3 dir=normalize(eye);vec2 uv=dir.xz/(max(.0,dir.y)+.17);
        float cloud=.64*n(uv*3.)+.23*n(uv*6.1)+.1*n(uv*13.)+.03*n(uv*33.);
        vec3 color=mix(vec3(1.8,1.91,1.97),vec3(.45,.60,.74),smoothstep(.04,.88,dir.y));
        color=mix(color,vec3(2.23,2.08,1.87),smoothstep(.15,.89,cloud));
        color+=vec3(1.,.9,.75)*1.2*pow(max(0.,dot(dir,normalize(vec3(-.54,.76,.38)))),7.);
        gl_FragColor=vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }))
  sky.frustumCulled=false;sky.renderOrder=-16
  scene.add(sky);return sky
}
export function graphics(canvas){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'})
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(56,1,.056,4600)
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.toneMappingExposure=1.0
  renderer.info.autoReset=false
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap
  renderer.shadowMap.autoUpdate=false
  renderer.debug.onShaderError=(gl,pr,vs,fs)=>{throw Error(gl.getShaderInfoLog(vs)+' '+gl.getShaderInfoLog(fs)+' '+gl.getProgramInfoLog(pr))}
  const sky=overcast(scene),lens=createLens(renderer)
  const sun=new T.DirectionalLight(0xffedd4,2.3)
  const ambient=new T.HemisphereLight(0xe4efff,0x988678,1.65)
  sun.castShadow=true;sun.shadow.mapSize.set(2048,2048)
  sun.shadow.intensity=.7
  Object.assign(sun.shadow.camera,{left:-29,right:29,top:29,bottom:-29,near:.1,far:126})
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.bias=-.00024;sun.shadow.normalBias=.039;sun.shadow.radius=2.4
  scene.add(sun,sun.target,ambient)
  scene.fog=new T.FogExp2(0xb7c5c6,.00365)
  const probe=new T.WebGLCubeRenderTarget(256,{generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter,type:T.HalfFloatType})
  const cube=new T.CubeCamera(.25,125,probe)
  scene.add(cube)
  const steadyCube=new T.WebGLCubeRenderTarget(128,{type:T.HalfFloatType})
  const light=new T.CubeCamera(.35,185,steadyCube)
  let frame=0,px,pz,face=0,sx,sz,shadowFrame=0
  function draw(car,p,force=false,quality=1,forest=null){
    renderer.info.reset()
    sky.position.copy(camera.position)
    const sh=force||sx===undefined||Math.hypot(p.x-sx,p.z-sz)>4
    if(sh){
      // Fix the shadow grid in world space between refreshes.
      sx=p.x;sz=p.z
      sun.target.position.set(p.x+7*Math.sin(p.yaw),p.y,p.z-7*Math.cos(p.yaw))
      sun.position.copy(sun.target.position).add(new T.Vector3(-34,54,24))
    }
    if(!scene.environment||force||(!p.walking&&(Math.hypot(px-p.x,pz-p.z)>.09||frame%36===0))){
      const full=!scene.environment||force||Math.hypot(px-p.x,pz-p.z)>16
      car.root.visible=false;forest?.setProbe?.(true)
      const visible=[]
      for(const mesh of scene.children){
        if(!mesh.isMesh||!mesh.visible||mesh===sky)continue
        if(mesh.userData.type===2||mesh.userData.type===5||
          mesh.isInstancedMesh&&mesh.userData.type===0||
          mesh.geometry?.boundingSphere&&!mesh.isInstancedMesh&&mesh.geometry.boundingSphere.center.distanceTo(car.root.position)>115&&mesh.geometry.boundingSphere.radius<95){
          visible.push(mesh);mesh.visible=false
        }
      }
      cube.position.copy(car.root.position);cube.position.y+=1.36
      if(!scene.environment){
        light.position.copy(cube.position)
        light.update(renderer,scene)
        scene.environment=steadyCube.texture
        scene.environmentIntensity=.39
      }
      if(full){
        cube.update(renderer,scene);car.setProbe(probe.texture)
      }else{
        cube.updateMatrixWorld()
        const count=quality>1?2:1
        for(let j=0;j<count;j++){
          const f=[5,0,4,1,2,3][face++%6]
          probe.texture.generateMipmaps=j===count-1
          renderer.setRenderTarget(probe,f)
          renderer.render(scene,cube.children[f])
        }
        renderer.setRenderTarget(null)
      }
      car.root.visible=true;forest?.setProbe?.(false)
      for(const mesh of visible)mesh.visible=true
      px=p.x;pz=p.z
    }
    renderer.shadowMap.needsUpdate=sh||quality>1||shadowFrame++%2===0
    lens(scene,camera,p,force,quality)
    frame++
  }
  function resize(scale=1){
    renderer.setPixelRatio(1)
    const factor=Math.min(devicePixelRatio,1920/innerWidth,1140/innerHeight)*scale
    renderer.setSize(Math.round(innerWidth*factor),Math.round(innerHeight*factor),false)
    camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix()
  }
  return {scene,camera,renderer,resize,draw,sun,ambient}
}

const follow=(a,b,rate,dt)=>a+(b-a)*-Math.expm1(-rate*dt)
export function rig(camera,car){
  let yaw,boom=6.7,lift=0,pitch=0,offset=0,roll=0,previousMode=-1
  const aim=new T.Vector3(),up=new T.Vector3(0,1,0)
  return (p,dt,settings,orbit=0,tilt=0,snap=false)=>{
    const mode=settings.cam,v=Math.abs(p.speed),q=ease(1,37,v)
    const cut=snap||yaw==null||mode!==previousMode
    previousMode=mode
    car.setInterior(mode===2)
    const travel=v>2&&p.gear>0?Math.atan2(p.vx,-p.vz):p.yaw
    const slip=Math.atan2(Math.sin(travel-p.yaw),Math.cos(travel-p.yaw))
    const desired=p.yaw+clamp(slip,-1.12,1.12)*(.43+.38*p.drift)
    const damping=cut?1:-Math.expm1(-(6.4-1.45*q)*dt)
    yaw=cut?desired:yaw+Math.atan2(Math.sin(desired-yaw),Math.cos(desired-yaw))*damping
    const rough=settings.shake*ease(.25,6,v)*(.93-.44*q)
    const jiggle=rough*(.015*Math.sin(1.7*p.distance)+.024*Math.sin(10.1*p.time)+.013*Math.sin(.41*p.distance))
    const dist=(mode===1?9.4+.51*q:5.85+.19*q)+clamp(p.accel*.018,-.16,.14)
    const y=mode===1?3.79:2.34
    pitch=cut?p.roadPitch:follow(pitch,p.roadPitch,4.8,dt)
    boom=cut?dist:follow(boom,dist,3.5,dt)
    lift=cut?p.y:follow(lift,p.y,19,dt)
    roll=cut?0:follow(roll,clamp(.17*p.roll-.0021*p.lateralAcc,-.052,.052),4,dt)
    const angle=yaw+orbit
    const fov=(mode===2?65:mode===3?67:55.6+4.3*q)+(mode<2?4.6:2.2)*p.boost
    camera.fov=cut?fov:follow(camera.fov,fov,4.2,dt)
    camera.updateProjectionMatrix()
    if(mode>=2){
      camera.position.copy(mode===2?car.eye:car.hood).applyQuaternion(car.root.quaternion).add(car.root.position)
      camera.position.y+=.32*jiggle
      camera.quaternion.copy(car.root.quaternion)
      camera.rotateY(-orbit-p.steer*.21)
      camera.rotateX((mode===2?-.118:-.083)-tilt+.037*jiggle)
      return
    }
    const back=boom*Math.max(1,1.36/camera.aspect)
    const x=p.x-Math.sin(angle)*back,z=p.z+Math.cos(angle)*back
    const dz=-Math.cos(orbit)*pitch*back+Math.sin(orbit)*p.roadRoll*back
    const height=lift+y+dz+tilt*back+jiggle
    const adjust=Math.max(0,ground(x,z).height+.73-height)
    offset=cut?adjust:Math.max(adjust,follow(offset,adjust,5,dt))
    camera.position.set(x,height+offset,z)
    aim.set(p.x+1.3*Math.sin(angle),lift+(mode===0?1.77:1.74)+.8*pitch+.14*offset+jiggle*.18,p.z-1.3*Math.cos(angle))
    camera.up.copy(up);camera.lookAt(aim)
    camera.rotateZ(roll+.057*jiggle)
    camera.rotateX(rough*.00136*Math.sin(1.26*p.distance)+clamp(p.impact,0,1)*.013*Math.sin(55*p.time))
  }
}
