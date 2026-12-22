import { supabase } from "../lib/supabase";

import { getRoleFromClassification } from "../utils/permissions";

export async function signUp(email, password, profileData) {
  const { data, error } = await supabase.auth.signUp({
  email,
  password,
  options: {
    data: {
      full_name: profileData.full_name || "",
      role: profileData.role || "student",
      classification: profileData.classification || null,
    },
  },
});

  if (error) throw error;

  const user = data.user;
  if (!user) throw new Error("No user returned from signup");

  const { error: profileError } = await supabase.from("profiles").upsert({
    id: user.id,
    email,
    full_name: profileData.full_name || "",
    classification: profileData.classification || null,
    role: profileData.role || null,
    specialty_access:
      profileData.role === "physical_therapy" ? ["Physical Therapy"] : [],
    approval_status: profileData.approval_status || "pending",
    signature_pin_set: false,
    signature_pin_hash: null,
  });

  if (profileError) {
    const profileSetupError = new Error(
      `The login account was created, but its clinic profile could not be saved: ${profileError.message}`
    );
    profileSetupError.code = profileError.code;
    profileSetupError.accountCreated = true;
    throw profileSetupError;
  }

  if (["attending", "resident"].includes(profileData.role) && profileData.signature_pin) {
    let session = data.session;

    if (!session) {
      const { data: signInData, error: signInError } =
        await supabase.auth.signInWithPassword({
          email,
          password,
        });

      if (signInError) {
        throw new Error(
          "Account created, but PIN could not be set automatically. Sign in first, then set the PIN."
        );
      }

      session = signInData.session;
    }

    const pinArgs = { raw_pin: profileData.signature_pin };
    const { error: pinError } = profileData.role === "resident"
      ? await supabase.rpc("set_resident_signature_pin", pinArgs)
      : await supabase.rpc("set_signature_pin", { ...pinArgs, target_user_id: user.id });

    if (pinError) throw pinError;
  }

  return user;
}

export async function signIn(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) throw error;
  return data;
}

export async function sendPasswordReset(email) {
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: window.location.origin,
  });

  if (error) throw error;
}

export async function signOut() {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

export async function getCurrentSession() {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  return data.session;
}

export async function getCurrentUser() {
  const { data, error } = await supabase.auth.getUser();
  if (error) throw error;
  return data.user;
}

export async function fetchMyProfile() {
  const user = await getCurrentUser();
  if (!user) return null;

  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single();

  if (error) throw error;
  return data;
}
