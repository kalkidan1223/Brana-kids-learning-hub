# Student learning recommendation criteria

## Recommendation targets

Recommendations are lessons in the student's assigned, published course path. A revision recommendation should contain the curriculum skill that needs more practice. A challenge recommendation is the next accessible lesson or skill in that path. Locked lessons are never recommended.

## Evidence used

- Quiz question scores, graded by the server and linked to instructor-selected curriculum skills.
- Practice activity scores, graded by the server and linked to an instructor-selected skill.
- Lesson and resource progress to choose the next accessible step and avoid recommending completed work.

Video completion and lesson completion are evidence of progress only; they are not mastery scores. Pending teacher review, tracing, handwriting, speaking, and other manually reviewed work do not affect mastery until a teacher grades them. Client-reported scores are ignored.

## Initial thresholds

- **Needs more practice:** at least two distinct graded assessment attempts for the same skill, with a weighted mean below 60%.
- **Ready for a challenge:** at least two distinct graded attempts for the same skill, with a weighted mean of at least 85%.
- **Keep learning:** 60% to below 85%, or fewer than two graded attempts. Continue the normal course path without labeling the skill weak or mastered.

The mean is weighted by each question or activity's possible points. Multiple questions in one quiz are one assessment attempt for the evidence minimum. Repeated database updates to the same submission are one attempt.

When no instructor skill tags or sufficient scored evidence exist, the system recommends the next accessible lesson in the current course. It does not infer a weak skill from missing data.

If a skill tag is not available, the fallback can use the student's subject average only after at least two distinct graded quiz/activity attempts in that subject. Subject-level fallback can recommend more practice in that subject, but it cannot claim a particular skill is weak. Lesson progress selects the current course and next unlocked lesson; it is not treated as a score or mastery signal.

For a challenge, the student needs at least two attempts on the skill at 85% or higher. The system then recommends the next accessible lesson in the current course path. It does not skip locked lessons or mark the whole subject mastered.

## Model training gate

The separate sklearn training gate remains stricter: at least 30 time-ordered examples from at least five students, both outcome classes, and at least five examples per class, followed by student-grouped validation. These counts permit evaluation; they do not guarantee useful predictions. Until that gate is met, recommendations use the transparent rules above.

## Instructor approval and class-wide criteria

New recommendations are stored as `pending_review`; the student portal only returns `approved`, `started`, or completed recommendation history. An instructor can review recommendations for their assigned courses, choose a published lesson with matching grade, subject, and topic, and approve or reject. Approval records the instructor user ID, timestamp, optional note, and an audit event. Starting and completion also produce audit events.

Class-wide analysis is run for one assigned course at a time and separately by student section and curriculum topic. It requires at least five students with two distinct graded attempts each, and at least 40% of those assessed students below 60%. Only students below 60% receive a recommendation. Quiz response rows are aggregated by quiz attempt and topic; repeated snapshots of an activity submission count as one attempt.

When an individual topic has no matching published lesson, the system stores a teacher-only supplementary draft. Gemini is called only when `GEMINI_API_KEY` (or `GOOGLE_API_KEY`) and `GEMINI_MODEL` are configured. YouTube results require `YOUTUBE_DATA_API_KEY` and are searched with strict SafeSearch and the embeddable filter; the API then verifies the selected videos are public and embeddable. The model is instructed to return no links or titles. Gemini content and external videos remain instructor-only until approved. Without keys, the recommendation remains in review and an instructor can publish a tagged lesson or use the existing lesson selector.

Configure these variables in the backend environment to enable supplementary suggestions:

```env
GEMINI_API_KEY=...
GEMINI_MODEL=...
YOUTUBE_DATA_API_KEY=...
```

Apply the recommendation workflow migrations from `backend` in numeric order with `node scripts/run-migration.js 061`, then `062`, `063`, and `064`.

Synthetic learning rows remain in the separate AI service CSVs. They are not imported into PostgreSQL and are not used as production recommendation evidence.
