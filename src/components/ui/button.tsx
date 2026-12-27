import { forwardRef, type ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
}

const variantStyles: Record<Variant, string> = {
  primary: "bg-blue-700 text-white hover:bg-[#0B3258] border border-transparent",
  secondary: "bg-surface text-ink border border-border hover:bg-canvas",
  ghost: "bg-transparent text-muted hover:bg-canvas hover:text-ink border border-transparent",
  danger: "bg-danger-text text-white hover:bg-[#73231B] border border-transparent",
};

const sizeStyles: Record<Size, string> = {
  sm: "min-h-[40px] sm:min-h-[34px] px-3 text-xs",
  md: "min-h-[44px] sm:min-h-[38px] px-3.5 text-sm",
  lg: "min-h-[48px] sm:min-h-[42px] px-4 text-sm",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "primary", size = "md", type = "button", ...props }, ref) => {
    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          "inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:pointer-events-none disabled:opacity-50",
          variantStyles[variant],
          sizeStyles[size],
          className,
        )}
        {...props}
      />
    );
  },
);
Button.displayName = "Button";
