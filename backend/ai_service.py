import json
import re
import urllib.request
from typing import Any, Dict, List, Optional

from backend.config import GEMINI_API_KEY, OPENAI_API_KEY
from backend.optimizer import MOVEMENT_PROFILES, resolve_movement_id, score_layout, validate_layout_geometry

CATALOG_RULES = [
    (r"\b(tv|media|console|entertainment)\b", "tv-console", "TV & Media Console", "tv"),
    (r"\b(sofa|couch|sectional)\b", "sofa-3", "3-Seat Sofa", "sofa"),
    (r"\b(bed|queen bed|king bed|daybed)\b", "queen-bed", "Queen Bed", "bed"),
    (r"\b(coffee table|cocktail table|center table)\b", "coffee-table", "Coffee Table", "coffee"),
    (r"\b(dining table|dining set)\b", "dining-table", "Dining Table Set", "dining"),
    (r"\b(study|desk|workstation)\b", "oak-desk", "Study Table / Desk", "desk"),
    (r"\b(vanity|dressing table|mirror)\b", "vanity-table", "Vanity & Mirror", "vanity"),
    (r"\b(nightstand|bedside|side table)\b", "side-table", "Bedside Nightstand", "nightstand"),
    (r"\b(wardrobe|closet|armoire)\b", "wardrobe", "Wardrobe", "wardrobe"),
    (r"\b(bookshelf|bookcase|shelf)\b", "bookshelf", "Bookshelf", "bookshelf"),
    (r"\b(kitchen|island|counter)\b", "kitchen-island", "Kitchen Counter / Island", "kitchen"),
    (r"\b(lamp|lighting|light)\b", "floor-lamp", "Floor Lamp", "lamp"),
    (r"\b(plant|greenery|fern)\b", "floor-plant", "Floor Plant", "plant"),
    (r"\b(armchair|lounge chair|chair)\b", "lounge-chair", "Lounge Chair", "chair"),
]


def infer_movement_from_text(prompt: str, fallback: Optional[str] = None) -> str:
    q = (prompt or "").lower()
    checks = [
        (r"\b(japandi|zen minimal)\b", "japandi"),
        (r"\b(wabi[- ]?sabi)\b", "wabi-sabi"),
        (r"\b(indian contemporary|modern indian)\b", "indian-contemporary"),
        (r"\b(traditional indian|haveli|chettinad)\b", "traditional-indian"),
        (r"\b(modern luxury|penthouse|hotel luxury)\b", "modern-luxury"),
        (r"\b(organic modern|travertine)\b", "organic-modern"),
        (r"\b(industrial|loft brick|warehouse)\b", "industrial"),
        (r"\b(bohemian|boho|macrame)\b", "bohemian"),
        (r"\b(rustic|farmhouse)\b", "rustic"),
        (r"\b(mediterranean|coastal villa)\b", "mediterranean"),
        (r"\b(renaissance|italian|villa|pilaster)\b", "renaissance"),
        (r"\b(baroque|gilded|grand|opulent|palace)\b", "baroque"),
        (r"\b(rococo|pastel|shabby|floral|ornate)\b", "rococo"),
        (r"\b(neoclassic|transitional|classical)\b", "neoclassicism"),
        (r"\b(victorian|dark academia|library|mahogany|scholar)\b", "victorian"),
        (r"\b(arts and crafts|craftsman)\b", "arts-and-crafts"),
        (r"\b(art nouveau|botanical|cottage)\b", "art-nouveau"),
        (r"\b(art deco|luxur\w*|velvet|brass|gold\w*|glamour\w*)\b", "art-deco"),
        (r"\b(bauhaus|tubular|chrome|cantilever)\b", "bauhaus"),
        (r"\b(de stijl|mondrian|primary colou?r)\b", "de-stijl"),
        (r"\b(modernis[tm]|sleek|clean modern)\b", "modernism"),
        (r"\b(international style|corbusier|glass box)\b", "international-style"),
        (r"\b(scandi|scandinavian|nordic|hygge|cozy|warm|comfortable)\b", "scandinavian-modern"),
        (r"\b(mid.?century|teak|1950|1960|walnut)\b", "mid-century-modern"),
        (r"\b(brutal|concrete|raw steel)\b", "brutalism"),
        (r"\b(pop art|bold|playful|vibrant)\b", "pop-art"),
        (r"\b(minimal|minimalistic|spacious|declutter|zen)\b", "minimalism"),
        (r"\b(postmodern|eclectic|arch)\b", "postmodernism"),
        (r"\b(memphis|terrazzo|pastel neon|geometric)\b", "memphis-design"),
        (r"\b(contemporary|boucl|current)\b", "contemporary"),
    ]
    for pat, mv in checks:
        if re.search(pat, q):
            return mv
    return resolve_movement_id(fallback)


