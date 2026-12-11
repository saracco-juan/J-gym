-- ===========================================================
-- J-GYM - Meal logging and daily photo-analysis quota (idempotent)
--
-- meal_entries: the meals a user saves (photo, manual or reused). Each one
-- keeps its ingredients as JSON and the kcal and macro totals the user
-- confirmed. eaten_on is the calendar day in America/Argentina/Buenos_Aires.
--
-- meal_analysis_uses + reserve/consume/release_meal_analysis(): the limit of
-- 7 photo analyses per user per Buenos Aires day, enforced here and not in the
-- client or the API. The flow is atomic and a failed AI call costs nothing:
--   1. reserve_meal_analysis() before calling the model. It serializes
--      concurrent calls of the same user with an advisory lock, counts the
--      day's consumed uses plus the reservations younger than 5 minutes, and
--      raises 'daily_limit_reached' (SQLSTATE P0001) when the count is 7 or
--      more; otherwise it inserts a 'reserved' row and returns its id.
--   2. consume_meal_analysis(id) when the model answered and the answer was
--      usable.
--   3. release_meal_analysis(id) when the call failed, so the use is given
--      back. A reservation nobody settles stops counting after 5 minutes.
-- The same rules are modelled and tested in src/core/nutrition/quota.ts: keep
-- both in sync.
-- Anonymous accounts cannot reserve (the JWT says is_anonymous). Reusing a
-- saved meal makes no AI call, so it never touches these functions.
--
-- meal_analysis_uses has RLS with SELECT of own rows only and no INSERT,
-- UPDATE or DELETE policy (and no such grants): rows change only through the
-- SECURITY DEFINER functions, which are owned by postgres through the
-- migration and only ever touch the rows of auth.uid(). Their search path is
-- empty and every relation is schema qualified, as in 0006. EXECUTE is
-- revoked from PUBLIC and from anon and given to authenticated.
--
-- Both tables reference auth.users ON DELETE CASCADE, so the account deletion
-- of 0006 (delete_own_account) already removes their rows.
--
-- Deploy order: run this BEFORE the app version that saves meals or analyzes
-- photos, or those calls fail until the objects exist.
--
-- Requires 0001 (update_updated_at_column).
-- Safe to run multiple times.
-- ===========================================================

-- --- meal_entries ----------------------------------------------

