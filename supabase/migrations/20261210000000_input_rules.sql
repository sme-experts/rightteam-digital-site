-- Input rules: every box takes only the characters it needs, and the server refuses anything else.
-- Run once in the SQL Editor, after 20261209000000_join_end.sql. Safe to run again.
-- Then push the site (join.js v16). Pages still open on the old version keep working: they send the
-- same fields, and only answers that break these rules are refused.
--
-- Rules (the same ones join.js applies while typing):
--   WhatsApp      "+" country code + only the digits that country uses, never more than 10 (table wa_codes);
--                 no 0 at the start, except Côte d'Ivoire (+225) and Benin (+229).
--   name, city, state/region       English letters, accented letters, spaces and . ' -
--   audience cities, languages     the same, plus commas between items
--   brands, content style          letters, digits, spaces and only , . !
--   country, niches, platforms, roles, collaborations, gender   only values from the form's own lists
--   email         letters, digits and . _ % + - around one @
--   links         http(s):// and URL characters only (no spaces, quotes or < >)

do $$ begin
  if to_regprocedure('public.join_creator(jsonb)') is null or to_regprocedure('public._indian_states()') is null then
    raise exception 'Run 20261209000000_join_end.sql first. Nothing was changed.';
  end if;
end $$;

-- ---------------------------------------------------------------- WhatsApp: digits per country code
create table if not exists public.wa_codes (
  code    text primary key check (code ~ '^[0-9]{1,3}$'),
  min_len int not null,
  max_len int not null check (max_len <= 10 and min_len <= max_len),
  lead0   boolean not null default false
);
alter table public.wa_codes enable row level security;   -- no policies: only these functions read it
insert into public.wa_codes (code, min_len, max_len, lead0) values
  ('1', 10, 10, false),
  ('7', 10, 10, false),
  ('20', 10, 10, false),
  ('27', 9, 9, false),
  ('30', 10, 10, false),
  ('31', 9, 9, false),
  ('32', 9, 9, false),
  ('33', 9, 9, false),
  ('34', 9, 9, false),
  ('36', 9, 9, false),
  ('39', 9, 10, false),
  ('40', 9, 9, false),
  ('41', 9, 9, false),
  ('43', 10, 10, false),
  ('44', 10, 10, false),
  ('45', 8, 8, false),
  ('46', 7, 9, false),
  ('47', 8, 8, false),
  ('48', 9, 9, false),
  ('49', 10, 10, false),
  ('51', 9, 9, false),
  ('52', 10, 10, false),
  ('53', 8, 8, false),
  ('54', 10, 10, false),
  ('55', 10, 10, false),
  ('56', 9, 9, false),
  ('57', 10, 10, false),
  ('58', 10, 10, false),
  ('60', 9, 10, false),
  ('61', 9, 9, false),
  ('62', 9, 10, false),
  ('63', 10, 10, false),
  ('64', 8, 10, false),
  ('65', 8, 8, false),
  ('66', 9, 9, false),
  ('81', 10, 10, false),
  ('82', 9, 10, false),
  ('84', 9, 9, false),
  ('86', 10, 10, false),
  ('90', 10, 10, false),
  ('91', 10, 10, false),
  ('92', 10, 10, false),
  ('93', 9, 9, false),
  ('94', 9, 9, false),
  ('95', 8, 10, false),
  ('98', 10, 10, false),
  ('211', 9, 9, false),
  ('212', 9, 9, false),
  ('213', 9, 9, false),
  ('216', 8, 8, false),
  ('218', 9, 9, false),
  ('220', 7, 7, false),
  ('221', 9, 9, false),
  ('222', 8, 8, false),
  ('223', 8, 8, false),
  ('224', 9, 9, false),
  ('225', 10, 10, true),
  ('226', 8, 8, false),
  ('227', 8, 8, false),
  ('228', 8, 8, false),
  ('229', 8, 10, true),
  ('230', 8, 8, false),
  ('231', 7, 9, false),
  ('232', 8, 8, false),
  ('233', 9, 9, false),
  ('234', 10, 10, false),
  ('235', 8, 8, false),
  ('236', 8, 8, false),
  ('237', 9, 9, false),
  ('238', 7, 7, false),
  ('239', 7, 7, false),
  ('240', 9, 9, false),
  ('241', 7, 8, false),
  ('242', 9, 9, false),
  ('243', 9, 9, false),
  ('244', 9, 9, false),
  ('245', 9, 9, false),
  ('248', 7, 7, false),
  ('249', 9, 9, false),
  ('250', 9, 9, false),
  ('251', 9, 9, false),
  ('252', 7, 9, false),
  ('253', 8, 8, false),
  ('254', 9, 9, false),
  ('255', 9, 9, false),
  ('256', 9, 9, false),
  ('257', 8, 8, false),
  ('258', 9, 9, false),
  ('260', 9, 9, false),
  ('261', 9, 9, false),
  ('263', 9, 9, false),
  ('264', 9, 9, false),
  ('265', 9, 9, false),
  ('266', 8, 8, false),
  ('267', 8, 8, false),
  ('268', 8, 8, false),
  ('269', 7, 7, false),
  ('291', 7, 7, false),
  ('351', 9, 9, false),
  ('352', 9, 9, false),
  ('353', 9, 9, false),
  ('354', 7, 7, false),
  ('355', 9, 9, false),
  ('356', 8, 8, false),
  ('357', 8, 8, false),
  ('358', 9, 10, false),
  ('359', 8, 9, false),
  ('370', 8, 8, false),
  ('371', 8, 8, false),
  ('372', 7, 8, false),
  ('373', 8, 8, false),
  ('374', 8, 8, false),
  ('375', 9, 9, false),
  ('376', 6, 6, false),
  ('377', 8, 9, false),
  ('378', 8, 10, false),
  ('380', 9, 9, false),
  ('381', 8, 9, false),
  ('382', 8, 8, false),
  ('385', 8, 9, false),
  ('386', 8, 8, false),
  ('387', 8, 9, false),
  ('389', 8, 8, false),
  ('420', 9, 9, false),
  ('421', 9, 9, false),
  ('423', 7, 9, false),
  ('501', 7, 7, false),
  ('502', 8, 8, false),
  ('503', 8, 8, false),
  ('504', 8, 8, false),
  ('505', 8, 8, false),
  ('506', 8, 8, false),
  ('507', 8, 8, false),
  ('509', 8, 8, false),
  ('591', 8, 8, false),
  ('592', 7, 7, false),
  ('593', 9, 9, false),
  ('595', 9, 9, false),
  ('597', 7, 7, false),
  ('598', 8, 8, false),
  ('670', 8, 8, false),
  ('673', 7, 7, false),
  ('674', 7, 7, false),
  ('675', 8, 8, false),
  ('676', 7, 7, false),
  ('677', 7, 7, false),
  ('678', 7, 7, false),
  ('679', 7, 7, false),
  ('680', 7, 7, false),
  ('685', 7, 7, false),
  ('686', 8, 8, false),
  ('688', 6, 7, false),
  ('691', 7, 7, false),
  ('692', 7, 7, false),
  ('850', 8, 10, false),
  ('852', 8, 8, false),
  ('853', 8, 8, false),
  ('855', 8, 9, false),
  ('856', 10, 10, false),
  ('880', 10, 10, false),
  ('886', 9, 9, false),
  ('960', 7, 7, false),
  ('961', 7, 8, false),
  ('962', 9, 9, false),
  ('963', 9, 9, false),
  ('964', 10, 10, false),
  ('965', 8, 8, false),
  ('966', 9, 9, false),
  ('967', 9, 9, false),
  ('968', 8, 8, false),
  ('970', 9, 9, false),
  ('971', 9, 9, false),
  ('972', 9, 9, false),
  ('973', 8, 8, false),
  ('974', 8, 8, false),
  ('975', 8, 8, false),
  ('976', 8, 8, false),
  ('977', 10, 10, false),
  ('992', 9, 9, false),
  ('993', 8, 8, false),
  ('994', 9, 9, false),
  ('995', 9, 9, false),
  ('996', 9, 9, false),
  ('998', 9, 9, false)