def parse_prompt_edit_deterministic(
    prompt: str,
    items: Optional[List[Dict[str, Any]]] = None,
    movement_id: Optional[str] = None,
) -> Dict[str, Any]:
    q = prompt.strip().lower()
    items = items or []

    action = "style_shift"
    if re.match(r"^(remove|delete|clear|hide)\b", q):
        action = "remove"
    elif re.match(r"^(replace|swap|switch)\b", q):
        action = "replace"
    elif re.match(r"^(add|place|put|insert)\b", q):
        action = "add"
    elif re.match(r"^(move|shift|center|reposition)\b", q):
        action = "move"

    matches = []
    for pat, cat_id, label, rem_kw in CATALOG_RULES:
        m = re.search(pat, q)
        if m:
            matches.append((m.start(), -len(m.group(0)), cat_id, label, rem_kw))
    matches.sort()

    target = matches[1] if (action == "replace" and len(matches) >= 2) else (matches[0] if matches else None)
    removed = matches[0] if (action == "replace" and matches) else target

    locked_ids: List[str] = []
    keep_match = re.search(r"\b(?:keep|lock|pin|preserve)\s+(?:(?:my|the|existing|current)\s+)*([a-z\s-]+?)(?:\s+(?:and|fixed|in place|$))", q)
    if keep_match:
        word = keep_match.group(1).strip()
        for it in items:
            if word in str(it.get("name", "")).lower():
                locked_ids.append(str(it.get("id")))

    recommended_movement = infer_movement_from_text(prompt, movement_id)
    prof = MOVEMENT_PROFILES.get(recommended_movement, MOVEMENT_PROFILES["scandinavian-modern"])

    patch: Dict[str, Any] = {}
    if recommended_movement != resolve_movement_id(movement_id):
        patch["movementId"] = recommended_movement
    if locked_ids:
        patch["lockedItemIds"] = locked_ids

    if re.search(r"\b(wall colou?r|match.*sofa|paint.*wall)\b", q):
        sofa = next((i for i in items if "sofa" in str(i.get("name", "")).lower()), None)
        if sofa and isinstance(sofa.get("customColors"), dict):
            patch["wallColor"] = prof["wall"]
        else:
            patch["wallColor"] = prof["wall"]

    if re.search(r"\b(natural light|brighter|sunlight|daylight|more light)\b", q):
        patch["lightingHours"] = 13
    elif re.search(r"\b(warmer|warm|cozy|evening|golden)\b", q):
        patch["lightingHours"] = 17
    elif re.search(r"\b(night|moody|lamp)\b", q):
        patch["lightingHours"] = 22

    return {
        "prompt": prompt,
        "action": action,
        "target_catalog_id": target[2] if target else None,
        "target_label": target[3] if target else None,
        "remove_keyword": removed[4] if removed else None,
        "anchor_keyword": None,
        "relation": "next_to" if "next to" in q else ("in_front_of" if "in front of" in q else "auto"),
        "recommended_movement_id": recommended_movement,
        "patch": patch,
        "provider": "deterministic-fallback",
        "fallbackUsed": True,
        "fallbackReason": "Rule-based spatial NLU parser active",
    }


