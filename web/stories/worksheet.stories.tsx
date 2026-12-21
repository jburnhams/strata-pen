import type { Meta, StoryObj } from '@storybook/react-vite'
import { worksheetsError } from '../src/mocks/handlers'
import { AppAt } from './app-at'

const meta = {
  title: 'Screens/Worksheet',
  render: () => <AppAt route="/worksheet" />,
  tags: ['visual-wide'],
} satisfies Meta
export default meta
type Story = StoryObj<typeof meta>

export const Ready: Story = {}
export const ServerError: Story = { beforeEach: ({ msw }) => msw.use(worksheetsError) }
export const Phone: Story = { tags: ['visual-phone'] }
