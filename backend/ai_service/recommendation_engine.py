"""Evidence-first recommendation decisions for instructor review."""

from __future__ import annotations

from collections import defaultdict
from typing import Any

from pydantic import BaseModel, Field

WEAK_THRESHOLD = 0.60
CHALLENGE_THRESHOLD = 0.85
MIN_INDIVIDUAL_ATTEMPTS = 1
MIN_CLASS_ATTEMPTS = 2
MIN_CLASS_LEARNERS = 5
MIN_CLASS_SHARE = 0.40


class AssessmentAttempt(BaseModel):
    attempt_id: str = Field(min_length=1, max_length=120)
    topic_id: int = Field(gt=0)
    topic_name: str = Field(min_length=1, max_length=200)
    subject_code: str = Field(min_length=1, max_length=60)
    subject_name: str = Field(min_length=1, max_length=160)
    grade_code: str = Field(min_length=1, max_length=60)
    score: float = Field(ge=0)
    maximum_score: float = Field(gt=0)
    assessed_at: str


class StudentEvidence(BaseModel):
    learner_ref: str = Field(min_length=1, max_length=120)
    section: str = Field(default="", max_length=80)
    attempts: list[AssessmentAttempt] = Field(default_factory=list, max_length=500)


class CandidateContent(BaseModel):
    content_id: int = Field(gt=0)
    content_type: str = Field(pattern="^(lesson|material|video|activity|quiz)$")
    title: str = Field(min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=3000)
    grade_code: str
    subject_code: str
    topic_ids: list[int] = Field(default_factory=list, max_length=100)
    published: bool
    accessible: bool
    url: str | None = Field(default=None, max_length=2048)


class AnalyzeRequest(BaseModel):
    students: list[StudentEvidence] = Field(default_factory=list, max_length=10000)
    content: list[CandidateContent] = Field(default_factory=list, max_length=5000)
    include_youtube: bool = True


def _weighted_topic_summary(student: StudentEvidence) -> dict[int, dict[str, Any]]:
    by_topic: dict[int, list[AssessmentAttempt]] = defaultdict(list)
    seen_attempts: set[tuple[int, str]] = set()
    for attempt in student.attempts:
        key = (attempt.topic_id, attempt.attempt_id)
        if key in seen_attempts:
            continue
        seen_attempts.add(key)
        by_topic[attempt.topic_id].append(attempt)

    summaries: dict[int, dict[str, Any]] = {}
    for topic_id, attempts in by_topic.items():
        possible = sum(item.maximum_score for item in attempts)
        earned = sum(min(item.score, item.maximum_score) for item in attempts)
        first = attempts[0]
        summaries[topic_id] = {
            "topic_id": topic_id,
            "topic_name": first.topic_name,
            "subject_code": first.subject_code,
            "subject_name": first.subject_name,
            "grade_code": first.grade_code,
            "attempt_count": len(attempts),
            "weighted_average": earned / possible if possible else None,
        }
    return summaries


def analyze_evidence(payload: AnalyzeRequest) -> dict[str, Any]:
    """Create evidence-backed individual and class-wide review candidates."""
    content = [item for item in payload.content if item.published and item.accessible]
    summaries = {student.learner_ref: _weighted_topic_summary(student) for student in payload.students}
    recommendations: list[dict[str, Any]] = []

    for student in payload.students:
        for topic in summaries[student.learner_ref].values():
            attempts = topic["attempt_count"]
            average = topic["weighted_average"]
            if attempts < MIN_INDIVIDUAL_ATTEMPTS or average is None or average >= WEAK_THRESHOLD:
                continue
            matching = [item for item in content if
                        item.grade_code == topic["grade_code"] and
                        item.subject_code == topic["subject_code"] and
                        topic["topic_id"] in item.topic_ids]
            recommendations.append({
                "scope": "individual",
                "learner_ref": student.learner_ref,
                "section": student.section,
                "topic": topic,
                "basis": "graded_attempt_below_threshold",
                "matching_content": [item.model_dump() for item in matching],
                "status": "pending_review",
                "approval_required": True,
            })

    cohorts: dict[tuple[str, str, str, int, str], dict[str, dict[str, Any]]] = defaultdict(dict)
    for student in payload.students:
        for topic in summaries[student.learner_ref].values():
            if topic["attempt_count"] >= MIN_CLASS_ATTEMPTS:
                cohort_topic = {**topic, "learner_ref": student.learner_ref}
                cohorts[(student.section, topic["grade_code"], topic["subject_code"],
                         topic["topic_id"], topic["topic_name"])][student.learner_ref] = cohort_topic

    class_findings = []
    for (section, grade_code, subject_code, topic_id, _topic_name), learners in cohorts.items():
        assessed = list(learners.values())
        if len(assessed) < MIN_CLASS_LEARNERS:
            continue
        struggling = [item for item in assessed if item["weighted_average"] < WEAK_THRESHOLD]
        share = len(struggling) / len(assessed)
        if share < MIN_CLASS_SHARE:
            continue
        exemplar = assessed[0]
        matching = [item for item in content if
                    item.grade_code == grade_code and
                    item.subject_code == subject_code and topic_id in item.topic_ids]
        class_findings.append({
            "scope": "class_wide", "section": section,
            "subject_code": subject_code, "topic": exemplar,
            "assessed_learners": len(assessed), "struggling_learners": len(struggling),
            "struggling_share": share,
            "eligible_learner_refs": [item["learner_ref"] for item in struggling],
            "matching_content": [item.model_dump() for item in matching],
            "status": "pending_review", "approval_required": True,
        })

    return {
        "decision_engine": "python_evidence_rules",
        "trained_model_used": False,
        "thresholds": {
            "weak_score_below": WEAK_THRESHOLD,
            "min_attempts_per_topic": MIN_INDIVIDUAL_ATTEMPTS,
            "min_class_attempts_per_topic": MIN_CLASS_ATTEMPTS,
            "min_class_learners": MIN_CLASS_LEARNERS,
            "min_class_struggling_share": MIN_CLASS_SHARE,
        },
        "individual_recommendations": recommendations,
        "class_wide_findings": class_findings,
        "status": "pending_review",
    }
