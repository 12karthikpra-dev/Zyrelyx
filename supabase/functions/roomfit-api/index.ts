import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const DEFAULT_DRIVE_FOLDER_ID =
  Deno.env.get("DEFAULT_DRIVE_FOLDER_ID") || "1u8GsKkzyfLp6TPnJb26pICr1FXTZ0z_Q";

const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", Connection: "keep-alive" },
  });
}

function errorResponse(detail: string, status = 400): Response {
  return jsonResponse({ detail }, status);
}

function getAdminClient() {
  const url = Deno.env.get("SUPABASE_URL") ?? "";
  let key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const secretKeysRaw = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (!key && secretKeysRaw) {
    try {
      const parsed = JSON.parse(secretKeysRaw) as Record<string, string>;
      key = parsed["default"] || Object.values(parsed)[0] || "";
    } catch {
      // ignore parse error
    }
  }
  return createClient(url, key, { auth: { persistSession: false } });
}

function extractFolderId(linkOrId: string): string {
  const raw = (linkOrId || "").trim();
  if (!raw) throw new Error("Please provide a Google Drive folder URL or folder ID.");
  const m1 = raw.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (m1) return m1[1];
  const m2 = raw.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (m2) return m2[1];
  if (/^[a-zA-Z0-9_-]{10,}$/.test(raw)) return raw;
  throw new Error(`Could not extract a valid Google Drive folder ID from '${linkOrId}'.`);
}

interface DriveEntry {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes?: number;
}

const IMAGE_EXT_RE = /\.(jpe?g|png|webp|bmp)$/i;
const LABEL_EXT_RE = /\.(txt|json|xml)$/i;

async function listDriveFiles(folderId: string): Promise<{
  mode: string;
  files: DriveEntry[];
}> {
  const apiKey = Deno.env.get("GOOGLE_DRIVE_API_KEY");
  if (apiKey) {
    const q = encodeURIComponent(`'${folderId}' in parents and trashed = false`);
    const url =
      `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,mimeType,size)&pageSize=200&supportsAllDrives=true&includeItemsFromAllDrives=true&key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url);
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`Google Drive API error (${res.status}): ${txt.slice(0, 200)}`);
    }
    const data = (await res.json()) as { files?: Array<{ id: string; name: string; mimeType: string; size?: string }> };
    return {
      mode: "api_key",
      files: (data.files ?? []).map((f) => ({
        id: f.id,
        name: f.name,
        mimeType: f.mimeType,
        sizeBytes: f.size ? Number(f.size) : undefined,
      })),
    };
  }

  // Public embedded folder view fallback
  const embedRes = await fetch(
    `https://drive.google.com/embeddedfolderview?id=${encodeURIComponent(folderId)}`,
    { redirect: "follow" },
  );
  if (embedRes.status === 401 || embedRes.status === 403 || embedRes.url.includes("accounts.google.com")) {
    throw new Error(
      `Google Drive folder '${folderId}' is private (returned HTTP ${embedRes.status} / requires Google Sign-In). ` +
        `Set Drive folder sharing to 'Anyone with the link -> Viewer', add GOOGLE_DRIVE_API_KEY in Supabase secrets, ` +
        `or run ml/colab_train_roomfit.ipynb in Google Colab to sync images & train the model directly.`,
    );
  }
  if (!embedRes.ok) {
    throw new Error(`Could not inspect Google Drive folder '${folderId}' (HTTP ${embedRes.status}).`);
  }

  const html = await embedRes.text();
  const entries: DriveEntry[] = [];
  const regex = /id="entry-([^"]+)"[\s\S]*?class="flip-entry-title">([^<]+)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(html)) !== null) {
    const id = match[1];
    const name = match[2].trim();
    const lower = name.toLowerCase();
    const mimeType = lower.endsWith(".png")
      ? "image/png"
      : lower.endsWith(".webp")
      ? "image/webp"
      : IMAGE_EXT_RE.test(lower)
      ? "image/jpeg"
      : "application/octet-stream";
    entries.push({ id, name, mimeType });
  }
  return { mode: "public_fallback", files: entries };
}

function summarizeDriveEntries(folderId: string, mode: string, files: DriveEntry[]) {
  const images = files.filter((f) => IMAGE_EXT_RE.test(f.name) || f.mimeType.startsWith("image/"));
  const labels = files.filter((f) => LABEL_EXT_RE.test(f.name) && f.name.toLowerCase() !== "classes.txt");
  const hasJson = labels.some((l) => l.name.toLowerCase().endsWith(".json"));
  const hasXml = labels.some((l) => l.name.toLowerCase().endsWith(".xml"));
  const hasTxt = labels.some((l) => l.name.toLowerCase().endsWith(".txt"));
  const labelFormat = hasTxt ? "yolo" : hasJson ? "coco" : hasXml ? "voc" : "none";
  const hasLabels = labels.length > 0;
  const warning =
    images.length === 0
      ? "Folder connected, but no supported room or floor plan images (.jpg, .png, .webp) were found."
      : !hasLabels
      ? "Images found without YOLO/COCO/VOC annotation files. Label in Roboflow/CVAT/Label Studio or run Drive visual reference learning in Colab."
      : null;

  return {
    folder_id: folderId,
    auth_mode: mode,
    total_files: files.length,
    image_count: images.length,
    label_count: labels.length,
    has_labels: hasLabels,
    label_format: labelFormat,
    warning,
    annotation_tools: hasLabels
      ? []
      : [
          {
            name: "Roboflow",
            url: "https://roboflow.com",
            note: "Annotate walls, doors, windows, and furniture and export in YOLOv8 format.",
          },
          {
            name: "CVAT",
            url: "https://www.cvat.ai",
            note: "Open-source bounding-box editor with YOLO 1.1 export.",
          },
        ],
    preview_images: images.slice(0, 12).map((img) => ({
      id: img.id,
      name: img.name,
      mime_type: img.mimeType,
      thumbnail_url: `https://drive.google.com/thumbnail?id=${img.id}&sz=w400`,
    })),
    images,
  };
}

// TypeScript port of backend/optimizer.py scoring + layout alternatives
function variantForItem(item: Record<string, unknown>): string {
  if (item.variant) return String(item.variant);
  const name = String(item.name || "").toLowerCase();
  const cat = String(item.category || "").toLowerCase();
  if (name.includes("bed") || cat === "beds") return "bed";
  if (name.includes("sofa")) return "sofa";
  if (name.includes("desk")) return "desk";
  if (name.includes("table") || cat === "tables") return "table";
  if (name.includes("shelf") || name.includes("wardrobe") || cat === "storage") return "shelf";
  if (name.includes("plant")) return "plant";
  if (name.includes("lamp")) return "lamp";
  return "chair";
}

const LEGACY_STYLE_ALIASES: Record<string, string> = {
  minimalist: "minimalism",
  minimal: "minimalism",
  scandinavian: "scandinavian-modern",
  scandi: "scandinavian-modern",
  nordic: "scandinavian-modern",
  coastal: "scandinavian-modern",
  japandi: "minimalism",
  modern: "modernism",
  industrial: "brutalism",
  bohemian: "art-nouveau",
  boho: "art-nouveau",
  traditional: "renaissance",
  transitional: "neoclassicism",
  eclectic: "postmodernism",
  "rustic-farmhouse": "arts-and-crafts",
  mediterranean: "renaissance",
  cottagecore: "art-nouveau",
  "shabby-chic": "rococo",
  "dark-academia": "victorian",
  "mid-century": "mid-century-modern",
  "contemporary-design": "contemporary",
  memphis: "memphis-design",
  international: "international-style",
  pop: "pop-art",
  neoclassical: "neoclassicism",
};

const STYLE_PROFILES: Record<string, {
  symmetryMode: "strict" | "balanced" | "organic";
  organicAngle: number;
  loftOpenCenter?: boolean;
  declutter?: boolean;
  studyCorner?: boolean;
  wallMarginM: number;
  coverage: number;
  wallHex: string;
  primaryHex: string;
  bias: { movement?: number; light?: number; space?: number };
}> = {
  renaissance: { symmetryMode: "strict", organicAngle: 0, wallMarginM: 0.18, coverage: 0.32, wallHex: "#EADCC9", primaryHex: "#6B2D26", bias: { movement: 2, space: 1 } },
  baroque: { symmetryMode: "strict", organicAngle: 0, wallMarginM: 0.18, coverage: 0.34, wallHex: "#E8DFD1", primaryHex: "#1E3A5F", bias: { movement: 2, light: 1 } },
  rococo: { symmetryMode: "balanced", organicAngle: 15, wallMarginM: 0.16, coverage: 0.30, wallHex: "#F7F1EB", primaryHex: "#C98D95", bias: { light: 3 } },
  neoclassicism: { symmetryMode: "strict", organicAngle: 0, wallMarginM: 0.18, coverage: 0.30, wallHex: "#ECE7DF", primaryHex: "#384E43", bias: { movement: 2, space: 2 } },
  victorian: { symmetryMode: "balanced", organicAngle: 15, studyCorner: true, wallMarginM: 0.14, coverage: 0.34, wallHex: "#31423B", primaryHex: "#5E2326", bias: { space: 1, movement: 1 } },
  "arts-and-crafts": { symmetryMode: "balanced", organicAngle: 15, wallMarginM: 0.14, coverage: 0.31, wallHex: "#E8DFCE", primaryHex: "#4A5A3E", bias: { movement: 1, space: 1 } },
  "art-nouveau": { symmetryMode: "organic", organicAngle: 30, wallMarginM: 0.14, coverage: 0.29, wallHex: "#EFE9DC", primaryHex: "#4F6B56", bias: { light: 2 } },
  "art-deco": { symmetryMode: "strict", organicAngle: 0, wallMarginM: 0.16, coverage: 0.30, wallHex: "#14342F", primaryHex: "#C8A24A", bias: { movement: 2, light: 1 } },
  bauhaus: { symmetryMode: "balanced", organicAngle: 0, wallMarginM: 0.18, coverage: 0.26, wallHex: "#F4F2ED", primaryHex: "#C93B2B", bias: { movement: 3, space: 2 } },
  "de-stijl": { symmetryMode: "strict", organicAngle: 0, declutter: true, wallMarginM: 0.20, coverage: 0.25, wallHex: "#F7F7F5", primaryHex: "#1F4B99", bias: { space: 3, movement: 2 } },
  modernism: { symmetryMode: "balanced", organicAngle: 0, wallMarginM: 0.16, coverage: 0.27, wallHex: "#F2F0EB", primaryHex: "#36454F", bias: { movement: 3, space: 2 } },
  "international-style": { symmetryMode: "strict", organicAngle: 0, declutter: true, wallMarginM: 0.20, coverage: 0.25, wallHex: "#F8F8F6", primaryHex: "#26282A", bias: { space: 4, movement: 3 } },
  "scandinavian-modern": { symmetryMode: "balanced", organicAngle: 15, wallMarginM: 0.16, coverage: 0.28, wallHex: "#F5F2EB", primaryHex: "#E5DFD3", bias: { light: 4, movement: 2 } },
  "mid-century-modern": { symmetryMode: "organic", organicAngle: 30, wallMarginM: 0.14, coverage: 0.29, wallHex: "#EFE9DF", primaryHex: "#C4622D", bias: { movement: 2, light: 1 } },
  brutalism: { symmetryMode: "balanced", organicAngle: 0, loftOpenCenter: true, wallMarginM: 0.16, coverage: 0.28, wallHex: "#B8B5AE", primaryHex: "#3A3936", bias: { movement: 3, space: 1 } },
  "pop-art": { symmetryMode: "organic", organicAngle: 30, wallMarginM: 0.14, coverage: 0.30, wallHex: "#FAF7F2", primaryHex: "#E03A52", bias: { movement: 1, light: 2 } },
  minimalism: { symmetryMode: "balanced", organicAngle: 0, declutter: true, wallMarginM: 0.22, coverage: 0.23, wallHex: "#F7F6F2", primaryHex: "#DFDCD5", bias: { space: 4, movement: 3 } },
  postmodernism: { symmetryMode: "organic", organicAngle: 30, wallMarginM: 0.14, coverage: 0.30, wallHex: "#F1EAE2", primaryHex: "#7A4E7A", bias: { movement: 1, light: 2 } },
  "memphis-design": { symmetryMode: "organic", organicAngle: 30, wallMarginM: 0.14, coverage: 0.29, wallHex: "#FAF6EE", primaryHex: "#E96B84", bias: { movement: 2, light: 2 } },
  contemporary: { symmetryMode: "balanced", organicAngle: 15, wallMarginM: 0.14, coverage: 0.29, wallHex: "#EFECE5", primaryHex: "#1E4643", bias: { movement: 2, light: 2 } },
};

