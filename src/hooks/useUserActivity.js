import { useEffect } from "react";
import { supabase } from "../lib/supabase";

// One writer per signed-in account. Retry failed writes on the next check.
export function useUserActivity(userId) {
  useEffect(() => {
    if (!userId) return;
    let stopped = false;
    let pending = false;
    let lastSaved = 0;

    async function recordActivity() {
      if (stopped || pending || document.visibilityState !== "visible") return;
      if (Date.now() - lastSaved < 5 * 60 * 1000) return;
      pending = true;
      try {
        const { data, error } = await supabase.rpc("record_user_activity");
        if (error) throw error;
        if (!data) throw new Error("No account activity was recorded");
        lastSaved = Date.now();
      } catch (error) {
        console.error("Failed to record account activity:", error);
      } finally {
        pending = false;
      }
    }

    recordActivity();
    const interval = setInterval(recordActivity, 60 * 1000);
    document.addEventListener("visibilitychange", recordActivity);
    window.addEventListener("focus", recordActivity);
    window.addEventListener("online", recordActivity);
    return () => {
      stopped = true;
      clearInterval(interval);
      document.removeEventListener("visibilitychange", recordActivity);
      window.removeEventListener("focus", recordActivity);
      window.removeEventListener("online", recordActivity);
    };
  }, [userId]);
}
