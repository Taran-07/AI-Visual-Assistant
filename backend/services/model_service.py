import io, json, os, time
from pathlib import Path
import numpy as np
import tensorflow as tf
from PIL import Image
from model_def import build_model, greedy_decode

MODEL_DIR = Path(os.getenv("MODEL_DIR", Path(__file__).resolve().parents[2] / "deep-learning" / "saved_model"))


class ModelService:
    def __init__(self):
        self.ready, self.error = False, None

    def load(self):
        try:
            cfg = json.loads((MODEL_DIR / "config.json").read_text())
            self.vocab = json.loads((MODEL_DIR / "vocabulary.json").read_text())
            self.max_len = cfg["max_len"]
            self.model = build_model(cfg["vocab_size"], cfg["max_len"], cfg["units"], cfg["emb"], cfg["attention"])
            self.model.load_weights(str(MODEL_DIR / "caption_model.weights.h5"))
            base = tf.keras.applications.InceptionV3(include_top=False, weights="imagenet")
            self.encoder = tf.keras.Model(base.input, base.output)
            self.ready = True
        except Exception as e:  # trained files missing -> API reports it honestly
            self.error = f"Model not loaded from {MODEL_DIR}: {e}"

    def caption(self, data: bytes):
        if not self.ready:
            raise RuntimeError(self.error or "Model not loaded")
        t0 = time.time()
        img = Image.open(io.BytesIO(data)).convert("RGB").resize((299, 299))
        x = tf.keras.applications.inception_v3.preprocess_input(np.asarray(img, "float32")[None])
        f = np.array(self.encoder(x, training=False)).reshape(1, 64, 2048)
        text = greedy_decode(self.model, f, self.vocab, self.max_len)[0]
        return (text[:1].upper() + text[1:] + ".") if text else "No caption generated.", round(time.time() - t0, 2)


service = ModelService()