def _try_llm_redesign(prompt_payload: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    if OPENAI_API_KEY:
        try:
            body = json.dumps(
                {
                    "model": "gpt-4o-mini",
                    "response_format": {"type": "json_object"},
                    "messages": [
                        {
                            "role": "system",
                            "content": "You are a spatial interior design planner. Return valid JSON with keys title, summary, issuesDetected (string[]), rationale (string[]), and patch ({movementId, wallColor, floorFinish, lightingHours}). Only use canonical movementIds like scandinavian-modern, minimalism, art-deco, mid-century-modern.",
                        },
                        {"role": "user", "content": json.dumps(prompt_payload)},
                    ],
                    "temperature": 0.2,
                }
            ).encode("utf-8")
            req = urllib.request.Request(
                "https://api.openai.com/v1/chat/completions",
                data=body,
                headers={"Authorization": f"Bearer {OPENAI_API_KEY}", "Content-Type": "application/json"},
            )
            with urllib.request.urlopen(req, timeout=8) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                parsed = json.loads(data["choices"][0]["message"]["content"])
                if isinstance(parsed, dict) and isinstance(parsed.get("patch"), dict):
                    parsed["provider"] = "openai"
                    parsed["fallbackUsed"] = False
                    return parsed
        except Exception:
            pass
    if GEMINI_API_KEY:
        try:
            body = json.dumps(
                {
                    "contents": [
                        {
                            "parts": [
                                {
                                    "text": f"Return pure JSON with keys title, summary, issuesDetected, rationale, patch ({{movementId, wallColor, lightingHours}}) for room redesign: {json.dumps(prompt_payload)}"
                                }
                            ]
                        }
                    ]
                }
            ).encode("utf-8")
            req = urllib.request.Request(
                f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key={GEMINI_API_KEY}",
                data=body,
                headers={"Content-Type": "application/json"},
            )
            with urllib.request.urlopen(req, timeout=8) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                txt = data["candidates"][0]["content"]["parts"][0]["text"]
                txt = re.sub(r"^```json\s*|\s*```$", "", txt.strip())
                parsed = json.loads(txt)
                if isinstance(parsed, dict) and isinstance(parsed.get("patch"), dict):
                    parsed["provider"] = "gemini"
                    parsed["fallbackUsed"] = False
                    return parsed
        except Exception:
            pass
    return None


def analyze_and_propose_redesign(
    items: List[Dict[str, Any]],
    dimensions: Dict[str, float],
    openings: List[Dict[str, Any]],
    movement_id: Optional[str] = None,
    instruction: Optional[str] = None,
) -> Dict[str, Any]:
    resolved_mv = infer_movement_from_text(instruction or "", movement_id)
    prof = MOVEMENT_PROFILES.get(resolved_mv, MOVEMENT_PROFILES["scandinavian-modern"])
    validation = validate_layout_geometry(items, dimensions, openings)
    cur_score = score_layout(items, dimensions, openings, movement_id=resolved_mv)

    issues = [v["message"] for v in validation["violations"]]
    if cur_score["light"] < 88:
        issues.append("Natural daylight access is reduced near window openings.")
    if cur_score["movement"] < 88:
        issues.append("Furniture circulation paths or door swings are tighter than 0.90m.")
    if not issues:
        issues.append("Finish palette & accent lighting can be refined for stronger movement cohesion.")

    llm_prop = _try_llm_redesign(
        {
            "movement_id": resolved_mv,
            "dimensions": dimensions,
            "item_count": len(items),
            "issues": issues,
            "instruction": instruction or "",
        }
    )

    if llm_prop:
        patch = llm_prop.get("patch", {})
        patch["movementId"] = resolve_movement_id(patch.get("movementId") or resolved_mv)
        return {
            "id": f"redesign-{resolved_mv}",
            "title": str(llm_prop.get("title") or f"AI Redesign · {resolved_mv}"),
            "summary": str(llm_prop.get("summary") or "Harmonized layout, daylight, and movement finishes."),
            "issuesDetected": issues,
            "rationale": llm_prop.get("rationale") or cur_score.get("explanations", []),
            "patch": patch,
            "provider": llm_prop["provider"],
            "fallbackUsed": False,
        }

    return {
        "id": f"redesign-{resolved_mv}",
        "title": f"AI Interior Redesign ({resolved_mv.replace('-', ' ').title()})",
        "summary": "Resolves clearance bottlenecks, protects daylight beams, and aligns 60-30-10 wall, floor, and upholstery finishes.",
        "issuesDetected": issues,
        "rationale": [
            f"Envelope shifted to {prof['wall']} paired with {resolved_mv.replace('-', ' ')} material palette while preserving locked furniture.",
            *(cur_score.get("explanations") or []),
        ],
        "structuredReasoning": {
            "roomType": "living",
            "designStyle": resolved_mv.replace("-", " "),
            "designConcept": f"Coordinated {resolved_mv} composition balancing 60-30-10 palette harmony and valid walkable clearances.",
            "colourPalette": {"primary": [prof["wall"]], "secondary": [prof["primary"]], "accent": ["#B88940"]},
            "materials": ["Matte plaster", "Kiln-dried timber", "Woven upholstery"],
            "furnitureRecommendations": ["Dimension-validated hero piece matching circulation bounds"],
            "lightingRecommendations": ["2700K-3000K layered warm ambient + task illumination"],
            "spatialRelationships": cur_score.get("explanations") or [],
            "designProblems": issues,
            "improvementSuggestions": cur_score.get("explanations") or [],
            "reasoningSummary": f"Aligned envelope ({prof['wall']}) and functional clearances locally.",
        },
        "patch": {
            "movementId": resolved_mv,
            "wallColor": prof["wall"],
            "lightingHours": 17 if resolved_mv in {"renaissance", "victorian", "art-deco", "baroque", "traditional-indian", "modern-luxury"} else 13,
        },
        "provider": "deterministic-fallback",
        "fallbackUsed": True,
        "fallbackReason": "External AI keys unavailable; generated via deterministic spatial & colour-theory analyzer.",
    }


def evaluate_visual_render(
    items: List[Dict[str, Any]],
    dimensions: Dict[str, float],
    openings: List[Dict[str, Any]],
    movement_id: Optional[str] = None,
    consent_granted: bool = False,
) -> Dict[str, Any]:
    resolved_mv = resolve_movement_id(movement_id)
    cur_score = score_layout(items, dimensions, openings, movement_id=resolved_mv)
    total = int(cur_score.get("total", 84))
    return {
        "aestheticScore": total,
        "sufficient": total >= 80,
        "retryRecommended": total < 80,
        "critiqueFindings": cur_score.get("explainable", {}).get("explanations", []),
        "provider": "deterministic-fallback",
        "note": "Evaluated via deterministic spatial geometry & color rules." if not consent_granted else "Evaluated cleanly.",
    }
