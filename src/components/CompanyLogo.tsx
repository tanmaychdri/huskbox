// src/components/CompanyLogo.tsx — Real bundled brand logos (85 services)
// Strict zero-network rule: icons are downloaded at build time into /public/icons/brands/
// and served locally under Tauri's `img-src 'self' data:` CSP.

import { useState } from "react";
import { SERVICE_PRESETS, type ServicePreset } from "@/lib/presets";

export interface CompanyLogoProps {
  presetId?: string;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  className?: string;
}

// Local bundled icon paths for all 85 downloaded brand logos.
export const BRAND_ICONS: Record<string, string> = {
  adobe: "/icons/brands/adobe.png",
  airbnb: "/icons/brands/airbnb.png",
  amazon: "/icons/brands/amazon.png",
  apple: "/icons/brands/apple.png",
  atlassian: "/icons/brands/atlassian.svg",
  aws: "/icons/brands/aws.png",
  bitbucket: "/icons/brands/bitbucket.png",
  bookmyshow: "/icons/brands/bookmyshow.png",
  canva: "/icons/brands/canva.png",
  chatgpt: "/icons/brands/chatgpt.png",
  claude: "/icons/brands/claude.png",
  cloudflare: "/icons/brands/cloudflare.png",
  codeforces: "/icons/brands/codeforces.png",
  coursera: "/icons/brands/coursera.png",
  digilocker: "/icons/brands/digilocker.png",
  digitalocean: "/icons/brands/digitalocean.png",
  discord: "/icons/brands/discord.png",
  dropbox: "/icons/brands/dropbox.svg",
  duolingo: "/icons/brands/duolingo.png",
  ebay: "/icons/brands/ebay.svg",
  epicgames: "/icons/brands/epicgames.svg",
  facebook: "/icons/brands/facebook.png",
  figma: "/icons/brands/figma.png",
  flipkart: "/icons/brands/flipkart.png",
  geeksforgeeks: "/icons/brands/geeksforgeeks.svg",
  github: "/icons/brands/github.svg",
  gitlab: "/icons/brands/gitlab.png",
  gmail: "/icons/brands/gmail.svg",
  google: "/icons/brands/google.png",
  groww: "/icons/brands/groww.png",
  hackerrank: "/icons/brands/hackerrank.png",
  hdfcbank: "/icons/brands/hdfcbank.svg",
  hotstar: "/icons/brands/hotstar.png",
  huggingface: "/icons/brands/huggingface.png",
  icicibank: "/icons/brands/icicibank.svg",
  icloud: "/icons/brands/icloud.png",
  imdb: "/icons/brands/imdb.png",
  instagram: "/icons/brands/instagram.png",
  leetcode: "/icons/brands/leetcode.svg",
  linear: "/icons/brands/linear.png",
  linkedin: "/icons/brands/linkedin.png",
  makemytrip: "/icons/brands/makemytrip.png",
  medium: "/icons/brands/medium.png",
  microsoft: "/icons/brands/microsoft.png",
  myntra: "/icons/brands/myntra.png",
  netflix: "/icons/brands/netflix.png",
  netlify: "/icons/brands/netlify.png",
  notion: "/icons/brands/notion.png",
  npm: "/icons/brands/npm.png",
  openai: "/icons/brands/openai.png",
  outlook: "/icons/brands/outlook.png",
  paypal: "/icons/brands/paypal.png",
  paytm: "/icons/brands/paytm.svg",
  pinterest: "/icons/brands/pinterest.png",
  playstation: "/icons/brands/playstation.png",
  proton: "/icons/brands/proton.png",
  pypi: "/icons/brands/pypi.svg",
  quora: "/icons/brands/quora.png",
  razorpay: "/icons/brands/razorpay.png",
  reddit: "/icons/brands/reddit.png",
  sbi: "/icons/brands/sbi.png",
  slack: "/icons/brands/slack.png",
  snapchat: "/icons/brands/snapchat.png",
  soundcloud: "/icons/brands/soundcloud.png",
  spotify: "/icons/brands/spotify.svg",
  stackoverflow: "/icons/brands/stackoverflow.png",
  steam: "/icons/brands/steam.png",
  stripe: "/icons/brands/stripe.png",
  supabase: "/icons/brands/supabase.png",
  swiggy: "/icons/brands/swiggy.png",
  telegram: "/icons/brands/telegram.png",
  tiktok: "/icons/brands/tiktok.svg",
  twitch: "/icons/brands/twitch.svg",
  twitter: "/icons/brands/twitter.png",
  uber: "/icons/brands/uber.png",
  udemy: "/icons/brands/udemy.svg",
  vercel: "/icons/brands/vercel.png",
  whatsapp: "/icons/brands/whatsapp.svg",
  wordpress: "/icons/brands/wordpress.png",
  xbox: "/icons/brands/xbox.png",
  yahoo: "/icons/brands/yahoo.png",
  youtube: "/icons/brands/youtube.png",
  zerodha: "/icons/brands/zerodha.svg",
  zomato: "/icons/brands/zomato.png",
  zoom: "/icons/brands/zoom.svg",
};

