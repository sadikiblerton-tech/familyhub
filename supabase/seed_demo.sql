-- FamilyHub demo seed (spec section 71)
--
-- auth.users rows can't be created from plain SQL (Supabase manages password
-- hashing/identities internally), so this script assumes two accounts already
-- exist. Steps:
--
--   1. In the running app, register two accounts:
--        bler@familyhub.demo   (first name "Bler")
--        anila@familyhub.demo  (first name "Anila")
--   2. Run this whole file once in the Supabase SQL editor (or `psql -f`).
--      It looks the accounts up by email, so no manual IDs needed.
--
-- Safe to re-run: it skips creating the household again if "Familie Demo"
-- already exists for that pair of users.

do $$
declare
  v_bler_id uuid;
  v_anila_id uuid;
  v_household_id uuid;
  v_area_bad uuid;
  v_area_kueche uuid;
  v_area_wohnzimmer uuid;
  v_area_kinderzimmer uuid;
  v_child1 uuid;
  v_child2 uuid;
begin
  select id into v_bler_id from profiles where email = 'bler@familyhub.demo';
  select id into v_anila_id from profiles where email = 'anila@familyhub.demo';

  if v_bler_id is null or v_anila_id is null then
    raise exception 'Sign up bler@familyhub.demo and anila@familyhub.demo in the app first, then re-run this seed.';
  end if;

  select id into v_household_id from households
    where name = 'Familie Demo' and created_by = v_bler_id;

  if v_household_id is null then
    insert into households (name, created_by) values ('Familie Demo', v_bler_id)
      returning id into v_household_id;

    insert into household_members (household_id, user_id, role) values
      (v_household_id, v_bler_id, 'admin'),
      (v_household_id, v_anila_id, 'member');

    insert into areas (household_id, name, icon, sort_order) values
      (v_household_id, 'Küche', 'utensils', 0),
      (v_household_id, 'Badezimmer', 'bath', 1),
      (v_household_id, 'Wohnzimmer', 'sofa', 2),
      (v_household_id, 'Kinderzimmer', 'baby', 3);

    select id into v_area_kueche from areas where household_id = v_household_id and name = 'Küche';
    select id into v_area_bad from areas where household_id = v_household_id and name = 'Badezimmer';
    select id into v_area_wohnzimmer from areas where household_id = v_household_id and name = 'Wohnzimmer';
    select id into v_area_kinderzimmer from areas where household_id = v_household_id and name = 'Kinderzimmer';

    insert into children (household_id, name, clothing_size, shoe_size) values
      (v_household_id, 'Kind 1', '104', '28'),
      (v_household_id, 'Kind 2', '92', '24');

    select id into v_child1 from children where household_id = v_household_id and name = 'Kind 1';
    select id into v_child2 from children where household_id = v_household_id and name = 'Kind 2';

    insert into tasks (household_id, title, area_id, assigned_user_id, assignment_type, status, created_by) values
      (v_household_id, 'Müll rausbringen', null, v_bler_id, 'person', 'open', v_bler_id),
      (v_household_id, 'Badezimmer reinigen', v_area_bad, v_bler_id, 'person', 'open', v_bler_id),
      (v_household_id, 'Wäsche', null, v_anila_id, 'person', 'open', v_anila_id),
      (v_household_id, 'Küche aufräumen', v_area_kueche, v_anila_id, 'person', 'open', v_anila_id),
      (v_household_id, 'Kinderzimmer aufräumen', v_area_kinderzimmer, null, 'shared', 'open', v_bler_id),
      (v_household_id, 'Fenster reinigen', v_area_wohnzimmer, null, 'unassigned', 'open', v_anila_id);

    insert into shopping_items (household_id, name, category, created_by) values
      (v_household_id, 'Milch', 'Lebensmittel', v_bler_id),
      (v_household_id, 'Brot', 'Lebensmittel', v_anila_id),
      (v_household_id, 'Windeln', 'Kinder', v_anila_id),
      (v_household_id, 'Waschmittel', 'Haushalt', v_bler_id);

    insert into household_inventory (household_id, name, status, default_shopping_category) values
      (v_household_id, 'Windeln', 'enough', 'Kinder'),
      (v_household_id, 'Feuchttücher', 'enough', 'Kinder'),
      (v_household_id, 'Toilettenpapier', 'enough', 'Drogerie'),
      (v_household_id, 'Spülmaschinentabs', 'enough', 'Haushalt');

    insert into activity_log (household_id, user_id, action, entity_type) values
      (v_household_id, v_bler_id, 'household_created', 'household'),
      (v_household_id, v_anila_id, 'member_joined', 'household_member');

    raise notice 'Demo household seeded: %', v_household_id;
  else
    raise notice 'Demo household already exists: %', v_household_id;
  end if;
end;
$$;
