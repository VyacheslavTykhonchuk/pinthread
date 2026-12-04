// Small inline icons (stroke, 16px) so the UI needs no icon library and nothing is fetched.
const base = {
  width: 16,
  height: 16,
  viewBox: '0 0 16 16',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.5,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
  focusable: false,
} as const;

export const CheckIcon = () => (
  <svg {...base}>
    <path d="M3.5 8.5l3 3 6-7" />
  </svg>
);
export const UndoIcon = () => (
  <svg {...base}>
    <path d="M5.5 3.5L3 6l2.5 2.5M3 6h6.5a3.5 3.5 0 010 7H6" />
  </svg>
);
export const MoreIcon = () => (
  <svg {...base} fill="currentColor" stroke="none">
    <circle cx="3.5" cy="8" r="1.3" />
    <circle cx="8" cy="8" r="1.3" />
    <circle cx="12.5" cy="8" r="1.3" />
  </svg>
);
export const CloseIcon = () => (
  <svg {...base}>
    <path d="M4 4l8 8M12 4l-8 8" />
  </svg>
);
export const ChevronLeftIcon = () => (
  <svg {...base}>
    <path d="M9.5 3.5L5 8l4.5 4.5" />
  </svg>
);
export const ChevronRightIcon = () => (
  <svg {...base}>
    <path d="M6.5 3.5L11 8l-4.5 4.5" />
  </svg>
);
export const TicketIcon = () => (
  <svg {...base}>
    <path d="M2.5 5.5a1 1 0 011-1h9a1 1 0 011 1V7a1.2 1.2 0 000 2v1.5a1 1 0 01-1 1h-9a1 1 0 01-1-1V9a1.2 1.2 0 000-2V5.5z" />
  </svg>
);
export const ExternalIcon = () => (
  <svg {...base} width={12} height={12}>
    <path d="M6 3.5H3.5v9h9V10M9 3.5h3.5V7M12.5 3.5L7 9" />
  </svg>
);
export const PencilIcon = () => (
  <svg {...base}>
    <path d="M10.5 3.5l2 2M3 13l.5-2.5 7-7 2 2-7 7L3 13z" />
  </svg>
);
export const TrashIcon = () => (
  <svg {...base}>
    <path d="M3.5 5h9M6.5 5V3.5h3V5M5 5l.5 7.5h5L11 5" />
  </svg>
);
export const SendIcon = () => (
  <svg {...base}>
    <path d="M3 8h10M8.5 3.5L13 8l-4.5 4.5" />
  </svg>
);
export const CopyIcon = () => (
  <svg {...base}>
    <rect x="5.5" y="5.5" width="7" height="7" rx="1.2" />
    <path d="M3.5 10V4.7a1.2 1.2 0 011.2-1.2H10" />
  </svg>
);
