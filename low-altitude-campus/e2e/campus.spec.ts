import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs/promises';

async function ready(page: Page, route: string, title?: string) {
  await page.goto(route);
  await expect(page.getByLabel('当前方案')).toBeEnabled();
  if (title) await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
  else await expect(page.getByRole('button', { name: '新建 GIS 方案', exact: true })).toBeEnabled();
}
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
}
async function copyB(page: Page) {
  await ready(page, '/planning');
  await page.getByRole('button', { name: '复制为新方案', exact: true }).click();
  await page.getByLabel('新方案名称').fill('回归候选方案B');
  await page.getByRole('button', { name: '创建并切换' }).click();
  await expect(page.getByLabel('当前方案')).toContainText('回归候选方案B');
}
async function tasks(page: Page, count = 5) {
  await ready(page, '/tasks', '任务调度');
  await page.getByRole('button', { name: '批量生成', exact: true }).click();
  await page.getByLabel('批量数量').fill(String(count));
  await page.getByLabel('提交间隔', { exact: true }).fill('0');
  await page.getByRole('button', { name: '生成合成任务集' }).click();
  await expect(page.getByText('已生成并保存独立合成任务集。')).toBeVisible();
  await ready(page, '/simulation', '仿真运行');
}
async function finish(page: Page) {
  await page.getByRole('button', { name: '计算至结束' }).click();
  await expect(page.locator('.run-controls')).toContainText('已结束');
}
async function downloadJson(page: Page, button: string, path: string) {
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: button, exact: true }).last().click();
  const download = await pending;
  await download.saveAs(path);
  return JSON.parse(await fs.readFile(path, 'utf8'));
}

