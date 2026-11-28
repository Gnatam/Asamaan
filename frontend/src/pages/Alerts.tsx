import { Link } from 'react-router-dom';
import { useMission } from '../state/mission';
import { useSession, useUser } from '../state/session';
import { CAN } from '../lib/roles';
import { dateTime, tcaText } from '../lib/format';
import { Chip, DataTable, MetricStrip, OrbitLoader, PageHeader, Panel, RiskChip, Spinner } from '../components/ui';
import { useBusy } from './parts';

const STATUS = { new: ['Nouvelle', 'tone-dawn'], acknowledged: ['Prise en charge', 'tone-cyan'], closed: ['Close', 'tone-ok'] } as const;

export function AlertsPage() {
  const user = useUser();
  const { backend } = useSession();
  const { data, run } = useMission();
  const { busy, wrap } = useBusy();
  if (!data) return <OrbitLoader label="Chargement des alertes" />;
  const order = { new: 0, acknowledged: 1, closed: 2 };
  const alerts = [...data.alerts].sort((a, b) => order[a.status] - order[b.status]);

  return (
    <>
      <PageHeader title="Alertes" lead={CAN.acknowledge(user.role)
        ? 'Prenez en charge les alertes pour signaler à l’équipe qu’elles sont suivies.'
        : 'Consultation des alertes en cours. La prise en charge revient à la veille et à l’analyse.'} />
      <MetricStrip items={[
        { label: 'Nouvelles', value: data.alerts.filter((a) => a.status === 'new').length, tone: 'tone-dawn' },
        { label: 'Prises en charge', value: data.alerts.filter((a) => a.status === 'acknowledged').length },
        { label: 'Closes', value: data.alerts.filter((a) => a.status === 'closed').length, note: 'Après manœuvre exécutée', tone: 'tone-ok' },
        { label: 'Critiques ouvertes', value: data.overview.critical_alerts, tone: 'risk-critical' },
      ]} />
      <Panel flush className="mt">
        <DataTable
          columns={['Alerte', 'Conjonction', 'Sévérité', 'TCA dans', 'État', 'Suivie par', '']}
          rows={alerts.map((a) => {
            const c = data.conjunctions.find((x) => x.id === a.conjunction_id);
            return [
              <span className="mono">{a.id}</span>,
              <Link className="link" to={`/conjunctions/${a.conjunction_id}`}>{c ? `${c.primary_id} / ${c.secondary_id}` : a.conjunction_id}</Link>,
              <RiskChip level={a.severity} />,
              c ? tcaText(c.tca) : '-',
              <Chip tone={STATUS[a.status][1]}>{STATUS[a.status][0]}</Chip>,
              a.acknowledged_by ?? <span className="faint">{dateTime(a.created_at)}</span>,
              CAN.acknowledge(user.role) && a.status === 'new' ? (
                <button className="btn btn-sm" disabled={busy === a.id}
                  onClick={() => wrap(a.id, () => run(() => backend!.acknowledge(a.id), `Alerte ${a.id} prise en charge`))}>
                  {busy === a.id ? <Spinner /> : null} Prendre en charge
                </button>
              ) : null,
            ];
          })}
          empty="Aucune alerte dans ce scénario."
        />
      </Panel>
    </>
  );
}
