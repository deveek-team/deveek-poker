import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { Check, LogOut, DoorOpen, Gamepad2, Pencil, Plus, Minus, ArrowRight, Swords, Trophy, Undo2, RefreshCw, Wrench } from 'lucide-react'
import { gsap } from 'gsap'
import { DEFAULT_RULES, MAX_SEATS, NEXT_HAND_SECONDS, SEVEN_TWO_BOUNTIES, ProfileSchema, type Rules, type Profile, type SevenTwoBounty } from '@deveek/protocol'
import { Avatar, Face, Modal, Picker, Suit, fmt } from './common'
import { recentRoom, type Network } from './network'
import { chipIcons } from './chips'
import releases from '../changelog.json'
import type { WebUpdates } from './updates'
import { tipEvents } from './Tooltip'
import { buildConceptTip } from './tooltip-builders'

export type HomePage = 'create' | 'join' | 'profile'
type Open = (page: HomePage | 'practice' | 'challenge' | 'leaderboard') => void
export function Fan({ id, motion, edit }: { id: Profile['joker']; motion: boolean; edit?: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!motion) return
    const ctx = gsap.context(() => {
      gsap.from('.leaf', { rotation: 0, duration: 0.75, y: 34, ease: 'back.out(1.6)', stagger: 0.045 })
      gsap.from('.wordmark', { scale: 0.85, ease: 'elastic.out(1,.5)', duration: 1, delay: 0.15 })
    }, ref)
    return () => ctx.revert()
  }, [motion])
  return (
    <div className="emblem" ref={ref}>
      <div className="fan">
        {['Ac', 'Ad', 'As', 'Ah'].map((card, i) => (
          <div className={'leaf leaf' + i} key={card}>
            <Face card={card} />
          </div>
        ))}
        {edit ? <button className="leaf main-joker" aria-label="选择小丑" onClick={edit}>
          <Avatar id={id} />
        </button> : <div className="leaf main-joker"><Avatar id={id} /></div>}
      </div>
      {[
        [10, 34, 26],
        [18, 13, 14],
        [84, 16, 33],
        [92, 42, 13],
        [78, 4, 12],
        [28, 1, 16],
        [2, 59, 15],
        [94, 67, 21],
      ].map(([x, y, n], i) => (
        <i
          key={i}
          className="twinkle"
          style={{ left: x + '%', top: y + '%', width: n + 'px', animationDelay: i * 0.37 + 's' }}
        />
      ))}
      <h1>
        <img className="wordmark" src="/art/title.png" alt="Lulu Poker" draggable={false} />
      </h1>
    </div>
  )
}

export function FloatingChips() {
  return (
    <div className="floaters" aria-hidden>
      {[chipIcons.red, chipIcons.gold, chipIcons.blue, chipIcons.red].map((src, i) => (
        <div key={i} className={'float f' + i} style={{ '--n': i } as CSSProperties}>
          <img src={src} alt="" />
        </div>
      ))}
    </div>
  )
}

export function Home({
  open,
  profile,
  motion,
  net,
}: {
  open: Open
  profile: Profile
  motion: boolean
  net: Network
}) {
  const code = recentRoom(profile.name)
  return (
    <main className="home">
      <button className="profile block" onClick={() => open('profile')} aria-label="编辑玩家资料">
        <Avatar id={profile.joker} />
        <span>{profile.name}</span>
        <Pencil size={17} />
      </button>
      <Fan id={profile.joker} motion={motion} edit={() => open('profile')} />
      <div className="home-menu">
        <button className="block red" onClick={() => open('create')}>
          <Plus />
          创建房间
        </button>
        <button className="block blue" onClick={() => open('join')}>
          <DoorOpen />
          加入房间
        </button>
      </div>
      <div className="home-secondary">
        {code && (
          <button className="block practice green" disabled={net.status === 'joining'}
            onClick={() => void net.connect({ profile, code })}>
            <Undo2 />
            重返房间 {code}
          </button>
        )}
        <button type="button" className="block practice purple" onClick={() => open('challenge')}>
          <Swords />
          肉鸽爬塔
        </button>
        <button className="block practice orange" onClick={() => open('practice')}>
          <Gamepad2 />
          单人练习
        </button>
        <button className="block practice green" onClick={() => open('leaderboard')}>
          <Trophy />
          历史盈亏榜
        </button>
      </div>
    </main>
  )
}

function UpdateControls({ updates, close }: { updates: WebUpdates; close: () => void }) {
  const { status, canRepair, check } = updates
  const busy = status === 'checking' || status === 'downloading' || status === 'repairing'
  const ready = status === 'ready' || status === 'repaired'
  const failed = status === 'failed' || status === 'repairFailed'
  const text = {
    idle: '', checking: '正在检查…', current: '已是最新版本', downloading: '正在下载新版本…',
    ready: '新版本已就绪', failed: '更新失败，将自动重试', repairing: '正在校验缓存…',
    repaired: '缓存已修复', repairFailed: '修复失败，将自动重试',
  }[status]
  return (
    <div className="update-controls">
      <span role="status" className={failed ? 'offline' : ''}>{text}</span>
      {canRepair && !busy && !ready && !failed && (
        <button onClick={() => check(true)}><Wrench size={16} />修复缓存</button>
      )}
      <button className={ready ? 'block green' : 'block blue'} disabled={busy}
        onClick={ready ? close : () => check(status === 'repairFailed')}>
        <RefreshCw size={16} />
        {ready ? (status === 'ready' ? '立即更新' : '重新加载') : failed ? '立即重试' : '检查更新'}
      </button>
    </div>
  )
}

