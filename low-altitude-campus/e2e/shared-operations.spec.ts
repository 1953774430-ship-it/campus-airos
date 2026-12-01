import {test,expect} from '@playwright/test';
test('共享匿名任务→FCFS→评价、唯一底图与面板折叠',async({page},info)=>{
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/tasks');await expect(page.getByRole('heading',{name:'任务调度',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'添加任务',exact:true}).click();
  await page.getByLabel('匿名需求方 ID',{exact:true}).fill('anon-teacher-02');await page.getByLabel('需求方类别',{exact:true}).selectOption('teacher');await page.getByLabel('服务类型',{exact:true}).selectOption('document');await page.getByLabel('提交时刻',{exact:true}).fill('300');await page.getByRole('button',{name:'添加任务',exact:true}).click();
  await expect(page.locator('.tasks-page')).toContainText('anon-teacher-02');
  await page.goto('/simulation');await page.getByRole('button',{name:'启动新实验',exact:true}).click();await page.getByRole('button',{name:'暂停',exact:true}).click();await page.getByRole('button',{name:'推进下一事件',exact:true}).click();await page.getByText('共享机队 / 服务对象',{exact:true}).click();await expect(page.locator('.drone-card').first()).toContainText('anon-student-01');await page.getByRole('button',{name:'计算至结束',exact:true}).click();
  await page.goto('/evaluation');await page.getByText('单次实验成果与共享运营分析',{exact:true}).click();await expect(page.locator('.shared-analysis').first()).toContainText('学生');await expect(page.locator('.shared-analysis').first()).toContainText('教师');await page.reload();await page.getByText('单次实验成果与共享运营分析',{exact:true}).click();await expect(page.locator('.shared-analysis').first()).toContainText('2 / 2');
  await page.goto('/planning');await page.getByRole('button',{name:'原始规划底图',exact:true}).click();await expect(page.locator('[data-layer="basemap"]')).toHaveAttribute('href',/^\/maps\/campus-base\.png/);await expect(page.getByRole('button',{name:'示意底图',exact:true})).toHaveCount(0);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();await page.getByRole('button',{name:'收起右侧面板',exact:true}).click();await expect(page.getByRole('button',{name:'展开右侧面板',exact:true})).toBeVisible();await page.screenshot({path:info.outputPath('shared-planning.png'),fullPage:true});
});
