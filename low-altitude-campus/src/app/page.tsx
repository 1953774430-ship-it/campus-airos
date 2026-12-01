import { redirect } from 'next/navigation';
// 页面依赖浏览器本地存储初始化，不声明即时渲染。
export const instant = false;
export default function Home() { redirect('/planning'); }
