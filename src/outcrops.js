import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {at,routes,ground} from './route.js'

// Survey points on the outer face of bends. Front edge of a scan is local +Z.
export const stations=[
  [[446,1,21,11],[465,1,24,17],[488,1,21,14],[510,-1,27,12],[532,-1,23,13],
    [562,-1,29,16],[591,-1,25,13],[632,1,20,9],[655,1,20,9],[758,-1,24,11],
    [819,1,28,16],[849,1,19,9],[953,1,20,10],[979,1,26,15],[1082,-1,27,16],
    [1363,-1,34,25],[1390,-1,32,17],[1725,1,34,22],[1758,1,34,15]],
  [[363,1,24,10],[641,-1,39,21],[672,-1,41,28],[711,-1,48,24],[761,-1,51,33],
    [982,1,37,19],[1214,1,24,18],[1341,1,28,22],[1371,1,30,24],[1398,1,33,23],
    [1431,1,39,25],[1516,1,27,30],[1672,1,30,13],[1744,1,28,27],[1822,1,44,16],
    [1907,-1,37,21],[1936,-1,30,23],[1970,-1,43,17],[2291,-1,31,21],[2324,-1,37,17],
    [2540,1,22,18],[2765,-1,29,17],[3025,-1,24,13],[3220,1,25,15],[3712,-1,32,14]],
  [[285,1,23,14],[417,-1,27,15],[441,-1,25,16],[468,-1,31,20],[920,-1,32,17],
    [1267,1,25,11],[1292,1,27,12],[1518,1,30,15],[2157,1,30,13],[2447,1,23,14],
    [2733,-1,22,9],[3150,-1,27,12],[3172,-1,25,15],[3581,1,39,24]]
]
export async function loadFaces(scene,verge){
  const loader=new GLTFLoader()
  const parts=await Promise.all(['rock_face_01','rock_face_02'].map(async name=>{
    const gltf=await loader.loadAsync('./assets/stone/'+name+'/'+name+'.gltf')
    const obj=gltf.scene.children[0],g=obj.geometry
    g.computeBoundingBox()
    const box=g.boundingBox,mid=box.getCenter(new T.Vector3()),sz=box.getSize(new T.Vector3())
    g.translate(-mid.x,-box.min.y,-box.max.z)
    g.scale(1/sz.x,1/sz.y,1/sz.z)
    g.computeBoundingSphere()
    const mat=obj.material
    mat.map.anisotropy=4
    mat.color.setRGB(.89,1.05,1.18)
    mat.side=T.DoubleSide;mat.normalScale.set(.77,.77)
    return obj
  }))
  const faces=[],blocks=[]
  for(const [id,list] of stations.entries()){
    for(const [s,side,width,h] of list){
      const pt=at(routes[id],s),nx=side*Math.cos(pt.yaw),nz=side*Math.sin(pt.yaw)
      const obj=parts[(faces.length+id)%2].clone()
      const d=8.3+width*.14
      const x=pt.x+nx*d,z=pt.z+nz*d
      const height=ground(x,z).height
      obj.scale.set(width,h*1.27,Math.min(15,h*.82))
      obj.rotation.y=Math.atan2(-nx,-nz)
      obj.position.set(x,Math.min(pt.y,height)-.20*h,z)
      obj.receiveShadow=true;obj.castShadow=true
      obj.visible=false
      scene.add(obj)
      faces.push(obj)
      for(let j=-.31;j<=.31;j+=.15){
        const cx=x+nz*j*width+nx*4.9,cz=z-nx*j*width+nz*4.9
        if(ground(cx,cz).distance>9)blocks.push({x:cx,z:cz,r:4.28})
      }
    }
  }
  return (x,z)=>{
    const obstacle=verge.bounds
    obstacle.length=verge.localCount
    for(const f of faces)f.visible=(x-f.position.x)**2+(z-f.position.z)**2<164**2
    for(const t of blocks)if((t.x-x)**2+(t.z-z)**2<28**2)obstacle.push(t)
  }
}
