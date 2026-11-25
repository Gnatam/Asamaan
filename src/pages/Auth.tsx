import { useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { errorMessage, useSession } from '../state/session';
import { ROLES, ROLE_ORDER } from '../lib/roles';
import { DEMO_PASSWORD, seedMission } from '../lib/seed';
import { AsamaanMark } from '../components/Shell';
import { Starfield } from '../components/Starfield';
import { OrbitalGlobe, Spinner } from '../components/ui';
import type { RegisterRequest, Role } from '../types';

/* --------------------------------------------------------------------------
 * Mise en page commune : formulaire à gauche, panneau spatial à droite.
 * ------------------------------------------------------------------------ */
function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="auth">
      <div className="auth-card">
        <div className="auth-form-col">
          <Link to="/accueil" className="auth-brand" aria-label="Retour à l’accueil"><AsamaanMark size={34} /> <span>ASAMAAN</span></Link>
          {children}
        </div>
        <SpacePanel />
      </div>
    </div>
  );
}

// Trois satellites du scénario pour animer le panneau (sans conjonction affichée).
const SHOWCASE = seedMission().objects.filter((o) => ['SAT-001', 'SAT-014', 'SAT-056'].includes(o.id));

function SpacePanel() {
  return (
    <aside className="auth-visual" aria-label="Terre et satellites en orbite basse, animation illustrative">
      <Starfield density={1.4} />
      <div className="auth-globe">
        <OrbitalGlobe objects={SHOWCASE} conjunctions={[]} selectedId="SAT-001" showcase interactive={false} cameraDistance={6.4} />
      </div>
      <span className="notch notch-tl" aria-hidden="true" />
      <span className="notch notch-br" aria-hidden="true" />
      <p className="auth-visual-title">Anticiper chaque approche,<br />décider chaque évitement.</p>
      <p className="auth-visual-caption">Orbite basse simulée, altitudes ×4</p>
    </aside>
  );
}

/** Champ à étiquette intégrée, inspiré de la maquette. */
function Field({ id, label, children, action, error }: { id: string; label: string; children: ReactNode; action?: ReactNode; error?: string }) {
  return (
    <div className={`ffield ${error ? 'has-error' : ''}`}>
      <label htmlFor={id}>{label}</label>
      {children}
      {action ? <span className="ffield-action">{action}</span> : null}
      {error ? <span className="ffield-error" id={`${id}-error`}>{error}</span> : null}
    </div>
  );
}

function PasswordToggle({ shown, onToggle }: { shown: boolean; onToggle: () => void }) {
  return (
    <button type="button" className="input-action" onClick={onToggle} aria-label={shown ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}>
      {shown ? <EyeOff size={17} /> : <Eye size={17} />}
    </button>
  );
}

/* --------------------------------------------------------------------------
 * Connexion
 * ------------------------------------------------------------------------ */
export function LoginPage() {
  const { login, notice } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [reveal, setReveal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [forgot, setForgot] = useState(false);
  const [picked, setPicked] = useState<Role | null>(null);
  const submitRef = useRef<HTMLButtonElement>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!email.trim() || !password) { setError('Saisissez votre adresse et votre mot de passe.'); return; }
    setBusy(true);
    setError(null);
    try {
      await login(email, password, remember);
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
    <AuthLayout>
      <div className="auth-head">
        <h1>Bon retour à bord</h1>
        <p>Connectez-vous pour reprendre la veille orbitale.</p>
      </div>
      {notice ? <p className="notice info">{notice}</p> : null}
      <form className="auth-form" onSubmit={onSubmit} noValidate>
        <Field id="email" label="Adresse e-mail">
          <input id="email" type="email" autoComplete="username" value={email} placeholder="prenom@asamaan.space"
            onChange={(e) => { setEmail(e.target.value); setPicked(null); }} />
        </Field>
        <Field id="password" label="Mot de passe" action={<PasswordToggle shown={reveal} onToggle={() => setReveal((v) => !v)} />}>
          <input id="password" type={reveal ? 'text' : 'password'} autoComplete="current-password" value={password}
            onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <div className="auth-row">
          <label className="check">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            <span>Se souvenir de moi</span>
          </label>
          <button type="button" className="text-link" onClick={() => setForgot((v) => !v)} aria-expanded={forgot}>Mot de passe oublié ?</button>
        </div>
        {forgot ? <p className="notice info">La réinitialisation passe par l’administrateur. Écrivez à <span className="mono">admin@asamaan.space</span> depuis votre adresse de compte.</p> : null}
        {error ? <p className="notice error" role="alert">{error}</p> : null}
        <button ref={submitRef} className="btn btn-primary btn-block btn-lg" type="submit" disabled={busy}>
          {busy ? <><Spinner /> Connexion…</> : 'Se connecter'}
        </button>
      </form>

      <div className="divider"><span>ou essayez un compte de démonstration</span></div>
      <ul className="demo-accounts">
        {ROLE_ORDER.map((r) => (
          <li key={r}>
            <button type="button" className={`demo-chip ${picked === r ? 'is-picked' : ''}`} onClick={() => pick(r)} title={ROLES[r].mission}>
              <span className="avatar" style={{ ['--hue' as string]: ROLES[r].hue }}>{ROLES[r].short}</span>
              {ROLES[r].label}
            </button>
          </li>
        ))}
      </ul>
      <p className="auth-foot">Pas encore de compte ? <Link className="link" to="/signup">Demander un accès</Link></p>
    </AuthLayout>
  );
}

