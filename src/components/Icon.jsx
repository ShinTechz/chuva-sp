// Ícones próprios, ilustrados em dois tons (traço Rich Azure, preenchimento Pale Teal, detalhe Soft Teal).
// As cores vêm de variáveis CSS, então acompanham o tema claro/escuro.
const L = 'var(--ic-line)';
const F = 'var(--ic-fill)';
const A = 'var(--ic-accent)';
const sw = { stroke: L, strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' };

const P = {
  search: <><circle cx="10.5" cy="10.5" r="6" fill={F} {...sw} /><path d="M15 15l4.5 4.5" {...sw} /></>,
  home: <><path d="M4 11l8-6.5 8 6.5v8.5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z" fill={F} {...sw} /><path d="M2.8 11.8L12 4.3l9.2 7.5" fill="none" stroke={A} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /><rect x="9.5" y="14" width="5" height="6.5" rx="1" fill={A} /></>,
  work: <><rect x="3.5" y="8" width="17" height="12" rx="2.5" fill={F} {...sw} /><path d="M9 8V6.2A1.7 1.7 0 0 1 10.7 4.5h2.6A1.7 1.7 0 0 1 15 6.2V8" fill="none" {...sw} /><path d="M3.5 13h17" stroke={A} strokeWidth="2" /><rect x="10.5" y="11.6" width="3" height="3" rx=".8" fill={A} /></>,
  star: <path d="M12 3.8l2.5 5.1 5.6.8-4 4 .9 5.6-5-2.6-5 2.6.9-5.6-4-4 5.6-.8z" fill={F} {...sw} />,
  plus: <path d="M12 5v14M5 12h14" stroke={L} strokeWidth="2.2" strokeLinecap="round" />,
  pin: <><path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z" fill={F} {...sw} /><circle cx="12" cy="10" r="2.4" fill={A} /></>,
  shop: <><path d="M4.5 9.5h15l-1 10a1 1 0 0 1-1 .9h-11a1 1 0 0 1-1-.9z" fill={F} {...sw} /><path d="M8.5 9.5V8a3.5 3.5 0 0 1 7 0v1.5" fill="none" {...sw} /><circle cx="12" cy="14.5" r="1.8" fill={A} /></>,
  health: <><rect x="4" y="4" width="16" height="16" rx="4" fill={F} {...sw} /><path d="M12 8v8M8 12h8" stroke={A} strokeWidth="2.6" strokeLinecap="round" /></>,
  school: <><path d="M3 9.5L12 5l9 4.5-9 4.5z" fill={F} {...sw} /><path d="M6.5 11.5V16c0 1.4 2.5 3 5.5 3s5.5-1.6 5.5-3v-4.5" fill="none" {...sw} /><path d="M21 9.5v5" stroke={A} strokeWidth="2" strokeLinecap="round" /></>,
  food: <><path d="M5 11h14a7 7 0 0 1-14 0z" fill={F} {...sw} /><path d="M9 4.5c0 1.5 1 1.5 1 3M13 4.5c0 1.5 1 1.5 1 3" stroke={A} strokeWidth="1.8" strokeLinecap="round" fill="none" /></>,
  place: <><path d="M5 20V9l7-4.5L19 9v11z" fill={F} {...sw} /><rect x="10" y="13.5" width="4" height="6.5" rx="1" fill={A} /></>,
  beach: <><path d="M3 18.5c3-1.6 6-1.6 9 0s6 1.6 9 0" fill="none" stroke={A} strokeWidth="2" strokeLinecap="round" /><path d="M12 16V7" {...sw} /><path d="M5 9a7 7 0 0 1 14 0z" fill={F} {...sw} /></>,
  park: <><circle cx="12" cy="9.5" r="5.5" fill={F} {...sw} /><path d="M12 15v5.5M9 20.5h6" {...sw} /><circle cx="12" cy="9.5" r="2" fill={A} /></>,
  road: <><path d="M8 3.5L5 20.5M16 3.5l3 17" {...sw} fill="none" /><path d="M12 5v3M12 11v3M12 17v3" stroke={A} strokeWidth="2.2" strokeLinecap="round" /></>,
  area: <><path d="M4 6.5l5-2 6 2 5-2v13l-5 2-6-2-5 2z" fill={F} {...sw} /><path d="M9 4.5v13M15 6.5v13" stroke={A} strokeWidth="1.6" /></>,
  dot: <><circle cx="12" cy="12" r="7" fill={F} {...sw} /><circle cx="12" cy="12" r="3" fill={A} /></>,
  car: <><path d="M4 15.5l1.6-5.2A2.5 2.5 0 0 1 8 8.5h8a2.5 2.5 0 0 1 2.4 1.8l1.6 5.2v2.8a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z" fill={F} {...sw} /><path d="M6.5 12.5h11" stroke={A} strokeWidth="2" strokeLinecap="round" /><circle cx="7.8" cy="16" r="1.4" fill={L} /><circle cx="16.2" cy="16" r="1.4" fill={L} /></>,
  bus: <><rect x="4.5" y="4" width="15" height="14" rx="2.5" fill={F} {...sw} /><path d="M4.5 12h15" fill="none" {...sw} /><path d="M7.5 18v2M16.5 18v2" fill="none" {...sw} /><circle cx="8" cy="15" r="1.2" fill={L} /><circle cx="16" cy="15" r="1.2" fill={L} /></>,
  train: <><rect x="5.5" y="3" width="13" height="14" rx="4" fill={F} {...sw} /><path d="M5.5 10.5h13M8.5 17l-2 3.5M15.5 17l2 3.5" fill="none" {...sw} /><circle cx="9" cy="13.8" r="1.2" fill={L} /><circle cx="15" cy="13.8" r="1.2" fill={L} /></>,
  walk: <><circle cx="13" cy="4.8" r="2" fill={A} /><path d="M10.5 20l1.8-5.5-2.3-2.2.8-4 3 2.2 2.7.8M12.3 14.5l2.7 2 1 3.5M10.8 8.3l-2.8 1.4-1 3" fill="none" {...sw} /></>,
  swap: <path d="M7 4v15M7 4L4 7M7 4l3 3M17 20V5M17 20l-3-3M17 20l3-3" fill="none" {...sw} />,
  download: <path d="M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 19.5h14" fill="none" stroke="var(--ic-line)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />,
  back: <path d="M15 5l-7 7 7 7" fill="none" stroke={L} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />,
  close: <path d="M6 6l12 12M18 6L6 18" stroke={L} strokeWidth="2.2" strokeLinecap="round" />,
  locate: <><circle cx="12" cy="12" r="6.5" fill={F} {...sw} /><circle cx="12" cy="12" r="2.4" fill={A} /><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3" {...sw} /></>,
  sun: <><circle cx="12" cy="12" r="4.2" fill={A} stroke={L} strokeWidth="1.8" /><path d="M12 2.8v2M12 19.2v2M2.8 12h2M19.2 12h2M5.5 5.5l1.4 1.4M17.1 17.1l1.4 1.4M5.5 18.5l1.4-1.4M17.1 6.9l1.4-1.4" {...sw} /></>,
  moon: <path d="M19.5 14.6A7.8 7.8 0 0 1 9.4 4.5a7.8 7.8 0 1 0 10.1 10.1z" fill={F} {...sw} />,
  report: <><path d="M12 3.5c3 4 5.5 7 5.5 10a5.5 5.5 0 0 1-11 0c0-3 2.5-6 5.5-10z" fill={F} {...sw} /><path d="M12 11v5M9.5 13.5h5" stroke={A} strokeWidth="2.2" strokeLinecap="round" /></>,
  rain: <><path d="M7 14.5a4 4 0 0 1-.4-8 5.5 5.5 0 0 1 10.6 1.2A3.4 3.4 0 0 1 17 14.5z" fill={F} {...sw} /><path d="M8.5 17.5l-1 2.5M12.5 17.5l-1 2.5M16.5 17.5l-1 2.5" stroke={A} strokeWidth="2" strokeLinecap="round" /></>,
  flood: <><rect x="3" y="3" width="18" height="18" rx="9" fill="var(--flood)" /><path d="M6.5 10.5q2.75-2.6 5.5 0t5.5 0M6.5 14.5q2.75-2.6 5.5 0t5.5 0" fill="none" stroke="#fff" strokeWidth="1.9" strokeLinecap="round" /></>,
  risk: <><path d="M12 3.5l9 15.5H3z" fill="var(--risk)" stroke="var(--risk)" strokeWidth="2" strokeLinejoin="round" /><path d="M12 9.5v4.5" stroke="#3A2600" strokeWidth="2.2" strokeLinecap="round" /><circle cx="12" cy="16.6" r="1.2" fill="#3A2600" /></>,
  gauge: <><path d="M8 4h8l-1.5 9h-5z" fill={F} {...sw} /><path d="M9.4 9.5h5.2" stroke={A} strokeWidth="2" /><path d="M12 13v4M8 20h8" {...sw} /></>,
  clock: <><circle cx="12" cy="12" r="8" fill={F} {...sw} /><path d="M12 7.5V12l3 2" {...sw} /></>,
  trash: <><path d="M5.5 7h13l-1 12.2a1.5 1.5 0 0 1-1.5 1.3H8a1.5 1.5 0 0 1-1.5-1.3z" fill={F} {...sw} /><path d="M4 7h16M9.5 7V4.8h5V7" {...sw} /></>,
  phone: <path d="M6.6 3.8l2.5-.4 1.5 4-2 1.4a11 11 0 0 0 6.6 6.6l1.4-2 4 1.5-.4 2.5a2 2 0 0 1-2.1 1.7C10.6 18.6 5.4 13.4 4.9 5.9a2 2 0 0 1 1.7-2.1z" fill={F} {...sw} />,
  share: <><circle cx="17.5" cy="5.5" r="2.5" fill={A} /><circle cx="6.5" cy="12" r="2.5" fill={A} /><circle cx="17.5" cy="18.5" r="2.5" fill={A} /><path d="M8.7 10.8l6.6-4M8.7 13.2l6.6 4" {...sw} /></>,
  check: <><circle cx="12" cy="12" r="8.5" fill={A} /><path d="M8.3 12.3l2.5 2.5 5-5.2" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></>,
  menu: <path d="M4.5 7h15M4.5 12h15M4.5 17h10" stroke={L} strokeWidth="2.2" strokeLinecap="round" />,
  gear: <><path d="M12 3.2l1.6 1.9 2.4-.5.8 2.3 2.3.8-.5 2.4 1.9 1.6-1.9 1.6.5 2.4-2.3.8-.8 2.3-2.4-.5L12 20.8l-1.6-1.9-2.4.5-.8-2.3-2.3-.8.5-2.4L3.5 12l1.9-1.6-.5-2.4 2.3-.8.8-2.3 2.4.5z" fill={F} {...sw} /><circle cx="12" cy="12" r="2.8" fill={A} /></>,
  thermo: <><path d="M10 4.5a2 2 0 0 1 4 0v9.2a3.8 3.8 0 1 1-4 0z" fill={F} {...sw} /><circle cx="12" cy="16.8" r="1.9" fill={A} /><path d="M12 9v6" stroke={A} strokeWidth="1.9" strokeLinecap="round" /></>,
  wind: <path d="M3.5 9h10.5a2.6 2.6 0 1 0-2.6-2.6M3.5 13h14.5a2.6 2.6 0 1 1-2.6 2.6M3.5 17h6" fill="none" {...sw} />,
  chevron: <path d="M7 10l5 5 5-5" fill="none" stroke={L} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />,
  info: <><circle cx="12" cy="12" r="8.5" fill={F} {...sw} /><path d="M12 11v5" stroke={L} strokeWidth="2" strokeLinecap="round" /><circle cx="12" cy="8" r="1.2" fill={L} /></>,
  live: <><circle cx="12" cy="12" r="3.2" fill={A} /><path d="M7.5 7.5a6.4 6.4 0 0 0 0 9M16.5 7.5a6.4 6.4 0 0 1 0 9" fill="none" {...sw} /></>,
};

export default function Icon({ name, size = 24, className = '', title }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} className={`icon ${className}`} aria-hidden={title ? undefined : 'true'} role={title ? 'img' : undefined} focusable="false">
      {title && <title>{title}</title>}
      {P[name]}
    </svg>
  );
}
