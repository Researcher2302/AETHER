"use strict";

import { applyRealtimeState, supabaseClient, pullStateFromCloud } from "./storage.js";

const authForm = document.getElementById("cloud-auth-form");
const emailInput = document.getElementById("sync-email-input");
const passwordInput = document.getElementById("sync-password-input");
const statusText = document.getElementById("sync-status-text");
const feedbackText = document.getElementById("sync-auth-feedback");
const signedOutActions = document.getElementById("sync-signed-out-actions");
const signedInActions = document.getElementById("sync-signed-in-actions");
const signUpBtn = document.getElementById("sync-signup-button");
const signOutBtn = document.getElementById("sync-signout-button");
const syncNowBtn = document.getElementById("sync-now-button");

let realtimeChannel = null;
let realtimeUserId = null;

async function syncRealtimeSubscription(user) {
  const userId = user?.id || null;
  if (userId === realtimeUserId) return;

  if (realtimeChannel) {
    await supabaseClient.removeChannel(realtimeChannel);
    realtimeChannel = null;
    realtimeUserId = null;
  }

  if (!userId) return;

  const channel = supabaseClient
    .channel("aether-state-sync")
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "aether_state",
        filter: `user_id=eq.${userId}`,
      },
      (payload) => {
        if (payload.new?.data !== undefined) {
          applyRealtimeState(payload.new.data);
        }
      }
    );
  realtimeChannel = channel;
  realtimeUserId = userId;
  channel.subscribe((status, error) => {
    if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
      const message = error?.message || status;
      console.error("Realtime sync error:", message);
      feedbackText.textContent = `Realtime sync error: ${message}`;
    }
  });
}

async function refreshAuthUI() {
  if (!supabaseClient) return;
  try {
    const { data: { session } } = await supabaseClient.auth.getSession();
    await syncRealtimeSubscription(session?.user);

    if (session?.user) {
      statusText.textContent = `Synced as ${session.user.email}`;
      emailInput.parentElement.hidden = true;
      passwordInput.parentElement.hidden = true;
      signedOutActions.hidden = true;
      signedInActions.hidden = false;
      await pullStateFromCloud();
    } else {
      statusText.textContent = "Not signed in — data is saved on this device only.";
      emailInput.parentElement.hidden = false;
      passwordInput.parentElement.hidden = false;
      signedOutActions.hidden = false;
      signedInActions.hidden = true;
    }
  } catch (err) {
    feedbackText.textContent = `Sync error: ${err?.message || err}`;
  }
}

supabaseClient?.auth.onAuthStateChange((_event, session) => {
  syncRealtimeSubscription(session?.user).catch((error) => {
    console.error("Realtime sync error:", error);
    feedbackText.textContent = `Realtime sync error: ${error?.message || error}`;
  });
});

authForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  feedbackText.textContent = "Signing in...";
  const { error } = await supabaseClient.auth.signInWithPassword({
    email: emailInput.value.trim(),
    password: passwordInput.value,
  });
  if (error) {
    feedbackText.textContent = error.message;
  } else {
    feedbackText.textContent = "Signed in! Syncing your data...";
    await refreshAuthUI();
  }
});

signUpBtn?.addEventListener("click", async () => {
  if (!emailInput.value || passwordInput.value.length < 6) {
    feedbackText.textContent = "Enter a valid email and a password of at least 6 characters.";
    return;
  }
  feedbackText.textContent = "Creating account...";
  const { error } = await supabaseClient.auth.signUp({
    email: emailInput.value.trim(),
    password: passwordInput.value,
  });
  if (error) {
    feedbackText.textContent = error.message;
  } else {
    feedbackText.textContent = "Account created & synced!";
    await refreshAuthUI();
  }
});

syncNowBtn?.addEventListener("click", async () => {
  feedbackText.textContent = "Syncing...";
  try {
    await pullStateFromCloud();
    feedbackText.textContent = "Up to date!";
  } catch (err) {
    feedbackText.textContent = `Sync error: ${err?.message || err}`;
  }
});

signOutBtn?.addEventListener("click", async () => {
  await supabaseClient.auth.signOut();
  feedbackText.textContent = "Signed out.";
  await refreshAuthUI();
});

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    refreshAuthUI();
  }
});

refreshAuthUI();