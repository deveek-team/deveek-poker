import { Activity, LogOut, WifiOff } from 'lucide-react'
import { EMPTY_ROOM_MINUTES } from '@deveek/protocol'
import { Modal } from './common'
import type { Network } from './network'
import type { ChallengeDebugApi } from './useChallenge'
export { ServerForm, Settings, SettingsTools, type PreferenceProps, type Preferences } from './Settings'
export { Rules } from './Rules'
export function Leave({ close, leave, away, practice, challenge }: {
  close: () => void; leave: () => void; away: boolean; practice: boolean; challenge?: boolean
}) {
  return (
    <Modal title={away ? '暂时离开座位？' : challenge ? '暂存并返回大厅？' : '离开房间？'} close={close} small>
      <p>{away ? '本手将自动过牌或弃牌。保留座位和剩余筹码，回座后从下一手开始。'
        : challenge ? '本关牌桌将被中止，但你的通关进度、小丑队列、秘技与黑金币已自动存档，随时可从「肉鸽爬塔」继续。'
        : practice ? '离开后本次练习将结束。'
        : '离开会释放座位。有空位时可带原筹码重返房间。空房保留 ' + EMPTY_ROOM_MINUTES + ' 分钟。'}</p>
      <div className="pair">
        <button className="block" onClick={close}>
          留下
        </button>
        <button className="block red" onClick={leave}>
          {!away && <LogOut />}
          {away ? '确认暂离' : '离开'}
        </button>
      </div>
    </Modal>
  )
}

export function Diagnostics({ net, challengeDebug }: { net: Network; challengeDebug?: ChallengeDebugApi }) {
  const { view: v, send, drop } = net
  const chRun = challengeDebug?.getRun()
  return (
    <details className="debug">
      <summary>
        <Activity /> DEBUG
      </summary>
      <pre>
        {JSON.stringify(
          {
            status: net.status,
            room: v?.code,
            seat: v?.me,
            turn: v?.turn,
            phase: v?.phase,
            actor: v?.actor,
            choices: v?.choices,
            ...(chRun
              ? {
                  challenge: {
                    asc: chRun.ascension,
                    stage: `${chRun.act}-${chRun.stage}`,
                    phase: chRun.phase,
                    lives: chRun.lives,
                    gold: chRun.gold,
                    relics: chRun.relics,
                    deck: chRun.deck.length,
                  },
                }
              : {}),
          },
          null,
          2,
        )}
      </pre>
      {v && (
        <>
          <button onClick={() => send({ op: 'sync' })}>同步快照</button>
          {v.code&&<button onClick={drop}>
            <WifiOff />
            模拟断线
          </button>}
        </>
      )}
      {challengeDebug && (
        <>
          <button onClick={() => challengeDebug.unlockAllAscensions()}>解锁1-5阶</button>
          <button onClick={() => challengeDebug.setGold((chRun?.gold ?? 0) + 500)}>挑战+500金</button>
          <button onClick={() => challengeDebug.openShop()}>跳午夜黑市</button>
          <button onClick={() => challengeDebug.jumpStage(3, 3, 'map')}>跳终局Boss(3-3)</button>
          <button onClick={() => challengeDebug.addRandomRelic()}>随机+1秘技</button>
          <button onClick={() => challengeDebug.injectTestBlankJoker()}>注入白板小丑</button>
          <button onClick={() => challengeDebug.addWilds(2)}>塞2张鬼牌</button>
          <button onClick={() => challengeDebug.fillItems()}>补满道具</button>
          <button onClick={() => challengeDebug.gildHoleCards()}>镀金手牌</button>
          <button onClick={() => challengeDebug.grantTableChips(1500)}>牌桌+1500筹码</button>
          <button onClick={() => challengeDebug.injectTestEffectLog()}>注入测试日志</button>
        </>
      )}
    </details>
  )
}