export function Changelog({ close, updates }: { close: () => void; updates?: WebUpdates }) {
  return (
    <Modal title="更新日志" className="changelog" close={close}>
      <div className="release-list" tabIndex={0} role="region" aria-label="版本记录">
        {releases.map(({ version, changes }, index) => (
          <section key={version}>
            <h3>
              v{version}
              {index === 0 && <span>当前版本</span>}
            </h3>
            <ul>
              {changes.map((change) => <li key={change}>{change}</li>)}
            </ul>
          </section>
        ))}
      </div>
      {updates && <UpdateControls updates={updates} close={close} />}
    </Modal>
  )
}

function SeatCount({
  label,
  seats,
  onSelect,
}: {
  label: string
  seats: number
  onSelect: (seats: number) => void
}) {
  return (
    <div className="field-row">
      <span>{label}</span>
      <div className="stepper">
        <button aria-label="减少人数" type="button" onClick={() => onSelect(seats - 1)} disabled={seats <= 2}>
          <Minus />
        </button>
        <b>{seats} 人</b>
        <button
          aria-label="增加人数"
          type="button"
          onClick={() => onSelect(seats + 1)}
          disabled={seats >= MAX_SEATS}
        >
          <Plus />
        </button>
      </div>
    </div>
  )
}

export function PracticeDialog({
  close,
  profile,
  net,
}: {
  close: () => void
  profile: Profile
  net: Network
}) {
  const [mode, setMode] = useState<NonNullable<Rules['mode']>>('classic')
  const [wildEvents, setWildEvents] = useState<boolean>(DEFAULT_RULES.wildEvents)
  const [seats, setSeats] = useState(4)
  const [bounty, setBounty] = useState<SevenTwoBounty>(DEFAULT_RULES.sevenTwoBounty)
  const [squidGame, setSquidGame] = useState<boolean>(DEFAULT_RULES.squidGame)
  const joining = net.status === 'joining' || net.status === 'reconnecting'
  return (
    <Modal title="单人练习" close={close}>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          if (
            !joining &&
            (await net.connect({
              profile,
              practiceSeats: seats,
              practiceMode: mode,
              practiceWildEvents: wildEvents,
              practiceBounty: bounty,
              practiceSquidGame: squidGame,
            }))
          ) {
            close()
          }
        }}
      >
        <Choices
          label="游戏模式"
          optionTip={(m) => (m === 'skills' ? 'super_mode' : undefined)}
          value={mode}
          options={['classic', 'skills']}
          onSelect={setMode}
          format={(m) => (m === 'skills' ? '超级模式' : '普通模式')}
        />
        {mode === 'skills' && (
          <Choices
            label="牌桌异象"
            labelTip="super_events"
            value={wildEvents ? 'on' : 'off'}
            options={['on', 'off']}
            onSelect={(v) => setWildEvents(v === 'on')}
            format={(v) => (v === 'on' ? '每 3 手触发' : '关闭')}
          />
        )}
        <SeatCount label="桌上人数" seats={seats} onSelect={setSeats} />
        <Choices
          label="7-2 赏金"
          labelTip="seven_two"
          value={bounty}
          options={SEVEN_TWO_BOUNTIES}
          onSelect={setBounty}
          format={(n) => (n ? n + ' BB' : '关闭')}
        />
        <Choices
          label="鱿鱼游戏"
          labelTip="squid_game"
          value={squidGame ? 'on' : 'off'}
          options={['on', 'off']}
          onSelect={(v) => setSquidGame(v === 'on')}
          format={(v) => (v === 'on' ? '开启 (1 BB/只)' : '关闭')}
        />
        <p>
          {mode === 'skills'
            ? `你和 ${seats - 1} 位随机陪练 · 开局三选一小丑，不可补码，淘汰离桌赢光即胜`
            : `你和 ${seats - 1} 位随机陪练 · 不可补码，淘汰离桌赢光即胜`}
        </p>
        <button disabled={joining} className="block primary red">
          <ArrowRight />
          {joining ? '准备中…' : '开始练习'}
        </button>
      </form>
    </Modal>
  )
}