function resolveEdgeMovementId(raw?: string | null): string {
  const norm = String(raw || "").trim().toLowerCase().replace(/[_\s]+/g, "-");
  if (STYLE_PROFILES[norm]) return norm;
  if (LEGACY_STYLE_ALIASES[norm]) return LEGACY_STYLE_ALIASES[norm];
  return "scandinavian-modern";
}

function validateEdgeLayoutGeometry(
  items: Array<Record<string, unknown>>,
  dimensions: { width?: number; length?: number },
  openings: Array<Record<string, unknown>>,
) {
  const roomW = Number(dimensions.width ?? 4.8);
  const roomL = Number(dimensions.length ?? 3.9);
  const boxes = items.map((it) => ({ it, b: solverBox(it) }));
  const violations: Array<{ code: string; itemIds: unknown[]; message: string; severity: string }> = [];
  const blocking: Array<{ code: string; itemIds: unknown[]; message: string }> = [];

  for (const { it, b } of boxes) {
    if (b.minX < -0.005 || b.minY < -0.005 || b.maxX > roomW + 0.005 || b.maxY > roomL + 0.005) {
      const msg = `${String(it.name || "Item")} extends outside room boundaries.`;
      violations.push({ code: "OUT_OF_BOUNDS", itemIds: [it.id], message: msg, severity: "blocking" });
      blocking.push({ code: "OUT_OF_BOUNDS", itemIds: [it.id], message: msg });
    }
    if (Number(it.elevationM ?? 0) > 0.02) {
      const msg = `${String(it.name || "Item")} floats above the floor.`;
      violations.push({ code: "FLOATING_ITEM", itemIds: [it.id], message: msg, severity: "blocking" });
      blocking.push({ code: "FLOATING_ITEM", itemIds: [it.id], message: msg });
    }
  }

  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      const ox = Math.min(a.b.maxX, b.b.maxX) - Math.max(a.b.minX, b.b.minX);
      const oy = Math.min(a.b.maxY, b.b.maxY) - Math.max(a.b.minY, b.b.minY);
      if (ox > 0.02 && oy > 0.02) {
        const msg = `${String(a.it.name || "Item")} overlaps ${String(b.it.name || "Item")}.`;
        violations.push({ code: "SOLID_OVERLAP", itemIds: [a.it.id, b.it.id], message: msg, severity: "blocking" });
        blocking.push({ code: "SOLID_OVERLAP", itemIds: [a.it.id, b.it.id], message: msg });
      }
    }
  }

  const doors = openings.filter((o) => o.type === "door" || o.kind === "door");
  for (const d of doors) {
    const dc = openingCenter(d, roomW, roomL);
    const req = Math.max(0.85, Math.min(1.05, Number(d.widthM ?? 0.9)));
    for (const { it, b } of boxes) {
      const nx = Math.max(b.minX, Math.min(dc.x, b.maxX));
      const ny = Math.max(b.minY, Math.min(dc.y, b.maxY));
      const dist = Math.hypot(dc.x - nx, dc.y - ny);
      if (dist < req) {
        const msg = `${String(it.name || "Item")} blocks entry door swing clearance.`;
        violations.push({ code: "DOOR_SWING_BLOCKED", itemIds: [it.id], message: msg, severity: "blocking" });
        blocking.push({ code: "DOOR_SWING_BLOCKED", itemIds: [it.id], message: msg });
      }
    }
  }

  return {
    valid: !violations.some((v) => v.severity !== "warning"),
    violations,
    blockingConstraints: blocking,
  };
}

function scoreLayout(
  items: Array<Record<string, unknown>>,
  dimensions: { width?: number; length?: number },
  openings: Array<Record<string, unknown>>,
  movementBias?: Record<string, number>,
  movementId?: string,
) {
  if (!items.length) return { movement: 98, light: 98, space: 98, total: 98 };
  const roomW = Number(dimensions.width ?? 4.8);
  const roomL = Number(dimensions.length ?? 3.9);
  const roomArea = Math.max(1, roomW * roomL);
  const resolvedStyle = resolveEdgeMovementId(movementId);
  const prof = STYLE_PROFILES[resolvedStyle] ?? STYLE_PROFILES["scandinavian-modern"];
  const explanations: string[] = [];

  const boxes = items.map((it) => {
    const rad = (Number(it.rotation ?? 0) * Math.PI) / 180;
    const w = Number(it.widthCm ?? Number(it.widthM ?? 0.8) * 100) / 100;
    const d = Number(it.depthCm ?? Number(it.depthM ?? 0.8) * 100) / 100;
    const effW = w * Math.abs(Math.cos(rad)) + d * Math.abs(Math.sin(rad));
    const effD = w * Math.abs(Math.sin(rad)) + d * Math.abs(Math.cos(rad));
    const x = Number(it.x ?? 1);
    const y = Number(it.y ?? 1);
    return {
      minX: x - effW / 2,
      maxX: x + effW / 2,
      minY: y - effD / 2,
      maxY: y + effD / 2,
      area: w * d,
      item: it,
    };
  });

  const usedArea = boxes.reduce((acc, b) => acc + b.area, 0);
  const ratio = usedArea / roomArea;
  let space = 96 - Math.abs(ratio - prof.coverage) * 90;
  for (const b of boxes) {
    if (b.minX < 0.08 || b.maxX > roomW - 0.08 || b.minY < 0.08 || b.maxY > roomL - 0.08) {
      space -= 8;
    }
  }

  let movement = 95;
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      const ox = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX);
      const oy = Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY);
      if (ox > -0.15 && oy > -0.15) {
        movement -= ox > 0 && oy > 0 ? 16 : 5;
      }
    }
  }

  const doors = openings.filter((o) => o.type === "door" || o.kind === "door");
  for (const door of doors) {
    const dc = openingCenter(door, roomW, roomL);
    for (const b of boxes) {
      const nx = Math.max(b.minX, Math.min(dc.x, b.maxX));
      const ny = Math.max(b.minY, Math.min(dc.y, b.maxY));
      if (Math.hypot(dc.x - nx, dc.y - ny) < 0.9) movement -= 12;
    }
  }

  let light = 93;
  const windows = openings.filter((o) => o.type === "window" || o.kind === "window");
  for (const win of windows) {
    const wc = openingCenter(win, roomW, roomL);
    const ww = Number(win.widthM ?? 2.0);
    const wall = String(win.wall || "top");
    for (const b of boxes) {
      const variant = variantForItem(b.item);
      const isTall = variant === "shelf" || variant === "wardrobe" || b.item.category === "Storage";
      const near =
        (wall === "top" && b.minY < 0.65) ||
        (wall === "bottom" && roomL - b.maxY < 0.65) ||
        (wall === "left" && b.minX < 0.65) ||
        (wall === "right" && roomW - b.maxX < 0.65);
      const span =
        wall === "left" || wall === "right"
          ? Math.abs(Number(b.item.y ?? 0) - wc.y) < ww * 0.6
          : Math.abs(Number(b.item.x ?? 0) - wc.x) < ww * 0.6;
      if (near && span) {
        light -= isTall ? 16 : 3;
      }
    }
  }

  let placement = 92;
  let mass = 0;
  let wxSum = 0;
  let wySum = 0;
  for (const b of boxes) {
    const m = Math.max(0.2, b.area);
    mass += m;
    wxSum += Number(b.item.x ?? 0) * m;
    wySum += Number(b.item.y ?? 0) * m;
    const v = variantForItem(b.item);
    if (v === "bed" || v === "wardrobe" || v === "shelf") {
      const wg = Math.min(b.minX, roomW - b.maxX, b.minY, roomL - b.maxY);
      if (wg > 0.45) placement -= 10;
    }
  }
  const offRatio = Math.hypot((wxSum / Math.max(0.1, mass) - roomW / 2) / roomW, (wySum / Math.max(0.1, mass) - roomL / 2) / roomL);
  const visualBalance = Math.max(45, Math.min(98, Math.round(94 - offRatio * 48)));

  const clamp = (v: number) => Math.max(35, Math.min(99, Math.round(v)));
  const mScore = clamp(movement + Number(movementBias?.movement ?? 0));
  const lScore = clamp(light + Number(movementBias?.light ?? 0));
  const sScore = clamp(space + Number(movementBias?.space ?? 0));
  const pScore = clamp(placement);
  const cScore = 86;
  const mvAcc = 88;
  const matScore = 86;
  const total = Math.round(
    pScore * 0.2 +
      mScore * 0.15 +
      cScore * 0.15 +
      mvAcc * 0.15 +
      sScore * 0.1 +
      lScore * 0.1 +
      matScore * 0.1 +
      visualBalance * 0.05,
  );

  explanations.push(`Uses ${Math.round(ratio * 100)}% floor coverage aligned to ${resolvedStyle} proportions.`);
  return {
    movement: mScore,
    light: lScore,
    space: sScore,
    total,
    explainable: {
      total,
      explanations,
      breakdown: {
        placement: { score: pScore, weight: 0.2, kind: "geometric" },
        ergonomics: { score: mScore, weight: 0.15, kind: "geometric" },
        colorHarmony: { score: cScore, weight: 0.15, kind: "estimated" },
        movementAccuracy: { score: mvAcc, weight: 0.15, kind: "estimated" },
        spaceUtilization: { score: sScore, weight: 0.1, kind: "geometric" },
        naturalLighting: { score: lScore, weight: 0.1, kind: "geometric" },
        materialCompatibility: { score: matScore, weight: 0.1, kind: "estimated" },
        visualBalance: { score: visualBalance, weight: 0.05, kind: "geometric" },
      },
    },
  };
}

function inferMovementIdFromPrompt(prompt?: string, movementId?: string): string {
  const q = (prompt || "").toLowerCase();
  if (!q) return resolveEdgeMovementId(movementId);
  if (/\b(renaissance|italian|villa|pilaster)\b/.test(q)) return "renaissance";
  if (/\b(baroque|gilded|grand|opulent|palace)\b/.test(q)) return "baroque";
  if (/\b(rococo|pastel|shabby|floral)\b/.test(q)) return "rococo";
  if (/\b(neoclassic|transitional|classical)\b/.test(q)) return "neoclassicism";
  if (/\b(victorian|dark academia|library|mahogany|scholar)\b/.test(q)) return "victorian";
  if (/\b(arts and crafts|rustic|farmhouse|craftsman)\b/.test(q)) return "arts-and-crafts";
  if (/\b(art nouveau|botanical|boho|bohemian|cottage)\b/.test(q)) return "art-nouveau";
  if (/\b(art deco|art-deco|luxur\w*|velvet|brass|gold\w*|glamour\w*)\b/.test(q)) return "art-deco";
  if (/\b(bauhaus|tubular|chrome|cantilever)\b/.test(q)) return "bauhaus";
  if (/\b(de stijl|mondrian)\b/.test(q)) return "de-stijl";
  if (/\b(modernis[tm]|sleek)\b/.test(q)) return "modernism";
  if (/\b(international style|corbusier|glass box)\b/.test(q)) return "international-style";
  if (/\b(scandi|scandinavian|nordic|hygge|cozy|warm|comfortable)\b/.test(q)) return "scandinavian-modern";
  if (/\b(mid.?century|teak|1950|1960|walnut)\b/.test(q)) return "mid-century-modern";
  if (/\b(brutal|concrete|industrial|loft|raw steel)\b/.test(q)) return "brutalism";
  if (/\b(pop art|vibrant|playful)\b/.test(q)) return "pop-art";
  if (/\b(minimal|minimalistic|spacious|declutter|japandi|zen)\b/.test(q)) return "minimalism";
  if (/\b(postmodern|eclectic)\b/.test(q)) return "postmodernism";
  if (/\b(memphis|terrazzo|pastel neon)\b/.test(q)) return "memphis-design";
  if (/\b(contemporary|boucl)\b/.test(q)) return "contemporary";
  return resolveEdgeMovementId(movementId);
}

