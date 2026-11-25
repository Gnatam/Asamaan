import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { RiskLevel } from '../types';

export function PageHeading({eyebrow,title,subtitle,action}:{eyebrow:string;title:string;subtitle:string;action?:ReactNode}){
  return <div className="page-heading"><div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1><p className="subtext">{subtitle}</p></div>{action?<div className="actions">{action}</div>:null}</div>;
}
export function Card({title,subtitle,action,children,className=''}:{title:string;subtitle?:string;action?:ReactNode;children:ReactNode;className?:string}){
  return <article className={`card ${className}`}><div className="card-header"><div><h2>{title}</h2>{subtitle?<p className="caption">{subtitle}</p>:null}</div>{action}</div>{children}</article>;
}
export function Badge({level,text}:{level:RiskLevel|'ok'|'moderate';text?:string}){
  const labels={low:'Faible',medium:'Modéré',high:'Élevé',critical:'Critique',ok:'Traité',moderate:'En cours'};
  return <span className={`badge ${level}`}>{text??labels[level]}</span>;
}
export function Stats({items}:{items:{label:string;value:string|number;note:string;symbol:string;pink?:boolean}[]}){
  return <div className="stats">{items.map((item)=><div className="stat" key={item.label}><div className="stat-label">{item.label}<span>{item.symbol}</span></div><div className={`stat-num ${item.pink?'pink-text':''}`}>{item.value}</div><div className="stat-note">{item.note}</div></div>)}</div>;
}
export function KV({items}:{items:[string,ReactNode][]}){
  return <div>{items.map(([name,value])=><div className="kv" key={name}><span>{name}</span><strong>{value}</strong></div>)}</div>;
}
export function Table({columns,rows}:{columns:string[];rows:ReactNode[][]}){
  return <div className="table-wrap"><table className="data-table"><thead><tr>{columns.map(c=><th key={c}>{c}</th>)}</tr></thead><tbody>{rows.length?rows.map((row,i)=><tr key={i}>{row.map((cell,j)=><td key={j}>{cell}</td>)}</tr>):<tr><td colSpan={columns.length} className="empty-state">Aucun résultat.</td></tr>}</tbody></table></div>;
}
export function RouteLink({to,children}:{to:string;children:ReactNode}){return <Link className="link" to={to}>{children}</Link>}
export const pcText=(pc:number)=>pc.toExponential(2).replace('e-',' × 10^-').replace('e+',' × 10^+');
export const tcaText=(tca:string)=>{const hours=Math.max(0,(new Date(tca).getTime()-Date.now())/3600000);return `${String(Math.floor(hours)).padStart(2,'0')} h ${String(Math.floor(hours%1*60)).padStart(2,'0')} min`};
export function downloadCSV(name:string,columns:string[],rows:(string|number)[][]){
  const csv=[columns,...rows].map(row=>row.map(v=>`"${String(v).replaceAll('"','""')}"`).join(';')).join('\r\n');
  const blob=new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'});
  const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1200);
}
