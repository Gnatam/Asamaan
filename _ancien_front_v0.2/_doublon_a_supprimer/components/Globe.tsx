import { memo, useState } from 'react';

export const Globe=memo(function Globe({caption='Orbites LEO simulées'}:{caption?:string}){
  const [scale,setScale]=useState(1);
  const [orbits,setOrbits]=useState(true);
  return <div className="globe-scene" aria-label="Globe terrestre illustratif et trajectoires orbitales">
    {orbits?<><div className="orb"/><div className="orb b"/><div className="orb c"/></>:null}
    <div className="earth" style={{scale}}><svg viewBox="0 0 360 360" role="img" aria-label="Illustration de la Terre">
      <defs><clipPath id="earth-cut"><circle cx="180" cy="180" r="180"/></clipPath></defs>
      <g clipPath="url(#earth-cut)"><path className="landmass" d="M36 49l32-17 27 12 25-5 42 28 9 26-27 20-13 32-31 7-6 39-25 13-16 28-28-5-13-42-24-25 10-55zM119 216l43-17 39 17 23 36-21 47-22 15-15 42-24-34-8-38-18-31zM208 44l42-10 47 25 27 34 37 12-2 47-34 13-23 27-27-6-19-24-38-13-9-30-28-12zM257 194l35-7 21 26 34 18-20 35-35 1-30-32zM295 295l28-5 25 22-14 37-32-8z"/><path className="clouds" d="M-30 81q100 46 182 19t214-6M-10 178q102-37 204-7t189-1M-5 279q100-35 192-3t193-7"/></g>
    </svg></div>
    <i className="marker"/><i className="marker b"/><i className="marker c"/>
    <div className="globe-tag">◈ SAT-001 · SUIVI<br/><span className="muted tiny">Altitude : 548 km</span></div>
    <div className="scene-legend"><div><span className="sphere-dot"/> Satellites &nbsp;&nbsp;<span className="sphere-dot pink"/> Conjonctions <span className="tiny">· {caption}</span></div><div className="scene-controls"><button aria-label="Masquer ou afficher les orbites" onClick={()=>setOrbits(v=>!v)}>◎</button><button aria-label="Zoom avant" onClick={()=>setScale(v=>Math.min(v+.1,1.3))}>+</button><button aria-label="Zoom arrière" onClick={()=>setScale(v=>Math.max(v-.1,.7))}>−</button></div></div>
  </div>;
});

export function RiskChart(){return <svg className="chart" viewBox="0 0 650 172" preserveAspectRatio="none" role="img" aria-label="Courbe illustrative d’évolution du risque">
  <defs><linearGradient id="riskFill" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#977dff" stopOpacity=".35"/><stop offset="1" stopColor="#977dff" stopOpacity="0"/></linearGradient></defs>
  <g className="gridline"><path d="M38 18H637M38 57H637M38 96H637M38 135H637"/></g><text x="5" y="20">Haut</text><text x="5" y="96">Bas</text><text x="38" y="160">T−48 h</text><text x="318" y="160">T−24 h</text><text x="602" y="160">TCA</text>
  <path d="M38 132L94 129 145 124 203 116 262 110 317 100 380 87 439 77 492 65 550 48 601 31 637 22L637 139H38Z" fill="url(#riskFill)"/>
  <path className="line" d="M38 132L94 129 145 124 203 116 262 110 317 100 380 87 439 77 492 65 550 48 601 31 637 22"/><circle cx="637" cy="22" r="4" fill="#ffccf2"/>
  </svg>}

export function RelativeTrace(){return <div className="orbital-trace"><svg viewBox="0 0 700 280" role="img" aria-label="Géométrie indicative des deux trajectoires lors d’un rapprochement"><g stroke="#2a2a64" strokeDasharray="3 8"><path d="M0 70H700M0 140H700M0 210H700M175 0V280M350 0V280M525 0V280"/></g><path d="M30 238Q270 195 348 140T672 42" stroke="#977dff" strokeWidth="3" fill="none"/><path d="M30 44Q255 115 349 146T672 245" stroke="#ffccf2" strokeWidth="2.5" fill="none" strokeDasharray="8 6"/><circle cx="349" cy="143" r="15" fill="none" stroke="#ffccf2"/><circle cx="349" cy="143" r="4" fill="white"/><text x="375" y="130" fill="#f8dbff">TCA</text><text x="46" y="219" fill="#aa9dff">Primaire</text><text x="46" y="33" fill="#ffc5ee">Secondaire</text></svg></div>}