// Size configurations for containers & inner images
const SIZE_CONFIGS = {
  xs: {
    container: "w-5 h-5 rounded-md",
    img: "w-3.5 h-3.5",
  },
  sm: {
    container: "w-7 h-7 rounded-lg",
    img: "w-5 h-5",
  },
  md: {
    container: "w-9 h-9 rounded-xl",
    img: "w-6 h-6",
  },
  lg: {
    container: "w-12 h-12 rounded-2xl",
    img: "w-8 h-8",
  },
  xl: {
    container: "w-16 h-16 rounded-2xl",
    img: "w-11 h-11",
  },
};

// Alias/domain map ordered so more specific services (e.g. gmail, aws, outlook)
// match before broader parent brands (google, amazon, microsoft).
const BRAND_ALIASES: Array<[string, string[]]> = [
  ["gmail", ["mail.google.com", "gmail"]],
  ["outlook", ["outlook.live.com", "outlook.office", "outlook", "hotmail"]],
  ["icloud", ["icloud.com", "icloud"]],
  ["aws", ["aws.amazon.com", "signin.aws", "console.aws", "aws"]],
  ["openai", ["platform.openai.com", "openai.com", "openai"]],
  ["chatgpt", ["chatgpt.com", "chat.openai.com", "chatgpt", "chat gpt"]],
  ["claude", ["claude.ai", "anthropic.com", "claude", "anthropic"]],
  ["youtube", ["youtube.com", "youtu.be", "youtube"]],
  ["github", ["github.com", "github", "octocat"]],
  ["gitlab", ["gitlab.com", "gitlab"]],
  ["bitbucket", ["bitbucket.org", "bitbucket"]],
  ["atlassian", ["atlassian.com", "jira", "confluence", "atlassian"]],
  ["stackoverflow", ["stackoverflow.com", "stack overflow", "stackoverflow"]],
  ["geeksforgeeks", ["geeksforgeeks.org", "geeksforgeeks", "gfg"]],
  ["hackerrank", ["hackerrank.com", "hackerrank"]],
  ["leetcode", ["leetcode.com", "leetcode"]],
  ["codeforces", ["codeforces.com", "codeforces"]],
  ["huggingface", ["huggingface.co", "hugging face", "huggingface"]],
  ["digitalocean", ["digitalocean.com", "digitalocean"]],
  ["cloudflare", ["cloudflare.com", "cloudflare"]],
  ["supabase", ["supabase.com", "supabase"]],
  ["vercel", ["vercel.com", "vercel"]],
  ["netlify", ["netlify.com", "netlify"]],
  ["linear", ["linear.app", "linear"]],
  ["razorpay", ["razorpay.com", "razorpay"]],
  ["stripe", ["stripe.com", "stripe"]],
  ["paypal", ["paypal.com", "paypal"]],
  ["paytm", ["paytm.com", "paytm"]],
  ["hdfcbank", ["hdfcbank.com", "hdfc bank", "hdfcbank", "hdfc"]],
  ["icicibank", ["icicibank.com", "icici bank", "icicibank", "icici"]],
  ["sbi", ["onlinesbi", "sbi.co.in", "sbi"]],
  ["zerodha", ["zerodha.com", "kite.zerodha", "zerodha"]],
  ["groww", ["groww.in", "groww"]],
  ["digilocker", ["digilocker.gov.in", "digilocker"]],
  ["flipkart", ["flipkart.com", "flipkart"]],
  ["myntra", ["myntra.com", "myntra"]],
  ["swiggy", ["swiggy.com", "swiggy"]],
  ["zomato", ["zomato.com", "zomato"]],
  ["makemytrip", ["makemytrip.com", "makemytrip"]],
  ["bookmyshow", ["bookmyshow.com", "bookmyshow"]],
  ["hotstar", ["hotstar.com", "disneyplus", "hotstar"]],
  ["netflix", ["netflix.com", "netflix"]],
  ["spotify", ["spotify.com", "spotify"]],
  ["twitch", ["twitch.tv", "twitch"]],
  ["imdb", ["imdb.com", "imdb"]],
  ["instagram", ["instagram.com", "instagram", "insta"]],
  ["facebook", ["facebook.com", "facebook", "messenger"]],
  ["twitter", ["x.com", "twitter.com", "x (twitter)", "twitter"]],
  ["linkedin", ["linkedin.com", "linkedin"]],
  ["reddit", ["reddit.com", "reddit"]],
  ["discord", ["discord.com", "discord.gg", "discord"]],
  ["telegram", ["telegram.org", "t.me", "telegram"]],
  ["whatsapp", ["whatsapp.com", "whatsapp"]],
  ["pinterest", ["pinterest.com", "pinterest"]],
  ["snapchat", ["snapchat.com", "snapchat"]],
  ["tiktok", ["tiktok.com", "tiktok"]],
  ["quora", ["quora.com", "quora"]],
  ["medium", ["medium.com", "medium"]],
  ["notion", ["notion.so", "notion"]],
  ["slack", ["slack.com", "slack"]],
  ["figma", ["figma.com", "figma"]],
  ["canva", ["canva.com", "canva"]],
  ["adobe", ["adobe.com", "adobe"]],
  ["dropbox", ["dropbox.com", "dropbox"]],
  ["zoom", ["zoom.us", "zoom"]],
  ["proton", ["proton.me", "protonmail", "proton"]],
  ["yahoo", ["yahoo.com", "yahoo"]],
  ["coursera", ["coursera.org", "coursera"]],
  ["udemy", ["udemy.com", "udemy"]],
  ["duolingo", ["duolingo.com", "duolingo"]],
  ["airbnb", ["airbnb.com", "airbnb"]],
  ["uber", ["uber.com", "uber"]],
  ["wordpress", ["wordpress.com", "wordpress"]],
  ["soundcloud", ["soundcloud.com", "soundcloud"]],
  ["npm", ["npmjs.com", "npmjs", "npm"]],
  ["pypi", ["pypi.org", "pypi"]],
  ["ebay", ["ebay.com", "ebay"]],
  ["steam", ["steampowered.com", "steamcommunity.com", "steam"]],
  ["epicgames", ["epicgames.com", "epic games", "epicgames"]],
  ["playstation", ["playstation.com", "playstation", "psn", "sony"]],
  ["xbox", ["xbox.com", "xbox"]],
  ["amazon", ["amazon.com", "amazon.in", "amazon.co", "amazon", "prime video"]],
  ["microsoft", ["microsoftonline.com", "microsoft.com", "live.com", "microsoft", "office365", "azure"]],
  ["apple", ["appleid.apple.com", "apple.com", "apple id", "apple", "itunes"]],
  ["google", ["accounts.google.com", "google.com", "google", "gsuite"]],
];

