import type { Metadata } from 'next';
import Shell from '@/components/Shell';
import './globals.css';
export const metadata: Metadata = { title: '低空智联 Campus AirOS', description: '未来校园低空基础设施规划与智能运力仿真平台' };
export default function RootLayout({ children }: { children: React.ReactNode }) { return <html lang="zh-CN"><body><Shell>{children}</Shell></body></html>; }
