import type { Meta, StoryObj } from '@storybook/react-vite'
import { AppAt } from './app-at'

const meta = {
  title: 'Screens/Recognition',
  tags: ['visual-wide'],
} satisfies Meta
export default meta
type Story = StoryObj<typeof meta>

export const Guess: Story = { render: () => <AppAt route="/guess" /> }
export const GuessPhone: Story = { render: () => <AppAt route="/guess" />, tags: ['visual-phone'] }
export const Write: Story = { render: () => <AppAt route="/write" /> }
export const WritePhone: Story = { render: () => <AppAt route="/write" />, tags: ['visual-phone'] }
