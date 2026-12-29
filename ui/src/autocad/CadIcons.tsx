// Crisp vector SVG icons styled after Autodesk AutoCAD 2026 dark theme (2-tone strokes)

export type CadIconName =
  | 'new' | 'open' | 'save' | 'plot' | 'undo' | 'redo'
  | 'select' | 'move' | 'copy' | 'scale' | 'rotate' | 'mirror'
  | 'trim' | 'extend' | 'fillet' | 'chamfer' | 'array' | 'offset' | 'explode' | 'group' | 'matchprop'
  | 'line' | 'polyline' | 'circle' | 'arc' | 'rect' | 'revcloud' | 'spline' | 'ellipse' | 'polygon'
  | 'text' | 'dimension' | 'dim_aligned' | 'dim_angular' | 'leader' | 'table' | 'dimstyle' | 'hatch'
  | 'insert' | 'design_center' | 'palettes' | 'layers'
  | 'measure_dist' | 'measure_area' | 'id_point' | 'check' | 'list' | 'ai'
  | 'zoom_in' | 'zoom_out' | 'fit' | 'pan' | 'vp_1' | 'vp_2v' | 'vp_2h' | 'cube_3d'
  | 'dxf' | 'svg' | 'ortho' | 'osnap' | 'polar' | 'grid' | 'snap' | 'lw'
  | 'collab' | 'perf' | 'interop' | 'verify' | 'template' | 'chevron_up' | 'chevron_down'

const ACCENT = '#38bdf8'
const WARN = '#facc15'

