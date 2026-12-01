'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { useStore } from '@/lib/store';
import { checkNetwork } from '@/lib/network';
import { useSimulationStore } from '@/lib/simulation/store';
import { SimulationClock, SimulationNotice } from './simulation/SimulationLifecycle';
const pages = [['planning', '空间规划'], ['tasks', '任务调度'], ['simulation', '仿真运行'], ['evaluation', '方案评价']];
export default function Shell({ children }: { children: React.ReactNode }) {
  const s = useStore(); const path = usePathname(); const hydrate = s.hydrate;
  const hydrateSimulation = useSimulationStore(state => state.hydrate);
  useEffect(() => { hydrate(); hydrateSimulation(); }, [hydrate, hydrateSimulation]);
  useEffect(() => { const protect = (e: BeforeUnloadEvent) => { const simulation = useSimulationStore.getState(); if (useStore.getState().dirty || ["running", "paused"].includes(simulation.currentRun?.status ?? "") || simulation.unsavedRunIds.length) e.preventDefault(); }; window.addEventListener('beforeunload', protect); return () => window.removeEventListener('beforeunload', protect); }, []);
  return <div className="app-shell">
    <SimulationClock/>
    <header className="topbar"><Link href="/planning" className="brand"><span className="brand-icon">✧</span><span>低空智联・立体营园 <b>Campus AirOS</b><small>未来校园低空基础设施规划与共享运营平台</small></span></Link>
      <nav aria-label="主导航">{pages.map(([url, label], i) => <Link key={url} href={`/${url}`} className={path === `/${url}` ? 'active' : ''} aria-current={path === `/${url}` ? 'page' : undefined}><span>0{i + 1}</span>{label}</Link>)}</nav>
      <label className="scenario-select">当前方案<select aria-label="当前方案" value={s.selectedId} disabled={s.status !== 'ready'} onChange={e => s.select(e.target.value)}>{s.status !== 'ready' ? <option value="">正在读取方案…</option> : s.scenarios.map(x => <option key={x.id} value={x.id}>{x.name} · v{x.version}</option>)}</select></label>
    </header>
    {s.status === 'loading' ? <div className="center-state"><div className="spinner"/><h2>正在读取本地规划方案</h2><p>初始化校园工作台…</p></div> : s.status === 'error' ? <div className="center-state"><h2>本地方案需要恢复</h2><p role="alert">{s.error}</p><div className="actions"><button onClick={() => { useStore.setState({ status: 'loading' }); s.hydrate(); }}>重试读取</button><button onClick={() => { if (window.confirm('恢复示例将替换当前浏览器中的损坏数据。确认恢复？')) s.recover(); }}>恢复示例数据</button></div></div> : <>
      {s.error && <div className="error-banner" role="alert">{s.error}<button onClick={() => useStore.setState({ error: null })}>关闭提示</button></div>}
      <SimulationNotice/><main><div className="legacy-entry"><Link href="/overview">校园只读总览</Link></div>{children}</main>
    </>}
    <footer><span><i/> 校园规划图 / 合成任务 / 仿真结果</span><span>本地平面坐标 · 单位：米　 /　校园共享运营</span><span>Campus AirOS</span></footer>
    {s.pendingId && !s.warningRequested && <div className="modal-backdrop"><section className="modal" role="dialog" aria-modal="true" aria-labelledby="switch-title"><span className="eyebrow">方案切换</span><h2 id="switch-title">有未保存修改</h2><p>是否保存当前方案的草稿后切换？取消将继续编辑当前方案。</p>{s.error && <p className="field-error" role="alert">{s.error}</p>}<div className="actions"><button className="primary" onClick={() => s.resolveSwitch('save')}>保存并切换</button><button onClick={() => s.resolveSwitch('discard')}>放弃修改并切换</button><button onClick={() => s.resolveSwitch('cancel')}>取消切换</button></div></section></div>}
    {s.warningRequested && s.draft && <div className="modal-backdrop warning-modal"><section className="modal" role="dialog" aria-modal="true" aria-labelledby="warning-title"><span className="eyebrow">概念方案保存</span><h2 id="warning-title">存在规划网络警告</h2><p>可以保留此概念方案，但以下问题尚未解决：</p><ul className="network-issues">{checkNetwork(s.draft).issues.map((x, i) => <li key={i}>{x.message}</li>)}</ul>{s.error && <p className="field-error" role="alert">{s.error}</p>}<div className="actions"><button className="primary" onClick={() => s.pendingId ? s.resolveSwitch('save', true) : s.save(true)}>确认警告并保存{s.pendingId ? '切换' : ''}</button><button onClick={() => useStore.setState({ warningRequested: false })}>返回编辑</button></div></section></div>}
  </div>;
}
