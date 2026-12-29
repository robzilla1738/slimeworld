const view=document.getElementById('view')
const hud=document.getElementById('hud')
const message=document.querySelector('output')
function fail(error) {
  console.error(error)
  message.textContent=error.message
  message.hidden=false
}
const embedded=id=>document.getElementById(id).textContent
function binary(id) {
  const packed=Uint8Array.from(atob(embedded(id)),c=>c.charCodeAt(0))
  return new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
}
async function instantiate(id) {
  const {instance:{exports:wasm}}=await WebAssembly.instantiate(await binary(id))
  const alloc=n=>wasm.__slime_bump_alloc(n,16)
  function slice(count,Type=Float32Array) {
    const at=alloc(4*count), ref=alloc(8)
    new Uint32Array(wasm.memory.buffer,ref,2).set([at,count])
    return {at,ref,count,get data(){return new Type(wasm.memory.buffer,at,count)}}
  }
  return {wasm,alloc,slice}
}

// Sculpts one animal at a time and gives its finished buffers away. Workers run
// a copy of this function, so it may only use what it is given.
function sculptor() {
  let bench
  return async({module,studio,form})=>{
    bench ??= WebAssembly.instantiate(module).then(({exports})=>[exports,exports.__slime_bump_alloc(studio.bytes,16)])
    const [wasm,at]=await bench
    wasm.sculpt(at,form,1)
    wasm.groom(at)
    const take=(field,count,Type=Uint32Array)=>new Type(wasm.memory.buffer,at+studio[field],count).slice()
    const whole=take('levels',16), real=take('levels',16,Float32Array)
    const levels=[0,4,8,12].map(i=>({first:whole[i],furred:whole[i+1],count:whole[i+2],error:real[i+3]}))
    const skin=take('skin',take('used',1)[0]*9), chain=take('chain',levels[3].first+levels[3].count), hairs=take('hairs',65536*9)
    return {form,levels,skin,chain,hairs,coat:take('coat',1,Float32Array)[0]}
  }
}
const labour=`const carve=(${sculptor})()
onmessage=async({data})=>{
  const figure=await carve(data)
  postMessage(figure,[figure.skin,figure.chain,figure.hairs].map(a=>a.buffer))
}`
// Sculpt every animal beside the running game, the most common ones first.
// Each worker leaves with its memory once nothing is left to do.
async function sculpt(admit) {
  const queue=[2,1,3,8,7,4,5,9,6], studio=bundle.studio
  const module=await WebAssembly.compile(await binary('fauna'))
  // Where workers are refused or fail, the game does their work between frames.
  let carve
  async function alone() {
    carve ??= sculptor()
    while (queue.length) {
      admit(await carve({module,studio,form:queue.shift()}))
      await new Promise(rest=>setTimeout(rest,50))
    }
  }
  const url=URL.createObjectURL(new Blob([labour],{type:'text/javascript'}))
  const count=Math.min(4,Math.max(1,(navigator.hardwareConcurrency||4)-2))
  try {
    for (let i=0;i<count;i++) {
      const worker=new Worker(url)
      let form
      const next=()=>{
        form=queue.shift()
        if (form) worker.postMessage({module,studio,form})
        else worker.terminate()
      }
      worker.onmessage=({data})=>{admit(data);next()}
      worker.onerror=e=>{
        e.preventDefault()
        worker.terminate()
        if (form) queue.unshift(form)
        alone().catch(fail)
      }
      next()
    }
  } catch (e) {
    console.info('Animals are sculpted on the main thread',e.message)
    await alone()
  }
}

