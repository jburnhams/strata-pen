import type { Meta, StoryObj } from '@storybook/react-vite'
import { picturesEmpty, picturesError, picturesLoading } from '../src/mocks/handlers'
import { AppAt } from './app-at'

const meta = {
  title: 'Screens/My pictures',
  render: () => <AppAt route="/pictures" />,
  tags: ['visual-wide'],
} satisfies Meta
export default meta
type Story = StoryObj<typeof meta>

export const Ready: Story = {}
export const Loading: Story = { beforeEach: ({ msw }) => msw.use(picturesLoading) }
export const Empty: Story = { beforeEach: ({ msw }) => msw.use(picturesEmpty) }
export const ServerError: Story = { beforeEach: ({ msw }) => msw.use(picturesError) }
export const Phone: Story = { tags: ['visual-phone'] }
