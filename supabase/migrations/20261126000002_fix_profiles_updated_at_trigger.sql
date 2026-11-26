-- profiles has no updated_at column; the trigger from the initial migration
-- failed on every profile update with "record new has no field updated_at".

drop trigger if exists trg_profiles_updated_at on public.profiles;
