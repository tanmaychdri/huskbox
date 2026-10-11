import ReactDOM from "react-dom/client";
import { PopupApp } from "./PopupApp";
import "../index.css";

const root = document.getElementById("popup-root");
if (!root) throw new Error("Popup root not found");

ReactDOM.createRoot(root).render(<PopupApp />);
