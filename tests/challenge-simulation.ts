import { availableParallelism } from 'node:os'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import {
  auditChallengeComplexity,
  type StartingBlessing,
} from '@deveek/poker-engine/challenge'
import {
  COMBO_BENCHMARK_PRESETS,
  aggregateSimResults,
  simulateChallengeRun,
  type BatchSimSummary,
  type SimPlaystyle,
  type SimRunOptions,
  type SimRunResult,
} from '@deveek/poker-engine/challenge-sim'
import type {
  ChallengeComboId,
  ChallengeItemId,
  ChallengeJokerId,
  ChallengeRelicId,
} from '@deveek/protocol'

interface WorkerJob {
  ascension: number
  baseSeed: number
  startIndex: number
  endIndex: number
  options: Omit<SimRunOptions, 'seed' | 'ascension'>
}

if (!isMainThread) {
  const job = workerData as WorkerJob
  const results: SimRunResult[] = []
  for (let i = job.startIndex; i < job.endIndex; i++) {
    const seed = (job.baseSeed + Math.imul(i + 1, 2654435761)) >>> 0
    results.push(
      simulateChallengeRun({
        ...job.options,
        ascension: job.ascension,
        seed,
      }),
    )
  }
  parentPort!.postMessage(results)
  process.exit(0)
}

const runs = Math.max(1, Number(process.env.RUNS) || 40)
const seed = Number(process.env.SEED) || 260101
const ascList = (process.env.ASCENSION || '1')
  .split(',')
  .map((s) => Math.max(1, Math.min(5, Number(s.trim()) || 1)))
const playstyle = (process.env.PLAYSTYLE || 'mixed') as SimPlaystyle | 'mixed'
const startingJoker = process.env.JOKER as ChallengeJokerId | undefined
const blessing = process.env.BLESSING as StartingBlessing['id'] | undefined
const extraRelics = process.env.RELICS
  ? (process.env.RELICS.split(',').map((s) => s.trim()).filter(Boolean) as ChallengeRelicId[])
  : undefined
const extraItems = process.env.ITEMS
  ? (process.env.ITEMS.split(',').map((s) => s.trim()).filter(Boolean) as ChallengeItemId[])
  : undefined
const extraJokers = process.env.SQUAD
  ? (process.env.SQUAD.split(',').map((s) => s.trim()).filter(Boolean) as ChallengeJokerId[])
  : undefined
const routePreference = process.env.ROUTE as SimRunOptions['routePreference'] | undefined
const stageOnly = process.env.STAGE_ONLY || undefined
const startGold = process.env.GOLD ? Number(process.env.GOLD) : undefined
const comboMode = process.env.COMBO || undefined
const asJson = process.env.JSON === '1'
const showAudit = process.env.AUDIT === '1'
const requestedWorkers = Number(process.env.WORKERS) || Math.min(8, availableParallelism())

const baseOptions: Omit<SimRunOptions, 'seed' | 'ascension'> = {
  playstyle,
  startingJoker,
  blessing,
  extraRelics,
  extraItems,
  extraJokers,
  routePreference,
  stageOnly,
  startGold,
}

const pct = (v: number) => `${(v * 100).toFixed(1)}%`

async function runBatchParallel(
  ascension: number,
  batchRuns: number,
  opts: Omit<SimRunOptions, 'seed' | 'ascension'>,
): Promise<BatchSimSummary> {
  const workerCount = batchRuns < 24 || requestedWorkers <= 1 ? 1 : Math.min(requestedWorkers, batchRuns)
  if (workerCount === 1) {
    const results: SimRunResult[] = []
    for (let i = 0; i < batchRuns; i++) {
      const s = (seed + Math.imul(i + 1, 2654435761)) >>> 0
      results.push(simulateChallengeRun({ ...opts, ascension, seed: s }))
    }
    return aggregateSimResults(ascension, results)
  }

  const chunk = Math.ceil(batchRuns / workerCount)
  const promises: Promise<SimRunResult[]>[] = []
  for (let w = 0; w < workerCount; w++) {
    const startIndex = w * chunk
    const endIndex = Math.min(batchRuns, startIndex + chunk)
    if (startIndex >= endIndex) break
    const job: WorkerJob = { ascension, baseSeed: seed, startIndex, endIndex, options: opts }
    promises.push(
      new Promise((resolve, reject) => {
        const worker = new Worker(new URL(import.meta.url), { workerData: job, execArgv: process.execArgv })
        worker.once('message', (data: SimRunResult[]) => resolve(data))
        worker.once('error', reject)
        worker.once('exit', (code) => {
          if (code !== 0) reject(new Error(`Worker exited with code ${code}`))
        })
      }),
    )
  }
  const chunks = await Promise.all(promises)
  return aggregateSimResults(ascension, chunks.flat())
}

