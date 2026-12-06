import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

export const SUGGESTIONS_CHANGED = "clinic-suggestions-changed";

export function useSuggestionCount(isAdmin, userId) {
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (!isAdmin || !userId) return;
    let active = true;
    let latest = 0;
    const refresh = async () => {
      if (document.hidden) return;
      const request = ++latest;
      const { count, error } = await supabase.from("app_suggestions")
        .select("id", { count: "exact", head: true }).eq("status", "new")
        .abortSignal(AbortSignal.timeout(10000));
      if (active && request === latest && !error) setResult({ userId, count });
    };
    void refresh();
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener(SUGGESTIONS_CHANGED, refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener(SUGGESTIONS_CHANGED, refresh);
    };
  }, [isAdmin, userId]);

  return isAdmin && result?.userId === userId ? result.count : 0;
}
