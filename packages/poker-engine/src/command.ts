import { usernameKey, type Command } from '@deveek/protocol'
import { practiceBotOrder, type BotProfile } from './bot-styles'
import { ensure, type Player, type Table } from './index'

export {
  BOT_PROFILES,
  BOT_STYLES,
  botProfileByJoker,
  botProfileByName,
  practiceBotOrder,
} from './bot-styles'

export function execute(
  t: Table,
  p: Player,
  owner: number,
  deadline: number,
  cmd: Exclude<Command, { op: 'rebuy' | 'reviewRebuy' }>,
  botProfiles?: readonly BotProfile[],
) {
  if (cmd.op === 'sync') return
  if (cmd.op === 'throwItem') {
    t.throwItem(p, cmd.to, cmd.item)
    return
  }
  if (cmd.op === 'emote') {
    t.sendEmote(p, cmd.emote)
    return
  }
  if (cmd.op === 'chat') {
    t.sendChat(p, cmd.text)
    return
  }
  if (cmd.op === 'sitOut') {
    t.sitOut(p, cmd.away)
    return
  }
  if (cmd.op === 'showHand') {
    ensure(cmd.hand === t.hand, '牌局已更新')
    t.showHand(p)
    return
  }
  if (cmd.op === 'settleAfterHand') {
    ensure(owner === p.seat && p.online && !p.left && t.players.includes(p), '仅房主可以操作')
    ensure(cmd.hand === t.hand && t.phase !== 'waiting' && t.phase !== 'draft', '牌局已更新')
    t.settleAfterHand = cmd.enabled
    return
  }
  if (cmd.op === 'peekBoard') {
    ensure(cmd.hand === t.hand, '牌局已更新')
    t.peekBoard(p, cmd.slot)
    return
  }
  if (cmd.op === 'requestPeek') {
    ensure(cmd.hand === t.hand, '牌局已更新')
    t.requestPeek(p, cmd.to)
    return
  }
  if (cmd.op === 'respondPeek') {
    t.respondPeek(p, cmd.id, cmd.decision)
    return
  }
  if (cmd.op === 'revokePeekAlways') {
    t.revokePeekAlways(p, cmd.viewerId)
    return
  }
  if (cmd.op === 'sideBet') {
    ensure(cmd.hand === t.hand, '牌局已更新')
    t.placeSideBet(p, cmd.target, cmd.amount)
    return
  }
  if (cmd.op === 'move' || cmd.op === 'skill' || cmd.op === 'selectJoker') {
    ensure(cmd.turn === t.turn && (cmd.op === 'selectJoker' || cmd.hand === t.hand), '牌局已更新')
    ensure(Date.now() <= deadline, '行动已超时')
    if (cmd.op === 'move') {
      if (cmd.maxTo !== undefined) {
        ensure(t.current === p && t.choices().maxTo === cmd.maxTo, '筹码已变动，请重新确认')
      }
      t.move(p.seat, cmd.move)
    }
    else if (cmd.op === 'skill') t.activateSkill(p, cmd.choice, cmd.jokerId)
    else t.selectJoker(p, cmd.joker)
    return
  }
  if (cmd.op === 'giftChips') {
    ensure(cmd.turn === t.turn, '牌局已更新')
    return { recipient: t.giftChips(p, cmd.to, cmd.amount), amount: cmd.amount }
  }
  ensure(t.idle, '请等到本手结束')
  ensure(owner === p.seat, '仅房主可以操作')
  switch (cmd.op) {
    case 'start':
      ensure(!p.away, '请先回到座位')
      ensure(t.phase === 'waiting' || !t.rules.nextHandSeconds, '下一手将自动开始')
      t.start()
      break
    case 'setNextHandSeconds':
      ensure(t.phase === 'waiting', '请返回房间设置')
      t.rules = { ...t.rules, nextHandSeconds: cmd.seconds }
      break
    case 'setSevenTwoBounty':
      ensure(t.phase === 'waiting', '请返回房间设置')
      t.rules = { ...t.rules, sevenTwoBounty: cmd.bounty }
      break
    case 'setSquidGame':
      ensure(t.phase === 'waiting', '请返回房间设置')
      t.setSquidGame(cmd.enabled)
      break
    case 'setWildEvents':
      ensure(t.phase === 'waiting', '请返回房间设置')
      t.rules = { ...t.rules, wildEvents: cmd.enabled }
      break
    case 'lobby':
      t.lobby()
      break
    case 'addBot': {
      ensure(t.phase === 'waiting', '请返回房间准备')
      const order = botProfiles ?? practiceBotOrder()
      const takenNow = (name: string, joker: string) =>
        t.players.some((q) => usernameKey(q.name) === usernameKey(name) || q.joker === joker)
      const takenEver = (name: string, joker: string) =>
        takenNow(name, joker) ||
        t.eliminatedPlayers.some((q) => usernameKey(q.name) === usernameKey(name) || q.joker === joker)
      const profile =
        order.find(({ name, joker }) => !takenEver(name, joker)) ??
        order.find(({ name, joker }) => !takenNow(name, joker)) ??
        order.find(({ name }) => !t.players.some((q) => usernameKey(q.name) === usernameKey(name)))
      ensure(profile, '房间已满')
      t.add({ name: profile.name, joker: profile.joker }, true)
      break
    }
    case 'removeBot': {
      const bot = t.players.find((q) => q.seat === cmd.seat)
      ensure(t.phase === 'waiting' && bot?.bot, '无效座位')
      t.leave(bot)
    }
  }
}
