"""ASAMAAN : construction du jeu de paires radar + optique pour la fusion (module 7).

Principe : le jumelage se fait par OBJET, pas par instant. Avant une rencontre, les
deux objets sont trop loin l'un de l'autre pour être photographiés ensemble ; les
images servent à caractériser l'objet secondaire (type, taille, rotation), à un autre
moment et à distance connue.

    Branche radar   : les 7 CDM du module 1. Leur Pc est recalculée avec un rayon
                      combiné PAR DÉFAUT (10 m), car le catalogue ne connaît pas la
                      taille réelle du débris.
    Branche optique : 3 vues d'un objet de la bibliothèque rendue par le module 2
                      (fragment, satellite ou étage de fusée, de taille connue).
    Vérité          : la Pc calculée avec le VRAI rayon combiné (satellite protégé +
                      objet secondaire). Risque élevé si elle dépasse 10⁻⁴.

Le radar seul ne connaît pas la taille ; l'optique, si. L'écart entre « radar seul »
et « fusion » mesure donc ce que l'optique apporte.

Entrées
    modules/m1_cdm_orekit/module1_data/synthetic_cdm_dataset.csv   (module 1)
    <bibliothèque>/metadata.csv                                     (module 2, Colab)

Sorties (modules/m7_fusion/donnees/)
    paires_cdm.csv        une ligne par CDM : champs du module 1 + Pc par défaut
    paires_evenements.csv une ligne par rencontre : objet, vues, vérité, partition

Utilisation (depuis la racine du dépôt) :
    modules\\m5_lstm_cdm\\.venv\\Scripts\\python.exe modules\\m7_fusion\\construire_paires.py --bibliotheque <dossier>
"""

from __future__ import annotations

import argparse
import math
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[2]
CDM_M1 = ROOT / "modules" / "m1_cdm_orekit" / "module1_data" / "synthetic_cdm_dataset.csv"
SORTIE = ROOT / "modules" / "m7_fusion" / "donnees"

R_DEFAUT_M = 10.0          # rayon combiné supposé par le catalogue (valeur de référence du projet)
R_PRIMAIRE_M = 2.0         # demi-envergure du satellite protégé (ASAMAAN-SSO 700)
SEUIL_PC = 1e-4            # seuil de validation opérateur du projet
VUES_PAR_OBJET = 3
# Proportions du catalogue LEO (ordre de grandeur) : les fragments dominent.
MELANGE_CLASSES = {"debris": 0.60, "satellite": 0.25, "etage": 0.15}

_NOEUDS, _POIDS = np.polynomial.legendre.leggauss(96)


def pc_foster(miss_m, sigma_x_m, sigma_y_m, r_hb_m) -> np.ndarray:
    """Pc de Foster, covariance diagonale, disque de rayon r_hb centré en (miss, 0).

    Même définition que calculer_pc_foster du module 1, calculée en vectoriel :
    intégrale en x (Gauss-Legendre) de la densité en x multipliée par la masse
    gaussienne en y sur la corde du disque.
    """
    from scipy.special import erf

    m, sx, sy, r = (np.asarray(v, dtype=float)[..., None] for v in (miss_m, sigma_x_m, sigma_y_m, r_hb_m))
    x = m + r * _NOEUDS                                     # abscisses dans [m - r, m + r]
    demi_corde = np.sqrt(np.clip(r**2 - (x - m) ** 2, 0.0, None))
    dens_x = np.exp(-0.5 * (x / sx) ** 2) / (sx * math.sqrt(2 * math.pi))
    masse_y = erf(demi_corde / (sy * math.sqrt(2)))
    pc = (r * _POIDS * dens_x * masse_y).sum(axis=-1)
    return np.clip(pc, 0.0, 1.0)


def sigmas_combines(cdm: pd.DataFrame) -> tuple[np.ndarray, np.ndarray]:
    """Écarts-types combinés dans le plan de rencontre, comme le module 1 (radial, le long de la trace)."""
    sx = np.hypot(cdm["sigma_r_obj1_m"], cdm["sigma_r_obj2_m"]).to_numpy()
    sy = np.hypot(cdm["sigma_t_obj1_m"], cdm["sigma_t_obj2_m"]).to_numpy()
    return sx, sy


def objets_bibliotheque(meta: pd.DataFrame) -> pd.DataFrame:
    """Objets de la bibliothèque ayant leurs VUES_PAR_OBJET vues, avec leur partition."""
    vues = meta[meta["classe"].notna() & (meta["classe"] != "")]
    g = vues.groupby("objet")
    objets = g.agg(classe=("classe", "first"), taille_m=("taille_m", "first"), split=("split", "first"),
                   n_vues=("image", "size"), vues=("image", lambda s: ";".join(sorted(s))))
    if (g["split"].nunique() > 1).any():
        raise ValueError("Une partition par objet est attendue (toutes ses vues dans le même jeu)")
    return objets[objets["n_vues"] == VUES_PAR_OBJET].reset_index()


