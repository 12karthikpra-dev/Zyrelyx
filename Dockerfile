FROM python:3.11-slim

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    libgl1 \
    libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY backend ./backend
COPY ml ./ml
COPY data ./data

ENV BACKEND_HOST=0.0.0.0
ENV BACKEND_PORT=8000
ENV DEFAULT_DRIVE_FOLDER_ID=1u8GsKkzyfLp6TPnJb26pICr1FXTZ0z_Q

EXPOSE 8000

CMD ["uvicorn", "backend.main:app", "--host", "0.0.0.0", "--port", "8000"]
