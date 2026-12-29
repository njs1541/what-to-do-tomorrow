import { createRoot } from "react-dom/client";
import { resume } from "./session/start";
import { App } from "./ui/App";
import { Lab } from "./ui/Lab";
import { cleanAddress } from "./update";
import "@fontsource/black-han-sans/400.css";
import "@fontsource/do-hyeon/400.css";
import "./ui/style.css";

cleanAddress();
const root = createRoot(document.getElementById("root")!);
if (new URLSearchParams(location.search).has("lab")) root.render(<Lab />);
else void resume().catch(() => null).then((session) => root.render(<App initial={session} />));
