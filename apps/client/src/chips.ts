// Reserve change before coloring up. A 2,000 buy-in can post either blind
// directly, while a single unit still covers odd splits and custom gifts.
function denomination(value: number, reserve: number, face: string, edge: string, spot = '#fff5d9') {
  const sprite = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 20" shape-rendering="crispEdges">
    <path fill="#0b101e" d="M8 0h16v1h4v2h2v2h2v10h-2v2h-3v2h-5v1H10v-1H5v-2H2v-2H0V5h2V3h2V1h4z"/>
    <path fill="${edge}" d="M1 7h30v7h-2v2h-3v1h-4v1H10v-1H6v-1H3v-2H1z"/>
    <path fill="${spot}" d="M4 9h4v7H6v-1H4zm10 3h4v6h-4zm10-3h4v6h-2v1h-2z"/>
    <path fill="${face}" d="M9 1h14v1h4v2h3v2h1v3h-2v2h-3v1h-4v2H10v-2H6v-1H3V9H1V6h1V4h3V2h4z"/>
    <path fill="${spot}" d="M14 1h4v3h-4zM4 4l4-2 3 2-4 2zm20-2 4 2-3 2-4-2zM1 7h5v2H1zm25 0h5v2h-5zM4 11l4-2 3 2-4 2zm20-2 4 2-4 2-3-2zM14 11h4v3h-4z"/>
    <path fill="#fff" opacity=".28" d="M9 1h14v1H9zM5 2h4v1H5zM2 4h3v1H2z"/>
    <path fill="#080d20" opacity=".32" d="M10 17h12v1H10zM22 15h4v2h-4zM26 13h3v2h-3z"/>
    <ellipse cx="16" cy="7.5" rx="9" ry="4" stroke="${spot}" fill="${edge}"/>
    <path fill="${spot}" d="M16 5l5 2.5-5 2.5-5-2.5z"/>
  </svg>`
  return { value, reserve, src: 'data:image/svg+xml,' + encodeURIComponent(sprite) }
}

const red = denomination(5, 0, '#ff524a', '#ad2033')
const gold = denomination(1_000, 1_500, '#ffca38', '#c46c11', '#fffad1')
const blue = denomination(5_000, 4_000, '#40caff', '#155ac8')

// Pixel squid token matching the exact 32x20 chip silhouette and palette depth.
const squidSprite = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 20" shape-rendering="crispEdges">
  <path fill="#0b101e" d="M8 0h16v1h4v2h2v2h2v10h-2v2h-3v2h-5v1H10v-1H5v-2H2v-2H0V5h2V3h2V1h4z"/>
  <path fill="#a31c56" d="M1 7h30v7h-2v2h-3v1h-4v1H10v-1H6v-1H3v-2H1z"/>
  <path fill="#8cfce8" d="M4 9h4v7H6v-1H4zm10 3h4v6h-4zm10-3h4v6h-2v1h-2z"/>
  <path fill="#ff5c96" d="M9 1h14v1h4v2h3v2h1v3h-2v2h-3v1h-4v2H10v-2H6v-1H3V9H1V6h1V4h3V2h4z"/>
  <path fill="#8cfce8" d="M14 1h4v3h-4zM4 4l4-2 3 2-4 2zm20-2 4 2-3 2-4-2zM1 7h5v2H1zm25 0h5v2h-5zM4 11l4-2 3 2-4 2zm20-2 4 2-4 2-3-2zM14 11h4v3h-4z"/>
  <path fill="#fff" opacity=".28" d="M9 1h14v1H9zM5 2h4v1H5zM2 4h3v1H2z"/>
  <path fill="#080d20" opacity=".32" d="M10 17h12v1H10zM22 15h4v2h-4zM26 13h3v2h-3z"/>
  <ellipse cx="16" cy="7.5" rx="9" ry="4" stroke="#8cfce8" fill="#6b1240"/>
  <path fill="#fff3fb" d="M14 4h4v1h2v3h-2v1h-4V8h-2V5h2z"/>
  <path fill="#fff3fb" d="M12 9h1v1h-1zm2 0h1v2h-1zm3 0h1v2h-1zm2 0h1v1h-1z"/>
  <rect x="14" y="6" width="1" height="1" fill="#181224"/>
  <rect x="17" y="6" width="1" height="1" fill="#181224"/>
</svg>`
export const squidChipIcon = 'data:image/svg+xml,' + encodeURIComponent(squidSprite)
export const chipIcons = { red: red.src, gold: gold.src, blue: blue.src, squid: squidChipIcon }

const bank = [
  denomination(1, 0, '#fff4da', '#aab9ca', '#384964'),
  red,
  denomination(25, 5, '#36db89', '#087855'),
  denomination(100, 75, '#425573', '#141a2c', '#d7edff'),
  denomination(500, 375, '#c189ff', '#723cbd'),
  gold,
  blue,
  denomination(25_000, 20_000, '#ff84c8', '#b11e70'),
  denomination(100_000, 75_000, '#ff893e', '#ad3615'),
]
// Rebuys have no table-wide cap. Extend the bank for long-running games
// so even a very large balance takes logarithmically many chips.
for (let value = 500_000; Number.isSafeInteger(value); value *= 5) {
  bank.push(denomination(value, value / 2, '#82ffef', '#13698a', '#ffdb61'))
}
bank.reverse()

export function splitChips(amount: number) {
  const groups = []
  for (const chip of bank) {
    if (!amount) break
    const count = Math.floor((amount - chip.reserve) / chip.value)
    if (count > 0) {
      groups.push({ ...chip, count })
      amount -= count * chip.value
    }
  }
  return groups
}

export function chipPieces(amount: number) {
  return splitChips(amount).flatMap(chip => Array.from({ length: chip.count }, () => chip))
}
