// Graveline · the three crossings of one continuous mountain basin. World units: metres.
export const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x))
export function ease(a,b,v){const t=clamp((v-a)/(b-a)); return t*t*(3-2*t)}
export function seeded(seed){return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)}
export function hash(x,z){
  let a=Math.imul(x,1779033703)^Math.imul(z,1925293171)
  a=Math.imul(a^a>>>15,2246822507); a=Math.imul(a^a>>>13,3266489909)
  return ((a^a>>>16)>>>0)/4294967296
}
export function noise(x,z){
  const i=Math.floor(x),k=Math.floor(z)
  let a=x-i,b=z-k;a*=a*(3-2*a);b*=b*(3-2*b)
  return ((1-a)*hash(i,k)+a*hash(i+1,k))*(1-b)+b*((1-a)*hash(i,k+1)+a*hash(i+1,k+1))
}
const south=[-28,780,65], north=[-84,-850,92]
const lines=[
  [south,[-25,698,64],[-42,634,61],[-23,579,57],[-5,540,54],[0,506,53],[0,467,51],[0,443,51],[0,410,51],[0,389,51],
  [9,361,52],[5,339,53],[-27,309,55],[-35,285,56],[-19,259,57],[28,237,58],[46,216,59],[48,185,60],[48,152,60],[48,128,60],[48,97,60],[33,67,61],[-12,40,63],[-18,10,65],[24,-25,69],[40,-63,72],[2,-129,76],[-4,-167,78],[19,-196,81],
  [113,-254,84],[127,-295,86],[101,-355,89],[0,-400,92],[-17,-455,96],[35,-552,101],[30,-600,102],[-62,-667,99],[-102,-740,95],north],
  [north,[-69,-954,89],[7,-1030,84],[167,-1054,79],[275,-991,79],[408,-999,86],[525,-916,96],[651,-857,109],[715,-746,117],[685,-609,117],[717,-548,114],[800,-477,108],[832,-362,103],[772,-290,100],[641,-249,100],[580,-140,109],[504,-99,111],[426,-30,109],[462,44,104],[596,86,93],[710,151,87],[727,211,84],[678,266,79],[593,281,75],[590,331,73],[673,364,69],[781,447,60],[787,553,55],[727,627,55],[610,647,56],[543,732,60],[534,851,64],[481,897,65],[337,898,70],[254,996,71],[142,1030,69],[20,993,66],[-26,900,65],south],
  [north,[-149,-934,94],[-242,-959,101],[-326,-890,108],[-350,-763,113],[-421,-727,108],[-552,-793,99],[-660,-789,89],[-777,-661,81],[-817,-531,70],[-765,-435,66],[-660,-390,61],[-526,-399,55],[-437,-333,52],[-443,-270,49],[-520,-207,49],[-693,-177,44],[-774,-98,40],[-741,22,40],[-613,68,46],[-576,146,48],[-643,226,52],[-755,265,58],[-770,315,61],[-704,367,65],[-640,412,68],[-675,500,75],[-720,574,78],[-700,664,79],[-560,690,74],[-403,750,68],[-368,831,62],[-283,915,57],[-154,928,57],[-70,861,61],south]
]
export const bridges=[{x:0,z:428,y:51,h:17},{x:48,z:151,y:60,h:15}]
function build(line,id){
  const pts=[]
  let s=0
  for(let i=0;i<line.length-1;i++){
    const b=line[i],c=line[i+1],a=line[i-1]||b,d=line[i+2]||c
    const n=Math.ceil(Math.hypot(c[0]-b[0],c[1]-b[1])/3.4)
    for(let j=0;j<n+(i===line.length-2?1:0);j++){
      const t=j/n
      const [x,z,y]=b.map((v,k)=>{
        const v1=(c[k]-a[k])*.5,v2=(d[k]-v)*.5
        return v+t*(v1+t*(3*(c[k]-v)-2*v1-v2+t*(v1+v2+2*(v-c[k]))))
      })
      const prev=pts.at(-1)
      if(prev){
        prev.dx=x-prev.x;prev.dz=z-prev.z;prev.dy=y-prev.y
        prev.l=Math.hypot(prev.dx,prev.dz)
        prev.inv=1/(prev.l*prev.l);prev.yaw=Math.atan2(prev.dx,-prev.dz)
        s+=prev.l
      }
      pts.push({x,z,y,s,id})
    }
  }
  pts.at(-1).yaw=pts.at(-2).yaw
  return {pts,length:s,id,name:['Cedar Run','High Pass','River Bend'][id]}
}
export const routes=lines.map(build)
export const start={x:0,z:505,yaw:0}
const stride=160,tile=24,base=80
const cells=Array.from({length:stride*stride},()=>[])
const index=(i,k)=>i+base+(k+base)*stride
const segments=routes.flatMap(r=>r.pts.slice(0,-1))
for(const a of segments){
  const i=Math.floor(a.x/tile),k=Math.floor(a.z/tile)
  for(let j=-7;j<=7;j++)for(let h=-7;h<=7;h++)cells[index(i+h,k+j)].push(a)
}
// Keep only segments that could be nearest for some point in each cell.
for(let c=0;c<cells.length;c++){
  const x=(c%stride-base+.5)*tile,z=(Math.floor(c/stride)-base+.5)*tile
  let min=1e10
  for(const a of cells[c])min=Math.min(min,(x-a.x)**2+(z-a.z)**2)
  const limit=(Math.sqrt(min)+tile*1.415+5)**2
  cells[c]=cells[c].filter(a=>(x-a.x)**2+(z-a.z)**2<=limit)
}
export function nearest(x,z,full=false){
  let list=cells[index(Math.floor(x/tile),Math.floor(z/tile))]
  if(!list?.length)list=full?segments:[]
  let best=1e12,a,t,sign
  for(const b of list){
    const dx=x-b.x,dz=z-b.z
    const f=clamp((dx*b.dx+dz*b.dz)*b.inv)
    const d=(dx-b.dx*f)**2+(dz-b.dz*f)**2
    if(d<best){best=d;a=b;t=f;sign=dx*(-b.dz)+dz*b.dx}
  }
  if(!a)return {distance:1e3,y:62,signed:1e3,id:-1}
  const distance=Math.sqrt(best)
  return {x:a.x+t*a.dx,z:a.z+t*a.dz,y:a.y+t*a.dy,distance,signed:sign<0?-distance:distance,s:a.s+t*a.l,yaw:a.yaw,id:a.id}
}
export function at(route,s){
  const pts=route.pts
  let a=0,b=pts.length-1
  while(b>a+1){const m=a+b>>1;if(pts[m].s>s)b=m;else a=m}
  const q=pts[a],t=clamp((s-q.s)/q.l)
  return {x:q.x+t*q.dx,z:q.z+t*q.dz,yaw:q.yaw,y:q.y+t*q.dy}
}

