// The visual suite, run by strata-react's own runner (`strata-visual`, from strata-react/visual):
// Playwright Chromium screenshots, light and dark, compared with committed baselines in
// tests/visual/baselines/ by pixelmatch. Two targets:
//
// - storybook: every story of the built Storybook (each screen in each server state);
// - app: the production build served as the Python server would (history fallback), each route at
//   a wide and a phone viewport, with every request answered in Node by the same MSW handlers the
//   jsdom tests use. Route states here are the ones a story cannot reach without a click: a removal
//   with its Undo bar, the bulk bar, a field's error. None of them writes to the mock server (the
//   removal is still inside its undo window when the shot is taken), so shots cannot affect each other.
//
// `npm run test:visual` builds both and compares; `npm run test:visual:update` writes new
// baselines. Look at a diff in tests/visual/output/ before accepting it.
import { defineVisualConfig } from 'strata-react/visual'
import { handlers } from './src/mocks/handlers'

// The clock is frozen: the System screen's "up 4 h" is the time since the server started, which moves every run otherwise.
export default defineVisualConfig({
  time: '2026-11-09T12:00:00Z',
  storybook: 'storybook-static',
  app: {
    dir: 'dist-visual',
    handlers,
    viewports: ['wide', 'phone'],
    routes: [
      {
        name: 'draw',
        path: '/',
        states: {
          empty: [],
          // Two lines drawn with the mouse, held still long enough that both take the same width every run.
          drawn: {
            setup: async page => {
              const box = await page.getByRole('img', { name: /^My picture/ }).boundingBox()
              if (!box) throw new Error('no sheet')
              for (const y of [0.3, 0.6]) {
                await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * y)
                await page.mouse.down()
                await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * y)
                await page.mouse.up()
              }
              await page.getByRole('img', { name: 'My picture, 2 marks' }).waitFor()
              await page.mouse.move(0, 0)
            },
          },
        },
      },
      { name: 'guess', path: '/guess' },
      { name: 'write', path: '/write' },
      { name: 'pictures', path: '/pictures' },
      { name: 'worksheet', path: '/worksheet' },
      { name: 'exercises', path: '/exercises', states: { trace: [], colour: { path: '/exercises?exercise=house' } } },
      { name: 'system', path: '/system' },
      { name: 'settings', path: '/settings', states: { general: [], appearance: { path: '/settings?tab=appearance' } } },
    ],
  },
})
