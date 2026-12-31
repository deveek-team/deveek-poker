import { RefreshCw, Wrench } from 'lucide-react'
import { Modal } from './common'
import releases from '../changelog.json'
import type { WebUpdates } from './updates'

function UpdateControls({ updates }: { updates: WebUpdates }) {
  const { status, canRepair, check, apply } = updates
  const busy = status === 'checking' || status === 'downloading' || status === 'repairing' || status === 'applying'
  const ready = status === 'ready' || status === 'repaired'
  const failed = status === 'failed' || status === 'repairFailed'
  const text = {
    idle: '', checking: '正在检查…', current: '已是最新版本', downloading: '正在下载新版本…',
    ready: '新版本已就绪', failed: '更新失败，将自动重试', repairing: '正在校验缓存…',
    repaired: '缓存已修复', repairFailed: '修复失败，将自动重试',
    applying: updates.applyingKind === 'repair' ? '正在重新加载…' : '正在更新新版本…',
  }[status]
  return (
    <div className="update-controls">
      <span role="status" className={failed ? 'offline' : ''}>{text}</span>
      {canRepair && !busy && !ready && !failed && (
        <button onClick={() => check(true)}><Wrench size={16} />修复缓存</button>
      )}
      <button className={ready ? 'block green' : 'block blue'} disabled={busy}
        onClick={ready ? apply : () => check(status === 'repairFailed')}>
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
      {updates && <UpdateControls updates={updates} />}
    </Modal>
  )
}

export default Changelog
