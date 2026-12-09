import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"
import { Slot } from "radix-ui"

const actionTones = {
  positive: "[--button-action:var(--action-positive)] [--button-fill:var(--action-positive-fill)]",
  info: "[--button-action:var(--action-info)] [--button-fill:var(--action-info-fill)]",
  warning: "[--button-action:var(--action-warning)] [--button-fill:var(--action-warning-fill)]",
  danger: "[--button-action:var(--action-danger)] [--button-fill:var(--action-danger-fill)]",
  neutral: "[--button-action:var(--action-neutral)] [--button-fill:var(--action-neutral-fill)]",
} as const

export type ButtonTone = keyof typeof actionTones
const tones = Object.keys(actionTones) as ButtonTone[]
const actionFocus = "focus-visible:border-action focus-visible:ring-action focus-visible:ring-offset-2 focus-visible:ring-offset-background"
const actionFill = "bg-action-fill text-on-action hover:brightness-95"

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-md text-sm font-medium whitespace-nowrap transition-all outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:brightness-95",
        destructive: [actionTones.danger, actionFill, actionFocus],
        outline:
          "border border-control-border bg-transparent text-foreground hover:bg-control-hover",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-secondary/80",
        ghost:
          "hover:bg-control-hover",
        link: "text-primary underline-offset-4 hover:underline",
      },
      tone: actionTones,
      size: {
        default: "h-9 px-4 py-2 has-[>svg]:px-3",
        xs: "h-6 gap-1 rounded-md px-2 text-xs has-[>svg]:px-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-8 gap-1.5 rounded-md px-3 has-[>svg]:px-2.5",
        lg: "h-10 rounded-md px-6 has-[>svg]:px-4",
        icon: "size-9",
        "icon-xs": "size-6 rounded-md [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-8",
        "icon-lg": "size-10",
      },
    },
    compoundVariants: [
      { tone: tones, class: actionFocus },
      { tone: tones, variant: "default", class: actionFill },
      { tone: tones, variant: "outline", class: "border-action/55 text-action hover:bg-action/10" },
      { tone: tones, variant: "ghost", class: "text-action hover:bg-action/10" },
      { tone: tones, variant: "secondary", class: "bg-action/10 text-action hover:bg-action/15" },
      { tone: "neutral", variant: "outline", class: "border-control-border hover:bg-control-hover" },
      { tone: "neutral", variant: "ghost", class: "hover:bg-control-hover" },
      { tone: tones, variant: "link", class: "text-action" },
    ],
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  tone,
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-tone={tone ?? undefined}
      data-size={size}
      className={cn(buttonVariants({ variant, tone, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
