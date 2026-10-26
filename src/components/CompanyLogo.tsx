// src/components/CompanyLogo.tsx — Authentic vector logos for all 31 preset companies
// Strict zero-network rule: 100% offline, embedded vector SVGs.

import React from "react";
import { SERVICE_PRESETS, type ServicePreset } from "@/lib/presets";

export interface CompanyLogoProps {
  presetId?: string;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  className?: string;
}

// Map each preset ID to its official logo vector and brand background styling
interface LogoDefinition {
  bg: string;
  isGradient?: boolean;
  border?: string;
  icon: (iconClass: string) => React.ReactNode;
}

const LOGO_DEFINITIONS: Record<string, LogoDefinition> = {
  // ── Tech & Accounts ──────────────────────────────────────────────────────────
  google: {
    bg: "#FFFFFF",
    border: "rgba(0,0,0,0.12)",
    icon: (cls) => (
      <svg viewBox="0 0 24 24" className={cls} aria-hidden="true">
        <path
          fill="#4285F4"
          d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
        />
        <path
          fill="#34A853"
          d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.27v3.15C3.25 21.37 7.31 24 12 24z"
        />
        <path
          fill="#FBBC05"
          d="M5.28 14.27a7.22 7.22 0 0 1 0-4.54V6.58H1.27a11.96 11.96 0 0 0 0 10.84l4.01-3.15z"
        />
        <path
          fill="#EA4335"
          d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.25 2.63 1.27 6.58l4.01 3.15c.95-2.83 3.6-4.98 6.72-4.98z"
        />
      </svg>
    ),
  },

  microsoft: {
    bg: "#202020",
    border: "rgba(255,255,255,0.08)",
    icon: (cls) => (
      <svg viewBox="0 0 24 24" className={cls} aria-hidden="true">
        <rect x="2" y="2" width="9.5" height="9.5" fill="#F25022" />
        <rect x="12.5" y="2" width="9.5" height="9.5" fill="#7FBA00" />
        <rect x="2" y="12.5" width="9.5" height="9.5" fill="#00A4EF" />
        <rect x="12.5" y="12.5" width="9.5" height="9.5" fill="#FFB900" />
      </svg>
    ),
  },

  apple: {
    bg: "#111111",
    border: "rgba(255,255,255,0.1)",
    icon: (cls) => (
      <svg viewBox="0 0 24 24" fill="#FFFFFF" className={cls} aria-hidden="true">
        <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.97 6.38c.62-.75 1.04-1.8.93-2.85-.9.04-1.98.6-2.61 1.34-.56.64-1.05 1.68-.92 2.71.99.08 2.01-.5 2.6-1.2" />
      </svg>
    ),
  },

  github: {
    bg: "#24292E",
    border: "rgba(255,255,255,0.1)",
    icon: (cls) => (
      <svg viewBox="0 0 24 24" fill="#FFFFFF" className={cls} aria-hidden="true">
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
        />
      </svg>
    ),
  },

  gitlab: {
    bg: "#292961",
    border: "rgba(255,255,255,0.1)",
    icon: (cls) => (
      <svg viewBox="0 0 24 24" className={cls} aria-hidden="true">
        <path fill="#E24329" d="M12 21.67L15.7 10.3H8.3L12 21.67z" />
        <path fill="#FC6D26" d="M12 21.67L8.3 10.3H2.03L12 21.67z" />
        <path fill="#FCA326" d="M2.03 10.3L1.08 13.2a.9.9 0 0 0 .33 1.01L12 21.67 2.03 10.3z" />
        <path fill="#E24329" d="M2.03 10.3h6.27L5.59 1.78a.46.46 0 0 0-.87 0L2.03 10.3z" />
        <path fill="#FC6D26" d="M12 21.67l3.7-11.37h6.27L12 21.67z" />
        <path fill="#FCA326" d="M21.97 10.3l.95 2.9a.9.9 0 0 1-.33 1.01L12 21.67l9.97-11.37z" />
        <path fill="#E24329" d="M21.97 10.3h-6.27l2.71-8.52a.46.46 0 0 1 .87 0l2.69 8.52z" />
      </svg>
    ),
  },

  // ── Social Media ─────────────────────────────────────────────────────────────
  instagram: {
    bg: "linear-gradient(45deg, #f09433 0%, #e6683c 25%, #dc2743 50%, #cc2366 75%, #bc1888 100%)",
    isGradient: true,
    icon: (cls) => (
      <svg viewBox="0 0 24 24" fill="none" className={cls} aria-hidden="true">
        <path
          fill="#FFFFFF"
          d="M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zm0 8.2a3.2 3.2 0 1 1 0-6.4 3.2 3.2 0 0 1 0 6.4zm5.2-8.4a1.17 1.17 0 1 1-2.34 0 1.17 1.17 0 0 1 2.34 0zM17.5 4.5H6.5A4.5 4.5 0 0 0 2 9v6a4.5 4.5 0 0 0 4.5 4.5h11A4.5 4.5 0 0 0 22 15V9a4.5 4.5 0 0 0-4.5-4.5zm2.7 10.5a2.7 2.7 0 0 1-2.7 2.7H6.5A2.7 2.7 0 0 1 3.8 15V9A2.7 2.7 0 0 1 6.5 6.3h11a2.7 2.7 0 0 1 2.7 2.7v6z"
        />
      </svg>
    ),
  },

  facebook: {
    bg: "#1877F2",
    icon: (cls) => (
      <svg viewBox="0 0 24 24" fill="#FFFFFF" className={cls} aria-hidden="true">
        <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
      </svg>
    ),
  },

  twitter: {
    bg: "#000000",
    border: "rgba(255,255,255,0.12)",
    icon: (cls) => (
      <svg viewBox="0 0 24 24" fill="#FFFFFF" className={cls} aria-hidden="true">
        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
      </svg>
    ),
  },

  linkedin: {
    bg: "#0A66C2",
    icon: (cls) => (
      <svg viewBox="0 0 24 24" fill="#FFFFFF" className={cls} aria-hidden="true">
        <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z" />
      </svg>
    ),
  },

  reddit: {
    bg: "#FF4500",
    icon: (cls) => (
      <svg viewBox="0 0 24 24" className={cls} aria-hidden="true">
        <path
          fill="#FFFFFF"
          d="M18.5 11.2a1.8 1.8 0 0 0-2.8-1.5 8.7 8.7 0 0 0-3.6-.8l.6-2.9 2 .4a1.4 1.4 0 1 0 .2-.9l-2.4-.5a.5.5 0 0 0-.6.4l-.8 3.8a8.7 8.7 0 0 0-3.7.8 1.8 1.8 0 1 0-2.4 2.6c0 .4 0 .7.1 1.1 0 3.2 3.1 5.4 6.9 5.4s6.9-2.2 6.9-5.4c0-.4 0-.7-.1-1.1a1.8 1.8 0 0 0 .3-1.4z"
        />
        <circle cx="9" cy="13.2" r="1.3" fill="#FF4500" />
        <circle cx="15" cy="13.2" r="1.3" fill="#FF4500" />
        <path
          fill="#FF4500"
          d="M12 16.5c-1.5 0-2.6-.4-2.7-.4a.5.5 0 1 1 .3-.9c.1 0 1 .3 2.4.3 1.4 0 2.3-.3 2.4-.3a.5.5 0 0 1 .3.9c-.1 0-1.2.4-2.7.4z"
        />
      </svg>
    ),
  },

  discord: {
    bg: "#5865F2",
    icon: (cls) => (
      <svg viewBox="0 0 24 24" fill="#FFFFFF" className={cls} aria-hidden="true">
        <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.929 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.893.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
      </svg>
    ),
  },

  telegram: {
    bg: "#229ED9",
    icon: (cls) => (
      <svg viewBox="0 0 24 24" fill="#FFFFFF" className={cls} aria-hidden="true">
        <path d="M19.8 4.4c.1-.8-.6-1.1-1.3-.8L3.7 11c-.8.3-.8.8-.1 1l4.2 1.3 9.8-6.1c.4-.3.9-.1.6.2l-8 7.3-.3 4.5c.4 0 .6-.2.9-.5l2.2-2.2 4.7 3.5c.8.5 1.5.2 1.7-.8l3.1-12.8z" />
      </svg>
    ),
  },

  whatsapp: {
    bg: "#25D366",
    icon: (cls) => (
      <svg viewBox="0 0 24 24" fill="#FFFFFF" className={cls} aria-hidden="true">
        <path d="M12.04 2c-5.52 0-10 4.48-10 10 0 1.83.5 3.55 1.37 5.03L2 22l5.12-1.34c1.43.78 3.06 1.22 4.92 1.22 5.52 0 10-4.48 10-10s-4.48-10-10-10zm5.82 14.16c-.24.68-1.4 1.3-1.92 1.38-.49.07-1.13.1-3.27-.79-2.73-1.14-4.5-3.92-4.64-4.1-.14-.19-1.1-1.46-1.1-2.79 0-1.33.7-1.98.95-2.25.25-.26.54-.33.72-.33h.52c.17 0 .4-.06.63.48.24.58.82 2 .89 2.15.07.14.12.31.02.5-.1.19-.15.31-.3.48-.15.17-.31.39-.45.52-.14.14-.29.3-.12.59.17.29.74 1.22 1.58 1.97 1.08.97 2 1.27 2.29 1.41.29.14.46.12.63-.07.17-.19.72-.84.92-1.13.19-.29.39-.24.65-.14.27.1 1.7.8 1.99.95.29.14.49.22.56.34.07.12.07.72-.17 1.4z" />
      </svg>
    ),
  },

  // ── AI & Productivity ────────────────────────────────────────────────────────
  chatgpt: {
    bg: "#10A37F",
    icon: (cls) => (
      <svg viewBox="0 0 24 24" fill="#FFFFFF" className={cls} aria-hidden="true">
        <path d="M22.282 9.821a5.985 5.985 0 0 0-.516-4.91 6.046 6.046 0 0 0-6.51-2.9A6.065 6.065 0 0 0 4.981 4.18a5.985 5.985 0 0 0-3.998 2.9 6.046 6.046 0 0 0 .743 7.097 5.98 5.98 0 0 0 .51 4.911 6.051 6.051 0 0 0 6.515 2.9A5.985 5.985 0 0 0 13.26 24a6.056 6.056 0 0 0 5.772-4.206 5.99 5.99 0 0 0 3.997-2.9 6.056 6.056 0 0 0-.747-7.073zM13.26 22.43a4.476 4.476 0 0 1-2.876-1.04l.141-.081 4.779-2.758a.795.795 0 0 0 .392-.681v-6.737l2.02 1.168a.071.071 0 0 1 .038.052v5.583a4.504 4.504 0 0 1-4.494 4.494zM3.6 18.304a4.47 4.47 0 0 1-.535-3.014l.142.085 4.783 2.759a.771.771 0 0 0 .78 0l5.843-3.369v2.332a.08.08 0 0 1-.033.062L9.74 19.95a4.5 4.5 0 0 1-6.14-1.646zM2.34 8.783a4.476 4.476 0 0 1 2.34-1.975v5.679a.784.784 0 0 0 .392.68l5.823 3.369-2.02 1.168a.078.078 0 0 1-.071 0l-4.83-2.786A4.504 4.504 0 0 1 2.34 8.783zm16.597 3.855l-5.833-3.37L15.124 8.1a.078.078 0 0 1 .071 0l4.83 2.791a4.494 4.494 0 0 1-.676 8.105v-5.678a.79.79 0 0 0-.412-.68zm2.01-4.412a4.464 4.464 0 0 1 .536 3.014l-.142-.085-4.783-2.759a.775.775 0 0 0-.78 0l-5.843 3.369V9.433a.08.08 0 0 1 .033-.062L14.78 6.57a4.5 4.5 0 0 1 6.167 1.656zm-10.21 4.538l2.613-1.508 2.614 1.508v3.017l-2.614 1.508-2.613-1.508zM10.74 1.57a4.476 4.476 0 0 1 2.876 1.04l-.141.081-4.779 2.758a.795.795 0 0 0-.392.681v6.737l-2.02-1.168a.071.071 0 0 1-.038-.052V6.064a4.504 4.504 0 0 1 4.494-4.494z" />
      </svg>
    ),
  },

  claude: {
    bg: "#D97706",
    icon: (cls) => (
      <svg viewBox="0 0 24 24" fill="#FFFFFF" className={cls} aria-hidden="true">
        <path d="M12 2a1.5 1.5 0 0 1 1.5 1.5v3.63a7.52 7.52 0 0 1 3.42 1.41l2.57-2.56a1.5 1.5 0 0 1 2.12 2.12l-2.57 2.57c.65 1.05 1.09 2.2 1.41 3.42H22a1.5 1.5 0 0 1 0 3h-3.63a7.52 7.52 0 0 1-1.41 3.42l2.57 2.57a1.5 1.5 0 0 1-2.12 2.12l-2.57-2.57a7.52 7.52 0 0 1-3.42 1.41V22a1.5 1.5 0 0 1-3 0v-3.63a7.52 7.52 0 0 1-3.42-1.41l-2.57 2.57a1.5 1.5 0 0 1-2.12-2.12l2.57-2.57A7.52 7.52 0 0 1 2 13.5H2a1.5 1.5 0 0 1 0-3h3.63c.32-1.22.76-2.37 1.41-3.42L4.47 4.51a1.5 1.5 0 0 1 2.12-2.12l2.57 2.56A7.52 7.52 0 0 1 12 7.13V3.5A1.5 1.5 0 0 1 12 2zm0 8a2 2 0 1 0 0 4 2 2 0 0 0 0-4z" />
      </svg>
    ),
  },

  notion: {
    bg: "#FFFFFF",
    border: "rgba(0,0,0,0.14)",
    icon: (cls) => (
      <svg viewBox="0 0 24 24" fill="#000000" className={cls} aria-hidden="true">
        <path d="M4.459 4.208c.746.606 1.026.56 2.428.466l11.572-.84c1.12-.093 1.353.373 1.12 1.306l-2.474 12.693c-.187.933-.746 1.306-1.68 1.353l-12.086.746c-.933.047-1.353-.326-1.167-1.306l2.287-14.418zm3.873 2.193l-1.307 8.307c-.093.56.094.793.654.746l1.213-.093c.56-.047.747-.373.84-.933l1.4-8.867-2.8-.207v1.047zm7.56-1.026l-4.76 8.306-.467-7.466 3.453-.28v-1.047l-4.76.374-.186 1.026c.746.047.933.327.84.887l-1.493 9.426 1.493-.093 4.854-8.493.466 7.653c.094.654-.28.84-1.026.887l-.187 1.027 3.92-.28.187-1.027c-.747-.046-.934-.373-.84-.933l1.493-9.427-3.92.32-.187 1.027c.747.047.934.327.84.887z" />
      </svg>
    ),
  },

  slack: {
    bg: "#FFFFFF",
    border: "rgba(0,0,0,0.12)",
    icon: (cls) => (
      <svg viewBox="0 0 24 24" className={cls} aria-hidden="true">
        <path
          fill="#36C5F0"
          d="M5.042 15.165a2.528 2.528 0 0 1-2.52-2.523 2.52 2.52 0 0 1 2.52-2.52h2.52v2.52c0 1.394-1.127 2.523-2.52 2.523zm3.784-2.523c0-1.394 1.127-2.52 2.52-2.52s2.52 1.126 2.52 2.52v6.313a2.52 2.52 0 0 1-2.52 2.52 2.52 2.52 0 0 1-2.52-2.52v-6.313z"
        />
        <path
          fill="#2EB67D"
          d="M8.826 5.042a2.528 2.528 0 0 1-2.52-2.52A2.52 2.52 0 0 1 8.826 0c1.394 0 2.52 1.127 2.52 2.52v2.522h-2.52zm0 3.784c-1.394 0-2.52 1.127-2.52 2.52s1.126 2.52 2.52 2.52h6.313a2.52 2.52 0 0 0 2.52-2.52 2.52 2.52 0 0 0-2.52-2.52H8.826z"
        />
        <path
          fill="#ECB22E"
          d="M18.958 8.826a2.528 2.528 0 0 1 2.52 2.52 2.52 2.52 0 0 1-2.52 2.52h-2.52v-2.52c0-1.394 1.126-2.52 2.52-2.52zm-3.784 2.52c0 1.394-1.126 2.52-2.52 2.52s-2.52-1.126-2.52-2.52V5.042A2.52 2.52 0 0 1 12.654 2.52a2.52 2.52 0 0 1 2.52 2.52v6.304z"
        />
        <path
          fill="#E01E5A"
          d="M15.174 18.958a2.528 2.528 0 0 1 2.52 2.52 2.52 2.52 0 0 1-2.52 2.522c-1.394 0-2.52-1.127-2.52-2.52v-2.522h2.52zm0-3.784c1.394 0 2.52-1.127 2.52-2.52s-1.126-2.52-2.52-2.52H8.861a2.52 2.52 0 0 0-2.52 2.52 2.52 2.52 0 0 0 2.52 2.52h6.313z"
        />
      </svg>
    ),
  },

  figma: {
    bg: "#1E1E1E",
    border: "rgba(255,255,255,0.08)",
    icon: (cls) => (
      <svg viewBox="0 0 24 24" className={cls} aria-hidden="true">
        <path fill="#0ACF83" d="M8 24a4 4 0 0 1-4-4 4 4 0 0 1 4-4h4v4a4 4 0 0 1-4 4z" />
        <path fill="#1ABCFE" d="M4 12a4 4 0 0 1 4-4h4v8H8a4 4 0 0 1-4-4z" />
        <path fill="#F24E1E" d="M4 4a4 4 0 0 1 4-4h4v8H8a4 4 0 0 1-4-4z" />
        <path fill="#FF7262" d="M12 0h4a4 4 0 1 1 0 8h-4V0z" />
        <path fill="#A259FF" d="M16 12a4 4 0 1 1-4-4 4 4 0 0 1 4 4z" />
      </svg>
    ),
  },

  dropbox: {
    bg: "#0061FF",
    icon: (cls) => (
      <svg viewBox="0 0 24 24" fill="#FFFFFF" className={cls} aria-hidden="true">
        <path d="M6 3.5l6 3.82-6 3.82-6-3.82 6-3.82zm12 0l6 3.82-6 3.82-6-3.82 6-3.82zM0 14.96l6 3.82 6-3.82-6-3.82-6 3.82zm18-3.82l-6 3.82 6 3.82 6-3.82-6-3.82zM6 19.98l6 3.82 6-3.82-6-3.82-6 3.82z" />
      </svg>
    ),
  },

  zoom: {
    bg: "#2D8CFF",
    icon: (cls) => (
      <svg viewBox="0 0 24 24" fill="#FFFFFF" className={cls} aria-hidden="true">
        <path d="M5 8.5C5 7.67 5.67 7 6.5 7h8c.83 0 1.5.67 1.5 1.5v7c0 .83-.67 1.5-1.5 1.5h-8A1.5 1.5 0 0 1 5 15.5v-7zm12 2.2l4-2.86v8.32l-4-2.86v-2.6z" />
      </svg>
    ),
  },

  // ── Entertainment ────────────────────────────────────────────────────────────
  netflix: {
    bg: "#111111",
    border: "rgba(229,9,20,0.3)",
    icon: (cls) => (
      <svg viewBox="0 0 24 24" className={cls} aria-hidden="true">
        <path fill="#B81D24" d="M15.5 3H19v18h-3.5z" />
        <path fill="#B81D24" d="M5 3h3.5v18H5z" />
        <path fill="#E50914" d="M5 3l10.5 18H19L8.5 3z" />
      </svg>
    ),
  },

  spotify: {
    bg: "#1DB954",
    icon: (cls) => (
      <svg viewBox="0 0 24 24" fill="#000000" className={cls} aria-hidden="true">
        <path d="M16.5 16.3c-.2.3-.6.4-.9.2-2.5-1.5-5.6-1.9-9.3-1-.4.1-.7-.2-.8-.5-.1-.4.2-.7.5-.8 4.1-1 7.6-.5 10.3 1.2.3.2.4.6.2.9zm1.3-2.8c-.3.4-.8.5-1.2.3-2.9-1.8-7.3-2.3-10.7-1.3-.5.1-.9-.2-1.1-.6-.1-.5.2-.9.6-1.1 4-1.2 8.8-.6 12.1 1.4.4.3.5.8.3 1.3zm.1-3C14.4 8.4 8.7 8.2 5.4 9.2c-.6.2-1.2-.2-1.4-.7-.2-.6.2-1.2.7-1.4 3.9-1.2 10.2-1 14.2 1.4.5.3.7 1 .4 1.5-.3.6-1 .7-1.4.5z" />
      </svg>
    ),
  },

  youtube: {
    bg: "#FF0000",
    icon: (cls) => (
      <svg viewBox="0 0 24 24" fill="#FFFFFF" className={cls} aria-hidden="true">
        <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
      </svg>
    ),
  },

  twitch: {
    bg: "#9146FF",
    icon: (cls) => (
      <svg viewBox="0 0 24 24" fill="#FFFFFF" className={cls} aria-hidden="true">
        <path d="M4.5 3h15v11.25l-4.5 4.5h-3.75l-2.25 2.25V18.75H4.5V3zm12.75 9.75V5.25H6.75v10.5h3.75v1.5l1.5-1.5h3.75l1.5-1.5v-1.5zm-5.25-4.5h1.5v3h-1.5v-3zm3.75 0h1.5v3h-1.5v-3z" />
      </svg>
    ),
  },

  // ── Shopping & Finance ───────────────────────────────────────────────────────
  amazon: {
    bg: "#232F3E",
    border: "rgba(255,153,0,0.3)",
    icon: (cls) => (
      <svg viewBox="0 0 24 24" className={cls} aria-hidden="true">
        <path
          fill="#FFFFFF"
          d="M13.2 12.8c-.7.6-1.4.8-2.1.8-1.2 0-1.8-.6-1.8-1.6 0-1.3 1-1.9 2.7-1.9h1.2v2.7zm2.4-5.2h-1.4v.9c-.6-.7-1.5-1.1-2.5-1.1-2.1 0-3.5 1.3-3.5 3.3 0 2.2 1.4 3.3 3.3 3.3 1 0 2-.5 2.6-1.1v1h1.5V7.6z"
        />
        <path
          fill="#FF9900"
          d="M18.8 17.5c-3.7 2.3-8.8 2.2-12.6-.2-.3-.2-.1-.5.2-.4 3.6 1.9 8.2 1.9 11.8-.1.4-.2.9.4.6.7zm.8-1.1c-.2-.3-.9-.2-1.5 0-.6.2-1.3.5-1.5.2-.2-.2.3-.9.9-1.2.6-.4 1.6-.4 1.8.2.2.6.4.8.3.8z"
        />
      </svg>
    ),
  },

  paypal: {
    bg: "#003087",
    icon: (cls) => (
      <svg viewBox="0 0 24 24" className={cls} aria-hidden="true">
        <path
          fill="#0079C1"
          d="M15.4 6.8c-.3 1.5-1.4 2.5-3 2.5H9.9l-.9 5.8h2.8c2.6 0 4.5-1.5 4.9-4.1.3-1.7-.5-3.3-2.2-4.1.3-.1.6-.1.6-.1z"
        />
        <path
          fill="#FFFFFF"
          d="M10.8 4.5H6.5c-.4 0-.7.3-.8.7L3.6 19.3c0 .3.2.5.5.5h3.4l.9-6 .1-.6c0-.4.3-.7.7-.7h1.9c3.4 0 6-2 6.6-5.4.4-2.5-1.3-4.6-4.5-4.6z"
        />
        <path
          fill="#00457C"
          d="M12.4 9.3H9.9l-.9 5.8h2.8c1.7 0 3.1-.8 3.7-2.2-.3-.5-.7-1-1.4-1.2-.3-.2-.6-.3-.9-.3-.3-.4-.7-.8-1.1-1.1z"
        />
      </svg>
    ),
  },

  ebay: {
    bg: "#FFFFFF",
    border: "rgba(0,0,0,0.12)",
    icon: (cls) => (
      <svg viewBox="0 0 24 24" className={cls} aria-hidden="true">
        <text
          x="1"
          y="16.5"
          fontFamily="system-ui, -apple-system, sans-serif"
          fontWeight="900"
          fontSize="11.5"
          letterSpacing="-0.8"
        >
          <tspan fill="#E53238">e</tspan>
          <tspan fill="#0064D2">b</tspan>
          <tspan fill="#F5AF02">a</tspan>
          <tspan fill="#86B817">y</tspan>
        </text>
      </svg>
    ),
  },

  // ── Gaming ───────────────────────────────────────────────────────────────────
  steam: {
    bg: "#171A21",
    border: "rgba(255,255,255,0.1)",
    icon: (cls) => (
      <svg viewBox="0 0 24 24" fill="#FFFFFF" className={cls} aria-hidden="true">
        <path d="M12 2C6.48 2 2 6.48 2 12c0 4.84 3.44 8.87 8 9.8v-6.9l-2.4-.98a2.5 2.5 0 0 1-1.4-2.3 2.5 2.5 0 0 1 4.2-1.8l3.1-2.1a3.8 3.8 0 1 1 5.4 5.3l-2.2 3.1a2.5 2.5 0 0 1-1.8 4.2 2.5 2.5 0 0 1-2.3-1.5l-.97-2.37H11.6v3.47A10 10 0 0 0 12 22a10 10 0 0 0 0-20zm4.8 5.7a1.9 1.9 0 1 0 0 3.8 1.9 1.9 0 0 0 0-3.8zm-6.6 6.1a1.2 1.2 0 1 0 1.2 1.2 1.2 1.2 0 0 0-1.2-1.2z" />
      </svg>
    ),
  },

  epicgames: {
    bg: "#2A2A2A",
    border: "rgba(255,255,255,0.1)",
    icon: (cls) => (
      <svg viewBox="0 0 24 24" className={cls} aria-hidden="true">
        <path fill="#202020" d="M12 2L4 4v11c0 4.5 8 7 8 7s8-2.5 8-7V4l-8-2z" />
        <path fill="#FFFFFF" d="M8 7h7.5v2.3h-4.7v1.7h4.1v2.2h-4.1v2.1h4.8V17H8V7z" />
      </svg>
    ),
  },

  playstation: {
    bg: "#003791",
    icon: (cls) => (
      <svg viewBox="0 0 24 24" fill="#FFFFFF" className={cls} aria-hidden="true">
        <path d="M8.8 4.2c-.4.2-.7.6-.7 1.1v9.8l3.1.9V7.8c0-.7.3-1 .8-.8.6.2.7.7.7 1.3v3.9l2.7.8V8.3c0-1.8-1.1-2.9-2.9-3.2-.8-.2-1.7-.1-2.4.3zm6.6 9.7c-1.3-.4-2.7-.6-4.1-.6-2.1 0-4 .5-5.2 1.3-.5.4-.7.9-.5 1.4.3.7 1.1 1 2.2 1 1.6 0 3.4-.6 5-1.5l.8-.5 1.8-.4c.8-.2 1.4-.1 1.7.2.2.3.1.6-.2.9-1.1.9-3.1 1.5-5.4 1.5-2.9 0-5.1-.9-5.7-2.3-.4-1 .1-2.1 1.3-2.9 1.5-1 3.8-1.5 6.4-1.5 1.4 0 2.8.2 4.1.5l-2.2 2.4z" />
      </svg>
    ),
  },

  xbox: {
    bg: "#107C10",
    icon: (cls) => (
      <svg viewBox="0 0 24 24" fill="#FFFFFF" className={cls} aria-hidden="true">
        <path d="M7.4 5.3a9.8 9.8 0 0 0-3.3 4.2c1.4 1.4 3.7 3.3 5.4 4.5l-2.1-8.7zm9.2 0l-2.1 8.7c1.7-1.2 4-3.1 5.4-4.5a9.8 9.8 0 0 0-3.3-4.2zM12 7.7L9.8 17.5c.7.3 1.4.5 2.2.5s1.5-.2 2.2-.5L12 7.7zm-6.2 9.2c1.7 1.8 4 2.9 6.2 2.9s4.5-1.1 6.2-2.9c-2.3-1.6-4.6-3.1-6.2-4.1-1.6 1-3.9 2.5-6.2 4.1z" />
      </svg>
    ),
  },
};

