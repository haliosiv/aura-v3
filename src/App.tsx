import { useRef } from "react";
import { IslandPill } from "./components/IslandPill";
import { DevSimulator } from "./components/DevSimulator";
import { AuraStudioApp } from "./studio/AuraStudioApp";

export function App() {
  const overlayRef = useRef<HTMLElement | null>(null);
  const isStudioRoute =
    typeof window !== "undefined" && window.location.hash === "#/studio";

  if (isStudioRoute) {
    return <AuraStudioApp />;
  }

  return (
    <main
      ref={overlayRef}
      className="pointer-events-none relative flex h-screen w-screen items-start justify-center bg-transparent px-8 pt-1.5 pb-8"
    >
      <IslandPill />
      {import.meta.env.DEV && <DevSimulator constraintsRef={overlayRef} />}
    </main>
  );
}

export default App;
