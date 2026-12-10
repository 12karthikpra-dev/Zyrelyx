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

function scoreLayout(
  items: Array<Record<string, unknown>>,
  dimensions: { width?: number; length?: number },
  openings: Array<Record<string, unknown>>,
  movementBias?: Record<string, number>,
) {
  if (!items.length) return { movement: 98, light: 98, space: 98, total: 98 };
  const roomW = Number(dimensions.width ?? 4.8);
  const roomL = Number(dimensions.length ?? 3.9);
  const roomArea = Math.max(1, roomW * roomL);

  const boxes = items.map((it) => {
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
      area: w * d,
      item: it,
    };
  });

  const usedArea = boxes.reduce((acc, b) => acc + b.area, 0);
  let space = 95 - Math.abs(usedArea / roomArea - 0.3) * 85;
  for (const b of boxes) {
    if (b.minX < 0.08 || b.maxX > roomW - 0.08 || b.minY < 0.08 || b.maxY > roomL - 0.08) {
      space -= 9;
    }
  }

  let movement = 94;
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      const ox = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX);
      const oy = Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY);
      if (ox > -0.15 && oy > -0.15) {
        movement -= ox > 0 && oy > 0 ? 14 : 4;
      }
    }
  }

  const door = openings.find((o) => o.type === "door");
  if (door) {
    const dx = Number(door.offsetRatio ?? 0.2) * roomW;
    const dy = door.wall === "bottom" ? roomL - 0.45 : 0.45;
    for (const b of boxes) {
      const cx = (b.minX + b.maxX) / 2;
      const cy = (b.minY + b.maxY) / 2;
      if (Math.hypot(cx - dx, cy - dy) < 1.0) movement -= 10;
    }
  }

  let light = 92;
  const win = openings.find((o) => o.type === "window");
  if (win) {
    const wx = Number(win.offsetRatio ?? 0.5) * roomW;
    const ww = Number(win.widthM ?? 2.0);
    for (const b of boxes) {
      const variant = variantForItem(b.item);
      const isTall = variant === "shelf" || b.item.category === "Storage";
      if (b.minY < 0.65 && Math.abs(Number(b.item.x ?? 0) - wx) < ww * 0.6) {
        light -= isTall ? 14 : 4;
      }
    }
  }

  const clamp = (v: number) => Math.max(45, Math.min(99, Math.round(v)));
  const mScore = clamp(movement + Number(movementBias?.movement ?? 0));
  const lScore = clamp(light + Number(movementBias?.light ?? 0));
  const sScore = clamp(space + Number(movementBias?.space ?? 0));
  return {
    movement: mScore,
    light: lScore,
    space: sScore,
    total: Math.round((mScore + lScore + sScore) / 3),
  };
}

const STYLE_PROFILES: Record<string, {
  symmetryMode: "strict" | "balanced" | "organic";
  organicAngle: number;
  loftOpenCenter?: boolean;
  declutter?: boolean;
  studyCorner?: boolean;
  wallMarginM: number;
  bias: { movement?: number; light?: number; space?: number };
}> = {
  minimalist: { symmetryMode: "balanced", organicAngle: 0, declutter: true, wallMarginM: 0.24, bias: { space: 4, movement: 3 } },
  scandinavian: { symmetryMode: "balanced", organicAngle: 15, wallMarginM: 0.16, bias: { light: 4, movement: 2 } },
  japandi: { symmetryMode: "balanced", organicAngle: 0, declutter: true, wallMarginM: 0.22, bias: { space: 3, light: 2, movement: 2 } },
  modern: { symmetryMode: "balanced", organicAngle: 0, wallMarginM: 0.16, bias: { movement: 3, space: 2 } },
  contemporary: { symmetryMode: "balanced", organicAngle: 15, wallMarginM: 0.14, bias: { movement: 2, light: 2 } },
  "mid-century-modern": { symmetryMode: "organic", organicAngle: 30, wallMarginM: 0.14, bias: { movement: 2, light: 1 } },
  transitional: { symmetryMode: "strict", organicAngle: 0, wallMarginM: 0.16, bias: { movement: 2, space: 2 } },
  industrial: { symmetryMode: "balanced", organicAngle: 0, loftOpenCenter: true, wallMarginM: 0.14, bias: { movement: 3, space: 1 } },
  "rustic-farmhouse": { symmetryMode: "organic", organicAngle: 15, wallMarginM: 0.12, bias: { movement: 1, space: 1 } },
  mediterranean: { symmetryMode: "organic", organicAngle: 15, wallMarginM: 0.16, bias: { light: 4, movement: 1 } },
  bohemian: { symmetryMode: "organic", organicAngle: 30, wallMarginM: 0.12, bias: { light: 2 } },
  "art-deco": { symmetryMode: "strict", organicAngle: 0, wallMarginM: 0.16, bias: { movement: 2, light: 1 } },
  traditional: { symmetryMode: "strict", organicAngle: 0, wallMarginM: 0.16, bias: { movement: 2, space: 1 } },
  eclectic: { symmetryMode: "organic", organicAngle: 30, wallMarginM: 0.14, bias: { movement: 1, light: 2 } },
  cottagecore: { symmetryMode: "organic", organicAngle: 15, wallMarginM: 0.14, bias: { light: 2 } },
  "shabby-chic": { symmetryMode: "balanced", organicAngle: 15, wallMarginM: 0.16, bias: { light: 3 } },
  "dark-academia": { symmetryMode: "balanced", organicAngle: 15, studyCorner: true, wallMarginM: 0.14, bias: { space: 1, movement: 1 } },
};