// Size configurations for containers & inner vector icons
const SIZE_CONFIGS = {
  xs: {
    container: "w-5 h-5 rounded-md",
    icon: "w-3 h-3",
  },
  sm: {
    container: "w-7 h-7 rounded-lg",
    icon: "w-4 h-4",
  },
  md: {
    container: "w-9 h-9 rounded-xl",
    icon: "w-5 h-5",
  },
  lg: {
    container: "w-12 h-12 rounded-2xl",
    icon: "w-7 h-7",
  },
  xl: {
    container: "w-16 h-16 rounded-2xl",
    icon: "w-9 h-9",
  },
};

// Keyword / alias mapping to accurately identify presets
const PRESET_ALIASES: Record<string, string[]> = {
  google: ["google", "gmail", "gsuite", "google workspace", "google cloud", "google.com", "accounts.google"],
  microsoft: ["microsoft", "outlook", "office", "office365", "azure", "hotmail", "live.com", "msedge"],
  apple: ["apple", "apple id", "icloud", "itunes", "appleid"],
  github: ["github", "github.com", "octocat"],
  gitlab: ["gitlab", "gitlab.com"],
  instagram: ["instagram", "insta", "instagram.com"],
  facebook: ["facebook", "fb", "meta", "messenger", "facebook.com"],
  twitter: ["twitter", "x.com", "x (twitter)", "tweet"],
  linkedin: ["linkedin", "linkedin.com"],
  reddit: ["reddit", "reddit.com", "snoo"],
  discord: ["discord", "discord.com", "discord.gg"],
  telegram: ["telegram", "telegram.org", "t.me"],
  whatsapp: ["whatsapp", "whatsapp.com"],
  chatgpt: ["chatgpt", "openai", "chat gpt", "chat.openai", "chatgpt.com"],
  claude: ["claude", "anthropic", "claude.ai", "anthropic.com"],
  notion: ["notion", "notion.so"],
  slack: ["slack", "slack.com"],
  figma: ["figma", "figma.com"],
  dropbox: ["dropbox", "dropbox.com"],
  zoom: ["zoom", "zoom.us"],
  netflix: ["netflix", "netflix.com"],
  spotify: ["spotify", "spotify.com"],
  youtube: ["youtube", "youtube.com", "youtu.be"],
  twitch: ["twitch", "twitch.tv"],
  amazon: ["amazon", "aws", "amazon.com", "prime video", "amazon.co"],
  paypal: ["paypal", "paypal.com"],
  ebay: ["ebay", "ebay.com"],
  steam: ["steam", "steampowered", "steamcommunity"],
  epicgames: ["epic games", "epicgames", "epic"],
  playstation: ["playstation", "psn", "playstation network", "sony"],
  xbox: ["xbox", "xbox live", "xbox network"],
};

