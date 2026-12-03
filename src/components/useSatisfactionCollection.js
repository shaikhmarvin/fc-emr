import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

export function useSatisfactionCollection(active = true) {
  const [setting, setSetting] = useState(null);

  useEffect(() => {
    if (!active) return;
    let mounted = true;
    let request = 0;
    async function refresh() {
      const latest = ++request;
      const { data, error } = await supabase.from("satisfaction_collection_settings")
        .select("enabled").eq("id", true).single();
      if (mounted && latest === request) setSetting({ enabled: data?.enabled, error });
    }

    const channel = supabase.channel(`satisfaction-collection-${crypto.randomUUID()}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "satisfaction_collection_settings" }, refresh)
      .subscribe(status => {
        if (status === "SUBSCRIBED") refresh();
      });
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      mounted = false;
      window.removeEventListener("focus", refresh);
      supabase.removeChannel(channel);
    };
  }, [active]);

  return [setting, setSetting];
}
