import {ground,bridges,clamp} from './route.js'

export function leaveCar(p,forest,verge){
  const c=Math.cos(p.yaw),s=Math.sin(p.yaw)
  function clear(x,z,prev){
    if(Math.abs(x)>1010||Math.abs(z)>1220)return false
    const u=x-p.x,v=z-p.z
    if(Math.abs(c*u+s*v)<1.37&&Math.abs(s*u-c*v)<3)return false
    for(const b of bridges){
      const a=Math.abs(x-b.x),h=Math.abs(z-b.z)
      if(h<b.h+.25&&Math.abs(a-3.64)<.43)return false
      if(h<b.h-.3&&a>3.64&&a<68)return false
    }
    for(const t of forest.nearby(x,z,2.3))if((x-t.x)**2+(z-t.z)**2<(t.r+.25)**2)return false
    for(const t of verge.bounds)if((x-t.x)**2+(z-t.z)**2<(t.r+.23)**2)return false
    return Math.abs(ground(x,z).height-prev)<.44
  }
  const a={walking:true,x:p.x,y:p.y,z:p.z,yaw:p.yaw,pitch:-.07,speed:0,time:p.time,distance:0}
  let ok=false
  for(const [dx,dz] of [[-1.65,0],[1.65,0],[0,3.5],[0,-3.5],[-2.1,1.25],[2.1,-1.25]]){
    const x=p.x+dx*c-dz*s,z=p.z+dx*s+dz*c
    if(clear(x,z,p.y)){a.x=x;a.z=z;a.y=ground(x,z).height;ok=true;break}
  }
  if(!ok)return null
  function move(keys,dt){
    const pace=keys.nitro?5.1:2.05
    const velocity=pace*(keys.throttle-keys.brake)
    a.yaw+=keys.steer*dt*1.86
    a.speed+=(velocity-a.speed)*-Math.expm1(-12*dt)
    const step=a.speed*dt,xx=a.x+Math.sin(a.yaw)*step,zz=a.z-Math.cos(a.yaw)*step
    const height=ground(a.x,a.z).height
    if(clear(xx,a.z,height))a.x=xx
    if(clear(a.x,zz,height))a.z=zz
    a.y+=(ground(a.x,a.z).height-a.y)*-Math.expm1(-24*dt)
    a.distance+=Math.abs(step);a.time+=dt
  }
  function view(cam){
    const bob=.023*clamp(Math.abs(a.speed)*.5)*Math.sin(6.6*a.distance)
    cam.position.set(a.x,a.y+1.70+bob,a.z)
    cam.rotation.set(a.pitch,-a.yaw,0,'YXZ')
    cam.fov=69;cam.updateProjectionMatrix()
  }
  return {a,move,view}
}