/**
 * Finds the matching preset for an account entry based on:
 * 1. presetId (if provided)
 * 2. title / account name (exact or alias match)
 * 3. URL patterns (domain match)
 * 4. App patterns (executable match)
 * 5. Tags (tag match)
 */
export function findPresetForEntry(params: {
  presetId?: string;
  title?: string;
  urls?: string[];
  apps?: string[];
  tags?: string[];
}): ServicePreset | null {
  const { presetId, title = "", urls = [], apps = [], tags = [] } = params;

  // 1. Direct presetId match
  if (presetId) {
    const direct = SERVICE_PRESETS.find((p) => p.id === presetId.toLowerCase());
    if (direct) return direct;
  }

  const cleanTitle = title.trim().toLowerCase();
  const lowerUrls = urls.map((u) => u.toLowerCase());
  const lowerApps = apps.map((a) => a.toLowerCase());
  const lowerTags = tags.map((t) => t.toLowerCase());

  // 2. Exact name or id match
  if (cleanTitle) {
    const exact = SERVICE_PRESETS.find(
      (p) => p.name.toLowerCase() === cleanTitle || p.id === cleanTitle
    );
    if (exact) return exact;
  }

  // 3. Keyword / Alias match on title
  if (cleanTitle) {
    for (const [id, aliases] of Object.entries(PRESET_ALIASES)) {
      if (
        aliases.some(
          (alias) =>
            cleanTitle === alias ||
            cleanTitle.startsWith(alias + " ") ||
            cleanTitle.endsWith(" " + alias) ||
            cleanTitle.includes(" " + alias + " ") ||
            cleanTitle.includes("(" + alias + ")")
        )
      ) {
        const found = SERVICE_PRESETS.find((p) => p.id === id);
        if (found) return found;
      }
    }
  }

  // 4. URL matching against preset definitions or aliases
  for (const url of lowerUrls) {
    for (const preset of SERVICE_PRESETS) {
      if (preset.urls.some((u) => url.includes(u.toLowerCase()))) {
        return preset;
      }
    }
    for (const [id, aliases] of Object.entries(PRESET_ALIASES)) {
      if (aliases.some((alias) => url.includes(alias))) {
        const found = SERVICE_PRESETS.find((p) => p.id === id);
        if (found) return found;
      }
    }
  }

  // 5. App executable matching
  for (const app of lowerApps) {
    for (const preset of SERVICE_PRESETS) {
      if (preset.apps.some((a) => app.includes(a.toLowerCase()) || a.toLowerCase().includes(app))) {
        return preset;
      }
    }
  }

  // 6. Tag matching
  for (const tag of lowerTags) {
    const match = SERVICE_PRESETS.find((p) => p.id === tag || p.name.toLowerCase() === tag);
    if (match) return match;
  }

  return null;
}