def construire(cdm: pd.DataFrame, meta: pd.DataFrame, graine: int = 2026) -> tuple[pd.DataFrame, pd.DataFrame]:
    rng = np.random.default_rng(graine)
    objets = objets_bibliotheque(meta)
    evenements = np.sort(cdm["event_id"].unique())

    # 1. Partition des rencontres (70 / 15 / 15), puis un objet de la même partition :
    #    aucun objet de test n'est vu à l'entraînement.
    u = rng.random(len(evenements))
    split = np.where(u < 0.70, "train", np.where(u < 0.85, "val", "test"))
    classes = rng.choice(list(MELANGE_CLASSES), size=len(evenements), p=list(MELANGE_CLASSES.values()))
    choix = []
    for s, c in zip(split, classes):
        candidats = objets[(objets["split"] == s) & (objets["classe"] == c)]
        if candidats.empty:
            raise ValueError(f"Aucun objet de classe {c} dans la partition {s} de la bibliothèque")
        choix.append(candidats.iloc[rng.integers(len(candidats))])
    choix = pd.DataFrame(choix).reset_index(drop=True)

    ev = pd.DataFrame({"event_id": evenements, "split": split, "objet": choix["objet"],
                       "classe": choix["classe"], "taille_m": choix["taille_m"], "vues": choix["vues"]})
    ev["r_hb_vrai_m"] = R_PRIMAIRE_M + ev["taille_m"] / 2.0

    # 2. Branche radar : Pc de chaque CDM avec le rayon par défaut
    cdm = cdm.sort_values(["event_id", "cdm_index"]).reset_index(drop=True)
    sx, sy = sigmas_combines(cdm)
    cdm = cdm.assign(pc_defaut=pc_foster(cdm["miss_distance_m"], sx, sy, R_DEFAUT_M))

    # 3. Vérité : Pc du dernier CDM avec le vrai rayon combiné
    dernier = cdm[cdm["cdm_index"] == cdm["cdm_index"].max()].set_index("event_id").loc[evenements]
    sxd, syd = sigmas_combines(dernier)
    ev["pc_defaut_dernier"] = dernier["pc_defaut"].to_numpy()
    ev["pc_vraie"] = pc_foster(dernier["miss_distance_m"].to_numpy(), sxd, syd, ev["r_hb_vrai_m"].to_numpy())
    ev["risque_eleve"] = (ev["pc_vraie"] >= SEUIL_PC).astype(int)
    ev["distance_vraie_m"] = dernier["true_miss_distance_m"].to_numpy()

    colonnes = ["event_id", "cdm_index", "time_to_tca_days", "miss_distance_m", "relative_velocity_ms",
                "sigma_r_obj1_m", "sigma_t_obj1_m", "sigma_r_obj2_m", "sigma_t_obj2_m", "pc_defaut"]
    return cdm[colonnes], ev


def main():
    p = argparse.ArgumentParser(description="Jeu de paires radar + optique pour le module 7")
    p.add_argument("--bibliotheque", required=True, help="dossier contenant metadata.csv de la bibliothèque du module 2")
    p.add_argument("--sortie", default=str(SORTIE))
    p.add_argument("--graine", type=int, default=2026)
    a = p.parse_args()

    meta = pd.read_csv(Path(a.bibliotheque) / "metadata.csv")
    cdm = pd.read_csv(CDM_M1)
    paires_cdm, ev = construire(cdm, meta, a.graine)

    out = Path(a.sortie)
    out.mkdir(parents=True, exist_ok=True)
    paires_cdm.to_csv(out / "paires_cdm.csv", index=False)
    ev.to_csv(out / "paires_evenements.csv", index=False)

    print(f"{len(ev):,} rencontres, {ev['objet'].nunique()} objets de la bibliothèque utilisés")
    print(ev.groupby("split")["risque_eleve"].agg(["size", "sum"]).rename(columns={"size": "rencontres", "sum": "risque élevé"}))
    accord = ((ev["pc_defaut_dernier"] >= SEUIL_PC) == (ev["risque_eleve"] == 1)).mean()
    print(f"\nRadar seul (Pc par défaut ≥ 10⁻⁴) d'accord avec la vérité : {100 * accord:.1f} % des rencontres")
    print(ev.groupby("classe")[["taille_m", "r_hb_vrai_m"]].median().round(2))
    print(f"\nÉcrit dans {out}")


if __name__ == "__main__":
    main()
