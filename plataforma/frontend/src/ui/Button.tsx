import type { ButtonHTMLAttributes } from 'react';

const looks = {
  main: 'bg-brand text-on-brand hover:brightness-110',
  plain: 'border-line bg-surface border-2 hover:bg-soft',
};

export function Button({
  look = 'main',
  type = 'button',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { look?: keyof typeof looks }) {
  return (
    <button
      type={type}
      className={`rounded-button min-h-11 px-5 font-semibold active:translate-y-px disabled:opacity-50 ${looks[look]} ${className}`}
      {...props}
    />
  );
}
