// Makes the GLSL of the compiler small. It writes every function of the
// package into each program, under names that spell out the way to it.
// Here a program keeps only what it calls, all names are short, and what
// several programs share is stored once.

const letters='abcdefghijklmnopqrstuvwxyz'
// a..z, a0..z0, a1.. No word of GLSL looks like that.
const short=(n,set=letters)=>set[n%26]+(n<26 ? '' : (n/26|0)-1)
const names=/(?<![.\w])[A-Za-z_]\w*/g
const FUNCTION=/^\w+(?:\[\d+\])? (\w+)\([^\n]*\) \{\n/
const STRUCT=/^struct (\w+) \{\n/

// Its parts in order: functions, structs and what stands between them.
const split=code=>code.split(/(?<=^};?\n)|^(?=struct |\w+(?:\[\d+\])? \w+\([^\n]*\) \{\n)/m)
  .map(text=>text.replace(/^\n+/,'')).filter(Boolean)
  .map(text=>({text,name:(FUNCTION.exec(text) ?? STRUCT.exec(text))?.[1]}))

function called(parts) {
  const known=new Map(parts.filter(p=>p.name).map(p=>[p.name,p]))
  const kept=new Set(parts.filter(p=>!p.name || p.name==='main'))
  for (const part of kept) for (const [word] of part.text.matchAll(names)) if (known.has(word)) kept.add(known.get(word))
  return parts.filter(p=>kept.has(p))
}

const tight=text=>text.replace(/^ +/gm,'').replace(/ ?([=*/<>?:&|^%,{}!]+) ?/g,'$1').replace(/ ([+-]) (?![+-])/g,'$1').replace(/\n(?!#|$)/g,(_,at)=>text.startsWith('#') ? '\n' : '')

/** `sources` maps the name of a program to its code. */
export function pack(sources) {
  const global=new Map(), stored=new Map(), programs={}
  const rename=({text,name},types)=>{
    const local=new Map()
    if (FUNCTION.test(text)) {
      for (const [,,word] of text.matchAll(types)) if (word!==name && !local.has(word)) local.set(word,short(local.size))
    }
    return text.replace(names,word=>local.get(word) ?? global.get(word) ?? word)
  }
  for (const [program,code] of Object.entries(sources)) {
    const parts=called(split(code))
    for (const {name} of parts) if (name && name!=='main' && !global.has(name)) global.set(name,short(global.size,letters.toUpperCase()))
    const structs=parts.filter(p=>STRUCT.test(p.text)).map(p=>p.name)
    const types=new RegExp(`\\b(float|u?int|bool|[biu]?vec[234]|mat[234]x?[234]?|${structs.join('|')})(?:\\[\\d+\\])* (\\w+)`,'g')
    programs[program]=parts.map(part=>{
      const text=tight(rename(part,types))
      if (!stored.has(text)) stored.set(text,stored.size)
      return stored.get(text)
    })
  }
  return {functions:[...stored.keys()],programs}
}
