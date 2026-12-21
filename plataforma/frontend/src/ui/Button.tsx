import type { ButtonHTMLAttributes } from 'react';

const looks = {
  main: 'bg-brand text-on-brand hover:brightness-110',
  plain: 'border-line border-2 hover:bg-soft',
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
      className={`min-h-12 rounded-full px-6 font-semibold disabled:opacity-50 ${looks[look]} ${className}`}
      {...props}
    />
  );
}
