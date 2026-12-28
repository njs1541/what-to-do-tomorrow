import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// GitHub Pages는 하위 경로(/저장소이름/)에서 열리므로 상대 경로로 빌드한다.
export default defineConfig({ base: "./", plugins: [react()] });
