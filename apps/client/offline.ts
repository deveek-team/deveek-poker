import {createHash} from 'node:crypto'
import {readdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import type {Plugin} from 'vite'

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
        .sort()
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
