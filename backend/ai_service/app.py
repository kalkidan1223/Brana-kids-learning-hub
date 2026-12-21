"""Protected inference service for Brana Kids Hub recommendations."""

from __future__ import annotations

import hmac
import os
from pathlib import Path
from threading import Lock
from typing import Any
from urllib.parse import urlencode
from urllib.request import urlopen

import joblib
import pandas as pd
from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel, Field
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity
from recommendation_engine import AnalyzeRequest, analyze_evidence

APP_DIR = Path(__file__).resolve().parent
BACKEND_ENV_PATH = APP_DIR.parent / ".env"


def load_backend_env() -> None:
    """Load missing service settings from backend/.env without overriding shell env."""
    if not BACKEND_ENV_PATH.is_file():
        return
    for raw_line in BACKEND_ENV_PATH.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        name, value = line.split("=", 1)
        name, value = name.strip(), value.strip()
        if name in {"ML_SERVICE_TOKEN", "ML_MODEL_PATH", "YOUTUBE_DATA_API_KEY"}:
            if len(value) >= 2 and value[0] == value[-1] and value[0] in {"'", '"'}:
                value = value[1:-1]
            os.environ.setdefault(name, value)


load_backend_env()
MODEL_PATH = Path(os.getenv("ML_MODEL_PATH", APP_DIR / "models" / "student_struggle_v1.joblib"))
FEATURE_COLUMNS = [
    "grade_code",
    "subject_code",
    "prior_average_score",
    "prior_latest_score",
    "prior_score_trend",
    "prior_attempt_count",
]
try:
    STRUGGLE_THRESHOLD = float(os.getenv("ML_STRUGGLE_THRESHOLD", "0.60"))
except ValueError:
    STRUGGLE_THRESHOLD = 0.60
if not 0 < STRUGGLE_THRESHOLD < 1:
    STRUGGLE_THRESHOLD = 0.60

app = FastAPI(title="Brana Kids Hub ML Service", version="1.0.0")
_model_lock = Lock()
_model_cache: dict[str, Any] | None = None
_model_mtime: float | None = None


class SubjectHistory(BaseModel):
    subject_code: str
    subject_name: str
    grade_code: str
    prior_average_score: float = Field(ge=0, le=1)
    prior_latest_score: float = Field(ge=0, le=1)
    prior_score_trend: float = Field(ge=-1, le=1)
    prior_attempt_count: int = Field(ge=1)


class EligibleLesson(BaseModel):
    lesson_id: int
    course_id: int
    title: str
    description: str | None = None
    subject_code: str
    subject_name: str
    grade_code: str
    objectives: list[str] = Field(default_factory=list)


class RecommendationRequest(BaseModel):
    performance_history: list[SubjectHistory] = Field(default_factory=list)
    eligible_lessons: list[EligibleLesson] = Field(default_factory=list, max_length=500)


class YouTubeSearchRequest(BaseModel):
    grade_code: str = Field(min_length=1, max_length=60)
    subject_name: str = Field(min_length=1, max_length=160)
    topic_name: str = Field(min_length=1, max_length=200)


def require_internal_token(x_internal_token: str | None = Header(default=None)) -> None:
    configured = os.getenv("ML_SERVICE_TOKEN", "")
    if not configured or not x_internal_token or not hmac.compare_digest(configured, x_internal_token):
        raise HTTPException(status_code=401, detail="Internal service authorization failed")


def load_model() -> dict[str, Any] | None:
    global _model_cache, _model_mtime
    if not MODEL_PATH.is_file():
        _model_cache = None
        _model_mtime = None
        return None

    mtime = MODEL_PATH.stat().st_mtime
    if _model_cache is not None and _model_mtime == mtime:
        return _model_cache

    with _model_lock:
        if _model_cache is not None and _model_mtime == mtime:
            return _model_cache
        bundle = joblib.load(MODEL_PATH)
        if not isinstance(bundle, dict) or "pipeline" not in bundle or "model_version" not in bundle:
            raise RuntimeError("The saved model artifact has an unsupported format")
        _model_cache = bundle
        _model_mtime = mtime
        return bundle


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/internal/status", dependencies=[Depends(require_internal_token)])
def model_status() -> dict[str, Any]:
    bundle = load_model()
    if not bundle:
        return {
            "status": "not_trained",
            "model_available": False,
            "model_version": None,
            "metrics": None,
            "trained_at": None,
        }
    return {
        "status": "trained",
        "model_available": True,
        "model_version": bundle["model_version"],
        "metrics": bundle.get("evaluation_metrics"),
        "trained_at": bundle.get("trained_at"),
    }


