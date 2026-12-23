import React from "react";
import { Icon } from "./Discovery.jsx";

export function ModelStatus({ state }) {
  return <span className="model-state" data-state={state} role="status">
    <Icon name="lock" />{state === "ready" ? "Profile graph + MiniLM · on this device" :
      state === "graph" ? "Profile graph and shared words · on this device" :
      state === "loading" ? "Graph active · computing embeddings on this device…" :
      "Using profile links and words only · MiniLM unavailable"}
  </span>;
}
