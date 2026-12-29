"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { THEME_COOKIE, type Theme } from "@/lib/theme";

const A_YEAR = 31_536_000;

export function ThemeButton({ theme: first, labels }: { theme: Theme; labels: Record<Theme, string> }) {
  const [theme, setTheme] = useState(first);
  const other = theme === "dark" ? "light" : "dark";
  const change = () => {
    document.documentElement.dataset.theme = other;
    document.cookie = `${THEME_COOKIE}=${other}; path=/; max-age=${A_YEAR}; samesite=lax`;
    setTheme(other);
  };
  return (
    <Button variant="secondary" onClick={change}>
      <Icon name={other === "dark" ? "moon" : "sun"} />
      {labels[other]}
    </Button>
  );
}
