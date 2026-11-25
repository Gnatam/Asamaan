import type { ManeuverWorkflow, RiskLevel } from '../types';

export const RISK_LABEL: Record<RiskLevel, string> = { low: 'Faible', medium: 'Modéré', high: 'Élevé', critical: 'Critique' };

export const WORKFLOW_LABEL: Record<ManeuverWorkflow, string> = {
  simulated: 'Simulée', submitted: 'En attente de décision', approved: 'Approuvée', rejected: 'Rejetée', executed: 'Exécutée',
};

export const CONJ_STATUS_LABEL = { new: 'Nouvelle', monitoring: 'Sous surveillance', escalated: 'Transmise', mitigated: 'Traitée' } as const;

/** 2.4e-3 → « 2,40 × 10⁻³ » */
export function pcText(pc: number): string {
  if (pc === 0) return '0';
  const [mantissa, exponent] = pc.toExponential(2).split('e');
  const sup = String(Number(exponent)).replace(/[-0-9]/g, (c) => '⁻⁰¹²³⁴⁵⁶⁷⁸⁹'['-0123456789'.indexOf(c)]);
  return `${mantissa.replace('.', ',')} × 10${sup}`;
}

export function hoursUntil(iso: string): number {
  return (new Date(iso).getTime() - Date.now()) / 3_600_000;
}

/** Temps restant avant le TCA, au format « 02 h 14 ». */
export function tcaText(iso: string): string {
  const h = hoursUntil(iso);
  if (h <= 0) return 'Passé';
  return `${String(Math.floor(h)).padStart(2, '0')} h ${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
}

/** Nombre au format français (virgule décimale, espace des milliers). */
export function fr(n: number, digits = 2): string {
  return n.toLocaleString('fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function meters(m: number): string {
  return m >= 1000 ? `${(m / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} km` : `${Math.round(m)} m`;
}

export function dateTime(iso: string): string {
  return new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC';
}

export function clockUTC(d = new Date()): string {
  return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'UTC' });
}

export function downloadCSV(name: string, columns: string[], rows: (string | number)[][]) {
  const csv = [columns, ...rows].map((row) => row.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
