"use strict";

import { pullStateFromCloud, supabaseClient } from "./storage.js";

const authForm = document.getElementById("cloud-auth-form");
const emailInput = document.getElementById("sync-email-input");
const passwordInput = document.getElementById("sync-password-input");
const statusText = document.getElementById("sync-status-text");
const feedbackText = document.getElementById("sync-auth-feedback");
const signedOutActions = document.getElementById("sync-signed-out-actions");
const signedInActions = document.getElementById("sync-signed-in-actions");
const signupButton = document.getElementById("sync-signup-button");
const signinButton = document.getElementById("sync-signin-button");
const syncNowButton = document.getElementById("sync-now-button");
const signoutButton = document.getElementById("sync-signout-button");
let currentSession = null;

function setFeedback(message) {
  feedbackText.textContent = message;
}

function updateAuthUI(session) {
  currentSession = session;
  const signedIn = Boolean(session?.user);
  signedOutActions.hidden = signedIn;
  signedInActions.hidden = !signedIn;
  if (signedIn && session.user.email) emailInput.value = session.user.email;
  statusText.textContent = signedIn
    ? `Signed in as ${session.user.email || "your account"}.`
    : "Not signed in — data is saved on this device only.";
}

function setBusy(isBusy) {
  signupButton.disabled = isBusy;
  signinButton.disabled = isBusy;
  syncNowButton.disabled = isBusy;
  signoutButton.disabled = isBusy;
}

function getErrorMessage(error) {
  return error instanceof Error ? error.message : "An unexpected cloud sync error occurred.";
}

async function syncSignedInAccount() {
  statusText.textContent = "Signed in — syncing...";
  const synced = await pullStateFromCloud();
  if (!synced) throw new Error("You are no longer signed in. Please sign in again.");
  statusText.textContent = `Signed in as ${currentSession?.user?.email || "your account"}.`;
  setFeedback("Cloud sync complete.");
}

async function runAuthAction(action) {
  if (!supabaseClient) {
    setFeedback("Cloud sync is unavailable because Supabase could not be initialized.");
    return;
  }

  setBusy(true);
  setFeedback("");
  try {
    await action();
  } catch (error) {
    statusText.textContent = currentSession
      ? `Signed in as ${currentSession.user.email || "your account"}.`
      : "Not signed in — data is saved on this device only.";
    setFeedback(getErrorMessage(error));
  } finally {
    setBusy(false);
  }
}

authForm.addEventListener("submit", (event) => {
  event.preventDefault();
  void runAuthAction(async () => {
    const { data, error } = await supabaseClient.auth.signInWithPassword({
      email: emailInput.value.trim(),
      password: passwordInput.value,
    });
    if (error) throw error;
    updateAuthUI(data.session);
    if (data.session) await syncSignedInAccount();
  });
});

signupButton.addEventListener("click", () => {
  if (!authForm.reportValidity()) return;
  void runAuthAction(async () => {
    const { data, error } = await supabaseClient.auth.signUp({
      email: emailInput.value.trim(),
      password: passwordInput.value,
    });
    if (error) throw error;
    if (!data.session) {
      setFeedback("Account created. Check your email to confirm your address, then sign in.");
      return;
    }
    updateAuthUI(data.session);
    await syncSignedInAccount();
  });
});

syncNowButton.addEventListener("click", () => {
  void runAuthAction(syncSignedInAccount);
});

signoutButton.addEventListener("click", () => {
  void runAuthAction(async () => {
    const { error } = await supabaseClient.auth.signOut();
    if (error) throw error;
    updateAuthUI(null);
    setFeedback("You have signed out. Your data remains saved on this device.");
  });
});

if (supabaseClient) {
  supabaseClient.auth.onAuthStateChange((_event, session) => {
    updateAuthUI(session);
  });

  void runAuthAction(async () => {
    const { data, error } = await supabaseClient.auth.getSession();
    if (error) throw error;
    updateAuthUI(data.session);
    if (data.session) await syncSignedInAccount();
  });
} else {
  statusText.textContent = "Cloud sync is unavailable because Supabase could not be initialized.";
  setBusy(true);
}