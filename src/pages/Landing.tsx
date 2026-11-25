import { Link } from 'react-router-dom';
import { AsamaanMark } from '../components/Shell';

const PILLARS = [
  {
    name: 'Fusion multimodale',
    text: 'Les mesures radar filtrées par Kalman et les images optiques analysées par YOLOv8 et ViT sont fusionnées par cross-attention.',
  },
  {
    name: 'Décision autonome',
    text: 'Un agent PPO entraîné dans ColAvGym recommande les manœuvres d’évitement, sous le contrôle de l’équipe de mission.',
  },
  {
    name: 'Simulation immersive',
    text: 'Unreal Engine 5.4, Cesium et OpenXR restituent la situation orbitale en temps réel, synchronisés par WebSocket.',
  },
];

/** Page d'accueil publique : présentation du projet et accès à la connexion. */
export function LandingPage() {
  return (
    <div className="login landing">
      <div className="limb" aria-hidden="true"><div className="limb-sat" /></div>

      <header className="login-top">
        <span className="login-brand"><AsamaanMark size={28} /> ASAMAAN</span>
        <nav className="landing-nav" aria-label="Accès">
          <Link className="btn btn-ghost" to="/login">Se connecter</Link>
          <Link className="btn btn-primary" to="/signup">Créer un compte</Link>
        </nav>
      </header>

      <div className="login-grid">
        <section className="login-hero">
          <h1 className="login-title" aria-label="ASAMAAN">ASAMAAN</h1>
          <p className="login-sub">La clairvoyance au service de l’orbite</p>
          <p className="login-lead">
            Prévoir les collisions en orbite basse et décider des manœuvres d’évitement, à partir d’une fusion des
            données radar et optiques.
          </p>
          <div className="landing-cta">
            <Link className="btn btn-primary btn-lg" to="/login">Se connecter</Link>
            <Link className="btn btn-lg" to="/signup">Demander un accès</Link>
          </div>
          <dl className="login-facts">
            <div><dt>≈ 54 000</dt><dd>objets de plus de 10 cm en orbite terrestre (ESA, 2025)</dd></div>
            <div><dt>10–15 km/s</dt><dd>vitesse relative typique lors d’une collision en LEO</dd></div>
          </dl>
        </section>

        <section className="landing-pillars" aria-labelledby="pillars-heading">
          <h2 id="pillars-heading" className="sr-only">Les trois piliers du projet</h2>
          {PILLARS.map((p) => (
            <article key={p.name} className="pillar">
              <h3>{p.name}</h3>
              <p>{p.text}</p>
            </article>
          ))}
        </section>
      </div>
    </div>
  );
}
