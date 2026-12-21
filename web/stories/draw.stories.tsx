import type { Meta, StoryObj } from '@storybook/react-vite'
import { AppAt } from './app-at'

// The drawing sheet, empty. Drawing on it is screenshotted in route mode (strata-visual.config.ts).
const meta = {
  title: 'Screens/Draw',
  render: () => <AppAt route="/" />,
  tags: ['visual-wide'],
  beforeEach: () => localStorage.removeItem('strata-pen:board'),
} satisfies Meta
export default meta
type Story = StoryObj<typeof meta>

export const Empty: Story = {}
export const Phone: Story = { tags: ['visual-phone'] }
