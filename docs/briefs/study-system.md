# Null Notes — Study System Brief

## 1. Vision

Transform Null Notes from a note-taking application into an integrated university learning environment.

The system turns lecture materials into structured lecture notes and subsequently into interactive study materials. It supports the entire learning process, from importing course content to preparing for examinations.

**Core workflow:**

```text
Lecture Materials
       ↓
Content Extraction
       ↓
AI Lecture Notes
       ↓
Human Review & Approval
       ↓
Study Material Generation
       ↓
Human Review & Approval
       ↓
Practice & Evaluation
       ↓
Concept Mastery & Exam Preparation
```

The system should minimize repetitive manual work while maximizing actual learning efficiency.

## 2. Target audience and scope

- Initially designed for university-level Computer Science.
- Adaptable to all CS subjects, including theoretical and practical disciplines.
- Support different teaching styles and course structures.
- Remain extensible to other academic disciplines.

Examples of supported subjects:

- Programming and software engineering.
- Algorithms and data structures.
- Mathematics and discrete mathematics.
- Logic and computability.
- Computer architecture.
- Operating systems.
- Databases and networks.
- Theoretical computer science.

## 3. Material ingestion

Support multiple sources of lecture information:

- PDF lecture slides.
- PowerPoint presentations.
- Personal lecture notes.
- Lecture recordings.
- Transcripts.
- Additional documents and reference materials.

Requirements:

- Extract text, mathematical notation, code and diagrams.
- Preserve source structure and slide references.
- Associate supplemental materials with their corresponding lectures.
- Distinguish lecturer-provided information from personal notes and AI-generated explanations.
- Handle incomplete or ambiguous source material without inventing information.

## 4. AI lecture note generation

Transform imported materials into structured, understandable lecture notes.

**Default detail level: Balanced**

Generated notes should:

- Explain concepts instead of simply summarizing slides.
- Preserve definitions, formulas, algorithms and important details.
- Include useful examples and explanations.
- Organize information into logical sections.
- Preserve mathematical notation and code formatting.
- Reference original slides and source materials.
- Identify ambiguities and missing context.

Notes must remain editable using the existing Tiptap editor.

AI-generated notes are drafts until explicitly approved by the user.

## 5. Study material generation

Generate five complementary types of study materials.

| Type              | Purpose                                        |
| ----------------- | ---------------------------------------------- |
| Active recall     | Reconstruct and explain knowledge from memory  |
| Exercises         | Apply knowledge to problems                    |
| Flashcards        | Retain specific information                    |
| Coding challenges | Develop practical programming skills           |
| Mock exams        | Evaluate independent knowledge across lectures |

### Active recall

- Conceptual questions.
- Explain-from-memory prompts.
- Comparisons between related concepts.
- Questions requiring reasoning.
- Follow-up questions based on incomplete answers.

### Exercises

- Mathematical problems.
- Logical proofs.
- Algorithm analysis.
- Application problems.
- Progressive difficulty.
- Hints and detailed solutions.
- Unfamiliar variations of previously practiced problems.

### Flashcards

Flashcards must be handled carefully because repeated patterns can create an illusion of understanding.

Requirements:

- Supplementary learning method, never the primary mastery indicator.
- Varied question formulations.
- Avoid predictable question and answer patterns.
- Include application and comparison prompts.
- Occasionally introduce unfamiliar examples.
- Require actual recall rather than simple recognition.
- Avoid excessive or redundant cards.

**Critical requirement:** Correct flashcard answers alone must never establish concept mastery.

### Coding challenges

- Code comprehension.
- Implementation tasks.
- Debugging exercises.
- Algorithm implementation.
- Output prediction.
- Complexity analysis.

### Mock exams

- Combine multiple lectures.
- Configurable duration and difficulty.
- Multiple question formats.
- Independent assessment without notes.
- Detailed evaluation and explanations.
- Identify weak concepts and recurring mistakes.

All generated materials require user review and approval before becoming permanent course content.

## 6. Concept mastery system

Introduce a concept-level knowledge model.

Each course contains concepts derived from its lectures. Study activities contribute evidence about the user's understanding.

Track:

- Recall performance.
- Explanation quality.
- Exercise performance.
- Application to unfamiliar problems.
- Mock examination performance.
- Recurring mistakes.

Mastery must reflect demonstrated understanding across different assessment types.

The system should distinguish between:

