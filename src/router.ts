import { useEffect, useState } from 'react';

export type Route =
  | 'home'
  | 'play'
  | 'practice'
  | 'tutorial'
  | 'lesson'
  | 'tutorial-hand'
  | 'training'
  | 'rankings'
  | 'stats'
  | 'settings';

export interface Location {
  route: Route;
  param?: string;
}

const ROUTES: Route[] = ['home', 'play', 'practice', 'tutorial', 'lesson', 'tutorial-hand', 'training', 'rankings', 'stats', 'settings'];

function parse(hash: string): Location {
  const [r, param] = hash.replace(/^#\/?/, '').split('/');
  const route = (ROUTES as string[]).includes(r) ? (r as Route) : 'home';
  return { route, param };
}

export function useLocation(): Location {
  const [loc, setLoc] = useState(() => parse(window.location.hash));
  useEffect(() => {
    const on = () => setLoc(parse(window.location.hash));
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return loc;
}

export function navigate(route: Route, param?: string, replace = false) {
  const hash = route === 'home' ? '#/' : `#/${route}${param ? '/' + param : ''}`;
  if (replace) window.location.replace(hash);
  else window.location.hash = hash;
}
