import "./style.css";
import { createMap } from "./lib/map";
import { mountLabels } from "./lib/labels";
import { mountDiscoveries } from "./lib/discoveries";
import { mountAgents } from "./lib/agents";
import { mountScenes } from "./lib/sceneBubble";
import { mountRumors } from "./lib/rumors";
import { mountShimmer } from "./lib/shimmer";
import { mountGhostOverlays } from "./lib/ghostOverlay";
import { mountVesselMarkers } from "./lib/vesselMarker";
import { initChronicle } from "./lib/chronicle";
import { initAmbientAudio } from "./lib/audioEngine";
import { worldTime } from "./lib/worldClock";
import { loadTimeline } from "./lib/timeline";
import { initChromeReveal, initThreads } from "./lib/chrome";
import { initCaptionChannel, setCues } from "./lib/captionChannel";
import { initAnalytics } from "./lib/analytics";
import { runArrivalSequence } from "./lib/arrivalSequence";

function initClock(): void {
  const el = document.getElementById("clock-display");
  if (!el) return;
  const tick = () => {
    el.textContent = worldTime(new Date()).display;
  };
  tick();
  setInterval(tick, 1000);
}

function initMap(): void {
  const container = document.getElementById("map");
  if (!container) return;

  const map = createMap(container);
  map.on("load", () => {
    void mountLabels(map);
    void mountDiscoveries(map);
    void mountRumors(map);
    initCaptionChannel(map);

    const timelinePromise = loadTimeline();
    const arrivalSettled = runArrivalSequence({ map, timelinePromise }).catch((err) => {
      console.warn("[arrival] sequence failed; continuing runtime handoff", err);
    });
    void arrivalSettled.finally(() => initChromeReveal());

    void timelinePromise.then(async (timeline) => {
      if (!timeline) return;

      setCues(timeline.cues, worldTime(new Date()).date);
      setInterval(() => setCues(timeline.cues, worldTime(new Date()).date), 60_000);

      const controller = await mountAgents(map, timeline);
      void initThreads(
        map,
        (agentId) => controller.getAgentPosition(agentId),
        { deferFollowUntil: arrivalSettled }
      );
      void mountScenes(map, timeline);
      void mountShimmer(map, timeline);
      void mountGhostOverlays(map, timeline);
      void mountVesselMarkers(map, timeline);
      void initAmbientAudio(map, timeline);
    });
  });
}

initClock();
initMap();
initChronicle();
initAnalytics();
