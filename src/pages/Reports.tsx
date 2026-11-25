import { Download } from 'lucide-react';
import { useMission } from '../state/mission';
import { useUser } from '../state/session';
import { CAN } from '../lib/roles';
import { downloadCSV, RISK_LABEL, WORKFLOW_LABEL, fr } from '../lib/format';
import { MetricStrip, OrbitLoader, PageHeader, Panel } from '../components/ui';
import { AuditFeed, FleetRisk, useAudit } from './parts';
import { ManeuverTable } from './Maneuvers';

export function ReportsPage() {
  const user = useUser();
  const { data } = useMission();
  const audit = useAudit(CAN.audit(user.role), data?.overview.updated_at);
  if (!data) return <OrbitLoader label="Préparation des rapports" />;

  const executed = data.maneuvers.filter((m) => m.workflow === 'executed');
  const totalDv = executed.reduce((s, m) => s + m.delta_v_mps, 0);
  const exports = [
    { name: 'Conjonctions', detail: `${data.conjunctions.length} événements, Pc et TCA`, run: () => downloadCSV('asamaan_conjonctions.csv', ['Référence', 'Primaire', 'Secondaire', 'TCA (UTC)', 'Distance (m)', 'Pc', 'Risque', 'Statut'], data.conjunctions.map((c) => [c.id, c.primary_id, c.secondary_id, c.tca, c.miss_distance_m, c.pc, RISK_LABEL[c.risk_level], c.status])) },
    { name: 'Catalogue', detail: `${data.objects.length} objets et leurs paramètres`, run: () => downloadCSV('asamaan_catalogue.csv', ['Identifiant', 'Nom', 'Type', 'Altitude (km)', 'Inclinaison (°)', 'Vitesse (km/s)'], data.objects.map((o) => [o.id, o.name, o.kind, o.altitude_km, o.inclination_deg, o.velocity_kms])) },
    { name: 'Alertes', detail: `${data.alerts.length} alertes et leur suivi`, run: () => downloadCSV('asamaan_alertes.csv', ['Alerte', 'Conjonction', 'Sévérité', 'État', 'Suivie par'], data.alerts.map((a) => [a.id, a.conjunction_id, RISK_LABEL[a.severity], a.status, a.acknowledged_by ?? ''])) },
    { name: 'Manœuvres', detail: `${data.maneuvers.length} scénarios et décisions`, run: () => downloadCSV('asamaan_manoeuvres.csv', ['Identifiant', 'Conjonction', 'Satellite', 'Δv (m/s)', 'Pc avant', 'Pc après', 'État', 'Auteur'], data.maneuvers.map((m) => [m.id, m.conjunction_id, m.satellite_id, m.delta_v_mps, m.before_pc, m.after_pc, WORKFLOW_LABEL[m.workflow], m.created_by])) },
  ];

  return (
    <>
      <PageHeader title="Rapports de mission" lead="Synthèse du scénario en cours et exports CSV pour l’analyse dans Excel ou Python. Toutes les valeurs sont simulées." />
      <MetricStrip items={[
        { label: 'Manœuvres exécutées', value: executed.length },
        { label: 'Δv consommé', value: `${fr(totalDv, 2)} m/s`, note: 'Somme des manœuvres exécutées' },
        { label: 'Conjonctions traitées', value: data.conjunctions.filter((c) => c.status === 'mitigated').length, tone: 'tone-ok' },
        { label: 'Rejets', value: data.maneuvers.filter((m) => m.workflow === 'rejected').length },
      ]} />
      <div className="grid-3 mt">
        <Panel title="Exports" className="span-2">
          <ul className="exports">
            {exports.map((e) => (
              <li key={e.name}>
                <div><strong>{e.name}</strong><p className="small muted">{e.detail}</p></div>
                <button className="btn btn-sm" onClick={e.run}><Download size={14} /> Télécharger le CSV</button>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Risque de la flotte"><FleetRisk data={data} /></Panel>
      </div>
      <div className="grid-3 mt">
        <Panel title="Manœuvres" flush className={CAN.audit(user.role) ? 'span-2' : 'span-3'}><ManeuverTable items={data.maneuvers} /></Panel>
        {CAN.audit(user.role) ? <Panel title="Journal des décisions"><AuditFeed entries={audit} limit={10} /></Panel> : null}
      </div>
    </>
  );
}