export function CadIcon({ name, size = 18, className = '' }: { name: CadIconName; size?: number; className?: string }) {
  const s = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.65,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className: `shrink-0 ${className}`,
    'aria-hidden': true,
  }

  switch (name) {
    // Quick Access
    case 'new':
      return <svg {...s}><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v4h4" /><path d="M12 11v6M9 14h6" stroke={ACCENT} /></svg>
    case 'open':
      return <svg {...s}><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v1H5l-2 9V7z" /><path d="M5 10h16l-2 9H3z" stroke={ACCENT} /></svg>
    case 'save':
      return <svg {...s}><path d="M5 3h11l3 3v15H5z" /><path d="M8 3v6h7V3" stroke={ACCENT} /><rect x="8" y="13" width="8" height="8" rx="1" /></svg>
    case 'plot':
      return <svg {...s}><path d="M6 9V3h12v6" /><rect x="3" y="9" width="18" height="8" rx="2" /><path d="M6 14h12v7H6z" fill="#0e1219" /><path d="M9 17h6" stroke={ACCENT} /></svg>
    case 'undo':
      return <svg {...s}><path d="M9 14L4 9l5-5" stroke={ACCENT} /><path d="M4 9h10a6 6 0 0 1 0 12h-3" /></svg>
    case 'redo':
      return <svg {...s}><path d="M15 14l5-5-5-5" stroke={ACCENT} /><path d="M20 9H10a6 6 0 0 0 0 12h3" /></svg>

    // Modify
    case 'select':
      return <svg {...s}><path d="M5 3l14 7-6 2-2 6z" fill="currentColor" fillOpacity="0.18" /></svg>
    case 'move':
      return <svg {...s}><path d="M12 2v20M2 12h20" stroke={ACCENT} /><path d="M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3M19 9l3 3-3 3" /></svg>
    case 'copy':
      return <svg {...s}><rect x="4" y="4" width="10" height="10" rx="1" /><rect x="10" y="10" width="10" height="10" rx="1" stroke={ACCENT} fill="#141923" fillOpacity="0.6" /></svg>
    case 'scale':
      return <svg {...s}><rect x="3" y="11" width="9" height="9" rx="1" /><rect x="3" y="3" width="18" height="18" rx="1" strokeDasharray="3 2" opacity="0.7" /><path d="M13 11l6-6M14 5h5v5" stroke={ACCENT} /></svg>
    case 'rotate':
      return <svg {...s}><path d="M20 11a8 8 0 1 0-2.3 5.7" stroke={ACCENT} /><path d="M20 5v6h-6" /><circle cx="12" cy="12" r="2" fill="currentColor" /></svg>
    case 'mirror':
      return <svg {...s}><path d="M12 3v18" strokeDasharray="3 2" stroke={ACCENT} /><path d="M9 7L3 17h6z" /><path d="M15 7l6 10h-6z" opacity="0.8" /></svg>
    case 'trim':
      return <svg {...s}><path d="M4 6l16 12M4 18L20 6" /><circle cx="12" cy="12" r="2" stroke={ACCENT} fill="#141923" /></svg>
    case 'extend':
      return <svg {...s}><path d="M19 4v16" stroke={ACCENT} strokeWidth="2" /><path d="M4 12h12" /><path d="M12 8l4 4-4 4" /></svg>
    case 'fillet':
      return <svg {...s}><path d="M5 19V11a6 6 0 0 1 6-6h8" stroke={ACCENT} strokeWidth="2" /><path d="M5 11V5h6" strokeDasharray="2 2" opacity="0.55" /></svg>
    case 'chamfer':
      return <svg {...s}><path d="M5 19v-8l6-6h8" stroke={ACCENT} strokeWidth="2" /><path d="M5 11V5h6" strokeDasharray="2 2" opacity="0.55" /></svg>
    case 'array':
      return <svg {...s}><rect x="4" y="4" width="6" height="6" rx="1" stroke={ACCENT} /><rect x="14" y="4" width="6" height="6" rx="1" /><rect x="4" y="14" width="6" height="6" rx="1" /><rect x="14" y="14" width="6" height="6" rx="1" /></svg>
    case 'offset':
      return <svg {...s}><path d="M5 19V9a4 4 0 0 1 4-4h10" /><path d="M10 19v-6a3 3 0 0 1 3-3h6" stroke={ACCENT} /></svg>
    case 'explode':
      return <svg {...s}><rect x="9" y="9" width="6" height="6" /><path d="M9 5H5v4M15 5h4v4M5 15v4h4M19 15v4h-4" stroke={ACCENT} /></svg>
    case 'group':
      return <svg {...s}><rect x="4" y="4" width="16" height="16" rx="1.5" strokeDasharray="3 2" stroke={ACCENT} /><circle cx="9.5" cy="9.5" r="2.5" /><rect x="12" y="12" width="5" height="5" /></svg>
    case 'matchprop':
      return <svg {...s}><path d="M7 16l7-11 4 4-11 7z" /><path d="M4 20c1.5 0 3-.8 3-2.5S5.5 15 4 15s-1.5 1-1.5 2.5S2.5 20 4 20z" stroke={WARN} /></svg>

    // Draw
    case 'line':
      return <svg {...s}><path d="M4 19L20 5" /><circle cx="4" cy="19" r="2" fill={ACCENT} stroke="none" /><circle cx="20" cy="5" r="2" fill={ACCENT} stroke="none" /></svg>
    case 'polyline':
      return <svg {...s}><path d="M3 17l5-9 6 5 7-8" /><circle cx="3" cy="17" r="1.7" fill={ACCENT} stroke="none" /><circle cx="8" cy="8" r="1.7" fill={ACCENT} stroke="none" /><circle cx="14" cy="13" r="1.7" fill={ACCENT} stroke="none" /><circle cx="21" cy="5" r="1.7" fill={ACCENT} stroke="none" /></svg>
    case 'circle':
      return <svg {...s}><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="1.7" fill={ACCENT} stroke="none" /></svg>
    case 'arc':
      return <svg {...s}><path d="M4 18A12 12 0 0 1 20 8" /><circle cx="4" cy="18" r="1.7" fill={ACCENT} stroke="none" /><circle cx="20" cy="8" r="1.7" fill={ACCENT} stroke="none" /></svg>
    case 'rect':
      return <svg {...s}><rect x="4" y="6" width="16" height="12" rx="0.5" /><circle cx="4" cy="6" r="1.7" fill={ACCENT} stroke="none" /><circle cx="20" cy="18" r="1.7" fill={ACCENT} stroke="none" /></svg>
    case 'revcloud':
      return <svg {...s}><path d="M6 16a3 3 0 0 1-1-5.8A3.5 3.5 0 0 1 11 6a3.5 3.5 0 0 1 6.5 1.8 3 3 0 0 1 .5 5.9 3 3 0 0 1-3 2.3H6z" stroke="#4ade80" /></svg>
    case 'spline':
      return <svg {...s}><path d="M3 16c4-10 10 8 18-8" /><circle cx="3" cy="16" r="1.5" fill={ACCENT} stroke="none" /><circle cx="11" cy="11" r="1.5" fill={ACCENT} stroke="none" /><circle cx="21" cy="8" r="1.5" fill={ACCENT} stroke="none" /></svg>
    case 'ellipse':
      return <svg {...s}><ellipse cx="12" cy="12" rx="9" ry="5.5" /><circle cx="12" cy="12" r="1.5" fill={ACCENT} stroke="none" /></svg>
    case 'polygon':
      return <svg {...s}><polygon points="12,3 20,7.5 20,16.5 12,21 4,16.5 4,7.5" /><circle cx="12" cy="12" r="1.4" fill={ACCENT} stroke="none" /></svg>

    // Annotation
    case 'text':
      return <svg {...s}><path d="M5 19L12 5l7 14M8 14h8" /><path d="M3 19h4M17 19h4" stroke={ACCENT} /></svg>
    case 'dimension':
      return <svg {...s}><path d="M4 19V7M20 19V7" opacity="0.65" /><path d="M4 9h16" stroke={ACCENT} /><path d="M7 6.5L4 9l3 2.5M17 6.5L20 9l-3 2.5" stroke={ACCENT} /></svg>
    case 'dim_aligned':
      return <svg {...s}><path d="M4 15l5 5M15 4l5 5" opacity="0.65" /><path d="M6.5 17.5L17.5 6.5" stroke={ACCENT} /></svg>
    case 'dim_angular':
      return <svg {...s}><path d="M4 19h16M4 19L17 6" /><path d="M12.5 19a8.5 8.5 0 0 0-2.5-6" stroke={ACCENT} /></svg>
    case 'leader':
      return <svg {...s}><path d="M4 18l8-10h8" stroke={ACCENT} /><path d="M4 14v4h4" stroke={ACCENT} /><path d="M14 12h6" opacity="0.7" /></svg>
    case 'table':
      return <svg {...s}><rect x="3" y="4" width="18" height="16" rx="1" /><path d="M3 9h18M3 14h18M9 9v11M15 9v11" stroke={ACCENT} /></svg>
    case 'dimstyle':
      return <svg {...s}><path d="M3 7h18M6 4v6M18 4v6" stroke={ACCENT} /><path d="M5 16h9M14 14l4 2-4 2z" /><circle cx="7" cy="19" r="1.5" fill={WARN} stroke="none" /></svg>
    case 'hatch':
      return <svg {...s}><rect x="4" y="4" width="16" height="16" rx="1" /><path d="M4 10l6-6M4 16L16 4M8 20L20 8M14 20l6-6" stroke={ACCENT} /></svg>

    // Blocks / Palettes / Layers
    case 'insert':
      return <svg {...s}><rect x="4" y="4" width="11" height="11" rx="1" /><path d="M15 15h5v5h-5z" stroke={ACCENT} /><path d="M12 12l5 5" stroke={ACCENT} /></svg>
    case 'design_center':
      return <svg {...s}><rect x="3" y="4" width="18" height="16" rx="1.5" /><path d="M9 4v16" /><path d="M12 9h6M12 13h6M12 17h4" stroke={ACCENT} /></svg>
    case 'palettes':
      return <svg {...s}><rect x="3" y="3" width="8" height="18" rx="1" stroke={ACCENT} /><rect x="13" y="3" width="8" height="8" rx="1" /><rect x="13" y="13" width="8" height="8" rx="1" /></svg>
    case 'layers':
      return <svg {...s}><path d="M12 3l9 5-9 5-9-5z" stroke={ACCENT} /><path d="M3 13l9 5 9-5" /><path d="M3 17l9 5 9-5" opacity="0.65" /></svg>
    case 'template':
      return <svg {...s}><rect x="4" y="3" width="16" height="18" rx="1.5" /><path d="M4 9h16M10 9v12" stroke={ACCENT} /></svg>

    // Utilities & Measure
    case 'measure_dist':
      return <svg {...s}><rect x="3" y="8" width="18" height="8" rx="1" /><path d="M7 8v3M11 8v4M15 8v3M19 8v3" stroke={ACCENT} /></svg>
    case 'measure_area':
      return <svg {...s}><polygon points="4,18 6,6 19,8 17,19" fill={ACCENT} fillOpacity="0.2" stroke={ACCENT} /><circle cx="6" cy="6" r="1.5" fill="currentColor" stroke="none" /><circle cx="19" cy="8" r="1.5" fill="currentColor" stroke="none" /></svg>
    case 'id_point':
      return <svg {...s}><circle cx="12" cy="12" r="4" stroke={ACCENT} /><path d="M12 3v5M12 16v5M3 12h5M16 12h5" /></svg>
    case 'check':
      return <svg {...s}><circle cx="12" cy="12" r="9" /><path d="M8.5 12.5l2.5 2.5 5-5.5" stroke="#4ade80" strokeWidth="2" /></svg>
    case 'list':
      return <svg {...s}><path d="M8 6h13M8 12h13M8 18h13" /><circle cx="4" cy="6" r="1" fill={ACCENT} stroke="none" /><circle cx="4" cy="12" r="1" fill={ACCENT} stroke="none" /><circle cx="4" cy="18" r="1" fill={ACCENT} stroke="none" /></svg>
    case 'ai':
      return <svg {...s}><path d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2z" stroke={WARN} fill={WARN} fillOpacity="0.2" /></svg>

    // Navigation & View
    case 'zoom_in':
      return <svg {...s}><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /><path d="M11 8v6M8 11h6" stroke={ACCENT} /></svg>
    case 'zoom_out':
      return <svg {...s}><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /><path d="M8 11h6" stroke={ACCENT} /></svg>
    case 'fit':
      return <svg {...s}><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" stroke={ACCENT} /><rect x="9" y="9" width="6" height="6" rx="0.5" /></svg>
    case 'pan':
      return <svg {...s}><path d="M8 12V6a1.5 1.5 0 0 1 3 0v5M11 11V4.5a1.5 1.5 0 0 1 3 0V11M14 11V6a1.5 1.5 0 0 1 3 0v7a6 6 0 0 1-6 6h-1a5 5 0 0 1-4.5-3L4 13a1.5 1.5 0 0 1 2.4-1.8L8 13" /></svg>
    case 'vp_1':
      return <svg {...s}><rect x="4" y="5" width="16" height="14" rx="1" stroke={ACCENT} /></svg>
    case 'vp_2v':
      return <svg {...s}><rect x="4" y="5" width="16" height="14" rx="1" /><path d="M12 5v14" stroke={ACCENT} /></svg>
    case 'vp_2h':
      return <svg {...s}><rect x="4" y="5" width="16" height="14" rx="1" /><path d="M4 12h16" stroke={ACCENT} /></svg>
    case 'cube_3d':
      return <svg {...s}><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" /><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5" stroke={ACCENT} /></svg>

    // Export / Status / External Suites
    case 'dxf':
    case 'svg':
      return <svg {...s}><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v4h4" /><path d="M12 11v6M9.5 14.5L12 17l2.5-2.5" stroke={ACCENT} /></svg>
    case 'ortho':
      return <svg {...s}><path d="M5 19V5M5 19h14" stroke={ACCENT} strokeWidth="2" /><path d="M5 14h5v5" /></svg>
    case 'osnap':
      return <svg {...s}><rect x="5" y="5" width="14" height="14" /><circle cx="19" cy="5" r="2.2" fill={ACCENT} stroke="none" /></svg>
    case 'polar':
      return <svg {...s}><path d="M4 19h16M4 19L18 7" stroke={ACCENT} /><path d="M12 19a8 8 0 0 0-2-5" /></svg>
    case 'grid':
      return <svg {...s}><path d="M4 8h16M4 16h16M8 4v16M16 4v16" opacity="0.85" /></svg>
    case 'snap':
      return <svg {...s}><circle cx="7" cy="7" r="1.5" fill="currentColor" stroke="none" /><circle cx="17" cy="7" r="1.5" fill="currentColor" stroke="none" /><circle cx="12" cy="12" r="2" fill={ACCENT} stroke="none" /><circle cx="7" cy="17" r="1.5" fill="currentColor" stroke="none" /><circle cx="17" cy="17" r="1.5" fill="currentColor" stroke="none" /></svg>
    case 'lw':
      return <svg {...s}><path d="M4 7h16" strokeWidth="1" /><path d="M4 12h16" strokeWidth="2" stroke={ACCENT} /><path d="M4 18h16" strokeWidth="3.2" /></svg>
    case 'collab':
      return <svg {...s}><circle cx="9" cy="8" r="3" /><circle cx="16.5" cy="9.5" r="2.3" stroke={ACCENT} /><path d="M3 19a6 6 0 0 1 12 0M15 19a4.5 4.5 0 0 1 6-4.2" /></svg>
    case 'perf':
      return <svg {...s}><path d="M4 18a8 8 0 1 1 16 0" /><path d="M12 14l4-5" stroke={ACCENT} strokeWidth="2" /><circle cx="12" cy="14" r="1.5" fill="currentColor" stroke="none" /></svg>
    case 'interop':
      return <svg {...s}><path d="M4 8h12M13 5l3 3-3 3" stroke={ACCENT} /><path d="M20 16H8M11 13l-3 3 3 3" /></svg>
    case 'verify':
      return <svg {...s}><path d="M12 3l8 3v6c0 5-3.4 8-8 9-4.6-1-8-4-8-9V6z" /><path d="M8.5 12l2.5 2.5 4.5-5" stroke="#4ade80" strokeWidth="2" /></svg>
    case 'chevron_up':
      return <svg {...s}><path d="M6 15l6-6 6 6" /></svg>
    case 'chevron_down':
      return <svg {...s}><path d="M6 9l6 6 6-6" /></svg>
  }
}
