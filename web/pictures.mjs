// Pictures of items, drawn from their meshes when first asked for, two a
// frame, and kept in an atlas of 256. They are read back a frame or more
// later, so the page never waits for the graphics card.
function pictures(gl,{target,supersample,paint},mesh) {
  const SIZE=128, FINE=256, ACROSS=16
  const atlas=document.createElement('canvas')
  atlas.width=atlas.height=SIZE*ACROSS
  const ctx=atlas.getContext('2d')
  const pass=supersample(target(FINE,FINE,20,21),4), small=target(SIZE,SIZE,22,23)
  const places=new Map(), waiting=new Set(), reading=[]
  function shoot(key) {
    paint(pass,...mesh(key))
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER,pass.fb)
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,small.fb)
    gl.blitFramebuffer(0,0,FINE,FINE,0,0,SIZE,SIZE,gl.COLOR_BUFFER_BIT,gl.LINEAR)
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER,small.fb)
    const buffer=gl.createBuffer()
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER,buffer)
    gl.bufferData(gl.PIXEL_PACK_BUFFER,SIZE*SIZE*4,gl.STREAM_READ)
    gl.readPixels(0,0,SIZE,SIZE,gl.RGBA,gl.UNSIGNED_BYTE,0)
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER,null)
    reading.push({key,buffer,fence:gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0)})
  }
  function develop({key,buffer,fence}) {
    const image=new ImageData(SIZE,SIZE), row=SIZE*4
    const data=new Uint8Array(SIZE*row)
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER,buffer)
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER,0,data)
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER,null)
    gl.deleteBuffer(buffer)
    gl.deleteSync(fence)
    // The last row comes first, and light is already weighed by coverage.
    for (let y=0;y<SIZE;y++) image.data.set(data.subarray((SIZE-1-y)*row,(SIZE-y)*row),y*row)
    for (let i=0;i<image.data.length;i+=4) {
      const share=image.data[i+3]/255
      if (share) for (let c=0;c<3;c++) image.data[i+c]/=share
    }
    // The one unseen for longest makes room.
    const [last]=places.size<ACROSS*ACROSS?[]:places.keys()
    const at=last===undefined?places.size:places.get(last)
    places.delete(last)
    places.set(key,at)
    ctx.putImageData(image,at%ACROSS*SIZE,Math.floor(at/ACROSS)*SIZE)
  }
  return {
    atlas,SIZE,
    // Where a picture is, once it is there.
    find(key) {
      const at=places.get(key)
      if (at===undefined) {
        if (!reading.some(r=>r.key===key)) waiting.add(key)
        return
      }
      places.delete(key)
      places.set(key,at)
      return [at%ACROSS*SIZE,Math.floor(at/ACROSS)*SIZE]
    },
    step() {
      while (reading.length && gl.getSyncParameter(reading[0].fence,gl.SYNC_STATUS)===gl.SIGNALED) develop(reading.shift())
      for (const key of [...waiting].slice(0,2)) shoot(key)
      waiting.clear()
    }
  }
}
