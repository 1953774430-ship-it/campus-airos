export const MAP_EXTENT = { width: 900, height: 550 };
export const CAMPUS_IMAGE = { href: '/maps/campus-base.png?v=landscape-v6', widthPx: 4724, heightPx: 3543 };
export interface BasemapTransform { xM: number; yM: number; metersPerPixel: number; rotationDeg: number; opacity: number }
const fitScale = Math.min(MAP_EXTENT.width / CAMPUS_IMAGE.widthPx, MAP_EXTENT.height / CAMPUS_IMAGE.heightPx);
/** 仅等比居中预览；不能据此推断图片的真实米制尺度。旋转原点为图片左上角。 */
export const DEFAULT_BASEMAP: BasemapTransform = { xM: (MAP_EXTENT.width - CAMPUS_IMAGE.widthPx * fitScale) / 2, yM: 0, metersPerPixel: fitScale, rotationDeg: 0, opacity: 1 };
export function validBasemap(t: BasemapTransform) { return Object.values(t).every(Number.isFinite) && t.metersPerPixel > 0 && t.opacity >= 0 && t.opacity <= 1; }
export function basemapTransform(t: BasemapTransform) { return `translate(${t.xM} ${t.yM}) rotate(${t.rotationDeg}) scale(${t.metersPerPixel})`; }
export interface MapView { x: number; y: number; width: number; height: number }
export const INITIAL_VIEW: MapView = { x: 0, y: 0, ...MAP_EXTENT };
export function zoomView(view: MapView, factor: number): MapView {
  const width = Math.max(112.5, Math.min(3600, view.width * factor)), height = width * view.height / view.width;
  return { x: view.x + (view.width - width) / 2, y: view.y + (view.height - height) / 2, width, height };
}

/** Camera cover fit from actual raster dimensions; never modifies model coordinates. */
export function coverImageView(t:BasemapTransform,image:{width:number;height:number},container:{width:number;height:number}):MapView {
 const w=image.width*t.metersPerPixel,h=image.height*t.metersPerPixel,a=t.rotationDeg*Math.PI/180,c=Math.abs(Math.cos(a)),s=Math.abs(Math.sin(a));
 const cw=Math.max(1,container.width),ch=Math.max(1,container.height),factor=Math.min(w/(cw*c+ch*s),h/(cw*s+ch*c));
 const cx=t.xM+(w*Math.cos(a)-h*Math.sin(a))/2,cy=t.yM+(w*Math.sin(a)+h*Math.cos(a))/2;
 return {x:cx-cw*factor/2,y:cy-ch*factor/2,width:cw*factor,height:ch*factor};
}

