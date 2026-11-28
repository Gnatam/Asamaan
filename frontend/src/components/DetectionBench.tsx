import { useCallback, useEffect, useRef, useState } from 'react';
import { useSession, errorMessage } from '../state/session';
import type { DetectionImage, DetectionResult, DetectionStatus } from '../types';
import { fr } from '../lib/format';
import { Chip, KV, Panel, Spinner } from './ui';

const SPLIT_LABEL = { test: 'Test (jamais vues à l’entraînement)', val: 'Validation', train: 'Entraînement' } as const;

const VERDICT: Record<NonNullable<DetectionResult['verdict']>, [string, string]> = {
  found: ['Satellite détecté', 'tone-ok'],
  missed: ['Satellite manqué', 'risk-critical'],
  false_alarm: ['Fausse alarme', 'risk-high'],
  correct_empty: ['Aucun satellite, aucune détection', 'tone-ok'],
};

/**
 * Banc de détection optique : le modèle YOLOv8n du module 4, exécuté par l'API,
 * sur les images de synthèse du module 2 (ou sur une image importée).
 */
export function DetectionBench() {
  const { backend, mode } = useSession();
  const [status, setStatus] = useState<DetectionStatus | null>(null);
  const [split, setSplit] = useState<DetectionImage['split']>('test');
  const [images, setImages] = useState<DetectionImage[]>([]);
  const [index, setIndex] = useState(0);
  const [conf, setConf] = useState(0.25);
  const [result, setResult] = useState<DetectionResult | null>(null);
  const [upload, setUpload] = useState<{ name: string; data: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!backend) return;
    let cancelled = false;
    void backend.detectionStatus().then((s) => { if (!cancelled) setStatus(s); }).catch((e) => { if (!cancelled) setError(errorMessage(e)); });
    return () => { cancelled = true; };
  }, [backend]);

  useEffect(() => {
    if (!backend || !status?.available) return;
    let cancelled = false;
    void backend.detectionImages(split).then((list) => {
      if (cancelled) return;
      setImages(list);
      setIndex(0);
    }).catch((e) => { if (!cancelled) setError(errorMessage(e)); });
    return () => { cancelled = true; };
  }, [backend, status, split]);

  const current = upload ? null : images[index];

  const run = useCallback(async () => {
    if (!backend || !status?.available) return;
    if (!upload && !current) return;
    setBusy(true);
    try {
      const r = await backend.detect(upload ? { image_base64: upload.data, conf } : { split: current!.split, name: current!.name, conf });
      setResult(r);
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }, [backend, status, upload, current, conf]);

  // Relance automatique quand l'image ou le seuil change (léger délai pour le curseur).
  useEffect(() => {
    const timer = setTimeout(() => { void run(); }, 180);
    return () => clearTimeout(timer);
  }, [run]);

  const pickFile = (file: File | undefined) => {
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) { setError('Image trop volumineuse (8 Mo au plus).'); return; }
    const reader = new FileReader();
    reader.onload = () => setUpload({ name: file.name, data: String(reader.result) });
    reader.onerror = () => setError('Lecture du fichier impossible.');
    reader.readAsDataURL(file);
  };

  const step = (delta: number) => { setUpload(null); setIndex((i) => (images.length ? (i + delta + images.length) % images.length : 0)); };
  const random = () => { setUpload(null); if (images.length) setIndex(Math.floor(Math.random() * images.length)); };

  if (!status) {
    return <Panel title="Détection optique en direct" subtitle="Modèle YOLOv8n du module 4 sur les images du module 2."><p className="muted small"><Spinner /> Chargement du modèle</p></Panel>;
  }
  if (!status.available) {
    return (
      <Panel title="Détection optique en direct" subtitle="Modèle YOLOv8n du module 4 sur les images du module 2.">
        <p className="notice info">{mode === 'local' ? 'La détection tourne dans l’API : lancez le backend pour l’utiliser.' : status.reason}</p>
      </Panel>
    );
  }

  const top = result?.detections[0];
  return (
    <Panel
      title="Détection optique en direct"
      subtitle="Le modèle YOLOv8n du module 4 est exécuté par l’API sur les images rendues par Blender au module 2."
      action={busy ? <span className="small muted"><Spinner /> Analyse</span> : result ? <Chip tone="tone-cyan">{fr(result.inference_ms, 0)} ms</Chip> : null}
    >
      <div className="detect-toolbar">
        <select className="select select-sm" value={split} onChange={(e) => { setUpload(null); setSplit(e.target.value as DetectionImage['split']); }} aria-label="Partition du jeu d’images">
          {(['test', 'val', 'train'] as const).map((s) => <option key={s} value={s}>{SPLIT_LABEL[s]}</option>)}
        </select>
        <select className="select select-sm" value={upload ? '' : index} onChange={(e) => { setUpload(null); setIndex(Number(e.target.value)); }} aria-label="Image du module 2">
          {upload ? <option value="">Image importée</option> : null}
          {images.map((im, i) => (
            <option key={im.name} value={i}>
              {im.name}{im.shot ? `, ${fr(im.shot.distance_m, 0)} m` : ''}{im.has_satellite === false ? ', sans satellite' : ''}
            </option>
          ))}
        </select>
        <button className="btn btn-sm" onClick={() => step(-1)} disabled={!images.length} aria-label="Image précédente">‹</button>
        <button className="btn btn-sm" onClick={() => step(1)} disabled={!images.length} aria-label="Image suivante">›</button>
        <button className="btn btn-sm" onClick={random} disabled={!images.length}>Au hasard</button>
        <button className="btn btn-sm btn-ghost" onClick={() => fileRef.current?.click()}>Importer une image</button>
        <input ref={fileRef} type="file" accept="image/jpeg,image/png" hidden onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = ''; }} />
      </div>

      <div className="detect-layout">
        <figure className="detect-figure">
          {result ? (
            <div className="detect-stage" style={{ aspectRatio: `${result.width} / ${result.height}` }}>
              <img src={`data:image/jpeg;base64,${result.image_base64}`} alt={result.name ? `Image ${result.name} du module 2` : 'Image importée'} />
              <svg viewBox={`0 0 ${result.width} ${result.height}`} preserveAspectRatio="none" aria-hidden="true">
                {result.ground_truth.map((b, i) => (
                  <rect key={`t${i}`} x={b[0]} y={b[1]} width={b[2] - b[0]} height={b[3] - b[1]} className="box-truth" />
                ))}
                {result.detections.map((d, i) => (
                  <g key={`d${i}`}>
                    <rect x={d.box_px[0]} y={d.box_px[1]} width={d.box_px[2] - d.box_px[0]} height={d.box_px[3] - d.box_px[1]} className="box-pred" />
                    <text x={d.box_px[0] + 4} y={Math.max(d.box_px[1] - 7, 16)} className="box-label">{d.label} {fr(d.confidence, 2)}</text>
                  </g>
                ))}
              </svg>
            </div>
          ) : <div className="detect-stage detect-empty"><Spinner /></div>}
          <figcaption>
            <span className="legend-pred">Détection YOLOv8n</span>
            {result?.source === 'module2' ? <span className="legend-truth">Annotation du module 2 (vérité)</span> : null}
          </figcaption>
        </figure>

        <div className="detect-side">
          {result?.verdict ? <p className={`detect-verdict ${VERDICT[result.verdict][1]}`}>{VERDICT[result.verdict][0]}</p> : null}
          <KV rows={[
            ['Image', result ? (result.source === 'import' ? upload?.name ?? 'Image importée' : `${result.name} (${result.split})`) : '...'],
            ['Détections', result ? String(result.detections.length) : '...'],
            ['Confiance', top ? fr(top.confidence, 3) : 'Aucune'],
            ['Recouvrement avec l’annotation (IoU)', result?.best_iou != null ? fr(result.best_iou, 3) : result?.source === 'import' ? 'Pas d’annotation' : 'Sans objet'],
            ['Distance de prise de vue', result?.shot ? `${fr(result.shot.distance_m, 1)} m` : 'Inconnue'],
            ['Focale', result?.shot ? `${fr(result.shot.lens_mm, 0)} mm` : 'Inconnue'],
            ['Temps d’inférence', result ? `${fr(result.inference_ms, 1)} ms (processeur)` : '...'],
          ]} />
          <div className="field mt-sm">
            <label htmlFor="det-conf">Seuil de confiance <output className="field-value">{fr(conf, 2)}</output></label>
            <input id="det-conf" className="range" type="range" min={0.05} max={0.95} step={0.05} value={conf} onChange={(e) => setConf(Number(e.target.value))} />
          </div>
          {error ? <p className="notice error mt-sm" role="alert">{error}</p> : null}
          <p className="small muted mt-sm">{status.model}, entrée {status.input_size} × {status.input_size} px. Le rendu Blender lui-même ne tourne pas dans l’application : il faut Blender et plusieurs secondes par image.</p>
        </div>
      </div>
    </Panel>
  );
}
