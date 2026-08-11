export function Section({
  children,
  spacing = 'md',
  className = '',
  as: Tag = 'section',
}: {
  children: React.ReactNode;
  spacing?: 'sm' | 'md' | 'lg';
  className?: string;
  as?: 'section' | 'div';
}) {
  const py = { sm: 'py-10', md: 'py-16', lg: 'py-20' }[spacing];
  return <Tag className={`${py} ${className}`}>{children}</Tag>;
}