- Unfamiliar.
- Learning.
- Developing.
- Strong.
- Mastered.

These states must be based on actual learning evidence rather than simple completion statistics.

## 7. Adaptive learning

Use learning performance to recommend what to study next.

Requirements:

- Identify weak concepts.
- Recommend relevant exercises.
- Schedule spaced repetition.
- Revisit concepts after unsuccessful attempts.
- Increase difficulty as understanding improves.
- Introduce unfamiliar variations to test transfer.
- Avoid repeatedly presenting identical questions.
- Distinguish temporary recall success from lasting understanding.

Exercises and conceptual assessments should contribute more to mastery than flashcard completion.

## 8. Course organization

Introduce Courses as a first-class concept in Null Notes.

Suggested structure:

```text
Courses/
├── Logic and Computability/
│   ├── Lectures/
│   │   ├── Lecture 01/
│   │   │   ├── Materials
│   │   │   ├── Lecture Notes
│   │   │   └── Study Materials
│   │   └── Lecture 02/
│   ├── Concepts/
│   ├── Study/
│   │   ├── Flashcards
│   │   ├── Recall
│   │   ├── Exercises
│   │   └── Coding Challenges
│   ├── Mock Exams/
│   └── Progress/
```

The course should provide a unified overview of lectures, learning materials, outstanding reviews and knowledge progress.

## 9. Proposed domain architecture

Use the existing Tauri, React, TypeScript, Rust, SQLite and Tiptap stack.

Suggested domain entities:

| Entity          | Responsibility               |
| --------------- | ---------------------------- |
| Course          | Course organization          |
| Lecture         | Individual lecture           |
| SourceMaterial  | Imported materials           |
| LectureNote     | Editable lecture notes       |
| Concept         | Individual learning concepts |
| StudyItem       | Generated study content      |
| StudyAttempt    | User answers and evaluations |
| ConceptEvidence | Evidence of understanding    |
| ReviewSchedule  | Review scheduling            |
| ExamSession     | Mock examination sessions    |

Study items should support specialized types and evaluation logic rather than forcing every study activity into one generic format.

### Architectural requirements

- Keep domain logic independent of AI providers.
- Separate AI generation from evaluation.
- Preserve existing SQLite persistence architecture.
- Maintain source traceability.
- Version generated content.
- Preserve previous study attempts when materials change.
- Mark dependent study materials as potentially outdated when their source notes change.
- Keep generated content editable and user-controlled.

## 10. AI interaction model

Use a semi-automatic workflow.

AI should:

1. Process imported materials.
2. Generate lecture notes.
3. Propose study materials.
4. Evaluate answers and exercises.
5. Recommend relevant learning activities.

The user should:

1. Review and approve lecture notes.
2. Review and approve generated study materials.
3. Complete study activities.
4. Receive explanations and feedback.
5. Maintain control over permanent course content.

Never silently overwrite approved content or study progress.

## 11. Implementation roadmap

| Milestone | Scope                                            |
| --------- | ------------------------------------------------ |
| M1        | Course and lecture foundation                    |
| M2        | Lecture material ingestion and extraction        |
| M3        | AI lecture note generation and review            |
| M4        | Concept extraction and study material generation |
| M5        | Interactive practice and evaluation              |
| M6        | Concept mastery and adaptive learning            |
| M7        | Mock exams and examination preparation           |

Each milestone should produce usable functionality and be independently verifiable.

## 12. Non-goals

Avoid introducing unnecessary complexity during initial development.

- No separate study application.
- No mandatory cloud database.
- No fully autonomous AI learning agent.
- No gamification that rewards completion over understanding (lightweight game mechanics driven by mastery evidence are wanted, see the engagement layer issue).
- No flashcard-first learning approach.
- No opaque AI-generated mastery scores.
- No automatic replacement of user-approved content.

## 13. Definition of success

The system is successful when a student can:

1. Import all relevant lecture materials.
2. Generate understandable, reliable lecture notes.
3. Review and approve those notes.
4. Generate varied and relevant study materials.
5. Practice concepts through different learning methods.
6. Receive meaningful feedback on mistakes.
7. Identify weaknesses and track actual understanding.
8. Prepare for examinations using material from multiple lectures.

**Ultimate objective:** Minimize the effort required to organize and prepare learning material, so that more time can be spent understanding concepts, solving problems and developing transferable knowledge.
