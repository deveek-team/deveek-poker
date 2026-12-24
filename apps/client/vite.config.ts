import {defineConfig} from 'vite'
import react from '@vitejs/plugin-react'
import {offline} from './offline.ts'
import releases from './changelog.json' with { type: 'json' }
import client from './package.json' with { type: 'json' }

function checkChangelog() {
  const { version } = client
  if (releases[0]?.version !== version) throw new Error(`请在 changelog.json 首条填写 v${version} 的更新日志`)
  for (const [i, entry] of releases.entries()) {
    if (!/^\d+\.\d+\.\d+$/.test(entry.version) ||
        (i && entry.version.localeCompare(releases[i - 1].version, 'en', { numeric: true }) >= 0)) {
      throw new Error('changelog.json 的版本号须按从新到旧排列且不重复')
    }
    if (!entry.changes.length || entry.changes.some((line) => !line.trim())) {
      throw new Error(`v${entry.version} 的更新内容不能为空`)
    }
  }
}

const target=process.env.POKER_PROXY||'http://127.0.0.1:2567'
export default defineConfig({
  plugins:[react(),offline(),{name:'check-changelog',apply:'build',buildStart:checkChangelog}],
  server:{port:5173,strictPort:true,proxy:{
    '/matchmake':{target},
    '/health':{target},
    '/leaderboard':{target},
    '/identity':{target},
    '^/[a-zA-Z0-9_-]+/[0-9]{6}(\\?|$)':{target,ws:true},
  }},
  build:{target:'es2022'}
})