test('首页、四主路由、GIS图层与属性、效果图和桌面布局', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await ready(page, '/');
  await expect(page).toHaveURL(/\/planning$/);
  const buildings = page.locator('[data-gis-layer="buildings"] [role="button"]');
  expect(await buildings.count()).toBeGreaterThan(0);
  await buildings.first().focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.gis-inspector')).toContainText(/OSM|osm/);
  const buildingLayer = page.getByRole('checkbox', { name: 'GIS 建筑', exact: true });
  await buildingLayer.uncheck();
  await expect(buildings).toHaveCount(0);
  await buildingLayer.check();
  await page.getByRole('button', { name: '原始规划底图', exact: true }).click();
  await expect(page.locator('[data-layer="basemap"]')).toHaveAttribute('href', /^\/maps\/campus-base\.png/);
  await expect(page.locator('[data-layer="basemap"]')).toBeVisible();
  await page.screenshot({ path: info.outputPath('planning.png'), fullPage: true });
  await noOverflow(page);
  for (const [route, title, nav] of [
    ['/tasks', '任务调度', '02任务调度'],
    ['/simulation', '仿真运行', '03仿真运行'],
    ['/evaluation', '方案评价', '04方案评价'],
  ]) {
    await page.getByRole('link', { name: nav, exact: true }).click();
    await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: nav, exact: true })).toHaveAttribute('aria-current', 'page');
    await noOverflow(page);
    await page.screenshot({ path: info.outputPath(route.slice(1) + '.png'), fullPage: true });
  }
  await ready(page, '/overview', '校园总览');
  await expect(page.locator('[data-layer="stations"] [role="button"]')).toHaveCount(6);
  await page.getByRole('button', { name: '设施 物流集散中心起降点', exact: true }).click();
  await expect(page.getByRole('heading', { name: '物流集散中心起降点', exact: true })).toBeVisible();
  await page.getByLabel('候选低空设施', { exact: true }).uncheck();
  await expect(page.locator('[data-layer="stations"]')).toHaveCount(0);
  await page.getByLabel('候选低空设施', { exact: true }).check();
  await page.getByLabel('服务范围 / 示意范围').check();
  await expect(page.locator('[data-layer="ranges"] circle')).toHaveCount(3);
  await page.getByRole('button', { name: /现状基础/ }).click();
  await expect(page.locator('[data-layer="stations"] [role="button"]')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('共享任务、暂停单步、无人机位置、实验导出、规划A/B及历史管理', async ({ page }, info) => {
  await tasks(page);
  await page.getByLabel('运行时长', { exact: true }).fill('300');
  for (const label of ['装货', '卸货', '中间接驳', '末端交付']) await page.getByLabel(label, { exact: true }).fill('1');
  await page.getByRole('button', { name: '应用参数', exact: true }).click();
  await page.getByLabel('播放倍速').selectOption('1');
  await page.getByRole('button', { name: '启动新实验' }).click();
  await page.getByRole('button', { name: '暂停', exact: true }).click();
  const clock = page.locator('.sim-clock strong'), paused = await clock.innerText();
  await page.waitForTimeout(150);
  await expect(clock).toHaveText(paused);
  await page.getByRole('button', { name: '推进下一事件' }).click();
  await expect(clock).not.toHaveText(paused);
  const marker = page.locator('[data-layer="run-paths"] g').first();
  const before = await marker.getAttribute('transform');
  await page.getByRole('button', { name: '继续', exact: true }).click();
  await expect.poll(() => marker.getAttribute('transform')).not.toBe(before);
  await page.getByRole('button', { name: '暂停', exact: true }).click();
  await page.screenshot({ path: info.outputPath('flight.png'), fullPage: true });
  await finish(page);
  await page.getByText('运行指标 / 实验导出', { exact: true }).click();
  const exported = await downloadJson(page, '导出完整 JSON', info.outputPath('experiment.json'));
  expect(exported.run.result.completedTasks).toBe(5);
  expect(exported.run.eventLog.length).toBeGreaterThan(10);
  expect(exported.run.input.scenarioSnapshot.id).toBe('scenario-a');
  await copyB(page);
  await ready(page, '/evaluation', '方案评价');
  await page.getByText('规划方案比较与配对实验', { exact: true }).click();
  await page.getByLabel('方案 A', { exact: true }).selectOption('scenario-a');
  await page.getByRole('button', { name: '按相同输入运行 A / B' }).click();
  await expect(page.getByText('COMPARABLE', { exact: true }).last()).toBeVisible();
  const report = await downloadJson(page, '导出 A/B JSON', info.outputPath('comparison.json'));
  expect(report.valid).toBe(true);
  const history = page.getByRole('region', { name: '历史实验管理' });
  await expect(history.locator('tbody tr')).toHaveCount(3);
  await page.reload();
  await expect(history.locator('tbody tr')).toHaveCount(3);
  await history.getByRole('button', { name: /查看实验/ }).first().click();
  const detail = page.getByRole('dialog', { name: '历史实验详情' });
  await detail.getByLabel('实验名称').fill('回归实验');
  await detail.getByRole('button', { name: '保存实验名称' }).click();
  await detail.getByRole('button', { name: '关闭详情' }).click();
  await expect(history).toContainText('回归实验');
  await history.getByRole('button', { name: /删除实验/ }).first().click();
  await page.getByRole('button', { name: '取消删除', exact: true }).click();
  await expect(history.locator('tbody tr')).toHaveCount(3);
  await history.getByRole('button', { name: '清理全部历史' }).click();
  await page.getByRole('button', { name: '确认删除实验', exact: true }).click();
  await page.reload();
  await expect(page.getByRole('heading', { name: '无历史实验' })).toBeVisible();
});

test('非法重量拦截、超载失败、中止及不可比结果', async ({ page }, info) => {
  await ready(page, '/tasks', '任务调度');
  await page.getByLabel('任务重量').fill('0');
  await page.getByRole('button', { name: '添加任务', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('重量必须为正数');
  await page.getByLabel('任务重量').fill('8');
  await expect(page.getByText(/当前机队无法承载/)).toBeVisible();
  await page.getByRole('button', { name: '添加任务', exact: true }).click();
  await ready(page, '/simulation', '仿真运行');
  await page.getByRole('button', { name: '启动新实验' }).click();
  await expect(page.getByText('无满足载重的无人机', { exact: true }).first()).toBeVisible();
  page.once('dialog', d => d.accept());
  await page.getByRole('button', { name: '中止', exact: true }).click();
  await expect(page.locator('.run-controls')).toContainText('已中止');
  await copyB(page);
  await ready(page, '/evaluation', '方案评价');
  await page.getByText('规划方案比较与配对实验', { exact: true }).click();
  await page.getByLabel('方案 A', { exact: true }).selectOption('scenario-a');
  await page.getByRole('button', { name: '按相同输入运行 A / B' }).click();
  const select = page.getByLabel('方案A实验');
  const first = await select.locator('option').first().getAttribute('value');
  await select.selectOption(first!);
  const report = await downloadJson(page, '导出 A/B JSON', info.outputPath('invalid-comparison.json'));
  expect(report.valid).toBe(false);
  expect(report.metrics.every((m: { deltaBMinusA: unknown }) => m.deltaBMinusA === null)).toBe(true);
});

test('GIS方案新增、拖动、连接、机队配置、保存刷新及级联删除', async ({ page }, info) => {
  await ready(page, '/planning');
  await page.getByRole('button', { name: '新建 GIS 方案', exact: true }).click();
  await page.getByLabel('新方案名称').fill('回归GIS方案');
  await page.getByRole('button', { name: '创建并切换' }).click();
  const svg = page.getByRole('group', { name: 'GIS 校园规划地图', exact: true });
  const box = await svg.boundingBox();
  expect(box).not.toBeNull();
  for (const [index, type, name] of [[0, 'hub', '回归集散中心'], [1, 'delivery', '回归交付节点']] as const) {
    await page.getByRole('button', { name: '新建设施', exact: true }).click();
    await page.getByLabel('新建设施类型').selectOption(type);
    await page.mouse.click(box!.x + box!.width * (.43 + index * .22), box!.y + box!.height * .68);
    await page.getByLabel('设施名称', { exact: true }).fill(name);
  }
  const station = page.getByRole('button', { name: '设施 回归交付节点', exact: true });
  const circle = station.locator('circle').first();
  const before = await circle.getAttribute('cx');
  await page.getByRole('button', { name: '移动', exact: true }).click();
  const point = await circle.boundingBox();
  await page.mouse.move(point!.x + point!.width / 2, point!.y + point!.height / 2);
  await page.mouse.down();
  await page.mouse.move(point!.x + point!.width / 2 + 25, point!.y + point!.height / 2 - 20, { steps: 8 });
  await page.mouse.up();
  await expect(circle).not.toHaveAttribute('cx', before!);
  await page.getByRole('button', { name: '连接航路', exact: true }).first().click();
  await page.getByRole('button', { name: '设施 回归集散中心', exact: true }).click();
  await station.click();
  await page.getByRole('button', { name: '关闭航路', exact: true }).click();
  await page.getByRole('button', { name: '启用航路', exact: true }).click();
  await page.getByRole('button', { name: '设施 回归集散中心', exact: true }).click();
  await page.getByRole('button', { name: '配置3架模拟机队', exact: true }).click();
  await page.getByRole('button', { name: '保存方案', exact: true }).click();
  await page.reload();
  const data = await page.evaluate(() => JSON.parse(localStorage.getItem('campus-airos:planning:v1')!));
  const saved = data.scenarios.find((s: { id: string }) => s.id === data.selectedId);
  expect(saved.stations).toHaveLength(2);
  expect(saved.corridors).toHaveLength(1);
  expect(saved.drones).toHaveLength(3);
  expect(saved.coordinateReference.kind).toBe('gis-local');
  await page.screenshot({ path: info.outputPath('gis-edited.png'), fullPage: true });
  await station.click();
  await page.getByRole('button', { name: '删除设施', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('1 条关联航路');
  await page.getByRole('button', { name: '取消删除', exact: true }).click();
  await page.getByRole('button', { name: '删除设施', exact: true }).click();
  await page.getByRole('button', { name: '确认删除', exact: true }).click();
  await page.getByRole('button', { name: '保存方案', exact: true }).click();
  await expect(page.getByRole('dialog', { name: '存在规划网络警告' })).toBeVisible();
  await page.getByRole('button', { name: '确认警告并保存', exact: true }).click();
  await page.reload();
  await expect(station).toHaveCount(0);
  await expect(page.getByRole('button', { name: '设施 回归集散中心', exact: true })).toBeVisible();
});

test('关闭航路、不可达任务失败和CSV真实导出', async ({ page }, info) => {
  await copyB(page);
  await page.locator('.corridor-list button').filter({ hasText: '北区起降与接驳站 ↔ 一号楼末端交付节点' }).click();
  await page.getByRole('button', { name: '关闭航路', exact: true }).click();
  await page.getByRole('button', { name: '保存方案', exact: true }).click();
  await page.getByRole('button', { name: '确认警告并保存', exact: true }).click();
  await ready(page, '/tasks', '任务调度');
  await expect(page.getByText(/当前无配送路径/)).toBeVisible();
  await page.getByRole('button', { name: '添加任务', exact: true }).click();
  await ready(page, '/simulation', '仿真运行');
  await page.getByRole('button', { name: '启动新实验' }).click();
  await expect(page.getByText('无可达配送路径', { exact: true }).first()).toBeVisible();
  await finish(page);
  await page.getByText('运行指标 / 实验导出', { exact: true }).click();
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出任务 CSV', exact: true }).click();
  const download = await pending, path = info.outputPath('failed-tasks.csv');
  await download.saveAs(path);
  const bytes = await fs.readFile(path);
  expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  expect(bytes.toString('utf8')).toContain('无可达配送路径');
});
