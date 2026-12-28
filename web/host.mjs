const view=document.getElementById('view')
const hud=document.getElementById('hud')
const message=document.querySelector('output')
function fail(error) {
  console.error(error)
  message.textContent=error.message
  message.hidden=false
}
async function instantiate(id) {
  const bytes=Uint8Array.from(atob(document.getElementById(id).textContent),c=>c.charCodeAt(0))
  const {instance:{exports:wasm}}=await WebAssembly.instantiate(bytes)
  const alloc=n=>wasm.__slime_bump_alloc(n,16)
  function slice(count,Type=Float32Array) {
    const at=alloc(4*count), ref=alloc(8)
    new Uint32Array(wasm.memory.buffer,ref,2).set([at,count])
    return {at,ref,count,get data(){return new Type(wasm.memory.buffer,at,count)}}
  }
  return {wasm,alloc,slice}
}

async function launch() {
  const gpu=renderer(view)
  const [{wasm:x,alloc,slice},plants]=await Promise.all(['slimeworld','botany'].map(instantiate))
  const state=alloc(bundle.bytes)
  const f=slice(bundle.floats), controls=slice(256), storage=slice(350000)
  const vertices=slice(8000010), indices=slice(2200000,Uint32Array)
  const pixels=plants.slice(1024*1024,Uint8Array)
  const tile=new Uint8Array(plants.wasm.memory.buffer,pixels.at,pixels.count*4)
  gpu.sheet(3,4,2,8,i=>{plants.wasm.paint(pixels.ref,i);return tile})
  for(const [slot,generate] of [[1,x.grain],[10,x.relief]]) {
    gpu.sheet(slot,1,1,1,()=>{
      generate(vertices.ref)
      return new Uint8Array(x.memory.buffer,vertices.at,4194304)
    })
  }
  const raster=slice(384*384,Uint32Array)
  const draw=overlay(hud,()=>{
    x.chart(state,raster.ref)
    return new ImageData(new Uint8ClampedArray(x.memory.buffer,raster.at,raster.count*4),384)
  })
  const q=slice(32768),signals=slice(19),audio=slice(2048)
  const k=controls.data,out=signals.data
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

  let context,gain,due=0
  function wake() {
    if (!context) {
      context=new AudioContext({latencyHint:'interactive'})
      gain=context.createGain()
      gain.connect(context.destination)
    }
    if (context.state==='suspended') context.resume()
  }
  function pump() {
    if (context?.state!=='running') return
    gain.gain.setTargetAtTime(out[3],context.currentTime,0.015)
    if(due<context.currentTime) due=context.currentTime+0.008
    const rate=context.sampleRate
    // Keep impact cues near their contact frame, even after unmuting.
    const count=audio.count/2
    while(due<context.currentTime+0.046) {
      x.samples(state,audio.ref,count,rate)
      const buffer=context.createBuffer(2,count,rate)
      buffer.copyToChannel(audio.data.subarray(0,count),0)
      buffer.copyToChannel(audio.data.subarray(count),1)
      const source=context.createBufferSource()
      source.buffer=buffer
      source.connect(gain)
      source.start(due)
      due+=count/rate
    }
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
  let drag=false, left=false,right=false
  function release() {
    held.clear()
    contacts.clear()
    drag=left=right=false
    k[13]=k[14]=0
  }
  addEventListener('blur',()=>{
    release()
    if (!out[1]) k[19]=1
  })
  document.addEventListener('visibilitychange',()=>{if (document.hidden) persist()})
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
      if(e.button===0) {k[8]=1;drag=!touch && !out[1]}
      else if(e.button===2) k[14]=1
    }
  })
  addEventListener('pointermove',e=>{
    const contact=contacts.get(e.pointerId)
    if (contact) {
      contact[5]+=e.clientX-contact[3];contact[6]+=e.clientY-contact[4]
      contact[3]=e.clientX;contact[4]=e.clientY
    } else if (document.pointerLockElement || drag) {
      k[6]+=e.movementX;k[7]+=e.movementY
    } else if (!k[8]) position(e)
  })
  for(const event of ['pointerup','pointercancel']) addEventListener(event,e=>{
    if(e.button===0) {left=false;drag=false}
    if(e.button===2 || !(e.buttons&2)) right=false
    const contact=contacts.get(e.pointerId)
    if(contact) {contact[0]=2;wake()}
  })

  let last=performance.now()
  function animate(now) {
    if (gpu.lost()) return
    const width=Math.max(1,innerWidth),height=Math.max(1,innerHeight)
    k.set([(now-last)*0.001,width,height,devicePixelRatio])
    last=now
    k[10]=Number(Boolean(document.pointerLockElement))
    k.fill(0,32,128)
    k[16]=0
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
    gpu.resize(out[5],out[6],out[7])
    k.fill(0,128,220)
    k[6]=k[7]=k[8]=k[11]=k[12]=k[19]=0
    k[13]=Number(left);k[14]=Number(right)
    if (out[0] && hud.requestPointerLock) hud.requestPointerLock()?.catch(e=>console.info('Drag to look, Z to mine and X to place',e.message))
    if (out[1] && document.pointerLockElement) document.exitPointerLock()
    hud.style.cursor=out[2]?'pointer':out[1]?'default':'crosshair'
    if(out[8]) {
      swapRegion(regionKey(out[9],15),regionKey(out[8],11)).catch(fail)
      return
    }
    if(out[4]) persist()
    for (let i=0;i<9;i++) {
      if (!(updates & 1<<i)) continue
      const count=x.geometry(state,i,vertices.ref,indices.ref)
      gpu.upload(i,vertices.data.subarray(0,vertices.data.at(-1)*10),indices.data.subarray(0,count))
    }
    for (const i of [4,0,1,2,3]) gpu.draw(i,x.pass(state,i,f.ref),f.data)
    draw(q.data,width,height)
    pump()
    message.hidden=true
    requestAnimationFrame(animate)
  }
  requestAnimationFrame(animate)
}
view.addEventListener('webglcontextlost',e=>{e.preventDefault();fail(Error('Graphics context lost. Reload to continue.'))})
addEventListener('error',e=>fail(e.error||Error(e.message)))
launch().catch(fail)
