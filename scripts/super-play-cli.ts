/**
 * Stateful interactive CLI for playtesting Super Mode v2 (2-8 player PvP with bots).
 * Usage:
 *   pnpm exec tsx scripts/super-play-cli.ts --file .local/playtest/s1.json new --seats 4 --joker scarlet --seed 42
 *   pnpm exec tsx scripts/super-play-cli.ts --file .local/playtest/s1.json state
 *   pnpm exec tsx scripts/super-play-cli.ts --file .local/playtest/s1.json skill [choice]
 *   pnpm exec tsx scripts/super-play-cli.ts --file .local/playtest/s1.json move fold|check|call|raise [to] [joker|show=N|hook=S]
 *   pnpm exec tsx scripts/super-play-cli.ts --file .local/playtest/s1.json next
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { Table } from '@deveek/poker-engine'
import { playBot } from '@deveek/poker-engine/bots'
import { botProfileByJoker } from '../packages/poker-engine/src/bot-styles'
import {
  DEFAULT_RULES,
  JOKER_SKILLS,
  SKILL_JOKERS,
  SUPER_TABLE_EVENTS,
  jokerOf,
  type Move,
  type SkillJoker,
  type SuperTableEventId,
} from '@deveek/protocol'
import { pack } from '../tests/oracle'

interface SessionLog {
  seats: number
  heroJoker: SkillJoker
  botJokers: SkillJoker[]
  seed: number
  wildEvents: boolean
  forcedEvents: Record<number, SuperTableEventId>
  commands: string[][]
}

function rng(initial: number) {
  let state = initial >>> 0
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return state / 2 ** 32
  }
}

function shuffledDeck(random: () => number) {
  const deck = pack.slice()
  for (let i = deck.length - 1; i; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[deck[i], deck[j]] = [deck[j], deck[i]]
  }
  return deck
}

function advanceBots(t: Table, seed: number) {
  let guard = 0
  while (t.current && t.current.bot) {
    if (++guard > 200) throw new Error('Bot action loop exceeded 200 steps')
    const r = rng(seed + t.hand * 91813 + t.turn * 7919)
    Math.random = r
    playBot(t, Uint32Array.from([r(), r()], (v) => v * 2 ** 32))
  }
}

function dealNext(t: Table, session: SessionLog) {
  const handIdx = t.hand + 1
  if (session.forcedEvents[handIdx]) t.setForcedSuperEvent(session.forcedEvents[handIdx])
  const r = rng(session.seed + handIdx * 74231)
  Math.random = rng(session.seed + handIdx * 47237)
  t.start(shuffledDeck(r))
  advanceBots(t, session.seed)
}

function replay(session: SessionLog): Table {
  const t = new Table({
    ...DEFAULT_RULES,
    limit: session.seats,
    stack: 2000,
    mode: 'skills',
    wildEvents: session.wildEvents,
  })
  const hero = t.add({ name: '玩家', joker: session.heroJoker }, false)
  hero.joker = session.heroJoker
  for (const j of session.botJokers) {
    const prof = botProfileByJoker(j)!
    t.add({ name: prof.name, joker: prof.joker }, true)
  }
  dealNext(t, session)

  for (const args of session.commands) {
    const cmd = args[0]
    if (cmd === 'next') {
      if (hero.chips === 0) t.rebuy(hero)
      dealNext(t, session)
    } else if (cmd === 'skill') {
      t.activateSkill(hero, args[1])
      advanceBots(t, session.seed)
    } else if (cmd === 'move') {
      const type = args[1] as Move['type']
      let move: Move
      if (type === 'fold') move = { type: 'fold' }
      else if (type === 'check') move = { type: 'check', ...(args.includes('joker') ? { joker: true } : {}) }
      else if (type === 'call') {
        const showArg = args.find((a) => a.startsWith('show='))
        move = { type: 'call', ...(showArg ? { show: Number(showArg.slice(5)) } : {}) }
      } else {
        const to = Number(args[2])
        const showArg = args.find((a) => a.startsWith('show='))
        const hookArg = args.find((a) => a.startsWith('hook='))
        move = {
          type: 'raise',
          to,
          ...(showArg ? { show: Number(showArg.slice(5)) } : {}),
          ...(args.includes('joker') || hookArg ? { joker: true } : {}),
          ...(hookArg ? { hookSeat: Number(hookArg.slice(5)) } : {}),
        }
      }
      t.move(hero.seat, move)
      advanceBots(t, session.seed)
    }
  }
  return t
}

function printState(t: Table, session: SessionLog) {
  const v = t.view(0)
  const me = v.players.find((p) => p.seat === 0)!
  const sk = JOKER_SKILLS[session.heroJoker]
  console.log(
    `=== 第 ${v.hand} 手 | ${v.phase} | 底池 ${v.amount} | 本轮注 ${v.bet} | 我的小丑: ${jokerOf(session.heroJoker).name} (${sk.name}/${sk.tag}/CD${sk.cooldown}) ===`,
  )
  console.log(`技能说明: ${sk.text}`)
  if (v.superState) console.log('超级状态:', JSON.stringify(v.superState))
  console.log(`公牌 (${v.board.length}): ${v.board.join(' ') || '(无)'}`)
  console.log(
    `我的手牌 (${me.cards.length}): ${me.cards.join(' ')} | 筹码: ${me.chips} | 已投: ${me.invested} | CD: ${me.jokerWait ?? 0} | 当前牌型: ${me.status === 'folded' ? '(已弃牌)' : (me.rank ?? '高牌')}`,
  )
  console.log('座位:')
  for (const p of v.players) {
    const pSk = p.joker !== 'classic' ? JOKER_SKILLS[p.joker as SkillJoker] : undefined
    console.log(
      `  [seat ${p.seat}] ${p.name}(${pSk?.name ?? '无'}) chips=${p.chips} bet=${p.bet} status=${p.status} cards=${p.cards.join(',') || '暗'} last=${p.last || '-'}`,
    )
  }
  if (v.skillPending) console.log('待选技能:', JSON.stringify(v.skillPending))
  else if (v.skill) console.log('可发动技能:', JSON.stringify(v.skill))
  if (v.choices) {
    console.log(
      `可行动作: call=${v.choices.call} minTo=${v.choices.minTo} maxTo=${v.choices.maxTo} canRaise=${v.choices.canRaise}` +
        (v.noCall ? ' [禁平跟]' : '') +
        (v.mustBet ? ' [禁过牌]' : '') +
        (v.streetFrozen ? ' [禁加注]' : '') +
        (v.showOnCall ? ' [跟注须亮牌]' : '') +
        (v.superState?.hooked ? ' [被套牢不可弃牌]' : ''),
    )
  }
  if (v.phase === 'result') {
    console.log('结算底池:', JSON.stringify(v.pots))
  }
  const handLogs = (v.effectLog ?? []).filter((e) => e.hand === v.hand)
  if (handLogs.length) {
    console.log('本手触发日志:')
    for (const e of handLogs) {
      console.log(`  [${e.phase}] ${e.title}${e.actor ? `(${e.actor})` : ''}: ${e.detail}${e.private ? ' [仅自己可见]' : ''}`)
    }
  }
}

const rawArgs = process.argv.slice(2)
let file = '.local/playtest/super.json'
const rest: string[] = []
for (let i = 0; i < rawArgs.length; i++) {
  if (rawArgs[i] === '--file') file = rawArgs[++i]
  else rest.push(rawArgs[i])
}

const op = rest[0]
if (op === 'new') {
  let seats = 4
  let heroJoker: SkillJoker = 'scarlet'
  let seed = 101
  let wildEvents = true
  let botJokers: SkillJoker[] = []
  const forcedEvents: Record<number, SuperTableEventId> = {}
  for (let i = 1; i < rest.length; i++) {
    if (rest[i] === '--seats') seats = Number(rest[++i])
    else if (rest[i] === '--joker') heroJoker = rest[++i] as SkillJoker
    else if (rest[i] === '--bots') botJokers = rest[++i].split(',') as SkillJoker[]
    else if (rest[i] === '--seed') seed = Number(rest[++i])
    else if (rest[i] === '--no-events') wildEvents = false
    else if (rest[i] === '--event') {
      const [h, ev] = rest[++i].split(':')
      if (SUPER_TABLE_EVENTS.some((e) => e.id === ev)) forcedEvents[Number(h)] = ev as SuperTableEventId
    }
  }
  if (!botJokers.length) {
    const r = rng(seed * 31 + seats)
    const pool = SKILL_JOKERS.filter((id) => id !== heroJoker)
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1))
      ;[pool[i], pool[j]] = [pool[j], pool[i]]
    }
    botJokers = pool.slice(0, seats - 1)
  }
  const session: SessionLog = { seats, heroJoker, botJokers, seed, wildEvents, forcedEvents, commands: [] }
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, JSON.stringify(session, null, 2))
  const t = replay(session)
  printState(t, session)
} else {
  if (!existsSync(file)) throw new Error('Session file not found: ' + file)
  const session = JSON.parse(readFileSync(file, 'utf8')) as SessionLog
  if (op && op !== 'state') {
    session.commands.push(rest)
    const t = replay(session)
    writeFileSync(file, JSON.stringify(session, null, 2))
    printState(t, session)
  } else {
    const t = replay(session)
    printState(t, session)
  }
}
