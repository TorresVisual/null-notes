use anyhow::Result;
use sqlx::SqlitePool;

// SQLite has no `ADD COLUMN IF NOT EXISTS` — this is the standard sqlx
// workaround. Any error other than the column already existing still
// propagates; only that one specific case is treated as success so a
// re-run against an already-migrated `index.db` stays a no-op.
async fn add_column_if_missing(pool: &SqlitePool, sql: &str) -> Result<()> {
    match sqlx::query(sql).execute(pool).await {
        Ok(_) => Ok(()),
        Err(e) if e.to_string().contains("duplicate column name") => Ok(()),
        Err(e) => Err(e.into()),
    }
}

pub async fn run_migrations(pool: &SqlitePool) -> Result<()> {
    sqlx::query(
        "CREATE TABLE IF NOT EXISTS notes (
            id        TEXT    PRIMARY KEY,
            title     TEXT    NOT NULL,
            path      TEXT    NOT NULL UNIQUE,
            workspace TEXT    NOT NULL,
            updated_at INTEGER NOT NULL
        )",
    )
    .execute(pool)
    .await?;

    sqlx::query("CREATE INDEX IF NOT EXISTS notes_workspace ON notes(workspace)")
        .execute(pool)
        .await?;

    sqlx::query(
        "CREATE VIRTUAL TABLE IF NOT EXISTS notes_fts USING fts5(
            path UNINDEXED,
            title,
            body,
            tokenize = 'unicode61'
        )",
    )
    .execute(pool)
    .await?;

    sqlx::query(
        "CREATE TABLE IF NOT EXISTS note_tags (
            note_path TEXT NOT NULL,
            tag       TEXT NOT NULL
        )",
    )
    .execute(pool)
    .await?;

    sqlx::query("CREATE INDEX IF NOT EXISTS note_tags_tag ON note_tags(tag)")
        .execute(pool)
        .await?;

    sqlx::query(
        "CREATE TABLE IF NOT EXISTS note_links (
            source_path   TEXT NOT NULL,
            target_title  TEXT NOT NULL
        )",
    )
    .execute(pool)
    .await?;

    sqlx::query("CREATE INDEX IF NOT EXISTS note_links_target ON note_links(target_title)")
        .execute(pool)
        .await?;

    sqlx::query(
        "CREATE TABLE IF NOT EXISTS note_code_links (
            source_path TEXT NOT NULL,
            target      TEXT NOT NULL
        )",
    )
    .execute(pool)
    .await?;

    sqlx::query("CREATE INDEX IF NOT EXISTS note_code_links_target ON note_code_links(target)")
        .execute(pool)
        .await?;

    sqlx::query(
        "CREATE TABLE IF NOT EXISTS note_tasks (
            note_path TEXT    NOT NULL,
            text      TEXT    NOT NULL,
            done      INTEGER NOT NULL,
            position  INTEGER NOT NULL
        )",
    )
    .execute(pool)
    .await?;

    sqlx::query("CREATE INDEX IF NOT EXISTS note_tasks_path ON note_tasks(note_path)")
        .execute(pool)
        .await?;

    sqlx::query(
        "CREATE TABLE IF NOT EXISTS review_cards (
            note_path TEXT    NOT NULL,
            kind      TEXT    NOT NULL,
            front     TEXT    NOT NULL,
            back      TEXT    NOT NULL,
            position  INTEGER NOT NULL,
            due       TEXT    NOT NULL,
            ease      REAL    NOT NULL,
            interval  INTEGER NOT NULL,
            reps      INTEGER NOT NULL
        )",
    )
    .execute(pool)
    .await?;

    sqlx::query("CREATE INDEX IF NOT EXISTS review_cards_due ON review_cards(due)")
        .execute(pool)
        .await?;

    sqlx::query("CREATE INDEX IF NOT EXISTS review_cards_path ON review_cards(note_path)")
        .execute(pool)
        .await?;

    // First column addition this table has ever had. `options` is a JSON
    // array of MC option strings, NULL for qa/cloze. `grade` is the last
    // grade given (again/hard/good/easy), NULL if never graded — the MC
    // auto-grade ladder needs to know the previous rung, and this is also
    // written by qa/cloze grading now so the comment format stays uniform.
    add_column_if_missing(pool, "ALTER TABLE review_cards ADD COLUMN options TEXT").await?;
    add_column_if_missing(pool, "ALTER TABLE review_cards ADD COLUMN grade TEXT").await?;

    // Second column addition. `streak` counts consecutive clean (Good/Easy)
    // grades — see sm2::next_streak — and is the grouping key cram mode
    // drills by. NULL for a never-graded card, same posture as grade.
    add_column_if_missing(pool, "ALTER TABLE review_cards ADD COLUMN streak INTEGER").await?;

    // Third column addition. `lapses` counts how many times a card's clean
    // streak has broken on an *already-reviewed* card (see sm2::next_lapses)
    // — what tells a repeatedly-failed card apart from a brand-new one once
    // both sit at streak 0. NULL for a never-graded card, same posture as
    // grade/streak.
    add_column_if_missing(pool, "ALTER TABLE review_cards ADD COLUMN lapses INTEGER").await?;

    // Fourth column addition. `suspended` indicates whether a card has been
    // suspended from the due/cram review queue (0 = active, 1 = suspended).
    add_column_if_missing(
        pool,
        "ALTER TABLE review_cards ADD COLUMN suspended INTEGER",
    )
    .await?;

    // Frontmatter properties, one JSON object per note. Rebuildable from the
    // notes, like every other table here; `error` is the YAML parse error.
    sqlx::query(
        "CREATE TABLE IF NOT EXISTS note_properties (
            note_path TEXT PRIMARY KEY,
            json      TEXT NOT NULL,
            error     TEXT
        )",
    )
    .execute(pool)
    .await?;

    // Courses and lectures (ADR 0002). Both are derived from `.course.json`
    // markers and the `lecture` property, so deleting index.db loses nothing.
    sqlx::query(
        "CREATE TABLE IF NOT EXISTS courses (
            path      TEXT PRIMARY KEY,
            workspace TEXT NOT NULL,
            name      TEXT NOT NULL,
            language  TEXT NOT NULL,
            ai        INTEGER NOT NULL
        )",
    )
    .execute(pool)
    .await?;
    add_column_if_missing(
        pool,
        "ALTER TABLE courses ADD COLUMN code_language TEXT NOT NULL DEFAULT 'pseudocode'",
    )
    .await?;
    sqlx::query(
        "CREATE TABLE IF NOT EXISTS lectures (
            note_path   TEXT PRIMARY KEY,
            course_path TEXT NOT NULL,
            number      INTEGER NOT NULL
        )",
    )
    .execute(pool)
    .await?;

    // Concepts are notes in a course's `Concepts/` folder; both tables are
    // derived from their frontmatter (`lecture`, `sources`).
    sqlx::query(
        "CREATE TABLE IF NOT EXISTS concepts (
            note_path   TEXT PRIMARY KEY,
            course_path TEXT NOT NULL,
            name        TEXT NOT NULL,
            lecture     TEXT
        )",
    )
    .execute(pool)
    .await?;
    sqlx::query(
        "CREATE TABLE IF NOT EXISTS concept_sources (
            concept_path TEXT NOT NULL,
            note         TEXT NOT NULL,
            anchor       TEXT NOT NULL
        )",
    )
    .execute(pool)
    .await?;

    // Items whose source note changed since they were made; derived from the
    // item's `source_hash` and the source note, so index.db can be rebuilt.
    sqlx::query(
        "CREATE TABLE IF NOT EXISTS study_items (
            note_path   TEXT PRIMARY KEY,
            source_note TEXT NOT NULL,
            source_hash TEXT NOT NULL,
            outdated    INTEGER NOT NULL DEFAULT 0
        )",
    )
    .execute(pool)
    .await?;

    // Code deep link drift detection (issue #52). `line` records the line
    // number written in the link, and `fingerprint` records the trimmed
    // live content of that line at index time.
    add_column_if_missing(pool, "ALTER TABLE note_code_links ADD COLUMN line INTEGER").await?;
    add_column_if_missing(
        pool,
        "ALTER TABLE note_code_links ADD COLUMN fingerprint TEXT",
    )
    .await?;

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn test_run_migrations_adds_options_and_grade_and_streak_and_lapses_and_suspended_columns(
    ) {
        // See db::notes::tests::make_pool for why this pool is capped at
        // one connection against `:memory:`.
        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        run_migrations(&pool).await.unwrap();

        // A row insert naming all added columns is the simplest proof
        // they exist and accept NULL/default values — sqlx has no schema-introspection
        // helper exposed here, and this exercises exactly what set_cards
        // will do.
        sqlx::query(
            "INSERT INTO review_cards (note_path, kind, front, back, position, due, ease, interval, reps, options, grade, streak, lapses, suspended)
             VALUES ('/a.md', 'mc', 'Q', '', 0, '2026-01-01', 2.5, 0, 0, NULL, NULL, NULL, NULL, 0)",
        )
        .execute(&pool)
        .await
        .unwrap();

        sqlx::query(
            "INSERT INTO note_code_links (source_path, target, line, fingerprint)
             VALUES ('/a.md', 'src/main.rs', 58, 'fn main() {}')",
        )
        .execute(&pool)
        .await
        .unwrap();
    }

    #[tokio::test]
    async fn test_run_migrations_is_idempotent_against_an_already_migrated_db() {
        // See db::notes::tests::make_pool for why this pool is capped at
        // one connection against `:memory:`.
        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        run_migrations(&pool).await.unwrap();
        // Re-running against an already-migrated DB must not error on the
        // "duplicate column name" the second ALTER TABLE always produces.
        run_migrations(&pool).await.unwrap();
    }

    #[tokio::test]
    async fn test_run_migrations_creates_note_properties() {
        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        run_migrations(&pool).await.unwrap();
        run_migrations(&pool).await.unwrap();
        sqlx::query(
            "INSERT INTO note_properties (note_path, json, error) VALUES ('/a.md', '{}', NULL)",
        )
        .execute(&pool)
        .await
        .unwrap();
    }
}