function inferMovementIdFromPrompt(prompt?: string, movementId?: string): string {
  if (movementId && STYLE_PROFILES[movementId]) return movementId;
  const q = (prompt || "").toLowerCase();
  if (!q) return movementId || "scandinavian";
  if (/academia|scholar|moody|book|paneling|library/.test(q)) return "dark-academia";
  if (/cottage|quilt|lace|ceramic|rural|pastoral/.test(q)) return "cottagecore";
  if (/shabby|distressed|faded floral|slipcover|pastel/.test(q)) return "shabby-chic";
  if (/japandi|zen|tatami|japanese|stone/.test(q)) return "japandi";
  if (/minimal|uncluttered|strip|bare|simple form/.test(q)) return "minimalist";
  if (/scandi|nordic|pale wood|airy/.test(q)) return "scandinavian";
  if (/mid.?century|1950|1960|walnut|teak|tapered/.test(q)) return "mid-century-modern";
  if (/industrial|brick|concrete|dark metal|loft/.test(q)) return "industrial";
  if (/rustic|farmhouse|timber|lived.?in|earthy/.test(q)) return "rustic-farmhouse";
  if (/mediterranean|coastal|terracotta|clay|plaster|linen/.test(q)) return "mediterranean";
  if (/boho|bohemian|free.?spirited|craft|layer/.test(q)) return "bohemian";
  if (/art.?deco|glamour|metallic|glossy|gold/.test(q)) return "art-deco";
  if (/traditional|symmetr|molding|plush/.test(q)) return "traditional";
  if (/eclectic|mix.*era|collected/.test(q)) return "eclectic";
  if (/transitional|bridge/.test(q)) return "transitional";
  if (/contemporary|statement light|trend/.test(q)) return "contemporary";
  if (/modern/.test(q)) return "modern";
  return movementId || "scandinavian";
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
  const styleProf = STYLE_PROFILES[activeStyleId] ?? STYLE_PROFILES.scandinavian;
  const effectiveBias = movementBias ?? styleProf.bias;

  const profiles = [
    { id: "open-flow", name: "Open flow", description: "Unobstructed central walkway from entry to window." },
    { id: "cozy-corner", name: "Cozy corner", description: "Anchored corner seating with dedicated reading nook." },
    { id: "daylight-first", name: "Daylight first", description: "Seating oriented toward windows for maximum natural light." },
    { id: "social-hub", name: "Social hub", description: "Balanced face-to-face seating around a central table." },
  ];

  return profiles.map((p, pIdx) => {
    const placed: Array<Record<string, unknown>> = [];
    const perVariantCount: Record<string, number> = {};

    const collides = (x: number, y: number, wCm: number, dCm: number) => {
      const hw = wCm / 200 + 0.14;
      const hd = dCm / 200 + 0.14;
      return placed.some((other) => {
        const ohw = Number(other.widthCm ?? 80) / 200 + 0.14;
        const ohd = Number(other.depthCm ?? 80) / 200 + 0.14;
        return Math.abs(x - Number(other.x)) < hw + ohw && Math.abs(y - Number(other.y)) < hd + ohd;
      });
    };

    for (let idx = 0; idx < included.length; idx++) {
      const it = included[idx];
      const variant = variantForItem(it);
      const count = perVariantCount[variant] ?? 0;
      perVariantCount[variant] = count + 1;
      const wCm = Number(it.widthCm ?? 80);
      const dCm = Number(it.depthCm ?? 80);
      const marginX = Math.min(roomW * 0.35, Math.max(styleProf.wallMarginM + 0.25, wCm / 200 + styleProf.wallMarginM));
      const marginY = Math.min(roomL * 0.35, Math.max(styleProf.wallMarginM + 0.25, dCm / 200 + styleProf.wallMarginM));

      let px = Number(it.x ?? roomW * 0.5);
      let py = Number(it.y ?? roomL * 0.5);
      let rot = Number(it.rotation ?? 0);

      if (p.id === "open-flow") {
        if (variant === "sofa" || variant === "bed") {
          px = roomW * 0.62 - count * 0.9;
          py = roomL * 0.34 + count * 0.85;
          rot = 0;
        } else if (variant === "table" || variant === "desk") {
          px = roomW * 0.58 - count * 1.1;
          py = roomL * 0.64;
          rot = 0;
        } else if (variant === "chair") {
          px = roomW * (0.24 + (count % 3) * 0.24);
          py = roomL * (0.48 + Math.floor(count / 3) * 0.24);
          rot = count % 2 === 0 ? 315 : 45;
        } else {
          px = roomW - marginX;
          py = marginY + count * 1.15;
          rot = 90;
        }
      } else if (p.id === "cozy-corner") {
        if (variant === "sofa" || variant === "bed") {
          px = roomW * 0.32 + count * 0.9;
          py = roomL * 0.32 + count * 0.9;
          rot = 0;
        } else if (variant === "table" || variant === "desk") {
          px = roomW * 0.34 + count * 1.1;
          py = roomL * 0.62;
          rot = 0;
        } else if (variant === "chair") {
          px = roomW * (0.68 - (count % 2) * 0.25);
          py = roomL * (0.40 + Math.floor(count / 2) * 0.28);
          rot = 225;
        } else {
          px = roomW - marginX;
          py = roomL * 0.75 - count * 1.05;
          rot = 90;
        }
      } else if (p.id === "daylight-first") {
        if (variant === "sofa" || variant === "bed") {
          px = roomW * 0.52;
          py = roomL * 0.64 - count * 1.05;
          rot = 180;
        } else if (variant === "table" || variant === "desk") {
          px = roomW * 0.25 + count * 1.1;
          py = roomL * 0.34;
          rot = 0;
        } else if (variant === "chair") {
          px = roomW * (0.22 + (count % 3) * 0.26);
          py = roomL * (0.68 - Math.floor(count / 3) * 0.24);
          rot = 0;
        } else {
          px = roomW - marginX;
          py = roomL - marginY - count * 1.05;
          rot = 90;
        }
      } else {
        const angle = (idx / Math.max(1, included.length)) * Math.PI * 2;
        px = roomW * 0.5 + Math.cos(angle) * (roomW * 0.26);
        py = roomL * 0.5 + Math.sin(angle) * (roomL * 0.26);
        rot = (pIdx * 45 + count * 45) % 360;
      }

      // Style semantics modulation
      if (styleProf.symmetryMode === "strict") {
        if (variant === "sofa" || variant === "bed" || variant === "table") {
          px = roomW * 0.5;
          rot = 0;
        } else if (variant === "chair") {
          const side = count % 2 === 0 ? -1 : 1;
          px = roomW * 0.5 + side * Math.min(roomW * 0.28, 1.3);
          rot = side < 0 ? 45 : 315;
        }
      } else if (styleProf.organicAngle > 0 && variant === "chair") {
        rot = ((count % 2 === 0 ? styleProf.organicAngle : 360 - styleProf.organicAngle) + 360) % 360;
      } else if (styleProf.declutter) {
        rot = Math.round(rot / 90) * 90;
      }

      if (styleProf.loftOpenCenter && (variant === "shelf" || variant === "wardrobe" || variant === "desk")) {
        px = idx % 2 === 0 ? roomW - marginX : marginX;
        rot = 90;
      }
      if (styleProf.studyCorner && (variant === "shelf" || variant === "desk")) {
        px = roomW * 0.8;
        py = variant === "shelf" ? roomL * 0.28 : roomL * 0.62;
      }

      px = Math.max(marginX, Math.min(roomW - marginX, px));
      py = Math.max(marginY, Math.min(roomL - marginY, py));

      let attempt = 0;
      while (collides(px, py, wCm, dCm) && attempt < 24) {
        attempt++;
        const theta = attempt * 0.9;
        const radius = 0.35 + attempt * 0.14;
        px = Math.max(marginX, Math.min(roomW - marginX, px + Math.cos(theta) * radius));
        py = Math.max(marginY, Math.min(roomL - marginY, py + Math.sin(theta) * radius));
      }

      placed.push({
        id: it.id,
        name: it.name,
        category: it.category || "Seating",
        widthCm: wCm,
        depthCm: dCm,
        x: Number(px.toFixed(2)),
        y: Number(py.toFixed(2)),
        rotation: ((rot % 360) + 360) % 360,
        icon: it.icon || "chair",
        variant,
      });
    }

    return {
      id: p.id,
      name: p.name,
      description: p.description,
      style_id: activeStyleId,
      items: placed,
      metrics: scoreLayout(placed, dimensions, openings, effectiveBias),
    };
  });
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
      const styleId = inferMovementIdFromPrompt(prompt);

      return jsonResponse({
        prompt,
        action,
        target_catalog_id: matchedObj?.catalogId ?? null,
        target_label: matchedObj?.label ?? null,
        remove_keyword: removedObj?.removeKeyword ?? null,
        anchor_keyword: anchor,
        relation,
        recommended_movement_id: styleId,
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
        scoreLayout(body.items || [], body.dimensions || {}, body.openings || [], body.movement_bias),
      );
    }

    return errorResponse(`Route not found: ${req.method} ${path}`, 404);
  } catch (err) {
    return errorResponse((err as Error).message || "Unexpected Edge Function error", 400);
  }
});
