ALTER TABLE users ADD COLUMN IF NOT EXISTS firebase_subject TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS users_firebase_subject_idx ON users(firebase_subject);