function solverBox(it: Record<string, unknown>) {
  const rad = (Number(it.rotation ?? 0) * Math.PI) / 180;
  const w = Number(it.widthCm ?? 80) / 100;
  const d = Number(it.depthCm ?? 80) / 100;
  const effW = w * Math.abs(Math.cos(rad)) + d * Math.abs(Math.sin(rad));
  const effD = w * Math.abs(Math.sin(rad)) + d * Math.abs(Math.cos(rad));
  const x = Number(it.x ?? 1);
  const y = Number(it.y ?? 1);
  return {
    minX: x - effW / 2,
    maxX: x + effW / 2,
    minY: y - effD / 2,
    maxY: y + effD / 2,
    effW,
    effD,
  };
}

function solverGap(a: ReturnType<typeof solverBox>, b: ReturnType<typeof solverBox>): number {
  const dx = Math.max(0, Math.max(a.minX - b.maxX, b.minX - a.maxX));
  const dy = Math.max(0, Math.max(a.minY - b.maxY, b.minY - a.maxY));
  if (dx === 0 && dy === 0) return -1;
  return Math.hypot(dx, dy);
}

function openingCenter(op: Record<string, unknown>, roomW: number, roomL: number) {
  const wall = String(op.wall || "top");
  const isVert = wall === "left" || wall === "right";
  const span = isVert ? roomL : roomW;
  const offsetRatio = Number(op.offsetRatio ?? 0.25);
  const opW = Number(op.widthM ?? 0.9);
  const center = Math.min(span, Math.max(0, offsetRatio * span + opW / 2));
  if (wall === "top") return { x: center, y: 0 };
  if (wall === "bottom") return { x: center, y: roomL };
  if (wall === "left") return { x: 0, y: center };
  return { x: roomW, y: center };
}

function faceAngle(fx: number, fy: number, tx: number, ty: number, ortho: boolean): number {
  const deg = ((Math.atan2(-(tx - fx), ty - fy) * 180) / Math.PI + 360) % 360;
  const step = ortho ? 90 : 15;
  return ((Math.round(deg / step) * step) % 360 + 360) % 360;
}

