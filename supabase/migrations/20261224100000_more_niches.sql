-- 9 more creator niches (rightteam.in/join and the profile edit). Run once in the Supabase SQL Editor. Safe to run again.
-- The first 12 are unchanged, so no creator's saved niches change. The same 21, in this order, are in
-- assets/js/join.js (OPT.niches) and assets/js/account.js (L.niches); a creator still picks 1 to 3.

do $$ begin
  if to_regprocedure('public._join_lists()') is null then raise exception 'Run 20261210000000_input_rules.sql first.'; end if;
end $$;

create or replace function public._join_lists()
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'countries', to_jsonb(array['India', 'Afghanistan', 'Albania', 'Algeria', 'Andorra', 'Angola', 'Antigua and Barbuda', 'Argentina', 'Armenia', 'Australia', 'Austria', 'Azerbaijan', 'Bahamas', 'Bahrain', 'Bangladesh', 'Barbados', 'Belarus', 'Belgium', 'Belize', 'Benin', 'Bhutan', 'Bolivia', 'Bosnia and Herzegovina', 'Botswana', 'Brazil', 'Brunei', 'Bulgaria', 'Burkina Faso', 'Burundi', 'Cambodia', 'Cameroon', 'Canada', 'Cape Verde', 'Central African Republic', 'Chad', 'Chile', 'China', 'Colombia', 'Comoros', 'Congo', 'Costa Rica', 'Côte d''Ivoire', 'Croatia', 'Cuba', 'Cyprus', 'Czechia', 'Democratic Republic of the Congo', 'Denmark', 'Djibouti', 'Dominica', 'Dominican Republic', 'Ecuador', 'Egypt', 'El Salvador', 'Equatorial Guinea', 'Eritrea', 'Estonia', 'Eswatini', 'Ethiopia', 'Fiji', 'Finland', 'France', 'Gabon', 'Gambia', 'Georgia', 'Germany', 'Ghana', 'Greece', 'Grenada', 'Guatemala', 'Guinea', 'Guinea-Bissau', 'Guyana', 'Haiti', 'Honduras', 'Hong Kong', 'Hungary', 'Iceland', 'Indonesia', 'Iran', 'Iraq', 'Ireland', 'Israel', 'Italy', 'Jamaica', 'Japan', 'Jordan', 'Kazakhstan', 'Kenya', 'Kiribati', 'Kuwait', 'Kyrgyzstan', 'Laos', 'Latvia', 'Lebanon', 'Lesotho', 'Liberia', 'Libya', 'Liechtenstein', 'Lithuania', 'Luxembourg', 'Macao', 'Madagascar', 'Malawi', 'Malaysia', 'Maldives', 'Mali', 'Malta', 'Marshall Islands', 'Mauritania', 'Mauritius', 'Mexico', 'Micronesia', 'Moldova', 'Monaco', 'Mongolia', 'Montenegro', 'Morocco', 'Mozambique', 'Myanmar', 'Namibia', 'Nauru', 'Nepal', 'Netherlands', 'New Zealand', 'Nicaragua', 'Niger', 'Nigeria', 'North Korea', 'North Macedonia', 'Norway', 'Oman', 'Pakistan', 'Palau', 'Palestine', 'Panama', 'Papua New Guinea', 'Paraguay', 'Peru', 'Philippines', 'Poland', 'Portugal', 'Qatar', 'Romania', 'Russia', 'Rwanda', 'Saint Kitts and Nevis', 'Saint Lucia', 'Saint Vincent and the Grenadines', 'Samoa', 'San Marino', 'São Tomé and Príncipe', 'Saudi Arabia', 'Senegal', 'Serbia', 'Seychelles', 'Sierra Leone', 'Singapore', 'Slovakia', 'Slovenia', 'Solomon Islands', 'Somalia', 'South Africa', 'South Korea', 'South Sudan', 'Spain', 'Sri Lanka', 'Sudan', 'Suriname', 'Sweden', 'Switzerland', 'Syria', 'Taiwan', 'Tajikistan', 'Tanzania', 'Thailand', 'Timor-Leste', 'Togo', 'Tonga', 'Trinidad and Tobago', 'Tunisia', 'Turkey', 'Turkmenistan', 'Tuvalu', 'Uganda', 'Ukraine', 'United Arab Emirates', 'United Kingdom', 'United States', 'Uruguay', 'Uzbekistan', 'Vanuatu', 'Vatican City', 'Venezuela', 'Vietnam', 'Yemen', 'Zambia', 'Zimbabwe']),
    'niches',    to_jsonb(array['Fashion & Beauty', 'Lifestyle', 'Food', 'Travel', 'Health & Fitness', 'Tech', 'Business', 'Finance & Education', 'Parenting', 'Comedy', 'Gaming', 'City & Local',
                             'Pets & Animals', 'Music & Dance', 'Art & DIY', 'Sports', 'Cars & Bikes', 'Home & Decor', 'Photography', 'Movies & Entertainment', 'Spiritual & Devotional']),
    'platforms', to_jsonb(array['YouTube', 'Facebook', 'Snapchat', 'X', 'LinkedIn', 'Podcasts']),
    'roles',     to_jsonb(array['Influencer / content creator', 'YouTube videos', 'UGC', 'Shoots & edits', 'Podcasts', 'AI content', 'Blogging']),
    'collabs',   to_jsonb(array['Paid collabs', 'Long-term partnerships', 'Influencer campaigns', 'Events', 'UGC without posting', 'Podcasts', 'Barter', 'Affiliate']),
    'genders',   to_jsonb(array['Female', 'Male', 'Non-binary', 'Prefer not to say']))
$$;

revoke all on function public._join_lists() from public, anon, authenticated;

-- check: 21 niches, Pets & Animals among them
select jsonb_array_length(public._join_lists()->'niches') as niches_count,
       (public._join_lists()->'niches') ? 'Pets & Animals' as has_pets;
