# Brana Kids Hub ML recommendation service

This service is separated from Express. Node remains responsible for identity,
authorization, PostgreSQL access, lesson eligibility, recommendation storage,
and lesson navigation. Python receives only per-subject performance features
and already-authorized lesson candidates; it never receives student IDs,
names, emails, passwords, or tokens.

## Model and target

The supervised target is `needs_practice`: the **next** assessment for a
student and subject scores below the project's existing 60% weak-area
threshold. Scores at or above 60% mean only that the existing weak-area rule
does not flag the result; they are not asserted to prove mastery.
`ML_STRUGGLE_THRESHOLD` can change that threshold for the school.
Training rows use only earlier assessment events for the same student and
subject. Features are prior mean score, prior latest score, prior score trend,
prior attempt count, grade code, and subject code. Student IDs are used only as
groups for validation and are never passed to the model.

The training script compares Logistic Regression and Random Forest pipelines.
It uses grouped holdout folds so one student's attempts cannot occur in both a
training and validation fold. It reports accuracy, precision, recall, and F1
for the selected model, and refuses to save an artifact unless the dataset has
at least 30 time-ordered examples, five distinct learners represented among
those examples, both target classes, and at least five examples of each class.
These are explicit operational gates: five groups allows grouped holdout
splits, and five examples per class avoids reporting class metrics from only
one or two records. They are not evidence of statistical reliability. The
admin readiness panel reports the gates and blocks training below them; passing
the gate still requires human review of the dataset and metrics.

The inference endpoint predicts struggle probability for a subject and ranks
Node-approved lessons using that probability plus TF-IDF similarity between
the student's learning needs and lesson title/description/objectives. Node
validates the returned lesson ID against the approved candidates before saving
it. Course sequencing, publication status, grade access, and prerequisites
remain application rules.

## Local setup

Use Python 3.10 or newer. From `backend/ai_service`:

```powershell
cd ..
node scripts/run-migration.js 050
node scripts/run-migration.js 051
node scripts/run-migration.js 052
cd ai_service
python -m venv .venv
.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
```

Migration 050 creates the append-only `student_assessment_events` ledger and
captures real quiz results plus graded activity submissions. Migration 052
preserves subject, grade, and topic snapshots so historic events remain usable
if curriculum content is later removed. Existing quiz
attempts are backfilled. Only the currently retained graded row can be
backfilled for activities that the old workflow overwrote; unavailable old
attempts are not fabricated. New grading/resubmission events are captured by
database triggers, so all existing Node submission routes feed the ML dataset
without changing their authorization or response behavior.

Set the same internal secret in the Node and Python environments. Do not use a
frontend-visible environment variable:

```text
ML_SERVICE_URL=http://127.0.0.1:8001
ML_SERVICE_TOKEN=<long-random-internal-secret>
ML_STRUGGLE_THRESHOLD=0.60
```

Export actual assessment events and attempt training:

```powershell
node export_training_data.js
python train_model.py
python -m unittest -v test_train_model.py
```

The exporter writes `data/training_events.csv`. This file contains numeric
student IDs only for group splitting; they are excluded from model features.
Keep it local and do not commit it. The admin portal's AI Recommendations page
shows assessment attempts, valid time-ordered examples, target classes, missing
fields, training gate reasons, model version, and the last successful training
date. If the script reports insufficient data, the model is not trained and
the Node recommender stores either `insufficient_data` or `rule_fallback` as
the recommendation source.

The training unit tests use only in-memory development fixtures to verify that
features are built from earlier attempts and student IDs are excluded from
predictive features. They do not write to PostgreSQL or report model metrics.

## Synthetic development data

Generate a repeatable, isolated train/test dataset from currently published
activities that the Node server's real activity grader can score:

```powershell
node generate_synthetic_data.js
```

The generator reads curriculum definitions from PostgreSQL and writes only CSV
files under `data/`; it never inserts student, parent, attempt, or progress rows
into the application database. It creates synthetic IDs rather than names or
login accounts. Default output is 500 synthetic profiles with 10 activity
attempts each, split by learner into 400 training profiles and 100 held-out
test profiles. Use `SYNTHETIC_STUDENTS`,
`SYNTHETIC_ATTEMPTS_PER_STUDENT`, `SYNTHETIC_TRAIN_FRACTION`, and
`SYNTHETIC_SEED` to change the repeatable development sample.

