import type { Role } from '../types';

export type Section =
  | 'dashboard' | 'orbit' | 'objects' | 'conjunctions' | 'alerts'
  | 'pipeline' | 'maneuvers' | 'reports' | 'admin' | 'profile';

export interface RoleMeta {
  label: string;
  /** Ce que fait cet acteur, en une phrase, du point de vue métier. */
  mission: string;
  /** Initiales affichées dans l'avatar. */
  short: string;
  /** Couleur d'identité (pastille, avatar). */
  hue: string;
  email: string;
  sections: Section[];
}

export const ROLES: Record<Role, RoleMeta> = {
  operator: {
    label: 'Opérateur de veille',
    mission: 'Surveille le ciel en continu, prend en charge les alertes et exécute les manœuvres approuvées.',
    short: 'OP',
    hue: '#7FD6FF',
    email: 'operateur@asamaan.space',
    sections: ['dashboard', 'orbit', 'objects', 'conjunctions', 'alerts', 'maneuvers', 'profile'],
  },
  analyst: {
    label: 'Analyste SSA',
    mission: 'Qualifie les conjonctions, lit la chaîne radar–optique et transmet les cas à risque.',
    short: 'AN',
    hue: '#A9B8FF',
    email: 'analyste@asamaan.space',
    sections: ['dashboard', 'orbit', 'objects', 'conjunctions', 'alerts', 'pipeline', 'reports', 'profile'],
  },
  engineer: {
    label: 'Ingénieur dynamique du vol',
    mission: 'Simule les manœuvres d’évitement et soumet la meilleure option à la direction.',
    short: 'FD',
    hue: '#5ED3A5',
    email: 'ingenieur@asamaan.space',
    sections: ['dashboard', 'orbit', 'objects', 'conjunctions', 'pipeline', 'maneuvers', 'profile'],
  },
  director: {
    label: 'Directeur de mission',
    mission: 'Arbitre les manœuvres proposées et suit les indicateurs de risque de la flotte.',
    short: 'DM',
    hue: '#FFB27A',
    email: 'directeur@asamaan.space',
    sections: ['dashboard', 'orbit', 'objects', 'conjunctions', 'alerts', 'maneuvers', 'reports', 'profile'],
  },
  admin: {
    label: 'Administrateur',
    mission: 'Gère les comptes, l’état des modules du pipeline et le journal d’audit.',
    short: 'AD',
    hue: '#D7A8FF',
    email: 'admin@asamaan.space',
    sections: ['dashboard', 'orbit', 'pipeline', 'admin', 'profile'],
  },
};

export const ROLE_ORDER: Role[] = ['operator', 'analyst', 'engineer', 'director', 'admin'];

export function canSee(role: Role, section: Section): boolean {
  return ROLES[role].sections.includes(section);
}

/** Actions métier : un seul endroit pour la matrice des droits (miroir du backend). */
export const CAN = {
  acknowledge: (r: Role) => r === 'operator' || r === 'analyst',
  escalate: (r: Role) => r === 'analyst',
  simulate: (r: Role) => r === 'engineer',
  submit: (r: Role) => r === 'engineer',
  decide: (r: Role) => r === 'director',
  execute: (r: Role) => r === 'operator',
  audit: (r: Role) => r === 'admin' || r === 'director',
  users: (r: Role) => r === 'admin',
};
