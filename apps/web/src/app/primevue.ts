import { definePreset } from "@primeuix/themes";
import Aura from "@primeuix/themes/aura";

export const outfootTheme = definePreset(Aura, {
  semantic: {
    primary: {
      50: "var(--color-surface-subtle)",
      100: "var(--color-selected)",
      200: "var(--color-selected-hover)",
      300: "#9bc4f5",
      400: "#669fee",
      500: "var(--color-brand)",
      600: "var(--color-brand-hover)",
      700: "var(--color-brand-active)",
      800: "#123372",
      900: "#17324d",
      950: "#0e2236",
    },
    focusRing: { width: "2px", color: "var(--color-focus)", offset: "2px" },
    formField: { borderRadius: "var(--radius-control)" },
    colorScheme: {
      light: {
        primary: {
          color: "var(--color-brand)",
          contrastColor: "var(--color-surface)",
          hoverColor: "var(--color-brand-hover)",
          activeColor: "var(--color-brand-active)",
        },
        highlight: {
          background: "var(--color-selected)",
          focusBackground: "var(--color-selected-hover)",
          color: "var(--color-brand-hover)",
          focusColor: "var(--color-brand-active)",
        },
        formField: {
          background: "var(--color-surface)",
          borderColor: "var(--color-control-border)",
          hoverBorderColor: "var(--color-control-hover)",
          focusBorderColor: "var(--color-focus)",
          invalidBorderColor: "var(--color-danger)",
          disabledBackground: "var(--color-disabled-bg)",
          disabledColor: "var(--color-disabled-text)",
          color: "var(--color-ink)",
          placeholderColor: "var(--color-muted)",
          shadow: "none",
        },
      },
    },
  },
  components: {
    select: {
      dropdown: { width: "1.75rem", color: "var(--color-ink-soft)" },
      overlay: {
        background: "var(--color-surface)",
        borderColor: "var(--color-border-strong)",
        borderRadius: "var(--radius-control)",
        color: "var(--color-ink)",
        shadow: "var(--shadow-float)",
      },
      list: { padding: "var(--space-1)", gap: "2px" },
      option: {
        color: "var(--color-ink)",
        focusColor: "var(--color-ink)",
        focusBackground: "var(--color-surface-subtle)",
        padding: "var(--space-2) var(--space-3)",
        borderRadius: "var(--radius-control)",
      },
      checkmark: { color: "var(--color-brand-hover)" },
    },
    button: {
      root: { borderRadius: "var(--radius-pill)", label: { fontWeight: "700" } },
      colorScheme: {
        light: {
          outlined: {
            secondary: {
              color: "var(--color-ink)",
              borderColor: "var(--color-control-border)",
              hoverBackground: "var(--color-surface-subtle)",
              activeBackground: "var(--color-selected)",
            },
          },
        },
      },
    },
  },
});
