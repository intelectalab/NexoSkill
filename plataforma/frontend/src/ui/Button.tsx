import type { ButtonHTMLAttributes } from 'react';

const looks = {
  main: 'bg-brand text-white hover:brightness-110',
  plain: 'border-line border-2 hover:bg-page',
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
