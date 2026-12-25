import { Toaster as Sonner } from 'sonner';

type ToasterProps = React.ComponentProps<typeof Sonner>;

const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      theme="light"
      className="toaster group"
      toastOptions={{
        classNames: {
          toast:
            'group toast group-[.toaster]:bg-background group-[.toaster]:text-foreground group-[.toaster]:border-border group-[.toaster]:shadow-lg',
          // Darker than sonner's own colours, too pale to read (3:1 to 4.3:1).
          success: '!text-green-900',
          info: '!text-blue-900',
          warning: '!text-amber-900',
          error: '!text-red-900',
          description: 'group-[.toast]:text-muted-foreground',
          actionButton:
            '!h-10 !px-3 group-[.toast]:bg-primary group-[.toast]:text-primary-foreground',
          cancelButton:
            'group-[.toast]:bg-muted group-[.toast]:text-muted-foreground',
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
