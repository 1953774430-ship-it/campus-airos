import type { Campus, PlanningScenario } from './types';
export const campus: Campus = {
  id: 'campus-demo', name: '未来校园示意园区', coordinateSystem: 'local-meters',
  buildings: [
    { id: 'b-logistics', name: '物流集散中心', position: { x: 90, y: 300 }, width: 110, height: 65, zone: '服务区' },
    { id: 'b-library', name: '图书馆', position: { x: 360, y: 160 }, width: 130, height: 85, zone: '教学区' },
    { id: 'b-teaching', name: '教学楼', position: { x: 220, y: 110 }, width: 95, height: 70, zone: '教学区' },
    { id: 'b-lab', name: '创新实验楼', position: { x: 240, y: 390 }, width: 135, height: 65, zone: '教学区' },
    { id: 'b-dorm1', name: '宿舍一号楼', position: { x: 600, y: 100 }, width: 105, height: 65, zone: '生活区' },
    { id: 'b-dorm2', name: '宿舍二号楼', position: { x: 730, y: 220 }, width: 100, height: 65, zone: '生活区' },
    { id: 'b-dorm3', name: '宿舍三号楼', position: { x: 600, y: 390 }, width: 110, height: 65, zone: '生活区' },
  ],
  roads: [{ id: 'r-1', points: [{ x: 50, y: 270 }, { x: 860, y: 270 }] }, { id: 'r-2', points: [{ x: 530, y: 50 }, { x: 530, y: 500 }] }, { id: 'r-3', points: [{ x: 60, y: 480 }, { x: 810, y: 480 }] }],
  zones: [{ id: 'z-1', name: '教学与创新区', position: { x: 250, y: 65 } }, { id: 'z-2', name: '宿舍生活区', position: { x: 650, y: 65 } }],
};
export function createSeed(): PlanningScenario {
  const stations: PlanningScenario['stations'] = [
    { id: 's-hub', name: '物流集散中心起降点', type: 'hub', position: { x: 145, y: 330 }, capacity: 3, stage: 'future', serviceRadiusM: 180, dataStatus: 'demo' },
    { id: 's-north', name: '北区起降与接驳站', type: 'transfer', position: { x: 550, y: 190 }, capacity: 2, stage: 'future', serviceRadiusM: 120, dataStatus: 'demo' },
    { id: 's-south', name: '南区起降与接驳站', type: 'transfer', position: { x: 550, y: 350 }, capacity: 2, stage: 'future', serviceRadiusM: 120, dataStatus: 'demo' },
    { id: 's-d1', name: '一号楼末端交付节点', type: 'delivery', position: { x: 650, y: 150 }, capacity: 1, stage: 'future', serviceRadiusM: 30, dataStatus: 'demo' },
    { id: 's-d2', name: '二号楼末端交付节点', type: 'delivery', position: { x: 770, y: 255 }, capacity: 1, stage: 'future', serviceRadiusM: 30, dataStatus: 'demo' },
    { id: 's-d3', name: '三号楼末端交付节点', type: 'delivery', position: { x: 650, y: 420 }, capacity: 1, stage: 'future', serviceRadiusM: 30, dataStatus: 'demo' },
  ];
  return { id: 'scenario-a', name: '未来校园候选方案A', version: 1, stations, corridors: [['s-hub', 's-north'], ['s-hub', 's-south'], ['s-north', 's-d1'], ['s-north', 's-d2'], ['s-south', 's-d3']].map(([fromStationId, toStationId], i) => ({ id: `c-${i + 1}`, fromStationId, toStationId, available: true })), drones: [1, 2, 3].map(i => ({ id: `drone-${i}`, initialStationId: 's-hub', maxPayloadKg: 5, speedMps: 12 })), updatedAt: '2026-10-11T00:00:00.000Z' };
}
export const stationTypes = { hub: '物流集散中心', transfer: '分区起降与接驳站', delivery: '建筑末端交付节点' };

