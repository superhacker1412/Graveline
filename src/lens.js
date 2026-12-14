import * as T from 'three'
// Depth-aware motion blur. Near bodywork, mirrors and dashboard stay sharp.
// Reconstruct scenery in the previous view so the blur follows road bends.
export function createLens(renderer){
  const half=renderer.extensions.has('EXT_color_buffer_float')
  const target=new T.WebGLRenderTarget(2,2,{samples:Math.min(4,renderer.capabilities.maxSamples),type:half?T.HalfFloatType:T.UnsignedByteType,depthTexture:new T.DepthTexture(2,2)})
  const old=new T.Matrix4(),inverse=new T.Matrix4(),project=new T.Matrix4()
  const uni={sceneImage:{value:target.texture},zbuf:{value:target.depthTexture},pixel:{value:new T.Vector2()},move:{value:new T.Matrix4()},velocity:{value:0},frameScale:{value:0},safety:{value:4.6}}
  const screen=new T.Scene(),ortho=new T.OrthographicCamera(-1,1,1,-1,0,1)
  const lens=new T.ShaderMaterial({depthTest:false,depthWrite:false,uniforms:uni,
    vertexShader:`varying vec2 st;
      void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:`varying vec2 st;
      uniform sampler2D sceneImage,zbuf;
      uniform mat4 move;
      uniform vec2 pixel;
      uniform float velocity,safety,frameScale;
      float depthAt(vec2 uv){return .056/(1.-texture2D(zbuf,uv).x*(1.-.056/4600.));}
      void main(){
        vec2 uv=st;
        float z=texture2D(zbuf,uv).r;
        float dist=.056/(1.-z*(1.-.056/4600.));
        vec3 color=texture2D(sceneImage,uv).rgb;
        float carMask=smoothstep(safety,safety+1.6,dist);
        float edges=smoothstep(.11,.62,length(st-vec2(.5,.44)));
        if(velocity>.015&&edges*carMask>.01){
          vec4 old=move*vec4(uv*2.-1.,z*2.-1.,1.);
          vec2 delta=((old.xy/max(.05,old.w))*.5+.5-uv)*frameScale;
          float speed=length(delta);
          delta*=min(1.,.048/max(.00001,speed))*carMask*edges;
          if(dot(delta,delta)>pixel.x*pixel.x){
            vec3 sum=color;
            float weight=1.;
            for(int j=0;j<7;j++){
              vec2 q=clamp(uv+delta*(float(j)-3.55)*.145,.001,.999);
              float mid=smoothstep(safety-.4,safety+.6,depthAt(q));
              sum+=texture2D(sceneImage,q).rgb*mid;
              weight+=mid;
            }
            color=sum/weight;
          }
        }
        float lum=dot(color,vec3(.226,.69,.084));
        // Soft, cool greens in shade, warmer highlights on the white sky.
        color=mix(vec3(lum),color,.77);
        color*=mix(vec3(1.,1.014,1.023),vec3(1.036,1.008,.97),smoothstep(.11,.91,lum));
        color+=.0028;
        float vignette=1.-.13*dot(st-.5,st-.5);
        color*=vignette;
        gl_FragColor=vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
  screen.add(new T.Mesh(new T.PlaneGeometry(2,2),lens))
  let last=0,ready=false
  function render(scene,camera,p,force,quality){
    const w=renderer.domElement.width,h=renderer.domElement.height
    if(quality===0){
      ready=false
      if(target.width>2)target.setSize(2,2)
      renderer.render(scene,camera);return
    }
    if(w!==target.width||h!==target.height){
      target.setSize(w,h);uni.pixel.value.set(1/w,1/h);ready=false
    }
    renderer.setRenderTarget(target)
    renderer.render(scene,camera)
    renderer.setRenderTarget(null)
    project.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    inverse.copy(project).invert()
    const dt=p.time-last
    if(ready&&!force&&dt>0&&dt<.12){
      uni.move.value.multiplyMatrices(old,inverse)
      uni.velocity.value=Math.abs(p.speed)
      uni.frameScale.value=Math.min(1.65,.012/dt)
    }else uni.velocity.value=0
    uni.safety.value=Math.max(2,camera.position.distanceTo(new T.Vector3(p.x,p.y+1,p.z))-.25)
    old.copy(project);last=p.time;ready=true
    renderer.render(screen,ortho)
  }
  return render
}
