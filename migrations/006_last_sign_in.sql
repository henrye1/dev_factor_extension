-- LGD Tail Extension: when each account was last used (1 December 2026).
--
-- users gains one nullable column, last_sign_in, set on every successful sign-in. Null means
-- the account has never been signed in with, which is what the Users page shows as "never".
-- Safe to run again.

alter table hazard.users add column if not exists last_sign_in timestamptz;
