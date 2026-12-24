import {createHash} from 'node:crypto'
import {readdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import type {Plugin} from 'vite'

function cachePriority(path: string) {
  if (path === '/index.html' || path === '/app.webmanifest' || path.startsWith('/assets/')) return 0
  if (path.startsWith('/art/') || (path.startsWith('/sounds/') && path.endsWith('.wav'))) return 1
  if (path === '/sounds/table-music.mp3') return 2
  if (path === '/sounds/all-in-music-v2.mp3' || path.startsWith('/sounds/rank-music-v2-')) return 3
  return 4
}

export function offline():Plugin{
  return {
    name:'deveek-offline',
    apply:'build',
    writeBundle(output){
      const root=output.dir!
      const source=readFileSync(new URL('./service-worker.js',import.meta.url),'utf8')
      const files=readdirSync(root,{recursive:true,withFileTypes:true})
        .filter(entry=>entry.isFile())
        .map(entry=>join(entry.parentPath,entry.name).slice(root.length).replaceAll('\\','/'))
        .filter(path=>!path.endsWith('.woff')&&path!=='/sw.js'&&path!=='/version.json'&&!path.endsWith('.map'))
        .sort((a,b)=>cachePriority(a)-cachePriority(b)||a.localeCompare(b))
      const hash=createHash('sha256').update(source)
      const manifest:Record<string,string>={}
      for(const file of files){
        const content=readFileSync(join(root,file))
        hash.update(file).update(content)
        manifest[file]=createHash('sha256').update(content).digest('hex').slice(0,12)
      }
      const version=hash.digest('hex').slice(0,16)
      const index=join(root,'index.html')
      const html=readFileSync(index,'utf8')
      if(!html.includes('data-build="dev"')) throw new Error('Missing build marker in index.html')
      writeFileSync(index,html.replace('data-build="dev"',`data-build="${version}"`))
      writeFileSync(join(root,'version.json'),JSON.stringify({version}))
      writeFileSync(join(root,'sw.js'),
        'const VERSION='+JSON.stringify(version)+'\nconst FILES='+JSON.stringify(files)+'\nconst MANIFEST='+JSON.stringify(manifest)+'\n'+source)
    }
  }
}
