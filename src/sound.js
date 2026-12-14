// Stereo V8, tyres, underbody and cabin. The signal generator is deliberately
// self-contained: a native AudioWorklet and the buffered fallback share it.
export function v8Signal(rate) {
  const tau=2*Math.PI,N=4096
  const sat=x=>x/(1+Math.abs(x))
  const cap=x=>Math.min(1,Math.max(0,x))
  const decay=t=>Math.exp(-1/(t*rate))
  const pole=f=>1-Math.exp(-tau*f/rate)
  let random=0x1e0fb5c9
  function noise() {
    random^=random<<13;random^=random>>>17;random^=random<<5
    return random/2147483648
  }
  function lp(cutoff) {
    let y=0
    const alpha=pole(cutoff)
    return x=>y+=alpha*(x-y)
  }
  function cavity(cutoff,q) {
    const w=tau*Math.min(rate*.4,cutoff)/rate,alpha=Math.sin(w)/(2*q)
    const a=alpha/(1+alpha),b=2*Math.cos(w)/(1+alpha),c=(alpha-1)/(1+alpha)
    let u=0,v=0,y=0,z=0
    return x=>{
      const out=a*(x-v)+b*y+c*z
      v=u;u=x;z=y;y=out
      return out
    }
  }
  function delay(t) {
    const data=new Float32Array(Math.round(t*rate))
    let cursor=0
    return x=>{
      const y=data[cursor]
      data[cursor++]=x
      if(cursor===data.length)cursor=0
      return y
    }
  }
  // A cross-plane V8 repeats every two crank revolutions. Compute the sum
  // and difference of the banks for independent exhaust and intake response.
  const bank=[-1,1,-1,1,1,-1,1,-1], power=[1,.91,1.11,1,.947,1.08,.89,1.04]
  const main=new Float32Array(N), side=new Float32Array(N), growl=new Float32Array(N)
  for(let j=0;j<N;j++){
    const r=j/N*tau
    main[j]=.67*Math.sin(r*8)+.42*Math.sin(r*4+.4)+.22*Math.sin(r*16+1.7)+.11*Math.sin(r*24-.52)
    side[j]=.43*Math.sin(r*3+.3)+.29*Math.sin(r*5)+.14*Math.sin(r*11)+.16*Math.sin(r*7-.46)
    growl[j]=.38*Math.sin(r*12-.82)+.17*Math.sin(r*10)+.31*Math.sin(r*16+1.52)+
      .13*Math.sin(r*21)+.17*Math.sin(r*27-.2)+.09*Math.sin(r*32)+.048*Math.sin(r*39-1.2)
  }
  const rumble=cavity(93,1.5),caseTone=cavity(168,1.4),can=cavity(342,2.1),intake=cavity(623,1.9)
  const valves=cavity(1340,2),intakeAir=cavity(2160,1.1),lowPipe=lp(1220),highPipe=lp(3570)
  const roughIdle=lp(12),removeDC=lp(28),collector=delay(.00341),pipe=delay(.00527)
  const diff=cavity(430,1.4),pedal=cavity(72,1.8),rubber=cavity(745,3.1)
  const roadL=cavity(645,1.44),roadR=cavity(772,1.66),tread=lp(272),stones=cavity(2130,1.14)
  const gust=lp(3.8),airL=lp(783),airR=lp(864),body=lp(148),sway=lp(96)
  const deckLow=cavity(61,1.18),deckHigh=cavity(218,1.87)
  const inL=lp(588),inR=lp(598),glassL=lp(2710),glassR=lp(2720)
  const roadsideL=delay(.058),roadsideR=delay(.072),slapL=lp(1875),slapR=lp(2063)
  const leftWind=cavity(3140,1.6),rightWind=cavity(3280,1.8)
  const slow=1-decay(.06),fast=1-decay(.014),smooth=1-decay(.035),view=1-decay(.145)
  const discharge=decay(.00085),pebbleDecay=decay(.0032),thumpDecay=decay(.041),hitDecay=decay(.18)
  let rpm=750,speed=0,throttle=0,drift=0,gravel=0,enclosed=0,boost=0,lean=0,bridge=0
  let phase=0,firing=-1,shock=0,pop=0,leftPulse=0,rightPulse=0
  let gear=1,impact=0,collision=0,pebble=0,stonePan=0,distance=0,plank=0,rev=0,thud=0
  let frame=new Float32Array(12)
  frame[0]=750
  function set(f){
    frame=f
    if(f[7]!==gear){
      shock=.36+.64*throttle
      if(f[7]>gear&&throttle>.55)pop=.44*throttle
      gear=f[7]
    }
    if(f[8]>impact+.07)collision=Math.max(collision,f[8])
    impact=f[8]
  }
  function render(l,r){
    const f=frame
    for(let i=0;i<l.length;i++){
      rpm+=fast*(f[0]-rpm);throttle+=smooth*(f[1]-throttle);speed+=smooth*(f[2]-speed)
      drift+=smooth*(f[3]-drift);gravel+=slow*(f[4]-gravel);enclosed+=view*(f[5]-enclosed)
      boost+=smooth*(f[6]-boost);lean+=slow*(f[9]-lean);bridge+=slow*(f[10]-bridge)
      const a=noise(),b=noise(),c=noise(),load=throttle*(1-.78*f[11])
      const energy=cap((rpm-750)/5100), motion=cap(speed/29)
      const rough=roughIdle(a)
      phase+=rpm*(1+rough*(.42-.36*energy))*N/(120*rate)
      if(phase>=N)phase-=N
      const which=(phase*8/N)|0
      if(which!==firing){
        firing=which
        const p=power[which]*(.96+.082*noise())
        if(bank[which]===-1)leftPulse+=p
        else rightPulse+=p
      }
      leftPulse*=discharge;rightPulse*=discharge
      const bursts=leftPulse+rightPulse
      const cyc=phase|0
      const delta=leftPulse-rightPulse
      const pulse=bursts+.33*delta+(a*.31+b*.12)*bursts
      const front=main[cyc]+.54*side[cyc]+.84*pulse
      const core=front-removeDC(front)
      const induction=growl[cyc]*(.08+.45*load+.44*energy)+pulse
      const low=lowPipe(.53*core+.67*rumble(core)+.47*caseTone(core)+.74*can(induction))
      const high=highPipe(.62*intake(induction)+.59*valves(pulse)+.27*induction+
        intakeAir((bursts+.08)*c)*(.19+.34*load))
      const motor=.58*low+.72*collector(low)+(.18+.67*energy+.3*load)*high+.28*pipe(high)
      const engine=sat(motor*(.55+.65*load+.45*energy))*(.24+.35*load+.23*energy)
      const width=(.38*delta+.11*side[cyc])*(.11+.055*load)
      rev=(rev+speed*17/rate)%1
      const gearTone=gear<0?.065*main[(rev*N)|0]*motion:0
      const event=pedal(a*(shock+.65*collision+pop))*2.74+diff(b*(.54*shock+collision+pop))
      shock*=thumpDecay;pop*=pebbleDecay;collision*=hitDecay
      const gain=cap(speed/11)*(.41+.59*motion)
      if(noise()>.999999-(.58+2.1*gravel)*speed/rate){
        pebble=.5+.5*noise();stonePan=noise()
      }
      pebble*=pebbleDecay
      const grain=stones(a)*pebble*gain*(.22+.47*gravel)
      const scrub=drift*gain
      const tyres=(.55*tread(a)+rubber(b)*scrub*1.4+sway(c)*.85)*gain*(.38+.29*gravel)
      const friction=.11*gain*(.45+gravel+1.6*drift)*(1-.55*bridge)
      const wind=(.019+.54*motion*motion+.22*cap((speed-32)/30))*(1+2.2*gust(c))
      const rush=body(c)*wind*1.4
      const slip=lean*drift*.52
      distance+=speed/rate
      if(distance>=1.15){distance-=1.15;plank=bridge}
      if(distance>=.767&&distance-speed/rate<.767)plank=.8*bridge
      plank*=thumpDecay
      thud=plank*gain*(a+1)+collision*b
      const boom=(2.1*deckLow(thud)+.85*deckHigh(thud))*(.78+.26*bridge)
      const mono=engine+event+tyres+gearTone+boom+rush
      const one=mono+width+(grain*(1-stonePan)+roadL(a)*friction)*(1-slip)+
        airL(a)*wind+leftWind(a)*boost*.22
      const two=mono-width+(grain*(1+stonePan)+roadR(b)*friction)*(1+slip)+
        airR(b)*wind+rightWind(b)*boost*.22
      const exteriorL=one+.113*slapL(roadsideL(two))
      const exteriorR=two+.125*slapR(roadsideR(one))
      const interiorL=.58*inL(one)+.091*glassL(one)
      const interiorR=.58*inR(two)+.091*glassR(two)
      l[i]=sat(1.68*(exteriorL+(interiorL-exteriorL)*enclosed))
      r[i]=sat(1.68*(exteriorR+(interiorR-exteriorR)*enclosed))
    }
  }
  return {set,render}
}

