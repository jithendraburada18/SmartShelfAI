"""Semantic search service using Hugging Face embeddings + FAISS when available,
with a lightweight TF-IDF cosine similarity fallback for offline/minimal installs.
"""

from typing import Any, Dict, List, Tuple

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from app.config import get_settings


class SemanticIndex:
    """Indexes product and recipe texts for semantic similarity queries."""

    def __init__(self) -> None:
        self._hf_model = None
        self._faiss = None
        self._backend_name = "tfidf-cosine"
        self._try_load_hf_faiss()

    def _try_load_hf_faiss(self) -> None:
        try:
            import faiss  # type: ignore
            from sentence_transformers import SentenceTransformer  # type: ignore

            model_name = get_settings().hf_embedding_model
            self._hf_model = SentenceTransformer(model_name)
            self._faiss = faiss
            self._backend_name = f"huggingface:{model_name}+faiss"
        except Exception:
            self._hf_model = None
            self._faiss = None
            self._backend_name = "tfidf-cosine"

    @property
    def backend_name(self) -> str:
        return self._backend_name

    def rank_documents(
        self,
        query: str,
        documents: List[Dict[str, Any]],
        text_key: str = "text",
        top_k: int = 5,
    ) -> List[Tuple[Dict[str, Any], float]]:
        if not documents or not query.strip():
            return []

        corpus = [str(d.get(text_key, "")) for d in documents]

        if self._hf_model is not None and self._faiss is not None:
            doc_vecs = self._hf_model.encode(corpus, normalize_embeddings=True)
            q_vec = self._hf_model.encode([query], normalize_embeddings=True)
            doc_vecs = np.asarray(doc_vecs, dtype="float32")
            q_vec = np.asarray(q_vec, dtype="float32")
            index = self._faiss.IndexFlatIP(doc_vecs.shape[1])
            index.add(doc_vecs)
            scores, indices = index.search(q_vec, min(top_k, len(documents)))
            ranked = []
            for idx, score in zip(indices[0], scores[0]):
                if idx >= 0:
                    ranked.append((documents[int(idx)], round(float(score), 4)))
            return ranked

        vectorizer = TfidfVectorizer(ngram_range=(1, 2), stop_words="english")
        matrix = vectorizer.fit_transform(corpus + [query])
        sims = cosine_similarity(matrix[-1], matrix[:-1]).flatten()
        top_indices = np.argsort(-sims)[:top_k]
        return [
            (documents[int(i)], round(float(sims[int(i)]), 4))
            for i in top_indices
            if sims[int(i)] > 0
        ]


_semantic_index: SemanticIndex | None = None


def get_semantic_index() -> SemanticIndex:
    global _semantic_index
    if _semantic_index is None:
        _semantic_index = SemanticIndex()
    return _semantic_index
