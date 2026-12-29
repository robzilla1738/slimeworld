// Every flame in the world is one instance of `shaders/src/flame.slime`, which
// says what its sixteen numbers are. The first two are the torch in the hand
// and the lamp of the cage. Those near enough have a body, sparks and smoke.
// The others are a glow.
function flames(gl,link,bind) {
  const SIZE=64, MOVING=2, GLOW=[0,6], BODY=[6,6], FIRE=[6,102]
  const fire=link('blaze','flare')
  const vao=gl.createVertexArray(), buffer=gl.createBuffer(), picture=gl.createBuffer()
  let near=0, all=0, held=false, cage=false
  function run([from,count],first,last) {
    if (last<=first) return
    for (let i=0;i<4;i++) gl.vertexAttribPointer(i,4,gl.FLOAT,false,SIZE,first*SIZE+i*16)
    gl.drawArraysInstanced(gl.TRIANGLES,from,count,last-first)
  }
  gl.bindVertexArray(vao)
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer)
  for (let i=0;i<4;i++) {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribDivisor(i,1)
  }
  function burn(source,first,near,all,corners) {
    bind(fire)
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER,source)
    gl.enable(gl.BLEND)
    gl.depthMask(false)
    // Light added to what is bright already must not burn it out.
    gl.blendFunc(gl.ONE_MINUS_DST_COLOR,gl.ONE)
    run(GLOW,first,all)
    gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA)
    run(corners,first,near)
    gl.depthMask(true)
    gl.disable(gl.BLEND)
  }
  return {
    reserve(count) {
      gl.bindBuffer(gl.ARRAY_BUFFER,buffer)
      gl.bufferData(gl.ARRAY_BUFFER,count*SIZE,gl.DYNAMIC_DRAW)
    },
    // The rest of `list` is sent only if it is new.
    update(list,fresh,bodies,count) {
      near=bodies
      all=count
      held=list[15]>0
      cage=list[23]>0
      gl.bindBuffer(gl.ARRAY_BUFFER,buffer)
      gl.bufferSubData(gl.ARRAY_BUFFER,0,list,0,(fresh?all:MOVING)*SIZE/4)
    },
    draw() {
      if (all>MOVING || held || cage) burn(buffer,held?0:1,near,all,FIRE)
    },
    // The flames of an item in its picture, without sparks and smoke.
    still(list) {
      if (!list.length) return
      gl.bindBuffer(gl.ARRAY_BUFFER,picture)
      gl.bufferData(gl.ARRAY_BUFFER,list,gl.STREAM_DRAW)
      burn(picture,0,list.length*4/SIZE,list.length*4/SIZE,BODY)
    }
  }
}
// The light of lamps that the ground and the pieces read. Texture 14 names the
// brick of each chunk and lists the nearest lamps, texture 15 holds the bricks.
// `src/glow.slime` says what the two arrays mean.
function lamps(x,state,slice,{gl,texture,fires}) {
  const T=gl.TEXTURE_2D, WIDE=576, HIGH=48, BRICK=[324,18], BATCH=4, TEXELS=BRICK[0]*BRICK[1], FLAMES=6002
  const names=texture(14,gl.RGBA32F,WIDE,HIGH+1,gl.NEAREST)
  const bricks=texture(15,gl.RGBA8,2048,2048,gl.NEAREST)
  const texels=slice(BATCH*TEXELS+FLAMES*16,Uint32Array), report=slice(120,Uint32Array)
  fires.reserve(FLAMES)
  function step() {
    const flames=x.lamps(state,texels.ref,report.ref)
    const [anew,written,...rest]=report.data, numbers=rest.slice(0,BATCH), [changed,listed,bodies]=rest.slice(BATCH)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(T,bricks)
    const bytes=new Uint8Array(x.memory.buffer,texels.at,written*TEXELS*4)
    for (let i=0;i<written;i++) {
      const n=numbers[i]
      gl.texSubImage2D(T,0,n%6*BRICK[0],Math.floor(n/6)*BRICK[1],...BRICK,gl.RGBA,gl.UNSIGNED_BYTE,bytes,i*TEXELS*4)
    }
    gl.bindTexture(T,names)
    if (anew) gl.texSubImage2D(T,0,0,0,WIDE,HIGH,gl.RGBA,gl.FLOAT,new Float32Array(WIDE*HIGH*4))
    for (let i=0;i<changed;i++) {
      const [chunk,brick]=report.data.subarray(10+i*2)
      gl.texSubImage2D(T,0,chunk%WIDE,Math.floor(chunk/WIDE),1,1,gl.RGBA,gl.FLOAT,new Float32Array([brick,0,0,0]))
    }
    gl.texSubImage2D(T,0,0,HIGH,10,1,gl.RGBA,gl.FLOAT,new Float32Array(x.memory.buffer,report.at+320,40))
    fires.update(new Float32Array(x.memory.buffer,texels.at+BATCH*TEXELS*4,FLAMES*16),listed,bodies,flames)
  }
  return {step}
}