const unit=v=>Number.isFinite(v)?Math.max(0,Math.min(1,v)):0

export class Motor {
  constructor(){
    this.frame=new Float32Array(12)
    this.paused=false
    this.volume=.65
    this.mode='off'
  }
  async start(){
    try{
      const Context=globalThis.AudioContext||globalThis.webkitAudioContext
      if(!Context)return false
      if(!this.ctx){
        const ctx=this.ctx=new Context({latencyHint:'interactive'})
        this.gain=ctx.createGain()
        this.gain.gain.value=0
        this.gain.connect(ctx.destination)
        this.ready=this.connect(ctx)
      }
      if(!this.paused&&this.ctx.state!=='running')await this.ctx.resume()
      await this.ready
      this.ramp()
      return true
    }catch(error){
      console.warn('Audio start unavailable',error)
      return false
    }
  }
  async connect(ctx){
    if(ctx.audioWorklet&&globalThis.AudioWorkletNode){
      const source=`const v8Signal=${v8Signal.toString()};
        class Crossplane extends AudioWorkletProcessor {
          constructor(){
            super()
            this.source=v8Signal(sampleRate)
            this.port.onmessage=e=>this.source.set(e.data)
          }
          process(inputs,outputs){
            this.source.render(outputs[0][0],outputs[0][1])
            return true
          }
        }
        registerProcessor('graveline-v8',Crossplane)`
      const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}))
      try{
        await ctx.audioWorklet.addModule(url)
        if(this.ctx!==ctx)return
        const node=new AudioWorkletNode(ctx,'graveline-v8',{
          numberOfInputs:0,numberOfOutputs:1,outputChannelCount:[2]
        })
        node.connect(this.gain)
        this.mode='worklet';this.node=node
        this.send=frame=>node.port.postMessage(frame)
        return
      }catch(error){
        console.warn('Audio worklet unavailable, using buffered output',error)
      }finally{
        URL.revokeObjectURL(url)
      }
    }
    if(this.ctx!==ctx)return
    const node=ctx.createScriptProcessor(2048,0,2),s=v8Signal(ctx.sampleRate)
    node.onaudioprocess=e=>s.render(e.outputBuffer.getChannelData(0),e.outputBuffer.getChannelData(1))
    node.connect(this.gain)
    this.mode='buffered';this.node=node;this.send=s.set
  }
  ramp(){
    if(this.gain)this.gain.gain.setTargetAtTime(this.paused?0:this.volume,this.ctx.currentTime,.017)
  }
  pause(paused){
    this.paused=!!paused
    if(!this.ctx)return
    clearTimeout(this.timer)
    this.ramp()
    if(this.paused){
      this.timer=setTimeout(()=>{
        if(this.paused&&this.ctx?.state==='running')this.ctx.suspend().catch(()=>{})
      },95)
    }else if(this.ctx.state!=='running')this.ctx.resume().catch(()=>{})
  }
  update(p,dt,settings={}){
    const volume=settings.muted?0:unit(settings.volume??.65)
    if(volume!==this.volume){this.volume=volume;this.ramp()}
    if(this.paused||!this.send)return
    const f=this.frame
    f[0]=Math.max(500,Math.min(7500,p.rpm||750))
    f[1]=unit(p.throttle)
    f[2]=Math.min(100,Math.hypot(p.speed||0,p.lateral||0))
    f[3]=unit(Math.max(p.slip||0,p.drift||0))
    // Bridge planks grip more than the trail. The shoulders become gravel
    // progressively across the four contact patches.
    f[4]=unit((.92-(p.grip??.875))/.36)
    f[5]=+(settings.cam===2)
    f[6]=unit(p.boost)
    f[7]=p.gear||1
    f[8]=unit(p.impact)
    f[9]=Math.max(-1,Math.min(1,(p.driftAngle||0)/.46))
    f[10]=unit(((p.grip??.875)-.875)/.045)
    f[11]=unit(p.shift*20)
    this.send(f)
  }
  close(){
    clearTimeout(this.timer)
    this.node?.disconnect();this.node?.port?.close();this.gain?.disconnect()
    const ctx=this.ctx
    this.send=this.node=this.gain=this.ctx=null
    this.mode='off'
    return ctx?.close()
  }
}

