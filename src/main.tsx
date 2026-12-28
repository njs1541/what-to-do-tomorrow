import { createRoot } from "react-dom/client";
import { resume } from "./session/start";
import { App } from "./ui/App";
import { Lab } from "./ui/Lab";
import "./ui/style.css";

const root = createRoot(document.getElementById("root")!);
if (new URLSearchParams(location.search).has("lab")) root.render(<Lab />);
else void resume().catch(() => null).then((session) => root.render(<App initial={session} />));
