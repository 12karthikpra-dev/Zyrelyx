# Room reference training

Download your movement images with the existing Drive training screen. Create a CSV alongside the downloaded folders with columns path,movement,room_id. Paths are relative to the CSV. Use movement IDs from frontend/src/data/movements.ts such as art-deco. Assign all views, crops and edits of the same room the same room_id. Inspect near duplicates before splitting.

Install requirements.txt, then run `python -m ml.style_reference manifest.csv` from the repository root. The trainer prints three-fold out-of-room macro F1 and balanced accuracy before fitting the serving ensemble. Inspect these on your actual references. Exact repeated files are removed. Shallow bootstrap trees use regional color and edge features. Results describe visual resemblance, not furniture preference or physical fit.

Start FastAPI and the frontend as in README.md. On Layout alternatives choose a reference photo to apply the predicted movement to the previews and editor. Geometry and clearance still use the floor-plan pipeline. For preference learning collect designer comparisons between arrangements for the same measured room.
