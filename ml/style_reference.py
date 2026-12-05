"""Train with python -m ml.style_reference manifest.csv (path,movement,room_id)."""
import csv
import hashlib
import sys
from pathlib import Path

import cv2
import joblib
import numpy as np
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import balanced_accuracy_score, f1_score
from sklearn.model_selection import StratifiedGroupKFold
from backend.config import MODELS_DIR


def features(raw):
    image = cv2.imdecode(np.frombuffer(raw, np.uint8), cv2.IMREAD_COLOR)
    if image is None:
        raise ValueError("Unreadable reference image")
    image = cv2.resize(image, (128, 128), interpolation=cv2.INTER_AREA)
    hsv = cv2.cvtColor(image, cv2.COLOR_BGR2HSV)
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    edges = cv2.Canny(gray, 60, 140)
    values = []
    for row in range(0, 128, 64):
        for col in range(0, 128, 64):
            tile = hsv[row:row+64, col:col+64]
            hist = cv2.calcHist([tile], [0, 1, 2], None, [12, 3, 3], [0, 180, 0, 256, 0, 256])
            values.extend((hist / tile.shape[0] / tile.shape[1]).ravel())
            values.append(edges[row:row+64, col:col+64].mean() / 255)
    return values


def train(manifest):
    x, labels, groups = [], [], []
    seen = {}
    with manifest.open(encoding="utf-8-sig", newline="") as stream:
        for row in csv.DictReader(stream):
            raw = (manifest.parent / row["path"]).read_bytes()
            key = hashlib.sha256(raw).hexdigest()
            label, group = row["movement"].strip(), row["room_id"].strip()
            if not label or not group:
                raise ValueError("Every reference needs a movement and room ID")
            if key in seen:
                if seen[key] != (label, group):
                    raise ValueError("Duplicate image has inconsistent labels or room IDs")
                continue
            seen[key] = label, group
            x.append(features(raw))
            labels.append(label)
            groups.append(group)
    x, y = np.array(x), np.array(labels)
    classes = set(labels)
    if len(classes) < 2 or any(len({g for l, g in zip(labels, groups) if l == c}) < 3 for c in classes):
        raise ValueError("Supply at least two movements with three independent rooms each")
    model = RandomForestClassifier(n_estimators=160, max_depth=6, min_samples_leaf=2,
                                   bootstrap=True, class_weight="balanced", random_state=42)
    predicted = y.copy()
    for tr, te in StratifiedGroupKFold(3, shuffle=True, random_state=42).split(x, y, groups):
        if set(y[tr]) != classes:
            raise ValueError("Training fold lacks a movement. Add independent rooms.")
        predicted[te] = model.fit(x[tr], y[tr]).predict(x[te])
    print("Held-out-room macro F1:", f1_score(y, predicted, average="macro"))
    print("Balanced accuracy:", balanced_accuracy_score(y, predicted))
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    model.fit(x, y)
    output = MODELS_DIR / "movement.joblib"
    temporary = output.with_suffix(".tmp")
    joblib.dump(model, temporary)
    temporary.replace(output)


if __name__ == "__main__":
    train(Path(sys.argv[1]))
