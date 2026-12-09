-- ===========================================================
-- J-GYM - Saved routines ("decks") and routine sharing (idempotent)
--
-- A user keeps up to three saved routines and trains one, the active one,
-- like the decks of a card game. Each day template belongs to a slot (1-3);
-- a weekday is unique per slot, not per user. routine_settings holds which
-- slot is active and the name of each slot (one row per user, upserted on
-- user_id through the outbox).
--
-- get_shared_routine(target) lets a registered (non-anonymous) user read the
-- active routine of another user who has a profile (the leaderboard players),
-- to copy it into one of their slots. The client copies it without weights.
--
-- Deploy order: run this BEFORE the app version that writes `slot`, or its
-- routine writes fail and wait in the outbox until the column exists.
--
-- Requires 0001 (update_updated_at_column) and 0004 (profiles).
-- Safe to run multiple times.
-- ===========================================================

-- --- routine_templates.slot ------------------------------------

ALTER TABLE public.routine_templates
  ADD COLUMN IF NOT EXISTS slot SMALLINT NOT NULL DEFAULT 1;

ALTER TABLE public.routine_templates
  DROP CONSTRAINT IF EXISTS routine_templates_slot_check;
ALTER TABLE public.routine_templates
  ADD CONSTRAINT routine_templates_slot_check CHECK (slot BETWEEN 1 AND 3);

-- One template per user, slot and weekday (was: per user and weekday).
ALTER TABLE public.routine_templates
  DROP CONSTRAINT IF EXISTS routine_templates_user_id_day_name_key;
ALTER TABLE public.routine_templates
  DROP CONSTRAINT IF EXISTS routine_templates_user_slot_day_key;
ALTER TABLE public.routine_templates
  ADD CONSTRAINT routine_templates_user_slot_day_key UNIQUE (user_id, slot, day_name);

DROP INDEX IF EXISTS public.idx_routine_templates_user_day;
CREATE INDEX IF NOT EXISTS idx_routine_templates_user_slot_day
  ON public.routine_templates(user_id, slot, day_name);

-- --- routine_settings ------------------------------------------

CREATE TABLE IF NOT EXISTS public.routine_settings (
  user_id        UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  active_slot    SMALLINT NOT NULL DEFAULT 1 CHECK (active_slot BETWEEN 1 AND 3),
  deck_names     JSONB NOT NULL DEFAULT '["", "", ""]'::JSONB,
  schema_version INT NOT NULL DEFAULT 1,
  updated_at     TIMESTAMPTZ DEFAULT now()
);

DROP TRIGGER IF EXISTS update_routine_settings_updated_at ON public.routine_settings;
CREATE TRIGGER update_routine_settings_updated_at
  BEFORE UPDATE ON public.routine_settings
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

ALTER TABLE public.routine_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own routine settings" ON public.routine_settings;
DROP POLICY IF EXISTS "Users can insert own routine settings" ON public.routine_settings;
DROP POLICY IF EXISTS "Users can update own routine settings" ON public.routine_settings;
DROP POLICY IF EXISTS "Users can delete own routine settings" ON public.routine_settings;

CREATE POLICY "Users can view own routine settings"
  ON public.routine_settings FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own routine settings"
  ON public.routine_settings FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own routine settings"
  ON public.routine_settings FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own routine settings"
  ON public.routine_settings FOR DELETE
  USING (auth.uid() = user_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.routine_settings TO authenticated;

-- --- get_shared_routine ----------------------------------------
-- Returns the active routine of `target` as
--   { "name": text, "days": [ { "day_name": text, "exercises": jsonb }, ... ] }
-- or NULL when the caller is anonymous or the target has no profile.

CREATE OR REPLACE FUNCTION public.get_shared_routine(target UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  active SMALLINT;
  names  JSONB;
BEGIN
  IF auth.uid() IS NULL OR (auth.jwt() ->> 'is_anonymous')::boolean IS TRUE THEN
    RETURN NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM profiles WHERE user_id = target) THEN
    RETURN NULL;
  END IF;

  SELECT s.active_slot, s.deck_names INTO active, names
    FROM routine_settings s WHERE s.user_id = target;
  active := COALESCE(active, 1);

  RETURN jsonb_build_object(
    'name', COALESCE(NULLIF(btrim(names ->> (active - 1)), ''), 'Rutina ' || active),
    'days', COALESCE(
      (SELECT jsonb_agg(jsonb_build_object('day_name', t.day_name, 'exercises', t.exercises)
                        ORDER BY t.day_name)
         FROM routine_templates t
        WHERE t.user_id = target AND t.slot = active),
      '[]'::JSONB)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_shared_routine(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_shared_routine(UUID) TO authenticated;
