import type { DetailedHTMLProps, HTMLAttributes } from 'react';

type CustomElement<T = HTMLElement> = DetailedHTMLProps<HTMLAttributes<T>, T> & {
  disabled?: boolean;
  selected?: boolean;
  elevated?: boolean;
  label?: string;
  value?: number;
  max?: number;
  indeterminate?: boolean;
};

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'md-filled-button': CustomElement;
      'md-outlined-button': CustomElement;
      'md-filled-tonal-button': CustomElement;
      'md-text-button': CustomElement;
      'md-filter-chip': CustomElement;
      'md-chip-set': CustomElement;
      'md-elevation': CustomElement;
      'md-ripple': CustomElement;
      'md-divider': CustomElement;
      'md-linear-progress': CustomElement;
    }
  }
}
