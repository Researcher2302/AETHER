"use strict";

import { initTimer } from "./timer.js";
import { initUniverse } from "./universe.js";
import { initDashboard } from "./dashboard.js";
import { initAnalytics } from "./analytics.js";
import { initDeepFocus } from "./deep-focus.js";
import { initHistory } from "./history.js";

const routeButtons = document.querySelectorAll("[data-route]");
const views = document.querySelectorAll("[data-view]");
const settingsButton = document.getElementById("settings-button");
const settingsModal = document.getElementById("settings-modal");
const closeSettingsButton = document.getElementById("close-settings-button");

function setActiveRoute(routeName) {
  views.forEach((view) => {
    const isActive = view.dataset.view === routeName;
    view.hidden = !isActive;
    view.classList.toggle("is-active", isActive);
  });

  document.querySelectorAll(".nav-item, .mobile-nav-item").forEach((button) => {
    button.classList.toggle("is-active", button.dataset.route === routeName);
  });

  if (window.location.hash !== `#${routeName}`) {
    window.history.replaceState(null, "", `#${routeName}`);
  }

  window.scrollTo({ top: 0, behavior: "smooth" });
}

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
updateTimeOfDayAtmosphere();
window.setInterval(updateTimeOfDayAtmosphere, 15 * 60 * 1000);

initTimer();
initDeepFocus();
initUniverse();
initDashboard();
initAnalytics();
initHistory();
