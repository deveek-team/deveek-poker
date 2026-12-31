import {createHash} from 'node:crypto'
import {readdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import type {Plugin} from 'vite'

function cachePriority(path: string) {
  if (
    path === '/index.html' ||
    path === '/app.webmanifest' ||
    path === '/fonts/QiuYeYuanTi-16-core.woff2' ||
    path === '/fonts/Jersey10.woff2' ||
    path.startsWith('/assets/')
  ) return 0
  if (path.startsWith('/art/') || path.startsWith('/fonts/')) return 1
  if (path.startsWith('/sounds/') && path.endsWith('.wav')) return 2
  if (path === '/sounds/table-music.mp3') return 3
  if (path === '/sounds/all-in-music-v2.mp3' || path.startsWith('/sounds/rank-music-v2-')) return 4
  return 5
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
        .filter(path=>
          !path.endsWith('.woff') &&
          !path.endsWith('.txt') &&
          path!=='/sw.js' &&
          path!=='/version.json' &&
          !path.endsWith('.map'),
        )
        .sort((a,b)=>cachePriority(a)-cachePriority(b)||a.localeCompare(b))

      // Inject preload hints for the dynamically imported main entry and core CJK font slice
      // BEFORE hashing index.html so the SW repair manifest matches the served HTML.
      const index=join(root,'index.html')
      let html=readFileSync(index,'utf8')
      if(!html.includes('data-build="dev"')) throw new Error('Missing build marker in index.html')
      const hints:string[]=[]
      const mainJs=files.find(p=>/^\/assets\/main-[^/]+\.js$/.test(p))
      const mainCss=files.find(p=>/^\/assets\/main-[^/]+\.css$/.test(p))
      if(mainJs) hints.push(`<link rel="modulepreload" crossorigin href="${mainJs}" />`)
      if(mainCss) hints.push(`<link rel="preload" href="${mainCss}" as="style" crossorigin />`)
      if(files.includes('/fonts/QiuYeYuanTi-16-core.woff2')){
        hints.push('<link rel="preload" href="/fonts/QiuYeYuanTi-16-core.woff2" as="font" type="font/woff2" crossorigin />')
      }
      if(hints.length && html.includes('</head>')){
        html=html.replace('  </head>',`    ${hints.join('\n    ')}\n  </head>`)
        writeFileSync(index,html)
      }

      const hash=createHash('sha256').update(source)
      const manifest:Record<string,string>={}
      for(const file of files){
        const content=readFileSync(join(root,file))
        hash.update(file).update(content)
        manifest[file]=createHash('sha256').update(content).digest('hex').slice(0,12)
      }
      const version=hash.digest('hex').slice(0,16)
      writeFileSync(index,html.replace('data-build="dev"',`data-build="${version}"`))
      writeFileSync(join(root,'version.json'),JSON.stringify({version}))
      writeFileSync(join(root,'sw.js'),
        'const VERSION='+JSON.stringify(version)+'\nconst FILES='+JSON.stringify(files)+'\nconst MANIFEST='+JSON.stringify(manifest)+'\n'+source)
    }
  }
}