Only active, published activities with valid content that the existing server
grader can score are used. The current local curriculum produces 5,000 activity
attempts from two gradeable activities in KG1 English. It has no active quizzes
and no skill tags, so the generator correctly produces zero quiz attempts and
zero topic-labeled examples rather than inventing questions or objectives.
The profile and response CSVs are for development inspection; `*_train_events.csv`
and `*_test_events.csv` use the feature-input columns accepted by
`train_model.py`. All generated CSVs are ignored by Git.

To run an explicit synthetic experiment, first install the AI service
requirements, then point training and held-out evaluation at their separate
files and select an isolated artifact path:

```powershell
$env:ML_TRAINING_DATA = "data/synthetic_train_events.csv"
$env:ML_TEST_DATA = "data/synthetic_test_events.csv"
$env:ML_MODEL_PATH = "models/student_struggle_synthetic.joblib"
$env:ALLOW_SYNTHETIC_MODEL_TRAINING = "1"
python train_model.py
```

Synthetic training requires both the explicit opt-in and a separate held-out
synthetic learner set. It rejects mixed real/synthetic files and refuses to
write to the production artifact path. These experiments test the pipeline;
their metrics must not be presented as real-world recommendation accuracy or
used by the child portal as a production model.

After a successful training run, start inference separately:

```powershell
$env:ML_SERVICE_TOKEN = '<same-long-random-internal-secret>'
python -m uvicorn app:app --host 127.0.0.1 --port 8001
```

The service loads `models/student_struggle_v1.joblib` and reloads it when the
artifact changes. Training is an offline command; dashboard requests never
train or retrain the model. Retrain after collecting more real results by
re-exporting data and running `train_model.py` again. The saved artifact
contains the selected model, preprocessing pipeline, version, and actual
evaluation metrics.

## Current local data audit

At implementation time the configured database had three active students,
zero quiz attempts, one graded activity attempt, and only one learner with
scores. That produces zero valid time-ordered prediction examples because the
first score for a learner/topic cannot be used as a prior-history prediction
without leakage. It is not enough for the stated training/evaluation
safeguards, so no model or performance metrics are claimed. Until enough real
data exists, recommendations are marked `insufficient_data` or
`rule_fallback` in PostgreSQL and remain connected to the existing course
progression logic.

The current development environment does not have an executable Python
interpreter (`python.exe` is an inaccessible Windows app alias and `py` is not
installed). The Python service, training pipeline, and unit tests could not be
executed here. After installing Python and requirements, run the commands
above; the current one-event export should be rejected without creating a
model artifact.

# Isolated evidence recommendation endpoint

The Python service also exposes `POST /v2/recommendations/analyze`. It is an
isolated first-stage recommender: it accepts deidentified learner references,
graded attempts tagged to a topic, and the caller's list of content. Content is
considered only when `published` and `accessible` are both true and grade,
subject, and topic match exactly. It does not read or write the application
database and does not approve or assign recommendations.

The default policy requires two distinct attempts for an individual finding
(weighted score below 60%). A class finding requires at least five learners
with two attempts each, with at least 40% below 60%. Findings have
`pending_review` status and `approval_required: true`; an instructor must review
and approve them in a future application integration.

When no matching published content exists, the endpoint may search YouTube if
`YOUTUBE_DATA_API_KEY` is configured. It requests safe-search, embeddable videos
and checks that results are public and embeddable. Results are suggestions for
instructor review only. Without the key, the response reports
`youtube_search_status: "api_key_not_configured"`. Candidate presence is not
proof of curriculum fit or child suitability.

Example request (send `X-Internal-Token` using the configured
`ML_SERVICE_TOKEN`):

```json
{
  "students": [{
    "learner_ref": "opaque-reference",
    "section": "KG1-A",
    "attempts": [
      {"attempt_id":"a1","topic_id":12,"topic_name":"Letter A","subject_code":"ENG","subject_name":"English","grade_code":"KG1","score":2,"maximum_score":10,"assessed_at":"2026-12-01T10:00:00Z"},
      {"attempt_id":"a2","topic_id":12,"topic_name":"Letter A","subject_code":"ENG","subject_name":"English","grade_code":"KG1","score":3,"maximum_score":10,"assessed_at":"2026-12-03T10:00:00Z"}
    ]
  }],
  "content": [],
  "include_youtube": true
}
```

Run the isolated service from this folder with `uvicorn app:app --port 8001`.
The legacy Node application is not connected to this endpoint in this stage.