// Where the three approaches meet the closest centreline can switch in the
// middle of a lane. Blend the local planes on both sides of that bisector.
// Keep the actual line ID, distance and signed offset for navigation.
// Pre-filter the two junctions once. A tile update or tyre contact then
// only needs four lookups, independent of how many branches are nearby.
const grid=145,half=(grid-1)/2,scale=3
function junctionPatch([x,z,baseY]){
  const heights=new Float32Array(grid*grid),banks=new Float32Array(grid*grid)
  for(let j=0;j<grid;j++)for(let i=0;i<grid;i++){
    const dx=(i-half)*scale,dz=(j-half)*scale,r=nearest(x+dx,z+dz)
    heights[j*grid+i]=baseY+(r.y-baseY)*ease(10,80,Math.hypot(dx,dz))
    banks[j*grid+i]=r.signed
  }
  // Two separable box filters give a triangular kernel over each leg.
  const scratch=new Float32Array(grid*grid)
  for(const values of [heights,banks])for(const step of [1,grid,1,grid]){
    scratch.set(values)
    for(let j=3;j<grid-3;j++)for(let i=j*grid+3;i<j*grid+grid-3;i++){
      let total=0
      for(let k=-3;k<=3;k++)total+=scratch[i+k*step]
      values[i]=total/7
    }
  }
  return {x,z,heights,banks}
}
const forks=[north,south].map(junctionPatch)
function junction(x,z,r){
  const fork=forks[+(z>0)]
  const radial=(x-fork.x)**2+(z-fork.z)**2
  if(radial>=180**2)return r.signed
  const u=half+(x-fork.x)/scale,v=half+(z-fork.z)/scale
  const i=Math.floor(u),j=Math.floor(v),n=j*grid+i,a=u-i,b=v-j
  const sample=q=>(1-b)*((1-a)*q[n]+a*q[n+1])+b*((1-a)*q[n+grid]+a*q[n+grid+1])
  const blend=1-ease(122**2,180**2,radial)
  r.y+=blend*(sample(fork.heights)-r.y)
  return r.signed+blend*(sample(fork.banks)-r.signed)
}
export function ground(x,z){
  const r=nearest(x,z),d=r.distance
  const bank=ease(3.5,10,d),land=ease(7,106,d)
  const local=noise(x*.15,z*.15),wide=noise(x*.023,z*.023)
  const ridge=52+58*noise(x*.0033+71,z*.0033)+29*wide+7*noise(x*.065,z*.065)
  const side=Math.sin(.019*z+.01*x)*junction(x,z,r)
  const berm=(d-3.5)*(.09+wide*.32)*(.18+.82*clamp(side/4,-1,1))
  const crown=.047*Math.cos(Math.min(d,4)*.8)+.022*(noise(x*.75,z*.75)-.5)
  let height=r.y+crown
  if(d>3.5){
    const roll=(wide-.5)*5+(local-.5)*1.2
    height+=(Math.min(1,1-land)*bank)*(berm+roll)
    height+=(ridge-height)*land
    if(r.id===1&&r.signed>0){
      const wall=ease(1200,1350,r.s)*(1-ease(1530,1810,r.s))
      height+=wall*ease(9,40,d)*(1-ease(40,123,d))*(15+15*wide+1.2*local)
    }
    // Taper out the sided bank well before the bisector between two roads.
    if(d>50)height-=bank*(1-land)*(1-land)*berm*ease(50,80,d)
  }
  let open=0,deck=false,bed=height
  if(Math.abs(x)<140&&z>45&&z<520){
    for(const b of bridges){
      const u=Math.abs(x-b.x),v=Math.abs(z-b.z)
      if(v>b.h+10||u>82)continue
      // A level abutment spans more than one near terrain cell. Keep the
      // ground 28 mm under the deck lip, then restore the crowned trail.
      const gap=1-ease(b.h-9,b.h-1.1,v),edge=1-ease(44,82,u)
      const apron=(1-ease(4.6,9,u))*(1-ease(b.h+1.1,b.h+4.5,v))
      open=+(u<22&&v<b.h+2)
      bed=height+(b.y-.028-height)*apron
      bed+=(b.y-9+.7*local-bed)*gap*edge
      deck=u<3.74&&v<=b.h
      if(deck)height=b.y
      else height=bed+.028*(1-ease(b.h,b.h+.6,v))*(1-ease(3.74,4.6,u))*(1-gap)
    }
  }
  // Sunlit rock cuts and mountain overlooks.
  if(!open&&d>4.75&&r.id>=0){
    if(r.id===0&&((r.s>419&&r.s<499&&r.signed>0&&d<24)||(r.s>488&&r.s<608&&r.signed<0&&d<27)||
      (r.s>611&&r.s<672&&r.signed>0&&d<23)||(r.s>804&&r.s<879&&r.signed>0&&d<21)))open=2
    if(r.id===1&&r.s>1280&&r.s<1750&&d<29&&((r.signed>0&&d<19)||(r.signed<0&&wide>.42)))open=2
    if(r.id===2&&r.s>1250&&r.s<1410&&r.signed<0&&d<32)open=2
  }
  const width=3.42+.52*(noise(x*.064,z*.064)-.5)
  const grip=deck?.92:.875-.32*ease(width-.45,width+1.1,d)
  return {height,bed,deck,distance:d,grip,open,width,local,wide,id:r.id,signed:r.signed}
}
