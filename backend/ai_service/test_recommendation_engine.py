import unittest

from recommendation_engine import AnalyzeRequest, AssessmentAttempt, analyze_evidence


def attempt(attempt_id, score, topic_id=3, grade="G1", subject="ENG"):
    return {
        "attempt_id": attempt_id, "topic_id": topic_id, "topic_name": "Letter A",
        "subject_code": subject, "subject_name": "English", "grade_code": grade,
        "score": score, "maximum_score": 10, "assessed_at": "2026-01-01T00:00:00Z",
    }


class RecommendationEngineTests(unittest.TestCase):
    def test_individual_requires_two_distinct_attempts_and_uses_weighted_score(self):
        payload = AnalyzeRequest(students=[
            {"learner_ref": "opaque-1", "attempts": [attempt("a", 2), attempt("b", 10)]},
            {"learner_ref": "opaque-2", "attempts": [attempt("one", 1)]},
        ])
        result = analyze_evidence(payload)
        self.assertEqual(result["individual_recommendations"], [])
        payload.students[0].attempts.append(AssessmentAttempt.model_validate(attempt("c", 1)))
        result = analyze_evidence(payload)
        self.assertEqual(len(result["individual_recommendations"]), 1)
        self.assertAlmostEqual(result["individual_recommendations"][0]["topic"]["weighted_average"], 13 / 30)

    def test_duplicate_attempt_id_is_not_counted_twice(self):
        student = {"learner_ref": "opaque-1", "attempts": [attempt("same", 0), attempt("same", 0)]}
        self.assertEqual(analyze_evidence(AnalyzeRequest(students=[student]))["individual_recommendations"], [])

    def test_only_published_accessible_exact_grade_subject_topic_content_matches(self):
        student = {"learner_ref": "opaque-1", "attempts": [attempt("a", 0), attempt("b", 1)]}
        content = [
            {"content_id": 1, "content_type": "lesson", "title": "Valid", "grade_code": "G1",
             "subject_code": "ENG", "topic_ids": [3], "published": True, "accessible": True},
            {"content_id": 2, "content_type": "lesson", "title": "Draft", "grade_code": "G1",
             "subject_code": "ENG", "topic_ids": [3], "published": False, "accessible": True},
            {"content_id": 3, "content_type": "lesson", "title": "Wrong grade", "grade_code": "G2",
             "subject_code": "ENG", "topic_ids": [3], "published": True, "accessible": True},
            {"content_id": 4, "content_type": "lesson", "title": "Wrong topic", "grade_code": "G1",
             "subject_code": "ENG", "topic_ids": [4], "published": True, "accessible": True},
        ]
        result = analyze_evidence(AnalyzeRequest(students=[student], content=content))
        self.assertEqual([x["content_id"] for x in result["individual_recommendations"][0]["matching_content"]], [1])

    def test_class_finding_needs_five_and_only_lists_struggling_refs(self):
        students = []
        for index in range(5):
            score = 1 if index < 2 else 9
            students.append({"learner_ref": f"learner-{index}", "section": "A",
                             "attempts": [attempt(f"{index}-a", score), attempt(f"{index}-b", score)]})
        result = analyze_evidence(AnalyzeRequest(students=students))
        self.assertEqual(len(result["class_wide_findings"]), 1)
        finding = result["class_wide_findings"][0]
        self.assertEqual(finding["eligible_learner_refs"], ["learner-0", "learner-1"])
        self.assertTrue(finding["approval_required"])
        self.assertEqual(finding["status"], "pending_review")


if __name__ == "__main__":
    unittest.main()
