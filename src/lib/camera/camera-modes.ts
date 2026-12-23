/**
 * Camera modes as the View tab lists them. The actual per-frame behavior lives in
 * components/scene/CameraController.tsx.
 */

import {
  ArrowDownToLine,
  Clapperboard,
  LocateFixed,
  Move3d,
  RefreshCw,
  Send,
  type LucideIcon,
} from "lucide-react";
import type { TranslationKey } from "@/lib/i18n/translations";
import type { CameraMode } from "@/lib/stores/simulation-store";

export interface CameraModeInfo {
  id: CameraMode;
  label: TranslationKey;
  icon: LucideIcon;
  description: string;
  needsSelection: boolean;
}

export const CAMERA_MODES: CameraModeInfo[] = [
  {
    id: "free",
    label: "camera.free",
    icon: Move3d,
    description: "Drag to orbit, scroll to zoom, right-drag to pan.",
    needsSelection: false,
  },
  {
    id: "follow",
    label: "camera.follow",
    icon: LocateFixed,
    description: "Travels with the selected body.",
    needsSelection: true,
  },
  {
    id: "topdown",
    label: "camera.topdown",
    icon: ArrowDownToLine,
    description: "Straight down on the orbital plane, without perspective.",
    needsSelection: false,
  },
  {
    id: "flyby",
    label: "camera.flyby",
    icon: Send,
    description: "Stands still and watches the selected body go past.",
    needsSelection: true,
  },
  {
    id: "corotating",
    label: "camera.corotating",
    icon: RefreshCw,
    description: "Turns with the selected body's orbit, so that it appears to hang still.",
    needsSelection: true,
  },
  {
    id: "dolly",
    label: "camera.cinematic",
    icon: Clapperboard,
    description: "Circles the whole scene slowly.",
    needsSelection: false,
  },
];
