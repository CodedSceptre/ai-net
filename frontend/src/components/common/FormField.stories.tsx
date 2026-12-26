import type { Meta, StoryObj } from '@storybook/react';
import { FormField } from './FormField';

const meta: Meta<typeof FormField> = {
  title: 'Common/FormField',
  component: FormField,
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component: [
          'Labelled input or textarea with inline validation states (untouched, valid, invalid) and optional helper text.',
          '',
          '### Accessibility Notes (WCAG 2.1 AA)',
          '- Every input is explicitly associated with a visible `<label htmlFor>` per [WCAG 1.3.1 Info and Relationships](https://www.w3.org/WAI/WCAG21/Understanding/info-and-relationships.html) and [WCAG 3.3.2 Labels or Instructions](https://www.w3.org/WAI/WCAG21/Understanding/labels-or-instructions.html).',
          '- Validation error messages are programmatically linked (`aria-invalid` / `aria-describedby`) per [WCAG 3.3.1 Error Identification](https://www.w3.org/WAI/WCAG21/Understanding/error-identification.html).',
        ].join('\n'),
      },
    },
  },
  argTypes: {
    as: { control: 'select', options: ['input', 'textarea'] },
    label: { control: 'text' },
    error: { control: 'text' },
    isTouched: { control: 'boolean' },
    helperText: { control: 'text' },
    disabled: { control: 'boolean' },
  },
};

export default meta;
type Story = StoryObj<typeof FormField>;

export const Default: Story = {
  args: { label: 'Wallet address', name: 'wallet', placeholder: 'G...' },
};

export const WithError: Story = {
  args: {
    label: 'Budget (XLM)',
    name: 'budget',
    value: '-5',
    isTouched: true,
    error: 'Budget must be a positive number',
  },
};

export const Valid: Story = {
  args: {
    label: 'Task prompt',
    name: 'prompt',
    value: 'Analyze the DeFi market in 2025',
    isTouched: true,
  },
};

export const TextareaVariant: Story = {
  args: {
    label: 'Task description',
    name: 'description',
    as: 'textarea',
    placeholder: 'Describe what you need…',
  },
};

export const WithHelperText: Story = {
  args: {
    label: 'API key',
    name: 'apikey',
    type: 'password',
    helperText: 'Your key is never stored on our servers.',
  },
};
