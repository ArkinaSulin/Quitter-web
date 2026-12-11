-- 206: Dry-dock editing requests + a persistent refit draft.
--
-- The dry dock is shared with every player. One participant holds the editor
-- lease; anyone can ASK for it. A request is a single slot on the campaign row
-- (`edit_request_user_id`), cleared when the lease is passed, taken, or the dry
-- dock ends.
--
-- Edits are autosaved into a draft instead of creating a version per keystroke.
-- Only the DM resolves the draft (approve as new version / approve over current /
-- deny). The draft template is stored in its own table and is NOT published to
-- Realtime: `ship_campaign.draft_version` is the small fetch signal, mirroring the
-- scenario_runtime_map_data pattern (migration 192). The lease, request and draft
-- metadata are small columns and ride the existing ship_campaign_runtime mirror.

ALTER TABLE public.ship_campaign
  ADD COLUMN IF NOT EXISTS edit_request_user_id uuid,
  ADD COLUMN IF NOT EXISTS edit_request_at timestamptz,
  ADD COLUMN IF NOT EXISTS draft_version integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS draft_updated_by uuid,
  ADD COLUMN IF NOT EXISTS draft_updated_at timestamptz;

CREATE TABLE IF NOT EXISTS public.ship_campaign_draft (
  campaign_id uuid PRIMARY KEY REFERENCES public.ship_campaign(id) ON DELETE CASCADE,
  template    jsonb NOT NULL,
  updated_by  uuid,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.ship_campaign_draft ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ship_campaign_draft_select ON public.ship_campaign_draft;
CREATE POLICY ship_campaign_draft_select ON public.ship_campaign_draft
  FOR SELECT TO authenticated USING (true);

GRANT SELECT ON public.ship_campaign_draft TO authenticated;

-- ---------------------------------------------------------------------------
-- Lease: acquire (free / self / scenario GM / stale). Clears the request.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION acquire_campaign_ship_editor(p_campaign_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  current_user_id uuid := auth.uid();
  caller_is_gm boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM scenario_participants p
    JOIN ship_campaign c ON c.id = p_campaign_id
    WHERE p.scenario_id = c.scenario_id
      AND p.user_id = current_user_id
      AND p.role = 'GM'
  ) INTO caller_is_gm;

  UPDATE ship_campaign
  SET editor_user_id = current_user_id,
      editor_heartbeat_at = now(),
      edit_request_user_id = NULL,
      edit_request_at = NULL,
      updated_at = now()
  WHERE id = p_campaign_id
    AND (
      editor_user_id IS NULL
      OR editor_user_id = current_user_id
      OR caller_is_gm
      OR editor_heartbeat_at IS NULL
      OR editor_heartbeat_at < now() - interval '30 seconds'
    );
  RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION acquire_campaign_ship_editor(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION acquire_campaign_ship_editor(uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- Request: only while someone else holds the lease, one pending request.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION request_campaign_ship_editor(p_campaign_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  current_user_id uuid := auth.uid();
BEGIN
  UPDATE ship_campaign
  SET edit_request_user_id = current_user_id,
      edit_request_at = now(),
      updated_at = now()
  WHERE id = p_campaign_id
    AND current_user_id IS NOT NULL
    AND editor_user_id IS NOT NULL
    AND editor_user_id <> current_user_id
    AND (edit_request_user_id IS NULL OR edit_request_user_id = current_user_id)
    AND EXISTS (
      SELECT 1 FROM scenario_participants p
      WHERE p.scenario_id = ship_campaign.scenario_id AND p.user_id = current_user_id
    );
  RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION request_campaign_ship_editor(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION request_campaign_ship_editor(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION cancel_campaign_ship_editor_request(p_campaign_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE ship_campaign
  SET edit_request_user_id = NULL,
      edit_request_at = NULL,
      updated_at = now()
  WHERE id = p_campaign_id AND edit_request_user_id = auth.uid();
  RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION cancel_campaign_ship_editor_request(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cancel_campaign_ship_editor_request(uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- Pass: the current editor hands the lease to the pending requester.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION pass_campaign_ship_editor(p_campaign_id uuid, p_to_user_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE ship_campaign
  SET editor_user_id = p_to_user_id,
      editor_heartbeat_at = now(),
      edit_request_user_id = NULL,
      edit_request_at = NULL,
      updated_at = now()
  WHERE id = p_campaign_id
    AND editor_user_id = auth.uid()
    AND edit_request_user_id = p_to_user_id
    AND EXISTS (
      SELECT 1 FROM scenario_participants p
      WHERE p.scenario_id = ship_campaign.scenario_id AND p.user_id = p_to_user_id
    );
  RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION pass_campaign_ship_editor(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION pass_campaign_ship_editor(uuid, uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- Release: end of the dry dock. Clears lease + request, keeps the draft.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION release_campaign_ship_editor(p_campaign_id uuid, p_force boolean DEFAULT false)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE ship_campaign
  SET editor_user_id = NULL,
      editor_heartbeat_at = NULL,
      edit_request_user_id = NULL,
      edit_request_at = NULL,
      updated_at = now()
  WHERE id = p_campaign_id
    AND (p_force OR editor_user_id = auth.uid());
  RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION release_campaign_ship_editor(uuid, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION release_campaign_ship_editor(uuid, boolean) TO authenticated;

-- ---------------------------------------------------------------------------
-- Draft: autosaved by the lease holder; resolved (cleared) by the DM.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION save_campaign_ship_draft(p_campaign_id uuid, p_template jsonb)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM ship_campaign
    WHERE id = p_campaign_id AND editor_user_id = auth.uid()
  ) THEN
    RETURN false;
  END IF;

  INSERT INTO ship_campaign_draft (campaign_id, template, updated_by, updated_at)
  VALUES (p_campaign_id, p_template, auth.uid(), now())
  ON CONFLICT (campaign_id) DO UPDATE
    SET template = EXCLUDED.template,
        updated_by = EXCLUDED.updated_by,
        updated_at = now();

  UPDATE ship_campaign
  SET draft_version = draft_version + 1,
      draft_updated_by = auth.uid(),
      draft_updated_at = now(),
      updated_at = now()
  WHERE id = p_campaign_id;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION save_campaign_ship_draft(uuid, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION save_campaign_ship_draft(uuid, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION clear_campaign_ship_draft(p_campaign_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  caller_is_gm boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM scenario_participants p
    JOIN ship_campaign c ON c.id = p_campaign_id
    WHERE p.scenario_id = c.scenario_id
      AND p.user_id = auth.uid()
      AND p.role = 'GM'
  ) INTO caller_is_gm;

  IF NOT caller_is_gm THEN
    RETURN false;
  END IF;

  DELETE FROM ship_campaign_draft WHERE campaign_id = p_campaign_id;
  UPDATE ship_campaign
  SET draft_version = 0,
      draft_updated_by = NULL,
      draft_updated_at = NULL,
      updated_at = now()
  WHERE id = p_campaign_id;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION clear_campaign_ship_draft(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION clear_campaign_ship_draft(uuid) TO authenticated;

SELECT '206 success' AS migration_status;
