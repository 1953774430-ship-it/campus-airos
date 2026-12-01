import type { Corridor, PlanningScenario } from '@/lib/types';
import { corridorLength } from '@/lib/network';
export default function CorridorInspector({ scenario, corridor, onToggle, onDelete }: { scenario: PlanningScenario; corridor: Corridor; onToggle?: () => void; onDelete?: () => void }) {
  const name = (id: string) => scenario.stations.find(s => s.id === id)?.name || id;
  const length = corridorLength(scenario, corridor);
  return <><h2>规划航路</h2><span className={`tag ${corridor.available ? '' : 'warning'}`}>{corridor.available ? '可用' : '关闭'}</span><dl><dt>端点一 / 创建起点</dt><dd>{name(corridor.fromStationId)}</dd><dt>端点二 / 创建终点</dt><dd>{name(corridor.toStationId)}</dd><dt>平面距离 / 米</dt><dd>{length === null ? '端点无效' : `${length.toFixed(1)} m`}</dd><dt>航路 ID</dt><dd>{corridor.id}</dd></dl><p className="note">规划检查采用双向连接。关闭后保留记录，不参与连通性检查。{scenario.coordinateReference?"距离来自WGS84局部米制投影；不含高度、避障、气象或飞行许可。":"距离为本地示意平面直线距离，不是GIS航程。"}</p>{onToggle && <div className="actions corridor-actions"><button onClick={onToggle}>{corridor.available ? '关闭航路' : '启用航路'}</button>{onDelete && <button className="danger" onClick={onDelete}>删除航路</button>}</div>}</>;
}
