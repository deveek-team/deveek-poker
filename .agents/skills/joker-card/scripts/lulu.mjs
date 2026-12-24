// Only the original 300 × 299 Lulu animation uses this palette and framing.
export function isolateLulu(pixels) {
  const portrait = Buffer.alloc(192 * 184 * 4)
  const read = (x, y) => pixels.readUIntBE(4 * (y * 192 + x), 3)
  for (let y = 0; y < 184; y++) {
    const row = Array.from({ length: 192 }, (_, x) => read(x, y))
    const warm = row.map((c) => (c >> 16) - (c & 255) > 11)
    const left = y > 160 ? row.findIndex((c) => c >> 16 > 105) : warm.indexOf(true)
    const right = warm.lastIndexOf(true)
    if (left === -1) continue
    for (let x = left; x <= right; x++) {
      const c = row[x]
      if (y < 66 && !warm[x] && (c & 255) > 180) continue
      if (y < 64 && !warm[x] && !(warm[x - 1] && warm[x + 1])) continue
      if ((c & 255) > (c >> 16) + 42 && (x <= left + 1 || x >= right - 1 || y < 65 || y > 132)) continue
      if (y > 120 && x < 27) continue
      portrait.writeUInt32BE(c * 256 + 255, 4 * (y * 192 + x))
    }
  }
  return portrait
}
