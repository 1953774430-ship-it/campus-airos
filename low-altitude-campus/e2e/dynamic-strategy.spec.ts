import { test, expect } from '@playwright/test';
import fs from 'node:fs/promises';

test('Priority-ETA异常演示、暂停锁定、日志重规划、同图跨策略对照与导出', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('/simulation');
  await expect(page.getByRole('heading', { name: '仿真运行', exact: true })).toBeVisible();
  await page.getByText('策略与动态事件配置', { exact: true }).click();
  await page.getByLabel('调度策略', { exact: true }).selectOption('priority-eta');
  await page.getByLabel('合成演示场景').selectOption('closure');
  await page.getByRole('button', { name: '加载独立合成演示' }).click();
  await expect(page.getByLabel('任务集', { exact: true })).toContainText('航路临时关闭');
  await page.getByLabel('播放倍速').selectOption('1');
  await page.getByRole('button', { name: '启动新实验' }).click();
  await page.getByRole('button', { name: '暂停', exact: true }).click();
  await expect(page.getByLabel('调度策略', { exact: true })).toBeDisabled();
  const before = await page.locator('.sim-clock strong').innerText();
  await page.waitForTimeout(150);
  await expect(page.locator('.sim-clock strong')).toHaveText(before);
  const waiting = page.locator('.event-log').getByText('重规划不可达 / 等待', { exact: true });
  for (let i = 0; i < 30 && !(await waiting.count()); i++) {
    await page.getByRole('button', { name: '推进下一事件' }).click();
  }
  await expect(waiting.first()).toBeVisible();
  await page.screenshot({ path: info.outputPath('dynamic-waiting.png'), fullPage: true });
  await page.getByRole('button', { name: '计算至结束' }).click();
  await expect(page.locator('.run-controls')).toContainText('已结束');
  await expect(page.locator('.event-log').getByText('重规划成功', { exact: true }).first()).toBeVisible();
  await page.goto('/evaluation');
  await page.getByText('同图跨策略实验 / 场景管理', { exact: true }).click();
  const region = page.getByRole('region', { name: '跨策略A/B对照' });
  await region.getByRole('button', { name: '运行 FCFS / Priority-ETA 对照' }).click();
  await expect(region).toContainText('COMPARABLE');
  const pending = page.waitForEvent('download');
  await region.getByRole('button', { name: '导出 A/B JSON', exact: true }).click();
  const download = await pending, path = info.outputPath('strategy-comparison.json');
  await download.saveAs(path);
  const result = JSON.parse(await fs.readFile(path, 'utf8'));
  expect(result.valid).toBe(true);
  expect(result.comparisonMode).toBe('strategy');
  expect(result.checks.scenarioEqualForStrategy).toBe(true);
  expect(result.checks.strategyPairAllowed).toBe(true);
  await page.reload();
  await expect(page.getByRole('region', { name: '历史实验管理' }).locator('tbody tr')).toHaveCount(3);
  expect(errors).toEqual([]);
});