@app.post("/v1/predict-and-recommend", dependencies=[Depends(require_internal_token)])
def predict_and_recommend(payload: RecommendationRequest) -> dict[str, Any]:
    bundle = load_model()
    if not bundle:
        return {
            "model_available": False,
            "model_version": None,
            "predictions": [],
            "ranked_lessons": [],
        }
    if not payload.performance_history or not payload.eligible_lessons:
        return {
            "model_available": True,
            "model_version": bundle["model_version"],
            "predictions": [],
            "ranked_lessons": [],
        }

    history_by_key = {
        (item.subject_code, item.grade_code): item.model_dump()
        for item in payload.performance_history
    }
    eligible_with_history = [
        lesson for lesson in payload.eligible_lessons
        if (lesson.subject_code, lesson.grade_code) in history_by_key
    ]
    if not eligible_with_history:
        return {
            "model_available": True,
            "model_version": bundle["model_version"],
            "predictions": [],
            "ranked_lessons": [],
        }

    rows = []
    for lesson in eligible_with_history:
        history = history_by_key[(lesson.subject_code, lesson.grade_code)]
        rows.append({column: history[column] for column in FEATURE_COLUMNS})

    pipeline = bundle["pipeline"]
    probabilities = pipeline.predict_proba(pd.DataFrame(rows, columns=FEATURE_COLUMNS))
    classes = list(pipeline.classes_)
    struggle_column = classes.index(1)
    struggle_probabilities = probabilities[:, struggle_column]

    documents = [
        " ".join(filter(None, [
            lesson.subject_name,
            lesson.subject_code,
            lesson.grade_code,
            lesson.title,
            lesson.description or "",
            " ".join(lesson.objectives),
        ]))
        for lesson in eligible_with_history
    ]
    risk_subjects = sorted(
        payload.performance_history,
        key=lambda item: item.prior_average_score,
    )
    need_terms = " ".join(
        f"{item.subject_name} {item.subject_code} {item.grade_code} practice review explanation"
        for item in risk_subjects[:3]
    )
    vectorizer = TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True)
    vectors = vectorizer.fit_transform([need_terms, *documents])
    similarities = cosine_similarity(vectors[0:1], vectors[1:]).ravel()

    ranked = []
    prediction_by_key: dict[tuple[str, str], float] = {}
    for lesson, probability, similarity in zip(
        eligible_with_history, struggle_probabilities, similarities, strict=True
    ):
        key = (lesson.subject_code, lesson.grade_code)
        prediction_by_key[key] = float(probability)
        relevance = float(0.8 * probability + 0.2 * similarity)
        ranked.append({
            "lesson_id": lesson.lesson_id,
            "content_type": "lesson",
            "subject_code": lesson.subject_code,
            "struggle_probability": round(float(probability), 6),
            "content_similarity": round(float(similarity), 6),
            "recommendation_score": round(relevance, 6),
            "recommendation_type": "revision" if probability >= STRUGGLE_THRESHOLD else "next_step",
        })
    ranked.sort(key=lambda item: (-item["recommendation_score"], item["lesson_id"]))

    predictions = [
        {
            "subject_code": item.subject_code,
            "grade_code": item.grade_code,
            "struggle_probability": round(
                prediction_by_key[(item.subject_code, item.grade_code)], 6
            ),
        }
        for item in payload.performance_history
        if (item.subject_code, item.grade_code) in prediction_by_key
    ]
    return {
        "model_available": True,
        "model_version": bundle["model_version"],
        "predictions": predictions,
        "ranked_lessons": ranked,
    }


def search_youtube_candidates(query: str, api_key: str, limit: int = 3) -> list[dict[str, Any]]:
    """Return only public, embeddable YouTube videos for an instructor to review."""
    def get_json(url: str, params: dict[str, Any]) -> dict[str, Any]:
        request_url = f"{url}?{urlencode(params)}"
        with urlopen(request_url, timeout=8) as response:
            import json
            return json.loads(response.read().decode("utf-8"))

    found = get_json("https://www.googleapis.com/youtube/v3/search", {
        "part": "snippet", "type": "video", "q": query,
        "maxResults": min(max(limit, 1), 5), "safeSearch": "strict",
        "videoEmbeddable": "true", "key": api_key,
    }).get("items", [])
    ids = [item.get("id", {}).get("videoId") for item in found]
    ids = [video_id for video_id in ids if video_id]
    if not ids:
        return []
    verified = get_json("https://www.googleapis.com/youtube/v3/videos", {
        "part": "status,snippet", "id": ",".join(ids), "key": api_key,
    }).get("items", [])
    output = []
    for item in verified:
        status = item.get("status", {})
        snippet = item.get("snippet", {})
        video_id = item.get("id")
        if status.get("privacyStatus") != "public" or not status.get("embeddable") or not video_id:
            continue
        output.append({
            "video_id": video_id,
            "title": snippet.get("title", "YouTube learning video"),
            "description": snippet.get("description", "")[:1000],
            "url": f"https://www.youtube.com/watch?v={video_id}",
            "channel_title": snippet.get("channelTitle"),
            "source": "youtube_data_api",
            "verified_public": True,
            "verified_embeddable": True,
            "status": "pending_review",
            "approval_required": True,
        })
    return output


@app.post("/v2/recommendations/youtube-candidates", dependencies=[Depends(require_internal_token)])
def youtube_candidates(payload: YouTubeSearchRequest) -> dict[str, Any]:
    api_key = os.getenv("YOUTUBE_DATA_API_KEY", "")
    if not api_key:
        return {"status": "api_key_not_configured", "candidates": []}
    query = f"{payload.topic_name} {payload.subject_name} grade {payload.grade_code} educational lesson for children"
    try:
        return {"status": "ok", "candidates": search_youtube_candidates(query, api_key)}
    except Exception:
        return {"status": "temporarily_unavailable", "candidates": []}


@app.post("/v2/recommendations/analyze", dependencies=[Depends(require_internal_token)])
def analyze_recommendations(payload: AnalyzeRequest) -> dict[str, Any]:
    """Analyze deidentified evidence and propose content for instructor approval."""
    result = analyze_evidence(payload)
    api_key = os.getenv("YOUTUBE_DATA_API_KEY", "")
    missing_content = [item for item in result["individual_recommendations"] if not item["matching_content"]]
    if payload.include_youtube and api_key:
        for item in missing_content:
            topic = item["topic"]
            query = f"{topic['topic_name']} {topic['subject_name']} grade {topic['grade_code']} educational lesson"
            try:
                item["youtube_candidates"] = search_youtube_candidates(query, api_key)
            except Exception:
                # External search is optional; never fail student evidence analysis.
                item["youtube_candidates"] = []
                item["youtube_search_status"] = "temporarily_unavailable"
    elif payload.include_youtube:
        for item in missing_content:
            item["youtube_candidates"] = []
            item["youtube_search_status"] = "api_key_not_configured"
    return result
