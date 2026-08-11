export function Container({
  children,
  size = 'default',
  className = '',
}: {
  children: React.ReactNode;
  size?: 'default' | 'narrow';
  className?: string;
}) {
  const maxWidth = size === 'narrow' ? 'max-w-3xl' : 'max-w-6xl';
  return <div className={`mx-auto px-6 ${maxWidth} ${className}`}>{children}</div>;
}
