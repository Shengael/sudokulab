export const migrations = [
  `
    CREATE TABLE sessions (
      id TEXT PRIMARY KEY
    ) STRICT;
    CREATE TABLE active_session (
      singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
      session_id TEXT NOT NULL REFERENCES sessions(id)
    ) STRICT;
    CREATE TABLE events (
      session_id TEXT NOT NULL REFERENCES sessions(id),
      sequence INTEGER NOT NULL,
      document TEXT NOT NULL,
      PRIMARY KEY (session_id, sequence)
    ) STRICT;
    CREATE TABLE commands (
      id TEXT PRIMARY KEY,
      request TEXT NOT NULL,
      session_id TEXT NOT NULL,
      sequence INTEGER NOT NULL,
      FOREIGN KEY (session_id, sequence) REFERENCES events(session_id, sequence)
    ) STRICT;
  `,
  `
    CREATE TABLE learning_items (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL CHECK (kind IN ('exercise', 'lesson', 'feedback')),
      document TEXT NOT NULL,
      created_ms INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE exercise_attempts (
      id TEXT PRIMARY KEY,
      exercise_id TEXT NOT NULL REFERENCES learning_items(id),
      mode TEXT NOT NULL,
      started_ms INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE attempt_events (
      attempt_id TEXT NOT NULL REFERENCES exercise_attempts(id),
      sequence INTEGER NOT NULL,
      command_id TEXT NOT NULL UNIQUE,
      request TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('hint', 'answer')),
      document TEXT NOT NULL,
      created_ms INTEGER NOT NULL,
      PRIMARY KEY (attempt_id, sequence)
    ) STRICT;
  `,
];
