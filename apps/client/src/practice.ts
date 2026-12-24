import { Table, RuleError } from '@deveek/poker-engine'
import { execute, practiceBotOrder } from '@deveek/poker-engine/command'
import { BOT_THINK_MS, playBot } from '@deveek/poker-engine/bots'
import { landscape } from './orientation'
import { DEFAULT_RULES, RulesSchema, type Command, type Profile, type RebuyRequest, type Snapshot } from '@deveek/protocol'

// Local practice owns only this session. The network transport never receives these commands.
export function openPractice(profile:Profile,seats:number,publish:(s:Snapshot)=>void,notice:(text:string)=>void){
  const table=new Table(RulesSchema.parse({...DEFAULT_RULES,limit:seats,stack:2000}))
  const me=table.add(profile)
  const botProfiles=practiceBotOrder()
  let rebuy:RebuyRequest|undefined
  let scheduled=-1
  let deadline=0
  let pending=0
  let timer:number|undefined
  let closed=false
  let paused=document.hidden || !landscape.matches
  function schedule(){
    if((!table.current&&!table.nextHandDelayMs)||paused||closed)return
    deadline=Date.now()+pending
    timer=window.setTimeout(()=>{
      const p=table.current
      if(closed)return
      if(table.nextHandDelayMs)table.start()
      else if(p?.bot)playBot(table)
      else if(p)table.timeout()
      update()
    },pending)
  }
  function update(){
    if(closed)return
    if(table.idle && rebuy?.status==='approved'){
      table.rebuy(me)
      rebuy={...rebuy,status:'credited'}
    }
    const nextHand=table.nextHandDelayMs
    const turn=table.idle&&!nextHand?-1:table.turn
    if(scheduled!==turn){
      clearTimeout(timer)
      scheduled=turn
      deadline=0
      pending=nextHand||table.revealDelayMs+(table.current?.bot?BOT_THINK_MS:table.rules.seconds*1000)
      schedule()
    }
    publish({...table.view(me.seat),code:'',host:me.seat,rebuy,deadline,now:Date.now()})
  }
  function visibility(){
    const hidden=document.hidden || !landscape.matches
    if(paused===hidden)return
    paused=hidden
    clearTimeout(timer)
    if(paused)pending=Math.max(0,deadline-Date.now())
    else {schedule();update()}
  }
  function send(cmd:Command){
    if(closed)return
    try{
      if(cmd.op==='rebuy'){
        if(rebuy?.status==='approved')return
        rebuy={id:(rebuy?.id??0)+1,playerId:me.id,status:'approved'}
      }else if(cmd.op!=='reviewRebuy')execute(table,me,me.seat,deadline,cmd,botProfiles)
    }
    catch(e){
      if(!(e instanceof RuleError))throw e
      notice(e.message)
    }
    update()
  }
  for(let i=1;i<table.rules.limit;i++)execute(table,me,me.seat,0,{op:'addBot'},botProfiles)
  table.start()
  update()
  document.addEventListener('visibilitychange',visibility)
  landscape.addEventListener('change',visibility)
  return {send,close(){
    closed=true
    clearTimeout(timer)
    document.removeEventListener('visibilitychange',visibility)
    landscape.removeEventListener('change',visibility)
  }}
}
