import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { checkDocumentIntake } from "@/lib/documents.functions";

export function useDocumentIntake(viewer: string | null) {
  const check = useServerFn(checkDocumentIntake);
  const [availableFor, setAvailableFor] = useState<string | null>(null);
  useEffect(() => {
    setAvailableFor(null);
    if (!viewer) return;
    let version = 0;
    async function refresh() {
      const request = ++version;
      try {
        const open = await check({ data: { expected_viewer_id: viewer! } });
        if (request === version) setAvailableFor(open === true ? viewer : null);
      } catch {
        if (request === version) setAvailableFor(null);
      }
    }
    void refresh();
    window.addEventListener("focus", refresh);
    return () => {
      version++;
      window.removeEventListener("focus", refresh);
    };
  }, [viewer, check]);
  return viewer !== null && availableFor === viewer;
}
