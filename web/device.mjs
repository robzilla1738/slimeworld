// A mesh in the common format: a place, a normal and four numbers for its look.
function solid(gl) {
  const vao=gl.createVertexArray(), vertices=gl.createBuffer(), indices=gl.createBuffer()
  gl.bindVertexArray(vao)
  gl.bindBuffer(gl.ARRAY_BUFFER, vertices)
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,indices)
  for(let i=0;i<3;i++) {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i,i===2?4:3,gl.FLOAT,false,40,i*12)
  }
  return {vao,vertices,indices}
}
function fill(gl,mesh,vertices,indices) {
  gl.bindVertexArray(mesh.vao)
  gl.bindBuffer(gl.ARRAY_BUFFER,mesh.vertices)
  gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW)
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW)
}
// Slime's GLSL ES manifest describes the linked uniforms and texture units.
function renderer(canvas) {
  const gl = canvas.getContext('webgl2', {alpha:false, depth:false, antialias:false})
  if (!gl) throw Error('Slimeworld needs WebGL 2. Enable hardware acceleration and reopen this page.')
  const {functions,programs} = bundle
  function link(vertex, fragment) {
    const program = gl.createProgram()
    const entries = [programs[vertex], programs[fragment]]
    for (const [i, entry] of entries.entries()) {
      const shader = gl.createShader(i ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER)
      gl.shaderSource(shader, entry.code.map(i=>functions[i]).join(''))
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader))
      gl.attachShader(program, shader)
      gl.deleteShader(shader)
    }
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program))
    gl.useProgram(program)
    const slots = []
    for (const entry of entries) {
      for (const {name} of entry.uniform_blocks) {
        const index = gl.getUniformBlockIndex(program, name)
        if (index !== gl.INVALID_INDEX) gl.uniformBlockBinding(program, index, 0)
      }
      for (const {name, binding} of entry.textures) {
        gl.uniform1i(gl.getUniformLocation(program,name),binding)
        slots.push(binding)
      }
    }
    return {program,slots}
  }
  const pipelines = [link('caster','cast'), link('scene','shade'), link('screen','sky'), link('screen','finish'), link('moving','clad')]
  // Each instance number names a row of the bone texture, then a shell or a
  // single hair of that animal.
  const SHELLS = 64, HAIRS = 65536
  const [drape,hide,fur,strand] = [['drape','shadow'],['skin','hide'],['pelt','fur'],['hair','strand']].map(p => link(...p))
  for (const p of [drape,hide,fur,strand]) p.first = gl.getUniformLocation(p.program,'naga_vs_first_instance')
  const uniform = gl.createBuffer()
  gl.bindBufferBase(gl.UNIFORM_BUFFER,0,uniform)
  gl.bufferData(gl.UNIFORM_BUFFER,bundle.floats*4,gl.DYNAMIC_DRAW)
  const textures = []
  const T = gl.TEXTURE_2D
  const anisotropy = gl.getExtension('EXT_texture_filter_anisotropic')
  const depth = gl.DEPTH_COMPONENT24
  function texture(slot, format, w, h, filter, repeat=false) {
    const t = gl.createTexture()
    gl.bindTexture(T,t)
    const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE
    gl.texParameteri(T,gl.TEXTURE_WRAP_S,wrap)
    gl.texParameteri(T,gl.TEXTURE_WRAP_T,wrap)
    gl.texParameteri(T,gl.TEXTURE_MIN_FILTER,filter)
    gl.texParameteri(T,gl.TEXTURE_MAG_FILTER,filter===gl.NEAREST ? gl.NEAREST : gl.LINEAR)
    const levels = repeat ? 1+Math.floor(Math.log2(Math.max(w,h))) : 1
    gl.texStorage2D(T,levels,format,w,h)
    if (format===depth && filter===gl.LINEAR) {
      gl.texParameteri(T,gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE)
      gl.texParameteri(T,gl.TEXTURE_COMPARE_FUNC,gl.LEQUAL)
    }
    if (slot) textures[slot]=t
    return t
  }
  function sheet(slot, columns, rows, count, pixels) {
    texture(slot,gl.RGBA8,columns*1024,rows*1024,gl.LINEAR_MIPMAP_LINEAR,true)
    for (let i=0;i<count;i++) {
      gl.texSubImage2D(T,0,(i%columns)*1024,Math.floor(i/columns)*1024,1024,1024,gl.RGBA,gl.UNSIGNED_BYTE,pixels(i))
    }
    gl.generateMipmap(T)
    if (anisotropy && slot!==3) {
      gl.texParameterf(T,anisotropy.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(4,gl.getParameter(anisotropy.MAX_TEXTURE_MAX_ANISOTROPY_EXT)))
    }
  }
  function target(width,height,rgba,z) {
    const fb = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER,fb)
    const color = rgba && texture(rgba,gl.RGBA8,width,height,gl.LINEAR)
    if (color) gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,T,color,0)
    else { gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE) }
    const buffer = texture(z,depth,width,height,z===4 || z===9 ? gl.LINEAR : gl.NEAREST)
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,T,buffer,0)
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE) throw Error('Cannot allocate WebGL framebuffer.')
    return {width,height,fb,color,buffer}
  }
  // The scene is drawn with several samples a pixel. Leaves and fur turn their
  // opacity into coverage, so both stay fine without sorting or shimmer.
  const limit=gl.getParameter(gl.MAX_SAMPLES)
  function supersample(pass,samples) {
    pass.samples=samples
    pass.fine=gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER,pass.fine)
    pass.buffers=[[gl.RGBA8,gl.COLOR_ATTACHMENT0],[depth,gl.DEPTH_ATTACHMENT]].map(([format,at])=>{
      const buffer=gl.createRenderbuffer()
      gl.bindRenderbuffer(gl.RENDERBUFFER,buffer)
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER,Math.min(limit,samples),format,pass.width,pass.height)
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER,at,gl.RENDERBUFFER,buffer)
      return buffer
    })
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE) throw Error('Cannot allocate WebGL framebuffer.')
    return pass
  }
  let passes = []
  function resize(width,height,res,samples) {
    if (passes.length && canvas.width===width && canvas.height===height && passes[0].width===res && passes[2].samples===samples) return
    for (const pass of passes) {
      if (!pass.fb) continue
      gl.deleteFramebuffer(pass.fb)
      gl.deleteTexture(pass.buffer)
      if (pass.color) gl.deleteTexture(pass.color)
      if (!pass.fine) continue
      gl.deleteFramebuffer(pass.fine)
      pass.buffers.forEach(b=>gl.deleteRenderbuffer(b))
    }
    canvas.width=width
    canvas.height=height
    passes=[target(res,res,0,4),target(Math.ceil(width/2),Math.ceil(height/2),7,0),supersample(target(width,height,6,8),samples),{width,height,fb:null},target(res,res,0,9)]
    textures[12]=textures[4]
    textures[13]=textures[9]
  }
  // Vertices read the shadow maps too, but may not compare.
  const plain=gl.createSampler()
  gl.samplerParameteri(plain,gl.TEXTURE_MIN_FILTER,gl.NEAREST)
  gl.samplerParameteri(plain,gl.TEXTURE_MAG_FILTER,gl.NEAREST)
  gl.bindSampler(12,plain)
  gl.bindSampler(13,plain)
  const meshes=Array.from({length:15},()=>({...solid(gl),start:0,solid:0,clad:0,count:0}))
  const built=yard(gl,link,bind,pipelines[1],pipelines[0])
  // Indices from `solid` on are leaves. They are drawn with partial coverage.
  function upload(id,vertices,indices,solid,clad) {
    const mesh=meshes[id]
    mesh.count=indices.length
    mesh.solid=solid
    mesh.clad=clad
    if (mesh.count) fill(gl,mesh,vertices,indices)
  }
  const HEADS=24, WIDTH=134
  texture(11,gl.RGBA32F,WIDTH,HEADS,gl.NEAREST)
  // Layout of fauna/src/pack.slime. Hairs hold one vertex per instance.
  function fleece(vertices,divisor) {
    const vao=gl.createVertexArray()
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW)
    const {FLOAT,INT_2_10_10_10_REV:TEN,UNSIGNED_BYTE:BYTE}=gl
    for (const [i,[size,type,unit,at]] of [[3,FLOAT,false,0],[4,TEN,true,12],[4,BYTE,false,16],[4,BYTE,true,20],[4,BYTE,true,24],[4,TEN,true,28],[1,BYTE,false,32]].entries()) {
      gl.enableVertexAttribArray(i)
      gl.vertexAttribPointer(i,size,type,unit,36,at)
      gl.vertexAttribDivisor(i,divisor)
    }
    return vao
  }
  const models=[]
  function model({form,levels,skin,chain,hairs}) {
    const vao=fleece(skin,0)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer())
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,chain,gl.STATIC_DRAW)
    models[form]={vao,levels,hairs:fleece(hairs,1)}
  }
  let cast=[]
  function pose(bones,parts,count) {
    gl.activeTexture(gl.TEXTURE0+11)
    gl.bindTexture(T,textures[11])
    gl.texSubImage2D(T,0,0,0,WIDTH,HEADS,gl.RGBA,gl.FLOAT,bones)
    cast=[]
    for (let i=0;i<count;i++) {
      const [row,form,passes,far,skin,shell,shells,hairs]=parts.subarray(i*8,i*8+8)
      cast.push({row,model:models[form],passes,far,skin,shell,shells:Math.ceil(shells),hairs:Math.ceil(hairs)})
    }
    cast.sort((a,b)=>a.far-b.far)
  }
  // Partial opacity becomes coverage. The alpha that is stored marks water,
  // so these draws must not write it.
  function veil(on) {
    gl[on?'enable':'disable'](gl.SAMPLE_ALPHA_TO_COVERAGE)
    gl.colorMask(true,true,true,!on)
  }
  function parade(id) {
    const bit=[1,2,4][id]
    const list=cast.filter(c=>c.passes & bit)
    const run=(from,to,copies=1)=>gl.drawElementsInstanced(gl.TRIANGLES,to-from,gl.UNSIGNED_INT,from*4,copies)
    const coarse=id===2?0:1
    gl.enable(gl.CULL_FACE)
    gl.frontFace(id===1?gl.CW:gl.CCW)
    function each(program,show) {
      bind(program)
      for (const c of list) {
        gl.bindVertexArray(c.model.vao)
        gl.uniform1ui(program.first,c.row*SHELLS)
        const {first,furred,count}=c.model.levels[Math.min(3,c.skin+coarse)]
        show(c,first,first+furred,first+count)
      }
    }
    if (id===0) each(drape,(c,first,furred,end)=>run(first,end))
    else {
      each(hide,(c,first,furred)=>run(first,furred))
      each(fur,(c,first,furred,end)=>run(furred,end))
    }
    if (id===2) {
      veil(true)
      each(fur,c=>{
        if (!c.shells) return
        const {first,furred,count}=c.model.levels[c.shell]
        gl.uniform1ui(fur.first,c.row*SHELLS+1)
        run(first+furred,first+count,c.shells)
      })
      gl.disable(gl.CULL_FACE)
      bind(strand)
      for (const c of list) {
        if (!c.hairs) continue
        gl.bindVertexArray(c.model.hairs)
        gl.uniform1ui(strand.first,c.row*HAIRS)
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,12,c.hairs)
      }
      veil(false)
    }
    gl.disable(gl.CULL_FACE)
  }
  function bind({program,slots}) {
    gl.useProgram(program)
    for (const slot of slots) {
      gl.activeTexture(gl.TEXTURE0+slot)
      gl.bindTexture(T,textures[slot])
    }
  }
  // What is only planned lets the world behind it through. Its own depth goes
  // first, so that one never sees through one of its pieces to the next.
  const PLAN=5
  function phantom(mesh) {
    gl.bindVertexArray(mesh.vao)
    gl.blendColor(0,0,0,.66)
    gl.blendFunc(gl.CONSTANT_ALPHA,gl.ONE_MINUS_CONSTANT_ALPHA)
    for (const color of [false,true]) {
      gl.colorMask(color,color,color,false)
      if (color) gl.enable(gl.BLEND)
      for (const [pipeline,from,to] of [[1,0,mesh.clad],[4,mesh.clad,mesh.count]]) {
        if (from===to) continue
        bind(pipelines[pipeline])
        gl.drawElements(gl.TRIANGLES,to-from,gl.UNSIGNED_INT,from*4)
      }
    }
    gl.disable(gl.BLEND)
    gl.colorMask(true,true,true,true)
  }
  gl.enable(gl.DEPTH_TEST)
  gl.depthFunc(gl.LEQUAL)
  gl.clearColor(0,0,0,1)
  function draw(id,mask,data) {
    if (mask<0) return
    const shadow=id===0 || id===4
    const {fb,fine,width,height}=passes[id]
    gl.bindFramebuffer(gl.FRAMEBUFFER,fine??fb)
    gl.viewport(0,0,width,height)
    gl.clear(gl.DEPTH_BUFFER_BIT|gl.COLOR_BUFFER_BIT)
    gl.bufferSubData(gl.UNIFORM_BUFFER,0,data)
    if (mask) {
      const drawn=meshes.filter((mesh,k)=>k!==PLAN && mesh.count && mask & 1<<k).reverse()
      const landscape=(from,to,pipeline=shadow?0:1)=>{
        const own=drawn.filter(mesh=>mesh[to]>mesh[from])
        if (own.length) bind(pipelines[pipeline])
        for (const mesh of own) {
          gl.bindVertexArray(mesh.vao)
          gl.drawElements(gl.TRIANGLES,mesh[to]-mesh[from],gl.UNSIGNED_INT,mesh[from]*4)
        }
      }
      const builds=mask & 16
      if (builds) built.cull(id,data)
      if (builds && shadow) built.shadow()
      // Grass, trees and walls hide most of the ground, which is costly to shade.
      veil(id===2)
      landscape('solid',shadow?'count':'clad')
      if (builds && !shadow) built.leaves()
      veil(false)
      if (id<3) parade(id)
      if (builds && !shadow) built.solid()
      if (!shadow) landscape('clad','count',4)
      landscape('start','solid')
      if (mask & 1<<PLAN && meshes[PLAN].count) phantom(meshes[PLAN])
    }
    if (!shadow) {
      bind(pipelines[id===3?3:2])
      gl.bindVertexArray(null)
      gl.drawArrays(gl.TRIANGLES,0,3)
      if (id===3) {
        built.cull(id,data)
        built.glass()
      }
    }
    if (fine) resolve(fine,fb,width,height)
  }
  // The light and the camera of a picture, see `src/portrait.slime`.
  function paint({fb,fine,width,height},data,...mesh) {
    gl.bindFramebuffer(gl.FRAMEBUFFER,fine)
    gl.viewport(0,0,width,height)
    gl.clearColor(0,0,0,0)
    gl.clear(gl.DEPTH_BUFFER_BIT|gl.COLOR_BUFFER_BIT)
    gl.clearColor(0,0,0,1)
    gl.bufferSubData(gl.UNIFORM_BUFFER,0,data)
    built.show(...mesh)
    resolve(fine,fb,width,height)
  }
  function resolve(fine,fb,width,height) {
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER,fine)
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,fb)
    gl.blitFramebuffer(0,0,width,height,0,0,width,height,gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT,gl.NEAREST)
    gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER,[gl.COLOR_ATTACHMENT0,gl.DEPTH_ATTACHMENT])
  }
  return {gl,texture,sheet,upload,chunk:built.upload,album:mesh=>pictures(gl,{target,supersample,paint},mesh),model,pose,resize,draw,lost:()=>gl.isContextLost()}
}