/* --------------------------------------------------------------------------
 * Création de compte (demande d'accès validée par l'administrateur)
 * ------------------------------------------------------------------------ */
const REQUESTABLE: Exclude<Role, 'admin'>[] = ['operator', 'analyst', 'engineer', 'director'];

function strength(pw: string): { level: 0 | 1 | 2 | 3; label: string } {
  if (!pw) return { level: 0, label: '' };
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[0-9]/.test(pw) && /[^A-Za-z0-9]/.test(pw)) score++;
  const level = Math.max(1, Math.min(score, 3)) as 1 | 2 | 3;
  return { level, label: ['', 'Faible', 'Correct', 'Solide'][level] };
}

export function SignupPage() {
  const { register } = useSession();
  const navigate = useNavigate();
  const [form, setForm] = useState<RegisterRequest & { confirm: string }>({ name: '', email: '', password: '', confirm: '', requested_role: 'analyst', motivation: '' });
  const [reveal, setReveal] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<keyof typeof form, string>>>({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const pw = useMemo(() => strength(form.password), [form.password]);
  const set = (key: keyof typeof form) => (value: string) => { setForm((f) => ({ ...f, [key]: value })); setErrors((e) => ({ ...e, [key]: undefined })); };

  function validate() {
    const next: typeof errors = {};
    if (form.name.trim().length < 2) next.name = 'Indiquez votre nom complet.';
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email.trim())) next.email = 'Cette adresse e-mail n’est pas valide.';
    if (form.password.length < 8) next.password = 'Au moins 8 caractères.';
    if (form.confirm !== form.password) next.confirm = 'Les deux mots de passe ne correspondent pas.';
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setFailure(null);
    if (!validate()) return;
    setBusy(true);
    try {
      const { confirm: _confirm, ...body } = form;
      void _confirm;
      const request = await register(body);
      setSent(request.email);
    } catch (err) {
      setFailure(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <AuthLayout>
        <div className="auth-head">
          <h1>Demande envoyée</h1>
          <p>Votre compte <span className="mono">{sent}</span> sera actif dès qu’un administrateur aura validé votre rôle. Vous pourrez alors vous connecter avec votre mot de passe.</p>
        </div>
        <button className="btn btn-primary btn-block btn-lg" onClick={() => navigate('/login')}>Retour à la connexion</button>
        <p className="auth-foot">Pour une démonstration immédiate, utilisez un compte de démonstration depuis la page de connexion.</p>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      <div className="auth-head">
        <h1>Demander un accès</h1>
        <p>Votre compte sera actif après validation par un administrateur.</p>
      </div>
      <form className="auth-form" onSubmit={onSubmit} noValidate>
        <Field id="su-name" label="Nom complet" error={errors.name}>
          <input id="su-name" autoComplete="name" value={form.name} onChange={(e) => set('name')(e.target.value)} aria-invalid={Boolean(errors.name)} />
        </Field>
        <Field id="su-email" label="Adresse e-mail" error={errors.email}>
          <input id="su-email" type="email" autoComplete="email" value={form.email} onChange={(e) => set('email')(e.target.value)} placeholder="prenom@organisation.sn" aria-invalid={Boolean(errors.email)} />
        </Field>
        <Field id="su-role" label="Rôle souhaité">
          <select id="su-role" value={form.requested_role} onChange={(e) => set('requested_role')(e.target.value)}>
            {REQUESTABLE.map((r) => <option key={r} value={r}>{ROLES[r].label}</option>)}
          </select>
        </Field>
        <p className="role-hint">{ROLES[form.requested_role].mission}</p>
        <Field id="su-motivation" label="Équipe ou motif (facultatif)">
          <input id="su-motivation" value={form.motivation} maxLength={500} onChange={(e) => set('motivation')(e.target.value)} placeholder="Ex. binôme PFE, encadrant, jury" />
        </Field>
        <div className="auth-pair">
          <Field id="su-password" label="Mot de passe" error={errors.password} action={<PasswordToggle shown={reveal} onToggle={() => setReveal((v) => !v)} />}>
            <input id="su-password" type={reveal ? 'text' : 'password'} autoComplete="new-password" value={form.password} onChange={(e) => set('password')(e.target.value)} aria-invalid={Boolean(errors.password)} />
          </Field>
          <Field id="su-confirm" label="Confirmation" error={errors.confirm}>
            <input id="su-confirm" type={reveal ? 'text' : 'password'} autoComplete="new-password" value={form.confirm} onChange={(e) => set('confirm')(e.target.value)} aria-invalid={Boolean(errors.confirm)} />
          </Field>
        </div>
        {form.password ? (
          <div className={`strength s${pw.level}`} aria-live="polite"><span><i /><i /><i /></span>{pw.label}, 8 caractères minimum</div>
        ) : null}
        {failure ? <p className="notice error" role="alert">{failure}</p> : null}
        <button className="btn btn-primary btn-block btn-lg" type="submit" disabled={busy}>
          {busy ? <><Spinner /> Envoi…</> : 'Envoyer la demande'}
        </button>
      </form>
      <p className="auth-foot">Déjà un compte ? <Link className="link" to="/login">Se connecter</Link></p>
    </AuthLayout>
  );
}
