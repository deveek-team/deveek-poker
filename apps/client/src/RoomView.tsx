import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react'
import {
  Armchair,
  BookOpen,
  ClipboardList,
  Coffee,
  Ellipsis,
  Flag,
  History as LogIcon,
  LogOut,
  Settings as Gear,
} from 'lucide-react'
import type { Card, Command } from '@deveek/protocol'
import './table.css'
import { Code, Lobby } from './Seats'
import { RebuyDialog } from './Rebuy'
import { Table } from './Table'
import { ThrowEffect } from './ThrowItems'
import { ChatHistoryDialog, ChatHistoryTool, EmoteTool } from './Emotes'
import { History } from './History'
import { Leave } from './Extras'
import { SettingsTools, type Preferences } from './SettingsTools'
import { Tool } from './common'
import type { FeltTheme } from './Felt'
import type { TableMusic } from './music-tracks'
import type { ChallengeTableOps } from './challenge'
import type { ClientSnapshot, PendingTracker, PracticeCoach } from './network'

export type RoomPage = 'settings' | 'history' | 'chat' | 'rules' | 'leave' | 'rebuy' | 'away'

function TableMore({ away, finalHand, children }: {
  away?: boolean
  finalHand: boolean
  children: ReactNode
}) {
  const Icon = finalHand ? Flag : away ? Coffee : Ellipsis
  return (
    <>
      <button type="button" popoverTarget="table-more" aria-label="更多" title="更多"
        className={'block tool more-trigger ' + (finalHand ? 'orange' : away ? 'green' : '')}>
        <Icon aria-hidden="true" />
      </button>
      <div id="table-more" className="table-more" popover="auto" role="group" aria-label="牌桌工具"
        onClick={event => {
          if ((event.target as Element).closest('button:enabled')) event.currentTarget.hidePopover()
        }}>
        {children}
      </div>
    </>
  )
}

