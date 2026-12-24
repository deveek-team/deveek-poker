export const tableThemes = [
  { track: 'table-music', name: '午夜牌桌' },
  { track: 'moonlight-music', name: '月光慢拍' },
  { track: 'neon-music', name: '霓虹街角' },
] as const

export type TableTheme = (typeof tableThemes)[number]['track']
export type TableMusic = 'all-in-music' | `rank-music-${number}`

export function tableTheme(saved?: string) {
  return tableThemes.find(({ track }) => track === saved)?.track ?? tableThemes[0].track
}
