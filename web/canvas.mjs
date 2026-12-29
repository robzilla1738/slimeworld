// Canvas 2D display list. Cache generated raster commands by revision.
function overlay(canvas,raster,album) {
  let revision=-1, image
  const ctx=canvas.getContext('2d')
  const decode=new TextDecoder()
  const colors=new Map()
  return (q,width,height)=>{
    const ratio=Math.min(devicePixelRatio,2)
    const w=Math.round(width*ratio),h=Math.round(height*ratio)
    if (canvas.width!==w || canvas.height!==h) {canvas.width=w;canvas.height=h}
    ctx.setTransform(ratio,0,0,ratio,0,0)
    ctx.clearRect(0,0,width,height)
    ctx.lineCap='round'
    ctx.lineJoin='round'
    ctx.textBaseline='middle'
    ctx.shadowColor='rgba(0,0,0,.68)'
    let i=1
    while (i<q[0]) {
      const op=q[i++],rgb=q[i++]
      if (!colors.has(rgb)) colors.set(rgb,'#'+rgb.toString(16).padStart(6,'0'))
      ctx.fillStyle=ctx.strokeStyle=colors.get(rgb)
      ctx.globalAlpha=q[i++]
      ctx.shadowBlur=op===5 && rgb!==0x101917 ? 3*ratio : 0
      if (op===6) {
        const gradient=ctx.createLinearGradient(0,0,0,height)
        gradient.addColorStop(0,ctx.fillStyle)
        gradient.addColorStop(.17,'transparent')
        gradient.addColorStop(.79,'transparent')
        gradient.addColorStop(1,ctx.fillStyle)
        ctx.fillStyle=gradient
        ctx.fillRect(0,0,width,height)
        continue
      }
      ctx.beginPath()
      if(op===4) {
        const count=q[i++], end=i+count
        while (i<end) ctx.lineTo(q[i++],q[i++])
        ctx.closePath()
        ctx.fill()
        continue
      }
      if (op===8) {
        const at=album.find(q[i++]), x=q[i++], y=q[i++], size=q[i++]
        i++
        if (at) ctx.drawImage(album.atlas,...at,album.SIZE,album.SIZE,x,y,size,size)
        continue
      }
      const x=q[i++],y=q[i++],a=q[i++],b=q[i++]
      if (op===7) {
        const version=q[i++]
        if (version!==revision) {
          const pixels=raster()
          image ??= document.createElement('canvas')
          image.width=pixels.width
          image.height=pixels.height
          image.getContext('2d').putImageData(pixels,0,0)
          revision=version
        }
        ctx.drawImage(image,x,y,a,b)
        continue
      }
      if (op===5) {
        const align=q[i++],len=q[i++]
        ctx.textAlign=['left','center','right'][align+1]
        ctx.font=b+' '+a+'px system-ui,sans-serif'
        ctx.fillText(decode.decode(new Uint8Array(q.subarray(i,i+len))),x,y)
        i+=len
        continue
      }
      let stroke=b
      if (op===1) {
        ctx.roundRect(x,y,a,b,q[i++])
        stroke=q[i++]
      } else if (op===2) {
        ctx.moveTo(x,y)
        ctx.lineTo(a,b)
        stroke=q[i++]
      } else if (op===3) {
        ctx.arc(x,y,a,q[i++],q[i++])
      } else throw Error('Invalid canvas command '+op)
      if (stroke>0) {ctx.lineWidth=stroke;ctx.stroke()} else ctx.fill()
    }
  }
}
