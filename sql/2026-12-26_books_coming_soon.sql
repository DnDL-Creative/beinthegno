/* intheGno: put "coming soon" on the three books and the trilogy, so none of
   them can be bought until every file is uploaded. Safe to run twice.
   Nothing is deleted. The badges it replaces: The Sovereign Trilogy
   "best value", GLP-Run "start here", The Sovereign Architect "the capstone",
   Controlled Chaos had none. Type them back in /admin on opening day. */

update public.itg_products
set    badge = 'coming soon',
       updated_at = now()
where  handle in ('sovereign-trilogy', 'glp-run', 'controlled-chaos', 'sovereign-architect')
and    badge is distinct from 'coming soon';

/* The answer. Every row should say DONE. */
select title as what,
       case when badge = 'coming soon' then 'DONE' else 'LOOK: ' || coalesce(badge, 'no badge') end as result
from   public.itg_products
where  handle in ('sovereign-trilogy', 'glp-run', 'controlled-chaos', 'sovereign-architect')
union all
select 'All four found',
       case when count(*) = 4 then 'DONE' else 'LOOK: ' || count(*) || ' of 4' end
from   public.itg_products
where  handle in ('sovereign-trilogy', 'glp-run', 'controlled-chaos', 'sovereign-architect');