function Choices<K extends number | string>({
  label,
  labelTip,
  optionTip,
  options,
  value,
  onSelect,
  format = String,
}: {
  label: string
  labelTip?: 'seven_two' | 'squid_game' | 'super_events'
  optionTip?: (n: K) => 'super_mode' | undefined
  options: readonly K[]
  value: K
  onSelect: (n: K) => void
  format?: (n: K) => string
}) {
  return (
    <div className="field-row">
      <span {...(labelTip ? tipEvents(() => buildConceptTip(labelTip)) : {})}>{label}</span>
      <div className="choices">
        {options.map((n) => {
          const tipId = optionTip?.(n)
          return (
            <button
              type="button"
              key={n}
              aria-pressed={value === n}
              onClick={() => onSelect(n)}
              {...(tipId ? tipEvents(() => buildConceptTip(tipId)) : {})}
            >
              {format(n)}
            </button>
          )
        })}
      </div>
    </div>
  )
}
export function HomeDialog({
  page,
  close,
  profile,
  save,
  net,
  initialCode,
}: {
  page: HomePage
  close: () => void
  profile: Profile
  save: (p: Profile) => void
  net: Network
  initialCode: string
}) {
  const [me, setMe] = useState(profile)
  const [rules, setRules] = useState<Rules>(DEFAULT_RULES)
  const [code, setCode] = useState(initialCode)
  const valid = ProfileSchema.safeParse(me)
  const enabled = valid.success && (page !== 'join' || code.length === 6) && net.status !== 'joining'
  return (
    <Modal title={{ create: '创建房间', join: '加入房间', profile: '玩家资料' }[page]} close={close}>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          if (!enabled || !valid.success) return
          const ok = page === 'profile'
            ? true
            : await net.connect({ profile: valid.data, ...(page === 'create' ? { rules } : { code }) })
          if (ok) {
            if (page === 'profile') save(valid.data)
            close()
          }
        }}
      >
        {page === 'join' && (
          <label className="room-input">
            房间号
            <input
              autoFocus
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              aria-label="房间号"
              inputMode="numeric"
              autoComplete="off"
              placeholder="输入 6 位房间号"
            />
          </label>
        )}
        <div className="field-row">
          <span>用户名</span>
          <b>{profile.name}</b>
          {page === 'profile' && <button type="button" className="sign-out" disabled={!enabled} onClick={net.logout}>
            <LogOut size={18} />退出登录
          </button>}
        </div>
        {page === 'create' ? (
          <>
            <Choices
              label="游戏模式"
              optionTip={(mode) => (mode === 'skills' ? 'super_mode' : undefined)}
              value={rules.mode ?? 'classic'}
              options={['classic', 'skills']}
              onSelect={(mode) => setRules({ ...rules, mode })}
              format={(mode) => (mode === 'skills' ? '超级模式' : '普通模式')}
            />
            {rules.mode === 'skills' && (
              <Choices
                label="牌桌异象"
                labelTip="super_events"
                value={rules.wildEvents ? 'on' : 'off'}
                options={['on', 'off']}
                onSelect={(v) => setRules({ ...rules, wildEvents: v === 'on' })}
                format={(v) => (v === 'on' ? '每 3 手触发' : '关闭')}
              />
            )}
            <SeatCount
              label="人数上限"
              seats={rules.limit}
              onSelect={(limit) => setRules({ ...rules, limit })}
            />
            <Choices
              label="起始筹码"
              value={rules.stack}
              options={[1000, 2000, 5000, 10000]}
              onSelect={(stack) => setRules({ ...rules, stack })}
              format={fmt}
            />
            <Choices
              label="盲注"
              value={rules.big}
              options={[10, 20, 50, 100]}
              onSelect={(big) => setRules({ ...rules, big })}
              format={(n) => n / 2 + '/' + n}
            />
            <Choices
              label="行动时间"
              value={rules.seconds}
              options={[15, 30, 60]}
              onSelect={(seconds) => setRules({ ...rules, seconds })}
              format={(n) => n + ' 秒'}
            />
            <Choices
              label="发牌间隔"
              value={rules.nextHandSeconds}
              options={NEXT_HAND_SECONDS}
              onSelect={(nextHandSeconds) => setRules({ ...rules, nextHandSeconds })}
              format={(n) => n ? n + ' 秒' : '手动'}
            />
            <Choices
              label="7-2 赏金"
              labelTip="seven_two"
              value={rules.sevenTwoBounty}
              options={SEVEN_TWO_BOUNTIES}
              onSelect={(sevenTwoBounty) => setRules({ ...rules, sevenTwoBounty })}
              format={(n) => n ? n + ' BB' : '关闭'}
            />
            <Choices
              label="鱿鱼游戏"
              labelTip="squid_game"
              value={rules.squidGame ? 'on' : 'off'}
              options={['on', 'off']}
              onSelect={(v) => setRules({ ...rules, squidGame: v === 'on' })}
              format={(v) => (v === 'on' ? '开启 (1 BB/只)' : '关闭')}
            />
          </>
        ) : page === 'profile' ? (
          <>
            <div className="subhead">
              选择小丑
              <Suit s="h" />
            </div>
            <Picker value={me.joker} change={(joker) => setMe({ ...me, joker })} />
          </>
        ) : null}
        <button disabled={!enabled} className={'block primary ' + (page === 'join' ? 'blue' : 'red')}>
          {page === 'profile' ? <Check /> : <ArrowRight />}
          {net.status === 'joining'
            ? '连接中…'
            : { create: '创建房间', join: '加入房间', profile: '保存' }[page]}
        </button>
      </form>
    </Modal>
  )
}
