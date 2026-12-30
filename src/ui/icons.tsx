const P: Record<string, string> = {
  bot: 'M7 9h10v7H7zM12 9V5.5M12 4v.01M10 12.5v.01M14 12.5v.01M7 14l-3 5M17 14l3 5M10 16l-1 4M14 16l1 4', spray: 'M9 9h6v11H9zM10.5 9V6h3v3M17 5v.01M20 3v.01M20 7v.01M17 9v.01', look: 'M2 12c4-7 16-7 20 0-4 7-16 7-20 0zM12 12m-3 0a3 3 0 106 0 3 3 0 10-6 0',
  suit: 'M8 3h8l1.5 6-1 6.5L12 21l-4.5-5.5-1-6.5zM8.5 10.5l2.5 1M15.5 10.5l-2.5 1M12 3v4',
  lattice: 'M4 4h16v16H4zM4 4l16 16M20 4L4 20M12 4l-8 8 8 8 8-8z',
  design: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8',
  play: 'M7 4.5v15l12-7.5z', select: 'M5 3l13 8.5-5.6 1.3L9.6 19z', add: 'M12 5v14M5 12h14', bond: 'M9 12h6M5.5 12m-3 0a3 3 0 106 0 3 3 0 10-6 0M18.5 12m-3 0a3 3 0 106 0 3 3 0 10-6 0',
  measure: 'M3 15L15 3l6 6L9 21zM8 10l2 2M11 7l2 2M14 4M5 13l2 2', trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
  undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3', redo: 'M15 14l5-5-5-5M20 9H10a6 6 0 000 12h3', fit: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  library: 'M4 4h5v16H4zM9 4h5v16H9zM14.5 5l4.8-1.2L23 19l-4.7 1.2z', close: 'M6 6l12 12M18 6L6 18', grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  info: 'M12 11v6M12 7.5v.01M12 12m-9 0a9 9 0 1018 0 9 9 0 10-18 0', search: 'M10.5 10.5m-6 0a6 6 0 1012 0 6 6 0 10-12 0M15 15l5 5', more: 'M5 12h.01M12 12h.01M19 12h.01', chevron: 'M8 10l4 4 4-4', copy: 'M8 8h12v12H8zM16 8V4H4v12h4', tube: 'M6 4c0 1.7 2.7 3 6 3s6-1.3 6-3-2.7-3-6-3-6 1.3-6 3zM6 4v16c0 1.7 2.7 3 6 3s6-1.3 6-3V4',
}
export const Icon = ({ name, size = 20 }: { name: string; size?: number }) =>
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={name === 'more' ? 3 : 1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={P[name]} /></svg>

/** Ink means measured, pencil hatching means calculated, a dashed outline means nobody has checked. */
export function Mark({ kind, size = 16 }: { kind: string; size?: number }) {
  const id = `h${kind}`
  return <svg className={`mark ${kind}`} width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
    <defs><pattern id={id} width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="1.5" height="3" fill="currentColor" /></pattern></defs>
    {kind === 'measured' || kind === 'made' ? <circle cx="8" cy="8" r="6.5" fill="currentColor" />
      : kind === 'checked' ? <><circle cx="8" cy="8" r="6" fill={`url(#${id})`} stroke="currentColor" strokeWidth="1.4" /><circle cx="8" cy="8" r="2.6" fill="currentColor" /></>
      : kind === 'calculated' || kind === 'plausible' ? <circle cx="8" cy="8" r="6" fill={`url(#${id})`} stroke="currentColor" strokeWidth="1.4" />
      : kind === 'idea' ? <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeDasharray="2.6 2.1" />
      : <path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />}
  </svg>
}
