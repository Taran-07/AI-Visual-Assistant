# AI Visual Assistant – Image Caption Generator (CNN + LSTM + Attention)

Full-stack project: Colab training notebook, FastAPI backend, React + Tailwind frontend, final PPT.

```
AI-Visual-Assistant/
├── deep-learning/notebooks/image_caption_training.ipynb   # run in Google Colab (GPU)
├── deep-learning/saved_model/                             # put exported files here (step 2)
├── backend/    (FastAPI)      └── frontend/   (React + Vite + Tailwind)
└── Image_Caption_Generator_Final_PPT.pptx
```

## Run order
1. **Train** – open the notebook in Colab, set Runtime = GPU, Run all. It downloads Flickr8k, trains the CNN+LSTM baseline and the CNN+Attention+LSTM model, prints BLEU-1..4, and downloads `saved_model.zip`, `metrics.json`, `loss_curves.png`, `sample_captions.png`.
2. **Install model** – unzip `saved_model.zip` into `deep-learning/saved_model/` (needs `caption_model.weights.h5`, `vocabulary.json`, `config.json`).
3. **Backend**
   ```
   cd backend && python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
   pip install -r requirements.txt
   uvicorn main:app --reload --port 8000
   ```
   Open http://localhost:8000/docs. `GET /api/health` shows `model_ready: true` when the model loaded. First start downloads InceptionV3 ImageNet weights (~85 MB, needs internet).
4. **Frontend**
   ```
   cd frontend && cp .env.example .env && npm install && npm run dev
   ```
   Open http://localhost:5173.

Until step 2 is done the API returns 503 "Model not loaded" and the site shows a banner. It never fakes captions.

## API
POST /api/auth/register · POST /api/auth/login · POST /api/caption/generate (guest or logged in) · GET /api/caption/history · GET /api/caption/{id} · GET /api/caption/{id}/image · DELETE /api/caption/{id} · GET /api/user/profile · GET /api/health

## Deploy
- Frontend → Vercel (root `frontend`, env `VITE_API_URL=https://<your-backend>`).
- Backend → Render (root `backend`, start `uvicorn main:app --host 0.0.0.0 --port $PORT`, env `JWT_SECRET`, `CORS_ORIGINS=https://<your-vercel-app>`). Include the `deep-learning/saved_model` files; TensorFlow needs ~1 GB RAM, so check the free-tier limit. SQLite and uploads reset on free hosts that have no disk.
- Don't commit the dataset or large model files to a public repo; check the Flickr8k licence before showing its images publicly.

## For the report
Compare both models (BLEU, loss curves), show 10-15 test captions with right and wrong cases, report seconds per caption. Captions are AI predictions: present the site as assistive, not guaranteed.
