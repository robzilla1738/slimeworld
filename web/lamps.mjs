// The light of lamps that the ground and the pieces read. Texture 14 names the
// brick of each chunk, texture 15 holds the bricks.
function lamps(x,state,slice,{gl,texture}) {
  texture(14,gl.RGBA8,1,1,gl.NEAREST)
  texture(15,gl.RGBA8,1,1,gl.LINEAR)
  const texels=slice(1,Uint32Array), report=slice(1,Uint32Array)
  return {step:()=>x.lamps(state,texels.ref,report.ref)}
}
