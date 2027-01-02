"use strict";

import { initTimer } from "./timer.js";
import { initUniverse } from "./universe.js";
import { initDashboard } from "./dashboard.js";
import { initAnalytics } from "./analytics.js";
import { initDeepFocus } from "./deep-focus.js";
import { initHistory } from "./history.js";

const routeButtons = document.querySelectorAll("[data-route]");
const views = document.querySelectorAll("[data-view]");
const navGroups = [...document.querySelectorAll(".desktop-nav, .mobile-nav")];
const settingsButton = document.getElementById("settings-button");
const settingsModal = document.getElementById("settings-modal");
const closeSettingsButton = document.getElementById("close-settings-button");
const appToast = document.getElementById("app-toast");
let toastTimeout = null;

function updateNavIndicators() {
  navGroups.forEach((nav) => {
    if (!nav.clientWidth) return;
    const activeButton = nav.querySelector("[data-route].is-active");
    if (!activeButton) return;

    const navBounds = nav.getBoundingClientRect();
    const buttonBounds = activeButton.getBoundingClientRect();
    nav.style.setProperty("--indicator-x", `${buttonBounds.left - navBounds.left}px`);
    nav.style.setProperty("--indicator-width", `${buttonBounds.width}px`);
  });
}

function setActiveRoute(routeName) {
  views.forEach((view) => {
    const isActive = view.dataset.view === routeName;
    view.hidden = !isActive;
    view.classList.toggle("is-active", isActive);
  });

  document.querySelectorAll(".nav-item, .mobile-nav-item").forEach((button) => {
    button.classList.toggle("is-active", button.dataset.route === routeName);
  });
  updateNavIndicators();

  if (window.location.hash !== `#${routeName}`) {
    window.history.replaceState(null, "", `#${routeName}`);
  }

  window.dispatchEvent(
    new CustomEvent("aether:route-changed", { detail: { routeName } })
  );
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function showToast(message) {
  appToast.textContent = message;
  appToast.hidden = false;
  window.clearTimeout(toastTimeout);
  toastTimeout = window.setTimeout(() => {
    appToast.hidden = true;
  }, 3500);
}

const feedbackObserver = new MutationObserver((mutations) => {
  mutations.forEach((mutation) => {
    const target = mutation.target;
    const status = (target.nodeType === Node.ELEMENT_NODE
      ? target
      : target.parentElement
    )?.closest('[role="status"][aria-live]');
    if (!status || status === appToast || status.closest("[hidden]")) return;

    const message = status.textContent.trim();
    if (message) showToast(message);
  });
});
feedbackObserver.observe(document.body, {
  childList: true,
  characterData: true,
  subtree: true,
});

function updateTimeOfDayAtmosphere() {
  const hour = new Date().getHours();
  const atmosphere = hour >= 18 || hour < 5 ? "night" : hour < 10 ? "morning" : "day";
  document.body.dataset.atmosphere = atmosphere;
}

routeButtons.forEach((button) => {
  button.addEventListener("click", () => setActiveRoute(button.dataset.route));
});

settingsButton.addEventListener("click", () => {
  settingsModal.hidden = false;
  closeSettingsButton.focus();
});

closeSettingsButton.addEventListener("click", () => {
  settingsModal.hidden = true;
  settingsButton.focus();
});

settingsModal.addEventListener("click", (event) => {
  if (event.target === settingsModal) {
    settingsModal.hidden = true;
    settingsButton.focus();
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !settingsModal.hidden) {
    settingsModal.hidden = true;
    settingsButton.focus();
  }
});

const initialRoute = window.location.hash.slice(1);
const validRoutes = ["home", "analytics", "universe", "history"];
setActiveRoute(validRoutes.includes(initialRoute) ? initialRoute : "home");
window.addEventListener("resize", updateNavIndicators);
updateTimeOfDayAtmosphere();
window.setInterval(updateTimeOfDayAtmosphere, 15 * 60 * 1000);

initTimer();
initDeepFocus();
initUniverse();
initDashboard();
initAnalytics();
initHistory();
