import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Activity, Bell, ChartNoAxesColumnIncreasing, CircleAlert, Compass, Gauge, GitCompareArrows, Orbit, Satellite, Settings, WandSparkles } from 'lucide-react';
import type { EventMessage } from '../types';

const links=[
  {to:'/',label:'Tableau de bord',icon:Gauge},{to:'/satellites',label:'Satellites',icon:Satellite},
  {to:'/conjunctions',label:'Conjonctions',icon:Orbit},{to:'/alerts',label:'Alertes',icon:CircleAlert},
  {to:'/analysis',label:'Analyse multimodale',icon:Activity},{to:'/maneuvers',label:'Manœuvres',icon:GitCompareArrows},
  {to:'/viewer',label:'Visualisation 3D',icon:Compass},{to:'/reports',label:'Rapports',icon:ChartNoAxesColumnIncreasing}
];

export function Layout({connected,source,lastEvent}:{connected:boolean;source:'api'|'demo';lastEvent:EventMessage|null}){
  const location=useLocation();
  const [clock,setClock]=useState('');
  const [toast,setToast]=useState<string|null>(null);
  useEffect(()=>{const update=()=>setClock(new Date().toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit',timeZone:'UTC'}));update();const timer=setInterval(update,30000);return()=>clearInterval(timer)},[]);
  useEffect(()=>{if(lastEvent?.type==='maneuver.evaluated'||lastEvent?.type==='alert.updated'){setToast(`Événement reçu : ${lastEvent.type}`);const timer=setTimeout(()=>setToast(null),3000);return()=>clearTimeout(timer)}},[lastEvent]);
  const current=links.find(l=>l.to===location.pathname)||{label:location.pathname.includes('satellites')?'Satellites':location.pathname.includes('conjunctions')?'Conjonctions':'Mission Control'};
  return <div className="shell"><aside className="sidebar"><Link to="/" className="brand" style={{textDecoration:'none',color:'inherit'}}><div className="brand-icon"><WandSparkles size={24}/></div><div className="brand-word"><strong>SORA</strong><small>MISSION CONTROL</small></div></Link><div className="menu-label">ESPACE DE TRAVAIL</div><nav className="nav" aria-label="Navigation principale">{links.map(({to,label,icon:Icon})=><NavLink key={to} end={to==='/'} className={({isActive})=>`nav-link ${isActive?'active':''}`} to={to} title={label}><Icon className="nav-symbol" size={18}/><span className="nav-text">{label}</span></NavLink>)}</nav><div className="sidebar-bottom"><div className="menu-label">SYSTÈME</div><NavLink to="/settings" className={({isActive})=>`nav-link ${isActive?'active':''}`} title="Paramètres"><Settings className="nav-symbol" size={18}/><span className="nav-text">Paramètres</span></NavLink><div className="side-status"><div><span className="pulse"/><strong>{source==='api'?'API locale':'Mode démonstration'}</strong></div><small>{connected?'WebSocket connecté':'Données simulées · hors ligne'}</small></div><div className="identity"><div className="avatar">SO</div><div className="profile-text"><strong>Opérateur SORA</strong><small>Profil de démonstration</small></div></div></div></aside><main className="main"><header className="topbar"><div className="breadcrumb">SORA <span>/</span> <b>{current.label}</b></div><div className="top-right"><span className="simulation-indicator"><span className="pulse"/> {connected?'FLUX TEMPS RÉEL':'SIMULATION DÉMO'}</span><span className="clock">{clock} UTC</span><button className="header-icon" aria-label="Afficher les notifications" onClick={()=>setToast('Les alertes sont consultables dans la page Alertes.')}><Bell size={17}/><i/></button><div className="avatar mini">SO</div></div></header><div className="page-content" key={location.pathname}><Outlet/></div><footer className="footer"><span>SORA — SAFE ORBIT RISK ASSESSMENT</span><span>PROTOTYPE ACADÉMIQUE · AUCUNE DONNÉE ORBITALE RÉELLE</span></footer></main>{toast?<div role="status" className="toast visible">{toast}</div>:null}</div>;
}
