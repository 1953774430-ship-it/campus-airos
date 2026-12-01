import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CAMPUS_IMAGE, DEFAULT_BASEMAP, INITIAL_VIEW, MAP_EXTENT, basemapTransform, validBasemap, zoomView } from '../src/lib/basemap';
test('图片默认预览等比适配，未更改原米制坐标范围', () => {
  const width = CAMPUS_IMAGE.widthPx * DEFAULT_BASEMAP.metersPerPixel, height = CAMPUS_IMAGE.heightPx * DEFAULT_BASEMAP.metersPerPixel;
  assert.ok(Math.abs(width / height - CAMPUS_IMAGE.widthPx / CAMPUS_IMAGE.heightPx) < 1e-12);
  assert.ok(width <= MAP_EXTENT.width + 1e-9 && height <= MAP_EXTENT.height + 1e-9);
  assert.equal(DEFAULT_BASEMAP.xM, (MAP_EXTENT.width - width) / 2);
  assert.deepEqual(INITIAL_VIEW, { x: 0, y: 0, width: 900, height: 550 });
});
test('底图仅使用一个统一缩放值，拒绝无效变换参数', () => {
  assert.equal(basemapTransform({ xM: 20, yM: -5, rotationDeg: 30, metersPerPixel: .2, opacity: 1 }), 'translate(20 -5) rotate(30) scale(0.2)');
  for (const patch of [{ metersPerPixel: 0 }, { metersPerPixel: -1 }, { opacity: 2 }, { xM: NaN }, { rotationDeg: Infinity }]) assert.equal(validBasemap({ ...DEFAULT_BASEMAP, ...patch }), false);
});
test('缩放保持视图中心和纵横比，限制极端缩放，独立于底图配准', () => {
  const zoomed = zoomView(INITIAL_VIEW, .8);
  assert.equal(zoomed.x + zoomed.width / 2, 450); assert.equal(zoomed.y + zoomed.height / 2, 275);
  assert.equal(zoomed.width / zoomed.height, INITIAL_VIEW.width / INITIAL_VIEW.height);
  assert.equal(zoomView(INITIAL_VIEW, .00001).width, 112.5); assert.equal(zoomView(INITIAL_VIEW, 100).width, 3600);
});