function printSummary(rep: BatchSimSummary) {
  console.log(`\n==================== ${rep.ascension} 阶无头模拟 (${rep.runs} 局) ====================`)
  console.log(
    `通关率: ${pct(rep.winRate)} (${rep.wins}/${rep.runs}) | 崩溃: ${rep.crashes} | 均过关: ${rep.avgStagesCleared.toFixed(2)} | 均手数: ${rep.avgHands.toFixed(1)} | 均余金: ${rep.avgGoldLeft.toFixed(0)}`,
  )
  console.log(
    `牌库均张数: ${rep.avgDeckSize.toFixed(1)} | 均鬼牌: ${rep.avgWildCount.toFixed(2)} | 均禁抽项: ${rep.avgBannedCount.toFixed(2)} (均跳过 ${rep.avgBannedSkips.toFixed(1)} 次) | 均贴标: ${rep.avgTaggedCount.toFixed(2)}`,
  )
  console.log(
    `技能均次: ${rep.avgSkillsUsed.toFixed(1)} | 道具均次: ${rep.avgItemsUsed.toFixed(1)} | 均连携: ${rep.avgActiveCombos.toFixed(2)} | 超规牌型局率: ${pct(rep.superHandRunRate)} (共 ${rep.totalSuperHands} 次) | 倒置反杀: ${rep.totalLowballWins} | 套牢钩: ${rep.totalHookWins}`,
  )

  const histTop = Object.entries(rep.handRankHistogram)
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `${k}:${v}`)
    .join(' | ')
  console.log(`单局最高牌型分布: ${histTop}`)

  console.log(
    '策略风格: ' +
      Object.entries(rep.byPlaystyle)
        .map(([k, v]) => `${k}=${pct(v.winRate)}(${v.runs})`)
        .join('  '),
  )

  console.log('\n--- 分关通过率 ---')
  for (const s of rep.byStage) {
    console.log(
      `  ${s.stageKey} ${s.stageName.padEnd(8)} | 到访 ${String(s.reached).padStart(3)} | 过关 ${pct(s.clearRate).padStart(5)} | 清台 ${pct(s.koRate).padStart(5)} | 均手 ${s.avgHands.toFixed(1)} | 均损命 ${s.avgLivesLost.toFixed(2)} | 超时 ${pct(s.outOfHandsRate)} | 爆仓 ${pct(s.bustRate)}`,
    )
  }

  console.log('\n--- Boss 实机表现 ---')
  for (const b of rep.byBoss) {
    if (!b.encounters) continue
    console.log(
      `  ${b.name.padEnd(8)} | 遭遇 ${String(b.encounters).padStart(3)} | 击败率 ${pct(b.clearRate).padStart(5)} | 均触发 ${b.avgTriggers.toFixed(2)} 次`,
    )
  }

  console.log('\n--- 小丑胜率极值 (Top 5 / Bottom 5 & 异常标) ---')
  const pickedJ = rep.jokerStats.filter((x) => x.picks >= 5)
  console.log('  Top5: ' + pickedJ.slice(0, 5).map((x) => `${x.name} ${pct(x.winRate)}(${x.picks}${x.flag ? ' ' + x.flag : ''})`).join(' | '))
  console.log('  Bot5: ' + pickedJ.slice(-5).map((x) => `${x.name} ${pct(x.winRate)}(${x.picks}${x.flag ? ' ' + x.flag : ''})`).join(' | '))
  const flaggedJ = pickedJ.filter((x) => x.flag)
  if (flaggedJ.length) {
    console.log('  异常小丑: ' + flaggedJ.map((x) => `${x.name}[${x.flag} Δ${(x.delta * 100).toFixed(1)}%]`).join(' | '))
  }

  console.log('\n--- 秘技胜率极值 (Top 5 / Bottom 5 & 异常标) ---')
  const pickedR = rep.relicStats.filter((x) => x.picks >= 5)
  console.log('  Top5: ' + pickedR.slice(0, 5).map((x) => `${x.name} ${pct(x.winRate)}(${x.picks}${x.flag ? ' ' + x.flag : ''})`).join(' | '))
  console.log('  Bot5: ' + pickedR.slice(-5).map((x) => `${x.name} ${pct(x.winRate)}(${x.picks}${x.flag ? ' ' + x.flag : ''})`).join(' | '))

  console.log('\n--- 12 大自然成型连携组合 ---')
  console.log(
    '  ' +
      rep.comboStats
        .filter((c) => c.activations > 0)
        .map((c) => `${c.name}:${pct(c.winRate)}(${c.activations})`)
        .join(' | '),
  )
}

