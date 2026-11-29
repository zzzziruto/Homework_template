const paths={
 gear:'<path d="m9.5 3-.6 2.1-1.6.9-2.1-.5-2.5 4.3 1.5 1.6v1.8l-1.5 1.6 2.5 4.3 2.1-.5 1.6.9.6 2.1h5l.6-2.1 1.6-.9 2.1.5 2.5-4.3-1.5-1.6v-1.8l1.5-1.6-2.5-4.3-2.1.5-1.6-.9-.6-2.1z"/><circle cx="12" cy="12" r="3.1"/>',
 help:'<circle cx="12" cy="12" r="10"/><path d="M8.8 8.5a3.3 3.3 0 0 1 6.4 1c0 2.3-3.2 2.4-3.2 5"/><circle cx="12" cy="18" r=".7" fill="currentColor" stroke="none"/>',
 close:'<path d="m5 5 14 14M19 5 5 19"/>',
 move:'<path d="M4 6h16M4 12h16M4 18h16"/>',
 minus:'<circle cx="12" cy="12" r="9"/><path d="M7 12h10"/>',
 plus:'<path d="M12 3v18M3 12h18"/>',
 copy:'<rect x="8" y="4" width="12" height="15" rx="3" fill="currentColor" stroke="none"/><path d="M8 8H6a3 3 0 0 0-3 3v9a3 3 0 0 0 3 3h6a3 3 0 0 0 3-3v-1"/>'
};
export const icon=name=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]||''}</svg>`;
