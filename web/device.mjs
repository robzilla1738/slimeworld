// Slime's GLSL ES manifest describes the linked uniforms and texture units.
function renderer(canvas) {
  const gl = canvas.getContext('webgl2', {alpha:false, depth:false, antialias:false})
  if (!gl) throw Error('Slimeworld needs WebGL 2. Enable hardware acceleration and reopen this page.')
  const {programs} = bundle
  function link(vertex, fragment) {
    const program = gl.createProgram()
    const entries = [programs[vertex], programs[fragment]]
    for (const [i, entry] of entries.entries()) {
      const shader = gl.createShader(i ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER)
      gl.shaderSource(shader, entry.code)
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
  const pipelines = [link('caster','cast'), link('scene','shade'), link('screen','sky'), link('screen','finish')]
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
  let passes = []
  function resize(width,height,res) {
    if (passes.length && canvas.width===width && passes[3].width===width && canvas.height===height && passes[0].width===res) return
    for (const pass of passes) {
      if (!pass.fb) continue
      gl.deleteFramebuffer(pass.fb)
      gl.deleteTexture(pass.buffer)
      if (pass.color) gl.deleteTexture(pass.color)
    }
    canvas.width=width
    canvas.height=height
    passes=[target(res,res,0,4),target(Math.ceil(width/2),Math.ceil(height/2),7,0),target(width,height,6,8),{width,height,fb:null},target(res,res,0,9)]
  }
  const meshes=Array.from({length:9},()=>{
    const vao=gl.createVertexArray(), vertices=gl.createBuffer(), indices=gl.createBuffer()
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, vertices)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,indices)
    for(let i=0;i<3;i++) {
      gl.enableVertexAttribArray(i)
      gl.vertexAttribPointer(i,i===2?4:3,gl.FLOAT,false,40,i*12)
    }
    return {vao,vertices,indices,count:0}
  })
  function upload(id,vertices,indices) {
    const mesh=meshes[id]
    mesh.count=indices.length
    if (!mesh.count) return
    gl.bindVertexArray(mesh.vao)
    gl.bindBuffer(gl.ARRAY_BUFFER,mesh.vertices)
    gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW)
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW)
  }
  function bind({program,slots}) {
    gl.useProgram(program)
    for (const slot of slots) {
      gl.activeTexture(gl.TEXTURE0+slot)
      gl.bindTexture(T,textures[slot])
    }
  }
  gl.enable(gl.DEPTH_TEST)
  gl.depthFunc(gl.LEQUAL)
  function draw(id,mask,data) {
    if (mask<0) return
    const shadow=id===0 || id===4
    const {fb,width,height}=passes[id]
    gl.bindFramebuffer(gl.FRAMEBUFFER,fb)
    gl.viewport(0,0,width,height)
    gl.clear(gl.DEPTH_BUFFER_BIT)
    gl.bufferSubData(gl.UNIFORM_BUFFER,0,data)
    if (mask) {
      bind(pipelines[shadow?0:1])
      for (let k=meshes.length-1;k>=0;k--) {
        if (!(mask & 1<<k)) continue
        const mesh=meshes[k]
        if (!mesh.count) continue
        gl.bindVertexArray(mesh.vao)
        gl.drawElements(gl.TRIANGLES,mesh.count,gl.UNSIGNED_INT,0)
      }
    }
    if (!shadow) {
      bind(pipelines[id===3?3:2])
      gl.bindVertexArray(null)
      gl.drawArrays(gl.TRIANGLES,0,3)
    }
  }
  return {sheet,upload,resize,draw,lost:()=>gl.isContextLost()}
}