/**
 * Renders the authentic vector logo for a preset company.
 */
export function CompanyLogo({
  presetId,
  size = "md",
  className = "",
}: CompanyLogoProps) {
  if (!presetId) return null;

  const def = LOGO_DEFINITIONS[presetId.toLowerCase()];
  const sizeCfg = SIZE_CONFIGS[size] || SIZE_CONFIGS.md;

  if (!def) {
    // If not in logo definitions, fallback to preset brand color
    const preset = SERVICE_PRESETS.find((p) => p.id === presetId.toLowerCase());
    return (
      <div
        className={`flex items-center justify-center font-bold text-xs select-none shadow-sm shrink-0 ${sizeCfg.container} ${className}`}
        style={{
          backgroundColor: preset?.brandColor || "#3B82F6",
          color: preset?.brandFg || "#FFFFFF",
        }}
        aria-hidden="true"
      >
        {preset?.name?.charAt(0) || "U"}
      </div>
    );
  }

  return (
    <div
      className={`company-logo flex items-center justify-center select-none shadow-sm shrink-0 transition-transform overflow-hidden ${sizeCfg.container} ${className}`}
      style={{
        background: def.bg,
        border: def.border ? `1px solid ${def.border}` : "none",
      }}
      aria-hidden="true"
    >
      {def.icon(sizeCfg.icon)}
    </div>
  );
}
