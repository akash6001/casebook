// One light and one dark theme. Until the person picks one, the computer's own setting decides.
const system = matchMedia('(prefers-color-scheme: dark)');
export const picked = () => { const m = localStorage.getItem('pd.mode'); return m === 'light' || m === 'dark' ? m : ''; };
export const isDark = () => (picked() || (system.matches ? 'dark' : 'light')) === 'dark';
const apply = () => { const m = picked(); m ? document.documentElement.dataset.mode = m : delete document.documentElement.dataset.mode; };
/** 'light', 'dark', or '' to follow the computer. */
export function setTheme(m) { m ? localStorage.setItem('pd.mode', m) : localStorage.removeItem('pd.mode'); apply(); dispatchEvent(new Event('desk-theme')); }
export const flipTheme = () => { const to = isDark() ? 'light' : 'dark'; setTheme((to === 'dark') === system.matches ? '' : to); };
system.addEventListener('change', () => dispatchEvent(new Event('desk-theme')));
localStorage.removeItem('pd.skin'); localStorage.removeItem('pd.narrow'); if (!picked()) localStorage.removeItem('pd.mode');  // left over from the first version
apply();
