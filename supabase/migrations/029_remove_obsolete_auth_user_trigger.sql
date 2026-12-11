-- The v2 trigger creates profiles. The old trigger targets the removed profiles_v1 table.
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