// Keep white background unless an icon uses pure white artwork on transparency.
const DARK_BG_ICONS = new Set<string>([]);

/**
 * Finds the matching bundled brand icon ID for any vault entry based on
 * presetId, title, URLs, app patterns, or tags.
 */
export function findBrandIconForEntry(params: {
  presetId?: string;
  title?: string;
  urls?: string[];
  apps?: string[];
  tags?: string[];
}): string | null {
  const { presetId, title = "", urls = [], apps = [], tags = [] } = params;

  if (presetId && BRAND_ICONS[presetId.toLowerCase()]) {
    return presetId.toLowerCase();
  }

  const cleanTitle = title.trim().toLowerCase();
  const lowerUrls = urls.map((u) => u.toLowerCase());
  const lowerApps = apps.map((a) => a.toLowerCase());
  const lowerTags = tags.map((t) => t.toLowerCase());

  // 1. Exact ID match on title
  if (cleanTitle && BRAND_ICONS[cleanTitle]) {
    return cleanTitle;
  }

  // 2. Alias match on URLs first (most accurate for imported browser CSV entries)
  for (const url of lowerUrls) {
    for (const [id, aliases] of BRAND_ALIASES) {
      if (aliases.some((alias) => alias.includes(".") && url.includes(alias))) {
        return id;
      }
    }
    for (const [id, aliases] of BRAND_ALIASES) {
      if (aliases.some((alias) => alias.length >= 3 && url.includes(alias))) {
        return id;
      }
    }
  }

  // 3. Alias match on title (word-bounded so short tokens like "x" or "sbi" don't false-match)
  if (cleanTitle) {
    for (const [id, aliases] of BRAND_ALIASES) {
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
        return id;
      }
    }
  }

  // 4. App executable match against presets
  for (const app of lowerApps) {
    for (const preset of SERVICE_PRESETS) {
      if (
        BRAND_ICONS[preset.id] &&
        preset.apps.some((a) => app.includes(a.toLowerCase()) || a.toLowerCase().includes(app))
      ) {
        return preset.id;
      }
    }
  }

  // 5. Tag match
  for (const tag of lowerTags) {
    if (BRAND_ICONS[tag]) return tag;
  }

  return null;
}

