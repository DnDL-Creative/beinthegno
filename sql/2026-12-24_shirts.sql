/* intheGno: the shirts. Safe to run twice. Run it AFTER the site is pushed,
   because the shirt pictures ship with the site. Nothing is deleted. */

/* 1. Add the nine shirts to Apparel. A shirt that's already there is left alone. */
insert into public.itg_products
  (handle, title, subtitle, description_html, images, seo_title, seo_description,
   status, featured, sort_order, collection_id, product_type, badge, price,
   compare_at_price, currency, options, requires_shipping)
select v.handle, v.title, v.subtitle, v.description_html,
       jsonb_build_array(jsonb_build_object('url', v.image, 'alt', v.alt)),
       v.seo_title, v.seo_description, v.status, v.featured, v.sort_order,
       c.id, 'physical', 'coming soon', 29, null, 'USD',
       '[{"name":"Size","values":["S","M","L","XL","2XL"]},{"name":"Color","values":["White","Black","Heather Grey"]}]'::jsonb,
       true
from (values
  ('all-outta-loosh', 'All Outta Loosh', 'the kitchen is closed', 
   '<p>There''s a theory that something out there feeds on human misery, and the stuff it''s eating is called loosh. Between the news, the group chat and whoever invented the 8 a.m. meeting, you''ve been catering this thing for years. Tell it to try next door.</p>', 
   '/products/shirts/all-outta-loosh.webp', 'White tee that says "All Outta Loosh"', 
   'All Outta Loosh T-Shirt', 
   'Something out there may be living off your bad mood. The All Outta Loosh shirt lets it know the buffet has closed.', 
   'active', true, 1),
  ('ask-you-a-question', 'It''s Gonna Ask You a Question Before You Pay', '20%, 25%, 30%, or eye contact', 
   '<p>You bought a bottle of water and carried it to the counter yourself. Now the screen is swiveling toward you, the cashier has found something fascinating on the ceiling, and there are four people behind you. We all know what the question is.</p>', 
   '/products/shirts/ask-you-a-question.webp', 'White tee that says "It''s Gonna Ask You a Question Before You Pay"', 
   'It''s Gonna Ask You a Question Tip Screen Shirt', 
   'The screen swivels and the cashier studies the ceiling. A shirt for anyone who has been asked to tip on a bottle of water.', 
   'active', false, 2),
  ('hate-subscriptions', 'I Hate Subscriptions', 'buy it once, like an animal', 
   '<p>Somewhere there''s a free trial you forgot about in 2021, and it''s doing great. This shirt costs money one time and then it''s yours, which used to be how buying things worked. It will never email you about upgrading to sleeves.</p>', 
   '/products/shirts/hate-subscriptions.webp', 'White tee that says "I Hate Subscriptions"', 
   'I Hate Subscriptions T-Shirt', 
   'You pay for this shirt once and then you own it. We know how strange that sounds. For everyone still funding a free trial from 2021.', 
   'active', false, 3),
  ('broken-my-camera', 'You''ve Broken My Camera', 'take that however you want', 
   '<p>It might be the nicest thing anyone''s said to you all week, or it might be about your face. We''re leaving that between you and whoever reads it. Either way, there''s one less camera pointed at people, and we''ll call that a good day.</p>', 
   '/products/shirts/broken-my-camera.webp', 'White tee that says "You''ve Broken My Camera"', 
   'You''ve Broken My Camera T-Shirt', 
   'Compliment or insult? Whoever reads this shirt has to work that out alone. Either way, there''s one less camera in the world.', 
   'active', false, 4),
  ('post-binge-clarity', 'Post Binge Clarity', 'yes, you''re still watching', 
   '<p>Season four has ended, the sun is coming up, and you can suddenly see your entire life from above. The chips are gone and nobody else was here. Great decisions get made in this moment, and all of them expire by lunch.</p>', 
   '/products/shirts/post-binge-clarity.webp', 'White tee that says "Post Binge Clarity"', 
   'Post Binge Clarity T-Shirt', 
   'The credits roll, the sun comes up and you can see your whole life from above. A shirt for the wisest ten minutes of the week.', 
   'active', false, 5),
  ('going-through-it', 'Everyone''s Going Through Some Shit.', 'the cashier, your ex, the guy who cut you off', 
   '<p>The person holding up the line has a story, and so do you, and neither of you is going to tell it at a Walgreens. This gets it out of the way for everybody. Let somebody merge today.</p>', 
   '/products/shirts/going-through-it.webp', 'White tee that says "Everyone''s Going Through Some Shit"', 
   'Everyone''s Going Through Some Shit T-Shirt', 
   'The cashier is going through it, and so is the guy who cut you off. One shirt that says it for the whole line. Let somebody merge.', 
   'active', false, 6),
  ('brain-on-airpods', 'This Is Your Brain. This Is Your Brain on AirPods.', 'sorry, what?', 
   '<p>If you grew up being yelled at by a frying pan, you already know the format. Wear it for the guy taking a conference call in the cereal aisle, who will look right at you and answer somebody else. He can''t hear you laughing, so take your time.</p>', 
   '/products/shirts/brain-on-airpods.webp', 'White tee with two drawings: an egg in a carton over the words "this is your brain," then the same egg frying in a pan with an earbud in each side over the words "this is your brain on airpods"', 
   'This Is Your Brain on AirPods T-Shirt', 
   'An old egg-and-frying-pan warning, updated for the guy on a conference call in the cereal aisle. He won''t hear you laughing.', 
   'active', false, 7),
  ('discernment', 'Do Your Research. Use Your Discernment.', 'yes, about this shirt too', 
   '<p>Forty tabs open at 2 a.m. counts as the research part. Discernment is what tells you which 39 to close, and nobody with a podcast can do that for you. Feel free to look in' || 'to us while you''re at it.</p>', 
   '/products/shirts/discernment.webp', 'White tee that says "Do Your Research. Use Your Discernment"', 
   'Do Your Research, Use Your Discernment Shirt', 
   'A shirt for anyone with forty tabs open at 2 a.m. and the good sense to close most of them. Look in' || 'to it, then look in' || 'to us.', 
   'active', false, 8),
  ('brain-thot', 'Brain Thot', 'will think about anything', 
   '<p>Your mind has been out all night with three conspiracy theories and a documentary about eels, and it''s bringing somebody new home tomorrow. We don''t judge. Some of the best ideas in history came from a brain that couldn''t commit.</p>', 
   '/products/shirts/brain-thot.webp', 'White tee that says "Brain Thot"', 
   'Brain Thot T-Shirt', 
   'For the mind that goes home with every idea it meets. Three theories and an eel documentary in one night, and zero regrets.', 
   'active', false, 9)
) as v (handle, title, subtitle, description_html, image, alt, seo_title, seo_description, status, featured, sort_order)
cross join public.itg_collections c
where c.slug = 'apparel'
on conflict (handle) do nothing;

