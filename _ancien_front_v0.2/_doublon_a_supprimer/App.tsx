import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useMission } from './hooks/useMission';
import { Layout } from './components/Layout';
import { Dashboard, SatelliteList, SatelliteDetail, ConjunctionList, ConjunctionDetail, AlertsPage, AnalysisPage, ManeuversPage, ViewerPage, ReportsPage, SettingsPage } from './pages/Pages';
import type { MissionData } from './types';
import { createContext, useContext } from 'react';

interface Context { data:MissionData; refresh:()=>Promise<void>; connected:boolean }
const MissionContext=createContext<Context|null>(null);
export function useMissionContext(){const value=useContext(MissionContext);if(!value)throw new Error('Mission context not mounted');return value}

function AppRoutes(){
  const mission=useMission();
  const location=useLocation();
  return <MissionContext.Provider value={{data:mission.data,refresh:()=>mission.refresh(),connected:mission.connected}}>
    <div className="route-shell">
      {mission.loading?<div className="page-loader"><div className="loader-orbit"><i/></div><span>Connexion au centre de mission…</span></div>:null}
      <Routes location={location} key={location.pathname}>
        <Route element={<Layout connected={mission.connected} source={mission.data.source} lastEvent={mission.lastEvent}/> }>
          <Route index element={<Dashboard/>}/>
          <Route path="satellites" element={<SatelliteList/>}/>
          <Route path="satellites/:id" element={<SatelliteDetail/>}/>
          <Route path="conjunctions" element={<ConjunctionList/>}/>
          <Route path="conjunctions/:id" element={<ConjunctionDetail/>}/>
          <Route path="alerts" element={<AlertsPage/>}/>
          <Route path="analysis" element={<AnalysisPage/>}/>
          <Route path="maneuvers" element={<ManeuversPage/>}/>
          <Route path="viewer" element={<ViewerPage/>}/>
          <Route path="reports" element={<ReportsPage/>}/>
          <Route path="settings" element={<SettingsPage/>}/>
          <Route path="*" element={<Navigate to="/" replace/>}/>
        </Route>
      </Routes>
    </div>
  </MissionContext.Provider>;
}

// HashRouter garde les routes fonctionnelles sur un hébergement statique sans réécriture serveur.
export default function App(){return <HashRouter><AppRoutes/></HashRouter>}
