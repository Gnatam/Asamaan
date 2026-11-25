import { Link } from 'react-router-dom';
import { useUser } from '../state/session';
import { ROLES, ROLE_ORDER, canSee, type Section } from '../lib/roles';

export function Forbidden({ section }: { section: Section }) {
  const user = useUser();
  const owners = ROLE_ORDER.filter((r) => canSee(r, section)).map((r) => ROLES[r].label.toLowerCase());
  return (
    <div className="forbidden">
      <h1>Cet espace n’est pas ouvert à votre rôle</h1>
      <p className="muted">
        En tant que {ROLES[user.role].label.toLowerCase()}, vous n’avez pas accès à cette page.
        {owners.length ? ` Elle est réservée à : ${owners.join(', ')}.` : ''}
      </p>
      <Link className="btn btn-primary" to="/">Revenir à la vue d’ensemble</Link>
    </div>
  );
}