async function launch() {
  const [{wasm:x,alloc,slice},plants]=await Promise.all(['slimeworld','botany'].map(instantiate))
  const state=alloc(bundle.bytes)
  const f=slice(bundle.floats), controls=slice(256), storage=slice(350000)
  const vertices=slice(8000010), indices=slice(2200000,Uint32Array)
  const pixels=plants.slice(1024*1024,Uint8Array)
  const tile=new Uint8Array(plants.wasm.memory.buffer,pixels.at,pixels.count*4)
  const bones=slice(135*4*24), parts=slice(24*8)
  const raster=slice(384*384,Uint32Array)
  const draw=overlay(hud,()=>{
    x.chart(state,raster.ref)
    return new ImageData(new Uint8ClampedArray(x.memory.buffer,raster.at,raster.count*4),384)
  })
  const q=slice(32768),signals=slice(19),score=slice(130+8*96)
  // Memory stays where it is from here on.
  const k=controls.data,out=signals.data
  // Everything the graphics card holds. It has to be made again if the browser
  // takes the context away and gives it back.
  let gpu
  function furnish() {
    gpu=renderer(view)
    gpu.sheet(3,4,2,8,i=>{plants.wasm.paint(pixels.ref,i);return tile})
    for(const [slot,generate] of [[1,x.grain],[10,x.relief]]) {
      gpu.sheet(slot,1,1,1,()=>{
        generate(vertices.ref)
        return new Uint8Array(x.memory.buffer,vertices.at,4194304)
      })
    }
    for (let form=1;form<10;form++) x.admit(state,form,0,0,0,0)
    sculpt(figure=>{
      gpu.model(figure)
      x.admit(state,figure.form,figure.coat,...figure.levels.slice(1).map(l=>l.error))
    }).catch(fail)
    k[20]=1
  }
  furnish()
  let db
  function read(request) {
    return new Promise((resolve,reject)=>{
      request.onsuccess=()=>resolve(request.result)
      request.onerror=()=>reject(request.error)
    })
  }
  let n=0
  try {
    // Keep the original database name so existing worlds survive the rename.
    const request=indexedDB.open('wildreach',1)
    request.onupgradeneeded=()=>request.result.createObjectStore('saves')
    db=await read(request)
    const saved=await read(db.transaction('saves').objectStore('saves').get(1))
    if (saved) {
      if (!(saved instanceof Float32Array) || saved.length>storage.count) throw Error('Unknown save format')
      storage.data.set(saved)
      n=saved.length
    }
  } catch (e) {console.warn(e);k[17]=1}
  if (!x.open_world(state,storage.at,n)) k[17]=1
  function snapshot() {
    const count=x.snapshot(state,storage.ref)
    if (!count) throw Error('Could not capture the current region.')
    return storage.data.slice(0,count)
  }
  async function persist() {
    if (!db || k[17]) return
    try {
      const data=snapshot()
      await read(db.transaction('saves','readwrite').objectStore('saves').put(data,1))
    } catch (e) {console.warn(e);k[17]=1}
  }
  // Keep the original numeric keys. Outside that map Slime supplies four
  // exact coordinate words, shared by persistent and session-only storage.
  const regionKey=(id,at)=>id>0?id:'region/'+out.subarray(at,at+4).join('/')
  const transient=new Map()
  async function swapRegion(from,to) {
    const previous=snapshot()
    let next=from===to?previous:transient.get(to)
    if (db) {
      try {
        if (!next) next=await read(db.transaction('saves').objectStore('saves').get(to))
        if (!k[17]) await read(db.transaction('saves','readwrite').objectStore('saves').put(previous,from))
      } catch (e) {console.warn(e);k[17]=1}
    }
    if (k[17]) transient.set(from,previous)
    if (next && (!(next instanceof Float32Array) || next.length>storage.count)) throw Error('Unknown region format')
    if (next) storage.data.set(next)
    if (!x.enter_region(state,storage.at,next?.length??0)) {
      storage.data.set(previous)
      x.open_world(state,storage.at,previous.length)
      throw Error('Cannot open that region. Your last save is intact.')
    }
    await persist()
    last=performance.now()
    requestAnimationFrame(animate)
  }

  // Sound runs on its own thread. Each frame sends it the listener's
  // surroundings and whatever happened, never samples.
  let context,gain,conduct
  async function seat() {
    const bytes=await binary('acoustics'),size=bundle.engine
    // A data URL, because worklets refuse blobs in a page opened from disk.
    const url='data:text/javascript,'+encodeURIComponent(embedded('worklet'))
    // Without a worklet the same engine fills short buffers ahead of the clock,
    // far enough to outlast the longest recent wait between two fills.
    async function indoors() {
      const {orchestra}=await import(url)
      const rate=context.sampleRate,count=1024
      const band=orchestra(await WebAssembly.compile(bytes),size,rate,count)
      const seam=context.createGain()
      seam.connect(gain)
      let due=0,then=context.currentTime,wait=0
      function fill() {
        const now=context.currentTime,passed=now-then
        then=now
        wait=Math.max(Math.min(passed,0.3),wait*Math.exp(-passed/8))
        if(now<due-0.01) seam.gain.cancelScheduledValues(due-0.01)
        else {
          due=Math.max(due,now)+0.008
          seam.gain.setValueAtTime(0,due)
          seam.gain.linearRampToValueAtTime(1,due+0.01)
        }
        while(due<now+0.05+1.2*wait) {
          band.play()
          const buffer=context.createBuffer(2,count,rate)
          buffer.copyToChannel(band.left,0)
          buffer.copyToChannel(band.right,1)
          const source=context.createBufferSource()
          source.buffer=buffer
          source.connect(seam)
          source.start(due)
          due+=count/rate
        }
        // If the next fill is late after all, the sound closes softly.
        seam.gain.setValueAtTime(1,due-0.01)
        seam.gain.linearRampToValueAtTime(0,due)
      }
      setInterval(fill,20)
      conduct=message=>{
        band.hear(message)
        fill()
      }
    }
    try {
      await context.audioWorklet.addModule(url)
      const node=new AudioWorkletNode(context,'orchestra',{numberOfInputs:0,outputChannelCount:[2],processorOptions:{bytes,size}})
      node.onprocessorerror=()=>{
        node.disconnect()
        conduct=null
        indoors().catch(console.warn)
      }
      node.connect(gain)
      conduct=message=>node.port.postMessage(message,[message.buffer])
    } catch(e) {
      console.info('Sound shares the main thread',e.message)
      await indoors()
    }
  }
  function wake() {
    if (!context) {
      context=new AudioContext({latencyHint:'interactive',sampleRate:48000})
      gain=context.createGain()
      gain.gain.value=0
      gain.connect(context.destination)
      context.addEventListener('statechange',resume)
      seat().catch(console.warn)
    }
    resume()
  }
  // A call, another app or a lost headset may stop the sound at any time.
  function resume() {
    if (!context || document.hidden || gpu.lost() || context.state==='running') return
    context.resume().catch(e=>console.info('Sound waits',e.message))
  }
  navigator.mediaDevices?.addEventListener('devicechange',resume)
  // The audio thread would play on behind a hidden page, so fade and stop it.
  function hush() {
    if (context?.state!=='running') return
    gain.gain.setTargetAtTime(0,context.currentTime,0.015)
    setTimeout(()=>{if (document.hidden) context.suspend()},100)
  }
  function pump() {
    // Always collect the cues, or silence would store them up.
    const count=x.hear(state,score.ref)
    if (!conduct || context.state!=='running') return
    gain.gain.setTargetAtTime(out[3],context.currentTime,0.015)
    conduct(score.data.slice(0,130+8*count))
  }

  const held=new Set(), contacts=new Map()
  const special={Tab:9,Enter:13,ShiftLeft:16,ShiftRight:16,Space:32,ArrowLeft:37,ArrowUp:38,ArrowRight:39,ArrowDown:40,Slash:63}
  const code=e=>special[e.code] || (/^(Key[A-Z]|Digit[1-9])$/.test(e.code) ? e.code.at(-1).charCodeAt(0) : 0)
  k[4]=k[5]=-1
  k[9]=Number(matchMedia('(pointer:coarse)').matches)
  const reduceMotion=matchMedia('(prefers-reduced-motion:reduce)')
  k[18]=Number(reduceMotion.matches)
  reduceMotion.addEventListener('change',event=>{k[18]=Number(event.matches)})
  addEventListener('keydown',e=>{
    if (e.altKey||e.ctrlKey||e.metaKey) return
    const key=code(e)
    if (key) e.preventDefault()
    if (e.repeat) return
    wake()
    if (key) {held.add(key);k[128+key]=1}
    if (e.key==='Escape') k[12]=1
  })
  addEventListener('keyup',e=>held.delete(code(e)))
  addEventListener('wheel',e=>{if(!e.ctrlKey)k[11]+=e.deltaY},{passive:true})
  addEventListener('contextmenu',e=>e.preventDefault())
  // On a page `grip` tells how long a slider is held.
  let drag=false, left=false,right=false,grip=false
  function release() {
    held.clear()
    contacts.clear()
    drag=left=right=grip=false
    k[13]=k[14]=0
  }
  addEventListener('blur',()=>{
    release()
    if (!out[1]) k[19]=1
  })
  document.addEventListener('visibilitychange',()=>{
    if (document.hidden) {persist();hush()}
    else resume()
  })
  addEventListener('pagehide',persist)
  document.addEventListener('pointerlockchange',()=>{
    if (document.pointerLockElement) {drag=false;return}
    release()
    if (!out[1]) k[19]=1
  })
  const position=e=>{ k[4]=e.clientX;k[5]=e.clientY }
  hud.addEventListener('pointerdown',e=>{
    wake()
    const touch=e.pointerType==='touch'
    k[9]=Number(touch)
    if (touch) {
      hud.setPointerCapture(e.pointerId)
      contacts.set(e.pointerId,[1,e.clientX,e.clientY,e.clientX,e.clientY,0,0])
    }
    if (document.pointerLockElement) {
      if(e.button===2 || e.ctrlKey) {right=true;k[14]=1}
      else if(e.button===0) {left=true;k[13]=1}
    } else {
      position(e)
      if(e.button===0) {k[8]=1;grip=true;drag=!touch && !out[1]}
      else if(e.button===2) k[14]=1
    }
  })
  addEventListener('pointermove',e=>{
    const contact=contacts.get(e.pointerId)
    if (contact) {
      contact[5]+=e.clientX-contact[3];contact[6]+=e.clientY-contact[4]
      contact[3]=e.clientX;contact[4]=e.clientY
      if (out[1] && !k[8]) position(e)
    } else if (document.pointerLockElement || drag) {
      k[6]+=e.movementX;k[7]+=e.movementY
    } else if (!k[8]) position(e)
  })
  for(const event of ['pointerup','pointercancel']) addEventListener(event,e=>{
    if(e.button===0) left=drag=grip=false
    if(e.button===2 || !(e.buttons&2)) right=false
    const contact=contacts.get(e.pointerId)
    if(contact) {contact[0]=2;grip=false;wake()}
  })

  let last=performance.now()
  function animate(now) {
    // Nothing can be drawn without a graphics card, or in a window that has
    // been folded away.
    const width=innerWidth,height=innerHeight
    if (gpu.lost() || Math.min(width,height)<16) return requestAnimationFrame(animate)
    k.set([(now-last)*0.001,width,height,devicePixelRatio])
    last=now
    k[10]=Number(Boolean(document.pointerLockElement))
    k.fill(0,32,128)
    k[16]=0
    k[21]=Number(grip)
    for(const key of held) k[key]=1
    for(let key=32;key<128;key++) if(k[128+key]) k[key]=1
    k.fill(0,220)
    let at=220
    for(const [id,pt] of contacts) {
      if (at<252) {k.set(pt,at);at+=8}
      if(pt[0]===2) contacts.delete(id)
      pt[5]=pt[6]=0
    }
    const updates=x.frame(state,controls.at,controls.count,f.ref,q.ref,signals.ref)
    gpu.resize(out[5],out[6],out[7],out[10])
    k.fill(0,128,220)
    k[6]=k[7]=k[8]=k[11]=k[12]=k[19]=k[20]=0
    k[13]=Number(left);k[14]=Number(right)
    if (out[0] && hud.requestPointerLock) hud.requestPointerLock()?.catch(e=>console.info('Drag to look, Z to mine and X to place',e.message))
    if (out[1] && document.pointerLockElement) document.exitPointerLock()
    hud.style.cursor=out[2]?'pointer':out[1]?'default':'crosshair'
    if(out[8]) {
      swapRegion(regionKey(out[9],15),regionKey(out[8],11)).catch(fail)
      return
    }
    if(out[4]) persist()
    for (let i=0;i<10;i++) {
      if (!(updates & 1<<i)) continue
      const count=x.geometry(state,i,vertices.ref,indices.ref)
      gpu.upload(i,vertices.data.subarray(0,vertices.data.at(-1)*10),indices.data.subarray(0,count))
    }
    gpu.pose(bones.data,parts.data,x.herd(state,bones.ref,parts.ref))
    for (const i of [4,0,1,5,6,2,3]) gpu.draw(i,x.pass(state,i,f.ref),f.data)
    draw(q.data,width,height)
    pump()
    message.hidden=true
    requestAnimationFrame(animate)
  }
  requestAnimationFrame(animate)
  view.addEventListener('webglcontextlost',e=>{
    e.preventDefault()
    persist()
    context?.suspend()
    fail(Error('The browser took the graphics card away. The game goes on when it returns.\nReload the page if that takes long.'))
  })
  view.addEventListener('webglcontextrestored',()=>{
    furnish()
    resume()
  })
}
addEventListener('error',e=>fail(e.error||Error(e.message)))
launch().catch(fail)
