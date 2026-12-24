import { Table, RuleError } from '@deveek/poker-engine'
import { execute, practiceBotOrder } from '@deveek/poker-engine/command'
import { BOT_THINK_MS, playBot } from '@deveek/poker-engine/bots'
import type { GtoPosition } from '@deveek/poker-engine/gto'
import { landscape } from './orientation'
import { DEFAULT_RULES, RulesSchema, type Command, type Profile, type RebuyRequest, type Snapshot } from '@deveek/protocol'

// Local practice owns only this session. The network transport never receives these commands.
export function openPractice(profile:Profile,seats:number,publish:(s:Snapshot)=>void,notice:(text:string)=>void){
  const table=new Table(RulesSchema.parse({...DEFAULT_RULES,limit:seats,stack:2000}))
  const me=table.add(profile)
  const botProfiles=practiceBotOrder()
  let rebuy:RebuyRequest|undefined
  let scheduled=-1
  let resultTurn=-1
  let settleAt=0
  let settlePending=0
  let deadline=0
  let pending=0
  let timer:number|undefined
  let closed=false
  let coachPaused=false
  const shouldPause=()=>document.hidden || !landscape.matches || coachPaused
  let paused=shouldPause()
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
    if(table.phase==='result'){
      if(resultTurn!==table.turn){
        resultTurn=table.turn
        settlePending=table.settleDelayMs
        settleAt=paused?0:Date.now()+settlePending
      }
    }else{
      resultTurn=-1
      settlePending=0
      settleAt=0
    }
    const remainingSettle=paused?settlePending:Math.max(0,settleAt-Date.now())
    const nextHand=table.nextHandDelay(table.settleDelayMs-remainingSettle)
    const turn=table.idle&&!nextHand?-1:table.turn
    if(scheduled!==turn){
      clearTimeout(timer)
      scheduled=turn
      deadline=0
      pending=nextHand||table.revealDelayMs+(table.current?.bot?BOT_THINK_MS:table.rules.seconds*1000)
      schedule()
    }
    publish({...table.view(me.seat),code:'',host:me.seat,rebuy,deadline:paused?0:deadline,now:Date.now()})
  }
  function syncPause(){
    if(closed)return
    const hidden=shouldPause()
    if(paused===hidden)return
    paused=hidden
    clearTimeout(timer)
    if(paused){
      if(settleAt>0)settlePending=Math.max(0,settleAt-Date.now())
      settleAt=0
      if(deadline>0)pending=Math.max(0,deadline-Date.now())
      deadline=0
      update()
    }else{
      if(resultTurn===table.turn&&settlePending>0)settleAt=Date.now()+settlePending
      schedule()
      update()
    }
  }
  function setCoachPaused(next:boolean){
    if(closed||coachPaused===next)return
    coachPaused=next
    syncPause()
  }
  function gtoPosition():GtoPosition|undefined{
    if(closed||table.idle||table.current!==me||me.cards.length!==2)return undefined
    return table.gtoPosition()
  }
  function send(cmd:Command){
    if(closed)return
    const wasCoachPaused=coachPaused
    const activeDeadline=paused?Date.now()+Math.max(pending,1):deadline
    if(wasCoachPaused){
      coachPaused=false
      paused=shouldPause()
    }
    try{
      if(cmd.op==='rebuy'){
        if(rebuy?.status==='approved')return
        rebuy={id:(rebuy?.id??0)+1,playerId:me.id,status:'approved'}
      }else if(cmd.op!=='reviewRebuy')execute(table,me,me.seat,activeDeadline,cmd,botProfiles)
    }
    catch(e){
      if(!(e instanceof RuleError))throw e
      notice(e.message)
    }
    if(wasCoachPaused&&!paused&&scheduled===table.turn)schedule()
    update()
  }
  for(let i=1;i<table.rules.limit;i++)execute(table,me,me.seat,0,{op:'addBot'},botProfiles)
  table.start()
  update()
  document.addEventListener('visibilitychange',syncPause)
  landscape.addEventListener('change',syncPause)
  return {send,gtoPosition,setCoachPaused,close(){
    closed=true
    clearTimeout(timer)
    document.removeEventListener('visibilitychange',syncPause)
    landscape.removeEventListener('change',syncPause)
  }}
}
