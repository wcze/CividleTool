// Local-only reader shared by the planner and stock forecast.
export async function readCivFile(file) {
  if (!file || !file.size) throw Error('empty')
  const max = 48 * 1024 * 1024
  if (file.size > max) throw Error('large')
  const utf = new TextDecoder('utf-8', { fatal: true })
  const json = (buf) => {
    let value
    try {
      value = JSON.parse(utf.decode(buf).trim())
    } catch {
      return null
    }
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null
  }
  async function expand(data, format) {
    let reader,
      len = 0
    const blocks = []
    try {
      reader = new Blob([data]).stream().pipeThrough(new DecompressionStream(format)).getReader()
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        len += value.length
        if (len > max) {
          await reader.cancel()
          return 'oversize'
        }
        blocks.push(value)
      }
    } catch {
      return null
    }
    let joined = new Uint8Array(len),
      pos = 0
    for (const b of blocks) {
      joined.set(b, pos)
      pos += b.length
    }
    return json(joined)
  }
  let raw = new Uint8Array(await file.arrayBuffer())
  for (let pass = 0; pass < 2; pass++) {
    const plain = json(raw)
    if (plain) return plain
    if (raw[0] === 80 && raw[1] === 75 && raw[2] === 3 && raw[3] === 4) throw Error('zip')
    const formats = ['deflate-raw', 'deflate', 'gzip']
    if (typeof DecompressionStream === 'undefined') throw Error('browser')
    for (const format of formats) {
      let result = await expand(raw, format)
      if (result === 'oversize') throw Error('large')
      if (result) return result
    }
    if (pass === 0) {
      try {
        const str = utf
          .decode(raw)
          .trim()
          .replace(/^data:[^,]+,/, '')
          .replace(/\s+/g, '')
        if (!/^[A-Za-z0-9+/=_-]+$/.test(str)) break
        raw = Uint8Array.from(atob(str.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
      } catch {
        break
      }
    }
  }
  throw Error('read')
}