async function main() {
  const t0 = performance.now()

  if (showAudit) {
    const audit = auditChallengeComplexity()
    console.log(`\n==================== 理解门槛审计 (70/20/10 上限) ====================`)
    console.log(
      `总计 ${audit.total} 项 | 简单 ${audit.simple} (${audit.simplePct}%) | 较复杂 ${audit.medium} (${audit.mediumPct}%) | 复杂 ${audit.complex} (${audit.complexPct}%) | 合规: ${audit.passesQuota ? 'PASS' : 'FAIL'}`,
    )
    for (const c of audit.byCategory) {
      console.log(`  ${c.category.padEnd(6)}: 共${String(c.total).padStart(2)} (简${c.simple}/中${c.medium}/复${c.complex})`)
    }
  }

  if (comboMode) {
    const ids: ChallengeComboId[] =
      comboMode === 'all'
        ? (Object.keys(COMBO_BENCHMARK_PRESETS) as ChallengeComboId[])
        : (comboMode.split(',').map((s) => s.trim()) as ChallengeComboId[])
    const asc = ascList[0] ?? 2
    console.log(`\n==================== 12 大机制流派专项压测 · ${asc} 阶 (${runs} 局/流派, seed=${seed}) ====================`)
    for (const cid of ids) {
      const preset = COMBO_BENCHMARK_PRESETS[cid]
      if (!preset) continue
      const rep = await runBatchParallel(asc, runs, {
        playstyle: preset.playstyle,
        blessing: preset.blessing,
        startingJoker: preset.starterJoker,
        extraJokers: preset.extraJokers,
        extraRelics: preset.extraRelics,
        extraItems: preset.extraItems,
        startBannedRanks: preset.startBannedRanks,
        startBannedSuits: preset.startBannedSuits,
        startPrintCards: preset.startPrintCards,
        startWilds: preset.startWilds,
        stageOnly,
      })
      console.log(
        `  ${preset.name.padEnd(8)} | 通关 ${pct(rep.winRate).padStart(5)} | 均过关 ${rep.avgStagesCleared.toFixed(2)} | 超规局率 ${pct(rep.superHandRunRate).padStart(5)} (共${rep.totalSuperHands}次) | 倒置胜 ${rep.totalLowballWins} | 套牢 ${rep.totalHookWins} | 崩溃 ${rep.crashes}`,
      )
    }
    console.log(`\n耗时 ${((performance.now() - t0) / 1000).toFixed(2)}s`)
    return
  }

  const summaries: BatchSimSummary[] = []
  for (const asc of ascList) {
    const rep = await runBatchParallel(asc, runs, baseOptions)
    summaries.push(rep)
    if (!asJson) printSummary(rep)
  }
  if (asJson) console.log(JSON.stringify(summaries, null, 2))
  else console.log(`\n总耗时 ${((performance.now() - t0) / 1000).toFixed(2)}s`)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
