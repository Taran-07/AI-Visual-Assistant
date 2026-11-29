"""Shared model definition. Same code is used in the Colab notebook and the API."""
import numpy as np
import tensorflow as tf
from tensorflow.keras import layers as L, Model


def build_model(vocab_size, max_len, units=512, emb=256, attention=True, feat_shape=(64, 2048)):
    img = L.Input(feat_shape, name="img_feats")           # 8x8 InceptionV3 grid -> 64 regions
    tok = L.Input((max_len,), dtype="int32", name="tokens")
    v = L.Dense(units, activation="relu")(img)             # project region features
    g = L.Dense(units, activation="tanh")(L.GlobalAveragePooling1D()(v))  # global image vector
    x = L.Dropout(0.3)(L.Embedding(vocab_size, emb)(tok))
    h = L.LSTM(units, return_sequences=True)(x, initial_state=[g, g])
    if attention:                                          # words attend to image regions
        ctx = L.Attention()([h, v])
        h = L.Dense(units, activation="relu")(L.Concatenate()([h, ctx]))
    h = L.Dropout(0.3)(h)
    return Model([img, tok], L.Dense(vocab_size)(h))


def greedy_decode(model, feats, vocab, max_len, chunk=128):
    """Batched greedy decoding. feats: (N,64,2048). Returns list of caption strings."""
    w2i = {w: i for i, w in enumerate(vocab)}
    start, end = w2i["startseq"], w2i["endseq"]
    out = []
    for s in range(0, len(feats), chunk):
        f = feats[s:s + chunk].astype("float32")
        n = len(f)
        toks = np.zeros((n, max_len), "int32")
        toks[:, 0] = start
        done = np.zeros(n, bool)
        for t in range(max_len - 1):
            logits = np.array(model([f, toks], training=False))[:, t]
            logits[:, 0] = -1e9   # never emit padding
            logits[:, 1] = -1e9   # never emit [UNK]
            nxt = logits.argmax(-1)
            nxt[done] = 0
            toks[:, t + 1] = nxt
            done |= nxt == end
            if done.all():
                break
        for row in toks:
            words = []
            for i in row[1:]:
                if i in (0, end):
                    break
                words.append(vocab[i])
            out.append(" ".join(words))
    return out
