export const tableTheme = 'table-music' as const

export const musicPacks = [
  { id: 'v2', name: '新版配乐' },
  { id: 'classic', name: '经典旧版' },
] as const

export type MusicPack = (typeof musicPacks)[number]['id']
export type TableMusic = 'all-in-music' | `rank-music-${number}`

export function musicPack(saved?: string): MusicPack {
  return musicPacks.find(({ id }) => id === saved)?.id ?? musicPacks[0].id
}

export function musicTrackSrc(name: typeof tableTheme | TableMusic, pack: MusicPack) {
  if (name === tableTheme) return `/sounds/${tableTheme}.wav`
  if (name === 'all-in-music') {
    return pack === 'v2' ? '/sounds/all-in-music-v2.wav' : '/sounds/all-in-music.wav'
  }
  const rank = name.slice('rank-music-'.length)
  return pack === 'v2' ? `/sounds/rank-music-v2-${rank}.mp3` : `/sounds/rank-music-${rank}.mp3`
}
