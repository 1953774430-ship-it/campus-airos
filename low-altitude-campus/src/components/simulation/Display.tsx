import {taskLabels,droneLabels} from '@/lib/simulation/presentation';
export function StatusTag({status,label}:{status:string;label?:string}){
 const tone=['completed','idle','ended'].includes(status)?'good':['failed','aborted'].includes(status)?'bad':['queued','waiting_service','waiting_route','scheduled'].includes(status)?'wait':'active';
 return <span className={'status-tag '+tone}>{label??({...taskLabels,...droneLabels} as Record<string,string>)[status]??status}</span>;
}
export function clockLabel(ms:number){const secs=Math.floor(ms/1000);return [Math.floor(secs/3600),Math.floor(secs/60)%60,secs%60].map(v=>String(v).padStart(2,'0')).join(':');}

