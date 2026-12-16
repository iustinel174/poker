import { useEffect } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { useLocation } from './router';
import { useStore } from './state/store';
import { settingsStore, animationsOn } from './state/settings';
import { unlockAudio } from './audio/sfx';
import { Home } from './screens/Home';
import { TableScreen } from './screens/Table';
import { TutorialMenu, LessonScreen, TutorialHand } from './screens/Tutorial';
import { Training } from './screens/Training';
import { Rankings } from './screens/Rankings';
import { StatsScreen } from './screens/Stats';
import { SettingsScreen } from './screens/Settings';

export function App() {
  const loc = useLocation();
  const settings = useStore(settingsStore);
  const anim = animationsOn(settings);

  useEffect(() => {
    const once = () => {
      unlockAudio();
      window.removeEventListener('pointerdown', once);
    };
    window.addEventListener('pointerdown', once);
    return () => window.removeEventListener('pointerdown', once);
  }, []);

  let screen: React.ReactNode;
  switch (loc.route) {
    case 'play':
      screen = <TableScreen mode="quick" />;
      break;
    case 'practice':
      screen = <TableScreen mode="practice" />;
      break;
    case 'tutorial':
      screen = <TutorialMenu />;
      break;
    case 'lesson':
      screen = <LessonScreen lesson={Number(loc.param) || 1} />;
      break;
    case 'tutorial-hand':
      screen = <TutorialHand />;
      break;
    case 'training':
      screen = <Training />;
      break;
    case 'rankings':
      screen = <Rankings />;
      break;
    case 'stats':
      screen = <StatsScreen />;
      break;
    case 'settings':
      screen = <SettingsScreen />;
      break;
    default:
      screen = <Home />;
  }

  return (
    <MotionConfig reducedMotion={anim ? 'never' : 'always'} transition={anim ? undefined : { duration: 0 }}>
      <div className={`app ${anim ? '' : 'no-anim'}`}>
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            key={loc.route + (loc.param ?? '')}
            className="route"
            initial={anim ? { opacity: 0, x: loc.route === 'home' ? -24 : 24 } : false}
            animate={{ opacity: 1, x: 0 }}
            exit={anim ? { opacity: 0, x: loc.route === 'home' ? 24 : -24 } : { opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.2, 0.7, 0.2, 1] }}
          >
            {screen}
          </motion.div>
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
