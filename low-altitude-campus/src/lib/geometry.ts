import type { Position } from './types';
// 与空间组件使用同一校园边界；本地 XY，单位米。
export const campusBoundary: Position[] = [{ x: 45, y: 55 }, { x: 850, y: 55 }, { x: 870, y: 485 }, { x: 55, y: 510 }];
export function distance(a: Position, b: Position) { return Math.hypot(a.x - b.x, a.y - b.y); }
function closestOnSegment(p: Position, a: Position, b: Position): Position {
  const dx = b.x - a.x, dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)));
  return { x: a.x + t * dx, y: a.y + t * dy };
}
export function isInCampus(p: Position): boolean {
  if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return false;
  let inside = false;
  for (let i = 0, j = campusBoundary.length - 1; i < campusBoundary.length; j = i++) {
    const a = campusBoundary[j], b = campusBoundary[i];
    if (distance(p, closestOnSegment(p, a, b)) < 1e-7) return true;
    if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
export function constrainToCampus(p: Position): Position {
  if (isInCampus(p)) return p;
  const candidates = campusBoundary.map((a, i) => closestOnSegment(p, a, campusBoundary[(i + 1) % campusBoundary.length]));
  return candidates.reduce((best, point) => distance(p, point) < distance(p, best) ? point : best);
}
