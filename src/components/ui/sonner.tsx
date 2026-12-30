"use client"

import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon,
} from "lucide-react"
import { useTheme } from "next-themes"
import { Toaster as Sonner, type ToasterProps } from "sonner"

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system", forcedTheme } = useTheme()

  return (
    <Sonner
      theme={(forcedTheme ?? theme) as ToasterProps["theme"]}
      className="toaster group"
      icons={{
        success: <CircleCheckIcon className="size-4" />,
        info: <InfoIcon className="size-4" />,
        warning: <TriangleAlertIcon className="size-4" />,
        error: <OctagonXIcon className="size-4" />,
        loading: <Loader2Icon className="size-4 animate-spin" />,
      }}
      style={
        {
          "--normal-bg": "hsl(var(--popover))",
          "--normal-text": "hsl(var(--popover-foreground))",
          "--normal-border": "hsl(var(--border))",
          "--warning-bg": "var(--color-status-warning-soft)",
          "--warning-text": "var(--color-status-warning-ink)",
          "--warning-border": "color-mix(in srgb, var(--color-chart-warning) 35%, var(--color-card))",
          "--info-bg": "var(--color-status-progress-soft)",
          "--info-text": "var(--color-status-progress-ink)",
          "--info-border": "color-mix(in srgb, var(--color-chart-progress) 35%, var(--color-card))",
          "--error-bg": "var(--color-status-danger-soft)",
          "--error-text": "var(--color-status-danger-ink)",
          "--error-border": "color-mix(in srgb, var(--color-chart-danger) 35%, var(--color-card))",
          "--success-bg": "var(--color-status-complete-soft)",
          "--success-text": "var(--color-status-complete-ink)",
          "--success-border": "color-mix(in srgb, var(--color-positive-mark) 35%, var(--color-status-complete-soft))",
          "--border-radius": "var(--radius)",
        } as React.CSSProperties
      }
      {...props}
    />
  )
}

export { Toaster }