on conflict (code) do update set min_len = excluded.min_len, max_len = excluded.max_len, lead0 = excluded.lead0;

-- ---------------------------------------------------------------- the form's own lists
create or replace function public._join_lists()
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'countries', to_jsonb(array['India', 'Afghanistan', 'Albania', 'Algeria', 'Andorra', 'Angola', 'Antigua and Barbuda', 'Argentina', 'Armenia', 'Australia', 'Austria', 'Azerbaijan', 'Bahamas', 'Bahrain', 'Bangladesh', 'Barbados', 'Belarus', 'Belgium', 'Belize', 'Benin', 'Bhutan', 'Bolivia', 'Bosnia and Herzegovina', 'Botswana', 'Brazil', 'Brunei', 'Bulgaria', 'Burkina Faso', 'Burundi', 'Cambodia', 'Cameroon', 'Canada', 'Cape Verde', 'Central African Republic', 'Chad', 'Chile', 'China', 'Colombia', 'Comoros', 'Congo', 'Costa Rica', 'Côte d''Ivoire', 'Croatia', 'Cuba', 'Cyprus', 'Czechia', 'Democratic Republic of the Congo', 'Denmark', 'Djibouti', 'Dominica', 'Dominican Republic', 'Ecuador', 'Egypt', 'El Salvador', 'Equatorial Guinea', 'Eritrea', 'Estonia', 'Eswatini', 'Ethiopia', 'Fiji', 'Finland', 'France', 'Gabon', 'Gambia', 'Georgia', 'Germany', 'Ghana', 'Greece', 'Grenada', 'Guatemala', 'Guinea', 'Guinea-Bissau', 'Guyana', 'Haiti', 'Honduras', 'Hong Kong', 'Hungary', 'Iceland', 'Indonesia', 'Iran', 'Iraq', 'Ireland', 'Israel', 'Italy', 'Jamaica', 'Japan', 'Jordan', 'Kazakhstan', 'Kenya', 'Kiribati', 'Kuwait', 'Kyrgyzstan', 'Laos', 'Latvia', 'Lebanon', 'Lesotho', 'Liberia', 'Libya', 'Liechtenstein', 'Lithuania', 'Luxembourg', 'Macao', 'Madagascar', 'Malawi', 'Malaysia', 'Maldives', 'Mali', 'Malta', 'Marshall Islands', 'Mauritania', 'Mauritius', 'Mexico', 'Micronesia', 'Moldova', 'Monaco', 'Mongolia', 'Montenegro', 'Morocco', 'Mozambique', 'Myanmar', 'Namibia', 'Nauru', 'Nepal', 'Netherlands', 'New Zealand', 'Nicaragua', 'Niger', 'Nigeria', 'North Korea', 'North Macedonia', 'Norway', 'Oman', 'Pakistan', 'Palau', 'Palestine', 'Panama', 'Papua New Guinea', 'Paraguay', 'Peru', 'Philippines', 'Poland', 'Portugal', 'Qatar', 'Romania', 'Russia', 'Rwanda', 'Saint Kitts and Nevis', 'Saint Lucia', 'Saint Vincent and the Grenadines', 'Samoa', 'San Marino', 'São Tomé and Príncipe', 'Saudi Arabia', 'Senegal', 'Serbia', 'Seychelles', 'Sierra Leone', 'Singapore', 'Slovakia', 'Slovenia', 'Solomon Islands', 'Somalia', 'South Africa', 'South Korea', 'South Sudan', 'Spain', 'Sri Lanka', 'Sudan', 'Suriname', 'Sweden', 'Switzerland', 'Syria', 'Taiwan', 'Tajikistan', 'Tanzania', 'Thailand', 'Timor-Leste', 'Togo', 'Tonga', 'Trinidad and Tobago', 'Tunisia', 'Turkey', 'Turkmenistan', 'Tuvalu', 'Uganda', 'Ukraine', 'United Arab Emirates', 'United Kingdom', 'United States', 'Uruguay', 'Uzbekistan', 'Vanuatu', 'Vatican City', 'Venezuela', 'Vietnam', 'Yemen', 'Zambia', 'Zimbabwe']),
    'niches',    to_jsonb(array['Fashion & Beauty', 'Lifestyle', 'Food', 'Travel', 'Health & Fitness', 'Tech', 'Business', 'Finance & Education', 'Parenting', 'Comedy', 'Gaming', 'City & Local']),
    'platforms', to_jsonb(array['YouTube', 'Facebook', 'Snapchat', 'X', 'LinkedIn', 'Podcasts']),
    'roles',     to_jsonb(array['Influencer / content creator', 'YouTube videos', 'UGC', 'Shoots & edits', 'Podcasts', 'AI content', 'Blogging']),
    'collabs',   to_jsonb(array['Paid collabs', 'Long-term partnerships', 'Influencer campaigns', 'Events', 'UGC without posting', 'Podcasts', 'Barter', 'Affiliate']),
    'genders',   to_jsonb(array['Female', 'Male', 'Non-binary', 'Prefer not to say']))
