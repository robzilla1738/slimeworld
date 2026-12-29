// What the player built, as one mesh for each cube of sixteen metres, with
// four runs of triangles: old materials, leaves, new materials and glass.
function yard(gl,link,bind,scene,caster) {
  const clad=link('fitted','clad'), tint=link('fitted','tint'), gleam=link('fitted','gleam')
  const chunks=new Map()
  let seen=[]
  function upload(n,vertices,indices,ends) {
    let c=chunks.get(n)
    if (!indices.length) {
      if (!c) return
      gl.deleteVertexArray(c.vao)
      gl.deleteBuffer(c.vertices)
      gl.deleteBuffer(c.indices)
      chunks.delete(n)
      return
    }
    if (!c) {
      const middle=[n%24*16-184,Math.floor(n/576)*16-376,Math.floor(n/24)%24*16-184]
      c={...solid(gl),middle}
      chunks.set(n,c)
    }
    c.ends=[0,...ends]
    fill(gl,c,vertices,indices)
  }
  // One mesh by itself, all that is not glass before what is.
  const single=solid(gl)
  function show(vertices,indices,ends) {
    fill(gl,single,vertices,indices)
    seen=[{...single,ends:[0,...ends]}]
    run(scene,0,2)
    run(clad,2,3)
    gl.enable(gl.BLEND)
    gl.blendColor(0,0,0,0.6)
    gl.blendFunc(gl.CONSTANT_ALPHA,gl.ONE_MINUS_CONSTANT_ALPHA)
    run(clad,3,4)
    gl.disable(gl.BLEND)
  }
  // Half a chunk, and what hangs over its edge.
  const REACH=9
  // Keep the chunks inside a camera or the box of a light. `data` is the frame
  // of `shaders/light`.
  function cull(id,data) {
    const v3=i=>data.subarray(i,i+3), dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
    const size=a=>REACH*(Math.abs(a[0])+Math.abs(a[1])+Math.abs(a[2]))
    seen=[]
    if (id===0 || id===4) {
      const centre=id ? [0,87,0] : v3(32)
      const axes=id ? [[v3(56),data[59]],[v3(60),data[63]]] : [[v3(24),data[27]],[v3(28),data[27]]]
      for (const c of chunks.values()) {
        const away=c.middle.map((x,i)=>x-centre[i])
        if (axes.every(([a,k])=>(Math.abs(dot(away,a))-size(a))*Math.abs(k)<1)) seen.push(c)
      }
      return
    }
    const eye=v3(0), front=v3(12), flip=data[15]
    // Four planes through the eye, facing in.
    const planes=[[v3(4),data[7]],[v3(8),data[11]]].flatMap(([a,k])=>[1,-1].map(s=>front.map((x,i)=>x+s*k*a[i])))
    for (const c of chunks.values()) {
      const away=[c.middle[0]-eye[0],c.middle[1]*flip-eye[1],c.middle[2]-eye[2]]
      if (dot(away,front)<-size(front) || planes.some(p=>dot(away,p)<-size(p))) continue
      c.far=dot(away,away)
      seen.push(c)
    }
    seen.sort((a,b)=>a.far-b.far)
  }
  function run(program,first,last) {
    let bound=false
    for (const c of seen) {
      const from=c.ends[first], count=c.ends[last]-from
      if (!count) continue
      if (!bound) {bind(program);bound=true}
      gl.bindVertexArray(c.vao)
      gl.drawElements(gl.TRIANGLES,count,gl.UNSIGNED_INT,from*4)
    }
  }
  return {
    upload,cull,show,
    shadow() {run(caster,0,3)},
    leaves() {run(scene,1,2)},
    solid() {run(clad,2,3);run(scene,0,1)},
    // Laid over the finished picture, which has no depth of its own.
    glass() {
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ZERO,gl.SRC_COLOR)
      run(tint,3,4)
      gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_COLOR)
      run(gleam,3,4)
      gl.disable(gl.BLEND)
    }
  }
}
