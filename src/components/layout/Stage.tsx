import { Box, Columns2, PenLine } from 'lucide-react';
import { lazy, Suspense } from 'react';
import { SPLIT_QUERY, useEffectiveViewMode, useMediaQuery, useUi, type CameraPreset, type ViewMode } from '../../ui/uiStore';
import { PanelEditor2D } from '../editor/PanelEditor2D';

// three.js + R3F are the heaviest part of the bundle: load them in parallel
// with the rest of the UI rather than blocking first paint.
const Viewer3D = lazy(() => import('../viewer/Viewer3D').then((m) => ({ default: m.Viewer3D })));

const PRESET_LABELS: Array<[CameraPreset, string]> = [
  ['hero', '3/4'],
  ['front', 'Front'],
  ['side', 'Side'],
  ['back', 'Back'],
  ['top', 'Top'],
];

function ViewSwitch({ mode }: { mode: ViewMode }) {
  const setViewMode = useUi((s) => s.setViewMode);
  const canSplit = useMediaQuery(SPLIT_QUERY);
  const options: Array<{ id: ViewMode; label: string; icon: typeof Box }> = [
    { id: '3d', label: '3D', icon: Box },
    ...(canSplit ? [{ id: 'split' as const, label: 'Split', icon: Columns2 }] : []),
    { id: '2d', label: 'Edit 2D', icon: PenLine },
  ];
  return (
    <div className="segmented glass view-switch" role="tablist" aria-label="View">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="tab"
          aria-selected={mode === o.id}
          className={mode === o.id ? 'active' : ''}
          onClick={() => setViewMode(o.id)}
        >
          <o.icon size={15} strokeWidth={2} />
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  );
}

function CameraPresets() {
  const requestCamera = useUi((s) => s.requestCamera);
  return (
    <div className="glass camera-presets" aria-label="Camera views">
      {PRESET_LABELS.map(([id, label]) => (
        <button key={id} type="button" onClick={() => requestCamera(id)}>
          {label}
        </button>
      ))}
    </div>
  );
}

export function Stage() {
  const mode = useEffectiveViewMode();
  const setViewMode = useUi((s) => s.setViewMode);

  return (
    <section className={`stage mode-${mode}`} aria-label="Product preview">
      <div
        className="stage-3d"
        onClick={mode === '2d' ? () => setViewMode('3d') : undefined}
        title={mode === '2d' ? 'Open 3D view' : undefined}
      >
        <Suspense
          fallback={
            <div className="viewer-loader">
              <span className="spinner" /> <span>Loading 3D studio…</span>
            </div>
          }
        >
          <Viewer3D />
        </Suspense>
        {mode !== '2d' && <CameraPresets />}
        {mode === '2d' && <span className="pip-label">Live 3D</span>}
      </div>
      <div className="stage-2d">
        <PanelEditor2D />
      </div>
      <ViewSwitch mode={mode} />
    </section>
  );
}
