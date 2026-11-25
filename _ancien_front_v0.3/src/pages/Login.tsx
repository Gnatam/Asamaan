import { useRef, useState, type FormEvent } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { errorMessage, useSession } from '../state/session';
import { ROLES, ROLE_ORDER } from '../lib/roles';
import { DEMO_PASSWORD } from '../lib/seed';
import { SoraMark } from '../components/Shell';
import { Spinner } from '../components/ui';
import type { Role } from '../types';

export function LoginPage() {
  const { login, notice } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [reveal, setReveal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<Role | null>(null);
  const submitRef = useRef<HTMLButtonElement>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!email.trim() || !password) { setError('Saisissez votre adresse et votre mot de passe.'); return; }
    setBusy(true);
    setError(null);
    try {
      await login(email, password);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  function pick(role: Role) {
    setPicked(role);
    setEmail(ROLES[role].email);
    setPassword(DEMO_PASSWORD);
    setError(null);
    submitRef.current?.focus();
  }

  return (
    <div className="login">
      <div className="limb" aria-hidden="true"><div className="limb-sat" /></div>

      <header className="login-top">
        <span className="login-brand"><SoraMark size={28} /> SORA</span>
      </header>

      <div className="login-grid">
        <section className="login-hero">
          <h1 className="login-title" aria-label="SORA">SORA</h1>
          <p className="login-sub">Safe Orbit Risk Assessment</p>
          <p className="login-lead">
            Prévoir les collisions en orbite basse et décider des manœuvres d’évitement, à partir d’une fusion des
            données radar et optiques.
          </p>
          <dl className="login-facts">
            <div><dt>≈ 54 000</dt><dd>objets de plus de 10 cm en orbite terrestre (ESA, 2025)</dd></div>
            <div><dt>10–15 km/s</dt><dd>vitesse relative typique lors d’une collision en LEO</dd></div>
          </dl>
        </section>

        <section className="login-card" aria-labelledby="login-heading">
          <h2 id="login-heading">Connexion au centre de mission</h2>
          {notice ? <p className="notice info">{notice}</p> : null}
          <form onSubmit={onSubmit} noValidate className="login-form">
            <div className="field">
              <label htmlFor="email">Adresse e-mail</label>
              <input id="email" className="input" type="email" autoComplete="username" value={email}
                onChange={(e) => { setEmail(e.target.value); setPicked(null); }} placeholder="prenom@sora.space" />
            </div>
            <div className="field">
              <label htmlFor="password">Mot de passe</label>
              <div className="input-with-action">
                <input id="password" className="input" type={reveal ? 'text' : 'password'} autoComplete="current-password"
                  value={password} onChange={(e) => setPassword(e.target.value)} />
                <button type="button" className="input-action" onClick={() => setReveal((v) => !v)}
                  aria-label={reveal ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}>
                  {reveal ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>
            {error ? <p className="notice error" role="alert">{error}</p> : null}
            <button ref={submitRef} className="btn btn-primary btn-block login-submit" type="submit" disabled={busy}>
              {busy ? <><Spinner /> Connexion…</> : 'Se connecter'}
            </button>
          </form>

          <div className="login-roles">
            <p className="small muted">Comptes de démonstration, mot de passe <span className="mono nowrap">{DEMO_PASSWORD}</span></p>
            <ul>
              {ROLE_ORDER.map((r) => (
                <li key={r}>
                  <button type="button" className={`role-pick ${picked === r ? 'is-picked' : ''}`} onClick={() => pick(r)}>
                    <span className="avatar" style={{ ['--hue' as string]: ROLES[r].hue }}>{ROLES[r].short}</span>
                    <span className="role-pick-text">
                      <strong>{ROLES[r].label}</strong>
                      <span>{ROLES[r].mission}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </div>
    </div>
  );
}
