"use strict";

export const UNIVERSE_STAGES = [
  {
    id: "first-light",
    name: "First Light",
    startHours: 0,
    targetHours: 5,
    collectibles: [],
  },
  {
    id: "star-formation",
    name: "Star Formation",
    startHours: 5,
    targetHours: 15,
    arrival: { name: "First Star", kind: "star" },
    collectibles: [
      {
        name: "First Star",
        type: "Star",
        kind: "star",
        description:
          "A first point of stellar ignition, born from the quiet gravity of your focused hours.",
      },
    ],
  },
  {
    id: "constellations",
    name: "Lunar Moon & Worlds",
    startHours: 15,
    targetHours: 50,
    arrival: { name: "Lunar Moon", kind: "moon" },
    collectibles: [
      {
        name: "Binary Stars",
        type: "Star system",
        kind: "binary",
        description:
          "Two companion stars orbit in a shared rhythm, bound together by the focus that brought them into view.",
      },
      {
        name: "Star Cluster",
        type: "Open cluster",
        kind: "constellation",
        description:
          "A dense stellar association of crisp white and sapphire-blue points suspended in a faint veil of cosmic mist.",
      },
      {
        name: "Lunar Companion",
        type: "Moon",
        kind: "moon",
        description:
          "A quiet moon, carved by shadow and silver light, keeping watch over your growing system.",
      },
      {
        name: "First Planet",
        type: "Planet",
        kind: "planet",
        description:
          "A world with its own atmosphere and seasons, circling the star at the heart of your system.",
      },
    ],
  },
  {
    id: "nebula",
    name: "Spiral Galaxy",
    startHours: 50,
    targetHours: 120,
    arrival: { name: "Spiral Galaxy", kind: "galaxy" },
    collectibles: [
      {
        name: "Nebula Bloom",
        type: "Emission nebula",
        kind: "nebula",
        description:
          "A cloud of ionized dust where new stars take shape, colored by the subjects you return to.",
      },
      {
        name: "Planetary Nebula",
        type: "Planetary nebula",
        kind: "planetary-nebula",
        description:
          "A luminous shell of gas surrounding the remnant of a star at the end of its life.",
      },
      {
        name: "Ringed World",
        type: "Planet",
        kind: "ringed-planet",
        description:
          "A distant giant wrapped in rings of ice and dust: a small universe inside the larger one.",
      },
      {
        name: "Spiral Galaxy",
        type: "Galaxy",
        kind: "galaxy",
        description:
          "A spiral island of stars, assembled from every subject and every session in your universe.",
      },
    ],
  },
  {
    id: "black-hole",
    name: "Relativistic Black Hole",
    startHours: 120,
    targetHours: 200,
    arrival: { name: "Relativistic Black Hole", kind: "black-hole" },
    finalMilestone: { name: "Black Hole at Full Majesty", kind: "black-hole" },
    collectibles: [
      {
        name: "Relativistic Black Hole",
        type: "Black hole",
        kind: "black-hole",
        description:
          "A dark horizon wrapped in a radiant accretion disk, revealed at the edge of your universe.",
      },
    ],
  },
];
