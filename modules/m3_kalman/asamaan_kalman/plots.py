"""Graphiques de validation (PNG), aux couleurs de l'interface ASAMAAN."""

from __future__ import annotations

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
from scipy.stats import chi2  # noqa: E402

from .filter import FilterResult  # noqa: E402
from .metrics import gmst, nees, raw_position, rsw_errors  # noqa: E402
from .simulate import Measurement, Truth  # noqa: E402

INK, TEXT, MUTED, CYAN, DAWN, CRIT = "#050816", "#e7ecff", "#8792b8", "#7fd6ff", "#ffb27a", "#ff5a5f"


def _style(ax):
    ax.set_facecolor(INK)
    for s in ax.spines.values():
        s.set_color("#2b3a6c")
    ax.tick_params(colors=MUTED, labelsize=8)
    ax.yaxis.label.set_color(MUTED)
    ax.xaxis.label.set_color(MUTED)
    ax.grid(color="#1c2546", linewidth=0.6)


def _shade_tracking(ax, hours, updated):
    edges = np.flatnonzero(np.diff(updated.astype(int)))
    starts = list(edges[~updated[edges]] + 1) if len(edges) else []
    if updated[0]:
        starts = [0] + starts
    for s in starts:
        e = s
        while e + 1 < len(updated) and updated[e + 1]:
            e += 1
        ax.axvspan(hours[s], hours[e], color=CYAN, alpha=0.13, linewidth=0)


def plot_rsw(truth: Truth, res: FilterResult, path: str, from_index: int = 0) -> None:
    """from_index > 0 : zoom sur la période après convergence."""
    err, sig = rsw_errors(truth, res)
    err, sig = err[from_index:], sig[from_index:]
    h = truth.t[from_index:] / 3600
    updated = res.updated[from_index:]
    fig, axes = plt.subplots(3, 1, figsize=(10, 7.5), sharex=True, facecolor=INK)
    names = ["Radial", "Le long de la trace", "Normal"]
    for i, ax in enumerate(axes):
        _style(ax)
        _shade_tracking(ax, h, updated)
        ax.fill_between(h, -3 * sig[:, i], 3 * sig[:, i], color=DAWN, alpha=0.18, linewidth=0, label="±3σ annoncé par le filtre")
        ax.plot(h, err[:, i], color=CYAN, linewidth=0.9, label="Erreur réelle")
        ax.set_ylabel(f"{names[i]} (m)")
        ref = 3 * sig[:, i] if from_index else 3 * sig[h >= 1, i]
        lim = max(np.percentile(np.abs(ref), 98), np.percentile(np.abs(err[:, i]), 99)) if len(ref) else None
        if lim:
            ax.set_ylim(-1.2 * lim, 1.2 * lim)
    axes[0].legend(loc="upper right", fontsize=8, facecolor=INK, edgecolor="#2b3a6c", labelcolor=TEXT)
    axes[-1].set_xlabel("Heures depuis l'époque (zones bleutées : passages radar)")
    title = "après convergence" if from_index else "repère radial / trace / normal"
    fig.suptitle(f"{truth.object_id} : erreur de position estimée, {title}",
                 color=TEXT, fontsize=11, x=0.06, ha="left")
    fig.tight_layout()
    fig.savefig(path, dpi=140, facecolor=INK)
    plt.close(fig)


def plot_nees(truth: Truth, res: FilterResult, path: str) -> None:
    n = nees(truth, res)
    h = truth.t / 3600
    lo, hi = chi2.ppf([0.025, 0.975], 6)
    fig, ax = plt.subplots(figsize=(10, 3.2), facecolor=INK)
    _style(ax)
    ax.axhspan(lo, hi, color="#5ed3a5", alpha=0.12, linewidth=0, label="Zone cohérente (χ², 6 ddl, 95 %)")
    ax.plot(h, n, color=CYAN, linewidth=0.8, label="NEES")
    ax.axhline(6, color="#5ed3a5", linewidth=0.8, linestyle="--")
    ax.set_yscale("log")
    ax.set_ylabel("NEES")
    ax.set_xlabel("Heures depuis l'époque")
    ax.legend(loc="upper right", fontsize=8, facecolor=INK, edgecolor="#2b3a6c", labelcolor=TEXT)
    fig.suptitle("Cohérence de la covariance : le NEES doit rester autour de 6", color=TEXT, fontsize=11, x=0.06, ha="left")
    fig.tight_layout()
    fig.savefig(path, dpi=140, facecolor=INK)
    plt.close(fig)


def plot_raw_vs_filtered(truth: Truth, res: FilterResult, measurements: list[Measurement], path: str) -> None:
    h = np.array([truth.t[m.k] / 3600 for m in measurements])
    raw = np.array([np.linalg.norm(raw_position(m, gmst(truth.utc(m.k))) - truth.x[m.k, :3]) for m in measurements])
    filt = np.array([np.linalg.norm(res.x[m.k, :3] - truth.x[m.k, :3]) for m in measurements])
    fig, ax = plt.subplots(figsize=(10, 3.2), facecolor=INK)
    _style(ax)
    ax.scatter(h, raw, s=4, color=DAWN, alpha=0.6, label="Mesure radar seule")
    ax.scatter(h, filt, s=4, color=CYAN, label="Après filtre de Kalman")
    ax.set_yscale("log")
    ax.set_ylabel("Erreur de position (m)")
    ax.set_xlabel("Heures depuis l'époque")
    ax.legend(loc="upper right", fontsize=8, facecolor=INK, edgecolor="#2b3a6c", labelcolor=TEXT, markerscale=3)
    fig.suptitle("Gain du filtre pendant les passages radar", color=TEXT, fontsize=11, x=0.06, ha="left")
    fig.tight_layout()
    fig.savefig(path, dpi=140, facecolor=INK)
    plt.close(fig)