export default function RoomView({
  v,
  isChallengeTable,
  isSuperTable,
  activeSend,
  activePending,
  prefs,
  change,
  page,
  open,
  close,
  notify,
  leavePractice,
  restartPractice,
  coach,
  challengeOps,
  challengeDeck,
  setHandMusic,
  setFeltRank,
  compact,
}: {
  v: ClientSnapshot
  isChallengeTable: boolean
  isSuperTable: boolean
  activeSend: (cmd: Command) => void
  activePending: PendingTracker
  prefs: Preferences
  change: (prefs: Preferences) => void
  page?: string
  open: (page: RoomPage | undefined) => void
  close: () => void
  notify: (msg: string) => void
  leavePractice: () => void
  restartPractice?: () => void
  coach?: PracticeCoach
  challengeOps?: ChallengeTableOps
  challengeDeck?: readonly Card[]
  setHandMusic: (music?: TableMusic) => void
  setFeltRank: (rank: FeltTheme) => void
  compact: boolean
}) {
  const [readChatId, setReadChatId] = useState(() => v.chat.at(-1)?.id ?? 0)
  const [effectLogOpen, setEffectLogOpen] = useState(() => isChallengeTable || isSuperTable)
  const [summaryDismissed, dismissSummary] = useState(false)

  const self = v.players.find((p) => p.seat === v.me)
  const playing = v.phase !== 'waiting' && v.phase !== 'draft'
  const toolOpen = page === 'history' || page === 'chat' || page === 'rules'
  const showEffects = effectLogOpen && !toolOpen
  const toggleTool = (tool: 'history' | 'chat' | 'rules') => open(page === tool ? undefined : tool)
  const openRebuy = () => open('rebuy')
  const compactTable = playing && compact
  const finalHand = !!v.settleAfterHand
  const summary = finalHand && v.phase === 'result'
  const settleLabel = summary ? '查看结算' : finalHand ? '取消结算' : '结算'

  useEffect(() => {
    if (!summary) dismissSummary(false)
  }, [summary, v.code, v.sessionKey])

  useEffect(() => {
    setReadChatId(v.chat.at(-1)?.id ?? 0)
  }, [v.code, v.sessionKey])

  useLayoutEffect(() => {
    setEffectLogOpen(isChallengeTable || isSuperTable)
  }, [isChallengeTable, isSuperTable, v.code, v.sessionKey])

  const latestChatId = v.chat.at(-1)?.id ?? 0
  const unreadChat = page !== 'chat'
    ? v.chat.filter((m) => m.id > readChatId && m.playerId !== self?.id).length
    : 0

  useEffect(() => {
    if (page === 'chat' && latestChatId > readChatId) setReadChatId(latestChatId)
  }, [page, latestChatId, readChatId])

  const seatTools = !isChallengeTable && (
    <>
      <Tool title={self?.away ? '回到座位' : '暂时离开座位'}
        caption={compactTable ? (self?.away ? '回到座位' : '暂离') : undefined}
        icon={self?.away ? Armchair : Coffee} extra={self?.away ? 'green' : ''}
        disabled={activePending.has('sitOut') || Boolean(v.practiceOutcome)}
        pending={activePending.has('sitOut')}
        slow={activePending.slow('sitOut')}
        action={() => {
          if (!self?.away && self?.status === 'playing' && v.phase !== 'result') open('away')
          else activeSend({ op: 'sitOut', away: !self?.away })
        }} />
      {playing && (v.host === v.me || finalHand) && (
        <button type="button"
          className={'block settlement-tool ' + (finalHand ? 'orange' : 'slate')}
          aria-label={v.host !== v.me && !summary ? '本手后结算' : settleLabel}
          title={summary ? '查看结算' : finalHand ? (v.host === v.me ? '取消结算' : '本手后结算') : '本手结束后结算'}
          disabled={!summary && (v.host !== v.me || activePending.has('room'))}
          data-pending={activePending.is('room', 'settleAfterHand') || undefined}
          onClick={() => {
            if (summary) dismissSummary(false)
            else activeSend({ op: 'settleAfterHand', hand: v.hand, enabled: !finalHand })
          }}>
          <Flag aria-hidden="true" />
          <span>{v.host !== v.me && !summary ? '本手后结算' : settleLabel}</span>
        </button>
      )}
    </>
  )

  const rulesTool = (
    <Tool title="牌型速查" caption={compactTable ? '牌型速查' : undefined}
      icon={BookOpen} pressed={page === 'rules'} action={() => toggleTool('rules')} />
  )

  return (
    <>
      {v.phase === 'waiting' || v.phase === 'draft' ? (
        <Lobby
          key={'lobby-' + (v.code || (isChallengeTable ? 'challenge-' : 'practice-') + v.sessionKey)}
          v={v}
          send={activeSend}
          pending={activePending}
          motion={prefs.motion}
          openRebuy={openRebuy}
        />
      ) : (
        <Table
          key={'table-' + (v.code || (isChallengeTable ? 'challenge-' : 'practice-') + v.sessionKey)}
          v={v}
          send={activeSend}
          pending={activePending}
          motion={prefs.motion}
          openRebuy={openRebuy}
          leavePractice={leavePractice}
          restartPractice={restartPractice}
          coach={coach}
          challengeOps={challengeOps}
          challengeDeck={challengeDeck}
          effectLogOpen={showEffects}
          onCloseEffectLog={() => setEffectLogOpen(false)}
          summaryDismissed={summaryDismissed}
          onCloseSummary={() => dismissSummary(true)}
          onMusicChange={setHandMusic}
          onRankChange={setFeltRank}
        />
      )}
      {v.itemThrows?.map((event) => {
        const start = v.localThrowStarts?.[event.id]
        return start !== undefined ? (
          <ThrowEffect key={event.id} event={event} start={start} motion={prefs.motion} />
        ) : null
      })}
      <div className="room-tools">
        <Tool title="离开房间" icon={LogOut} action={() => open('leave')} />
        {compactTable ? (
          <TableMore away={self?.away} finalHand={finalHand}>
            {rulesTool}
            <Tool title="游戏设置" caption="游戏设置" icon={Gear} action={() => open('settings')} />
            {seatTools}
          </TableMore>
        ) : seatTools}
        {playing && <Code code={v.code} challenge={isChallengeTable} superMode={isSuperTable} />}
      </div>
      {v.code && (
        <RebuyDialog key={'rebuy-' + v.code} v={v} send={activeSend} pending={activePending} notify={notify}
          visible={page === 'rebuy'} close={close} />
      )}
      <nav className="tools">
        {playing && (
          <Tool
            label="触发日志"
            title={showEffects ? '收起技能与道具触发日志' : '展开技能与道具触发日志'}
            icon={ClipboardList}
            extra={showEffects ? 'purple' : ''}
            pressed={showEffects}
            action={() => {
              if (toolOpen) close()
              setEffectLogOpen(!showEffects)
            }}
          />
        )}
        {!v.draft && <EmoteTool v={v} send={activeSend} />}
        <ChatHistoryTool unread={unreadChat} pressed={page === 'chat'} open={() => toggleTool('chat')} />
        <Tool title="牌局记录" icon={LogIcon} pressed={page === 'history'} action={() => toggleTool('history')} />
        {!compactTable && rulesTool}
        <SettingsTools prefs={prefs} change={change} open={compactTable ? undefined : () => open('settings')} />
      </nav>
      {page === 'history' && <History close={close} v={v} />}
      {page === 'chat' && <ChatHistoryDialog close={close} v={v} send={activeSend} />}
      {(page === 'leave' || page === 'away') && (
        <Leave
          away={page === 'away'}
          practice={!v.code}
          challenge={isChallengeTable}
          close={close}
          leave={() => {
            if (page === 'away') activeSend({ op: 'sitOut', away: true })
            else leavePractice()
            close()
          }}
        />
      )}
    </>
  )
}
