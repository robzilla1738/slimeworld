const view=document.getElementById('view')
const hud=document.getElementById('hud')
const message=document.querySelector('output')
function fail(error) {
  console.error(error)
  message.textContent=error.message
  message.hidden=false
}
const embedded=id=>document.getElementById(id).textContent
const binary=id=>{
  const packed=new Blob([Uint8Array.from(atob(embedded(id)),c=>c.charCodeAt(0))])
  return new Response(packed.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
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

// Body of a worker. It sculpts one animal per message and gives the finished
// buffers away without copying them again.
function sculptor() {
  let wasm,at
  onmessage=async({data:{module,studio,form}})=>{
    if (!wasm) {
      wasm=(await WebAssembly.instantiate(module)).exports
      at=wasm.__slime_bump_alloc(studio.bytes,16)
    }
    wasm.sculpt(at,form,1)
    wasm.groom(at)
    const take=(field,count,Type=Uint32Array)=>new Type(wasm.memory.buffer,at+studio[field],count).slice()
    const whole=take('levels',16), real=take('levels',16,Float32Array)
    const levels=[0,4,8,12].map(i=>({first:whole[i],furred:whole[i+1],count:whole[i+2],error:real[i+3]}))
    const skin=take('skin',take('used',1)[0]*9), chain=take('chain',levels[3].first+levels[3].count), hairs=take('hairs',65536*9)
    postMessage({form,levels,skin,chain,hairs,coat:take('coat',1,Float32Array)[0]},[skin.buffer,chain.buffer,hairs.buffer])
  }
}
// Sculpt every animal beside the running game, the most common ones first.
// Each worker leaves with its memory once nothing is left to do.
async function sculpt(admit) {
  const queue=[2,1,3,8,7,4,5,9,6]
  const module=await WebAssembly.compile(await binary('fauna'))
  const url=URL.createObjectURL(new Blob([`(${sculptor})()`],{type:'text/javascript'}))
  const count=Math.min(4,Math.max(1,navigator.hardwareConcurrency-2))
  for (let i=0;i<count;i++) {
    const worker=new Worker(url)
    const next=()=>queue.length ? worker.postMessage({module,studio:bundle.studio,form:queue.shift()}) : worker.terminate()
    worker.onerror=e=>fail(Error(e.message))
    worker.onmessage=({data})=>{admit(data);next()}
    next()
  }
}

async function launch() {
  const gpu=renderer(view)
  const [{wasm:x,alloc,slice},plants]=await Promise.all(['slimeworld','botany'].map(instantiate))
  const state=alloc(bundle.bytes)
  const f=slice(bundle.floats), controls=slice(256), storage=slice(700000,Uint32Array)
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
  const bones=slice(134*4*24), parts=slice(24*8)
  sculpt(figure=>{
    gpu.model(figure)
    x.admit(state,figure.form,figure.coat,...figure.levels.slice(1).map(l=>l.error))
  }).catch(fail)
  const raster=slice(384*384,Uint32Array)
  const still=slice(bundle.floats)
  const album=gpu.album(key=>{
    x.portrait(key,still.ref,vertices.ref,indices.ref,report.ref)
    const [count,...ends]=report.data.slice(0,5)
    return [still.data,vertices.data.subarray(0,count*10),indices.data.subarray(0,ends[3]),ends]
  })
  const draw=overlay(hud,()=>{
    x.chart(state,raster.ref)
    return new ImageData(new Uint8ClampedArray(x.memory.buffer,raster.at,raster.count*4),384)
  },album)
  const q=slice(32768),signals=slice(24),report=slice(6,Uint32Array),score=slice(896)
  const glow=lamps(x,state,slice,gpu)
  const k=controls.data,out=signals.data
  let db
  function read(request) {
    return new Promise((resolve,reject)=>{
      request.onsuccess=()=>resolve(request.result)
      request.onerror=()=>reject(request.error)
    })
  }
  // Survival has the keys saves have always had. Creative keeps its own copy
  // of the same names beside them.
  const SURVIVAL=1, CREATIVE=2
  let world=SURVIVAL
  const store=mode=>db.transaction('saves',mode).objectStore('saves')
  const place=key=>world===CREATIVE?'b/'+key:key
  // Saves were floats up to the fourth version. Slime reads their bits. The
  // last such record of a place is kept beside the new one.
  const older=new Map()
  function words(record) {
    if (!(record instanceof Float32Array) && !(record instanceof Uint32Array) || record.length>storage.count) throw Error('Unknown save format')
    return new Uint32Array(record.buffer,record.byteOffset,record.length)
  }
  async function fetchSave(key) {
    const record=await read(store('readonly').get(key))
    if (record instanceof Float32Array) older.set(key,record)
    return record && words(record)
  }
  async function putSave(key,data) {
    const saves=store('readwrite')
    if (older.has(key)) saves.put(older.get(key),'backup/'+key)
    await read(saves.put(data,key))
    older.delete(key)
  }
  // Everything built in Survival, copied over what is in Creative.
  async function bring() {
    const saves=store('readwrite')
    const keys=await read(saves.getAllKeys())
    for (const key of keys) if (String(key).startsWith('b/')) saves.delete(key)
    for (const key of keys) {
      if (/^(b|backup)\/|^world$/.test(key)) continue
      const get=saves.get(key)
      get.onsuccess=()=>saves.put(get.result,'b/'+key)
    }
    await new Promise((resolve,reject)=>{
      saves.transaction.oncomplete=resolve
      saves.transaction.onabort=()=>reject(saves.transaction.error)
    })
  }
  let n=0
  try {
    // Keep the original database name so existing worlds survive the rename.
    const request=indexedDB.open('wildreach',1)
    request.onupgradeneeded=()=>request.result.createObjectStore('saves')
    db=await read(request)
    world=await read(store('readonly').get('world')) ?? 0
    if (!world) {
      // Unlimited building and flying were switches in one world. Whoever used
      // them goes on in Creative with all that was built.
      const old=await read(store('readonly').get(1))
      const free=old instanceof Float32Array && (old[9]===1 || old[10]===1)
      if (free) await bring()
      world=free?CREATIVE:SURVIVAL
      await read(store('readwrite').put(world,'world'))
    }
    const saved=await fetchSave(place(1))
    if (saved) {
      storage.data.set(saved)
      n=saved.length
    }
  } catch (e) {console.warn(e);k[17]=1;world||=SURVIVAL}
  if (!x.open_world(state,storage.at,n,world)) k[17]=1
  function snapshot() {
    const count=x.snapshot(state,storage.ref)
    if (!count) throw Error('Could not capture the current region.')
    return storage.data.slice(0,count)
  }
  async function persist() {
    if (!db || k[17]) return
    try {
      await putSave(place(1),snapshot())
    } catch (e) {console.warn(e);k[17]=1}
  }
  // Keep the original numeric keys. Outside that map Slime supplies four
  // exact coordinate words, shared by persistent and session-only storage.
  const regionKey=(id,at)=>place(id>0?id:'region/'+out.subarray(at,at+4).join('/'))
  const transient=new Map()
  async function swapRegion(from,to) {
    const previous=snapshot()
    let next=from===to?previous:transient.get(to)
    if (db) {
      try {
        if (!next) next=await fetchSave(to)
        if (!k[17]) await putSave(from,previous)
      } catch (e) {console.warn(e);k[17]=1}
    }
    if (k[17]) transient.set(from,previous)
    if (next) storage.data.set(next)
    if (!x.enter_region(state,storage.at,next?.length??0)) {
      storage.data.set(previous)
      x.open_world(state,storage.at,previous.length,world)
      throw Error('Cannot open that region. Your last save is intact.')
    }
    await persist()
    last=performance.now()
    requestAnimationFrame(animate)
  }
  async function swapWorld(wanted) {
    const previous=snapshot(), left=place(1)
    let next
    if (db && !k[17]) {
      await putSave(left,previous)
      if (wanted===3) await bring()
    }
    world=wanted===SURVIVAL?SURVIVAL:CREATIVE
    if (db) next=await fetchSave(place(1))
    if (k[17]) {
      transient.set(left,previous)
      next=transient.get(place(1)) ?? next
    }
    if (next) storage.data.set(next)
    if (!x.open_world(state,storage.at,next?.length??0,world)) throw Error('Cannot open that world. Your last save is intact.')
    if (db && !k[17]) await read(store('readwrite').put(world,'world'))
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
    // Without a worklet the same engine fills short buffers just ahead of the clock.
    async function indoors() {
      const {orchestra}=await import(url)
      const rate=context.sampleRate,count=1024
      const band=orchestra(await WebAssembly.compile(bytes),size,rate,count)
      let due=0
      conduct=message=>{
        band.hear(message)
        if(due<context.currentTime) due=context.currentTime+0.008
        while(due<context.currentTime+0.046) {
          band.play()
          const buffer=context.createBuffer(2,count,rate)
          buffer.copyToChannel(band.left,0)
          buffer.copyToChannel(band.right,1)
          const source=context.createBufferSource()
          source.buffer=buffer
          source.connect(gain)
          source.start(due)
          due+=count/rate
        }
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
      seat().catch(console.warn)
    }
    if (context.state!=='running') context.resume()
  }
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
    conduct(score.data.slice(0,128+8*count))
  }

  const held=new Set(), contacts=new Map()
  const special={Backspace:8,Tab:9,Delete:12,Enter:13,ShiftLeft:16,ShiftRight:16,Space:32,Comma:44,Period:46,ArrowLeft:37,ArrowUp:38,ArrowRight:39,ArrowDown:40,Slash:63}
  const code=e=>special[e.code] || (/^(Key[A-Z]|Digit[0-9])$/.test(e.code) ? e.code.at(-1).charCodeAt(0) : 0)
  k[4]=k[5]=-1
  k[9]=Number(matchMedia('(pointer:coarse)').matches)
  const reduceMotion=matchMedia('(prefers-reduced-motion:reduce)')
  k[18]=Number(reduceMotion.matches)
  reduceMotion.addEventListener('change',event=>{k[18]=Number(event.matches)})
  addEventListener('keydown',e=>{
    if (out[19]) return
    // Undo and redo as everywhere else. All other shortcuts are the browser's.
    const undo=(e.ctrlKey||e.metaKey) && !e.altKey && {KeyZ:e.shiftKey?89:85,KeyY:89}[e.code]
    if ((e.altKey||e.ctrlKey||e.metaKey) && !undo) return
    const key=undo||code(e)
    if (key) e.preventDefault()
    if (e.repeat) return
    wake()
    if (key) {if (!undo) held.add(key);k[128+key]=1}
    if (e.key==='Escape') k[12]=1
  })
  // While a field wants text the characters go there, and phones show a keyboard.
  const field=document.createElement('input')
  field.setAttribute('aria-label','Search')
  field.style.cssText='position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;font-size:16px'
  document.body.append(field)
  const type=letter=>{if (k[22]<9) k[23+k[22]++]=letter}
  field.addEventListener('input',()=>{
    for (const letter of field.value) type(letter.codePointAt(0))
    field.value=''
  })
  field.addEventListener('keydown',e=>{
    if (e.key==='Backspace') type(8)
    else if (e.key==='Escape') k[12]=1
    else if (special[e.key]) {k[128+special[e.key]]=1;e.preventDefault()}
  })
  addEventListener('keyup',e=>held.delete(code(e)))
  addEventListener('wheel',e=>{if(!e.ctrlKey)k[11]+=e.deltaY},{passive:true})
  addEventListener('mousedown',e=>{if(e.button===1)e.preventDefault()})
  addEventListener('contextmenu',e=>e.preventDefault())
  // `grip` is the main button outside of play: something may be dragged.
  let drag=false, left=false,right=false,grip=false
  function release() {
    held.clear()
    contacts.clear()
    drag=left=right=grip=false
    k[13]=k[14]=k[21]=0
  }
  addEventListener('blur',()=>{
    release()
    if (!out[1]) k[19]=1
  })
  document.addEventListener('visibilitychange',()=>{
    if (document.hidden) {persist();hush()}
    else context?.resume()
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
      else if(e.button===1) k[20]=1
    } else {
      position(e)
      if(e.button===0) {k[8]=1;drag=!touch && !out[1];grip=!touch}
      else if(e.button===2) k[14]=1
      else if(e.button===1) k[20]=1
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
    if(e.button===0) left=drag=grip=false
    if(e.button===2 || !(e.buttons&2)) right=false
    const contact=contacts.get(e.pointerId)
    if(contact) {contact[0]=2;wake()}
  })

  // Give pieces that changed their new mesh. Near ones do not wait, a region just
  // entered is built whole, and all else takes two milliseconds a frame.
  function build() {
    const start=performance.now()
    for (;;) {
      const n=x.chunk(state,vertices.ref,indices.ref,report.ref)
      if (n<0) return
      const [count,scene,leaves,clad,glass,rest]=report.data
      gpu.chunk(n,vertices.data.subarray(0,count*10),indices.data.subarray(0,glass),[scene,leaves,clad,glass])
      const spent=performance.now()-start
      if (rest!==2 && spent>(rest?12:2)) return
    }
  }

  let last=performance.now()
  function animate(now) {
    if (gpu.lost()) {context?.suspend();return}
    const width=Math.max(1,innerWidth),height=Math.max(1,innerHeight)
    k.set([(now-last)*0.001,width,height,devicePixelRatio])
    last=now
    k[10]=Number(Boolean(document.pointerLockElement))
    k.fill(0,32,128)
    k[16]=0
    // The words below 32 have other uses. Only Shift is told while it is held.
    for(const key of held) if(key===16 || key>=32) k[key]=1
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
    k[6]=k[7]=k[8]=k[11]=k[12]=k[19]=k[20]=k[22]=0
    k[13]=Number(left);k[14]=Number(right);k[21]=Number(grip)
    if (out[0] && hud.requestPointerLock) hud.requestPointerLock()?.catch(e=>console.info('Drag to look, Z to mine and X to place',e.message))
    if (out[1] && document.pointerLockElement) document.exitPointerLock()
    hud.style.cursor=out[2]?'pointer':out[1]?'default':'crosshair'
    if(out[8]) {
      swapRegion(regionKey(out[9],15),regionKey(out[8],11)).catch(fail)
      return
    }
    if (out[20]) {
      swapWorld(out[20]).catch(fail)
      return
    }
    if(out[4]) persist()
    if (out[19]!==Number(document.activeElement===field)) out[19]?field.focus():field.blur()
    for (let i=0;i<15;i++) {
      if (!(updates & 1<<i)) continue
      const count=x.geometry(state,i,vertices.ref,indices.ref)
      gpu.upload(i,vertices.data.subarray(0,vertices.data.at(-1)*10),indices.data.subarray(0,count),indices.data.at(-2),indices.data.at(-1))
    }
    build()
    glow.step()
    gpu.pose(bones.data,parts.data,x.herd(state,bones.ref,parts.ref))
    for (const i of [4,0,1,2,3]) gpu.draw(i,x.pass(state,i,f.ref),f.data)
    draw(q.data,width,height)
    album.step()
    pump()
    message.hidden=true
    requestAnimationFrame(animate)
  }
  requestAnimationFrame(animate)
}
view.addEventListener('webglcontextlost',e=>{e.preventDefault();fail(Error('Graphics context lost. Reload to continue.'))})
addEventListener('error',e=>fail(e.error||Error(e.message)))
launch().catch(fail)