/* 2. GLP-Run's description still says the company's old name. */
update public.itg_products
set    description_html = replace(description_html, 'CineSonic Productions', 'Segesta Productions'),
       updated_at = now()
where  handle = 'glp-run'
and    description_html like '%CineSonic Productions%';

/* 3. The answer. Every row should say DONE. */
select 'Nine shirts showing in Apparel' as what,
       case when count(*) = 9 then 'DONE' else 'LOOK: ' || count(*) || ' of 9' end as result
from   public.itg_products p join public.itg_collections c on c.id = p.collection_id
where  c.slug = 'apparel' and p.status = 'active' and p.price = 29 and p.compare_at_price is null
and    p.badge = 'coming soon' and p.handle in ('all-outta-loosh', 'ask-you-a-question', 'hate-subscriptions', 'broken-my-camera', 'post-binge-clarity', 'going-through-it', 'brain-on-airpods', 'discernment', 'brain-thot')
union all
select 'All Outta Loosh leads the page',
       case when count(*) = 1 then 'DONE' else 'LOOK' end
from   public.itg_products where handle = 'all-outta-loosh' and featured
union all
select 'GLP-Run says Segesta Productions',
       case when count(*) = 1 then 'DONE' else 'LOOK' end
from   public.itg_products where handle = 'glp-run' and description_html like '%Segesta Productions%';