/**
 * Finds the matching preset for an account entry (kept for preset-specific callers).
 */
export function findPresetForEntry(params: {
  presetId?: string;
  title?: string;
  urls?: string[];
  apps?: string[];
  tags?: string[];
}): ServicePreset | null {
  const brandId = findBrandIconForEntry(params);
  if (!brandId) return null;
  return SERVICE_PRESETS.find((p) => p.id === brandId) ?? null;
}

/**
 * Renders the real bundled brand icon for a company/service.
 */
export function CompanyLogo({
  presetId,
  size = "md",
  className = "",
}: CompanyLogoProps) {
  const [imgFailed, setImgFailed] = useState(false);

  if (!presetId) return null;

  const key = presetId.toLowerCase();
  const iconSrc = BRAND_ICONS[key];
  const sizeCfg = SIZE_CONFIGS[size] || SIZE_CONFIGS.md;

  if (!iconSrc || imgFailed) {
    const preset = SERVICE_PRESETS.find((p) => p.id === key);
    return (
      <div
        className={`flex items-center justify-center font-bold text-xs select-none shadow-sm shrink-0 ${sizeCfg.container} ${className}`}
        style={{
          backgroundColor: preset?.brandColor || "var(--bg-hover)",
          color: preset?.brandFg || "var(--text)",
        }}
        aria-hidden="true"
      >
        {(preset?.name || key).charAt(0).toUpperCase()}
      </div>
    );
  }

  const useDarkBg = DARK_BG_ICONS.has(key);

  return (
    <div
      className={`company-logo flex items-center justify-center select-none shadow-sm shrink-0 transition-transform overflow-hidden ${sizeCfg.container} ${className}`}
      style={{
        backgroundColor: useDarkBg ? "#18181B" : "#FFFFFF",
        border: useDarkBg ? "1px solid rgba(255,255,255,0.12)" : "1px solid rgba(0,0,0,0.08)",
      }}
      aria-hidden="true"
    >
      <img
        src={iconSrc}
        alt=""
        draggable={false}
        onError={() => setImgFailed(true)}
        className={`${sizeCfg.img} object-contain`}
      />
    </div>
  );
}