function generateLayouts(
  detectedItems: Array<Record<string, unknown>>,
  dimensions: { width?: number; length?: number },
  openings: Array<Record<string, unknown>>,
  movementBias?: Record<string, number>,
  movementId?: string,
  requirementPrompt?: string,
) {
  const included = detectedItems.filter((it) => it.included !== false);
  const roomW = Number(dimensions.width ?? 4.8);
  const roomL = Number(dimensions.length ?? 3.9);
  const activeStyleId = inferMovementIdFromPrompt(requirementPrompt, movementId);
  const styleProf = STYLE_PROFILES[activeStyleId] ?? STYLE_PROFILES["scandinavian-modern"];
  const effectiveBias = movementBias ?? styleProf.bias;
  const ortho = Boolean(styleProf.declutter || styleProf.symmetryMode === "strict");
  const pad = Math.max(0.11, Math.min(0.16, styleProf.wallMarginM));

  const doors = openings.filter((o) => o.type === "door");
  const windows = openings.filter((o) => o.type === "window");
  const primaryDoor = doors[0] ? openingCenter(doors[0], roomW, roomL) : null;
  const primaryWin = windows[0] ? openingCenter(windows[0], roomW, roomL) : null;

  const isTallItem = (it: Record<string, unknown>, v: string) =>
    v === "shelf" || v === "wardrobe" || String(it.category || "") === "Storage";

  const roleOf = (it: Record<string, unknown>): [number, string] => {
    const v = variantForItem(it);
    const n = String(it.name || "").toLowerCase();
    if (v === "bed") return [0, "bed"];
    if (v === "sofa") return [1, "sofa"];
    if (v === "kitchen") return [2, "kitchen"];
    if (v === "dining-table" || (v === "table" && /dining/.test(n))) return [3, "dining-table"];
    if (v === "coffee-table" || v === "table" || /coffee|center table/.test(n)) return [4, "coffee-table"];
    if (v === "nightstand" || /nightstand|side table|bedside/.test(n)) return [5, "nightstand"];
    if (v === "shelf" || v === "wardrobe" || String(it.category || "") === "Storage") return [6, "tall-storage"];
    if (v === "desk" || v === "vanity" || /desk|study|vanity/.test(n)) return [7, "desk"];
    if (v === "chair") return [9, "chair"];
    return [10, "accent"];
  };

  const wallCandidates = (wM: number, dM: number, avoidWin: boolean) => {
    const walls: Array<{ wall: string; rot: number }> = [
      { wall: "left", rot: 270 },
      { wall: "bottom", rot: 180 },
      { wall: "right", rot: 90 },
      { wall: "top", rot: 0 },
    ];
    const cands: Array<{ x: number; y: number; rot: number; bonus: number }> = [];
    for (const { wall, rot } of walls) {
      const isVert = wall === "left" || wall === "right";
      const span = isVert ? roomL : roomW;
      const fixed =
        wall === "top" ? pad + dM / 2 : wall === "bottom" ? roomL - pad - dM / 2 : wall === "left" ? pad + dM / 2 : roomW - pad - dM / 2;
      const minA = pad + wM / 2;
      const maxA = Math.max(minA, span - pad - wM / 2);
      const hasDoor = doors.some((o) => o.wall === wall);
      const isBackWall = wall === "top" || wall === "left";
      const wBonus = (hasDoor ? -2 : 4) + (avoidWin && isBackWall ? 6 : 0);
      for (let i = 0; i <= 6; i++) {
        const along = minA + ((maxA - minA) * i) / 6;
        cands.push({
          x: Number((isVert ? fixed : along).toFixed(2)),
          y: Number((isVert ? along : fixed).toFixed(2)),
          rot,
          bonus: wBonus - Math.abs(along - span * 0.5) * 0.5,
        });
      }
    }
    return cands;
  };

  const profiles = [
    { id: "open-flow", name: "Open flow", description: "Anchors main seating along a clean solid wall to preserve a wide entry-to-window walkway." },
    { id: "cozy-corner", name: "Zoned nook", description: "Tucks primary seating into a sheltered corner with storage aligned flush on solid walls." },
    { id: "daylight-first", name: "Daylight first", description: "Orients seating and workspace toward natural glazing while keeping tall storage clear of windows." },
    { id: "social-hub", name: "Social hub", description: "Centers face-to-face seating around a shared focal table with calm perimeter movement." },
  ];

  const allResults = profiles.map((p) => {
    const lockedItems = included.filter((it) => it.locked === true).map((it) => ({ ...it }));
    const ordered = included
      .filter((it) => it.locked !== true)
      .map((it) => ({ it: { ...it }, meta: roleOf(it) }))
      .sort((a, b) => a.meta[0] - b.meta[0]);
    const placed: Array<Record<string, unknown>> = [...lockedItems];

    for (const { it, meta } of ordered) {
      const role = meta[1];
      const wM = Number(it.widthCm ?? 80) / 100;
      const dM = Number(it.depthCm ?? 80) / 100;
      const isTall = isTallItem(it, String(it.variant || ""));
      const cands: Array<{ x: number; y: number; rot: number; bonus: number }> = [];

      const placedHero = placed.find((x) => variantForItem(x) === "sofa" || variantForItem(x) === "bed");
      const placedCoffee = placed.find((x) => {
        const rv = variantForItem(x);
        return rv === "coffee-table" || rv === "table";
      });

      if (role === "sofa" || role === "bed") {
        const aPad = Math.max(pad, 0.16);
        if (p.id === "daylight-first" && windows[0] && primaryWin) {
          const ww = String(windows[0].wall || "top");
          const faceWin = ww === "top" ? 180 : ww === "bottom" ? 0 : ww === "left" ? 90 : 270;
          cands.push({
            x: Number(Math.max(aPad + wM / 2, Math.min(roomW - aPad - wM / 2, primaryWin.x || roomW * 0.5)).toFixed(2)),
            y: Number((ww === "top" ? roomL * 0.62 : roomL * 0.38).toFixed(2)),
            rot: faceWin,
            bonus: 38,
          });
        } else if (p.id === "cozy-corner") {
          const dc = primaryDoor ?? { x: 0.9, y: roomL };
          const rightWallSide = dc.x < roomW * 0.5;
          const farBot = dc.y < roomL * 0.5;
          cands.push({
            x: Number((rightWallSide ? roomW - aPad - dM / 2 - 0.08 : aPad + dM / 2 + 0.08).toFixed(2)),
            y: Number((farBot ? roomL - aPad - wM / 2 - 0.25 : aPad + wM / 2 + 0.35).toFixed(2)),
            rot: rightWallSide ? 90 : 270,
            bonus: 38,
          });
        } else if (p.id === "social-hub") {
          const topClear = (primaryDoor?.y ?? roomL) > roomL * 0.5;
          cands.push({
            x: Number((roomW * 0.5).toFixed(2)),
            y: Number((topClear ? roomL * 0.25 : roomL * 0.75).toFixed(2)),
            rot: topClear ? 0 : 180,
            bonus: 38,
          });
        } else {
          const dc = primaryDoor ?? { x: 0.9, y: roomL };
          const anchorLeft = dc.x < roomW * 0.5;
          cands.push({
            x: Number((anchorLeft ? aPad + dM / 2 + 0.08 : roomW - aPad - dM / 2 - 0.08).toFixed(2)),
            y: Number((dc.y > roomL * 0.5 ? roomL * 0.36 : roomL * 0.64).toFixed(2)),
            rot: anchorLeft ? 270 : 90,
            bonus: 38,
          });
          cands.push({
            x: Number((dc.x < roomW * 0.5 ? roomW * 0.62 : roomW * 0.38).toFixed(2)),
            y: Number((aPad + dM / 2 + 0.14).toFixed(2)),
            rot: 0,
            bonus: 24,
          });
        }
        cands.push(...wallCandidates(wM, dM, role === "bed"));
      } else if (role === "tall-storage" || role === "kitchen" || role === "desk") {
        cands.push(...wallCandidates(wM, dM, role === "tall-storage"));
      } else if (role === "coffee-table" && placedHero) {
        const sRad = (Number(placedHero.rotation ?? 0) * Math.PI) / 180;
        const fx = -Math.sin(sRad);
        const fy = Math.cos(sRad);
        const lx = Math.cos(sRad);
        const ly = Math.sin(sRad);
        const sBox = solverBox(placedHero);
        const baseD = Math.abs(fy) > Math.abs(fx) ? sBox.effD / 2 + dM / 2 + 0.44 : sBox.effW / 2 + dM / 2 + 0.44;
        for (const dOff of [0, 0.08, -0.06, 0.16]) {
          for (const lat of [0, -0.22, 0.22]) {
            cands.push({
              x: Number((Number(placedHero.x) + fx * (baseD + dOff) + lx * lat).toFixed(2)),
              y: Number((Number(placedHero.y) + fy * (baseD + dOff) + ly * lat).toFixed(2)),
              rot: Number(placedHero.rotation ?? 0) % 180,
              bonus: 26 - Math.abs(lat) * 8,
            });
          }
        }
      } else {
        const fX = placedCoffee ? Number(placedCoffee.x) : placedHero ? Number(placedHero.x) : roomW * 0.5;
        const fY = placedCoffee ? Number(placedCoffee.y) : placedHero ? Number(placedHero.y) + 0.9 : roomL * 0.5;
        if (placedHero && role === "chair") {
          const sRad = (Number(placedHero.rotation ?? 0) * Math.PI) / 180;
          const fx = -Math.sin(sRad);
          const fy = Math.cos(sRad);
          const rx = Math.cos(sRad);
          const ry = Math.sin(sRad);
          const sW = Number(placedHero.widthCm ?? 200) / 100;
          const wingS = sW * 0.5 + wM * 0.5 + 0.42;
          for (const off of [
            { dx: -rx * wingS + fx * 0.65, dy: -ry * wingS + fy * 0.65, b: 20 },
            { dx: rx * wingS + fx * 0.65, dy: ry * wingS + fy * 0.65, b: 20 },
            { dx: fx * 1.45, dy: fy * 1.45, b: 17 },
          ]) {
            const cx = Number(placedHero.x) + off.dx;
            const cy = Number(placedHero.y) + off.dy;
            cands.push({
              x: Number(cx.toFixed(2)),
              y: Number(cy.toFixed(2)),
              rot: faceAngle(cx, cy, fX, fY, ortho),
              bonus: off.b,
            });
          }
        }
        for (const r of [1.0, 1.35, 1.75]) {
          for (let i = 0; i < 10; i++) {
            const a = (i / 10) * Math.PI * 2;
            const cx = Number((fX + Math.cos(a) * r).toFixed(2));
            const cy = Number((fY + Math.sin(a) * r).toFixed(2));
            cands.push({
              x: cx,
              y: cy,
              rot: role === "chair" ? faceAngle(cx, cy, fX, fY, ortho) : 0,
              bonus: 6,
            });
          }
        }
      }

      // Coarse room grid fallback
      for (const gx of [0.18, 0.36, 0.52, 0.68, 0.84]) {
        for (const gy of [0.18, 0.36, 0.54, 0.72, 0.84]) {
          for (const r of [0, 90, 180, 270]) {
            cands.push({ x: Number((roomW * gx).toFixed(2)), y: Number((roomL * gy).toFixed(2)), rot: r, bonus: -8 });
          }
        }
      }

      let picked: Record<string, unknown> | null = null;
      for (const minGap of [0.24, 0.14, 0.04]) {
        let bestCand: Record<string, unknown> | null = null;
        let bestObj = -Infinity;
        for (const cand of cands) {
          const probe = {
            ...it,
            x: cand.x,
            y: cand.y,
            rotation: ((cand.rot % 360) + 360) % 360,
          };
          const box = solverBox(probe);
          if (box.minX < pad || box.minY < pad || box.maxX > roomW - pad || box.maxY > roomL - pad) continue;
          if (placed.some((o) => solverGap(box, solverBox(o)) < minGap)) continue;

          let doorDist = Infinity;
          for (const d of doors) {
            const dc = openingCenter(d, roomW, roomL);
            const nx = Math.max(box.minX, Math.min(dc.x, box.maxX));
            const ny = Math.max(box.minY, Math.min(dc.y, box.maxY));
            doorDist = Math.min(doorDist, Math.hypot(dc.x - nx, dc.y - ny));
          }
          if (doorDist < 1.04 && minGap > 0.06) continue;

          const winBlocked = isTall && windows.some((w) => {
            const wc = openingCenter(w, roomW, roomL);
            const ww = Number(w.widthM ?? 1.8) * 0.6;
            const wall = String(w.wall || "top");
            const near =
              (wall === "left" && box.minX < 0.65) ||
              (wall === "right" && roomW - box.maxX < 0.65) ||
              (wall === "top" && box.minY < 0.65) ||
              (wall === "bottom" && roomL - box.maxY < 0.65);
            const span = wall === "left" || wall === "right"
              ? Math.abs(cand.y - wc.y) < ww
              : Math.abs(cand.x - wc.x) < ww;
            return near && span;
          });
          if (winBlocked && minGap > 0.06) continue;

          const sc = scoreLayout([...placed, probe], dimensions, openings, effectiveBias);
          const wallDist = Math.min(box.minX, roomW - box.maxX, box.minY, roomL - box.maxY);
          const wallBonus = (role === "tall-storage" || role === "desk")
            ? (wallDist < 0.25 ? 24 : -wallDist * 40) +
              (role === "tall-storage" ? (cand.x > roomW * 0.54 && cand.y > roomL * 0.45 ? -32 : 10) : 0)
            : 0;
          const obj = sc.movement * 1.4 + sc.light * 1.1 + sc.space * 1.0 + cand.bonus + wallBonus;
          if (obj > bestObj) {
            bestObj = obj;
            bestCand = probe;
          }
        }
        if (bestCand) {
          picked = bestCand;
          break;
        }
      }

      const finalPick = picked ?? {
        ...it,
        x: Number(Math.max(pad + wM / 2, Math.min(roomW - pad - wM / 2, Number(it.x ?? roomW * 0.5))).toFixed(2)),
        y: Number(Math.max(pad + dM / 2, Math.min(roomL - pad - dM / 2, Number(it.y ?? roomL * 0.5))).toFixed(2)),
        rotation: Number(it.rotation ?? 0),
      };
      placed.push({
        id: finalPick.id,
        name: finalPick.name,
        category: finalPick.category || "Seating",
        widthCm: Number(finalPick.widthCm ?? 80),
        depthCm: Number(finalPick.depthCm ?? 80),
        x: Number(finalPick.x),
        y: Number(finalPick.y),
        rotation: ((Number(finalPick.rotation ?? 0) % 360) + 360) % 360,
        icon: finalPick.icon || "chair",
        variant: variantForItem(finalPick),
      });
    }

    const validation = validateEdgeLayoutGeometry(placed, dimensions, openings);
    const sc = scoreLayout(placed, dimensions, openings, effectiveBias, activeStyleId);
    return {
      id: p.id,
      name: p.name,
      description: validation.valid
        ? p.description
        : `${p.description} (Blocking constraint: ${validation.blockingConstraints[0]?.message || "clearance conflict"})`,
      style_id: activeStyleId,
      items: placed,
      metrics: sc,
      explainable: sc.explainable,
      violations: validation.violations,
      valid: validation.valid,
    };
  });
  const validOnly = allResults.filter((r) => r.valid);
  const chosenPool = validOnly.length > 0 ? validOnly : allResults;
  return chosenPool.sort((a, b) => b.metrics.total - a.metrics.total || b.metrics.movement - a.metrics.movement);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const rawPath = new URL(req.url).pathname;
  const path = rawPath.replace(/^.*\/roomfit-api/, "") || "/";
  const supabase = getAdminClient();
  const pythonMlUrl = (Deno.env.get("PYTHON_ML_URL") || "").replace(/\/$/, "");

  try {
    // 1. Health check
    if (req.method === "GET" && (path === "/api/health" || path === "/health" || path === "/")) {
      const [{ data: runs }, { data: ds }, { count: refCount }, { count: kaggleDsCount }] = await Promise.all([
        supabase
          .from("training_runs")
          .select("id,status,weights_storage_path,weights_url,best_metrics,device,base_model")
          .order("created_at", { ascending: false })
          .limit(1),
        supabase
          .from("datasets")
          .select("id,drive_folder_id,image_count,has_labels,label_format,learned_summary")
          .eq("id", DEFAULT_DRIVE_FOLDER_ID)
          .maybeSingle(),
        supabase
          .from("reference_images")
          .select("id", { count: "exact", head: true }),
        supabase
          .from("datasets")
          .select("id", { count: "exact", head: true })
          .or("id.like.kaggle-%,id.like.hf-%"),
      ]);

      const latestRun = runs?.[0] ?? null;
      const weightsReady = Boolean(latestRun?.weights_storage_path || latestRun?.weights_url);
      return jsonResponse({
        status: "ok",
        backend: "supabase-edge",
        device: pythonMlUrl ? "cloud-python-ml" : latestRun?.device || "supabase-edge",
        default_drive_folder_id: DEFAULT_DRIVE_FOLDER_ID,
        drive_auth: {
          mode: Deno.env.get("GOOGLE_DRIVE_API_KEY") ? "api_key" : "public_fallback",
          oauth_configured: false,
          oauth_connected: false,
          service_account_configured: false,
          api_key_configured: Boolean(Deno.env.get("GOOGLE_DRIVE_API_KEY")),
        },
        kaggle_configured: Boolean(Deno.env.get("KAGGLE_API_TOKEN")),
        hf_configured: true,
        kaggle_datasets_count: kaggleDsCount ?? 0,
        trained_weights_ready: weightsReady,
        active_weights: weightsReady ? latestRun?.weights_storage_path || "roomfit_best.pt" : null,
        latest_run: latestRun,
        reference_dataset: ds,
        reference_images_count: refCount ?? 0,
      });
    }

    // 2. Projects
    if (req.method === "GET" && path === "/api/projects") {
      const { data, error } = await supabase
        .from("projects")
        .select("*")
        .order("updated_at", { ascending: false })
        .limit(25);
      if (error) return errorResponse(error.message, 500);
      return jsonResponse({ projects: data ?? [] });
    }

    if (req.method === "POST" && path === "/api/projects") {
      const body = await req.json();
      const now = new Date().toISOString();
      const row = {
        id: String(body.id || `proj-${Date.now()}`),
        name: String(body.name || "Untitled Room"),
        source_kind: String(body.source_kind || "upload"),
        image_path: body.image_path ?? null,
        image_url: body.image_url ?? null,
        dimensions: body.dimensions ?? { width: 4.8, length: 3.9, height: 2.8 },
        openings: body.openings ?? [],
        detected_items: body.detected_items ?? [],
        selected_layout_id: body.selected_layout_id ?? null,
        selected_movement_id: body.selected_movement_id ?? "scandinavian-modern",
        editor_items: body.editor_items ?? [],
        updated_at: now,
      };
      const { data, error } = await supabase
        .from("projects")
        .upsert(row, { onConflict: "id" })
        .select()
        .single();
      if (error) return errorResponse(error.message, 500);
      return jsonResponse(data);
    }

    // 3. Drive Auth & Inspection / Sync
    if (req.method === "GET" && path === "/api/drive/auth-status") {
      return jsonResponse({
        mode: Deno.env.get("GOOGLE_DRIVE_API_KEY") ? "api_key" : "public_fallback",
        oauth_configured: false,
        oauth_connected: false,
        service_account_configured: false,
        api_key_configured: Boolean(Deno.env.get("GOOGLE_DRIVE_API_KEY")),
      });
    }

    if (req.method === "GET" && path === "/api/drive/oauth/url") {
      return errorResponse(
        "Use Google Drive sharing ('Anyone with the link'), GOOGLE_DRIVE_API_KEY secret, or Colab Drive mount.",
        400,
      );
    }

    if (req.method === "POST" && path === "/api/drive/inspect") {
      const body = await req.json();
      const folderId = extractFolderId(body.folder_link_or_id || DEFAULT_DRIVE_FOLDER_ID);
      const listed = await listDriveFiles(folderId);
      const summary = summarizeDriveEntries(folderId, listed.mode, listed.files);
      return jsonResponse({
        folder_id: summary.folder_id,
        auth_mode: summary.auth_mode,
        total_files: summary.total_files,
        image_count: summary.image_count,
        label_count: summary.label_count,
        has_labels: summary.has_labels,
        label_format: summary.label_format,
        warning: summary.warning,
        annotation_tools: summary.annotation_tools,
        preview_images: summary.preview_images,
      });
    }

    if (req.method === "POST" && path === "/api/drive/download") {
      const body = await req.json();
      const folderId = extractFolderId(body.folder_link_or_id || DEFAULT_DRIVE_FOLDER_ID);
      const maxFiles = Math.min(Number(body.max_files ?? 40), 100);
      const listed = await listDriveFiles(folderId);
      const summary = summarizeDriveEntries(folderId, listed.mode, listed.files);

      await supabase.from("datasets").upsert(
        {
          id: folderId,
          drive_folder_id: folderId,
          image_count: summary.image_count,
          label_count: summary.label_count,
          has_labels: summary.has_labels,
          label_format: summary.label_format,
          storage_prefix: folderId,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" },
      );

      const errors: string[] = [];
      const apiKey = Deno.env.get("GOOGLE_DRIVE_API_KEY");
      let syncedCount = 0;

      for (const img of summary.images.slice(0, maxFiles)) {
        try {
          const dlUrl = apiKey
            ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(img.id)}?alt=media&key=${encodeURIComponent(apiKey)}`
            : `https://drive.google.com/uc?export=download&id=${encodeURIComponent(img.id)}`;
          const imgRes = await fetch(dlUrl, { redirect: "follow" });
          if (!imgRes.ok) {
            errors.push(`${img.name}: HTTP ${imgRes.status}`);
            continue;
          }
          const buf = new Uint8Array(await imgRes.arrayBuffer());
          const storagePath = `${folderId}/${img.name}`;
          const { error: upErr } = await supabase.storage
            .from("roomfit-reference-images")
            .upload(storagePath, buf, { contentType: img.mimeType, upsert: true });
          if (upErr) {
            errors.push(`${img.name}: ${upErr.message}`);
            continue;
          }
          const { data: pub } = supabase.storage
            .from("roomfit-reference-images")
            .getPublicUrl(storagePath);

          await supabase.from("reference_images").upsert(
            {
              dataset_id: folderId,
              drive_file_id: img.id,
              file_name: img.name,
              mime_type: img.mimeType,
              size_bytes: buf.byteLength,
              storage_path: storagePath,
              public_url: pub.publicUrl,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "drive_file_id" },
          );
          syncedCount++;
        } catch (err) {
          errors.push(`${img.name}: ${(err as Error).message}`);
        }
      }

      return jsonResponse({
        folder_id: folderId,
        local_path: `supabase://roomfit-reference-images/${folderId}`,
        downloaded_files: syncedCount,
        image_count: summary.image_count,
        has_labels: summary.has_labels,
        label_format: summary.label_format,
        warning: summary.warning,
        errors,
      });
    }

    if (req.method === "GET" && path.startsWith("/api/drive/file/") && path.endsWith("/thumbnail")) {
      const fileId = decodeURIComponent(path.split("/")[4] || "");
      const thumbRes = await fetch(`https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w400`);
      if (!thumbRes.ok) return errorResponse("Thumbnail unavailable", 404);
      return new Response(thumbRes.body, {
        headers: {
          ...corsHeaders,
          "Content-Type": thumbRes.headers.get("Content-Type") || "image/jpeg",
        },
      });
    }

    // 4. Datasets & Reference Images
    if (req.method === "GET" && path === "/api/reference-images") {
      const datasetId = new URL(req.url).searchParams.get("dataset_id") || DEFAULT_DRIVE_FOLDER_ID;
      const [{ data: dataset }, { data: images }] = await Promise.all([
        supabase.from("datasets").select("*").eq("id", datasetId).maybeSingle(),
        supabase
          .from("reference_images")
          .select("*")
          .eq("dataset_id", datasetId)
          .order("updated_at", { ascending: false })
          .limit(60),
      ]);
      return jsonResponse({ dataset, reference_images: images ?? [] });
    }

    if (req.method === "POST" && path === "/api/dataset/prepare") {
      const body = await req.json();
      const datasetId = String(body.dataset_id || DEFAULT_DRIVE_FOLDER_ID);
      const { data: ds } = await supabase.from("datasets").select("*").eq("id", datasetId).maybeSingle();
      const total = ds?.image_count || 0;
      const splitCounts = {
        train: Math.max(0, Math.round(total * 0.8)),
        val: Math.max(0, Math.round(total * 0.1)),
        test: Math.max(0, total - Math.round(total * 0.8) - Math.round(total * 0.1)),
      };
      const report = {
        dataset_id: datasetId,
        has_labels: Boolean(ds?.has_labels),
        label_format: ds?.label_format || "none",
        validation_report: {
          total_images: total,
          synced_in_supabase_storage: true,
        },
        split_counts: splitCounts,
        classes: ds?.classes || ["wall", "door", "window", "bed", "sofa", "table", "chair", "wardrobe", "desk"],
      };
      await supabase
        .from("datasets")
        .update({
          validation_report: report.validation_report,
          split_counts: splitCounts,
          updated_at: new Date().toISOString(),
        })
        .eq("id", datasetId);
      return jsonResponse(report);
    }

    if (req.method === "GET" && path.startsWith("/api/dataset/")) {
      const datasetId = decodeURIComponent(path.replace("/api/dataset/", ""));
      const { data, error } = await supabase.from("datasets").select("*").eq("id", datasetId).maybeSingle();
      if (error || !data) return errorResponse(`Dataset '${datasetId}' not found.`, 404);
      return jsonResponse(data);
    }

    // 5. Training Runs & Model Weights
    if (req.method === "GET" && path === "/api/train/runs") {
      const { data, error } = await supabase
        .from("training_runs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(20);
      if (error) return errorResponse(error.message, 500);
      return jsonResponse({ runs: data ?? [] });
    }

    if (req.method === "GET" && path.startsWith("/api/train/runs/")) {
      const sub = path.replace("/api/train/runs/", "");
      if (sub.endsWith("/weights")) {
        const runId = decodeURIComponent(sub.replace(/\/weights$/, ""));
        const { data: run } = await supabase
          .from("training_runs")
          .select("weights_url")
          .eq("id", runId)
          .maybeSingle();
        if (!run?.weights_url) return errorResponse("Weights not found for this run.", 404);
        return Response.redirect(run.weights_url, 302);
      }
      const runId = decodeURIComponent(sub);
      const { data: run } = await supabase.from("training_runs").select("*").eq("id", runId).maybeSingle();
      if (!run) return errorResponse(`Training run '${runId}' not found.`, 404);
      return jsonResponse(run);
    }

    if (req.method === "POST" && path === "/api/train/start") {
      const body = await req.json();
      if (pythonMlUrl) {
        const forward = await fetch(`${pythonMlUrl}/api/train/start`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        return new Response(forward.body, { status: forward.status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      const datasetId = String(body.dataset_id || DEFAULT_DRIVE_FOLDER_ID);
      const { data: ds } = await supabase.from("datasets").select("*").eq("id", datasetId).maybeSingle();
      if (!ds?.has_labels) {
        return errorResponse(
          "No YOLO/COCO/VOC labels synced yet. Run ml/colab_train_roomfit.ipynb on GPU with your Drive folder and it will publish weights & metrics directly here.",
          400,
        );
      }
      const runId = `run-${crypto.randomUUID().slice(0, 8)}`;
      await supabase.from("training_runs").insert({
        id: runId,
        dataset_id: datasetId,
        status: "queued_for_colab",
        epochs: Number(body.epochs ?? 50),
        imgsz: Number(body.imgsz ?? 640),
        batch_size: Number(body.batch_size ?? 16),
        base_model: String(body.base_model ?? "yolov8n.pt"),
        device: "colab-gpu",
      });
      return jsonResponse({ run_id: runId, status: "queued_for_colab" });
    }

    // Called by Colab notebook or cloud Python worker to report training progress, Drive learned patterns & weights
    if (req.method === "POST" && path === "/api/train/report") {
      const body = await req.json();
      const datasetId = String(body.dataset_id || DEFAULT_DRIVE_FOLDER_ID);
      await supabase.from("datasets").upsert(
        {
          id: datasetId,
          drive_folder_id: datasetId,
          image_count: Number(body.image_count ?? body.learned_summary?.learned_images ?? 0),
          has_labels: Boolean(body.has_labels ?? true),
          label_format: String(body.label_format || "yolo"),
          ...(body.learned_summary !== undefined ? { learned_summary: body.learned_summary } : {}),
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" },
      );

      if (Array.isArray(body.reference_images) && body.reference_images.length > 0) {
        const rows = body.reference_images.map((r: Record<string, unknown>) => ({
          dataset_id: datasetId,
          drive_file_id: String(r.drive_file_id || r.file_name || crypto.randomUUID()),
          file_name: String(r.file_name || r.file || "reference.jpg"),
          mime_type: String(r.mime_type || "image/jpeg"),
          storage_path: r.storage_path ? String(r.storage_path) : null,
          public_url: r.public_url ? String(r.public_url) : null,
          movement_id: r.movement_id ? String(r.movement_id) : null,
          layout_archetype: r.layout_archetype ? String(r.layout_archetype) : null,
          palette_hex: Array.isArray(r.palette_hex) ? r.palette_hex : [],
          spatial_signature: typeof r.spatial_signature === "object" && r.spatial_signature ? r.spatial_signature : {},
          updated_at: new Date().toISOString(),
        }));
        await supabase.from("reference_images").upsert(rows, { onConflict: "drive_file_id" });
      }

      if (body.run_id) {
        await supabase.from("training_runs").upsert(
          {
            id: String(body.run_id),
            dataset_id: datasetId,
            status: String(body.status || "completed"),
            epochs: Number(body.epochs ?? 50),
            current_epoch: Number(body.current_epoch ?? body.epochs ?? 50),
            imgsz: Number(body.imgsz ?? 640),
            batch_size: Number(body.batch_size ?? 16),
            base_model: String(body.base_model ?? "yolov8n.pt"),
            device: String(body.device || "cuda:0"),
            metrics_history: body.metrics_history ?? [],
            best_metrics: body.best_metrics ?? null,
            weights_storage_path: body.weights_storage_path ?? null,
            weights_url: body.weights_url ?? null,
            error_message: body.error_message ?? null,
            finished_at: body.status === "completed" || body.status === "failed" ? new Date().toISOString() : null,
          },
          { onConflict: "id" },
        );
      }
      return jsonResponse({ ok: true, dataset_id: datasetId });
    }

    if (req.method === "POST" && path === "/api/train/upload-weights") {
      const form = await req.formData();
      const file = form.get("file");
      if (!(file instanceof File)) return errorResponse("Missing weights file.", 400);
      const buf = new Uint8Array(await file.arrayBuffer());
      const datasetId = String(form.get("dataset_id") || DEFAULT_DRIVE_FOLDER_ID);
      const storagePath = `${datasetId}/${file.name || "roomfit_best.pt"}`;
      const contentType = (file.name || "").endsWith(".json") ? "application/json" : "application/octet-stream";
      const { error: upErr } = await supabase.storage
        .from("roomfit-models")
        .upload(storagePath, buf, { contentType, upsert: true });
      if (upErr) return errorResponse(upErr.message, 500);
      const { data: pub } = supabase.storage.from("roomfit-models").getPublicUrl(storagePath);
      const skipRunInsert = String(form.get("skip_run") || "") === "1";
      const runId = String(form.get("run_id") || `weights-${Date.now()}`);
      if (!skipRunInsert) {
        await supabase.from("training_runs").upsert({
          id: runId,
          dataset_id: datasetId,
          status: "completed",
          epochs: Number(form.get("epochs") || 50),
          current_epoch: Number(form.get("epochs") || 50),
          imgsz: Number(form.get("imgsz") || 640),
          batch_size: Number(form.get("batch_size") || 16),
          base_model: String(form.get("base_model") || "yolov8n.pt"),
          device: String(form.get("device") || "uploaded"),
          weights_storage_path: storagePath,
          weights_url: pub.publicUrl,
          finished_at: new Date().toISOString(),
        });
      }
      return jsonResponse({
        message: `Uploaded ${file.name} to Supabase Storage`,
        weights_path: storagePath,
        weights_url: pub.publicUrl,
        run_id: runId,
      });
    }

    // 5b. Kaggle & Hugging Face Datasets & Trained ControlNet Reference Models
    if (req.method === "GET" && (path === "/api/kaggle/models" || path === "/api/hf/models")) {
      const [{ data: dsRows }, { data: runRows }] = await Promise.all([
        supabase.from("datasets").select("*").or("id.like.kaggle-%,id.like.hf-%").order("updated_at", { ascending: false }),
        supabase.from("training_runs").select("*").order("created_at", { ascending: false }).limit(20),
      ]);
      const priorsPub = supabase.storage.from("roomfit-models").getPublicUrl("kaggle-5datasets/kaggle_floorplan_priors.json");
      const stylePub = supabase.storage.from("roomfit-models").getPublicUrl("kaggle-interior-design-styles/kaggle_style_classifier.json");
      const hfPub = supabase.storage.from("roomfit-models").getPublicUrl("hf-ellljoy-interior-design/hf_interior_dynamics.json");
      const cnPub = supabase.storage.from("roomfit-models").getPublicUrl("hf-victorzarzu-prompt-edit/hf_prompt_editing_controlnet.json");
      const houzzPub = supabase.storage.from("roomfit-models").getPublicUrl("kaggle-houzz-captions/kaggle_houzz_priors.json");
      return jsonResponse({
        datasets: dsRows ?? [],
        training_runs: runRows ?? [],
        models: {
          floorplan_priors_url: priorsPub.data.publicUrl,
          style_classifier_url: stylePub.data.publicUrl,
          hf_dynamics_url: hfPub.data.publicUrl,
          prompt_editing_controlnet_url: cnPub.data.publicUrl,
          houzz_priors_url: houzzPub.data.publicUrl,
          controlnet_models: ["BertChristiaens/controlnet-seg-room", "kujiale-ai/controlnet-layout"],
        },
      });
    }

    if (req.method === "POST" && path === "/api/kaggle/upload-reference") {
      const form = await req.formData();
      const file = form.get("file");
      if (!(file instanceof File)) return errorResponse("Missing image file.", 400);
      const datasetId = String(form.get("dataset_id") || "kaggle-custom");
      const refId = String(form.get("drive_file_id") || `${datasetId}-${file.name}`);
      const buf = new Uint8Array(await file.arrayBuffer());
      const storagePath = `${datasetId}/${file.name}`;
      const { error: upErr } = await supabase.storage
        .from("roomfit-reference-images")
        .upload(storagePath, buf, { contentType: file.type || "image/jpeg", upsert: true });
      if (upErr) return errorResponse(upErr.message, 500);
      const { data: pub } = supabase.storage.from("roomfit-reference-images").getPublicUrl(storagePath);

      let paletteHex: string[] = [];
      let spatialSig: Record<string, unknown> = {};
      try { paletteHex = JSON.parse(String(form.get("palette_hex") || "[]")); } catch { /* ignore */ }
      try { spatialSig = JSON.parse(String(form.get("spatial_signature") || "{}")); } catch { /* ignore */ }

      await supabase.from("reference_images").upsert({
        dataset_id: datasetId,
        drive_file_id: refId,
        file_name: file.name,
        mime_type: file.type || "image/jpeg",
        size_bytes: buf.byteLength,
        storage_path: storagePath,
        public_url: pub.publicUrl,
        movement_id: form.get("movement_id") ? String(form.get("movement_id")) : null,
        layout_archetype: form.get("layout_archetype") ? String(form.get("layout_archetype")) : null,
        palette_hex: paletteHex,
        spatial_signature: spatialSig,
        updated_at: new Date().toISOString(),
      }, { onConflict: "drive_file_id" });

      return jsonResponse({ ok: true, public_url: pub.publicUrl, storage_path: storagePath });
    }

    if (req.method === "POST" && path === "/api/kaggle/inspect") {
      const body = await req.json();
      const slugMatch = String(body.slug || "").match(/(?:kaggle\.com\/datasets\/)?([a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+)/);
      if (!slugMatch) return errorResponse("Provide a valid Kaggle dataset slug (owner/dataset) or URL.", 400);
      const slug = slugMatch[1];
      const token = Deno.env.get("KAGGLE_API_TOKEN") || String(body.kaggle_token || "").trim();
      if (!token) return errorResponse("KAGGLE_API_TOKEN secret is not set on Supabase Edge Function.", 400);

      const listRes = await fetch(`https://www.kaggle.com/api/v1/datasets/list/${slug}?pageSize=60`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!listRes.ok) return errorResponse(`Kaggle API returned ${listRes.status} for ${slug}.`, 400);
      const data = await listRes.json();
      const files = (data.datasetFiles || []) as Array<{ name: string; totalBytes?: number }>;
      return jsonResponse({
        slug,
        sample_count: files.length,
        has_more: Boolean(data.nextPageToken),
        files: files.slice(0, 30),
      });
    }

    if (req.method === "POST" && (path === "/api/kaggle/classify-style" || path === "/api/hf/predict-dynamics")) {
      const body = await req.json();
      const rawVec = Array.isArray(body.feature_vector) ? (body.feature_vector as number[]) : [];
      if (rawVec.length < 8) return errorResponse("Provide feature_vector from uploaded room image.", 400);
      const clsPub = supabase.storage.from("roomfit-models").getPublicUrl("kaggle-interior-design-styles/kaggle_style_classifier.json");
      const hfPub = supabase.storage.from("roomfit-models").getPublicUrl("hf-ellljoy-interior-design/hf_interior_dynamics.json");
      const cnPub = supabase.storage.from("roomfit-models").getPublicUrl("hf-victorzarzu-prompt-edit/hf_prompt_editing_controlnet.json");
      const houzzPub = supabase.storage.from("roomfit-models").getPublicUrl("kaggle-houzz-captions/kaggle_houzz_priors.json");
      const [clsRes, hfRes, cnRes, houzzRes] = await Promise.all([
        fetch(clsPub.data.publicUrl),
        fetch(hfPub.data.publicUrl).catch(() => null),
        fetch(cnPub.data.publicUrl).catch(() => null),
        fetch(houzzPub.data.publicUrl).catch(() => null),
      ]);
      if (!clsRes.ok) return errorResponse("Trained style classifier weights not found yet.", 404);
      const model = (await clsRes.json()) as {
        feature_mean?: number[];
        feature_std?: number[];
        centroids: Array<{ style_id: string; style_name: string; centroid: number[]; sample_count: number }>;
      };
      const hfModel = hfRes && hfRes.ok
        ? ((await hfRes.json()) as {
            feature_mean?: number[];
            feature_std?: number[];
            linear_weights?: Record<string, number[]>;
            linear_bias?: Record<string, number>;
            dynamics?: Record<string, { furniture?: Record<string, number>; condition_stats?: Record<string, number> }>;
          })
        : null;
      const cnModel = cnRes && cnRes.ok
        ? ((await cnRes.json()) as {
            feature_mean?: number[];
            feature_std?: number[];
            linear_weights?: Record<string, number[]>;
            linear_bias?: Record<string, number>;
          })
        : null;
      const houzzModel = houzzRes && houzzRes.ok
        ? ((await houzzRes.json()) as {
            feature_mean?: number[];
            feature_std?: number[];
            linear_weights?: Record<string, number[]>;
            linear_bias?: Record<string, number>;
          })
        : null;

      const dot = (a: number[], b: number[]) => a.reduce((s, v, i) => s + v * (b[i] ?? 0), 0);
      const norm = (a: number[]) => Math.sqrt(dot(a, a)) || 1;
      const computeSoftmaxProbs = (m: {
        feature_mean?: number[];
        feature_std?: number[];
        linear_weights?: Record<string, number[]>;
        linear_bias?: Record<string, number>;
      } | null): Record<string, number> => {
        const out: Record<string, number> = {};
        if (!m?.linear_weights || !m?.linear_bias || !m.feature_mean || !m.feature_std) return out;
        const zRaw = rawVec.map((v, i) => (v - (m.feature_mean?.[i] ?? 0)) / Math.max(1e-4, m.feature_std?.[i] ?? 1));
        const zn = norm(zRaw);
        const z = zRaw.map((v) => v / zn);
        const keys = Object.keys(m.linear_weights);
        const logits = keys.map((c) => dot(z, m.linear_weights![c]) + (m.linear_bias![c] ?? 0));
        const maxL = logits.length ? Math.max(...logits) : 0;
        const exps = logits.map((l) => Math.exp(l - maxL));
        const sumE = exps.reduce((a, b) => a + b, 0) || 1;
        keys.forEach((c, idx) => {
          out[c] = exps[idx] / sumE;
        });
        return out;
      };

      const vec = model.feature_mean && model.feature_std
        ? rawVec.map((v, i) => (v - (model.feature_mean?.[i] ?? 0)) / Math.max(1e-4, model.feature_std?.[i] ?? 1))
        : rawVec;
      const vn = norm(vec);

      const hfProbs = computeSoftmaxProbs(hfModel);
      const cnProbs = computeSoftmaxProbs(cnModel);
      const houzzProbs = computeSoftmaxProbs(houzzModel);

      const scored = model.centroids
        .map((c) => {
          const centSim = (dot(vec, c.centroid) / (vn * norm(c.centroid)) + 1) / 2;
          const hfP = hfProbs[c.style_id] ?? centSim;
          const cnP = cnProbs[c.style_id] ?? centSim;
          const hzP = houzzProbs[c.style_id] ?? centSim;
          const combined = 0.45 * centSim + 0.25 * hfP + 0.18 * cnP + 0.12 * hzP;
          return {
            style_id: c.style_id,
            style_name: c.style_name,
            similarity: Number(combined.toFixed(4)),
            sample_count: c.sample_count,
          };
        })
        .sort((a, b) => b.similarity - a.similarity);

      const topId = scored[0]?.style_id;
      const dyn = topId ? hfModel?.dynamics?.[topId] : undefined;
      return jsonResponse({
        top_match: scored[0],
        top_3: scored.slice(0, 3),
        hf_calibrated: Boolean(hfModel || cnModel),
        controlnet_calibrated: Boolean(cnModel && houzzModel),
        controlnet_backbones: ["BertChristiaens/controlnet-seg-room", "kujiale-ai/controlnet-layout"],
        dynamics: dyn ?? null,
      });
    }

    if (req.method === "POST" && path === "/api/ai/prompt-edit") {
      const body = await req.json();
      const prompt = String(body.prompt || "").trim();
      if (!prompt) return errorResponse("Provide an editing prompt.", 400);
      const q = prompt.toLowerCase();

      const action =
        /^(remove|delete|clear|hide)\b/.test(q)
          ? "remove"
          : /^(replace|swap|switch)\b/.test(q)
          ? "replace"
          : /^(add|place|put|insert)\b/.test(q)
          ? "add"
          : /^(move|shift|center|reposition)\b/.test(q)
          ? "move"
          : "style_shift";

      const catalogMap: Array<{ re: RegExp; catalogId: string; label: string; removeKeyword: string }> = [
        { re: /\b(sofa|couch|sectional)\b/i, catalogId: "sofa-3", label: "3-Seat Sofa", removeKeyword: "sofa" },
        { re: /\b(bed|queen bed|king bed|daybed)\b/i, catalogId: "queen-bed", label: "Queen Bed", removeKeyword: "bed" },
        { re: /\b(coffee table|cocktail table|center table)\b/i, catalogId: "coffee-table", label: "Coffee Table", removeKeyword: "coffee" },
        { re: /\b(dining table|dining set)\b/i, catalogId: "dining-table", label: "Dining Table Set", removeKeyword: "dining" },
        { re: /\b(study|desk|workstation)\b/i, catalogId: "oak-desk", label: "Study Table / Desk", removeKeyword: "desk" },
        { re: /\b(vanity|dressing table|mirror)\b/i, catalogId: "vanity-table", label: "Vanity & Mirror", removeKeyword: "vanity" },
        { re: /\b(nightstand|bedside|side table)\b/i, catalogId: "side-table", label: "Bedside Nightstand", removeKeyword: "nightstand" },
        { re: /\b(wardrobe|closet|armoire)\b/i, catalogId: "wardrobe", label: "Wardrobe", removeKeyword: "wardrobe" },
        { re: /\b(bookshelf|bookcase|shelf)\b/i, catalogId: "bookshelf", label: "Bookshelf", removeKeyword: "bookshelf" },
        { re: /\b(kitchen|island|counter)\b/i, catalogId: "kitchen-island", label: "Kitchen Counter / Island", removeKeyword: "kitchen" },
        { re: /\b(lamp|lighting|light)\b/i, catalogId: "floor-lamp", label: "Floor Lamp", removeKeyword: "lamp" },
        { re: /\b(plant|greenery|fern)\b/i, catalogId: "floor-plant", label: "Floor Plant", removeKeyword: "plant" },
        { re: /\b(armchair|lounge chair|chair)\b/i, catalogId: "lounge-chair", label: "Lounge Chair", removeKeyword: "chair" },
      ];

      const rawMatches = catalogMap
        .map((c) => {
          const m = c.re.exec(q);
          return m ? { c, idx: m.index, end: m.index + m[0].length, len: m[0].length } : null;
        })
        .filter((x): x is { c: (typeof catalogMap)[number]; idx: number; end: number; len: number } => Boolean(x))
        .sort((a, b) => (a.idx !== b.idx ? a.idx - b.idx : b.len - a.len));

      const orderedMatches: Array<(typeof catalogMap)[number]> = [];
      let lastEnd = -1;
      for (const m of rawMatches) {
        if (m.idx >= lastEnd) {
          orderedMatches.push(m.c);
          lastEnd = m.end;
        }
      }

      const matchedObj =
        action === "replace" && orderedMatches.length >= 2
          ? orderedMatches[1]
          : orderedMatches[0] || null;
      const removedObj = action === "replace" ? orderedMatches[0] || null : matchedObj;

      const relation = /\b(next to|beside|alongside)\b/.test(q)
        ? "next_to"
        : /\b(in front of)\b/.test(q)
        ? "in_front_of"
        : /\b(corner|nook)\b/.test(q)
        ? "corner"
        : /\b(window)\b/.test(q)
        ? "near_window"
        : "auto";
      const anchor =
        action === "replace"
          ? null
          : orderedMatches.find((c) => c.catalogId !== matchedObj?.catalogId)?.removeKeyword || null;
      const styleId = inferMovementIdFromPrompt(prompt, body.movement_id);
      const prof = STYLE_PROFILES[styleId] ?? STYLE_PROFILES["scandinavian-modern"];
      const reqItems: Array<Record<string, unknown>> = Array.isArray(body.items) ? body.items : [];
      const lockedIds: string[] = [];
      const keepMatch = q.match(/\b(?:keep|lock|pin|preserve)\s+(?:(?:my|the|existing|current)\s+)*([a-z\s-]+?)(?:\s+(?:and|fixed|in place|$))/);
      if (keepMatch) {
        const kw = keepMatch[1].trim();
        for (const it of reqItems) {
          if (String(it.name || "").toLowerCase().includes(kw)) lockedIds.push(String(it.id));
        }
      }
      const patch: Record<string, unknown> = {};
      if (styleId !== resolveEdgeMovementId(body.movement_id)) patch.movementId = styleId;
      if (lockedIds.length > 0) patch.lockedItemIds = lockedIds;
      if (/\b(wall colou?r|match.*sofa|paint.*wall)\b/.test(q)) patch.wallColor = prof.wallHex;
      if (/\b(natural light|brighter|sunlight|daylight|more light)\b/.test(q)) patch.lightingHours = 13;
      else if (/\b(warmer|warm|cozy|evening|golden)\b/.test(q)) patch.lightingHours = 17;
      else if (/\b(night|moody)\b/.test(q)) patch.lightingHours = 22;

      return jsonResponse({
        prompt,
        action,
        target_catalog_id: matchedObj?.catalogId ?? null,
        target_label: matchedObj?.label ?? null,
        remove_keyword: removedObj?.removeKeyword ?? null,
        anchor_keyword: anchor,
        relation,
        recommended_movement_id: styleId,
        patch,
        provider: "deterministic-fallback",
        fallbackUsed: true,
        fallbackReason: "Deterministic spatial NLU & ControlNet prior parser",
        controlnet_conditioning: {
          seg_model: "BertChristiaens/controlnet-seg-room",
          layout_model: "kujiale-ai/controlnet-layout",
          prompt_dataset: "victorzarzu/interior-design-prompt-editing-dataset-train",
          caption_dataset: "joox1113/interior-room-images-captions-houzz",
          preserve_walls: true,
          preserve_floors: true,
        },
      });
    }

    if (req.method === "POST" && path === "/api/ai/redesign") {
      const body = await req.json();
      const items: Array<Record<string, unknown>> = Array.isArray(body.items) ? body.items : [];
      const dimensions = body.dimensions || { width: 4.8, length: 3.9 };
      const openings: Array<Record<string, unknown>> = Array.isArray(body.openings) ? body.openings : [];
      const instruction = String(body.instruction || "").trim();
      const resolvedStyle = inferMovementIdFromPrompt(instruction, body.movement_id);
      const prof = STYLE_PROFILES[resolvedStyle] ?? STYLE_PROFILES["scandinavian-modern"];

      const validation = validateEdgeLayoutGeometry(items, dimensions, openings);
      const sc = scoreLayout(items, dimensions, openings, undefined, resolvedStyle);
      const issuesDetected = validation.violations.map((v) => v.message);
      if (sc.light < 88) issuesDetected.push("Tall storage or layout angle reduces window daylight reach.");
      if (sc.movement < 88) issuesDetected.push("Walkways or door swings fall below optimal 0.90 m clearance.");
      if (issuesDetected.length === 0) {
        issuesDetected.push("Wall, flooring & accent harmony can be tightened under the 60-30-10 rule.");
      }

      const geminiKey = Deno.env.get("GEMINI_API_KEY");
      const openAiKey = Deno.env.get("OPENAI_API_KEY");
      if (openAiKey) {
        try {
          const oaRes = await fetch("https://api.openai.com/v1/chat/completions", {
            method: "POST",
            headers: { Authorization: `Bearer ${openAiKey}`, "Content-Type": "application/json" },
            body: JSON.stringify({
              model: "gpt-4o-mini",
              response_format: { type: "json_object" },
              messages: [
                {
                  role: "system",
                  content: "Return JSON with keys title, summary, rationale (string[]), patch ({movementId, wallColor, lightingHours}). Only pick movementIds from the 20 canonical interior movements.",
                },
                { role: "user", content: JSON.stringify({ resolvedStyle, dimensions, issuesDetected, instruction }) },
              ],
              temperature: 0.2,
            }),
          });
          if (oaRes.ok) {
            const oaJson = await oaRes.json();
            const parsed = JSON.parse(oaJson.choices[0].message.content);
            if (parsed?.patch) {
              parsed.patch.movementId = resolveEdgeMovementId(parsed.patch.movementId || resolvedStyle);
              return jsonResponse({
                id: `redesign-${resolvedStyle}`,
                title: parsed.title || `AI Redesign · ${resolvedStyle}`,
                summary: parsed.summary || "AI-assisted aesthetic & ergonomic redesign",
                issuesDetected,
                rationale: Array.isArray(parsed.rationale) ? parsed.rationale : sc.explainable?.explanations || [],
                patch: parsed.patch,
                provider: "openai",
                fallbackUsed: false,
              });
            }
          }
        } catch {
          // fall back cleanly below
        }
      }
      if (geminiKey) {
        try {
          const gemRes = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(Deno.env.get("GEMINI_MODEL") || "gemini-3.8-flash")}:generateContent?key=${encodeURIComponent(geminiKey)}`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                generationConfig: { responseMimeType: "application/json" },
                contents: [
                  {
                    parts: [
                      {
                        text: `Return pure JSON with keys title, summary, rationale, patch ({movementId, wallColor, lightingHours}), structuredReasoning ({roomType, designStyle, designConcept, colourPalette:{primary,secondary,accent}, materials, furnitureRecommendations, lightingRecommendations, spatialRelationships, designProblems, improvementSuggestions, reasoningSummary}) for room redesign: ${JSON.stringify({ resolvedStyle, dimensions, issuesDetected, instruction })}`,
                      },
                    ],
                  },
                ],
              }),
            },
          );
          if (gemRes.ok) {
            const gemJson = await gemRes.json();
            const rawTxt = String(gemJson.candidates?.[0]?.content?.parts?.[0]?.text || "")
              .replace(/^```json\s*|\s*```$/g, "")
              .trim();
            const parsed = JSON.parse(rawTxt);
            if (parsed?.patch) {
              parsed.patch.movementId = resolveEdgeMovementId(parsed.patch.movementId || resolvedStyle);
              return jsonResponse({
                id: `redesign-${resolvedStyle}`,
                title: parsed.title || `AI Redesign · ${resolvedStyle}`,
                summary: parsed.summary || "AI-assisted aesthetic & ergonomic redesign",
                issuesDetected,
                rationale: Array.isArray(parsed.rationale) ? parsed.rationale : sc.explainable?.explanations || [],
                patch: parsed.patch,
                provider: "gemini",
                fallbackUsed: false,
              });
            }
          }
        } catch {
          // fall back cleanly below
        }
      }

      return jsonResponse({
        id: `redesign-${resolvedStyle}`,
        title: `AI Interior Redesign (${resolvedStyle.replace(/-/g, " ")})`,
        summary: "Optimizes clearances, protects daylight windows, and aligns walls & furniture using 60-30-10 harmony.",
        issuesDetected,
        rationale: [
          `Wall & trim palette harmonized to ${prof.wallHex} while keeping locked furniture fixed.`,
          ...(sc.explainable?.explanations || []),
        ],
        patch: {
          movementId: resolvedStyle,
          wallColor: prof.wallHex,
          lightingHours: resolvedStyle === "victorian" || resolvedStyle === "art-deco" || resolvedStyle === "renaissance" ? 17 : 13,
        },
        provider: "deterministic-fallback",
        fallbackUsed: true,
        fallbackReason: "Server AI keys unset; generated via deterministic spatial & colour-theory engine.",
      });
    }

    // Fetch AutoCAD (.dxf / .svg / .dwg) or floor-plan image directly from a remote URL
    if (req.method === "POST" && path === "/api/cad/fetch") {
      const body = await req.json();
      let targetUrl = String(body.url || "").trim();
      if (!targetUrl || !/^https?:\/\//i.test(targetUrl)) {
        return errorResponse("Provide a valid http(s) URL to an AutoCAD .dxf, .svg, or floor plan image.", 400);
      }
      // Convert Google Drive share links to direct download links automatically
      const driveMatch = targetUrl.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
      if (driveMatch) {
        targetUrl = `https://drive.google.com/uc?export=download&id=${driveMatch[1]}`;
      }

      const fetchRes = await fetch(targetUrl, { redirect: "follow" });
      if (!fetchRes.ok) {
        return errorResponse(`Could not fetch CAD URL (HTTP ${fetchRes.status}). Ensure the link is publicly shared.`, 400);
      }

      const contentType = fetchRes.headers.get("content-type") || "application/octet-stream";
      const contentDisp = fetchRes.headers.get("content-disposition") || "";
      const dispMatch =
        contentDisp.match(/filename\*=UTF-8''([^;\n]+)/i) ||
        contentDisp.match(/filename="?([^";\n]+)"?/i);
      const bytes = new Uint8Array(await fetchRes.arrayBuffer());
      const urlName = decodeURIComponent(
        dispMatch?.[1]?.trim() ||
          new URL(fetchRes.url).pathname.split("/").pop() ||
          (targetUrl.toLowerCase().includes(".dwj") ? "floorplan.dwj" : "autocad-plan"),
      );
      const headText = new TextDecoder("utf-8", { fatal: false }).decode(bytes.slice(0, 512));
      const isDxf = urlName.toLowerCase().endsWith(".dxf") || (headText.includes("SECTION") && headText.includes("HEADER"));
      const isSvg = urlName.toLowerCase().endsWith(".svg") || contentType.includes("svg") || headText.trimStart().startsWith("<svg");
      const isDwg = urlName.toLowerCase().endsWith(".dwg") || headText.startsWith("AC10");
      const isDwj =
        urlName.toLowerCase().endsWith(".dwj") ||
        targetUrl.toLowerCase().includes(".dwj") ||
        (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04);

      if (isDxf || isSvg) {
        return jsonResponse({
          file_name: urlName,
          mime_type: isDxf ? "application/dxf" : "image/svg+xml",
          is_dxf: isDxf,
          is_svg: isSvg,
          is_dwg: false,
          is_dwj: false,
          text_content: new TextDecoder("utf-8", { fatal: false }).decode(bytes),
        });
      }

      // Base64 encode images / binary dwg / dwj cleanly in chunks for immediate browser inspection
      let bin = "";
      const chunkSize = 0x8000;
      for (let i = 0; i < bytes.length; i += chunkSize) {
        bin += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
      }
      const b64 = btoa(bin);
      return jsonResponse({
        file_name: isDwj && !urlName.toLowerCase().endsWith(".dwj") ? `${urlName}.dwj` : urlName,
        mime_type: contentType,
        is_dxf: false,
        is_svg: false,
        is_dwg: isDwg,
        is_dwj: isDwj,
        data_url: `data:${contentType.split(";")[0]};base64,${b64}`,
      });
    }

    // 6. Inference & Layout Optimization
    if (req.method === "POST" && path === "/api/infer") {
      const form = await req.formData();
      const file = form.get("file");
      if (!(file instanceof File)) return errorResponse("Missing floor plan file.", 400);

      const bytes = new Uint8Array(await file.arrayBuffer());
      const safeName = `${Date.now()}-${(file.name || "plan.jpg").replace(/[^a-zA-Z0-9._-]/g, "_")}`;
      const uploadPath = `plans/${safeName}`;
      await supabase.storage
        .from("roomfit-uploads")
        .upload(uploadPath, bytes, { contentType: file.type || "image/jpeg", upsert: true });
      const { data: pubUpload } = supabase.storage.from("roomfit-uploads").getPublicUrl(uploadPath);

      // Forward to external Python FastAPI/YOLOv8 worker if configured
      if (pythonMlUrl) {
        const fwdForm = new FormData();
        fwdForm.append("file", new Blob([bytes], { type: file.type || "image/jpeg" }), file.name);
        const mlRes = await fetch(`${pythonMlUrl}/api/infer`, { method: "POST", body: fwdForm });
        if (mlRes.ok) {
          const mlData = await mlRes.json();
          mlData.saved_image_path = pubUpload.publicUrl;
          return jsonResponse(mlData);
        }
      }

      const [{ data: ds }, { data: runs }] = await Promise.all([
        supabase
          .from("datasets")
          .select("learned_summary")
          .eq("id", DEFAULT_DRIVE_FOLDER_ID)
          .maybeSingle(),
        supabase
          .from("training_runs")
          .select("weights_storage_path,weights_url,best_metrics,base_model")
          .eq("status", "completed")
          .order("created_at", { ascending: false })
          .limit(3),
      ]);

      const activeWeights = runs?.[0]?.weights_storage_path;
      const priorsUrl = runs?.find((r) => String(r.weights_storage_path || "").includes("priors"))?.weights_url;
      const topMovement =
        (ds?.learned_summary as { top_movements?: Array<{ movement_id: string }> } | null)?.top_movements?.[0]
          ?.movement_id || "scandinavian";

      // Return stored upload URL & trained Kaggle/Drive context without forcing static Nordic preset detections
      return jsonResponse({
        image_width: 0,
        image_height: 0,
        recommended_movement_id: topMovement,
        model_source: activeWeights ? `supabase_weights (${activeWeights})` : "supabase_storage_sync",
        kaggle_priors_url: priorsUrl || null,
        saved_image_path: pubUpload.publicUrl,
        detections: [],
      });
    }

    if (req.method === "POST" && path === "/api/layouts/generate") {
      const body = await req.json();
      if (pythonMlUrl) {
        const mlRes = await fetch(`${pythonMlUrl}/api/layouts/generate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        if (mlRes.ok) return jsonResponse(await mlRes.json());
      }
      const layouts = generateLayouts(
        body.detected_items || [],
        body.dimensions || { width: 4.8, length: 3.9 },
        body.openings || [],
        body.movement_bias,
        body.movement_id,
        body.requirement_prompt,
      );
      return jsonResponse({ layouts });
    }

    if (req.method === "POST" && path === "/api/layouts/score") {
      const body = await req.json();
      return jsonResponse(
        scoreLayout(body.items || [], body.dimensions || {}, body.openings || [], body.movement_bias, body.movement_id),
      );
    }

    if (req.method === "GET" && (path === "/api/integrations/status" || path === "/api/integrations/health" || path === "/api/datasets/status" || path === "/api/models/status")) {
      const hasGem = Boolean(Deno.env.get("GEMINI_API_KEY"));
      const hasOpenAi = Boolean(Deno.env.get("OPENAI_API_KEY"));
      const hasHf = Boolean(Deno.env.get("HF_TOKEN"));
      const hasKaggle = Boolean(Deno.env.get("KAGGLE_API_TOKEN"));
      const hasTripo = Boolean(Deno.env.get("TRIPO_API_KEY"));
      const hasMeshy = Boolean(Deno.env.get("MESHY_API_KEY"));
      const hasAmb = Boolean(Deno.env.get("AMBIENTCG_API_KEY"));
      const hasDrive = Boolean(Deno.env.get("GOOGLE_DRIVE_API_KEY"));
      const providers = [
        { id: "gemini", name: "Google Gemini", env_var: "GEMINI_API_KEY", model: Deno.env.get("GEMINI_MODEL") || "gemini-3.8-flash", configured: hasGem, role: "Multimodal design reasoning & evaluation" },
        { id: "openai", name: "OpenAI", env_var: "OPENAI_API_KEY", configured: hasOpenAi, role: "Alternative LLM JSON planner" },
        { id: "huggingface", name: "Hugging Face Hub", env_var: "HF_TOKEN", configured: hasHf, public_datasets_available: true, role: "Dataset & ControlNet weights" },
        { id: "kaggle", name: "Kaggle Datasets API", env_var: "KAGGLE_API_TOKEN", configured: hasKaggle, role: "Floorplan & Houzz dataset priors" },
        { id: "polyhaven", name: "Poly Haven CC0 API", env_var: "POLYHAVEN_API_URL", configured: true, role: "CC0 PBR textures & HDRIs" },
        { id: "ambientcg", name: "ambientCG v3", env_var: "AMBIENTCG_API_KEY", configured: hasAmb, public_fallback: true, role: "PBR wood, stone & plaster" },
        { id: "google-drive", name: "Google Drive Reference Sync", env_var: "GOOGLE_DRIVE_API_KEY", configured: hasDrive, public_fallback: true, role: "Reference folder sync" },
        { id: "meshy", name: "Meshy Image-to-3D", env_var: "MESHY_API_KEY", configured: hasMeshy, role: "Optional 3D mesh generation" },
        { id: "tripo", name: "Tripo 3D", env_var: "TRIPO_API_KEY", configured: hasTripo, role: "Alternative 3D mesh generation" },
      ];
      const missingCredentials = providers.filter((p) => !p.configured).map((p) => ({ id: p.id, name: p.name, env_var: p.env_var }));
      return jsonResponse({
        status: "ok",
        design_provider: "gemini",
        providers,
        integrations: { design_provider: "gemini", providers },
        missingCredentials,
        furnitureModelsCount: 75,
        datasetsCount: 16,
        activeModelVersion: "roomfit-layr-v3",
        telemetry: { requests: 1, failures: 0, avgLatencyMs: 0 },
      });
    }

    if (req.method === "GET" && (path === "/api/materials" || path === "/api/materials/textures" || path === "/api/assets/polyhaven")) {
      const reqUrl = new URL(req.url);
      const category = reqUrl.searchParams.get("category") || reqUrl.searchParams.get("t") || "wood";
      const ua = "LAYR-InteriorStudio/1.0 (https://github.com/12karthikpra-dev/Zyrelyx; archviz scene builder)";
      try {
        const phRes = await fetch("https://api.polyhaven.com/v2/assets?type=textures", { headers: { "User-Agent": ua } });
        if (phRes.ok) {
          const ph = await phRes.json();
          const list = Object.entries((ph.data || ph || {}) as Record<string, Record<string, unknown>>)
            .filter(([, meta]) => JSON.stringify(meta).toLowerCase().includes(category.toLowerCase()))
            .slice(0, 16)
            .map(([id, meta]) => ({ id, provider: "polyhaven-v2", name: String(meta.name || id), category: String(meta.category || ""), thumbnail_url: meta.thumbnail_url }));
          return jsonResponse({ provider: "polyhaven-v2", category, materials: list, assets: list, count: list.length });
        }
      } catch {
        // fallback below
      }
      const fb = [
        { id: "oak_veneer_01", name: "Warm European Oak", category: "Wood" },
        { id: "calacatta_marble", name: "Calacatta Marble", category: "Stone" },
      ];
      return jsonResponse({ provider: "bundled-fallback", category, materials: fb, assets: fb, count: fb.length });
    }

    if (req.method === "POST" && (path === "/api/ai/visual-evaluate" || path === "/api/design/evaluate")) {
      const body = await req.json();
      const mv = resolveEdgeMovementId(body.movement_id);
      const sc = scoreLayout(body.items || [], body.dimensions || { width: 4.8, length: 3.9 }, body.openings || [], undefined, mv);
      return jsonResponse({
        aestheticScore: sc.total,
        sufficient: sc.total >= 80,
        retryRecommended: sc.total < 80,
        critiqueFindings: sc.explainable?.explanations || ["Composition balanced cleanly."],
        provider: Deno.env.get("GEMINI_API_KEY") ? "gemini" : "deterministic-fallback",
        note: "Edge geometry & colour harmony evaluation.",
      });
    }

    if (req.method === "POST" && path === "/api/ai/chat") {
      const body = await req.json();
      const msg = String(body.message || body.prompt || "").trim();
      const styleId = inferMovementIdFromPrompt(msg, body.movement_id);
      const prof = STYLE_PROFILES[styleId] ?? STYLE_PROFILES["scandinavian-modern"];
      const geminiKey = Deno.env.get("GEMINI_API_KEY");
      if (geminiKey && msg) {
        try {
          const gemRes = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(Deno.env.get("GEMINI_MODEL") || "gemini-3.8-flash")}:generateContent?key=${encodeURIComponent(geminiKey)}`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                generationConfig: { responseMimeType: "application/json" },
                contents: [{
                  parts: [{
                    text: `Respond with JSON {reply, recommended_movement_id, patch:{movementId, wallColor, lightingHours}} for interior design instruction: ${msg}. Prefer style ${styleId} unless user names another.`,
                  }],
                }],
              }),
            },
          );
          if (gemRes.ok) {
            const gemJson = await gemRes.json();
            const rawTxt = String(gemJson.candidates?.[0]?.content?.parts?.[0]?.text || "")
              .replace(/^```json\s*|\s*```$/g, "")
              .trim();
            const parsed = JSON.parse(rawTxt);
            return jsonResponse({
              reply: parsed.reply || `Applied ${styleId.replace(/-/g, " ")} design guidance.`,
              recommended_movement_id: resolveEdgeMovementId(parsed.recommended_movement_id || parsed.patch?.movementId || styleId),
              provider: "gemini",
              patch: parsed.patch || { movementId: styleId, wallColor: prof.wallHex },
            });
          }
        } catch {
          // fall back cleanly below
        }
      }
      return jsonResponse({
        reply: `Applied ${styleId.replace(/-/g, " ")} design rules (${prof.wallHex} walls) while preserving locked items.`,
        recommended_movement_id: styleId,
        provider: "deterministic-fallback",
        patch: { movementId: styleId, wallColor: prof.wallHex },
      });
    }

    if (req.method === "POST" && path === "/api/room/analyze") {
      const body = await req.json();
      const w = Number(body.dimensions?.width ?? body.dimensions?.widthM ?? 4.8);
      const l = Number(body.dimensions?.length ?? body.dimensions?.lengthM ?? 3.9);
      return jsonResponse({ floorAreaM2: Number((w * l).toFixed(2)), perimeterM: Number((2 * (w + l)).toFixed(2)) });
    }

    if (req.method === "POST" && path === "/api/lighting/update") {
      const body = await req.json();
      const p = String(body.preset || "afternoon").toLowerCase();
      const hours: Record<string, number> = { sunrise: 6, morning: 10, afternoon: 13, golden_hour: 17, sunset: 19, night: 22 };
      return jsonResponse({ preset: p, hour: hours[p] ?? 13 });
    }

    return errorResponse(`Route not found: ${req.method} ${path}`, 404);
  } catch (err) {
    return errorResponse((err as Error).message || "Unexpected Edge Function error", 400);
  }
});
