import type { Meta, StoryObj } from '@storybook/react';
import { ColorPalette } from './ColorPalette';
import { SpacingScale } from './SpacingScale';
import { TypographyScale } from './TypographyScale';
import { RadiusScale } from './RadiusScale';
import { ShadowScale } from './ShadowScale';
import { AgentTokens } from './AgentTokens';

const meta: Meta = {
  title: 'Design Tokens/Overview',
  parameters: {
    docs: {
      description: {
        component:
          'All design tokens are defined as CSS custom properties in `frontend/src/styles/tokens.css` and mirrored to Tailwind in `tailwind.config.js`. Components must consume semantic tokens, never raw hex or pixel values.',
      },
    },
    layout: 'fullscreen',
  },
};

export default meta;

export const Colours: StoryObj = {
  name: 'Colours',
  render: () => <ColorPalette />,
};

export const Spacing: StoryObj = {
  name: 'Spacing',
  render: () => <SpacingScale />,
};

export const Typography: StoryObj = {
  name: 'Typography',
  render: () => <TypographyScale />,
};

export const Radii: StoryObj = {
  name: 'Radii',
  render: () => <RadiusScale />,
};

export const Shadows: StoryObj = {
  name: 'Shadows',
  render: () => <ShadowScale />,
};

export const Agents: StoryObj = {
  name: 'Agent Tokens',
  render: () => <AgentTokens />,
};