CREATE TABLE IF NOT EXISTS public.meal_entries (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  eaten_on    DATE NOT NULL,
  name        TEXT NOT NULL DEFAULT '',
  ingredients JSONB NOT NULL DEFAULT '[]'::JSONB CHECK (jsonb_typeof(ingredients) = 'array'),
  kcal        NUMERIC NOT NULL CHECK (kcal >= 0),
  protein     NUMERIC NOT NULL CHECK (protein >= 0),
  carbs       NUMERIC NOT NULL CHECK (carbs >= 0),
  fat         NUMERIC NOT NULL CHECK (fat >= 0),
  source      TEXT NOT NULL CHECK (source IN ('photo', 'manual', 'reused')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_meal_entries_user_day
  ON public.meal_entries(user_id, eaten_on);

DROP TRIGGER IF EXISTS update_meal_entries_updated_at ON public.meal_entries;
CREATE TRIGGER update_meal_entries_updated_at
  BEFORE UPDATE ON public.meal_entries
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.meal_entries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own meal entries" ON public.meal_entries;
DROP POLICY IF EXISTS "Users can insert own meal entries" ON public.meal_entries;
DROP POLICY IF EXISTS "Users can update own meal entries" ON public.meal_entries;
DROP POLICY IF EXISTS "Users can delete own meal entries" ON public.meal_entries;

CREATE POLICY "Users can view own meal entries"
  ON public.meal_entries FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own meal entries"
  ON public.meal_entries FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own meal entries"
  ON public.meal_entries FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own meal entries"
  ON public.meal_entries FOR DELETE
  USING (auth.uid() = user_id);

REVOKE ALL ON public.meal_entries FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.meal_entries TO authenticated;

-- --- meal_analysis_uses ----------------------------------------

CREATE TABLE IF NOT EXISTS public.meal_analysis_uses (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  day        DATE NOT NULL,
  status     TEXT NOT NULL CHECK (status IN ('reserved', 'consumed', 'released')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_meal_analysis_uses_user_day
  ON public.meal_analysis_uses(user_id, day);

ALTER TABLE public.meal_analysis_uses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own meal analysis uses" ON public.meal_analysis_uses;

CREATE POLICY "Users can view own meal analysis uses"
  ON public.meal_analysis_uses FOR SELECT
  USING (auth.uid() = user_id);

-- Supabase grants new tables to its API roles by default: keep reads only.
REVOKE ALL ON public.meal_analysis_uses FROM anon, authenticated;
GRANT SELECT ON public.meal_analysis_uses TO authenticated;

-- --- reserve_meal_analysis -------------------------------------
-- Returns the id of the new 'reserved' use, or raises:
--   28000 'Not authenticated'        no session
--   42501 'anonymous_not_allowed'    anonymous account
--   P0001 'daily_limit_reached'      7 uses already counted today

CREATE OR REPLACE FUNCTION public.reserve_meal_analysis()
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  uid    UUID := auth.uid();
  today  DATE := (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::DATE;
  used   INT;
  new_id UUID;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;
  IF (auth.jwt() ->> 'is_anonymous')::BOOLEAN IS TRUE THEN
    RAISE EXCEPTION 'anonymous_not_allowed' USING ERRCODE = '42501';
  END IF;

  -- Concurrent calls of the same user wait here until the other commits.
  PERFORM pg_advisory_xact_lock(hashtextextended('reserve_meal_analysis:' || uid::TEXT, 0));

  SELECT count(*) INTO used
    FROM public.meal_analysis_uses u
   WHERE u.user_id = uid
     AND u.day = today
     AND (u.status = 'consumed'
          OR (u.status = 'reserved' AND u.created_at > now() - INTERVAL '5 minutes'));

  IF used >= 7 THEN
    RAISE EXCEPTION 'daily_limit_reached' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.meal_analysis_uses (user_id, day, status)
  VALUES (uid, today, 'reserved')
  RETURNING id INTO new_id;

  RETURN new_id;
END;
$$;

-- --- consume_meal_analysis / release_meal_analysis -------------
-- Settle a reservation of the caller. They return whether a row changed:
-- false when the id is unknown, belongs to someone else or is already
-- settled, so calling them twice is harmless.

CREATE OR REPLACE FUNCTION public.consume_meal_analysis(p_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;

  UPDATE public.meal_analysis_uses
     SET status = 'consumed'
   WHERE id = p_id AND user_id = auth.uid() AND status = 'reserved';

  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.release_meal_analysis(p_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;

  UPDATE public.meal_analysis_uses
     SET status = 'released'
   WHERE id = p_id AND user_id = auth.uid() AND status = 'reserved';

  RETURN FOUND;
END;
$$;

-- --- remaining_meal_analyses -----------------------------------
-- Uses left today (0..7) for the UI. 0 for anonymous accounts.

CREATE OR REPLACE FUNCTION public.remaining_meal_analyses()
RETURNS INT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  uid   UUID := auth.uid();
  today DATE := (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::DATE;
  used  INT;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;
  IF (auth.jwt() ->> 'is_anonymous')::BOOLEAN IS TRUE THEN
    RETURN 0;
  END IF;

  SELECT count(*) INTO used
    FROM public.meal_analysis_uses u
   WHERE u.user_id = uid
     AND u.day = today
     AND (u.status = 'consumed'
          OR (u.status = 'reserved' AND u.created_at > now() - INTERVAL '5 minutes'));

  RETURN GREATEST(0, LEAST(7, 7 - used));
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_meal_analysis() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.consume_meal_analysis(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.release_meal_analysis(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.remaining_meal_analyses() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reserve_meal_analysis() TO authenticated;
GRANT EXECUTE ON FUNCTION public.consume_meal_analysis(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.release_meal_analysis(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.remaining_meal_analyses() TO authenticated;
