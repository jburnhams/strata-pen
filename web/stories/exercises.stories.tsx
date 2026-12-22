import type { Meta, StoryObj } from '@storybook/react-vite'
import { exercisesError } from '../src/mocks/handlers'
import { AppAt } from './app-at'

const meta = {
  title: 'Screens/Exercises',
  render: () => <AppAt route="/exercises" />,
  tags: ['visual-wide'],
} satisfies Meta
export default meta
type Story = StoryObj<typeof meta>

export const Tracing: Story = {}
export const Colouring: Story = { render: () => <AppAt route="/exercises?exercise=house" /> }
export const ServerError: Story = { beforeEach: ({ msw }) => msw.use(exercisesError) }
export const Phone: Story = { tags: ['visual-phone'] }
