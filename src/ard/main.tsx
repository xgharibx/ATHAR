/**
 * What a sheikh opens when a recitation is sent to him, and what his student opens when he answers: one light page, apart
 * from the app. Everything it needs to know stands in the link, after the «#», where no server sees it.
 */
import { createRoot } from "react-dom/client";
import "@/styles/fonts.css";
import "@/quran2/quran2.css";
import "@/styles/hifz2.css";
import "./ard.css";
import { Page } from "./Page";

createRoot(document.getElementById("root")!).render(<Page />);
