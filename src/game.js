import * as T from 'three'
import {ground,nearest,routes,start,at,clamp} from './route.js'
import {graphics,rig} from './look.js'
import {createCar} from './car.js'
import {createForest} from './forest.js'
import {createTerrain,maps,mountains} from './terrain.js'
import {createVerge,crossings} from './verge.js'
import {player,step,STEP,setVelocity} from './physics.js'
import {loadFaces} from './outcrops.js'
import {leaveCar} from './walk.js'
import {Motor} from './sound.js'
import {obstacles} from './collision.js'
const $=id=>document.getElementById(id)
const host=window.chrome?.webview
const qa=!!host&&location.search==='?qa=1'
const mobile=matchMedia('(pointer:coarse)').matches||navigator.maxTouchPoints>1
const colors=['#ffb568','#91ced3','#9bd68a']
const key='morax-graveline-1'
const options={cam:0,quality:mobile?0:1,shake:.82,volume:.58,exposure:1}
if(!qa)try{const val=JSON.parse(localStorage.getItem(key));for(const k in options)if(Number.isFinite(val?.[k]))options[k]=val[k]}catch{}
function save(){if(!qa)try{localStorage.setItem(key,JSON.stringify(options))}catch{}}
function progress(n,text){document.querySelector('progress').value=n;$('status').textContent=text}
const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve))
function locationMap(p){
  const ctx=$('map').getContext('2d')
  ctx.clearRect(0,0,700,700)
  ctx.save();ctx.translate(350,350)
  ctx.strokeStyle='#ced5d510';ctx.lineWidth=1
  for(let i=-350;i<=350;i+=50){
    ctx.beginPath();ctx.moveTo(i,-350);ctx.lineTo(i,350);ctx.moveTo(-350,i);ctx.lineTo(350,i);ctx.stroke()
  }
  ctx.scale(.293,.293)
  for(const {pts,id} of routes){
    ctx.strokeStyle=colors[id];ctx.lineWidth=14;ctx.beginPath()
    for(const a of pts)ctx.lineTo(a.x,a.z)
    ctx.stroke()
  }
  ctx.translate(p.x,p.z);ctx.rotate(p.yaw)
  ctx.beginPath();ctx.moveTo(0,-56);ctx.lineTo(-33,41);ctx.lineTo(0,24);ctx.lineTo(33,41);ctx.closePath()
  ctx.lineWidth=14;ctx.strokeStyle='#142323';ctx.stroke();ctx.fillStyle='#fff';ctx.fill()
  ctx.restore()
  $('paths').innerHTML=routes.map(r=>'<div><button data-trail="'+r.id+'" style="color:'+colors[r.id]+'">'+r.name+'<br>'+(r.length/1000).toFixed(2)+' км</button></div>').join('')
}
export async function startGame(){
  const g=graphics($('world')),settings=options,p=player(start.x,start.z,start.yaw)
  const {scene,camera,renderer}=g
  progress(13,'Карта и материалы')
  await frame()
  const [car,m,forest]=await Promise.all([createCar(),maps(),createForest(scene,ground)])
  progress(62,'Хвойный лес и горные склоны');await frame()
  const land=createTerrain(scene,m,forest),verge=createVerge(scene,m)
  const rocks=await loadFaces(scene,verge)
  const collide=obstacles(forest,verge)
  crossings(scene,m);mountains(scene,m)
  const audio=new Motor()
  scene.add(car.root)
  const track=rig(camera,car)
  let walk=null
  let mode='menu',before='menu',hide=false,angle=0,tilt=0,back=false,hold=0,drag=null
  let snap=true,last=0,lag=0,modeTime=0,statsT=0,frames=0,hudT=0,dirty=true
  let fpsScale=1,toast,gamepadPause=false,gamepadCam=false
  const keys=new Set(),touch=new Map()
  const analog={steer:0,throttle:0,brake:0,hand:0,nitro:0,analog:false}
  const send=t=>host?.postMessage(t)
  function say(s){clearTimeout(toast);$('notice').hidden=false;$('notice').textContent=s;toast=setTimeout(()=>$('notice').hidden=true,1350)}
  function resize(){
    g.resize((settings.quality===0?.74:settings.quality===1?.92:1)*fpsScale)
    renderer.toneMappingExposure=settings.exposure
    dirty=true
  }
  function cancel(){
    keys.clear();touch.clear();drag=null;back=false;hold=angle=tilt=0
    document.querySelectorAll('.on').forEach(el=>el.classList.remove('on'))
  }
  function setMode(next){
    if(next==='map'||next==='panel')before=mode
    mode=next;modeTime=0
    $('menu').hidden=mode!=='menu';$('panel').hidden=mode!=='panel';$('atlas').hidden=mode!=='map'
    $('hud').hidden=$('right').hidden=mode!=='run'||hide
    $('touch').hidden=mode!=='run'||!mobile
    if(next==='map')locationMap(walk?.a??p)
    if(next==='panel')$('back').textContent=before==='menu'?'Назад':'Продолжить'
    if(mode!=='run')cancel()
    audio.pause(mode!=='run'||!!walk)
    snap=true;dirty=true;last=0;lag=0
    document.activeElement?.blur()
  }
  function go(){
    audio.start().catch(()=>say('Нет звука'));setMode('run')
  }
  function menu(){mode==='panel'||mode==='map'?setMode(before):setMode('panel')}
  function reset(x,z,yaw,speed=0){
    const dist=p.distance,t=p.time,n=p.nitro
    Object.assign(p,player(x,z,yaw),{distance:dist,time:t,nitro:n,kickX:0,kickZ:0,hitUntil:0})
    setVelocity(p,speed);step(p,{},ground,0)
    cancel();snap=dirty=true;lag=0
  }
  function walkMode(exit=false){
    if(mode!=='run'&&!exit)return
    if(walk){
      walk=null
      $('walkBtn').classList.remove('active')
      $('speed').hidden=false;audio.pause(mode!=='run');cancel();snap=true
      if(!exit)say('За рулём')
    }else if(!exit){
      if(Math.abs(p.speed)>1.15){say('Остановите машину');return}
      walk=leaveCar(p,forest,verge)
      if(!walk){say('Здесь тесно, отъедьте немного');return}
      setVelocity(p,0);p.throttle=p.hand=p.brake=p.boost=0;p.injecting=false
      cancel();snap=true;audio.pause(true)
      $('speed').hidden=true;$('walkBtn').classList.add('active')
      say('Прогулка · E — вернуться за руль')
    }
  }
  function recover(){
    walkMode(true)
    const n=nearest(p.x,p.z,true)
    reset(n.x,n.z,n.yaw+(Math.cos(p.yaw-n.yaw)<0?Math.PI:0))
    setMode('run');say('Снова на дороге')
  }
  function switchCam(){
    if(walk){walkMode();return}
    settings.cam=(settings.cam+1)%4
    $('cam').value=settings.cam;save();snap=true;say($('cam').selectedOptions[0].text)
  }
  function fullscreen(){
    if(host)send('fullscreen-toggle')
    else if(document.fullscreenElement)document.exitFullscreen()
    else document.documentElement.requestFullscreen?.().catch(()=>{})
  }
  function toggleMap(){if(mode==='run'||mode==='map')setMode(mode==='map'?'run':'map')}
  for(const name in settings){
    const el=$(name);el.value=settings[name]
    el.oninput=()=>{settings[name]=Number(el.value);save();fpsScale=1;resize();snap=true}
  }
  $('paths').onclick=e=>{
    const button=e.target.closest('[data-trail]')
    if(mode!=='map'||!button)return
    const i=Number(button.dataset.trail)
    const q=i===0?start:at(routes[i],i===1?1309:1253)
    walkMode(true);reset(q.x,q.z,q.yaw);setMode('run');say(routes[i].name)
  }
  $('walkBtn').onclick=()=>walkMode()
  $('drive').onclick=go;$('pauseBtn').onclick=$('settingsBtn').onclick=$('back').onclick=menu
  $('mapBtn').onclick=$('closeMap').onclick=toggleMap
  $('reset').onclick=()=>{go();recover()};$('camBtn').onclick=switchCam
  for(const el of document.querySelectorAll('[data-key]')){
    el.onpointerdown=e=>{e.preventDefault();el.setPointerCapture(e.pointerId);touch.set(e.pointerId,el.dataset.key);el.classList.add('on')}
    el.onpointerup=el.onpointercancel=el.onlostpointercapture=e=>{touch.delete(e.pointerId);el.classList.remove('on')}
  }
  addEventListener('keydown',e=>{
    if(e.ctrlKey||e.altKey||e.metaKey||e.repeat)return
    const k=e.code
    if(k==='KeyF')return fullscreen()
    if(k==='Escape')return menu()
    if(k==='KeyM')return toggleMap()
    if(mode==='menu'&&['KeyW','ArrowUp','Enter','Space'].includes(k)){go();if(k==='Space')return}
    if(mode!=='run')return
    e.preventDefault();keys.add(k)
    if(k==='KeyE')walkMode()
    if(k==='KeyR')recover()
    if(k==='KeyC')switchCam()
    if(k==='KeyH'){hide=!hide;$('right').hidden=$('hud').hidden=hide}
    if(k==='KeyV'){back=true;snap=true}
  })
  addEventListener('keyup',e=>{keys.delete(e.code);if(e.code==='KeyV'){back=false;snap=true}})
  if(!qa)addEventListener('blur',()=>{cancel();if(mode==='run')menu()})
  addEventListener('resize',resize)
  $('world').onpointerdown=e=>{if(mode==='run'){$('world').setPointerCapture(e.pointerId);drag=e.pointerId}}
  $('world').onpointermove=e=>{
    if(drag!==e.pointerId)return
    if(walk){walk.a.yaw+=e.movementX*.005;walk.a.pitch=clamp(walk.a.pitch-e.movementY*.005,-1.35,1.42);return}
    angle+=e.movementX*.006;tilt=clamp(tilt+e.movementY*.005,-.24,.75);hold=1.2
  }
  $('world').onlostpointercapture=()=>drag=null
  function input(dt){
    const pad=navigator.getGamepads?.().find(g=>g?.connected)
    const btn=i=>pad?.buttons[i]?.value||0
    if(btn(9)&&!gamepadPause)mode==='menu'?go():menu()
    if(btn(3)&&!gamepadCam&&mode==='run')switchCam()
    gamepadPause=!!btn(9);gamepadCam=!!btn(3)
    if(mode!=='run')return
    const down=k=>keys.has(k)||(touch.size>0&&Array.from(touch.values()).includes(k))
    const axis=pad?.axes[0]||0
    const digital=Number(down('KeyD')||down('ArrowRight'))-Number(down('KeyA')||down('ArrowLeft'))
    analog.steer=digital||Math.sign(axis)*clamp((Math.abs(axis)-.10)/.9)**1.54
    analog.analog=!digital&&!!pad
    analog.nitro=down('ShiftLeft')||down('ShiftRight')?1:btn(1)
    analog.hand=down('Space')?1:btn(0)
    analog.throttle=down('KeyW')||down('ArrowUp')||!!walk&&[...touch.values()].includes('ShiftLeft')?1:btn(7)
    analog.brake=down('KeyS')||down('ArrowDown')?1:btn(6)
    if(Math.abs(pad?.axes[2])>.18){angle+=pad.axes[2]*dt*2.5;hold=1}
    hold=Math.max(0,hold-dt)
    if(!hold&&drag===null){angle*=Math.exp(-4*dt);tilt*=Math.exp(-5*dt)}
  }
  function updateHud(){
    if(walk){$('road').textContent='Пешком';$('mileage').textContent=Math.round(Math.hypot(walk.a.x-p.x,walk.a.z-p.z))+' м до машины';return}
    const place=nearest(p.x,p.z)
    $('road').textContent=place.distance>6?'Вне трассы':routes[place.id].name
    $('mileage').textContent=(p.distance/1000).toFixed(2).replace('.',',')+' км'
    $('gear').textContent=p.gear===-1?'R':String(p.gear)
    $('kmh').textContent=Math.round(Math.abs(p.speed)*3.6)
    $('rpm').style.transform='scaleX('+clamp(p.rpm/6200)+')'
    $('nos').style.transform='scaleX('+p.nitro+')'
    const pct=Math.ceil(100*p.nitro)
    $('charge').textContent=pct+'%'
    $('tank').dataset.state=p.injecting?'boost':pct===0?'empty':'ready'
    $('nitroBtn').classList.toggle('firing',p.injecting)
  }
  function draw(dt,force=false,orbit=angle){
    const cut=force||snap
    const focus=walk?.a||p
    forest.update(focus.x,focus.z,focus.time,focus.y,focus.yaw)
    land.update(focus.x,focus.z,cut)
    verge.update(focus.x,focus.z,focus.time,focus.y);rocks(focus.x,focus.z)
    car.update(p,dt)
    if(mode==='menu'){
      car.setInterior(false)
      const a=2.54+.12*Math.sin(modeTime*.13)
      camera.position.set(p.x-7.5*Math.sin(a),p.y+1.38,p.z+7.5*Math.cos(a))
      camera.fov=42;camera.updateProjectionMatrix()
      camera.lookAt(p.x+1.68,p.y+1.09,p.z-1.1)
    }else if(walk){car.setInterior(false);walk.view(camera)}
    else track(p,dt,settings,back?Math.PI:orbit,tilt,cut)
    g.draw(car,focus,cut,settings.quality,forest)
    dirty=snap=false
  }
  function simulate(dt){
    lag+=dt
    while(lag>=STEP){
      step(p,analog,ground,STEP);collide(p,STEP);lag-=STEP
    }
  }
  let low=0
  function tick(now){
    const dt=last?Math.min(.1,(now-last)/1000):1/60
    last=now;modeTime+=dt
    input(dt)
    if(mode==='run'){
      if(walk)walk.move(analog,dt)
      else{simulate(dt);audio.update(p,dt,settings)}
      draw(dt)
      if(now-hudT>50){updateHud();hudT=now}
      frames++;statsT+=dt
      if(statsT>=.59){
        const fps=Math.round(frames/statsT);$('fps').textContent=fps+' FPS'
        if(settings.quality===1){
          low=fps<46?low+1:0
          if(low>=3&&fpsScale>.72){fpsScale=Math.max(.72,fpsScale-.08);resize();low=0}
        }
        frames=statsT=0
      }
    }else if(dirty||mode==='menu'&&modeTime<.08)draw(dt)
    requestAnimationFrame(tick)
  }
  reset(start.x,start.z,start.yaw)
  progress(81,'Отражения и свет');resize();await frame()
  draw(0,true)
  progress(100,'Готово');await frame()
  $('screen').hidden=false;$('loading').hidden=true
  setMode('menu');draw(0,true)
  send('ready')
  if(qa){
    const {inspect}=await import('../tools/inspect.js')
    await inspect({car,forest,g,land,verge,p,settings,reset,draw,setMode,updateHud,simulate,analog,resize,getWalk:()=>walk})
  }else requestAnimationFrame(tick)
}
