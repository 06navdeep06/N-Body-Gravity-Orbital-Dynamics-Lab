"use client";

/** Share link, image, video and data downloads. */

import { Camera, CircleDot, Download, FileJson, FileSpreadsheet, Link2, Video } from "lucide-react";
import { useState } from "react";
import { exportCSV, exportJSON, exportPNG, recordWebM, type RecordingHandle } from "@/lib/utils/export";
import { encodeStateToURL } from "@/lib/utils/share";
import { useSimulationStore } from "@/lib/stores/simulation-store";
import { Menu } from "./Menu";

const RECORD_SECONDS = 6;

// Module-level (not refs): only touched from event handlers, and there is
// a single ExportMenu instance in the app.
let activeRecording: RecordingHandle | null = null;
let toastTimer: ReturnType<typeof setTimeout> | null = null;

export function ExportMenu() {
  const [toast, setToast] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);

  const showToast = (message: string) => {
    setToast(message);
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => setToast(null), 2600);
  };

  const withState = <T,>(fn: (state: ReturnType<typeof useSimulationStore.getState>["system"]) => T): T =>
    fn(useSimulationStore.getState().system);

  const handleCSV = () => {
    withState(exportCSV);
    showToast("CSV saved");
  };

  const handleJSON = () => {
    withState(exportJSON);
    showToast("JSON saved");
  };

  const handlePNG = () => {
    showToast(exportPNG() ? "Image saved" : "The scene isn't ready yet. Try again in a moment.");
  };

  const handleRecord = () => {
    if (recording) {
      activeRecording?.stop();
      return;
    }
    const handle = recordWebM(RECORD_SECONDS, () => {
      setRecording(false);
      showToast("Recording saved");
    });
    if (!handle) {
      showToast("This browser can't record the scene.");
      return;
    }
    activeRecording = handle;
    setRecording(true);
    showToast(`Recording ${RECORD_SECONDS}s…`);
  };

  const handleShare = async () => {
    const result = withState(encodeStateToURL);
    if (result.ok) {
      try {
        await navigator.clipboard.writeText(result.url);
        showToast("Share link copied");
      } catch {
        // No clipboard permission: put the link where it can be copied by hand.
        window.history.replaceState(null, "", result.url);
        showToast("Couldn't reach the clipboard. The link is in the address bar.");
      }
    } else {
      // Too many bodies to fit in a URL — download the state instead.
      withState(exportJSON);
      showToast("Too many bodies for a link, so this saved a JSON file instead.");
    }
  };

  return (
    <>
      <Menu
        icon={recording ? CircleDot : Download}
        label={recording ? "Recording" : "Export"}
        active={recording}
        showLabel
        items={[
          { icon: Link2, label: "Copy share link", onSelect: () => void handleShare() },
          { icon: Camera, label: "Save image", onSelect: handlePNG },
          {
            icon: Video,
            label: recording ? "Stop recording" : `Record ${RECORD_SECONDS} seconds`,
            onSelect: handleRecord,
          },
          { icon: FileSpreadsheet, label: "Export CSV", onSelect: handleCSV },
          { icon: FileJson, label: "Export JSON", onSelect: handleJSON },
        ]}
      />
      {toast && (
        <div role="status" className="panel fixed left-1/2 top-16 z-50 w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 px-3 py-2 text-[13px] text-zinc-100">
          {toast}
        </div>
      )}
    </>
  );
}
