import { useNavigate } from 'react-router-dom';
import type { CdmPoint, Conjunction, SpaceObject } from '../types';
import { fr, hoursUntil, pcText } from '../lib/format';

/* ----------------------------------------------------------------------------
 * Frise des approches : chaque conjonction placée à son TCA, hauteur ∝ log(Pc).
 * -------------------------------------------------------------------------- */
export function TcaTimeline({ conjunctions, horizon = 24 }: { conjunctions: Conjunction[]; horizon?: number }) {
  const navigate = useNavigate();
  const items = conjunctions
    .map((c) => ({ c, h: hoursUntil(c.tca) }))
    .filter(({ h }) => h > 0 && h <= horizon)
    .sort((a, b) => a.h - b.h);
  const ticks = Array.from({ length: horizon / 6 + 1 }, (_, i) => i * 6);
  return (
    <div className="timeline" role="list" aria-label={`Conjonctions des ${horizon} prochaines heures`}>
      <div className="timeline-plot">
        <div className="timeline-threshold" style={{ bottom: `${stem(1e-4)}%` }}><span>Seuil de manœuvre 10⁻⁴</span></div>
        {items.map(({ c, h }) => (
          <button
            key={c.id}
            role="listitem"
            className={`timeline-event risk-${c.risk_level} ${c.status === 'mitigated' ? 'is-mitigated' : ''}`}
            style={{ left: `${(h / horizon) * 100}%`, height: `${stem(c.pc)}%` }}
            onClick={() => navigate(`/conjunctions/${c.id}`)}
            aria-label={`${c.primary_id} et ${c.secondary_id}, Pc ${pcText(c.pc)}, dans ${Math.round(h)} heures`}
          >
            <span className="timeline-head" />
            <span className="timeline-tag">
              <strong>{c.primary_id} / {c.secondary_id}</strong>
              <span>Pc {pcText(c.pc)}</span>
            </span>
          </button>
        ))}
      </div>
      <div className="timeline-axis">
        {ticks.map((t) => <span key={t} style={{ left: `${(t / horizon) * 100}%` }}>{t === 0 ? 'Maintenant' : `+${t} h`}</span>)}
      </div>
      {/* Sur petit écran, les étiquettes se chevauchent : liste lisible à la place. */}
      <ol className="timeline-list">
        {items.map(({ c, h }) => (
          <li key={c.id}>
            <button className={`risk-${c.risk_level}`} onClick={() => navigate(`/conjunctions/${c.id}`)}>
              <span className="timeline-list-dot" />
              <strong>{c.primary_id} / {c.secondary_id}</strong>
              <span className="muted">+{Math.round(h)} h, Pc {pcText(c.pc)}</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

function stem(pc: number) {
  const v = (Math.log10(Math.max(pc, 1e-9)) + 8) / 6; // 1e-8 → 0, 1e-2 → 1
  return 14 + Math.min(Math.max(v, 0), 1) * 76;
}

/* ----------------------------------------------------------------------------
 * Plan de rencontre (B-plane) : ellipses de covariance combinée et vecteur de miss.
 * -------------------------------------------------------------------------- */
export function EncounterPlane({ conjunction, primary, secondary }: { conjunction: Conjunction; primary?: SpaceObject; secondary?: SpaceObject }) {
  const c1 = primary?.state.covariance_6x6, c2 = secondary?.state.covariance_6x6;
  const real = conjunction.sigma_encounter_m ?? null; // covariance combinée projetée par le module 3
  const sx = real ? real[0] : Math.sqrt((c1?.[0][0] ?? 2500) + (c2?.[0][0] ?? 2500)); // radial
  const sy = real ? real[1] : Math.sqrt((c1?.[1][1] ?? 160000) + (c2?.[1][1] ?? 160000)); // le long de la trace
  const S = 150, extent = 3.3 * Math.max(sx, sy);
  const k = S / extent;
  const angle = 28 * (Math.PI / 180);
  const mx = S + conjunction.miss_distance_m * Math.sin(angle) * k;
  const my = S - conjunction.miss_distance_m * Math.cos(angle) * k;
  const inView = Math.abs(mx - S) < S && Math.abs(my - S) < S;
  return (
    <figure className="bplane">
      <svg viewBox="0 0 300 300" role="img" aria-label="Plan de rencontre : ellipses d’incertitude et distance de passage">
        <defs>
          <radialGradient id="bp-core"><stop offset="0" stopColor="#7fd6ff" stopOpacity=".28" /><stop offset="1" stopColor="#7fd6ff" stopOpacity="0" /></radialGradient>
        </defs>
        <g stroke="#1c2546">
          <line x1="0" y1={S} x2="300" y2={S} /><line x1={S} y1="0" x2={S} y2="300" />
        </g>
        <ellipse cx={S} cy={S} rx={sx * k * 3} ry={sy * k * 3} fill="url(#bp-core)" />
        {[1, 2, 3].map((n) => (
          <ellipse key={n} cx={S} cy={S} rx={sx * k * n} ry={sy * k * n} fill="none" stroke="#7fd6ff" strokeOpacity={0.75 - n * 0.18} strokeDasharray={n === 1 ? undefined : '3 5'} />
        ))}
        <circle cx={S} cy={S} r="3.5" fill="#e7ecff" />
        {inView ? (
          <g>
            <line x1={S} y1={S} x2={mx} y2={my} stroke="#ffb27a" strokeWidth="1.5" />
            <circle cx={mx} cy={my} r="5" fill="#ffb27a" />
            <text x={mx + 9} y={my + 4} fill="#ffb27a" fontSize="11">{Math.round(conjunction.miss_distance_m)} m</text>
          </g>
        ) : <text x="300" y="20" textAnchor="end" fill="#ffb27a" fontSize="11">Passage à {Math.round(conjunction.miss_distance_m)} m, hors champ</text>}
        <text x="8" y={S - 6} fill="#59648c" fontSize="10">{real ? 'Axe principal 1' : 'Radial'}</text>
        <text x={S + 6} y="14" fill="#59648c" fontSize="10">{real ? 'Axe principal 2' : 'Le long de la trace'}</text>
        <text x={S + sx * k * 3 + 4} y={S + 14} fill="#7fd6ff" fontSize="10" opacity=".8">3σ</text>
      </svg>
      <figcaption>{real
        ? `Ellipses 1σ, 2σ et 3σ de la covariance combinée du filtre de Kalman, projetée dans le plan de conjonction (σ ${Math.round(sx)} m et ${Math.round(sy)} m). L’orientation du vecteur de passage est schématique.`
        : `Ellipses 1σ, 2σ et 3σ de la covariance combinée (σ radial ${Math.round(sx)} m, σ trace ${Math.round(sy)} m). Projection simplifiée sur des covariances de démonstration.`}</figcaption>
    </figure>
  );
}

/* ----------------------------------------------------------------------------
 * Évolution de la Pc au fil des messages de conjonction (illustratif).
 * -------------------------------------------------------------------------- */
export function PcTrend({ conjunction, history }: { conjunction: Conjunction; history?: CdmPoint[] | null }) {
  const W = 560, H = 190, padL = 46, padB = 26, padT = 12;
  const real = !!history?.length;
  let pts: { t: number; v: number }[];
  if (real) {
    // Série réelle : du CDM le plus ancien (gauche) au plus récent (droite).
    const rows = [...history!].sort((a, b) => b.days_to_tca - a.days_to_tca);
    const first = rows[0].days_to_tca, last = rows[rows.length - 1].days_to_tca;
    pts = rows.map((r) => ({ t: first === last ? 1 : (first - r.days_to_tca) / (first - last), v: Math.log10(Math.max(r.pc, 1e-9)) }));
  } else {
    const seed = [...conjunction.id].reduce((a, ch) => a + ch.charCodeAt(0), 0);
    const end = Math.log10(Math.max(conjunction.pc, 1e-9));
    pts = Array.from({ length: 8 }, (_, i) => {
      const t = i / 7;
      const wobble = Math.sin(seed + i * 1.7) * 0.35 * (1 - t);
      return { t, v: end - 1.6 * (1 - t) ** 1.4 + wobble };
    });
  }
  const lastIdx = pts.length - 1;
  const yMin = -9, yMax = -1;
  const x = (t: number) => padL + t * (W - padL - 10);
  const y = (v: number) => padT + (1 - (v - yMin) / (yMax - yMin)) * (H - padT - padB);
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)} ${y(p.v).toFixed(1)}`).join(' ');
  return (
    <figure className="pc-trend">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={real ? 'Probabilité de collision des CDM successifs' : 'Évolution illustrative de la probabilité de collision'}>
        {[-8, -6, -4, -2].map((e) => (
          <g key={e}>
            <line x1={padL} x2={W - 10} y1={y(e)} y2={y(e)} stroke="#141c3a" />
            <text x={padL - 8} y={y(e) + 4} textAnchor="end" fill="#59648c" fontSize="10">10{['⁻⁸', '⁻⁶', '⁻⁴', '⁻²'][[-8, -6, -4, -2].indexOf(e)]}</text>
          </g>
        ))}
        <line x1={padL} x2={W - 10} y1={y(-4)} y2={y(-4)} stroke="#ffb547" strokeDasharray="4 5" strokeOpacity=".7" />
        <path d={`${path} L${x(1)} ${H - padB} L${x(0)} ${H - padB} Z`} fill="#7fd6ff" opacity=".07" />
        <path d={path} fill="none" stroke="#7fd6ff" strokeWidth="2" />
        {pts.map((p, i) => <circle key={i} cx={x(p.t)} cy={y(p.v)} r={i === lastIdx ? 4.5 : 2.5} fill={i === lastIdx ? '#ffb27a' : '#7fd6ff'} />)}
        <text x={x(0)} y={H - 8} fill="#59648c" fontSize="10">{real ? `J − ${fr([...history!].sort((a, b) => b.days_to_tca - a.days_to_tca)[0].days_to_tca, 0)}` : 'T − 72 h'}</text>
        <text x={x(1)} y={H - 8} fill="#59648c" fontSize="10" textAnchor="end">{real ? 'Dernier CDM' : 'Dernier message'}</text>
      </svg>
      <figcaption>{real
        ? `${pts.length} CDM synthétiques du module 1, un par jour avant le TCA. La ligne pointillée marque le seuil 10⁻⁴.`
        : 'Huit mises à jour successives. Historique illustratif : aucun message de conjonction réel n’est encore ingéré. La ligne pointillée marque le seuil de manœuvre 10⁻⁴.'}</figcaption>
    </figure>
  );
}
