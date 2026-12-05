import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    if (req.method !== "POST") {
      return new Response(JSON.stringify({ error: "Method not allowed" }), {
        status: 405,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json",
        },
      });
    }

    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ error: "Missing auth token" }), {
        status: 401,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json",
        },
      });
    }

    const userJwt = authHeader.replace("Bearer ", "").trim();

    const supabaseAdmin = createClient(
      Deno.env.get("PROJECT_URL")!,
      Deno.env.get("SERVICE_ROLE_KEY")!
    );

    const { data: authUserData, error: authUserError } =
      await supabaseAdmin.auth.getUser(userJwt);

    if (authUserError || !authUserData.user) {
      return new Response(
        JSON.stringify({ error: authUserError?.message || "Invalid auth token" }),
        {
          status: 401,
          headers: {
            ...corsHeaders,
            "Content-Type": "application/json",
          },
        }
      );
    }

    const requesterId = authUserData.user.id;

    const { data: requesterProfile, error: requesterProfileError } =
      await supabaseAdmin
        .from("profiles")
        .select("id, role, approval_status")
        .eq("id", requesterId)
        .single();

    if (requesterProfileError || !requesterProfile) {
      return new Response(
        JSON.stringify({ error: "Requester profile not found" }),
        {
          status: 403,
          headers: {
            ...corsHeaders,
            "Content-Type": "application/json",
          },
        }
      );
    }

    if (requesterProfile.role !== "leadership" || requesterProfile.approval_status !== "approved") {
      return new Response(
        JSON.stringify({ error: "Only leadership can delete users" }),
        {
          status: 403,
          headers: {
            ...corsHeaders,
            "Content-Type": "application/json",
          },
        }
      );
    }

    const { userId } = await req.json();

    if (!userId) {
      return new Response(JSON.stringify({ error: "Missing userId" }), {
        status: 400,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json",
        },
      });
    }

    if (userId === requesterId) {
      return new Response(
        JSON.stringify({ error: "You cannot delete your own account" }),
        {
          status: 400,
          headers: {
            ...corsHeaders,
            "Content-Type": "application/json",
          },
        }
      );
    }

    const { data: clinicAdmin, error: adminLookupError } = await supabaseAdmin
      .from("clinic_admin_account")
      .select("user_id")
      .eq("user_id", userId)
      .maybeSingle();

    if (adminLookupError || clinicAdmin) {
      return new Response(
        JSON.stringify({ error: clinicAdmin
          ? "The clinic Admin account cannot be deleted"
          : "Could not verify whether the target is the clinic Admin"
        }),
        { status: clinicAdmin ? 403 : 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const { error: clearApprovalsError } = await supabaseAdmin
      .from("profiles")
      .update({ approved_by: null })
      .eq("approved_by", userId);

    if (clearApprovalsError) {
      return new Response(JSON.stringify({ error: clearApprovalsError.message }), {
        status: 500,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json",
        },
      });
    }

    const { error: profileError } = await supabaseAdmin
      .from("profiles")
      .delete()
      .eq("id", userId);

    if (profileError) {
      return new Response(JSON.stringify({ error: profileError.message }), {
        status: 500,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json",
        },
      });
    }

    const { error: authDeleteError } =
      await supabaseAdmin.auth.admin.deleteUser(userId);

    if (authDeleteError) {
      return new Response(JSON.stringify({ error: authDeleteError.message }), {
        status: 500,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json",
        },
      });
    }

    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json",
      },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({
        error: err instanceof Error ? err.message : "Unknown error",
      }),
      {
        status: 500,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json",
        },
      }
    );
  }
});