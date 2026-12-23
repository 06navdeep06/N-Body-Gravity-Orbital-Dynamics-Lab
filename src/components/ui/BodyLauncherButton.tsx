"use client";

import { Plus } from "lucide-react";
import { useLocale } from "@/lib/i18n/use-locale";
import { useUiStore } from "@/lib/stores/ui-store";
import { IconButton } from "./controls";

export function BodyLauncherButton() {
  const { t } = useLocale();
  const open = useUiStore((s) => s.launcherOpen);
  const setOpen = useUiStore((s) => s.setLauncherOpen);
  return (
    <IconButton
      icon={Plus}
      label={t("action.addBody")}
      shortcut="A"
      showLabel
      active={open}
      onClick={() => setOpen(!open)}
    />
  );
}
