// Seats the audio engine. On the audio thread it answers every quantum; the
// page imports the same module where audio worklets are missing.
const STAGE=130, SCORE=STAGE+8*96

export function orchestra(module,size,rate,frames) {
  const {exports:w}=new WebAssembly.Instance(module)
  const alloc=n=>w.__slime_bump_alloc(n,16)
  const engine=alloc(size), inbox=alloc(4*SCORE), outbox=alloc(8*frames), ref=alloc(8)
  w.open(engine,rate)
  // The engine never allocates, so these views stay valid for good.
  const score=new Float32Array(w.memory.buffer,inbox,SCORE)
  const left=new Float32Array(w.memory.buffer,outbox,frames)
  const right=new Float32Array(w.memory.buffer,outbox+4*frames,frames)
  new Uint32Array(w.memory.buffer,ref,2).set([outbox,2*frames])
  return {
    left,right,
    // The stage, then eight floats a cue.
    hear(message) {
      score.set(message)
      w.stage(engine,inbox,STAGE)
      w.cue(engine,inbox+4*STAGE,message.length-STAGE)
    },
    play() {w.render(engine,ref,frames)}
  }
}

globalThis.registerProcessor?.('orchestra',class extends AudioWorkletProcessor {
  constructor({processorOptions:{bytes,size}}) {
    super()
    this.band=orchestra(new WebAssembly.Module(bytes),size,sampleRate,128)
    this.port.onmessage=({data})=>this.band.hear(data)
  }
  process(_,[[left,right]]) {
    this.band.play()
    left.set(this.band.left)
    right.set(this.band.right)
    return true
  }
})
