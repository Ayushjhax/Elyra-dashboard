# The delivery schedule (Vercel free plan)

Price alerts, liquidation warnings and the other notifications are checked
every five minutes. Vercel's Hobby plan only allows a cron that runs once a
day, so the five-minute tick comes from the database instead.
`0013_delivery_schedule.sql` sets this up: pg_cron runs every five minutes and
pg_net calls the API's delivery route with `CRON_SECRET`.

`vercel.json` keeps one daily run (09:00 UTC) as a fallback. Calling the route
twice is safe, because every notification is claimed once before it is sent.

## One-time setup

1. **Generate a secret** in a terminal:

   ```bash
   openssl rand -hex 32
   ```

2. **Set it in Vercel** as `CRON_SECRET`: Project → Settings → Environment
   Variables → Production, then redeploy.

3. **Apply the migration.** Paste `0013_delivery_schedule.sql` into the
   Supabase SQL editor and run it. It is safe to run again.

4. **Store the URL and the same secret in Vault**, in the SQL editor:

   ```sql
   select vault.create_secret('https://api.getelyra.xyz', 'elyra_api_url');
   select vault.create_secret('PASTE-THE-SECRET-HERE', 'elyra_cron_secret');
   ```

   To change one later, use `vault.update_secret` with its id from
   `vault.secrets`.

Until both secrets exist, the tick does nothing.

## Checking it works

```sql
-- The job is scheduled:
select jobname, schedule, active from cron.job where jobname = 'elyra-delivery';

-- Its recent runs:
select status, start_time, return_message
from cron.job_run_details
where jobid = (select jobid from cron.job where jobname = 'elyra-delivery')
order by start_time desc limit 5;

-- The HTTP responses from the API (200 = ran, 401 = secret mismatch):
select status_code, content::text, created
from net._http_response order by created desc limit 5;
```

## Turning it off

```sql
select cron.unschedule('elyra-delivery');
```

## Exit Watch alerts

The five-minute tick also runs Exit Watch's alert pass
(`lib/exitWatch/watchRunner.ts`), after Scout and before delivery. It needs
`0039_exit_watch_alerts.sql`; before that is applied the pass reports
`exit_watch_rules is not set up on this database` and the tick carries on.
The dry run (`?dryRun=1`) does not run it.

Each pass re-quotes at most eight due rules (`WATCH_BATCH`), each about every
fifteen minutes. A rule is claimed by a compare-and-set before any provider is
asked, so a second call in the same window — the daily fallback, or a retry —
finds it claimed or not yet due, and a crossing's notice is unique on
(`rule_id`, `crossing`), so it is written and sent once. It reads and tells;
nothing in it trades.

```sql
-- Watched sizes, and what each last found:
select status, state, armed, outcome, checked_at, next_due_at from public.exit_watch_rules order by next_due_at limit 20;
-- The latest crossings, and where each was sent:
select created_at, state, shortfall_bps, route, channels from public.exit_watch_notices order by created_at desc limit 10;
```

## The Daily Briefing

`0027_daily_briefing.sql` adds a second job, `elyra-briefing`, with the same
two Vault secrets. It calls `/api/briefing/run` at 00:02, 00:17, 00:32 and
00:47 UTC (08:02–08:47 in Beijing). The first call writes the day's briefing;
a later one takes over a run that died, and once the day is published the rest
return at once. It is a job of its own rather than a step of the five-minute
tick because the editor and the translator can take minutes, and the tick's
300 seconds belong to trading.

```sql
select jobname, schedule, active from cron.job where jobname = 'elyra-briefing';
select day, status, attempts, published_at, notes from public.daily_briefings order by day desc limit 5;
-- Turn it off:
select cron.unschedule('elyra-briefing');
```
