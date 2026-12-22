// The app's route tree, in its own module so the app (main.tsx), the jsdom tests (renderRoutes from
// strata-react/testing) and the stories build their routers from the same objects: a test that
// hand-copied the tree would keep passing after the app's routes changed.
//
// Routes are real paths (/log, /settings?tab=appearance), not #hashes: the server answers every
// page path with the app (src/app/server/app.py), so a reload or a shared link opens that screen,
// and anything a person would link to (sort, tab, page) lives in the URL's search.
import type { RouteObject } from 'react-router'
import { DrawScreen } from './screens/DrawScreen'
import { ExercisesScreen } from './screens/ExercisesScreen'
import { GuessScreen } from './screens/GuessScreen'
import { Layout } from './screens/Layout'
import { NotFoundScreen } from './screens/NotFoundScreen'
import { PicturesScreen } from './screens/PicturesScreen'
import { SettingsScreen } from './screens/SettingsScreen'
import { SystemScreen } from './screens/SystemScreen'
import { WorksheetScreen } from './screens/WorksheetScreen'
import { WriteScreen } from './screens/WriteScreen'

export const routes: RouteObject[] = [
  // The sheet has the whole window, so it is outside the app frame.
  { path: '/', element: <DrawScreen /> },
  { path: '/guess', element: <GuessScreen /> },
  { path: '/write', element: <WriteScreen /> },
  {
    element: <Layout />,
    children: [
      { path: 'pictures', element: <PicturesScreen /> },
      { path: 'worksheet', element: <WorksheetScreen /> },
      { path: 'exercises', element: <ExercisesScreen /> },
      { path: 'system', element: <SystemScreen /> },
      { path: 'settings', element: <SettingsScreen /> },
      { path: '*', element: <NotFoundScreen /> },
    ],
  },
]