$$;

-- true when every item of the array p->key is in the list
create or replace function public._all_in(v jsonb, list jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select not exists (select 1 from jsonb_array_elements(case when jsonb_typeof(v) = 'array' then v else '[]'::jsonb end) x
                     where jsonb_typeof(x) <> 'string' or not (list ? (x #>> '{}')))
$$;

-- ---------------------------------------------------------------- stage 1 (join_creator)
create or replace function public._check_join_input(p jsonb)
returns void language plpgsql stable set search_path = '' as $$
declare
  v_wa text := coalesce(p->>'whatsapp', '');
  w public.wa_codes; v_nat text;
  v_country text := coalesce(p->>'country', 'India');
  l jsonb := public._join_lists();
begin
  if v_wa !~ '^\+[0-9]{7,13}$' then
    raise exception 'Enter your WhatsApp number' using errcode = '22023', hint = 'whatsapp';
  end if;
  select * into w from public.wa_codes where v_wa like '+' || code || '%' order by length(code) desc limit 1;
  if w.code is null then
    raise exception 'Pick your country code' using errcode = '22023', hint = 'whatsapp';
  end if;
  v_nat := substr(v_wa, length(w.code) + 2);
  if char_length(v_nat) < w.min_len or char_length(v_nat) > w.max_len or (v_nat like '0%' and not w.lead0) then
    raise exception 'Check your WhatsApp number: numbers for +% have % digits', w.code,
      case when w.min_len = w.max_len then w.min_len::text else w.min_len || ' to ' || w.max_len end
      using errcode = '22023', hint = 'whatsapp';
  end if;

  if not (l->'countries' ? v_country) then
    raise exception 'Choose your country' using errcode = '22023', hint = 'country';
  end if;
  if v_country <> 'India' and coalesce(p->>'state', '') <> '' and (p->>'state' !~ '^[A-Za-zÀ-ÖØ-öø-ÿĀ-ſ .''-]+$' or char_length(p->>'state') > 60) then
    raise exception 'Use only letters in your state or region' using errcode = '22023', hint = 'region';
  end if;
  if coalesce(p->>'city', '') <> '' and (p->>'city' !~ '^[A-Za-zÀ-ÖØ-öø-ÿĀ-ſ .''-]+$' or char_length(p->>'city') > 60) then
    raise exception 'Use only letters in your city or town' using errcode = '22023', hint = 'city';
  end if;
  if coalesce(p->>'name', '') <> '' and (p->>'name' !~ '^[A-Za-zÀ-ÖØ-öø-ÿĀ-ſ .''-]+$' or char_length(p->>'name') > 80) then
    raise exception 'Use only letters in your name' using errcode = '22023', hint = 'name';
  end if;
  if not public._all_in(p->'niches', l->'niches') then
    raise exception 'Pick your niches from the list' using errcode = '22023', hint = 'niches';
  end if;
end $$;

-- ---------------------------------------------------------------- stage 2 (add_creator_details)
create or replace function public._check_details_input(p jsonb)
returns void language plpgsql immutable set search_path = '' as $$
declare
  l jsonb := public._join_lists();
  k text;
begin
  if not public._all_in(p->'platforms', l->'platforms') or not public._all_in(p->'roles', l->'roles')
     or not public._all_in(p->'collabs', l->'collabs') then
    raise exception 'Pick from the lists shown' using errcode = '22023', hint = 'platforms';
  end if;
  if exists (select 1 from jsonb_array_elements(case when jsonb_typeof(p->'langs') = 'array' then p->'langs' else '[]'::jsonb end) x
             where jsonb_typeof(x) <> 'string' or (x #>> '{}') !~ '^[A-Za-zÀ-ÖØ-öø-ÿĀ-ſ .''-]+$' or char_length(x #>> '{}') > 40) then
    raise exception 'Use only letters for languages, with commas between them' using errcode = '22023', hint = 'langs';
  end if;
  if coalesce(p->>'gender', '') <> '' and not (l->'genders' ? (p->>'gender')) then
    raise exception 'Choose from the list' using errcode = '22023', hint = 'gender';
  end if;
  foreach k in array array['brands', 'style'] loop
    if coalesce(p->>k, '') <> '' and regexp_replace(p->>k, '[\r\n]+', ' ', 'g') !~ '^[A-Za-zÀ-ÖØ-öø-ÿĀ-ſ0-9 ,.!]+$' then
      raise exception 'Use only letters, numbers and , . !' using errcode = '22023', hint = k;
    end if;
  end loop;
  if coalesce(p->>'audience_in', '') <> '' and p->>'audience_in' !~ '^[A-Za-zÀ-ÖØ-öø-ÿĀ-ſ .'',-]+$' then
    raise exception 'Use only city names, with commas between them' using errcode = '22023', hint = 'audience_in';
  end if;
  if coalesce(btrim(p->>'email'), '') <> ''
     and lower(btrim(p->>'email')) !~ '^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$' then
    raise exception 'Enter a valid email address' using errcode = '22023', hint = 'email';
  end if;
  foreach k in array array['yt_link', 'portfolio_link', 'other_link'] loop
    if coalesce(p->>k, '') <> '' and (p->>k !~* '^https?://[A-Za-z0-9._~:/?#@!$&()*+,;=%-]+$' or char_length(p->>k) > 300) then
      raise exception 'Paste the full link, starting with https://' using errcode = '22023', hint = k;
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------- the two form functions, now calling the checks
-- (copied from 20261209000000_join_end.sql; the only changes are the "perform" lines and the WhatsApp format line)
create or replace function public.join_creator(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_handle  text := lower(ltrim(btrim(coalesce(p->>'handle', '')), '@'));
  v_wa      text := coalesce(p->>'whatsapp', '');
  v_country text := coalesce(public._clean_text(p->>'country', 60), 'India');
  v_state   text := public._clean_text(p->>'state', 60);
  v_city    text := public._clean_text(p->>'city', 60);
  v_niches  text[] := public._clean_list(p->'niches', 3);
  v_band    text := p->>'rate_band';
  v_ip      text := public._client_ip_hash();
  ig        public.ig_lookups;
  v_name text; v_followers int; v_photo text; v_bio text; v_posts text[] := '{}';
  v_verified boolean := false; v_pic_later boolean := false;
  v_dob date; v_age int; v_note text; v_id uuid; v_token text;
begin
  -- bots fill the hidden field; pretend success so they don't retry
  if coalesce(p->>'website', '') <> '' then
    return jsonb_build_object('id', gen_random_uuid(), 'token', '');
  end if;
  -- 20 per network per hour, 120 across the site per 10 minutes
  if (select count(*) from public.submission_log where ip_hash = v_ip and at > now() - interval '1 hour') >= 20 then
    raise exception 'Too many registrations from your network. Please try again in an hour.' using errcode = 'P0001', hint = 'rate';
  end if;
  if (select count(*) from public.submission_log where at > now() - interval '10 minutes') >= 120 then
    raise exception 'We''re getting a lot of registrations right now. Please try again in 10 minutes.' using errcode = 'P0001', hint = 'rate';
  end if;
  perform public._check_join_input(p);   -- every box's allowed characters (20261210000000_input_rules.sql)

  if v_handle !~ '^[a-z0-9._]{1,30}$' then
    raise exception 'Enter your Instagram handle, e.g. @yourname' using errcode = '22023', hint = 'handle';
  end if;
  if exists (select 1 from public.creators where handle = v_handle) then
    raise exception 'This Instagram handle is already registered. Message us on Instagram to update your profile.' using errcode = '23505', hint = 'handle';
  end if;

  select * into ig from public.ig_lookups where handle = v_handle;
  if ig.status = 'not_found' then
    raise exception 'We couldn''t find @% on Instagram. Check the spelling, or switch to a Creator or Business account.', v_handle
      using errcode = '22023', hint = 'handle';
  end if;

  if ig.status = 'found' then
    -- Instagram's own numbers win over anything typed
    v_verified  := true;
    v_name      := coalesce(public._clean_text(ig.name, 80), public._clean_text(p->>'name', 80), v_handle);
    if char_length(v_name) < 2 then v_name := v_handle; end if;
    v_followers := coalesce(ig.followers, 0);
    v_bio       := public._clean_text(ig.bio, 600);
    v_posts     := array(select x->>'url' from jsonb_array_elements(ig.top_posts) x
                         where x->>'url' ~ '^https://www\.instagram\.com/' limit 3);
    if ig.pic_path is not null and public._upload_ok(ig.pic_path)
       and not exists (select 1 from public.creators where photo_path = ig.pic_path) then
      v_photo := ig.pic_path;                         -- an older copy made at lookup time
    elsif coalesce(ig.pic_url, '') <> '' then
      v_pic_later := true;                            -- saved right after Join (see header)
    end if;
  else
    -- no lookup result (Instagram or our server didn't answer): the creator typed these.
    -- The lookup may also have been cleaned up while the page stayed open: the form then looks again and retries.
    v_name      := public._clean_text(p->>'name', 80);
    v_followers := public._clean_count(p->'ig_followers');
    if char_length(coalesce(v_name, '')) < 2 then
      raise exception 'Enter your name' using errcode = '22023', hint = 'name';
    end if;
    if v_followers is null or v_followers <= 0 then
      raise exception 'Enter your follower count' using errcode = '22023', hint = 'ig_followers';
    end if;
  end if;

  if v_photo is null and not v_pic_later then
    v_photo := nullif(p->>'photo_path', '');
    if v_photo is null or not public._upload_ok(v_photo)
       or exists (select 1 from public.creators where photo_path = v_photo) then
      raise exception 'Add a profile photo' using errcode = '22023', hint = 'photo';
    end if;
  end if;

  if v_wa !~ '^\+[0-9]{7,13}$' then   -- exact length per country: _check_join_input
    raise exception 'Enter your WhatsApp number with the country code' using errcode = '22023', hint = 'whatsapp';
  end if;
  if char_length(v_country) < 2 then
    raise exception 'Choose your country' using errcode = '22023', hint = 'country';
  end if;
  if v_country = 'India' and not (coalesce(v_state, '') = any(public._indian_states())) then
    raise exception 'Choose your state' using errcode = '22023', hint = 'state';
  end if;
  if char_length(coalesce(v_city, '')) < 2 then
    raise exception 'Enter your city or town' using errcode = '22023', hint = 'city';
  end if;
  if cardinality(v_niches) = 0 then
    raise exception 'Pick at least one niche' using errcode = '22023', hint = 'niches';
  end if;
  if v_band is null or v_band not in ('not_yet', 'under_2k', '2k_5k', '5k_10k', '10k_25k', '25k_50k', '50k_plus') then
    raise exception 'Choose your usual rate' using errcode = '22023', hint = 'rates';
  end if;
  begin
    if coalesce(p->>'date_of_birth', '') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'bad'; end if;
    v_dob := (p->>'date_of_birth')::date;
  exception when others then
    raise exception 'Enter your date of birth' using errcode = '22023', hint = 'date_of_birth';
  end;
  v_age := extract(year from age(current_date, v_dob));
  if v_age < 13 or v_age > 100 then
    raise exception 'Check your date of birth' using errcode = '22023', hint = 'date_of_birth';
  end if;
  if v_age < 18 then v_note := 'Under 18: get a parent/guardian''s consent before any collaboration'; end if;
  if public._bool(p->>'consent') is not true then
    raise exception 'Please accept the consent statement' using errcode = '22023', hint = 'consent';
  end if;

  begin
    insert into public.creators (handle, name, city, state, country, niches, platforms, ig_followers, bio, best_posts,
                                 photo_path, source, ig_verified, ops_notes)
    values (v_handle, v_name, v_city, v_state, v_country, v_niches, '{Instagram}', v_followers, v_bio, v_posts,
            v_photo, 'website', v_verified, v_note)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'This Instagram handle is already registered. Message us on Instagram to update your profile.'
      using errcode = '23505', hint = 'handle';
  end;

  -- 64 random hex characters; only its hash is stored
  v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.creator_private (creator_id, email, phone, whatsapp, date_of_birth, rates, rate_band,
                                      consent_at, consent_version, edit_token_hash, edit_until)
  values (v_id, null, v_wa, v_wa, v_dob, '{}'::jsonb, v_band,
          now(), coalesce(public._clean_text(p->>'consent_version', 20), 'v3'),
          encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), now() + interval '2 hours');

  insert into public.submission_log (ip_hash) values (v_ip);
  delete from public.submission_log where at < now() - interval '2 days';
  return jsonb_build_object('id', v_id, 'token', v_token, 'verified', v_verified, 'picture_pending', v_pic_later);
end $$;

create or replace function public.add_creator_details(p_id uuid, p_token text, p jsonb)
returns int language plpgsql security definer set search_path = '' as $$
declare
  pr public.creator_private;
  v_email text; v_ins text[]; v_yt_ins text[]; v_rates jsonb; v_n int;
begin
  select * into pr from public.creator_private where creator_id = p_id;
  if pr.creator_id is null or pr.edit_token_hash is null or pr.edit_until < now()
     or pr.edit_token_hash <> encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex')
     or not exists (select 1 from public.creators where id = p_id and status = 'submitted') then
    raise exception 'This page has expired. Message us on Instagram to add more details.' using errcode = '42501', hint = 'token';
  end if;
  if jsonb_typeof(p) <> 'object' then return 0; end if;
  perform public._check_details_input(p);   -- 20261210000000_input_rules.sql

  if p ? 'email' and coalesce(btrim(p->>'email'), '') <> '' then
    v_email := lower(btrim(p->>'email'));
    if v_email !~* '^[a-z0-9][^@\s]*@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 254 then
      raise exception 'Enter a valid email address' using errcode = '22023', hint = 'email';
    end if;
  end if;
  v_ins    := array(select jsonb_array_elements_text(case when jsonb_typeof(p->'insights_paths') = 'array' then p->'insights_paths' else '[]' end) limit 3);
  v_yt_ins := array(select jsonb_array_elements_text(case when jsonb_typeof(p->'yt_insights_paths') = 'array' then p->'yt_insights_paths' else '[]' end) limit 2);
  if exists (select 1 from unnest(v_ins || v_yt_ins) x where not public._upload_ok(x)) then
    raise exception 'One of the screenshots didn''t upload. Please choose it again.' using errcode = '22023', hint = 'insights';
  end if;
  v_rates := (select jsonb_object_agg(k, v) from jsonb_each_text(
      case when jsonb_typeof(p->'rates') = 'object' then p->'rates' else '{}'::jsonb end) e(k, v)
    where k in ('story', 'reel', 'post', 'yt_short', 'yt_long', 'collab') and v ~ '^\d{1,9}$' and v::bigint > 0);
  if (select public._clean_count(p->'yt_subscribers')) is null then
    raise exception 'YouTube subscribers must be a whole number' using errcode = '22023', hint = 'yt_subscribers';
  end if;

  update public.creator_private set
    email             = case when p ? 'email' then v_email else email end,
    gender            = case when p ? 'gender' then public._clean_text(p->>'gender', 30) else gender end,
    rates             = case when v_rates is not null then v_rates else rates end,
    insights_paths    = case when p ? 'insights_paths' then v_ins else insights_paths end,
    yt_insights_paths = case when p ? 'yt_insights_paths' then v_yt_ins else yt_insights_paths end
  where creator_id = p_id;

  update public.creators set
    langs              = case when p ? 'langs' then public._clean_list(p->'langs', 20) else langs end,
    platforms          = case when p ? 'platforms' then array(select distinct x from unnest('{Instagram}'::text[] || public._clean_list(p->'platforms')) x) else platforms end,
    roles              = case when p ? 'roles' then public._clean_list(p->'roles') else roles end,
    collabs            = case when p ? 'collabs' then public._clean_list(p->'collabs') else collabs end,
    yt_link            = case when p ? 'yt_link' then public._clean_url(p->>'yt_link') else yt_link end,
    yt_subscribers     = case when p ? 'yt_subscribers' then coalesce(public._clean_count(p->'yt_subscribers'), 0) else yt_subscribers end,
    portfolio_link     = case when p ? 'portfolio_link' then public._clean_url(p->>'portfolio_link') else portfolio_link end,
    other_link         = case when p ? 'other_link' then public._clean_url(p->>'other_link') else other_link end,
    open_to_travel     = case when p ? 'open_to_travel' then public._bool(p->>'open_to_travel') else open_to_travel end,
    worked_with_brands = case when p ? 'worked_with_brands' then public._bool(p->>'worked_with_brands') else worked_with_brands end,
    brands             = case when p ? 'brands' then public._clean_text(p->>'brands', 300) else brands end,
    style              = case when p ? 'style' then public._clean_text(p->>'style', 600) else style end,
    audience_in        = case when p ? 'audience_in' then public._clean_text(p->>'audience_in', 60) else audience_in end
  where id = p_id;

  v_n := (select count(*) from jsonb_object_keys(p) k
          where k in ('email', 'gender', 'rates', 'insights_paths', 'yt_insights_paths', 'langs', 'platforms', 'roles',
                      'collabs', 'yt_link', 'yt_subscribers', 'portfolio_link', 'other_link', 'open_to_travel',
                      'worked_with_brands', 'brands', 'style', 'audience_in'));
  insert into public.events (source, name, props)
  values ('server', 'server.creator.details', jsonb_build_object('count', v_n, 'score', (public._creator_quality(p_id) ->> 'score')::int));
  return v_n;
end $$;

-- ---------------------------------------------------------------- grants
revoke all on table public.wa_codes from public, anon, authenticated;
revoke all on function public._join_lists(), public._all_in(jsonb, jsonb), public._check_join_input(jsonb),
  public._check_details_input(jsonb) from public, anon, authenticated;
revoke all on function public.join_creator(jsonb), public.add_creator_details(uuid, text, jsonb) from public;
grant execute on function public.join_creator(jsonb), public.add_creator_details(uuid, text, jsonb) to anon, authenticated;
